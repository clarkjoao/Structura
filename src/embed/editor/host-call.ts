import { acceptsEmbedMessage, type OriginGrant } from "@/features/viewer/embedMessageGuard";
import { sessionWith, type HostApi } from "@/features/host-api/api";
import { HOST_CALL, HOST_RESULT, readHostMessage, type HostResultMessage } from "./protocol";

/**
 * Answers a host API call from the embedding page (ADR-0018), or says nothing. It answers only a
 * call that comes from the window that embeds the editor, from an origin the build lists, and then
 * within that origin's scopes. With no origin listed there is no host API at all: unlike showing a
 * diagram, drawing in one and reading it back are not for any page that frames the editor.
 *
 * Returns whether the message was a host call it served (for tests); a refusal is silence.
 */
export async function serveHostCall(input: {
  event: Pick<MessageEvent, "source" | "origin" | "data">;
  context: { self: Window; parent: Window };
  grants: readonly OriginGrant[];
  hostApi: HostApi;
  /** Sends the answer to `origin`, and to no one else. */
  reply: (message: HostResultMessage, origin: string) => void;
}): Promise<boolean> {
  const { event, context, grants, hostApi, reply } = input;
  const message = readHostMessage(event.data);
  if (!message || message.type !== HOST_CALL) return false;
  if (grants.length === 0) return false;
  const allowed = acceptsEmbedMessage(event, {
    ...context,
    allowedOrigins: grants.map((grant) => grant.origin),
  });
  if (!allowed) return false;
  const grant = grants.find((candidate) => candidate.origin === event.origin);
  if (!grant) return false;

  const answer = await hostApi.answer(message.method, message.params, sessionWith(...grant.scopes));
  reply({ type: HOST_RESULT, requestId: message.requestId, ...answer }, event.origin);
  return true;
}
