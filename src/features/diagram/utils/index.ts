export {
  adrToMarkdown,
  adrFileName,
  describeAdrLink,
  formatAdrNumber,
  ADR_MARKDOWN_LABELS_EN,
} from "./adr-markdown";
export type { AdrMarkdownLabels } from "./adr-markdown";

// ─── ID generation ───────────────────────────────────────────────────────────
export { generateId } from "./generate-id";

// ─── Edge style persistence ────────────────────────────────────────────────

// ─── Import / Export ─────────────────────────────────────────────────────────
export {
  formatDiagramImportCalendarDate,
  resolveUniqueDiagramId,
  cloneDiagramForImportWithId,
} from "./shared-import";

export { exportTemplateToJson, downloadTemplate, importTemplateFromFile } from "./template-sharing";
export type { TemplateExportEnvelope, ImportTemplateResult } from "./template-sharing";

// ─── Handle order ────────────────────────────────────────────────────────────
export { applyHandleOrder } from "./handle-order";

// ─── Flow ────────────────────────────────────────────────────────────────────
export { stepsToMermaid, parseMermaidToSteps } from "./flow-mermaid";
export { parseMermaidSequence } from "./import-mermaid-sequence";
export type { MermaidImportPlan } from "./import-mermaid-sequence";
export { parseMermaidFlowchart } from "./import-mermaid-flowchart";
export type { FlowchartImportPlan, FlowchartImportWarning } from "./import-mermaid-flowchart";

export {
  getStepById,
  getNextSteps,
  getFlowOutEdges,
  getReachableStepIds,
  isConditionStep,
  getEntryStep,
  walkFlow,
  getFlowParticipants,
  validateFlowGraph,
  getOrderedStepIds,
  getPathToStep,
  canReachStep,
  getStepCount,
  checkFlowInvariants,
} from "./flow-traversal";
export type {
  BrokenStep,
  FlowEdge,
  FlowInvariantCode,
  FlowInvariantViolation,
} from "./flow-traversal";

export { computeFlowStepLabels, compareFlowStepLabels, branchLetter } from "./flow-labels";
export type { FlowLabelResult, FlowLabelAmbiguity } from "./flow-labels";

export {
  appendFlowStep,
  insertFlowStep,
  getFlowTail,
  getOpenEndIds,
  isPlaceholderStep,
} from "./flow-edit";
export type { FlowCursor, FlowEditResult, FlowEditRefusal, FlowEditRefusalCode } from "./flow-edit";

export { convertFlowStepToCondition, appendFlowBranch, dropFlowBranch } from "./flow-condition";
export type { NewBranchSpec } from "./flow-condition";

export {
  buildFlowOutline,
  flowLabelDepth,
  flowBranchHeadLabel,
  getBranchRows,
} from "./flow-outline";
export type { FlowOutline, FlowOutlineRow, FlowOutlineBranch } from "./flow-outline";
export {
  buildCallStack,
  emptyStepFrameInfo,
  findFrameExit,
  framesOpenAfter,
  directionForRecordedClick,
} from "./flow-call-stack";
export type {
  FlowCallStack,
  CallFrame,
  StepFrameInfo,
  DerivedReturn,
  FrameExit,
} from "./flow-call-stack";

export {
  FLOW_CONDITION_KINDS,
  conditionKindOf,
  isParallelStep,
  parseConditionKind,
} from "./flow-condition-kind";

export { migrateFlow } from "./flow-migration";
export {
  repairFlow,
  repairFlowsAfterRemovingDiagramElements,
  toFlowSewNotices,
} from "./flow-repair";
export type { FlowSewNotice, FlowSewReport, FlowSewJoin } from "./flow-repair";
export { sewOnDelete } from "./flow-sew";
export type { SewOnDeleteResult, SewBlockedStep } from "./flow-sew";
export { moveStep } from "./flow-move";
export type {
  MoveStepTarget,
  MoveStepResult,
  MoveStepRefusal,
  MoveStepRefusalCode,
} from "./flow-move";
export { buildFlowDuplicatePatch } from "./flow-duplicate";

// ─── Version ───────────────────────────────────────────────────────────────────
export {
  resolveVersionSnapshot,
  diagramWithResolvedScene,
  exportFilenameSlug,
  canMoveNodeInSceneMode,
  isDiagramCompareMode,
  buildCompareComponentVisuals,
  buildCompareConnectionVisuals,
  computeMergePreview,
  versionHasDiff,
  versionConflicts,
  modifiedComponentsOf,
  versionChanges,
  countVersionChanges,
} from "./version.utils";
export type {
  CompareElementVisual,
  MergePreview,
  VersionChanges,
  FieldChange,
} from "./version.utils";

export { buildChildrenIndex, getDescendantIdsFromIndex } from "./children-index";

// ─── Snapshot cache ──────────────────────────────────────────────────────────
export { getCachedCanvasSnapshot } from "./snapshot-cache";
export { placedComponents } from "./placement";

export type { ResolvedSnapshot } from "./snapshot-cache";

// ─── Reader catalog ──────────────────────────────────────────────────────────
export {
  EMPTY_READER_CATALOG,
  buildReaderCatalog,
  linkedDiagramIdOf,
  readerCatalogFrom,
} from "./reader-catalog";
export type { NamedRef, ReaderCatalog } from "./reader-catalog";

// ─── Component lock ──────────────────────────────────────────────────────────
export { isAncestorLocked } from "./component-lock";

// Recent diagrams (`./recent-diagrams`) and the last edge style (`./edge-style`) read the preferences
// store: the editor imports them by path, so the read-only viewer, which imports this barrel,
// reaches no persistence (ADR-0020).

// ─── Colour / contrast ─────────────────────────────────────────────────────────
export { contrastLabelColor, accentTextColor, tintOver, parseCssColorToRgb } from "./labelContrast";

// ─── Layout helpers ───────────────────────────────────────────────────────────

export {
  apiGroupFlows,
  endpointCallersByRoute,
  endpointFlows,
  endpointLabel,
  findEndpointMismatch,
  resolveStepEndpoint,
} from "./flow-endpoint";
export type { EndpointCall, EndpointMismatch, FlowRef, StepEndpointState } from "./flow-endpoint";
