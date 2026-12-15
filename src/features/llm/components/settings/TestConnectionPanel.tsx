import { Check, CircleHelp, Loader2, Minus, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  recordedFromTest,
  testConnection,
  type TestConnectionResult,
} from "../../connections/test-connection";
import type { RecordedCapabilities } from "../../types";
import { endpointOf, type DraftState } from "./draft";

interface TestConnectionPanelProps {
  draft: DraftState;
  /** Called with what the test learned about the chosen model, to save with the connection. */
  onRecord: (recorded: RecordedCapabilities) => void;
}

type RowState = "ok" | "failed" | "unknown" | "skipped";

const ICONS: Record<RowState, ReactNode> = {
  ok: <Check className="h-3.5 w-3.5 text-primary" />,
  failed: <X className="h-3.5 w-3.5 text-destructive" />,
  unknown: <CircleHelp className="h-3.5 w-3.5 text-muted-foreground" />,
  skipped: <Minus className="h-3.5 w-3.5 text-muted-foreground" />,
};

const triRow = (value: boolean | undefined): RowState =>
  value === undefined ? "skipped" : value ? "ok" : "failed";

/** The checklist of Test connection (ADR-0019): what worked, what the model can do, what to change. */
export function TestConnectionPanel({ draft, onRecord }: TestConnectionPanelProps) {
  const { t } = useTranslation();
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<TestConnectionResult | null>(null);
  const model = draft.model.trim();

  // A result describes one endpoint, key and model. When any of them changes it no longer does, and
  // a test still in flight must not land on the new one.
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    setResult(null);
    setRunning(false);
  }, [
    draft.mode,
    draft.provider,
    draft.preset,
    draft.baseUrl,
    draft.authHeader,
    draft.apiKey,
    model,
  ]);

  const run = async () => {
    const mine = ++generation.current;
    setRunning(true);
    setResult(null);
    const outcome = await testConnection({ ...endpointOf(draft), model });
    if (mine !== generation.current) return;
    setResult(outcome);
    setRunning(false);
    const recorded = recordedFromTest(model, outcome);
    if (recorded) onRecord(recorded);
  };

  const rows: Array<{ id: string; label: string; state: RowState; note?: string }> = result
    ? [
        {
          id: "reachable",
          label: t("llmChat.connection.step.reachable"),
          state: result.reachable ? "ok" : "failed",
        },
        { id: "auth", label: t("llmChat.connection.step.auth"), state: triRow(result.authOk) },
        {
          id: "models",
          label: t("llmChat.connection.step.models"),
          state: result.models ? "ok" : "unknown",
          note: result.models
            ? t("llmChat.connection.modelsCount", { count: result.models.length })
            : undefined,
        },
        {
          id: "model",
          label: t("llmChat.connection.step.model"),
          state: triRow(result.modelListed),
        },
        { id: "tool", label: t("llmChat.connection.step.tool"), state: triRow(result.tools) },
        {
          id: "images",
          label: t("llmChat.connection.step.images"),
          state: result.images === undefined ? "unknown" : result.images ? "ok" : "failed",
          note:
            result.images === undefined
              ? t("llmChat.connection.state.unknown")
              : result.images
                ? t("llmChat.connection.state.yes")
                : t("llmChat.connection.state.no"),
        },
      ]
    : [];

  return (
    <section className="space-y-2 rounded-md border border-border p-2" aria-live="polite">
      <div className="flex items-center justify-between">
        <h5 className="text-xs font-medium">{t("llmChat.connection.test.title")}</h5>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void run()}
          disabled={running || model === ""}
        >
          {running ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
          {running ? t("llmChat.connection.test.running") : t("llmChat.connection.test.button")}
        </Button>
      </div>
      {model === "" ? (
        <p className="text-xs text-muted-foreground">
          {t("llmChat.connection.test.disabledNoModel")}
        </p>
      ) : null}
      {rows.length > 0 ? (
        <ul className="space-y-1 text-xs">
          {rows.map((row) => (
            <li
              key={row.id}
              data-step={row.id}
              data-state={row.state}
              className="flex items-center gap-2"
            >
              {ICONS[row.state]}
              <span>{row.label}</span>
              {row.note ? <span className="text-muted-foreground">{row.note}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {result?.error ? (
        <div className="space-y-0.5 rounded bg-destructive/10 p-2 text-xs" role="alert">
          <p className="font-medium">{t(`llmChat.connection.kind.${result.error.kind}`)}</p>
          <p>{t(result.error.hint)}</p>
          {result.error.detail ? (
            <p className="break-words font-mono text-[11px] text-muted-foreground">
              {result.error.detail}
            </p>
          ) : null}
        </div>
      ) : null}
      {result && recordedFromTest(model, result)?.tested ? (
        <p className="text-xs text-muted-foreground">{t("llmChat.connection.test.applied")}</p>
      ) : null}
    </section>
  );
}
