import { createContext, useContext, useState, type ComponentType } from "react";
import type { Node } from "@xyflow/react";
import type { DiagramLinkFieldProps } from "../../palette/DiagramLinkField";
import type { ServiceLinkFieldProps } from "../../palette/ServiceLinkField";
import type { focusDuplicatedNodes } from "../../focus/focusDuplicatedNodes";
import type { commitKindName, runKindOutcome } from "../../chrome/kindElementActions";

/** What an element's text field does with a peer's soft lock: take it on focus, free it on blur. */
export interface PanelTextLock {
  onFocus: () => void;
  onBlur: () => void;
  /** The peer holding the lock, or null. */
  lockedBy: string | null;
}

/**
 * What the editor adds to the element panel and the read-only viewer does not (ADR-0020): the
 * live-session warning and soft locks, and the plugin sections. The panel asks for them here, so
 * the viewer's inspector reaches neither `features/collaboration` nor the plugin runtime. The
 * default is nothing; `EditorPanelExtensions` supplies the editor's.
 */
export interface PanelExtensions {
  /** The warning that a peer is editing the element. */
  CollabWarning: ComponentType<{ elementId: string | null }> | null;
  /** The plugins' `element-inspector` sections for a selection. */
  PluginSections: ComponentType<{ selectionIds: readonly string[] }> | null;
  /** The pickers that choose among the workspace's diagrams and services: only the editor has them. */
  DiagramLinkField: ComponentType<DiagramLinkFieldProps> | null;
  ServiceLinkField: ComponentType<ServiceLinkFieldProps> | null;
  /** The panel for several selected nodes; the viewer selects one at a time and has none. */
  MultiSelect: ComponentType<{ selectedNodes: Node[]; onClose: () => void }> | null;
  /** Whether a Version's changes are outlined against the base: a preference of the editor's. */
  useShowVersionChanges: () => boolean;
  /** Selects what a duplicate created and brings it into view; the viewer duplicates nothing. */
  focusDuplicatedNodes: typeof focusDuplicatedNodes;
  /** A kind's commands change the diagram; the viewer applies none, so these do nothing there. */
  runKindOutcome: typeof runKindOutcome;
  /** Whether a kind took the rename (true) or leaves it to the plain rename (false). */
  commitKindName: typeof commitKindName;
  /** A hook, called once per panel: the same function for the life of the provider. */
  useTextLock: (elementId: string | null) => PanelTextLock;
  /** Makes another connection the selection (a related connection in the inspector). */
  selectEdge: (edgeId: string) => void;
  /** The tab last used for an element type: kept across elements by the editor and per viewer. */
  useStoredTab: UseStoredTab;
}

/** The remembered tab for `key` (undefined: none yet) and how to change it. */
export type UseStoredTab = (key: string) => readonly [string | undefined, (tab: string) => void];

/** Remembers the tab only while the panel is mounted: what a host that keeps none gets. */
const useLocalTab: UseStoredTab = () => useState<string | undefined>(undefined);

const NO_LOCK: PanelTextLock = { onFocus: () => {}, onBlur: () => {}, lockedBy: null };

export const DEFAULT_PANEL_EXTENSIONS: PanelExtensions = {
  CollabWarning: null,
  PluginSections: null,
  DiagramLinkField: null,
  ServiceLinkField: null,
  MultiSelect: null,
  focusDuplicatedNodes: () => {},
  runKindOutcome: () => {},
  commitKindName: () => false,
  useShowVersionChanges: () => true,
  useTextLock: () => NO_LOCK,
  useStoredTab: useLocalTab,
  selectEdge: () => {},
};

export const PanelExtensionsContext = createContext<PanelExtensions>(DEFAULT_PANEL_EXTENSIONS);

export const usePanelExtensions = (): PanelExtensions => useContext(PanelExtensionsContext);
