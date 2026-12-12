import { ArrowLeft, ArrowLeftRight, ArrowRight, Repeat2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Connection } from "@/features/diagram";
import { usePanelActions, useReadOnlyPanel } from "../panelSource";
import { flowOf, flowPatch } from "../connectionPatches";

/**
 * Which way a connection's data goes, from the node whose panel this is: arriving (←), leaving (→)
 * or both (↔). The reader gets the glyph; the author also gets the button that turns a
 * one-directional arrow around, without leaving the node's panel for the connection's.
 */
export function ConnectionFlowControl({
  conn,
  side,
}: {
  conn: Connection;
  /** `outgoing`: this node is the connection's source. */
  side: "incoming" | "outgoing";
}) {
  const { t } = useTranslation();
  const readOnly = useReadOnlyPanel();
  const { updateConnection } = usePanelActions();
  const flow = flowOf(conn);
  const leavesNode =
    flow === "bidirectional" ? null : (flow === "unidirectional") === (side === "outgoing");
  const Glyph = leavesNode === null ? ArrowLeftRight : leavesNode ? ArrowRight : ArrowLeft;
  const label =
    leavesNode === null
      ? t("connectionsTab.flowBoth")
      : leavesNode
        ? t("connectionsTab.flowOut")
        : t("connectionsTab.flowIn");
  return (
    <>
      <span
        title={label}
        className="flex shrink-0 text-muted-foreground"
        data-testid="connection-flow"
      >
        <Glyph className="h-3.5 w-3.5" aria-label={label} role="img" />
      </span>
      {!readOnly && flow !== "bidirectional" && (
        <button
          type="button"
          title={t("connectionsTab.turnArrow")}
          aria-label={t("connectionsTab.turnArrow")}
          onClick={(event) => {
            event.stopPropagation();
            updateConnection(
              conn.id,
              flowPatch(flow === "unidirectional" ? "backward" : "unidirectional"),
            );
          }}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-background hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Repeat2 className="h-3.5 w-3.5" />
        </button>
      )}
    </>
  );
}
