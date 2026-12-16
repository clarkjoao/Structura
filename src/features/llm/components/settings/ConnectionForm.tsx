import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { resolveCapabilities } from "../../connections/capabilities";
import { mergeRecorded } from "./mergeRecorded";
import type { ModelInfo } from "../../connections/models";
import { ollamaModelCapabilities } from "../../connections/models";
import { getPreset } from "../../connections/presets";
import type { RecordedCapabilities } from "../../types";
import { getProxyEndpoint } from "../../providers/proxy";
import { AdvancedSection } from "./AdvancedSection";
import { CapabilityBadges } from "./CapabilityBadges";
import {
  applyChoice,
  baseUrlMessageKey,
  defaultConnectionName,
  endpointOf,
  fallbackModels,
  usesBaseUrl,
  type ConnectionChoice,
  type DraftErrors,
  type DraftState,
} from "./draft";
import { ModelPicker } from "./ModelPicker";
import { PresetPicker } from "./PresetPicker";
import { TestConnectionPanel } from "./TestConnectionPanel";
import { useModelList } from "./useModelList";

interface ConnectionFormProps {
  draft: DraftState;
  errors: DraftErrors;
  isCreateMode: boolean;
  onChange: (update: (draft: DraftState) => DraftState) => void;
}

const recordedFor = (
  model: string,
  info: ModelInfo | undefined,
): RecordedCapabilities | undefined => {
  const { tools, images } = info?.capabilities ?? {};
  if (tools === undefined && images === undefined) return undefined;
  return {
    model,
    ...(tools !== undefined ? { tools } : {}),
    ...(images !== undefined ? { images } : {}),
  };
};

/** The short form: a preset, a key, a model. The rest is folded under Advanced. */
export function ConnectionForm({ draft, errors, isCreateMode, onChange }: ConnectionFormProps) {
  const { t } = useTranslation();
  const proxyEndpoint = useMemo(() => getProxyEndpoint(), []);
  const preset = getPreset(draft.preset);
  const patch = (partial: Partial<DraftState>) =>
    onChange((current) => ({ ...current, ...partial }));
  const isProxy = draft.mode === "proxy";
  const defaultName = defaultConnectionName(draft, (key) => t(key));

  const list = useModelList(endpointOf(draft), !isProxy);
  const awaitingKey = !isProxy && preset?.local !== true && draft.apiKey.trim() === "";
  const fromEndpoint = list.status === "ready" && list.models.length > 0;
  const options: ModelInfo[] = fromEndpoint
    ? list.models
    : fallbackModels(draft.provider).map((model) => ({ ...model, capabilities: {} }));

  const handleModel = (id: string, info: ModelInfo | undefined) => {
    onChange((current) => ({ ...current, model: id, capabilities: recordedFor(id, info) }));
    // Ollama's list says nothing about a model; its own /api/show does. Best effort.
    if (draft.preset === "ollama" && info && id !== "" && draft.baseUrl) {
      void ollamaModelCapabilities(draft.baseUrl, id).then((caps) => {
        const recorded = recordedFor(id, { id, capabilities: caps });
        if (!recorded) return;
        onChange((current) =>
          current.model === id ? { ...current, capabilities: recorded } : current,
        );
      });
    }
  };

  const resolved = resolveCapabilities({
    provider: draft.provider,
    preset: draft.preset,
    model: draft.model.trim(),
    toolUse: draft.toolUse === "auto" ? undefined : draft.toolUse === "yes",
    imageInput: draft.imageInput === "auto" ? undefined : draft.imageInput === "yes",
    capabilities: draft.capabilities,
  });

  // A generic or older compatible endpoint is asked for its URL up front; the presets' are folded.
  const baseUrlInForm =
    usesBaseUrl(draft) && (draft.preset === undefined || draft.preset === "openai-compatible");

  return (
    <div className="space-y-3">
      {isCreateMode ? (
        <PresetPicker
          value={draft.choice}
          onChange={(choice: ConnectionChoice) =>
            onChange((current) => applyChoice(current, choice))
          }
        />
      ) : (
        <p className="text-xs text-muted-foreground">
          {t("llmChat.settings.preset.title")}:{" "}
          <span className="font-medium text-foreground">
            {t(
              isProxy
                ? "llmChat.settings.preset.proxy.label"
                : (preset?.label ?? `llmChat.settings.preset.${draft.choice}.label`),
            )}
          </span>
        </p>
      )}

      {isProxy ? (
        <div className="space-y-1">
          <label htmlFor="llm-proxy-url" className="text-xs text-muted-foreground">
            {t("llmChat.settings.proxyUrl")}
          </label>
          <Input id="llm-proxy-url" value={proxyEndpoint} readOnly />
        </div>
      ) : (
        <>
          {baseUrlInForm ? (
            <div className="space-y-1">
              <label htmlFor="llm-base-url" className="text-xs text-muted-foreground">
                {t("llmChat.settings.customProvider.baseUrl")}
              </label>
              <Input
                id="llm-base-url"
                value={draft.baseUrl}
                onChange={(event) => patch({ baseUrl: event.target.value })}
              />
              {errors.baseUrl ? (
                <p className="text-xs text-amber-600">{t(baseUrlMessageKey(errors.baseUrl))}</p>
              ) : null}
            </div>
          ) : null}

          {preset?.local ? null : (
            <div className="space-y-1">
              <label htmlFor="llm-api-key" className="text-xs text-muted-foreground">
                {t("llmChat.settings.apiKey")}
              </label>
              <Input
                id="llm-api-key"
                type="password"
                autoComplete="off"
                value={draft.apiKey}
                onChange={(event) => patch({ apiKey: event.target.value })}
              />
              <p className="text-[11px] text-muted-foreground">
                {t("llmChat.settings.keyNote")}
                {preset?.keyUrl ? (
                  <>
                    {" "}
                    <a
                      href={preset.keyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary underline"
                    >
                      {t("llmChat.settings.preset.getKey")}
                    </a>
                  </>
                ) : null}
              </p>
            </div>
          )}

          <ModelPicker
            value={draft.model}
            options={options}
            status={list.status}
            fromEndpoint={fromEndpoint}
            awaitingKey={awaitingKey}
            onChange={handleModel}
            onRefresh={list.refresh}
          />

          {draft.model.trim() !== "" ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <CapabilityBadges tools={resolved.tools} images={resolved.images} />
              {resolved.tools === undefined ? (
                <span>{t("llmChat.connection.test.unknownHint")}</span>
              ) : null}
            </div>
          ) : null}

          <AdvancedSection
            draft={draft}
            errors={errors}
            baseUrlInForm={baseUrlInForm}
            onChange={patch}
          />

          <TestConnectionPanel
            draft={draft}
            onRecord={(recorded) =>
              onChange((current) => ({
                ...current,
                capabilities: mergeRecorded(current.capabilities, recorded),
              }))
            }
          />
        </>
      )}

      <div className="space-y-1">
        <label htmlFor="llm-conn-name" className="text-xs text-muted-foreground">
          {t("llmChat.settings.connectionNameOptional")}
        </label>
        <Input
          id="llm-conn-name"
          value={draft.name}
          placeholder={defaultName}
          onChange={(event) => patch({ name: event.target.value })}
        />
      </div>
    </div>
  );
}
