import {
  usePanelActions,
  usePanelComponents,
  usePanelConnections,
  useReadOnlyPanel,
} from "./panelSource";
import { useMemo, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Trash2, ArrowRightLeft, Fingerprint, LocateFixed, Spline } from "lucide-react";
import { toast } from "sonner";
import type { Connection, ConnectionInteraction, ConnectionKind } from "@/features/diagram";
import { resolveConnectionSemantics } from "@/features/diagram";
import { useCanvasPreferencesStore } from "@/features/canvas/preferences/canvas-preferences.store";
import { useCanvasSelectionStore } from "@/features/canvas/hooks/useCanvasSelectionStore";
import { cn } from "@/lib/utils";
import {
  DATA_FLOWS,
  FLOW_KEYS,
  flowOf,
  flowPatch,
  hasHandSetArrowheads,
  interactionPatch,
  kindPatch,
  resetArrowheadsPatch,
} from "./connectionPatches";
import TechnologyCombobox from "./components/TechnologyCombobox";
import TabBar, { type Tab } from "./components/TabBar";
import { AdvancedFooter, CommitField, PANEL_LABEL_CLASS, PanelHeader, PanelSection } from "./shell";

interface ConnectionPanelProps {
  conn: Connection;
  onClose: () => void;
  updateConnection: (id: string, patch: Partial<Omit<Connection, "id">>) => void;
  removeConnection: (id: string) => void;
  focusTitleTrigger?: number;
  /** Select and frame an element — the endpoint names in the header call it. */
  onFocusElement?: (componentId: string) => void;
}

interface EndpointButtonProps {
  id: string;
  caption: string;
  onFocusElement?: (componentId: string) => void;
}

/** One end of the connection: its name, and the group it sits in as context. */
const EndpointButton = ({ id, caption, onFocusElement }: EndpointButtonProps) => {
  const { t } = useTranslation();
  const components = usePanelComponents();
  const component = components[id];
  const parent = component?.parentId ? components[component.parentId] : undefined;
  const name = component?.name?.trim() || t("common.unnamedElement");
  return (
    <button
      type="button"
      disabled={!component || !onFocusElement}
      onClick={() => onFocusElement?.(id)}
      title={name}
      className="min-w-0 flex-1 rounded-md border border-border px-2 py-1.5 text-left enabled:hover:bg-accent disabled:cursor-default"
    >
      <span className="block text-[11px] text-muted-foreground">{caption}</span>
      <span className="block truncate text-sm font-medium">{name}</span>
      {parent && (
        <span className="block truncate text-xs text-muted-foreground">
          {t("common.inGroup", { name: parent.name?.trim() || t("common.unnamedElement") })}
        </span>
      )}
    </button>
  );
};

/** The tabs of a connection, in order; the one last used is remembered across connections. */
const CONNECTION_TAB_KEY = "connection";
const CONNECTION_TABS: readonly Tab[] = ["details", "connections"];

const INTERACTIONS: readonly ConnectionInteraction[] = ["sync", "async"];
const KINDS: readonly ConnectionKind[] = ["call", "event", "command", "dependency"];

/** What a pill row is: one choice among a few, shown as chips. */
export function ChoicePills<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: V; label: string }>;
  value: V | undefined;
  onChange: (value: V) => void;
}) {
  const readOnly = useReadOnlyPanel();
  if (readOnly) {
    // A reader sees the choice made, not the ones that were not.
    const chosen = options.find((option) => option.value === value);
    if (!chosen) return null;
    return (
      <div>
        <span className={PANEL_LABEL_CLASS}>{label}</span>
        <p className="text-sm text-foreground">{chosen.label}</p>
      </div>
    );
  }
  return (
    <div>
      <span className={PANEL_LABEL_CLASS}>{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
              value === option.value
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-muted-foreground hover:bg-secondary/80 hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const ConnectionPanel = ({
  conn,
  onClose,
  updateConnection,
  removeConnection,
  focusTitleTrigger = 0,
  onFocusElement,
}: ConnectionPanelProps) => {
  const { t } = useTranslation();
  const readOnly = useReadOnlyPanel();
  const { swapConnectionDirection } = usePanelActions();
  const titleInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const semantics = resolveConnectionSemantics(conn);
  const storedTab = useCanvasPreferencesStore((s) => s.elementPanelTabByType[CONNECTION_TAB_KEY]);
  const setStoredTab = useCanvasPreferencesStore((s) => s.setElementPanelTab);
  const tab: Tab = CONNECTION_TABS.find((id) => id === storedTab) ?? "details";

  const interactionOptions = useMemo(
    () =>
      INTERACTIONS.map((value) => ({ value, label: t(`connectionPanel.interactions.${value}`) })),
    [t],
  );
  const kindOptions = useMemo(
    () => KINDS.map((value) => ({ value, label: t(`connectionPanel.kinds.${value}`) })),
    [t],
  );
  const flowOptions = useMemo(
    () =>
      DATA_FLOWS.map((value) => ({ value, label: t(`connectionPanel.flow.${FLOW_KEYS[value]}`) })),
    [t],
  );

  useEffect(() => {
    if (focusTitleTrigger > 0) {
      requestAnimationFrame(() => {
        const el = titleInputRef.current;
        if (el) {
          el.focus();
          el.select();
        }
      });
    }
  }, [focusTitleTrigger]);
  const applyPatch = (patch: Partial<Omit<Connection, "id">>) => updateConnection(conn.id, patch);

  const setInteraction = (interaction: ConnectionInteraction) =>
    applyPatch(interactionPatch(conn, interaction));

  const swap = () => {
    if (!swapConnectionDirection(conn.id)) toast.error(t("connectionPanel.swapRefused"));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader
        icon={<Spline className="h-3.5 w-3.5" />}
        typeLabel={t("common.connection")}
        name={conn.label}
        namePlaceholder={t("common.label")}
        onCommitName={(value) => applyPatch({ label: value })}
        nameInputRef={titleInputRef}
        menu={[
          {
            key: "copy-id",
            label: t("panelShell.copyId"),
            icon: Fingerprint,
            onSelect: () => {
              void navigator.clipboard?.writeText(conn.id);
              toast.success(t("panelShell.idCopied"));
            },
          },
          {
            key: "delete",
            label: t("connectionPanel.removeConnection"),
            icon: Trash2,
            destructive: true,
            separated: true,
            onSelect: () => {
              removeConnection(conn.id);
              onClose();
            },
          },
        ]}
        onClose={onClose}
      />
      <TabBar
        active={tab}
        onChange={(next) => setStoredTab(CONNECTION_TAB_KEY, next)}
        showConnections={false}
        showServices={false}
        tabs={CONNECTION_TABS}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "connections" ? (
          <RelatedTab conn={conn} onFocusElement={onFocusElement} />
        ) : (
          <PanelSection title={t("panelShell.sectionWhat")}>
            <div className="flex items-center gap-1.5">
              <EndpointButton
                id={conn.sourceId}
                caption={t("common.connectionFrom")}
                onFocusElement={onFocusElement}
              />
              {!readOnly && (
                <button
                  type="button"
                  title={t("connectionPanel.swap")}
                  aria-label={t("connectionPanel.swap")}
                  onClick={swap}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <ArrowRightLeft className="h-4 w-4" />
                </button>
              )}
              <EndpointButton
                id={conn.targetId}
                caption={t("common.connectionTo")}
                onFocusElement={onFocusElement}
              />
            </div>
            <ChoicePills
              label={t("connectionPanel.interaction")}
              options={interactionOptions}
              value={semantics.interaction}
              onChange={setInteraction}
            />
            <ChoicePills
              label={t("connectionPanel.kind")}
              options={kindOptions}
              value={semantics.kind}
              onChange={(kind) => applyPatch(kindPatch(conn, kind))}
            />
            <ChoicePills
              label={t("connectionPanel.flow.label")}
              options={flowOptions}
              value={flowOf(conn)}
              onChange={(flow) => applyPatch(flowPatch(flow))}
            />
            {!readOnly && hasHandSetArrowheads(conn) && (
              <div
                role="note"
                className="space-y-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-foreground"
              >
                <p>{t("connectionPanel.flow.handSet")}</p>
                <button
                  type="button"
                  onClick={() => applyPatch(resetArrowheadsPatch(conn))}
                  className="rounded border border-border bg-card px-2 py-1 font-medium hover:bg-accent"
                >
                  {t("connectionPanel.flow.resetArrowheads")}
                </button>
              </div>
            )}
            {(!readOnly || conn.technology) && (
              <div>
                <span className={PANEL_LABEL_CLASS}>
                  {t("connectionPanel.technologyTransport")}
                </span>
                {readOnly ? (
                  <p className="text-sm text-foreground">{conn.technology}</p>
                ) : (
                  <TechnologyCombobox
                    value={conn.technology ?? ""}
                    onSelect={(v) => applyPatch({ technology: v || undefined })}
                  />
                )}
              </div>
            )}
            <CommitField
              label={t("common.description")}
              value={conn.description ?? ""}
              multiline
              addLabel={t("panelShell.addDescription")}
              onCommit={(v) => applyPatch({ description: v || undefined })}
            />
          </PanelSection>
        )}
      </div>
      <AdvancedFooter id={conn.id} />
    </div>
  );
};

export default ConnectionPanel;

/** The other connections that touch either end, as the element's own Connections tab lists them. */
function RelatedTab({
  conn,
  onFocusElement,
}: {
  conn: Connection;
  onFocusElement?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const components = usePanelComponents();
  const connections = usePanelConnections();
  const nameOf = (id: string) => components[id]?.name?.trim() || t("common.unnamedElement");
  const touching = (elementId: string) =>
    Object.values(connections).filter(
      (other) =>
        other.id !== conn.id && (other.sourceId === elementId || other.targetId === elementId),
    );
  const ends = [conn.sourceId, ...(conn.targetId === conn.sourceId ? [] : [conn.targetId])];
  const groups = ends.map((id) => ({ id, rows: touching(id) }));
  const empty = groups.every((group) => group.rows.length === 0);

  return (
    <div className="space-y-4 px-4 py-3">
      <section>
        <h3 className="mb-1.5 text-xs font-semibold text-foreground">
          {t("connectionPanel.endpoints")}
        </h3>
        <ul className="space-y-1">
          {[
            { id: conn.sourceId, caption: t("common.connectionFrom") },
            { id: conn.targetId, caption: t("common.connectionTo") },
          ].map((end) => (
            <li key={end.caption}>
              <GoToButton
                caption={end.caption}
                name={nameOf(end.id)}
                onGo={onFocusElement && (() => onFocusElement(end.id))}
              />
            </li>
          ))}
        </ul>
      </section>
      {empty && <p className="text-xs text-muted-foreground">{t("connectionPanel.noRelated")}</p>}
      {groups
        .filter((group) => group.rows.length > 0)
        .map((group) => (
          <section key={group.id}>
            <h3 className="mb-1.5 text-xs font-semibold text-foreground">
              {t("connectionPanel.relatedAt", { name: nameOf(group.id) })}
            </h3>
            <ul className="space-y-1">
              {group.rows.map((other) => {
                const peerId = other.sourceId === group.id ? other.targetId : other.sourceId;
                const outgoing = other.sourceId === group.id;
                return (
                  <li key={other.id} className="flex items-stretch gap-1">
                    <button
                      type="button"
                      onClick={() => useCanvasSelectionStore.getState().setSelectedEdgeId(other.id)}
                      className="flex min-w-0 flex-1 items-baseline gap-2 rounded-md border border-border px-2 py-1.5 text-left text-xs hover:bg-accent"
                    >
                      <span aria-hidden className="text-muted-foreground">
                        {outgoing ? "→" : "←"}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium">{nameOf(peerId)}</span>
                      {other.label && (
                        <span className="max-w-[40%] truncate text-muted-foreground">
                          {other.label}
                        </span>
                      )}
                    </button>
                    {onFocusElement && (
                      <button
                        type="button"
                        title={t("connectionsTab.goTo", { name: nameOf(peerId) })}
                        aria-label={t("connectionsTab.goTo", { name: nameOf(peerId) })}
                        onClick={() => onFocusElement(peerId)}
                        className="flex w-8 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-accent hover:text-foreground"
                      >
                        <LocateFixed className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
    </div>
  );
}

/** A row that names an element and, when it can, takes the canvas to it. */
function GoToButton({
  caption,
  name,
  onGo,
}: {
  caption: string;
  name: string;
  onGo: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      disabled={!onGo}
      title={t("connectionsTab.goTo", { name })}
      aria-label={t("connectionsTab.goTo", { name })}
      onClick={onGo}
      className="flex w-full items-center gap-2 rounded-md border border-border px-2 py-1.5 text-left text-xs enabled:hover:bg-accent"
    >
      <span className="shrink-0 text-muted-foreground">{caption}</span>
      <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
      <LocateFixed className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}
