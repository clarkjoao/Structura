# Live sessions hardening audit

Scope: the Node relay (`server/src/collab/`), the Go relay (`go-server/internal/relay`, `go-server/cmd/relay`,
plus the serverless handler in `go-server/internal/serverless`) and the client
(`src/features/collaboration/`). Protocol v3 is unchanged by everything below.

## Findings

| #   | Area                       | State before                                                                                                                                                                                         | Severity | Status                                                                                                      |
| --- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| 1   | Message size               | Frames capped at 256K chars (`maxFrameChars`), transport `maxPayload`/`SetReadLimit` at 4x, seed capped at 8M chars, chunks at 64K, lock batch at 500, locks per client at 1000. Good in both relays. | none     | OK                                                                                                          |
| 2   | Per-socket rate limiting   | Only `patch`, `cursor` and `lock` were bucketed. Invalid frames, `ping`, `seed:chunk`, `join` retries were unlimited, and each invalid frame was answered with an `error` (amplification).           | medium   | Fixed: a per-socket frame bucket (100/s, burst 400) closes the socket with 1008 `rate_limited`              |
| 3   | Pre-join idle timeout      | A socket that connected and never sent `create` or `join` (or a host that sent `create` and never committed the seed) lived forever, since transport pongs kept it "alive".                          | medium   | Fixed: closed with 1008 `handshake_timeout` after 60 s in phase `new` or `seeding`                          |
| 4   | Origin checks              | None. Node `ws` accepted any origin; Go used `CheckOrigin: return true`. Any web page could open sockets from a visitor's browser.                                                                    | medium   | Fixed, opt-in: `COLLAB_ALLOWED_ORIGINS` (both relays). Unset keeps today's behaviour                        |
| 5   | Room id entropy (client)   | `newCollabRoomId` used `crypto.randomUUID` (122 bits) but fell back to `Math.random` (about 50 bits, predictable) where it is missing, e.g. non-secure contexts.                                      | medium   | Fixed: CSPRNG fallback (128 bits), throws if no CSPRNG exists                                               |
| 6   | Room id entropy (server)   | `create` accepted any id matching `^[A-Za-z0-9_-]{1,128}$`, so a client could create `r1` and anyone who guessed it joined as guest. The room id is the only guest credential. | medium   | Fixed: `create` needs 22 to 128 chars (UUIDs and the client fallback pass). `join` stays lenient, so it still answers `room_unknown` |
| 7   | Auth                       | Guests: room id is the capability. Host: 256-bit token, SHA-256 hashed at rest, compared in constant time in both relays. A host token is client-suppliable on `create` (`hostToken`), which was unvalidated. | low      | Fixed: a supplied token on `create` and on `join` must be 32 to 256 chars of `[A-Za-z0-9_-]`; a wrong but well-formed token still answers `unauthorized` |
| 8   | Max clients per room       | `maxParticipants` (default 50, `COLLAB_MAX_PARTICIPANTS`) enforced atomically by the store in `addMember`; refused with `room_full` and 1008. Good.                                                  | none     | OK                                                                                                          |
| 9   | Max rooms / connections    | No cap on rooms, nor on sockets per relay or per IP. One client can create unbounded rooms (each up to 8M chars of seed) and sockets.                                                                | high     | Open: needs per-IP and global quotas, ideally at the load balancer. See "What remains"                      |
| 10  | Transport liveness         | 30 s ping/pong heartbeat, one missed round terminates the socket (both relays). Member TTL 30 s and host lease/grace clean membership and rooms of dead peers.                                        | none     | OK                                                                                                          |
| 11  | Room cleanup               | Host grace expiry closes the room; seeding rooms of absent hosts are discarded by the reaper; local rooms are detached when the last socket leaves. Rooms with a present host live indefinitely (no idle TTL). | low      | Fixed (long-lived relays): idle-room TTL, `COLLAB_ROOM_IDLE_TTL_MS`. Not in the serverless handler            |
| 12  | Malformed messages         | `parseClientMessage` / `ParseClientMessage` validate shape, reject prototype-pollution keys, cap depth at 64. Bad frames get `invalid_message`, the socket survives.                                  | none     | OK (and now bounded by finding 2)                                                                           |
| 13  | Slow consumers            | Lossy queue at 1 MiB (cursors dropped), hard cap at 8 MiB (socket closed), both relays.                                                                                                              | none     | OK                                                                                                          |
| 14  | Resource leaks             | Handler chains per socket are serialized and cleaned in `disconnect`; intervals cleared in `stop`; `ws` `error` terminates. No leak found in review. Go reads are sequential per socket.                | none     | OK                                                                                                          |
| 15  | Serverless (Lambda) relay  | Shares validation and limits, but connection lifetime, throttling and origin are the API Gateway's. `$connect` does not enforce an origin allowlist; idle timeout is API Gateway's 10 min.            | low      | Fixed: the Lambda entry point checks `Origin` at `$connect` (403 when refused) with `COLLAB_ALLOWED_ORIGINS`   |
| 16  | Transport security         | The relays serve plain `ws` unless `SSL_KEY_PATH`/`SSL_CERT_PATH` are set. Deployments should terminate TLS at the load balancer.                                                                    | info     | Deployment concern, unchanged                                                                               |
| 17  | Client                     | Reconnect with jittered backoff (0.75x to 1.25x), resume by version+epoch, host token kept in `hostSession`. Client rate on cursors is throttled.                                                    | none     | OK                                                                                                          |

## What was fixed (both relays, same defaults)

- Per-socket frame rate limit (findings 2): `frameRate` / `FrameRate`, default 100 frames/s, burst 400
  (the legitimate client tops out near 60/s plus a seed burst of at most 128 chunks).
- Handshake timeout (3): `handshakeTimeoutMs` / `HandshakeTimeout`, default 60 s, swept by the existing reaper.
- Origin allowlist (4): `COLLAB_ALLOWED_ORIGINS`, comma separated, trailing slash ignored. Browsers always send
  `Origin` on upgrades, so this stops other sites. Requests with no `Origin` (native tools) still pass, so this is not
  authentication. Unset means any origin, as before.
- Client room ids (5): no `Math.random` fallback.
- Room id floor and host token format (6, 7): `isNewRoomId` / `IsNewRoomID` (22 to 128 chars) and `isHostToken` /
  `IsHostToken` (32 to 256 chars of `[A-Za-z0-9_-]`) are applied in `parseClientMessage` / `ParseClientMessage` for
  `create` only, so a violation answers `invalid_message`. The serverless handler shares that parser, so it needs no
  separate change. Clients that already generate UUIDs (36 chars) or the `room-<32 hex>` fallback (37) are unaffected;
  server-issued host tokens are 43 chars. Protocol stays v3 and `join` is unchanged. Documented in
  `docs/collab-protocol-v3.md`. Tests in `server/src/collab/protocol.test.ts`, `relay.test.ts`,
  `go-server/internal/protocol/protocol_test.go`, `go-server/internal/relay/relay_test.go` and the client's
  `collab.utils.test.ts`.

Tests: `server/src/collab/relay.test.ts` (flood, handshake timeout, malformed join token), `server/src/collab/idle.test.ts`
(idle TTL, fake timers), `server/src/collab/origin.test.ts`, `go-server/cmd/lambda/main_test.go` (`$connect` origin),
`go-server/internal/relay/relay_test.go` (same two cases), `go-server/cmd/relay/main_test.go` (origin parsing and check),
`src/features/collaboration/__tests__/collab.utils.test.ts` (room id source).

- Idle-room TTL (11): `roomIdleTtlMs` / `RoomIdleTTL`, env `COLLAB_ROOM_IDLE_TTL_MS`, default 6 h, `0` disables. Each
  relay tracks `lastActivityAt` per room it serves, bumped by `patch`, `cursor` and `lock` frames and by the room
  events and presence it receives from the store (so activity on other relays counts). The reaper closes a room
  with a joined socket past the limit through `store.closeRoom(roomId, "idle_timeout")` (once per room, any relay);
  everyone gets `session:closed{reason:"idle_timeout"}`. Heartbeat `ping`s do NOT count as activity: the client
  pings every few seconds, so counting them would make the limit unreachable. The client shows its generic
  "session ended" text for the new reason. The serverless handler keeps no per-room timer and is not covered (its
  idle limit is API Gateway's, and a reaper pass over the store would need a last-activity field).
- Host token on `join` (7): `isHostToken` is applied to `join` too. Safe for the shipped client: it only presents
  tokens the server issued (43 chars) or that already passed the `create` check. A stored token that was never
  well-formed would now get `invalid_message` instead of `unauthorized`; either way the host cannot rejoin.
- Serverless origin check (15): `cmd/lambda` reads `Origin` (any header case, single or multi value) from the
  `$connect` event and applies `serverless.OriginAllowed` with `COLLAB_ALLOWED_ORIGINS` (same semantics as the
  relays: empty allows all, absent `Origin` passes). A refusal returns 403 before any record is written, which API
  Gateway turns into a rejected handshake. The CloudFormation template gets an `AllowedOrigins` parameter.
  `apigw-local` calls the handler directly and does not check it.

## What remains

1. Quotas (9): connections per IP and per relay, rooms per host/IP, create rate. Best done at the edge, with an
   in-relay global cap (`COLLAB_MAX_CONNECTIONS`) as a backstop; needs a design for proxies (`X-Forwarded-For` trust).
2. Idle-room TTL for the serverless handler (11), if wanted.
3. A real authentication option (shared secret or signed join links) if sessions must be private beyond the link.

## Gates

`server`: `npx vitest run` and `npx tsc --noEmit`. Go: `go test ./...` in `go-server/`. The Go toolchain was not
available where this change was made, so the Go edits were written mirroring the TypeScript ones and are unverified
by `go build`/`go test`/`gofmt`; run them before merging.
