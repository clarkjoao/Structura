import type { RecordedCapabilities } from "../../types";

/**
 * A test that did not reach a capability (a refused key never gets to the tool call) leaves it as
 * it was, for the same model: what the list inferred is not erased by a test that learned nothing.
 */
export const mergeRecorded = (
  current: RecordedCapabilities | undefined,
  recorded: RecordedCapabilities,
): RecordedCapabilities => {
  const base = current && current.model === recorded.model ? current : undefined;
  return { ...base, ...recorded, model: recorded.model };
};
