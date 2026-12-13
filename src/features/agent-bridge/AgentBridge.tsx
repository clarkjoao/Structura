import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Bot, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { connectAgentBridge, disconnectAgentBridge, useAgentBridgeStatus } from "./client";
import { createBridgeHandlers } from "./handlers";
import { takePairingFromUrl } from "./pairing";

const APP_VERSION = "0.2.0";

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

  useEffect(() => {
    const pairing = takePairingFromUrl();
    if (!pairing) return;
    const handlers = createBridgeHandlers((path) => navigateRef.current(path));
    return connectAgentBridge(pairing, handlers, APP_VERSION);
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
      <button
        type="button"
        onClick={() => {
          if (live) disconnectAgentBridge();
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
