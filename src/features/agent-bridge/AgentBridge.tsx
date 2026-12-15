import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Bot, ShieldCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { connectAgentBridge, disconnectAgentBridge, useAgentBridgeStatus } from "./client";
import { createBridgeHandlers } from "./handlers";
import { forgetPairing, takePairing } from "./pairing";
import { useAgentReviewPolicy } from "@/features/host-api/review-policy";
import { ALL_SCOPES, createHostApi } from "@/features/host-api/api";
import { createDirectTransport } from "@/features/host-api/direct";
import { setChatAgentHost } from "@/features/llm/agent/host";
import { useDiagramStore } from "@/features/diagram/store/diagram.store";

const APP_VERSION = "0.2.0";
/** A dropped connection (the MCP server restarted, the machine slept) is retried this often… */
const RETRY_MS = 3000;
/** …this many times in a row, then the chip says it is disconnected. */
const MAX_RETRIES = 20;

/**
 * The agent bridge in the app shell (ADR-0016): connects when Structura was opened with the
 * pairing link an MCP server gave the user, and shows that an agent is connected, with a way to
 * cut it off. Renders nothing when no pairing was opened.
 */
export function AgentBridge() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const status = useAgentBridgeStatus((state) => state.status);
  const [dismissed, setDismissed] = useState(false);
  const requireReview = useAgentReviewPolicy((state) => state.requireReview);
  const setRequireReview = useAgentReviewPolicy((state) => state.setRequireReview);

  // The in-app chat asks the host API through the same handlers an external agent does (ADR-0018).
  useEffect(() => {
    const api = createHostApi(createBridgeHandlers((path) => navigateRef.current(path)));
    setChatAgentHost({
      transport: createDirectTransport(api, ALL_SCOPES),
      activeDiagram: () => {
        const { activeDiagramId, diagrams } = useDiagramStore.getState();
        const open = activeDiagramId ? diagrams[activeDiagramId] : undefined;
        return open ? { id: open.id, name: open.name } : null;
      },
    });
    return () => setChatAgentHost(null);
  }, []);

  useEffect(() => {
    const pairing = takePairing();
    if (!pairing) return;
    const handlers = createBridgeHandlers((path) => navigateRef.current(path));
    let stop = connectAgentBridge(pairing, handlers, APP_VERSION);
    let retries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = useAgentBridgeStatus.subscribe(({ status: next }) => {
      if (next === "connected") retries = 0;
      // A token the agent refuses is from an agent run that is gone: never try it again.
      if (next === "unauthorized") forgetPairing();
      // Dropped, not refused or replaced by another tab: try again while the agent comes back.
      if (next === "closed" && retries < MAX_RETRIES) {
        retries += 1;
        clearTimeout(timer);
        timer = setTimeout(() => {
          stop = connectAgentBridge(pairing, handlers, APP_VERSION);
        }, RETRY_MS);
      }
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
      stop();
    };
  }, []);

  if (status === "idle" || dismissed) return null;
  const live = status === "connected" || status === "connecting";

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "fixed bottom-3 left-3 z-50 flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs shadow-sm",
        "bg-background/95 backdrop-blur",
        status === "connected"
          ? "border-primary/40 text-foreground"
          : "border-border text-muted-foreground",
      )}
    >
      <Bot className={cn("h-3.5 w-3.5", status === "connected" && "text-primary")} aria-hidden />
      <span>{t(`agentBridge.status.${status}`)}</span>
      {status === "connected" ? (
        <button
          type="button"
          onClick={() => setRequireReview(!requireReview)}
          aria-pressed={requireReview}
          className={cn(
            "ml-1 rounded-full p-0.5 hover:bg-muted",
            requireReview ? "text-primary" : "text-muted-foreground",
          )}
          aria-label={t("agentBridge.review.label")}
          title={t("agentBridge.review.label")}
        >
          <ShieldCheck className="h-3 w-3" aria-hidden />
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => {
          if (live) disconnectAgentBridge();
          // Cut off by the user: a reload does not bring the agent back.
          forgetPairing();
          setDismissed(true);
        }}
        className="ml-1 rounded-full p-0.5 hover:bg-muted"
        aria-label={live ? t("agentBridge.disconnect") : t("agentBridge.dismiss")}
        title={live ? t("agentBridge.disconnect") : t("agentBridge.dismiss")}
      >
        <X className="h-3 w-3" aria-hidden />
      </button>
    </div>
  );
}
