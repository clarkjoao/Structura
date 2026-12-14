import { memo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Copy, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLLMStore, type LLMConnection } from "@/features/llm";
import { AgentReviewSwitch } from "@/features/agent-bridge/AgentReviewSwitch";
import { ConnectionForm } from "./settings/ConnectionForm";
import {
  canSave,
  connectionFromDraft,
  draftFromConnection,
  emptyDraft,
  validateDraft,
  type DraftErrors,
  type DraftState,
} from "./settings/draft";

interface LLMSettingsProps {
  onClose: () => void;
}

export const LLMSettings = memo(function LLMSettings({ onClose }: LLMSettingsProps) {
  const { t } = useTranslation();
  const connections = useLLMStore((state) => state.connections);
  const activeConnectionId = useLLMStore((state) => state.activeConnectionId);
  const createConnection = useLLMStore((state) => state.createConnection);
  const updateConnection = useLLMStore((state) => state.updateConnection);
  const duplicateConnection = useLLMStore((state) => state.duplicateConnection);
  const removeConnection = useLLMStore((state) => state.removeConnection);
  const setActiveConnection = useLLMStore((state) => state.setActiveConnection);

  // The settings overlay always opens in "create" mode: an empty form the user
  // fills in to make a new connection. To edit an existing one, the user
  // explicitly picks it from the list (handleSelectConnection).
  const [draft, setDraft] = useState<DraftState>(() => emptyDraft());
  const [errors, setErrors] = useState<DraftErrors>({});

  const handleSave = () => {
    const found = validateDraft(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }
    createConnectionOrUpdate(connectionFromDraft(draft, t("llmChat.settings.connectionName")));
    onClose();
  };

  function createConnectionOrUpdate(payload: Omit<LLMConnection, "id"> & { id?: string }): void {
    if (payload.id) {
      updateConnection(payload.id, payload);
      setActiveConnection(payload.id);
      return;
    }
    createConnection(payload);
  }

  const handleSelectConnection = (id: string) => {
    const connection = connections.find((entry) => entry.id === id);
    if (!connection) {
      return;
    }
    setErrors({});
    setDraft(draftFromConnection(connection));
  };

  const handleNew = () => {
    setErrors({});
    setDraft(emptyDraft());
  };

  const handleDuplicate = (id: string) => {
    const copy = duplicateConnection(id);
    if (copy) {
      setErrors({});
      setDraft(draftFromConnection(copy));
    }
  };

  const handleRemove = (id: string) => {
    const confirmed = window.confirm(t("llmChat.settings.connectionDeleteConfirm"));
    if (!confirmed) {
      return;
    }
    const removed = removeConnection(id);
    if (!removed && id === activeConnectionId) {
      window.alert(t("llmChat.settings.cannotDeleteActive"));
    } else if (draft.id === id) {
      // Removed the entry the editor was showing — drop back to a fresh
      // create form so we don't strand the user with stale edits of a
      // now-deleted connection.
      setErrors({});
      setDraft(emptyDraft());
    }
  };

  const isCreateMode = !draft.id;
  const disableSave = !canSave(draft);

  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-background/95 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border bg-card px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-primary/20 to-primary/5 text-primary ring-1 ring-primary/15">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold tracking-tight">{t("llmChat.settings.title")}</h3>
            <p className="text-[11px] text-muted-foreground">
              {t("llmChat.settings.subtitle", {
                defaultValue: "Configure your AI provider and model",
              })}
            </p>
          </div>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          {t("common.cancel")}
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-xl space-y-5">
          {/* Connections section */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-semibold tracking-wide text-foreground">
                  {t("llmChat.settings.connectionsTitle")}
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  {t("llmChat.settings.connectionsHint", {
                    defaultValue: "Manage saved provider connections",
                  })}
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={handleNew}>
                <Plus className="mr-1 h-3.5 w-3.5" />
                {t("llmChat.settings.connectionNew")}
              </Button>
            </div>
            <ul className="space-y-1.5">
              {connections.map((connection) => {
                const isActive = connection.id === activeConnectionId;
                const isEditing = draft.id === connection.id;
                return (
                  <li
                    key={connection.id}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                      isEditing
                        ? "border-primary/60 bg-primary/5 ring-1 ring-primary/20"
                        : "border-border hover:border-primary/30"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectConnection(connection.id)}
                      className="flex min-w-0 flex-1 flex-col items-start text-left"
                    >
                      <span className="truncate font-medium">{connection.name}</span>
                      <span className="truncate text-[11px] text-muted-foreground">
                        {t("llmChat.settings.connectionProviderBadge", {
                          provider: connection.provider,
                          model: connection.model,
                        })}
                      </span>
                    </button>
                    <div className="flex items-center gap-1">
                      {isEditing ? (
                        <span
                          className="flex items-center rounded bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground"
                          aria-label={t("llmChat.settings.editingBadge")}
                        >
                          <Pencil className="mr-0.5 h-3 w-3" />
                          {t("llmChat.settings.editingBadge")}
                        </span>
                      ) : null}
                      {!isEditing && isActive ? (
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">
                          {t("llmChat.settings.activeBadge")}
                        </span>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => handleDuplicate(connection.id)}
                        aria-label={t("llmChat.settings.connectionDuplicate")}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => handleRemove(connection.id)}
                        disabled={connections.length <= 1}
                        aria-label={t("llmChat.settings.connectionDelete")}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Form section */}
          <section className="space-y-3 border-t border-border pt-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold tracking-wide text-foreground">
                {isCreateMode
                  ? t("llmChat.settings.connectionNew")
                  : draft.name || t("llmChat.settings.connectionName")}
              </h4>
              {isCreateMode ? (
                <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">
                  {t("llmChat.settings.connectionNewBadge")}
                </span>
              ) : (
                <span className="flex items-center gap-1 rounded bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground">
                  <Pencil className="h-3 w-3" />
                  {t("llmChat.settings.editingBadge")}
                </span>
              )}
            </div>
            <ConnectionForm
              draft={draft}
              errors={errors}
              isCreateMode={isCreateMode}
              onChange={(update) => setDraft(update)}
            />
          </section>

          <section className="border-t border-border pt-3">
            <AgentReviewSwitch />
          </section>

          <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="button" size="sm" onClick={handleSave} disabled={disableSave}>
              {t("common.save")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
});
