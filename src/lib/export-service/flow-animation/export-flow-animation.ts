import type { Flow } from "@/features/diagram";
import { planFlowFrames, type FramePlanOptions } from "./plan-frames";
import type { AnimationEncoder, RasterFrame } from "./types";

export interface FlowAnimationDeps {
  /** Puts the canvas on this step and resolves once it has painted. */
  showStep(stepId: string): Promise<void>;
  capture(): Promise<RasterFrame>;
  createEncoder(): AnimationEncoder | Promise<AnimationEncoder>;
}

export interface FlowAnimationOptions extends FramePlanOptions {
  onProgress?: (done: number, total: number) => void;
}

/**
 * Plays a flow step by step, one capture per step, and hands the frames to the encoder.
 * Sequencing only: what a step looks like on screen and how a format is written are the deps'.
 */
export async function renderFlowAnimation(
  flow: Flow,
  deps: FlowAnimationDeps,
  options: FlowAnimationOptions = {},
): Promise<Blob> {
  const plan = planFlowFrames(flow, options);
  if (plan.length === 0) throw new Error("The flow has no steps to animate");

  const encoder = await deps.createEncoder();
  options.onProgress?.(0, plan.length);
  for (const [index, frame] of plan.entries()) {
    await deps.showStep(frame.stepId);
    encoder.addFrame(await deps.capture(), frame.delayMs);
    options.onProgress?.(index + 1, plan.length);
  }
  return encoder.finish();
}
