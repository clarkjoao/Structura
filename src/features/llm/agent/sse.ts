export interface SseEvent {
  /** The `event:` name, or null when the stream sends none (OpenAI style). */
  event: string | null;
  data: string;
}

/**
 * Server-sent events from a response body: one `SseEvent` per blank-line-terminated block.
 * Handles chunks that split a line, CRLF, comments, multi-line `data:`, and a last block with no
 * closing blank line. Cancels the body when the consumer stops early.
 */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let event: string | null = null;
  let data: string[] = [];
  const block = (): SseEvent | null => {
    const out = data.length > 0 ? { event, data: data.join("\n") } : null;
    event = null;
    data = [];
    return out;
  };
  const consume = (rawLine: string): SseEvent | null => {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (line === "") return block();
    if (line.startsWith(":")) return null;
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    return null;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const out = consume(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        if (out) yield out;
        newline = buffer.indexOf("\n");
      }
    }
    buffer += decoder.decode();
    if (buffer) {
      const out = consume(buffer);
      if (out) yield out;
    }
    const last = block();
    if (last) yield last;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
