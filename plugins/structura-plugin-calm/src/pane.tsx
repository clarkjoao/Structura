import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Select } from "@structura/ui";
import type {
  PluginEditorMarker,
  PluginPanelProps,
  StructuraPluginApi,
} from "./types/plugin.types";
import { toCalm } from "./calm/export";
import { readCalm } from "./calm/read";
import { englishOf, importCalm } from "./language";
import { availableViews, VIEW_LEVELS, viewOf, type ViewLevel } from "./calm/view";
import { localeOf, t } from "./i18n";
import { forgetImport, recallImport } from "./remember";

export const PANE_ID = "calm-pane";

/** What a diagram remembers while it shows a view: the full JSON the view reads, and which view. */
interface StoredView {
  level: ViewLevel;
  scope?: string;
  source: string;
}
const storageKey = (diagramId: string) => `view:${diagramId}`;

const LEVEL_TEXT = {
  all: "levelAll",
  context: "levelContext",
  container: "levelContainer",
  component: "levelComponent",
} as const;

/**
 * The CALM pane (a document pane, as opscr's): the active diagram as CALM JSON beside the canvas.
 * It follows the diagram until the user edits; Apply replaces the diagram's elements with what the
 * text says, as one undo step.
 */
export function createCalmPane(api: StructuraPluginApi) {
  return function CalmPane({ context }: PluginPanelProps) {
    const locale = localeOf(context.locale);
    const { CodeEditor } = api.ui;
    const [text, setText] = useState("");
    const [dirty, setDirty] = useState(false);
    const [hasDiagram, setHasDiagram] = useState(false);
    const [hasFlows, setHasFlows] = useState(false);
    const [kept, setKept] = useState(false);
    const [level, setLevel] = useState<ViewLevel>("all");
    const [scope, setScope] = useState<string | undefined>(undefined);
    const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
    const dirtyRef = useRef(false);
    dirtyRef.current = dirty;
    const keptRef = useRef(false);
    keptRef.current = kept;
    const activeRef = useRef<string | null>(null);

    /** The diagram as it is: its CALM text, or — while it shows a view — the JSON the view reads. */
    const reload = useCallback(async () => {
      const id = api.getActiveDiagramId();
      activeRef.current = id;
      const diagram = api.getDiagram();
      setHasDiagram(!!diagram);
      setHasFlows((diagram?.flows?.length ?? 0) > 0);
      if (!diagram || !id) {
        setText("");
        setLevel("all");
        return;
      }
      const stored = await api.storage.get<StoredView>(storageKey(id));
      if (activeRef.current !== id) return;
      if (stored) {
        setText(stored.source);
        setLevel(stored.level);
        setScope(stored.scope);
        setKept(true);
      } else {
        // A diagram drawn from an import shows that JSON as written, not the lossy one it exports.
        const imported = await recallImport(diagram.components.map((c) => c.label));
        if (activeRef.current !== id) return;
        if (imported) {
          setText(imported);
          setKept(true);
          await api.storage.set<StoredView>(storageKey(id), { level: "all", source: imported });
        } else {
          setText(toCalm(diagram));
          setKept(false);
        }
        setLevel("all");
        setScope(undefined);
      }
      setDirty(false);
    }, []);

    const reloadFromDiagram = async () => {
      const id = api.getActiveDiagramId();
      if (id) await api.storage.remove(storageKey(id));
      await forgetImport();
      setMessage(null);
      await reload();
    };

    useEffect(() => {
      void reload();
      // Follow the diagram while the user has not started editing and it shows all of it; follow
      // the user to another diagram either way.
      return api.onDiagramChange(() => {
        const changedDiagram = api.getActiveDiagramId() !== activeRef.current;
        if (changedDiagram || (!dirtyRef.current && !keptRef.current)) void reload();
      });
    }, [reload]);

    const read = useMemo(() => readCalm(text), [text]);
    const scopes = useMemo(() => viewOf(read, { level: "container" }).scopes, [read]);
    const markers: PluginEditorMarker[] = useMemo(
      () =>
        read.problems.map((problem) => ({
          line: problem.line ?? 1,
          message: englishOf(problem.message),
          severity: problem.severity,
        })),
      [read],
    );
    const errors = markers.filter((marker) => marker.severity === "error").length;

    /** Draws `text` read at `next` in place of what the diagram has, as one history step. */
    const show = async (next: ViewLevel, nextScope: string | undefined) => {
      setMessage(null);
      try {
        const result = await importCalm(
          text,
          { existingComponents: {}, existingConnections: {}, anchor: { x: 0, y: 0 } },
          { level: next, ...(nextScope ? { scope: nextScope } : {}) },
        );
        if (result.components.length === 0) {
          setMessage({ kind: "error", text: t("nothing", locale) });
          return;
        }
        const current = api.getDiagram();
        api.applyChanges({
          remove: current?.components.map((component) => component.id) ?? [],
          add: result.components,
          connect: result.connections,
        });
        const id = api.getActiveDiagramId();
        if (id) {
          await api.storage.set<StoredView>(storageKey(id), {
            level: next,
            ...(result.scope ? { scope: result.scope } : {}),
            source: text,
          });
        }
        setKept(true);
        setLevel(next);
        setScope(result.scope);
        setDirty(false);
        setMessage({
          kind: "ok",
          text:
            next === "all"
              ? t("applied", locale, { n: result.components.length, c: result.connections.length })
              : t("switched", locale, {
                  level: t(LEVEL_TEXT[next], locale),
                  n: result.components.length,
                  c: result.connections.length,
                }),
        });
      } catch (error) {
        setMessage({
          kind: "error",
          text: t("failed", locale, {
            reason: error instanceof Error ? error.message : String(error),
          }),
        });
      }
    };

    const views = useMemo(() => availableViews(read), [read]);
    const available = (candidate: ViewLevel): boolean =>
      candidate === "all" ? true : views[candidate];
    const anyView = Object.values(views).some(Boolean);
    const scopeOptions = level === "container" ? scopes.container : scopes.component;

    if (!hasDiagram) {
      return <p className="p-4 text-xs text-muted-foreground">{t("empty", locale)}</p>;
    }

    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="space-y-2 border-b border-border px-4 py-3">
          <p className="text-xs text-muted-foreground">{t("intro", locale)}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={dirty ? "secondary" : "outline"}>
              {dirty
                ? t("edited", locale)
                : level !== "all"
                  ? t("viewing", locale, { level: t(LEVEL_TEXT[level], locale) })
                  : kept
                    ? t("showing", locale)
                    : t("inSync", locale)}
            </Badge>
            <Badge variant={errors > 0 ? "destructive" : "outline"}>
              {markers.length > 0
                ? t("problems", locale, { n: markers.length })
                : t("noProblems", locale)}
            </Badge>
          </div>
          {hasFlows && <p className="text-xs text-muted-foreground">{t("flowsNote", locale)}</p>}
          <div className="space-y-1.5 pt-1" role="group" aria-label={t("contextLabel", locale)}>
            <p className="text-xs font-medium text-foreground">{t("contextLabel", locale)}</p>
            {!anyView && read.doc ? (
              <p className="text-xs text-muted-foreground">{t("noViews", locale)}</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {VIEW_LEVELS.map((candidate) => (
                  <Button
                    key={candidate}
                    size="sm"
                    variant={level === candidate ? "default" : "outline"}
                    aria-pressed={level === candidate}
                    data-testid={`calm-level-${candidate}`}
                    disabled={errors > 0 || !available(candidate)}
                    onClick={() => void show(candidate, undefined)}
                  >
                    {t(LEVEL_TEXT[candidate], locale)}
                  </Button>
                ))}
              </div>
            )}
            {(level === "container" || level === "component") && scopeOptions.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">{t("scope", locale)}</span>
                <Select
                  aria-label={t("scope", locale)}
                  value={scope ?? scopeOptions[0].id}
                  options={scopeOptions.map((option) => ({ value: option.id, label: option.name }))}
                  onValueChange={(value) => void show(level, value)}
                />
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              {level !== "all"
                ? t("viewNote", locale)
                : kept
                  ? t("keptNote", locale)
                  : hasFlows
                    ? t("viewFlows", locale)
                    : t("contextHint", locale)}
            </p>
          </div>
        </div>
        <div className="min-h-0 flex-1">
          <CodeEditor
            value={text}
            language="json"
            path="calm://active-diagram.json"
            markers={markers}
            onChange={(value) => {
              setText(value);
              setDirty(true);
            }}
            onSave={() => void show(level, scope)}
            height="100%"
          />
        </div>
        <div className="space-y-2 border-t border-border px-4 py-3">
          {message && (
            <p
              className={
                message.kind === "error" ? "text-xs text-destructive" : "text-xs text-foreground"
              }
              aria-live="polite"
            >
              {message.text}
            </p>
          )}
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!kept && !dirty}
              onClick={() => void reloadFromDiagram()}
            >
              {t("reload", locale)}
            </Button>
            <Button
              size="sm"
              disabled={!dirty || errors > 0}
              title={t("applyHint", locale)}
              onClick={() => void show(level, scope)}
            >
              {t("apply", locale)}
            </Button>
          </div>
        </div>
      </div>
    );
  };
}
