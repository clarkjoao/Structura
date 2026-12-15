import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import {
  baseUrlMessageKey,
  usesBaseUrl,
  type DraftErrors,
  type DraftState,
  type OverrideChoice,
} from "./draft";
import { getPreset } from "../../connections/presets";

interface AdvancedSectionProps {
  draft: DraftState;
  errors: DraftErrors;
  /** The base URL is already in the short form (a generic endpoint), so it is not repeated here. */
  baseUrlInForm: boolean;
  onChange: (patch: Partial<DraftState>) => void;
}

const selectClass = "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm";

/**
 * Everything a preset fills in, and the capability overrides, folded away: most connections never
 * open it. Open from the start for a connection saved before presets, whose URL and header live here.
 */
export function AdvancedSection({ draft, errors, baseUrlInForm, onChange }: AdvancedSectionProps) {
  const { t } = useTranslation();
  const custom = draft.provider === "custom";
  const localKey = getPreset(draft.preset)?.local === true;

  const override = (
    id: string,
    label: string,
    value: OverrideChoice,
    set: (next: OverrideChoice) => void,
  ) => (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <select
        id={id}
        className={selectClass}
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          if (next === "auto" || next === "yes" || next === "no") set(next);
        }}
      >
        <option value="auto">{t("llmChat.settings.advanced.auto")}</option>
        <option value="yes">{t("llmChat.settings.advanced.yes")}</option>
        <option value="no">{t("llmChat.settings.advanced.no")}</option>
      </select>
    </div>
  );

  return (
    <details className="space-y-1" open={draft.preset === undefined && custom}>
      <summary className="cursor-pointer text-xs text-muted-foreground">
        {t("llmChat.settings.customProvider.advanced")}
      </summary>
      <div className="mt-2 space-y-3">
        {localKey ? (
          <div className="space-y-1">
            <label htmlFor="llm-api-key" className="text-xs text-muted-foreground">
              {t("llmChat.settings.keyOptional")}
            </label>
            <Input
              id="llm-api-key"
              type="password"
              value={draft.apiKey}
              onChange={(event) => onChange({ apiKey: event.target.value })}
            />
          </div>
        ) : null}

        {usesBaseUrl(draft) && !baseUrlInForm ? (
          <div className="space-y-1">
            <label htmlFor="llm-base-url" className="text-xs text-muted-foreground">
              {t("llmChat.settings.customProvider.baseUrl")}
            </label>
            <Input
              id="llm-base-url"
              value={draft.baseUrl}
              onChange={(event) => onChange({ baseUrl: event.target.value })}
            />
            {errors.baseUrl ? (
              <p className="text-xs text-amber-600">{t(baseUrlMessageKey(errors.baseUrl))}</p>
            ) : null}
          </div>
        ) : null}

        {custom ? (
          <div className="space-y-1">
            <label htmlFor="llm-auth-header" className="text-xs text-muted-foreground">
              {t("llmChat.settings.customProvider.authHeader")}
            </label>
            <Input
              id="llm-auth-header"
              placeholder="Authorization"
              value={draft.authHeader}
              onChange={(event) => onChange({ authHeader: event.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              {t("llmChat.settings.customProvider.authHeaderHint")}
            </p>
          </div>
        ) : null}

        {custom ? (
          <div className="space-y-1">
            <label htmlFor="llm-extra-headers" className="text-xs text-muted-foreground">
              {t("llmChat.settings.customProvider.extraHeaders")}
            </label>
            <textarea
              id="llm-extra-headers"
              rows={3}
              spellCheck={false}
              className="w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-xs"
              value={draft.extraHeadersText}
              onChange={(event) => onChange({ extraHeadersText: event.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              {t("llmChat.settings.customProvider.extraHeadersHint")}
            </p>
            {errors.extraHeaders ? (
              <p className="text-xs text-amber-600">
                {t("llmChat.settings.customProvider.extraJsonInvalid")}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-1">
          <label htmlFor="llm-extra-body-params" className="text-xs text-muted-foreground">
            {t("llmChat.settings.customProvider.extraBodyParams")}
          </label>
          <textarea
            id="llm-extra-body-params"
            rows={3}
            spellCheck={false}
            className="w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-xs"
            value={draft.extraBodyParamsText}
            onChange={(event) => onChange({ extraBodyParamsText: event.target.value })}
          />
          <p className="text-xs text-muted-foreground">
            {t("llmChat.settings.customProvider.extraBodyParamsHint")}
          </p>
          {errors.extraBodyParams ? (
            <p className="text-xs text-amber-600">
              {t("llmChat.settings.customProvider.extraJsonInvalid")}
            </p>
          ) : null}
        </div>

        <div className="space-y-2 rounded-md border border-border p-2">
          <div>
            <p className="text-xs font-medium">{t("llmChat.settings.advanced.capabilities")}</p>
            <p className="text-[11px] text-muted-foreground">
              {t("llmChat.settings.advanced.capabilitiesHint")}
            </p>
          </div>
          {override(
            "llm-override-tools",
            t("llmChat.settings.advanced.tools"),
            draft.toolUse,
            (toolUse) => onChange({ toolUse }),
          )}
          {override(
            "llm-override-images",
            t("llmChat.settings.advanced.images"),
            draft.imageInput,
            (imageInput) => onChange({ imageInput }),
          )}
        </div>
      </div>
    </details>
  );
}
