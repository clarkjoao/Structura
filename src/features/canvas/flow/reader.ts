/**
 * What the read-only viewer takes from the flow code: the reading rail, the playback and the
 * highlight, and nothing of the authoring panels. `./index.ts` exports those panels
 * (`FlowPanel` reaches a Monaco editor, the languages and the plugin runtime), so the viewer
 * imports this file instead; `viewer-isolation.guard.test.ts` keeps the other one out of its
 * graph (ADR-0020).
 */
export { default as FlowReadingRail } from "./reading/FlowReadingRail";
export { useFrameReadStep } from "./reading/useFrameReadStep";
export { useFlowReadingKeys } from "./reading/useFlowReadingKeys";
export { useFlowModePlayback } from "./useFlowModePlayback";
export { EMPTY_FLOW_HIGHLIGHT, buildFlowBadges, buildFlowHighlight } from "./flowState";
export { compactContainerIdsOf } from "./visibleTarget";
export type { FlowMode } from "./flowMode.types";
