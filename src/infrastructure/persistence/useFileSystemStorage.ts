import {
  keepHistoryForUnchangedDiagrams,
  resolveActiveDiagramId,
} from "@/features/diagram/store/helpers/history-scope";
import { useState, useEffect, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { fileSystemAdapter } from "./FileSystemAdapter";
import type { WorkspaceScanResult } from "./FileSystemAdapter";
import { useDiagramStore } from "@/features/diagram";
import { useElementPresetStore } from "@/features/element-presets";
import { useIconStore } from "@/features/diagram/store";
import {
  buildPersistStoragePayload,
  flushWorkspaceToBrowserStorageNow,
  PERSIST_KEY,
} from "@/features/diagram";
import { defaultStorage } from "./LocalStorageAdapter";
import { workspaceStorage } from "./workspaceStorage";
import {
  clearLocalStorageDiagramSyncTimestamp,
  recordLocalStorageDiagramSyncSuccess,
} from "./localStorageSyncTimestamp";
import {
  bootFileSystem,
  flushWorkspaceToConnectedFolder,
  hydrateIconStoreFromWorkspace,
  awaitBootScan,
  resetBootState,
  startFileSystemSync,
  setOnRemoteTabWrite,
  getLastSyncedManifestFingerprint,
  syncFoldersFromFilesystem,
} from "./fileSystemBoot";
import { mergeElementPresets } from "./merge-element-presets";
import { readElementPresetsField } from "./read-element-presets-field";
import { manifestSemanticFingerprint } from "./workspace-manifest-fingerprint";
import { recordFolderSyncSuccess } from "./folderSyncTimestamp";
import { WORKSPACE_SCHEMA_VERSION as WORKSPACE_VERSION } from "./versions";
import { useFolderSyncStatusStore, type FolderSyncStatusSetters } from "./folderSyncStatus.store";

export const isFileSystemSupported = "showDirectoryPicker" in globalThis;

function buildManifest(state: ReturnType<typeof useDiagramStore.getState>) {
  const elementPresets = useElementPresetStore.getState().presets;
  const iconLibrary = useIconStore.getState().icons;
  return {
    version: WORKSPACE_VERSION as 1 | 2,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    diagramIds: Object.keys(state.diagrams),
    services: state.services,
    folders: state.folders,
    activeDiagramId: state.activeDiagramId,
    elementPresets,
    iconLibrary,
  };
}

/** The shared status's setters: stable, outside any render, so no hook lists them as deps. */
const setStatus: FolderSyncStatusSetters["setStatus"] = (next) =>
  useFolderSyncStatusStore.getState().setStatus(next);
const setFolderName: FolderSyncStatusSetters["setFolderName"] = (name) =>
  useFolderSyncStatusStore.getState().setFolderName(name);

export function useFileSystemStorage() {
  const { t } = useTranslation();
  // Shared, not per caller: every reader sees the same connection (folderSyncStatus.store.ts).
  const status = useFolderSyncStatusStore((state) => state.status);
  const folderName = useFolderSyncStatusStore((state) => state.folderName);
  const [scanResult, setScanResult] = useState<WorkspaceScanResult | null>(null);
  const [pendingMerge, setPendingMerge] = useState(false);
  const [pendingDisconnect, setPendingDisconnect] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [mergeInProgress, setMergeInProgress] = useState(false);
  const [overwriteInProgress, setOverwriteInProgress] = useState(false);
  const [pushInProgress, setPushInProgress] = useState(false);
  const [disconnectInProgress, setDisconnectInProgress] = useState(false);

  // Guard against double boot in React StrictMode
  const bootStartedRef = useRef(false);

  // State set by the BroadcastChannel handler (called outside React lifecycle).
  const [pendingRemoteMerge, setPendingRemoteMerge] = useState<WorkspaceScanResult | null>(null);

  // Handle a remote tab write detected via BroadcastChannel.
  // Reads the manifest from disk and compares fingerprints. If the remote manifest
  // differs from what this tab last synced, a merge dialog is surfaced so the user
  // can decide how to reconcile.
  const handleRemoteTabWrite = useCallback(async () => {
    if (fileSystemAdapter.isConnected) {
      const lastFp = getLastSyncedManifestFingerprint();
      const workspace = await fileSystemAdapter.loadWorkspace();
      if (workspace) {
        const fp = manifestSemanticFingerprint({
          diagramIds: Object.keys(workspace.diagrams),
          services: workspace.services,
          folders: workspace.folders,
          activeDiagramId: workspace.activeDiagramId,
          elementPresets: workspace.elementPresets ?? {},
          iconLibrary: workspace.iconLibrary ?? {},
        });
        if (fp !== lastFp) {
          // Remote manifest changed — surface the conflict via the merge dialog.
          try {
            const scan = await fileSystemAdapter.scanWorkspace();
            setPendingRemoteMerge(scan);
          } catch (error) {
            console.warn("[Structura] remote merge scan failed:", error);
          }
        }
      }
    }
  }, []);

  const clearStore = useCallback(() => {
    useDiagramStore.setState({
      diagrams: {},
      folders: {},
      services: {},
      // Part of the persisted workspace (partializeState): left behind, they would be written
      // back right after the "discard everything" the user just confirmed.
      userTemplates: {},
      trash: {},
      activeDiagramId: null,
      past: [],
      future: [],
      _lastUndoRedoAt: 0,
      _lastUndoRedoTimestamp: 0,
      clipboard: null,
    });
    useElementPresetStore.setState({ presets: {} });
  }, []);

  useEffect(() => {
    if (!isFileSystemSupported) return;
    // Guard against double boot in React StrictMode
    if (bootStartedRef.current) return;
    bootStartedRef.current = true;

    // Escalate to 'error' whenever a held handle loses write access (including
    // re-checks on tab focus). Leave boot `needs_permission` / disconnected alone.
    fileSystemAdapter.setPermissionErrorCallback(() => {
      setStatus((prev) => {
        if (prev === "disconnected" || prev === "needs_permission") return prev;
        return "error";
      });
    });

    // The folder was deleted or moved on disk: the app is back on the browser copy.
    fileSystemAdapter.setFolderMissingCallback((name) => {
      defaultStorage.paused = false;
      setStatus("disconnected");
      setFolderName(null);
      toast.error(t("filesystem.folderMissing", { name }));
    });

    if (fileSystemAdapter.isConnected) {
      // localStorage remains active while the folder is connected (no
      // `workspaceStorage.paused = true`) — silent backup for two-phase commit
      // failures. See doReconnect in fileSystemBoot.ts / bug3 §P0.1.
      setStatus("connected");
      setFolderName(fileSystemAdapter.folderName);
      setOnRemoteTabWrite(handleRemoteTabWrite);
      return;
    }

    bootFileSystem().then((ok) => {
      if (ok) {
        setStatus("connected");
        setFolderName(fileSystemAdapter.folderName);
        setOnRemoteTabWrite(handleRemoteTabWrite);
        startFileSystemSync();
        return;
      }

      // Boot detected a conflict between in-memory state and the folder.
      // Surface it through the same modal as a fresh connect so the user
      // chooses explicitly (merge vs overwrite) instead of having the folder
      // overwritten silently.
      void (async () => {
        const conflictScan = await awaitBootScan();
        if (conflictScan) {
          setScanResult(conflictScan);
          setPendingMerge(true);
          setStatus("connected");
        }
      })();

      const missing = fileSystemAdapter.missingFolderName;
      if (missing) toast.error(t("filesystem.folderMissing", { name: missing }));

      // Handle retrieved from IDB but awaiting a user-gesture to grant permission.
      if (fileSystemAdapter.needsPermission) {
        setStatus("needs_permission");
        setFolderName(fileSystemAdapter.pendingFolderName);
        return;
      }

      workspaceStorage.paused = false;

      queueMicrotask(async () => {
        const existing = await workspaceStorage.getItem(PERSIST_KEY);
        if (existing !== null) return;

        const diagramCount = Object.keys(useDiagramStore.getState().diagrams).length;
        if (diagramCount === 0) return;

        const payload = buildPersistStoragePayload(useDiagramStore.getState());
        const written = await workspaceStorage.forceSave(PERSIST_KEY, payload);
        if (!written) {
          console.warn(
            "[Structura] Could not seed localStorage from in-memory diagrams (quota or blocked).",
          );
        } else {
          recordLocalStorageDiagramSyncSuccess();
        }
      });
    });
    // Runs once on mount: seeding localStorage a second time would undo a newer in-memory state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reconnectWithPermission = useCallback(async () => {
    setStatus("connecting");
    const granted = await fileSystemAdapter.requestReconnectPermission();
    if (!granted) {
      setStatus(fileSystemAdapter.hasPermissionError ? "error" : "needs_permission");
      return;
    }

    fileSystemAdapter.setFolders(useDiagramStore.getState().folders);

    const workspace = await fileSystemAdapter.loadWorkspace();
    if (workspace) {
      const hydrated = hydrateIconStoreFromWorkspace(workspace);
      useDiagramStore.setState((s) => ({
        ...s,
        diagrams: hydrated.diagrams as typeof s.diagrams,
        services: workspace.services as typeof s.services,
        folders: workspace.folders as typeof s.folders,
        activeDiagramId: resolveActiveDiagramId(hydrated.diagrams, workspace.activeDiagramId),
        past: keepHistoryForUnchangedDiagrams(s.past, s.diagrams, hydrated.diagrams),
        future: keepHistoryForUnchangedDiagrams(s.future, s.diagrams, hydrated.diagrams),
      }));
      fileSystemAdapter.setFolders(
        workspace.folders as unknown as ReturnType<typeof useDiagramStore.getState>["folders"],
      );
      const workspaceTemplates = readElementPresetsField(workspace);
      if (workspaceTemplates) {
        useElementPresetStore.setState((state) => ({
          presets: mergeElementPresets(state.presets, workspaceTemplates),
        }));
      }
    }

    // Sync folder structure between filesystem and store (bidirectional).
    // Currently this only creates missing directories for known store folders;
    // unknown directories are logged but not imported — see the comment in
    // syncFoldersFromFilesystem for the trust model.
    await syncFoldersFromFilesystem();

    setStatus("connected");
    setFolderName(fileSystemAdapter.folderName);
    startFileSystemSync();
  }, []);

  const connect = useCallback(async () => {
    setStatus("connecting");
    const ok = await fileSystemAdapter.connect();
    if (!ok) {
      setStatus("disconnected");
      return;
    }

    setFolderName(fileSystemAdapter.folderName);

    const scan = await fileSystemAdapter.scanWorkspace();

    if (scan.valid.length === 0 && scan.totalFilesScanned === 0) {
      const diagramCount = Object.keys(useDiagramStore.getState().diagrams).length;
      if (diagramCount === 0) {
        const state = useDiagramStore.getState();
        fileSystemAdapter.setFolders(state.folders);
        // Sync folder structure to filesystem (create directories for existing folders)
        await syncFoldersFromFilesystem();
        for (const diagram of Object.values(state.diagrams)) {
          await fileSystemAdapter.writeDiagram(diagram);
        }
        await fileSystemAdapter.writeManifest(buildManifest(state));
        recordFolderSyncSuccess();
        startFileSystemSync();
        setStatus("connected");
        return;
      }
      setScanResult(scan);
      setPendingMerge(true);
      setStatus("connected");
      return;
    }

    if (scan.valid.length === 0) {
      startFileSystemSync();
      setStatus("connected");
      return;
    }

    setScanResult(scan);
    setPendingMerge(true);
    setStatus("connected");
  }, []);

  // Watch for remote-merge scans triggered by the BroadcastChannel handler (called outside
  // React lifecycle). When pendingRemoteMerge is set, surface the merge dialog.
  useEffect(() => {
    if (!pendingRemoteMerge) return;
    const scan = pendingRemoteMerge;
    setPendingRemoteMerge(null);
    setScanResult(scan);
    setPendingMerge(true);
    setStatus("connected");
  }, [pendingRemoteMerge]);

  const confirmPushToEmptyFolder = useCallback(async () => {
    if (!scanResult || pushInProgress) return;
    setPushInProgress(true);
    try {
      // Backup the current in-memory state to localStorage BEFORE we touch the
      // store or the folder. If anything below fails, the user's existing
      // diagrams survive in the browser.
      const backupOk = await flushWorkspaceToBrowserStorageNow({ force: true });
      if (!backupOk) {
        toast.error(t("filesystem.backupFailedBeforePush"));
        return;
      }

      const state = useDiagramStore.getState();
      fileSystemAdapter.setFolders(state.folders);
      for (const diagram of Object.values(state.diagrams)) {
        await fileSystemAdapter.writeDiagram(diagram);
      }
      await fileSystemAdapter.writeManifest(buildManifest(state));
      recordFolderSyncSuccess();
      startFileSystemSync();
      setScanResult(null);
      setPendingMerge(false);
      setStatus("connected");
    } catch (e) {
      console.error("[Structura] confirmPushToEmptyFolder failed:", e);
      toast.error(t("filesystem.pushFailedGeneric"));
    } finally {
      setPushInProgress(false);
    }
  }, [scanResult, pushInProgress, t]);

  const confirmMerge = useCallback(async () => {
    if (!scanResult || mergeInProgress) return;
    setMergeInProgress(true);
    try {
      // Backup current state BEFORE touching the store or the folder. The merge
      // path is non-destructive on its face, but the subsequent flush will
      // rewrite the manifest; if it fails partway, localStorage is our fallback.
      const backupOk = await flushWorkspaceToBrowserStorageNow({ force: true });
      if (!backupOk) {
        toast.error(t("filesystem.backupFailedBeforeMerge"));
        return;
      }

      const validDiagrams = Object.fromEntries(scanResult.valid.map((d) => [d.id, d]));
      const manifest = scanResult.manifest;
      const diagramsBeforeMerge = useDiagramStore.getState().diagrams;
      useDiagramStore.setState((draft) => {
        draft.diagrams = { ...draft.diagrams, ...validDiagrams };
        if (manifest) {
          draft.folders = {
            ...draft.folders,
            ...(manifest.folders as typeof draft.folders),
          };
          draft.services = {
            ...draft.services,
            ...(manifest.services as typeof draft.services),
          };
        }
      });

      const manifestTemplates = readElementPresetsField(manifest ?? {});
      if (manifestTemplates) {
        useElementPresetStore.setState((state) => ({
          presets: mergeElementPresets(state.presets, manifestTemplates),
        }));
      }

      const hydratedMerge = hydrateIconStoreFromWorkspace({
        diagrams: useDiagramStore.getState().diagrams,
        iconLibrary: manifest?.iconLibrary,
      });
      useDiagramStore.setState((draft) => {
        draft.diagrams = hydratedMerge.diagrams as typeof draft.diagrams;
        // A diagram the folder changed is a different diagram now; its old checkpoints are stale.
        draft.past = keepHistoryForUnchangedDiagrams(
          draft.past,
          diagramsBeforeMerge,
          hydratedMerge.diagrams,
        );
        draft.future = keepHistoryForUnchangedDiagrams(
          draft.future,
          diagramsBeforeMerge,
          hydratedMerge.diagrams,
        );
      });

      const merged = useDiagramStore.getState();
      const flushed = await flushWorkspaceToConnectedFolder(merged);

      if (!flushed) {
        // Flush failed — keep the modal open and leave localStorage holding the
        // pre-merge backup. The user can retry without losing their original work.
        toast.error(t("filesystem.mergeFailedFlush"));
        return;
      }

      // Sync folder structure after merge
      await syncFoldersFromFilesystem();

      startFileSystemSync();
      setScanResult(null);
      setPendingMerge(false);
    } catch (e) {
      console.error("[Structura] confirmMerge failed:", e);
      toast.error(t("filesystem.mergeFailedGeneric"));
    } finally {
      setMergeInProgress(false);
    }
  }, [scanResult, mergeInProgress, t]);

  const confirmOverwrite = useCallback(async () => {
    if (!scanResult || overwriteInProgress) return;
    setOverwriteInProgress(true);
    try {
      // Backup BEFORE destroying anything. The overwrite path replaces the
      // in-memory store with folder data, so a pre-flush failure without this
      // backup would leave the user with neither their original work nor a
      // guaranteed fresh copy on disk.
      const backupOk = await flushWorkspaceToBrowserStorageNow({ force: true });
      if (!backupOk) {
        toast.error(t("filesystem.backupFailedBeforeOverwrite"));
        return;
      }

      const validDiagrams = Object.fromEntries(scanResult.valid.map((d) => [d.id, d]));
      const manifest = scanResult.manifest;
      useDiagramStore.setState((draft) => {
        draft.diagrams = validDiagrams;
        if (manifest) {
          draft.services = manifest.services as typeof draft.services;
          draft.folders = manifest.folders as typeof draft.folders;
          draft.activeDiagramId = manifest.activeDiagramId;
        } else {
          // No manifest: the folder says nothing about folders or services, and the local ones
          // belong to diagrams that are gone. Start from none (the pre-overwrite backup holds
          // them) so no diagram names a folder or service this workspace does not have.
          draft.services = {};
          draft.folders = {};
        }
        // userTemplates are kept on purpose: the folder format has no field for them, so
        // clearing would destroy them with no source to restore from, and they reference no
        // folder or service.
        for (const diagram of Object.values(draft.diagrams)) {
          if (diagram.folderId && !draft.folders[diagram.folderId]) diagram.folderId = null;
          for (const component of Object.values(diagram.snapshot.components)) {
            const serviceId = (component as { serviceId?: string }).serviceId;
            if (serviceId && !draft.services[serviceId]) {
              delete (component as { serviceId?: string }).serviceId;
            }
          }
        }
      });

      const manifestTemplates = readElementPresetsField(manifest ?? {});
      if (manifestTemplates) {
        useElementPresetStore.setState({ presets: manifestTemplates });
      }

      const hydratedOverwrite = hydrateIconStoreFromWorkspace({
        diagrams: useDiagramStore.getState().diagrams,
        iconLibrary: manifest?.iconLibrary,
      });
      useDiagramStore.setState((draft) => {
        draft.diagrams = hydratedOverwrite.diagrams as typeof draft.diagrams;
        // The workspace is the folder's now, whatever it had: no old checkpoint applies, and the
        // open diagram must be one of the folder's (the manifest may be absent or name none).
        draft.past = [];
        draft.future = [];
        draft.activeDiagramId = resolveActiveDiagramId(draft.diagrams, draft.activeDiagramId);
      });

      const overwritten = useDiagramStore.getState();
      const flushed = await flushWorkspaceToConnectedFolder(overwritten);

      if (!flushed) {
        // Flush failed (folder write or manifest write). Keep the modal open
        // and surface a toast — localStorage still holds the pre-overwrite
        // backup, so the user can dismiss and try again without losing data.
        toast.error(t("filesystem.overwriteFailedFlush"));
        return;
      }

      // Sync folder structure after overwrite
      await syncFoldersFromFilesystem();

      startFileSystemSync();
      setScanResult(null);
      setPendingMerge(false);
    } catch (e) {
      console.error("[Structura] confirmOverwrite failed:", e);
      toast.error(t("filesystem.overwriteFailedGeneric"));
    } finally {
      setOverwriteInProgress(false);
    }
  }, [scanResult, overwriteInProgress, t]);

  const cancelMerge = useCallback(() => {
    // Just dismiss the modal — do NOT call disconnect() here. Disconnecting
    // wipes the folder handle from IndexedDB, forcing the user to pick the
    // folder again on the next session, and can strand in-memory diagrams
    // that haven't yet been flushed anywhere. The folder handle stays valid;
    // the user can reconnect by triggering an explicit disconnect from
    // FileSystemStatus (which shows the DisconnectConfirmDialog and offers
    // a localStorage backup first).
    setScanResult(null);
    setPendingMerge(false);
  }, []);

  const requestDisconnect = useCallback(() => {
    setPendingDisconnect(true);
  }, []);

  const performDisconnect = useCallback(async () => {
    await fileSystemAdapter.disconnect();
    workspaceStorage.paused = false;
    resetBootState();
    setStatus("disconnected");
    setFolderName(null);
    setPendingDisconnect(false);
  }, []);

  const confirmDisconnectWithBackup = useCallback(async () => {
    if (disconnectInProgress) return;
    setDisconnectInProgress(true);
    try {
      // buildPersistStoragePayload / partialize omit clipboard; custom templates use a separate storage key.
      const state = useDiagramStore.getState();
      const elementPresets = useElementPresetStore.getState().presets;
      let payload: ReturnType<typeof buildPersistStoragePayload>;
      try {
        payload = buildPersistStoragePayload(state);
        JSON.stringify(payload);
      } catch {
        toast.error(t("filesystem.backupFailedSerialize"));
        setStatus("error");
        setPendingDisconnect(false);
        return;
      }

      const wrote = await flushWorkspaceToBrowserStorageNow({ force: true });
      if (!wrote) {
        toast.error(t("filesystem.backupFailedQuota"));
        setStatus("error");
        setPendingDisconnect(false);
        return;
      }

      const saved = await workspaceStorage.getItem(PERSIST_KEY);
      if (saved === null) {
        toast.error(t("filesystem.backupFailedVerify"));
        setStatus("error");
        setPendingDisconnect(false);
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(saved) as unknown;
      } catch {
        toast.error(t("filesystem.backupFailedVerify"));
        setStatus("error");
        setPendingDisconnect(false);
        return;
      }

      const hasPersistShape =
        typeof parsed === "object" &&
        parsed !== null &&
        "state" in parsed &&
        typeof (parsed as { state: unknown }).state === "object" &&
        (parsed as { state: object | null }).state !== null;

      if (!hasPersistShape) {
        toast.error(t("filesystem.backupFailedVerify"));
        setStatus("error");
        setPendingDisconnect(false);
        return;
      }

      await performDisconnect();

      const flushed = await flushWorkspaceToBrowserStorageNow({ force: true });
      if (!flushed) {
        toast.error(t("filesystem.backupFailedQuota"));
      }

      await defaultStorage.forceSave("element_presets", elementPresets);
    } catch {
      toast.error(t("filesystem.backupFailedGeneric"));
      setStatus("error");
      setPendingDisconnect(false);
    } finally {
      setDisconnectInProgress(false);
    }
  }, [performDisconnect, t, disconnectInProgress]);

  const confirmDisconnectWithoutBackup = useCallback(async () => {
    clearStore();
    await workspaceStorage.delete(PERSIST_KEY);
    clearLocalStorageDiagramSyncTimestamp();
    await performDisconnect();
  }, [clearStore, performDisconnect]);

  const syncFromFolder = useCallback(async () => {
    if (!fileSystemAdapter.isConnected) return;
    setSyncing(true);
    try {
      const workspace = await fileSystemAdapter.loadWorkspace();
      if (workspace) {
        const hydratedWorkspace = hydrateIconStoreFromWorkspace(workspace);
        useDiagramStore.setState((s) => ({
          ...s,
          diagrams: hydratedWorkspace.diagrams as typeof s.diagrams,
          services: workspace.services as typeof s.services,
          folders: workspace.folders as typeof s.folders,
          activeDiagramId: resolveActiveDiagramId(
            hydratedWorkspace.diagrams,
            workspace.activeDiagramId,
          ),
          past: keepHistoryForUnchangedDiagrams(s.past, s.diagrams, hydratedWorkspace.diagrams),
          future: keepHistoryForUnchangedDiagrams(s.future, s.diagrams, hydratedWorkspace.diagrams),
        }));
        fileSystemAdapter.setFolders(
          workspace.folders as unknown as ReturnType<typeof useDiagramStore.getState>["folders"],
        );

        const workspaceTemplates = readElementPresetsField(workspace);
        if (workspaceTemplates) {
          useElementPresetStore.setState((state) => ({
            presets: mergeElementPresets(state.presets, workspaceTemplates),
          }));
        }
      } else {
        const scan = await fileSystemAdapter.scanWorkspace();
        const validDiagrams = Object.fromEntries(scan.valid.map((d) => [d.id, d]));

        const scannedManifestTemplates = readElementPresetsField(scan.manifest ?? {});
        if (scannedManifestTemplates) {
          useElementPresetStore.setState((state) => ({
            presets: mergeElementPresets(state.presets, scannedManifestTemplates),
          }));
        }

        const hydratedScan = hydrateIconStoreFromWorkspace({
          diagrams: validDiagrams,
          iconLibrary: scan.manifest?.iconLibrary,
        });
        useDiagramStore.setState((s) => ({
          ...s,
          diagrams: hydratedScan.diagrams as typeof s.diagrams,
          activeDiagramId: resolveActiveDiagramId(hydratedScan.diagrams, s.activeDiagramId),
          past: keepHistoryForUnchangedDiagrams(s.past, s.diagrams, hydratedScan.diagrams),
          future: keepHistoryForUnchangedDiagrams(s.future, s.diagrams, hydratedScan.diagrams),
        }));
      }
    } catch {
      setStatus("error");
    } finally {
      setSyncing(false);
    }
  }, []);

  const cancelDisconnect = useCallback(() => {
    setPendingDisconnect(false);
  }, []);

  return {
    status,
    folderName,
    connect,
    reconnectWithPermission,
    syncFromFolder,
    syncing,
    requestDisconnect,
    confirmDisconnectWithBackup,
    confirmDisconnectWithoutBackup,
    cancelDisconnect,
    pendingDisconnect,
    scanResult,
    pendingMerge,
    mergeInProgress,
    overwriteInProgress,
    pushInProgress,
    disconnectInProgress,
    confirmMerge,
    confirmOverwrite,
    confirmPushToEmptyFolder,
    cancelMerge,
  };
}
