#!/usr/bin/env node
/**
 * Copies the host API protocol from the app (src/features/host-api/protocol.ts) into this
 * package, so the client and the embed speak exactly the same file (ADR-0018).
 *
 *   node scripts/sync-protocol.mjs          # write src/host-api-protocol.ts
 *   node scripts/sync-protocol.mjs --check  # fail if it is stale
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = resolve(here, "../../../src/features/host-api/protocol.ts");
const target = resolve(here, "../src/host-api-protocol.ts");

// Published from a tarball there is no app beside the package: nothing to compare.
if (!existsSync(source)) {
  console.log("[sync-protocol] no app beside this package: skipped");
  process.exit(0);
}
const text = readFileSync(source, "utf8");

if (process.argv.includes("--check")) {
  if (!existsSync(target) || readFileSync(target, "utf8") !== text) {
    console.error("[sync-protocol] src/host-api-protocol.ts is stale: run npm run sync-protocol");
    process.exit(1);
  }
} else {
  writeFileSync(target, text);
}
