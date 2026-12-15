/** Test helpers: SSE bodies as a provider would stream them, cut where a network would. */

const encoder = new TextEncoder();

/** A readable body of `text`, split into chunks of `size` bytes (so a line may be split). */
export function chunkedBody(text: string, size = 7): ReadableStream<Uint8Array> {
  const bytes = encoder.encode(text);
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) {
        controller.close();
        return;
      }
      controller.enqueue(bytes.slice(offset, offset + size));
      offset += size;
    },
  });
}

/** `event: name` + `data: json` blocks (Anthropic style). */
export function namedSse(events: Array<[string, unknown]>): string {
  return events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join("");
}

/** `data: json` blocks and a closing `[DONE]` (OpenAI style). */
export function dataSse(chunks: unknown[]): string {
  return chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
}

export function okResponse(text: string, size?: number): Response {
  return new Response(chunkedBody(text, size), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}
