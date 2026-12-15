import { RefreshCw } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ModelInfo } from "../../connections/models";
import { CapabilityBadges } from "./CapabilityBadges";
import type { ModelListStatus } from "./useModelList";

const MAX_SHOWN = 40;

interface ModelPickerProps {
  value: string;
  options: ModelInfo[];
  status: ModelListStatus;
  /** The options are the endpoint's own list, not the bundled fallback. */
  fromEndpoint: boolean;
  /** The endpoint needs a key and none is set yet: the list waits for it. */
  awaitingKey?: boolean;
  onChange: (id: string, info: ModelInfo | undefined) => void;
  onRefresh: () => void;
}

/**
 * Search, pick or type a model id. The list is optional: with none (or none that matches) the text
 * is the id, so a connection can always be saved.
 */
export function ModelPicker({
  value,
  options,
  status,
  fromEndpoint,
  awaitingKey = false,
  onChange,
  onRefresh,
}: ModelPickerProps) {
  const { t } = useTranslation();
  const needle = value.trim().toLowerCase();
  const exact = options.find((option) => option.id === value);
  const matches = useMemo(() => {
    if (awaitingKey) return [];
    const all =
      needle === "" || exact
        ? options
        : options.filter((option) =>
            `${option.id} ${option.label ?? ""}`.toLowerCase().includes(needle),
          );
    return all.slice(0, MAX_SHOWN);
  }, [options, needle, exact, awaitingKey]);

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <label htmlFor="llm-model" className="text-xs text-muted-foreground">
          {t("llmChat.settings.model")}
        </label>
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
          {status === "loading" ? t("llmChat.settings.modelsLoading") : null}
          {status === "ready" && fromEndpoint
            ? t("llmChat.settings.modelsFromList", { count: options.length })
            : null}
          {status !== "idle" ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-5 w-5"
              onClick={onRefresh}
              aria-label={t("llmChat.settings.modelsRefresh")}
            >
              <RefreshCw className="h-3 w-3" />
            </Button>
          ) : null}
        </span>
      </div>
      <Input
        id="llm-model"
        value={value}
        autoComplete="off"
        spellCheck={false}
        placeholder={t("llmChat.settings.modelSearch")}
        onChange={(event) => {
          const next = event.target.value;
          onChange(
            next,
            options.find((option) => option.id === next),
          );
        }}
      />
      {awaitingKey ? (
        <p className="text-xs text-muted-foreground">{t("llmChat.settings.modelsAwaitKey")}</p>
      ) : null}
      {status === "failed" ? (
        <p className="text-xs text-amber-600">{t("llmChat.settings.modelsFailed")}</p>
      ) : null}
      {matches.length > 0 ? (
        <ul
          role="listbox"
          className="max-h-44 space-y-0.5 overflow-y-auto rounded-md border border-border p-1"
        >
          {matches.map((option) => (
            <li key={option.id} role="option" aria-selected={option.id === value}>
              <button
                type="button"
                onClick={() => onChange(option.id, option)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs hover:bg-accent",
                  option.id === value && "bg-primary/10",
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate">{option.label ?? option.id}</span>
                  {option.label ? (
                    <span className="block truncate text-[10px] text-muted-foreground">
                      {option.id}
                    </span>
                  ) : null}
                </span>
                <CapabilityBadges
                  tools={option.capabilities.tools}
                  images={option.capabilities.images}
                />
              </button>
            </li>
          ))}
        </ul>
      ) : !awaitingKey && options.length > 0 && needle !== "" ? (
        <p className="text-xs text-muted-foreground">{t("llmChat.settings.modelsNone")}</p>
      ) : null}
    </div>
  );
}
