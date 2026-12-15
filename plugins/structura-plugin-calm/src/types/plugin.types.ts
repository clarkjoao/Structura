/**
 * AUTO-GENERATED — DO NOT EDIT BY HAND.
 * Verbatim copy of the host plugin API contract
 * (src/features/plugins/plugin.types.ts), synced via `npm run sync-types`.
 * It is the single source of truth for plugin/host type compatibility; edit the host
 * file and re-run the sync instead of changing this file.
 */

import type {
  ButtonHTMLAttributes,
  ComponentType as ReactComponentType,
  CSSProperties,
  HTMLAttributes,
  InputHTMLAttributes,
  LabelHTMLAttributes,
  ReactNode,
  RefAttributes,
  TextareaHTMLAttributes,
} from "react";
import type { NodeTypes } from "@xyflow/react";

/**
 * React component contract for a registered diagram node type. Spelled out from
 * `@xyflow/react` because this file is copied verbatim into every plugin
 * (`sync-types`): an `@/` import resolves only inside the host, so the copy did not
 * type-check.
 */
type DiagramNodeComponent = NodeTypes[string];

/**
 * Public surface of the Structura plugin system (RFC:
 * openspec/changes/archive/2026-07-03-add-plugin-system-foundation/design.md).
 * Everything in this file is an API contract versioned by STRUCTURA_PLUGIN_API_VERSION —
 * breaking changes here require a major version bump.
 */

export const STRUCTURA_PLUGIN_API_VERSION = "1.28.0";

export const KNOWN_PLUGIN_CAPABILITIES = [
  "canvas:node-types",
  /** v1.17 — `registerElementPack` / `registerShape`. */
  "canvas:elements",
  "io:importers",
  "io:exporters",
  "ui:panels",
  "ui:overlays",
  "events:diagram",
  "diagram:read",
  "diagram:write",
  "storage",
  "network",
  "files:folder",
  "llm:context",
  /** v1.23 — `registerLanguage` (ADR-0015). */
  "languages:register",
] as const;

export type PluginCapability = (typeof KNOWN_PLUGIN_CAPABILITIES)[number];

export interface PluginManifest {
  /** Unique id, npm-style or reverse-DNS (e.g. "structura-plugin-defectdojo"). */
  id: string;
  /** Display name (shown in the plugin manager UI). */
  name: string;
  /** Plugin's own version. MUST be valid semver. */
  version: string;
  author: string;
  description: string;
  /**
   * Semver range of the StructuraPlugin API the plugin supports (e.g. "^1.0").
   * Checked at registration; incompatible → not activated.
   */
  apiVersion: string;
  /**
   * Declared capabilities. Not enforced in the MVP (no sandbox) — declared anyway so the
   * plugin manager can display them and a future sandbox can enforce them without a
   * manifest format break.
   */
  capabilities: PluginCapability[];
  /** Entry point for future npm distribution; ignored for single-file MVP plugins. */
  entry?: string;
  /**
   * @deprecated since API 1.2.0. React is now shared as a host global that plugin bundles
   * bind to as a build-time external (see runtime-globals.ts), so plugins write ordinary
   * `import ... from "react"` and no longer need to request it here. Retained so existing
   * `uses: ["react"]` manifests keep validating.
   */
  uses?: string[];
}

/** Plain string, or per-locale map resolved against the active locale. */
export type LocalizedText = string | Partial<Record<"en" | "pt-BR", string>>;

/** Read-only projection of a diagram component handed to plugin code. */
export interface PluginComponentSnapshot {
  id: string;
  /** Domain component type (built-in or "<pluginId>/<name>"). */
  type: string;
  label: string;
  description: string;
  /** Containing panel/group id, or null at the diagram root (v1.1). */
  parentId: string | null;
  position: { x: number; y: number } | null;
  size: { width: number; height: number } | null;
  tags: readonly string[];
  serviceId: string | null;
  /** v1.10 — the catalog service drawn (lambda, dynamodb, …), or null. */
  cloudServiceId: string | null;
  /** v1.10 — the technology label, or null. */
  technology: string | null;
  /** v1.13 — the diagram this component opens (drill-down), or null. */
  linkedDiagramId: string | null;
  /** v1.27 — what a panel stands for (`quantum`, `bounded-context`, `system`, `network`), or null. */
  boundaryType?: string | null;
  /** v1.28 — the domain a panel names itself, or null (it then takes the group it sits in). */
  domain?: string | null;
}

export interface PluginConnectionSnapshot {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
  description: string | null;
  technology: string | null;
  /** v1.25 — synchronous or asynchronous; a plain edge is `"sync"`. */
  interaction?: PluginConnectionInteraction;
  /** v1.25 — what the connection is, or null when nothing says. */
  kind?: PluginConnectionKind | null;
}

/** v1.25 */
export type PluginConnectionInteraction = "sync" | "async";
/** v1.25 */
export type PluginConnectionKind = "call" | "event" | "command" | "dependency";

/** v1.25 — how a condition step forks: one way out (`alt`, `opt`, `loop`, …) or all (`par`). */
export type PluginFlowConditionKind = "alt" | "opt" | "loop" | "par" | "critical" | "break";

/** v1.25 — one step of a flow, read only. Absent text is null. */
export interface PluginFlowStepSnapshot {
  id: string;
  /** `action` (a message or an activity), `condition` (a fork with branches) or `note`. */
  kind: "action" | "condition" | "note";
  title: string | null;
  /** The element the step happens at. */
  componentId: string | null;
  /** The connection the step travels. */
  connectionId: string | null;
  note: string | null;
  description: string | null;
  payload: string | null;
  payloadDirection: "request" | "response" | null;
  duration: string | null;
  isAsync: boolean;
  /** The next step's id. */
  next: string | null;
  branches: Array<{ label: string; next: string }>;
  conditionKind: PluginFlowConditionKind | null;
  conditionLabel: string | null;
}

/** v1.25 — a recorded flow, read only. */
export interface PluginFlowSnapshot {
  id: string;
  name: string;
  description: string | null;
  entryStepId: string | null;
  /** In reading order: the entry first, then `next` and branches depth first, then the rest. */
  steps: PluginFlowStepSnapshot[];
}

export interface PluginServiceSnapshot {
  id: string;
  name: string;
  description: string;
  repositoryUrl: string;
  technology: readonly string[];
  owner: string | null;
  tags: readonly string[];
}

/** v1.14 — where a Version is in its lifecycle. */
export type PluginVersionStatus = "proposed" | "approved" | "in-progress" | "done";

/** v1.14 — the Version a diagram shows. */
export interface PluginActiveVersion {
  id: string;
  /** The stable key it was created with (`versions.upsert`), or null for a user's own Version. */
  key: string | null;
  status: PluginVersionStatus | null;
}

/** Read-only diagram projection handed to exporters. */
export interface DiagramSnapshot {
  id: string;
  name: string;
  description: string | null;
  /** v1.14 — the workspace folder the diagram is in; null at the top. */
  folderId?: string | null;
  /**
   * Since 1.14: the elements as the canvas shows them — with the active Version applied
   * (`activeVersion`), unless `getDiagram(id, { base: true })` asked for the base.
   */
  components: readonly PluginComponentSnapshot[];
  connections: readonly PluginConnectionSnapshot[];
  /** v1.14 — the Version applied to `components` / `connections`; null on the base. */
  activeVersion?: PluginActiveVersion | null;
  /**
   * v1.16 — the diagram's kind (ADR-0014), read only; absent on a freehand diagram. A kind
   * diagram can be in its kind's editor or edited freehand (`kindMode: "freehand"`), and its
   * kind may not be registered in this build (`kindAvailable: false`).
   */
  kind?: string;
  kindMode?: "kind" | "freehand";
  kindAvailable?: boolean;
  /** v1.25 — the diagram's recorded flows (with the active Version's elements). */
  flows?: readonly PluginFlowSnapshot[];
}

/**
 * v1.16 — what a position write did. On a diagram whose kind places its elements (in its kind's
 * editor), positions are left unchanged and `refused` says why.
 */
export interface PluginMoveResult {
  refused?: "kind_controls_layout";
}

/** v1.14 — options of `getDiagram`. */
export interface PluginGetDiagramOptions {
  /** The base, ignoring the active Version. */
  base?: boolean;
  /** The Version with this key applied, whether shown or not (the base when there is none). */
  version?: string;
}

/** Whitelisted component fields a plugin may patch (applied via store actions, undoable). */
export interface PluginComponentPatch {
  name?: string;
  description?: string;
  tags?: string[];
}

/** Whitelisted service fields a plugin may patch (applied via store actions, undoable). */
export interface PluginServicePatch {
  name?: string;
  description?: string;
  repositoryUrl?: string;
  technology?: string[];
  owner?: string;
  tags?: string[];
}

/**
 * New component returned by an importer. `key` is plugin-local: the host assigns real ids
 * and resolves connection endpoints against keys (new components) or existing component ids.
 */
/** v1.26 — one column of an imported `db-table`. */
export interface PluginTableColumn {
  name: string;
  /** `string`, `int`, `uuid`… as written; empty when absent. */
  dataType?: string;
  primaryKey?: boolean;
  foreignKey?: boolean;
  unique?: boolean;
  nullable?: boolean;
}

/** v1.24 — the shape of a flowchart element (`type: "process-node"`). */
export type PluginFlowShape =
  | "rectangle"
  | "rounded"
  | "stadium"
  | "diamond"
  | "hexagon"
  | "parallelogram"
  | "cylinder"
  | "circle"
  | "subroutine"
  | "start"
  | "end"
  | "document"
  | "event"
  | "junction-and"
  | "junction-or"
  | "annotation"
  | "evidence";

export interface PluginComponentInput {
  key: string;
  name: string;
  /**
   * Kept when it is a C4 type, `"panel"`, `"text"` (since 1.12; its text is `name`), a catalog family category (`"aws-database"`,
   * `"gcp-compute"`, `"oss-messaging"`, …) or a plugin node type `"<pluginId>/<name>"`;
   * anything else, or omitted, becomes `"unknown"`.
   */
  type?: string;
  description?: string;
  /**
   * The component to nest this one in (since 1.3): another input's `key`, or an existing
   * component id from ImportContext. Ignored — the component lands at the top level — when
   * the parent is missing, cannot hold this type, or the parent keys form a cycle.
   */
  parentKey?: string;
  /** Catalog service of a catalog family component, e.g. "dynamodb" (since 1.3). */
  cloudServiceId?: string;
  /**
   * Shape of a `process-node` (since 1.24): a flowchart step, decision, start, store… An unknown
   * shape becomes `rectangle`; on any other type it is ignored.
   */
  flowShape?: PluginFlowShape;
  /**
   * Columns of a `db-table` (since 1.26), in order; the table's name is `name`. Ignored on any
   * other type.
   */
  columns?: PluginTableColumn[];
  /**
   * Kind of a `panel` (since 1.12): `"vpc"`, `"public-subnet"`, `"private-subnet"`,
   * `"availability-zone"`, `"auto-scaling-group"`, `"eks-cluster"`, `"ecs-cluster"`,
   * `"swimlane"`; anything else is a default panel.
   */
  panelKind?: string;
  /**
   * What a `panel` stands for (since 1.27, ADR-0017): `"quantum"`, `"bounded-context"`,
   * `"system"` or `"network"`. Drawn with the type's outline and listed in the legend. Ignored on
   * any other type, and dropped when it is not one of these.
   */
  boundaryType?: string;
  /**
   * The domain a `panel` belongs to (since 1.28): a name. It colours the panel and lists in the
   * legend like the domain of the group the panel sits in, without nesting it in a panel. Ignored
   * on any other type; blank is dropped.
   */
  domain?: string;
  /**
   * A custom icon from the user's icon library (since 1.27): an id `ImportContext.resolveIcon`
   * returned. Ignored when no such icon exists.
   */
  iconId?: string;
  /** Technology label of a C4 or catalog component (since 1.3). */
  technology?: string;
  /**
   * The diagram this component opens, as the host's drill-down (since 1.13): an id from
   * `createDiagram` or `getDiagram`. Ignored when no such diagram exists.
   */
  linkedDiagramId?: string;
  /** Relative to the parent when `parentKey` is honoured; otherwise canvas coordinates. */
  x: number;
  y: number;
  width?: number;
  height?: number;
}

export interface PluginConnectionInput {
  /** A PluginComponentInput.key or an existing component id from ImportContext. */
  source: string;
  /** A PluginComponentInput.key or an existing component id from ImportContext. */
  target: string;
  label?: string;
  /** v1.25 — names the connection for flow steps (`PluginFlowStepInput.connectionKey`). */
  key?: string;
  /** v1.26 — `HTTPS`, `gRPC`, `SQL`… */
  technology?: string;
  /** v1.25 */
  interaction?: PluginConnectionInteraction;
  /** v1.25 */
  kind?: PluginConnectionKind;
}

/** v1.25 — one step of an imported flow. `next` and branch targets are other steps' `key`s. */
export interface PluginFlowStepInput {
  key: string;
  /** Defaults to `action`. */
  kind?: "action" | "condition" | "note";
  title?: string;
  /** A PluginComponentInput.key or an existing component id. */
  componentKey?: string;
  /** A PluginConnectionInput.key or an existing connection id. */
  connectionKey?: string;
  note?: string;
  description?: string;
  payload?: string;
  payloadDirection?: "request" | "response";
  duration?: string;
  isAsync?: boolean;
  next?: string;
  branches?: Array<{ label: string; next: string }>;
  conditionKind?: PluginFlowConditionKind;
  conditionLabel?: string;
}

/** v1.25 — a flow created with an import, in the same undo step. */
export interface PluginFlowInput {
  name: string;
  description?: string;
  /** The first step's key; defaults to the first step listed. */
  entryKey?: string;
  steps: PluginFlowStepInput[];
}

export interface ImportContext {
  /** Read-only snapshots of the target diagram, for merge/dedupe decisions. */
  existingComponents: Readonly<Record<string, PluginComponentSnapshot>>;
  existingConnections: Readonly<Record<string, PluginConnectionSnapshot>>;
  /** Canvas position where imported content should be anchored. */
  anchor: { x: number; y: number };
  /**
   * v1.27 — the id of the icon named `name` in the user's icon library (case-insensitive), or
   * null. Hand it back as a component's `iconId`. Absent where there is no library (validation).
   */
  resolveIcon?(name: string): string | null;
}

export interface ImportResult {
  components: PluginComponentInput[];
  connections: PluginConnectionInput[];
  warnings: string[];
  /** v1.25 — flows over the imported (or existing) elements. Not written while a Version is shown. */
  flows?: PluginFlowInput[];
}

export interface ImporterContribution {
  id: string;
  label: LocalizedText;
  /** Extensions without dot, e.g. ["mmd", "mermaid"]. */
  extensions: string[];
  /** Optional content sniffing when the extension is ambiguous. */
  canImport?(fileName: string, contents: string): boolean;
  import(contents: string, ctx: ImportContext): ImportResult | Promise<ImportResult>;
}

/**
 * v1.23 — text languages (ADR-0015). The host knows no architecture language: a language — the
 * host's own (Mermaid) or a plugin's — is a contribution through this one contract, and every
 * surface that recognises, validates, imports or exports text asks the language registry.
 *
 * A language is the importer/exporter vocabulary plus what an agent needs to correct its own
 * output: recognition, coded and located problems, and a guide to read before writing.
 */

/** Display text: `{ text }` with the plugin's own translations (`{ key }` is the host's i18n). */
export type LanguageText =
  { key: string; values?: Record<string, string | number> } | { text: LocalizedText };

export type LanguageProblemSeverity = "error" | "warning" | "info";

export interface LanguageProblem {
  /**
   * Stable, language-scoped, UPPER_SNAKE (`MMD_UNKNOWN_HEADER`, `OPSCR_SCHEMA`). Agents rely on
   * it, so renaming one is a breaking change for that language.
   */
  code: string;
  severity: LanguageProblemSeverity;
  /** 1-based; absent when the problem is about the whole text. */
  line?: number;
  /** 1-based; absent when only the line is known. */
  column?: number;
  message: LanguageText;
  /** What to change, written for an agent as much as for a person. */
  hint?: LanguageText;
}

export interface LanguageContribution {
  /**
   * Built-in: lowercase kebab-case (`mermaid`). A plugin passes `<kebab-id>` or
   * `<pluginId>:<kebab-id>`; the host prefixes the plugin id when it is missing.
   */
  id: string;
  label: LanguageText;
  /** File extensions without the dot; at least one. The first is the export's. */
  extensions: string[];
  mime: string;
  /** Cheap recognition of pasted or opened text. Must not throw. */
  detect(text: string): boolean;
  validate(text: string): LanguageProblem[] | Promise<LanguageProblem[]>;
  /**
   * Text → the importer vocabulary, inserted through the plugin import path as one undo step.
   * Never runs a layout engine of its own: place through `api.layout.place`.
   */
  parse?(text: string, ctx: ImportContext): ImportResult | Promise<ImportResult>;
  /** Diagram → text, for the way back. */
  serialize?(
    diagram: DiagramSnapshot,
  ): string | PluginExportFile[] | Promise<string | PluginExportFile[]>;
  /** Markdown for agents: syntax, what maps to which element, examples. English. */
  guide: string | (() => Promise<string>);
}

/** v1.14 — what a workspace importer is handed when the user picks it. */
export interface WorkspaceImportContext {
  /** The host's language, e.g. "pt-BR". */
  locale: string;
  /** The workspace folder the user is in (the new diagrams' parent), or null at the top. */
  folderId: string | null;
}

/** v1.14 — what a workspace import made: the diagram to open, and the plugin's pane beside it. */
export interface WorkspaceImportResult {
  diagramId: string;
  /** Id of one of the plugin's `document-pane` panels, opened beside the diagram. */
  openPane?: string;
}

/**
 * v1.14 — capability "io:importers". An import offered on the workspace home that sets up a
 * whole source (a folder, say) instead of reading one file into the active diagram: the plugin
 * asks what it needs (from the user's click), creates diagrams and folders, and names the
 * diagram to open.
 */
export interface WorkspaceImporterContribution {
  id: string;
  label: LocalizedText;
  description?: LocalizedText;
  /** Resolves to null when the user cancelled; a thrown error's message is shown to the user. */
  run(context: WorkspaceImportContext): Promise<WorkspaceImportResult | null>;
}

export interface ExporterContribution {
  id: string;
  label: LocalizedText;
  /** File extension without dot, e.g. "puml". */
  extension: string;
  mime: string;
  /**
   * Receives a read-only diagram snapshot, returns the file content. Since 1.15 it may return
   * several files (`PluginExportFile[]`): the host downloads them together as a zip, each under
   * its relative path. A single string keeps the old behaviour (`<diagram>.<extension>`).
   */
  export(
    diagram: DiagramSnapshot,
  ): string | PluginExportFile[] | Promise<string | PluginExportFile[]>;
}

/** v1.15 — one file of a multi-file export. */
export interface PluginExportFile {
  /** Path inside the zip, POSIX, relative (`shop.opscr.yaml`, `initiatives/x/initiative.opscr.yaml`). */
  path: string;
  content: string;
}

export type PluginPanelSlot =
  | "element-inspector"
  | "services-import"
  /** @deprecated Prefer `services-import`. Accepted for one release. */
  | "service-registry-import"
  | "canvas-toolbar"
  /**
   * v1.4 — a pane docked beside the canvas, opened from a canvas-toolbar toggle titled with
   * the contribution's `title`. One document pane is open at a time.
   */
  | "document-pane";

/**
 * Context handed to every plugin panel, whatever slot it fills. v1.2 unified the former
 * split between inspector and toolbar contexts into this single shape so a `PanelContribution`
 * component is typed the same regardless of slot. Fields that don't apply to a slot are
 * still present with safe values (empty selection / null service on the canvas-toolbar slot).
 */
export interface PluginPanelContext {
  /** Read-only snapshot of the current selection (element-inspector slot; [] elsewhere). */
  selection: readonly PluginComponentSnapshot[];
  /** Read-only snapshot of the service being viewed (services-import slot; null elsewhere). */
  service: PluginServiceSnapshot | null;
  /** Sanctioned mutations — routed through store actions, pushHistory included. */
  updateComponent(id: string, patch: PluginComponentPatch): void;
  updateService(id: string, patch: PluginServicePatch): void;
  /** Current locale ("en" | "pt-BR"), so plugins can localize their own text. */
  locale: string;
  /** Whether the host canvas is in edit mode (canvas-toolbar slot); other slots pass true. */
  isEditMode: boolean;
}

export interface PluginPanelProps {
  context: PluginPanelContext;
}

export interface PanelContribution {
  id: string;
  slot: PluginPanelSlot;
  title: LocalizedText;
  /**
   * v1.16 — the diagram kinds the panel shows for (ADR-0014): kind ids, with `"freehand"` for
   * diagrams that have none. Absent shows it for every diagram, as before.
   */
  appliesTo?: { kinds?: readonly string[] };
  /** React component; rendered inside the host slot, error-boundaried. */
  component: ReactComponentType<PluginPanelProps>;
}

// =============================================================================
// Overlay Types (Toast & Modal)
// =============================================================================

/** Options for displaying a toast notification. */
export interface ToastOptions {
  /** Toast type determines color/icon: "success" | "error" | "info" | "warning" */
  type: "success" | "error" | "info" | "warning";
  /** Required title text */
  title: string;
  /** Optional description/body text */
  description?: string;
  /** Optional action button */
  action?: {
    label: string;
    onClick: () => void;
  };
  /** Duration in ms before auto-dismiss (default: 5000, 0 = persistent) */
  duration?: number;
}

/** Internal toast entry with generated ID */
export interface ToastEntry extends ToastOptions {
  id: string;
  createdAt: number;
}

/** Options for opening a modal dialog. */
export interface ModalOptions {
  /** Modal title displayed in header */
  title: string;
  /** React component for modal content */
  content: React.ComponentType<{ onClose: () => void }>;
  /** Optional callback when modal is closed */
  onClose?: () => void;
  /** Modal size: "sm" (400px) | "md" (500px, default) | "lg" (700px) */
  size?: "sm" | "md" | "lg";
}

/**
 * @deprecated since API 1.2.0 — merged into {@link PluginPanelContext}. Kept as an alias so
 * pre-1.2 toolbar panels keep compiling; new code should use PluginPanelContext.
 */
export type PluginToolbarContext = PluginPanelContext;

export interface PluginNodeTypeDescriptor {
  /**
   * React Flow type id. MUST be namespaced "<pluginId>/<name>" (host validates the prefix)
   * so plugin types can never collide with built-ins or other plugins.
   */
  rfType: string;
  /** React component rendered for the node (canvas node-type contract). */
  component: DiagramNodeComponent;
  /** Domain component type this descriptor matches, namespaced the same way. */
  componentType: string;
  zIndex?: number;
  connectable?: boolean;
  canHaveParent?: boolean;
  canBeParent?: boolean;
  buildData: (comp: PluginComponentSnapshot) => Record<string, unknown>;
  defaultSize?: { width: number; height: number };
  defaultData?: Record<string, unknown>;
  draggable?: boolean;
  selectable?: boolean;
}

/** v1.17 — text in both host locales. */
export interface PluginLocalizedLabel {
  en: string;
  "pt-BR": string;
}

/** v1.17 — one category of a plugin's element pack: an element type `<pluginId>/<id>`. */
export interface PluginElementPackCategory {
  /** Lowercase letters, digits and dashes. */
  id: string;
  label: PluginLocalizedLabel;
  description: PluginLocalizedLabel;
  /** `H S% L%` (as the theme tokens) or a hex colour; `dark` defaults to `light`. */
  accent: { light: string; dark?: string };
  /** The vendor's own name for the category, where it differs from the label. */
  vendorName?: string;
}

/** v1.17 — one service of a category, offered as its own catalog entry. */
export interface PluginElementPackService {
  /** Stored on the component as its catalog service id. */
  id: string;
  /** Proper noun, shown as written. */
  name: string;
  /** The category's `id`. */
  category: string;
  /** A key of `PluginElementPack.icons`. */
  icon: string;
  description?: PluginLocalizedLabel;
  /** Catalog concepts ("queue", "database", …) the search and the assistant match on. */
  concepts?: string[];
  searchKeys?: string[];
}

/**
 * v1.17 — an SVG shape: its outline (path data only, in `viewBox` units) is stretched to the
 * node, the node's name drawn inside. Element type `<pluginId>/<id>`.
 */
export interface PluginShape {
  id: string;
  label: PluginLocalizedLabel;
  description?: PluginLocalizedLabel;
  /** `minX minY width height`. */
  viewBox: string;
  /** SVG path `d` strings — commands and numbers only. */
  paths: string[];
  size?: { width: number; height: number };
  searchKeys?: string[];
}

/**
 * v1.17 — capability "canvas:elements". A family of catalog elements (cards with an icon, like
 * the AWS services) and shapes, offered in the palette, the element catalog, search and the
 * assistant. Same format as the host's built-in packs (`elements/packs/<id>/pack.json`).
 */
export interface PluginElementPack {
  /** Must equal the plugin's manifest id. */
  id: string;
  label: PluginLocalizedLabel;
  /** Catalog group heading; `label` when absent. */
  groupLabel?: PluginLocalizedLabel;
  categories?: PluginElementPackCategory[];
  services?: PluginElementPackService[];
  shapes?: PluginShape[];
  /** Category ids listed first. */
  primaryCategories?: string[];
  /** Service ids the catalog lists first. */
  spotlightServices?: string[];
  /** SVG markup by icon name; sanitized by the host. */
  icons?: Record<string, string>;
}

// =============================================================================
// UI kit (v1.18) — the host's design system, as `api.ui.*` and `@structura/ui`
// =============================================================================

/** v1.18 — what every kit component accepts for layout, besides its own props. */
export interface PluginUiStyleProps {
  className?: string;
  style?: CSSProperties;
}

/** v1.18 — the host's button. */
export interface PluginButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, RefAttributes<HTMLButtonElement> {
  variant?: "default" | "secondary" | "outline" | "ghost" | "destructive" | "link";
  size?: "default" | "sm" | "lg" | "icon";
}

export type PluginInputProps = InputHTMLAttributes<HTMLInputElement> &
  RefAttributes<HTMLInputElement>;
export type PluginTextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> &
  RefAttributes<HTMLTextAreaElement>;
export type PluginLabelProps = LabelHTMLAttributes<HTMLLabelElement>;

/** v1.18 — a form row: label, the control (children), and a hint or an error under it. */
export interface PluginFieldProps extends PluginUiStyleProps {
  label: ReactNode;
  /** The control's id; the label points at it. */
  htmlFor?: string;
  hint?: ReactNode;
  /** Shown instead of the hint, in the destructive colour. */
  error?: ReactNode;
  children: ReactNode;
}

export interface PluginCheckboxProps extends PluginUiStyleProps {
  id?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  "aria-label"?: string;
}

export type PluginSwitchProps = PluginCheckboxProps;

export interface PluginSelectOption {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}

/** v1.18 — a single-choice list: options in, the picked value out. */
export interface PluginSelectProps extends PluginUiStyleProps {
  id?: string;
  options: readonly PluginSelectOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Shown while nothing is picked; the host's "Select…" when absent. */
  placeholder?: ReactNode;
  disabled?: boolean;
  "aria-label"?: string;
}

export interface PluginBadgeProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "secondary" | "destructive" | "outline";
}

export interface PluginCardProps extends PluginUiStyleProps {
  title?: ReactNode;
  description?: ReactNode;
  /** Actions under the content, right-aligned. */
  footer?: ReactNode;
  children?: ReactNode;
}

export interface PluginTab {
  value: string;
  label: ReactNode;
  content: ReactNode;
  disabled?: boolean;
}

export interface PluginTabsProps extends PluginUiStyleProps {
  tabs: readonly PluginTab[];
  value?: string;
  /** The first tab when absent. */
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}

/** v1.18 — a hint on hover or focus of `children` (one element). */
export interface PluginTooltipProps {
  content: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  children: ReactNode;
}

export interface PluginSeparatorProps extends PluginUiStyleProps {
  orientation?: "horizontal" | "vertical";
}

/** v1.18 — children in a row or a column, with a gap in the host's spacing scale. */
export interface PluginStackProps extends PluginUiStyleProps {
  direction?: "row" | "column";
  /** Multiples of 4px; 2 (8px) when absent. */
  gap?: 0 | 1 | 2 | 3 | 4 | 6 | 8;
  align?: "start" | "center" | "end" | "stretch";
  justify?: "start" | "center" | "end" | "between";
  wrap?: boolean;
  children?: ReactNode;
}

/**
 * v1.18 — the host components a plugin may render, with the host's theme (light and dark),
 * focus rings and disabled states. The same objects as `api.ui.*` and `@structura/ui`.
 * Anything else: style with the theme tokens, e.g. `hsl(var(--muted-foreground))`.
 */
export interface PluginUiKit {
  Button: ReactComponentType<PluginButtonProps>;
  Input: ReactComponentType<PluginInputProps>;
  Textarea: ReactComponentType<PluginTextareaProps>;
  Label: ReactComponentType<PluginLabelProps>;
  Field: ReactComponentType<PluginFieldProps>;
  Checkbox: ReactComponentType<PluginCheckboxProps>;
  Switch: ReactComponentType<PluginSwitchProps>;
  Select: ReactComponentType<PluginSelectProps>;
  Badge: ReactComponentType<PluginBadgeProps>;
  Card: ReactComponentType<PluginCardProps>;
  Tabs: ReactComponentType<PluginTabsProps>;
  Tooltip: ReactComponentType<PluginTooltipProps>;
  Separator: ReactComponentType<PluginSeparatorProps>;
  Stack: ReactComponentType<PluginStackProps>;
}

/** v1.4 — a problem shown on a line of `CodeEditor`. Lines are 1-based. */
export interface PluginEditorMarker {
  line: number;
  message: string;
  severity: "error" | "warning" | "info";
}

/** v1.4 — props of the host's code editor (`api.ui.CodeEditor`). */
export interface PluginCodeEditorProps {
  value: string;
  /** Monaco language id, e.g. "yaml". */
  language?: string;
  onChange?: (value: string) => void;
  /** Called on Ctrl/Cmd+S inside the editor. */
  onSave?: () => void;
  readOnly?: boolean;
  markers?: readonly PluginEditorMarker[];
  /** CSS height; fills its container by default. */
  height?: string | number;
  /** v1.5 — F2 "Rename symbol" in this editor, answered by the plugin. */
  rename?: PluginEditorRename;
  /**
   * v1.11 — the file the text is. Each path keeps its own undo history, cursor and scroll, so
   * one editor can switch between files; make it unique to the plugin and the document.
   */
  path?: string;
  /** v1.11 — puts the cursor on this 1-based line and scrolls to it; a new `token` does it again. */
  revealLine?: { line: number; token: number } | null;
  /**
   * v1.11 — the user moved the cursor to this 1-based line, with a click or the arrow keys: not
   * by typing, pasting or undoing, nor through `revealLine` or a new value.
   */
  onCursorLine?: (line: number) => void;
  /**
   * v1.11 — shows a comparison instead: this text, read-only, against `value`, editable — side
   * by side when there is room, interleaved in one column when not.
   */
  original?: string;
}

/** v1.11 — what is selected on the canvas of the active diagram. */
export interface PluginCanvasSelection {
  componentIds: readonly string[];
  /** The primary selected connection, or null. */
  connectionId: string | null;
  /** v1.22 — every selected connection (the primary among them); empty when none. */
  connectionIds: readonly string[];
}

/** v1.11 — capability "diagram:read". The editor canvas, for plugins that show where its elements come from. */
export interface PluginCanvas {
  getSelection(): PluginCanvasSelection;
  /** Called on every change of the selection. Returns unsubscribe. */
  onSelectionChange(listener: (selection: PluginCanvasSelection) => void): () => void;
  /**
   * Lights these elements, as a click on a connection lights its ends (the rest dims), and
   * brings them into view when they are not. Ids not on the canvas are ignored; nothing clears
   * it. The selection is left as it is.
   */
  highlight(target: { componentIds?: readonly string[]; connectionIds?: readonly string[] }): void;
}

/** v1.5 — a symbol the editor can rename, as UTF-16 offsets into the editor's text. */
export interface PluginRenameSymbol {
  start: number;
  end: number;
  text: string;
}

/** v1.5 — what F2 does in a plugin's code editor. */
export interface PluginEditorRename {
  /** The renameable symbol at `offset`, or null when there is none. */
  resolve(offset: number): PluginRenameSymbol | null;
  /**
   * Renames the symbol at `offset` (the plugin applies the change itself, e.g. across files).
   * Resolves to a message to refuse the rename, shown in the editor, or to nothing.
   */
  rename(offset: number, newName: string): void | string | Promise<void | string>;
}

/**
 * v1.4 — capability "files:folder". One folder the user picked: its top-level text files.
 * Names are plain file names; anything that would leave the folder is rejected.
 */
export interface PluginFolder {
  readonly name: string;
  /**
   * Top-level file names. v1.14 — `{ recursive: true }`: every file in the folder and its
   * sub-folders, as POSIX paths relative to it (`initiatives/x/initiative.opscr.yaml`), sorted.
   * Since 1.14 `read` and `write` accept such paths; one that would leave the folder is
   * rejected, and `write` creates missing sub-folders.
   */
  list(options?: PluginFolderListOptions): Promise<string[]>;
  /**
   * v1.9 — top-level files with last-modified time (ms) and size, sorted by name: a cheap way
   * to notice changes made outside the app (another editor, git) without reading every file.
   * v1.14 — `{ recursive: true }` covers sub-folders too; `name` is then the relative path.
   */
  stats(
    options?: PluginFolderListOptions,
  ): Promise<Array<{ name: string; lastModified: number; size: number }>>;
  read(fileName: string): Promise<string>;
  write(fileName: string, text: string): Promise<void>;
  /**
   * v1.14 — deletes a file, or with `{ recursive: true }` a sub-folder and everything in it.
   * A path that does not exist is not an error.
   */
  remove(path: string, options?: PluginFolderListOptions): Promise<void>;
}

/** v1.14 — options of `PluginFolder.list`. */
export interface PluginFolderListOptions {
  recursive?: boolean;
}

/** v1.6 — what a chat context is told about the turn. */
export interface PluginChatTurnInput {
  diagramId: string;
  /** The app language the reply should be written in. */
  locale: "en" | "pt-BR";
  /** 0 for the user's message; 1, 2… for retries the context asked for. */
  attempt: number;
  maxAttempts: number;
}

/**
 * v1.7 — what a reply changed, shown as pending (highlighted, Keep / Discard) and focused on
 * the canvas until the user decides.
 */
export interface PluginChatPreview {
  /** Components the reply created or changed. */
  componentIds: string[];
  /** Connections the reply created. */
  connectionIds: string[];
  /** Title of the suggestion card in the chat. */
  title: string;
  /** Called on Keep. */
  keep?: () => void;
  /**
   * Called on Discard: undo the reply. Resolve to a message to refuse (it is shown, and the
   * change is kept). Without it, Discard is not offered.
   */
  discard?: () => void | string | Promise<void | string>;
}

/** v1.6 — the outcome of one model reply. */
export interface PluginChatTurnResult {
  /** Text shown in the thread as the assistant's message. */
  reply: string;
  /** v1.7 — the change to show as pending. */
  preview?: PluginChatPreview;
  /**
   * Sent back to the model as the next user turn (not shown), e.g. validation errors to fix.
   * Ignored once `attempt` reaches `maxAttempts - 1`.
   */
  retry?: string;
}

/**
 * v1.6 — capability "llm:context". Takes over the chat for the diagrams it applies to: its
 * system prompt replaces the built-in one and it handles the model's replies itself.
 */
/** v1.8 — how the chat presents itself while a context applies. */
export interface PluginChatPresentation {
  /** Shown in the chat header instead of "Diagram assistant", e.g. "opscr · my-folder". */
  title: string;
  /** Empty-state line under the title. */
  subtitle?: string;
  /** Empty-state suggestions; clicking one sends it as the user's message. */
  suggestions?: string[];
}

export interface PluginChatContext {
  id: string;
  appliesTo(diagramId: string): boolean;
  /** v1.8 — the chat's title and suggestions while this context applies. */
  presentation?(input: { diagramId: string; locale: "en" | "pt-BR" }): PluginChatPresentation;
  /**
   * v1.8 — call `listener` whenever `appliesTo` or `presentation` may answer differently (e.g.
   * a folder was opened), so the chat updates. Returns an unsubscribe function.
   */
  subscribe?(listener: () => void): () => void;
  systemPrompt(input: PluginChatTurnInput): string | Promise<string>;
  handleReply(
    text: string,
    input: PluginChatTurnInput,
  ): PluginChatTurnResult | Promise<PluginChatTurnResult>;
}

/** v1.4 — capability "files:folder". Folders are remembered per plugin and binding id. */
export interface PluginFiles {
  /** False where the browser cannot pick folders (no File System Access API). */
  isSupported(): boolean;
  /** Ask the user for a folder and remember it under `bindingId`. Null if cancelled. */
  pick(bindingId: string): Promise<PluginFolder | null>;
  /**
   * The folder remembered under `bindingId`, once the user grants permission again (the
   * browser may prompt, so call it from a user gesture). Null when there is none.
   */
  open(bindingId: string): Promise<PluginFolder | null>;
  forget(bindingId: string): Promise<void>;
  /**
   * v1.14 — remember the folder of `fromBindingId` under `toBindingId` instead (a folder picked
   * before the diagram it binds existed). False when there is none under `fromBindingId`.
   */
  move(fromBindingId: string, toBindingId: string): Promise<boolean>;
  /** v1.14 — the two binding ids remember the same folder on disk. */
  isSame(aBindingId: string, bBindingId: string): Promise<boolean>;
}

/** v1.4 — changes to the ACTIVE diagram applied as one history step (`applyChanges`). */
export interface PluginDiagramChanges {
  /** Component ids to remove, with their connections. */
  remove?: string[];
  /** Connection ids to remove. */
  disconnect?: string[];
  update?: Array<{
    id: string;
    name?: string;
    description?: string;
    technology?: string;
    /** Catalog service; "" clears it. */
    cloudServiceId?: string;
    /** The diagram the component opens (since 1.13); "" clears it. */
    linkedDiagramId?: string;
  }>;
  move?: Array<{ id: string; x: number; y: number; width?: number; height?: number }>;
  /** New components, as importers return them (type policy and nesting included). */
  add?: PluginComponentInput[];
  /** New connections; ends are `add` keys or existing component ids. */
  connect?: PluginConnectionInput[];
}

/** v1.13 — where `applyChanges` writes. */
export interface PluginApplyOptions {
  /** The diagram to change; the active one when omitted. */
  diagramId?: string;
  /** v1.14 — the base, even while the canvas shows a Version (otherwise changes land in it). */
  base?: boolean;
  /**
   * v1.14 — `applyChanges` only: into this Version (by key, created when absent, owned by the
   * calling plugin) instead of the active context; edits of base elements are copied into it.
   * `name` / `status` update it when given (`status: null` clears it).
   */
  version?: { key: string; name?: string; status?: PluginVersionStatus | null };
}

/** v1.13 — a new diagram (`createDiagram`). */
export interface PluginDiagramInput {
  name: string;
  description?: string;
  /** C4 level, e.g. "context", "container", "component" or "deployment"; "container" by default. */
  level?: string;
  /** v1.14 — the workspace folder to put it in (`createFolder`); the top when omitted. */
  folderId?: string | null;
}

/** v1.14 — a new workspace folder (`createFolder`). */
export interface PluginFolderInput {
  name: string;
  /** The folder to nest it in; the top when omitted. */
  parentId?: string | null;
}

export interface PluginDiagramChangesResult {
  /** The component id created for each `add` key. */
  idsByKey: Record<string, string>;
  /** Per `connect` entry, in order: the connection created, or null when its ends did not resolve. */
  connectionIds: Array<string | null>;
  /**
   * v1.16 — set when `move` entries were left unapplied because the diagram's kind places its
   * elements (ADR-0014); the rest of the changes were applied, and the kind arranges them.
   */
  movesRefused?: "kind_controls_layout";
}

/** v1.14 — element ids, by what a Version does to them. */
export interface PluginVersionElementIds {
  componentIds: readonly string[];
  connectionIds: readonly string[];
}

/** v1.14 — one Version of a diagram. */
export interface PluginVersionSnapshot {
  id: string;
  key: string | null;
  name: string;
  status: PluginVersionStatus | null;
  /** The plugin that owns it (its merge, rename and delete go to that plugin), or null. */
  ownerPluginId: string | null;
  added: PluginVersionElementIds;
  /** Base elements the Version replaces with its own copy. */
  modified: PluginVersionElementIds;
  removed: PluginVersionElementIds;
  /** Ids of modified elements whose base changed (or vanished) since the copy. */
  conflicts: readonly string[];
}

/** v1.14 — the whole content of a Version, relative to the diagram's base. */
export interface PluginVersionDiff {
  add?: PluginComponentInput[];
  /** Ends are `add` keys or existing component ids. */
  connect?: PluginConnectionInput[];
  /** Base components replaced in the Version: the base copy with these fields changed. */
  modify?: PluginDiagramChanges["update"];
  /** Base component ids the Version hides, with their connections. */
  remove?: string[];
  /** Base connection ids the Version hides. */
  disconnect?: string[];
  /** Positions inside the Version (of added nodes, or overrides of base nodes). */
  move?: PluginDiagramChanges["move"];
}

/** v1.14 — a Version a plugin owns, written whole by `versions.upsert`. */
export interface PluginVersionInput {
  /** Stable id from the plugin's source (an opscr initiative name); the same in every diagram. */
  key: string;
  name: string;
  status?: PluginVersionStatus;
  diff: PluginVersionDiff;
}

/** v1.14 — what the user did to one of the plugin's Versions; the plugin carries it out. */
export type PluginVersionAction =
  | { type: "merge" | "delete"; diagramId: string; key: string }
  | { type: "rename"; diagramId: string; key: string; name: string }
  /** The user set the Version's status in the Versions panel (null: no status). */
  | { type: "status"; diagramId: string; key: string; status: PluginVersionStatus | null }
  | { type: "create"; diagramId: string };

/**
 * v1.14 — capabilities "diagram:read" (list) and "diagram:write" (the rest). Versions are per
 * diagram; a plugin keeps one source item (an initiative) in several diagrams under one `key`.
 */
export interface PluginVersions {
  list(diagramId?: string): PluginVersionSnapshot[];
  /**
   * Creates the Version with `input.key`, or replaces its whole content, against the current
   * base: `modify` copies each base element and patches the copy, recording its base hash. The
   * Version is owned by the calling plugin. One history step. Returns the Version id, or null
   * when the diagram does not exist.
   */
  upsert(input: PluginVersionInput, options?: PluginApplyOptions): string | null;
  /** Deletes the Version with that key (no-op when there is none). */
  remove(key: string, options?: PluginApplyOptions): void;
  /** Shows the Version with that key, or the base for null. */
  setActive(key: string | null, options?: PluginApplyOptions): void;
  /**
   * The user's merge / rename / delete on this plugin's Versions, and "New version" on a diagram
   * that has them, instead of the store changing. Returns unsubscribe.
   */
  onAction(handler: (action: PluginVersionAction) => void): () => void;
}

/** Plugin-scoped persistent key-value storage, namespaced per plugin id. */
export interface PluginStorage {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}

/**
 * v1.19 — a graph for the host's layout engine: boxes and edges, no diagram. Sizes are the
 * plugin's; the engine places the boxes it is given and fits a node with children around them.
 */
export interface PluginLayoutGraph {
  nodes: Array<{
    id: string;
    /** Containment parent; one that is not in `nodes` makes the node a root. */
    parentId: string | null;
    width: number;
    height: number;
    /**
     * Where the node is drawn now, relative to its parent. When any node has one, the engine
     * keeps the order of what is drawn instead of choosing its own.
     */
    position?: { x: number; y: number };
  }>;
  /** An edge whose ends are not both in `nodes` is ignored. */
  edges: Array<{
    id: string;
    sourceId: string;
    targetId: string;
    /**
     * v1.20 — the text the canvas draws on this edge, and its technology line. The engine
     * reserves room for that pill between the two ends, sized the way the canvas sizes it, so a
     * labelled edge is laid out as the canvas's Arrange lays it out. Absent: no label drawn.
     */
    label?: string;
    technology?: string;
  }>;
}

export interface PluginLayoutBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PluginLayoutResult {
  /**
   * By node id: the position relative to its parent (a root's relative to the layout origin)
   * and the size the layout settled on — a node with children comes back sized to hold them.
   * Edge routes are not returned: the canvas routes connections itself.
   */
  boxes: Record<string, PluginLayoutBox>;
}

/**
 * v1.19 — the canvas's layout engine (ELK, left to right, the Arrange spacing), so a plugin lays
 * out with the host's engine instead of bundling one. No capability: it reads and writes nothing.
 */
export interface PluginLayout {
  /** Malformed nodes (no id, no finite size) and edges (an end not in `nodes`) are dropped. */
  arrange(graph: PluginLayoutGraph): Promise<PluginLayoutResult>;
  /**
   * v1.21 — places an importer graph the way the canvas places a diagram, so a plugin that keeps
   * a diagram in step with its own source neither sizes nor positions anything itself. Boxes come
   * back by component key, relative to the parent. See `PluginPlaceInput`.
   */
  place(input: PluginPlaceInput): Promise<PluginLayoutResult>;
}

/**
 * v1.21 — what `api.layout.place` places. With nothing drawn yet, the canvas's Arrange (reading
 * direction, sources first, spacing, edge labels; no references). Afterwards the canvas's
 * automatic mode: what is drawn stays exactly where it is, and each new element goes beside what
 * it is connected to, along the reading, where it overlaps nothing — containers grow to hold it.
 */
export interface PluginPlaceInput {
  /**
   * The importer graph (API 1.3). Positions and sizes in it are ignored: every element is sized
   * as the canvas draws its type.
   */
  graph: Pick<ImportResult, "components" | "connections">;
  /**
   * Where elements are drawn now, by key: the box relative to `parentKey` (null: the root). An
   * element still under that parent keeps this box exactly; any other is placed. A width or
   * height of 0 means not known: the element takes the size the canvas draws its type at.
   */
  previous?: Record<string, PluginLayoutBox & { parentKey: string | null }>;
  /** The diagram to place for: its reading direction and Arrange settings. Absent: left to right, defaults. */
  diagramId?: string;
}

export interface StructuraPluginApi {
  /** Semver of this API surface, e.g. "1.0.0". */
  readonly apiVersion: string;

  registerNodeType(descriptor: PluginNodeTypeDescriptor): void;
  /**
   * v1.17 — capability "canvas:elements". Registers the plugin's element pack (once); throws,
   * registering nothing, when it is invalid or its id is not the plugin id.
   */
  registerElementPack(pack: PluginElementPack): void;
  /** v1.17 — capability "canvas:elements". Adds one SVG shape to the plugin's palette group. */
  registerShape(shape: PluginShape): void;
  registerExporter(handler: ExporterContribution): void;
  registerImporter(handler: ImporterContribution): void;
  /**
   * v1.23 — capability "languages:register". A text language (ADR-0015): offered as an importer
   * when it has `parse` and as an exporter when it has `serialize`, and listed to agent surfaces
   * with its guide. Unregistered when the plugin is disabled.
   */
  registerLanguage(language: LanguageContribution): void;
  /** v1.14 — capability "io:importers". An import offered on the workspace home. */
  registerWorkspaceImporter(handler: WorkspaceImporterContribution): void;
  registerPanel(section: PanelContribution): void;

  /** Fires after any committed change to a diagram. Returns unsubscribe. */
  onDiagramChange(callback: (diagramId: string) => void): () => void;

  /** v1.1 — capability "diagram:read". Id of the active diagram, or null. */
  getActiveDiagramId(): string | null;

  /**
   * v1.1 — capability "diagram:read". Read-only snapshot of the requested diagram
   * (defaults to the active one); null when it does not exist.
   */
  getDiagram(diagramId?: string, options?: PluginGetDiagramOptions): DiagramSnapshot | null;

  /**
   * v1.1 — capability "diagram:write". Patch whitelisted fields of a component on the
   * ACTIVE diagram through the sanctioned store action; a single undo reverts it.
   */
  updateComponent(componentId: string, patch: PluginComponentPatch): void;

  /**
   * v1.1 — capability "diagram:write". Batch position changes on the ACTIVE diagram,
   * applied as one history step (a single undo reverts the whole batch). Unknown ids
   * are ignored. Since 1.16 it returns what it did: on a diagram whose kind places its
   * elements, nothing moves and the result says so.
   */
  moveComponents(moves: Array<{ id: string; x: number; y: number }>): PluginMoveResult;

  /**
   * v1.4 — capability "diagram:write". Remove, update, move, add and connect as one history
   * step (of that diagram: undo is per diagram). Ids not in the diagram are ignored.
   * Since 1.13 `options.diagramId` names another diagram than the active one; an id that is not
   * a diagram changes nothing and returns an empty result.
   */
  applyChanges(
    changes: PluginDiagramChanges,
    options?: PluginApplyOptions,
  ): PluginDiagramChangesResult;

  /**
   * v1.13 — capability "diagram:write". Creates an empty diagram and returns its id. It is not
   * opened: the user keeps the diagram they are on. Pair it with `applyChanges({ diagramId })`
   * to fill it and with `linkedDiagramId` to make a component open it.
   */
  createDiagram(input: PluginDiagramInput): string;
  /**
   * v1.14 — capability "diagram:write". Creates a workspace folder and returns its id; a
   * `parentId` that is not a folder puts it at the top.
   */
  createFolder(input: PluginFolderInput): string;

  /** v1.4 — capability "files:folder". Folders the user picked for this plugin. */
  readonly files: PluginFiles;

  /** v1.11 — capability "diagram:read". The canvas's selection, and lighting elements on it. */
  readonly canvas: PluginCanvas;

  /** v1.14 — the diagrams' Versions, as branches a plugin can own. */
  readonly versions: PluginVersions;

  /** v1.19 — the host's layout engine, for a graph the plugin builds. */
  readonly layout: PluginLayout;

  /**
   * v1.6 — capability "llm:context". Provide the chat's context and reply handling for the
   * diagrams `context.appliesTo` accepts. Unregistered when the plugin deactivates.
   */
  registerChatContext(context: PluginChatContext): void;

  /**
   * v1.4 — host UI building blocks plugins render instead of bundling their own. v1.18 — the
   * UI kit (`PluginUiKit`), also importable from `@structura/ui` in a bundled plugin.
   */
  readonly ui: PluginUiKit & {
    /** The host's code editor (Monaco, loaded on first render). */
    CodeEditor: ReactComponentType<PluginCodeEditorProps>;
  };

  /** Plugin-scoped persistent key-value storage. */
  readonly storage: PluginStorage;

  /**
   * @deprecated since API 1.2.0. React is shared as a host global that plugin bundles bind
   * to as a build-time external (see runtime-globals.ts). Prefer a plain
   * `import ... from "react"`; this handle is kept only for pre-1.2 plugins.
   */
  readonly dependencies: {
    /** @deprecated Use a normal `import ... from "react"` instead. */
    react?: unknown;
  };

  /** Overlay capabilities: toast notifications and modal dialogs (requires ui:overlays capability). */
  readonly overlay: {
    showToast(options: ToastOptions): void;
    openModal(options: ModalOptions): void;
  };
}

export interface PluginDefinition {
  manifest: PluginManifest;
  activate: (api: StructuraPluginApi) => void | Promise<void>;
  deactivate?: () => void | Promise<void>;
}

/** Shape of the global definition hook installed at window.StructuraPlugin. */
export interface StructuraPluginGlobal {
  define(definition: PluginDefinition): void;
}

/** Persisted install record (file snapshot model, RFC D3). */
export interface PluginInstallRecord {
  manifest: PluginManifest;
  /** Snapshot of the plugin file contents at install time. */
  code: string;
  enabled: boolean;
  errored: boolean;
  installedAt: number;
}
