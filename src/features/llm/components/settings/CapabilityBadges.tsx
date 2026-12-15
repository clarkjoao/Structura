import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

interface CapabilityBadgesProps {
  tools: boolean | undefined;
  images: boolean | undefined;
  className?: string;
}

/** What a model can do, as the tri-state it is: yes, no, or not known. */
export function CapabilityBadges({ tools, images, className }: CapabilityBadgesProps) {
  const { t } = useTranslation();
  const badge = (kind: "tools" | "images", value: boolean | undefined) => {
    const state = value === undefined ? "Unknown" : value ? "Yes" : "No";
    return (
      <span
        key={kind}
        title={t(`llmChat.capability.${kind}${state}`)}
        aria-label={t(`llmChat.capability.${kind}${state}`)}
        data-capability={kind}
        data-state={value === undefined ? "unknown" : value ? "yes" : "no"}
        className={cn(
          "rounded px-1 py-0.5 text-[10px] leading-none",
          value === true && "bg-primary/15 text-primary",
          value === false && "bg-muted text-muted-foreground line-through",
          value === undefined && "border border-dashed border-border text-muted-foreground",
        )}
      >
        {t(`llmChat.capability.${kind}`)}
      </span>
    );
  };
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      {badge("tools", tools)}
      {badge("images", images)}
    </span>
  );
}
