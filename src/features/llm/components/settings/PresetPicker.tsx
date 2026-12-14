import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { CONNECTION_PRESETS } from "../../connections/presets";
import type { ConnectionChoice } from "./draft";

interface PresetPickerProps {
  value: ConnectionChoice;
  onChange: (choice: ConnectionChoice) => void;
}

const CHOICES: Array<{ id: ConnectionChoice; label: string; description: string }> = [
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

/** The cards a connection starts from (ADR-0019): one tap fills the protocol, URL and headers. */
export function PresetPicker({ value, onChange }: PresetPickerProps) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1">
      <span className="text-xs text-muted-foreground">{t("llmChat.settings.preset.title")}</span>
      <div
        className="grid grid-cols-2 gap-1.5"
        role="group"
        aria-label={t("llmChat.settings.preset.title")}
      >
        {CHOICES.map((choice) => (
          <button
            key={choice.id}
            type="button"
            aria-pressed={choice.id === value}
            onClick={() => onChange(choice.id)}
            className={cn(
              "rounded-lg border px-2.5 py-2 text-left transition-colors",
              choice.id === value
                ? "border-primary/60 bg-primary/5 ring-1 ring-primary/20"
                : "border-border hover:border-primary/30",
            )}
          >
            <span className="block text-xs font-medium">{t(choice.label)}</span>
            <span className="block text-[11px] text-muted-foreground">{t(choice.description)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
