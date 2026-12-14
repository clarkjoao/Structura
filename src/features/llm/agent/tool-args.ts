/**
 * A tool call's arguments as the model streamed them: partial JSON assembled into one string. An
 * empty string is no arguments. Anything that is not a JSON object is `invalid`, and the runner
 * tells the model so, so it can try again.
 */
export function parseToolArgs(json: string): { args: Record<string, unknown>; invalid?: string } {
  if (json.trim() === "") return { args: {} };
  try {
    const value: unknown = JSON.parse(json);
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      return { args: value as Record<string, unknown> };
    }
    return { args: {}, invalid: "The arguments are not a JSON object." };
  } catch {
    return {
      args: {},
      invalid: "The arguments are not valid JSON (the response may have been cut off).",
    };
  }
}
