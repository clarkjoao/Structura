#!/usr/bin/env node
/**
 * Copies the bridge protocol from the app (src/features/agent-bridge/protocol.ts) into this
 * package, so the server and the tab speak exactly the same file (ADR-0016).
 *
 *   node scripts/sync-protocol.mjs          # write src/protocol.ts
 *   node scripts/sync-protocol.mjs --check  # fail if it is stale
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = resolve(here, "../../src/features/agent-bridge/protocol.ts");
const target = resolve(here, "../src/protocol.ts");
const text = readFileSync(source, "utf8");

if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== text) {
    console.error("[sync-protocol] mcp/src/protocol.ts is stale: run npm run sync-protocol");
    process.exit(1);
  }
} else {
  writeFileSync(target, text);
}
