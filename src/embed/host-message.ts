import { EMBED_ALLOWED_ORIGINS, acceptsEmbedMessage } from "@/features/viewer/embedMessageGuard";

/**
 * Whether a message came from the page that embeds this frame (and, when the build lists origins
 * in `VITE_EMBED_ALLOWED_ORIGINS`, from one of them). Another frame on the page, a popup's opener
 * or a script holding a reference to the window is not the host, so what it posts changes nothing.
 * The origin stays open by default: embedding from any site is the feature.
 */
export function acceptsHostMessage(
  event: Pick<MessageEvent, "source" | "origin">,
  context: { self: Window; parent: Window; allowedOrigins?: readonly string[] } = {
    self: window,
    parent: window.parent,
  },
): boolean {
  return acceptsEmbedMessage(event, {
    self: context.self,
    parent: context.parent,
    allowedOrigins: context.allowedOrigins ?? EMBED_ALLOWED_ORIGINS,
  });
}
