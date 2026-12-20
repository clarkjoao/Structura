import type {
  Component,
  Connection,
  Diagram,
  EdgeLayout,
  Folder,
  ModelDraft,
  VersionDiff,
  UserTemplate,
  ViewNodeLayout,
} from "../model/diagram.types";
import type { ServiceDefinition } from "../model/service.types";
import type { DiagramLayoutSettings } from "../model/layout-settings";
import type { AppActions } from "./actions.types";

export interface DiagramSnapshot {
  diagramId: string;
  snapshot: ModelDraft;
  nodeLayouts: Record<string, ViewNodeLayout>;
  edgeLayouts: Record<string, EdgeLayout>;
  /**
   * The scenes as they stood at the checkpoint.
   *
   * A scene holds elements of its own, and deleting one of those now sews the
   * base flows: undoing that has to put the element back as well as the step,
   * or the step comes back pointing at nothing. Undefined on a diagram that
   * has no versions.
   */
  versions?: Record<string, VersionDiff>;
  /**
   * The layout settings at the checkpoint, so undoing a density change puts the
   * setting back along with the positions it produced. Undefined when unset.
   */
  layoutSettings?: DiagramLayoutSettings;
  /** The reading direction at the checkpoint; undefined is left-to-right. */
  direction?: "TB";
  timestamp: number;
  /**
   * The kind mode and kind data at the checkpoint (ADR-0014), so undoing a
   * switch to freehand, a return to the kind, or a derivation puts them back.
   * The kind id itself never changes after creation.
   */
  kindMode?: "freehand";
  kindData?: import("../model/diagram-kind").JsonObject;
  /**
   * The workspace's service registry lives outside any diagram, so an action that edits or
   * removes a service saves the entries it touched as they stood here (`null`: not there).
   * Undo puts them back and stores what it replaced for redo, so a restored `serviceId` always
   * resolves and an edit to a service's name or tags undoes with the elements it reached.
   */
  services?: Record<string, ServiceDefinition | null>;
}

export interface ClipboardEntry {
  components: Component[];
  connections: Connection[];

  relativeOffsets?: Array<{ dx: number; dy: number }>;
  /** Each component's stored size, in `components` order; null where it had none. */
  sizes?: Array<{ width: number; height: number } | null>;
}

/** A deleted diagram waiting in the trash; `deletedAt` is epoch ms. */
export interface TrashedDiagram {
  diagram: Diagram;
  deletedAt: number;
}

export interface AppState {
  diagrams: Record<string, Diagram>;
  /** Deleted diagrams, restorable until they expire (see `trash.ts`). Local to this browser. */
  trash: Record<string, TrashedDiagram>;
  folders: Record<string, Folder>;
  userTemplates: Record<string, UserTemplate>;
  services: Record<string, ServiceDefinition>;
  activeDiagramId: string | null;
  past: DiagramSnapshot[];
  future: DiagramSnapshot[];
  _lastUndoRedoAt: number;
  _lastUndoRedoTimestamp: number;
  /**
   * Bumped whenever the store repositions nodes itself rather than recording a
   * move the user made with the pointer — `applyAutoLayout`, inspector
   * `updateNodeLayout(..., { syncCanvas: true })`, and anything else that
   * authors a new position without the drag funnel.
   *
   * The canvas keeps a local copy of the nodes whose position outranks the
   * store's, because during a drag the store is a frame behind the pointer
   * (`useLocalNodes`). That is right for a drag and wrong for a layout: a
   * computed layout moved every node and the canvas kept the old picture until
   * the page was reloaded. This is the signal that tells the local copy it is
   * stale, the same shape as `_lastUndoRedoAt` — which is why undo already
   * showed up and auto layout did not.
   */
  _lastLayoutWriteAt: number;
  /**
   * Bumped when a collaboration session writes a peer's change into the store
   * (`StoreBridge.write`). Lets a watcher tell the local user's edits from a
   * peer's: the automatic arrangement runs only for the former.
   */
  _lastRemoteWriteAt: number;
  /**
   * An open flow-editing session. While one is open the flow actions push no
   * checkpoints of their own: the session's is the undo unit. `undoMark` is
   * the length `past` had right after that checkpoint, so an abandoned
   * session can find it again.
   */
  _flowSession: { undoMark: number | null } | null;
  /**
   * The last batch of flow joins made by removing diagram elements, so the
   * canvas can name a change the user did not ask for directly. Consumed and
   * cleared by whoever shows it.
   */
  _flowSewNotices: { id: number; notices: import("../utils/flow-repair").FlowSewNotice[] } | null;
  /**
   * References removed with the shared element they stood for, for the UI to
   * say. Not persisted; a new id means a new removal.
   */
  _sharedRefNotice: { id: number; name: string; count: number } | null;
  clipboard: ClipboardEntry | null;
}

export type DiagramStore = AppState & AppActions;
