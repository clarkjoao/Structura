import { describe, expect, it } from "vitest";
import { readSse } from "./sse";
import { chunkedBody } from "./sse-fixtures";

async function collect(text: string, size?: number) {
  const out = [];
  for await (const event of readSse(chunkedBody(text, size))) out.push(event);
  return out;
}

describe("readSse", () => {
  it("reads named and unnamed blocks, however the bytes are cut", async () => {
    const text = 'event: a\ndata: {"x":1}\n\ndata: plain\n\n';
    for (const size of [1, 3, 7, 1000]) {
      expect(await collect(text, size)).toEqual([
        { event: "a", data: '{"x":1}' },
        { event: null, data: "plain" },
      ]);
    }
  });

  it("handles CRLF, comments and multi-line data", async () => {
    const text = ": keep-alive\r\nevent: m\r\ndata: one\r\ndata: two\r\n\r\n";
    expect(await collect(text, 4)).toEqual([{ event: "m", data: "one\ntwo" }]);
  });

  it("yields a last block that has no closing blank line", async () => {
    expect(await collect("data: tail")).toEqual([{ event: null, data: "tail" }]);
  });

  it("keeps non-ASCII text whole when a character is split across chunks", async () => {
    expect(await collect("data: açã\n\n", 2)).toEqual([{ event: null, data: "açã" }]);
  });

  it("ignores blocks with no data", async () => {
    expect(await collect("event: ping\n\n")).toEqual([]);
  });
});
