import type { Flow } from "@/features/diagram";
import { buildFlowOutline } from "@/features/diagram/utils";

export interface PlannedFrame {
  stepId: string;
  delayMs: number;
}

export interface FramePlanOptions {
  /** How long each step stays on screen. */
  stepDelayMs?: number;
  /** The last step holds longer, so the loop does not snap back before it has been read. */
  lastDelayMs?: number;
  /** Upper bound on the frames, so a long script cannot produce a file nobody can share. */
  maxFrames?: number;
}

export const DEFAULT_STEP_DELAY_MS = 1200;
export const DEFAULT_LAST_DELAY_MS = 2600;
export const DEFAULT_MAX_FRAMES = 60;

/**
 * The steps of a flow to show, in the order the script reads: the outline's rows, so a branch's
 * steps follow the condition that opens it and the main sequence resumes after.
 *
 * Over `maxFrames` the steps are thinned evenly, always keeping the first and the last.
 */
export function planFlowFrames(flow: Flow, options: FramePlanOptions = {}): PlannedFrame[] {
  const stepDelayMs = options.stepDelayMs ?? DEFAULT_STEP_DELAY_MS;
  const lastDelayMs = options.lastDelayMs ?? DEFAULT_LAST_DELAY_MS;
  const maxFrames = Math.max(2, options.maxFrames ?? DEFAULT_MAX_FRAMES);

  const stepIds = buildFlowOutline(flow).rows.map((row) => row.stepId);
  const picked = stepIds.length > maxFrames ? thin(stepIds, maxFrames) : stepIds;

  return picked.map((stepId, index) => ({
    stepId,
    delayMs: index === picked.length - 1 ? lastDelayMs : stepDelayMs,
  }));
}

function thin<T>(items: readonly T[], count: number): T[] {
  const out: T[] = [];
  const last = items.length - 1;
  for (let i = 0; i < count; i++) out.push(items[Math.round((i * last) / (count - 1))]);
  return out;
}

/** Scales a size down to fit `maxEdge` on its longer side, never up, never below one pixel. */
export function fitFrameSize(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
