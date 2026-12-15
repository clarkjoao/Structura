import type { PluginLayout } from "./types/plugin.types";

/**
 * Placement is the host's (`api.layout`, API 1.21): the plugin neither sizes nor positions
 * anything itself. `activate` hands the host's layout over; tests hand a stand-in.
 */
let engine: PluginLayout | undefined;

/** Installs the host's layout; returns the one it replaces. */
export function setHostLayout(layout: PluginLayout | undefined): PluginLayout | undefined {
  const previous = engine;
  engine = layout;
  return previous;
}

export function hostLayout(): PluginLayout | undefined {
  return engine;
}
