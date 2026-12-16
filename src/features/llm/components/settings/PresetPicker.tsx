import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { CONNECTION_PRESETS } from "../../connections/presets";
import type { ConnectionChoice } from "./draft";

interface PresetPickerProps {
  value: ConnectionChoice;
  onChange: (choice: ConnectionChoice) => void;
}

interface Choice {
  id: ConnectionChoice;
  label: string;
  description: string;
}

const ALL: Choice[] = [
  ...CONNECTION_PRESETS.map((preset) => ({
    id: preset.id,
    label: preset.label,
    description: preset.description,
  })),
  {
    id: "proxy",
    label: "llmChat.settings.preset.proxy.label",
    description: "llmChat.settings.preset.proxy.description",
  },
];

const GROUPS: Array<{ id: string; title: string; members: readonly ConnectionChoice[] }> = [
  {
    id: "hosted",
    title: "llmChat.settings.preset.groups.hosted",
    members: ["openrouter", "openai", "anthropic"],
  },
  { id: "local", title: "llmChat.settings.preset.groups.local", members: ["ollama", "lmstudio"] },
  {
    id: "other",
    title: "llmChat.settings.preset.groups.other",
    members: ["openai-compatible", "proxy"],
  },
];

/**
 * Where a connection starts (ADR-0019): one tap fills the protocol, URL and headers. Grouped by
 * where the model runs, one line each, with the chosen one explained below instead of seven
 * paragraphs at once.
 */
export function PresetPicker({ value, onChange }: PresetPickerProps) {
  const { t } = useTranslation();
  const chosen = ALL.find((choice) => choice.id === value);
  return (
    <div className="space-y-2">
      <span className="text-xs font-medium text-foreground">
        {t("llmChat.settings.preset.title")}
      </span>
      <div className="space-y-2" role="group" aria-label={t("llmChat.settings.preset.title")}>
        {GROUPS.map((group) => (
          <div key={group.id} className="space-y-1">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t(group.title)}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {group.members.map((id) => {
                const choice = ALL.find((entry) => entry.id === id);
                if (!choice) return null;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    aria-pressed={choice.id === value}
                    onClick={() => onChange(choice.id)}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                      choice.id === value
                        ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary/20"
                        : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground",
                    )}
                  >
                    {t(choice.label)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {chosen ? <p className="text-[11px] text-muted-foreground">{t(chosen.description)}</p> : null}
    </div>
  );
}
