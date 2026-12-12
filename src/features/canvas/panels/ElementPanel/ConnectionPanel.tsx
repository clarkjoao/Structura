import { useMemo, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Trash2, ArrowRightLeft, Fingerprint, RotateCcw, Spline } from "lucide-react";
import { toast } from "sonner";
import type {
  Connection,
  ConnectionDirection,
  ConnectionInteraction,
  ConnectionKind,
  ConnectionStyle,
} from "@/features/diagram";
import {
  EdgeStyle,
  resolveConnectionSemantics,
  useConnections,
  useDiagramActions,
  useDiagramStore,
  useResolvedComponents,
} from "@/features/diagram";
import { useCanvasPreferencesStore } from "@/features/canvas/preferences/canvas-preferences.store";
import { useCanvasSelectionStore } from "@/features/canvas/hooks/useCanvasSelectionStore";
import {
  ColorPicker,
  EdgeStyleDropdown,
  MarkerCapsDropdown,
} from "@/features/canvas/selection-actions";
import {
  dropdownToEdgeStyle,
  edgeStyleToDropdown,
} from "@/features/canvas/selection-actions/edgeStyleMapping";
import { saveLastEdgeStyle } from "@/features/diagram/utils/edge-style";
import { cn } from "@/lib/utils";
import { interactionPatch, kindPatch } from "./connectionPatches";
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
  const components = useResolvedComponents();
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
const CONNECTION_TABS: readonly Tab[] = ["details", "style", "connections"];

const INTERACTIONS: readonly ConnectionInteraction[] = ["sync", "async"];
const KINDS: readonly ConnectionKind[] = ["call", "event", "command", "dependency"];
const DIRECTIONS: readonly Exclude<ConnectionDirection, "reverse">[] = [
  "unidirectional",
  "bidirectional",
];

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
  const { swapConnectionDirection } = useDiagramActions();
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
  const directionOptions = useMemo(
    () => DIRECTIONS.map((value) => ({ value, label: t(`common.${value}`) })),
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
        {tab === "style" ? (
          <StyleTab conn={conn} applyPatch={applyPatch} />
        ) : tab === "connections" ? (
          <RelatedTab conn={conn} />
        ) : (
          <PanelSection title={t("panelShell.sectionWhat")}>
            <div className="flex items-center gap-1.5">
              <EndpointButton
                id={conn.sourceId}
                caption={t("common.connectionFrom")}
                onFocusElement={onFocusElement}
              />
              <button
                type="button"
                title={t("connectionPanel.swap")}
                aria-label={t("connectionPanel.swap")}
                onClick={swap}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <ArrowRightLeft className="h-4 w-4" />
              </button>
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
              label={t("common.direction")}
              options={directionOptions}
              value={conn.direction === "bidirectional" ? "bidirectional" : "unidirectional"}
              onChange={(direction) => applyPatch({ direction })}
            />
            <div>
              <span className={PANEL_LABEL_CLASS}>{t("connectionPanel.technologyTransport")}</span>
              <TechnologyCombobox
                value={conn.technology ?? ""}
                onSelect={(v) => applyPatch({ technology: v || undefined })}
              />
            </div>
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

/** A labelled row of the style tab: the name on the left, its control on the right. */
function StyleRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={cn(PANEL_LABEL_CLASS, "mb-0")}>{label}</span>
      <div className="flex items-center gap-1">{children}</div>
    </div>
  );
}

/**
 * How the line is drawn: the controls of the edge's floating toolbar, in the panel, so they are
 * reachable without hunting for the toolbar on a long edge.
 */
function StyleTab({
  conn,
  applyPatch,
}: {
  conn: Connection;
  applyPatch: (patch: Partial<Omit<Connection, "id">>) => void;
}) {
  const { t } = useTranslation();
  const canReset = useDiagramStore((state) => {
    const id = state.activeDiagramId;
    return (state.diagrams[id ?? ""]?.edgeLayouts[conn.id]?.points?.length ?? 0) > 0;
  });
  const restyle = (patch: Partial<ConnectionStyle>) =>
    applyPatch({ style: { ...(conn.style ?? {}), ...patch } });
  const resetRoute = () => {
    const { activeDiagramId, resetEdgeControlPoints } = useDiagramStore.getState();
    if (activeDiagramId) resetEdgeControlPoints(activeDiagramId, conn.id);
  };

  return (
    <PanelSection title={t("connectionPanel.styleSection")}>
      <StyleRow label={t("connectionPanel.route")}>
        <EdgeStyleDropdown
          currentStyle={edgeStyleToDropdown(conn.style?.edgeStyle ?? EdgeStyle.EditableStep)}
          onChangeStyle={(displayValue) => {
            const edgeStyle = dropdownToEdgeStyle(displayValue);
            // Remember the pick so the next edge created starts in the same style.
            saveLastEdgeStyle(edgeStyle);
            restyle({ edgeStyle });
            // A new style starts clean: drop control points the old one drew.
            if (edgeStyle === EdgeStyle.Editable || edgeStyle === EdgeStyle.EditableStep) {
              resetRoute();
            }
          }}
        />
      </StyleRow>
      <StyleRow label={t("connectionPanel.color")}>
        <ColorPicker
          selectedColor={conn.style?.color}
          onSelectColor={(color) => restyle({ color })}
          align="end"
        />
      </StyleRow>
      <StyleRow label={t("connectionPanel.startCap")}>
        <MarkerCapsDropdown
          currentCap={conn.style?.markerStart}
          onChangeCap={(markerStart) => restyle({ markerStart })}
          capType="start"
        />
      </StyleRow>
      <StyleRow label={t("connectionPanel.endCap")}>
        <MarkerCapsDropdown
          currentCap={conn.style?.markerEnd}
          onChangeCap={(markerEnd) => restyle({ markerEnd })}
          capType="end"
        />
      </StyleRow>
      {canReset && (
        <button
          type="button"
          onClick={resetRoute}
          className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          {t("connectionPanel.resetRoute")}
        </button>
      )}
    </PanelSection>
  );
}

/** The other connections that touch either end, as the element's own Connections tab lists them. */
function RelatedTab({ conn }: { conn: Connection }) {
  const { t } = useTranslation();
  const components = useResolvedComponents();
  const connections = useConnections();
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
                  <li key={other.id}>
                    <button
                      type="button"
                      onClick={() => useCanvasSelectionStore.getState().setSelectedEdgeId(other.id)}
                      className="flex w-full items-baseline gap-2 rounded-md border border-border px-2 py-1.5 text-left text-xs hover:bg-accent"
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
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
    </div>
  );
}
