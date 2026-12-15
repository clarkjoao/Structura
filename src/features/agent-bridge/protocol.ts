/**
 * The agent bridge's protocol is the host API contract (ADR-0018); it lives in `host-api/` so the
 * chat, the embed and the bridge import one file. Re-exported here for the bridge's own modules.
 */
export * from "@/features/host-api/protocol";
