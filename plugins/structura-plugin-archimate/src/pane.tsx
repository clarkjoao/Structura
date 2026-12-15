import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Select } from "@structura/ui";
import type {
  PluginEditorMarker,
  PluginPanelProps,
  StructuraPluginApi,
} from "./types/plugin.types";
import { toExchange } from "./exchange/export";
import { elementByXsi, LAYERS, type LayerId } from "./exchange/elements";
import { VIEW_ALL, VIEW_FIRST } from "./exchange/import";
import { readArchimate } from "./exchange/read";
import { englishOf, importArchimate } from "./language";
import { forgetImport, recallImport } from "./remember";
import { localeOf, t } from "./i18n";

export const PANE_ID = "archimate-pane";

/** What a diagram remembers once it shows an XML: the XML, and how much of it is drawn. */
interface Stored {
  source: string;
  view: string;
  /** The layers drawn; every layer when absent. */
  layers?: LayerId[];
}
const storageKey = (diagramId: string) => `source:${diagramId}`;

/**
 * The ArchiMate pane (a document pane, as CALM's and opscr's): the diagram as an exchange file
 * beside the canvas. It follows the diagram until the user edits or applies an XML; from then on it
 * keeps that XML (the diagram is what it reads) and the settings say how much of it is drawn: a
 * view of the model, and which layers. Apply replaces the diagram's elements, as one undo step.
 */
export function createArchimatePane(api: StructuraPluginApi) {
  return function ArchimatePane({ context }: PluginPanelProps) {
    const locale = localeOf(context.locale);
    const { CodeEditor } = api.ui;
    const [text, setText] = useState("");
    const [dirty, setDirty] = useState(false);
    const [kept, setKept] = useState(false);
    const [hasDiagram, setHasDiagram] = useState(false);
    const [view, setView] = useState(VIEW_FIRST);
    const [layers, setLayers] = useState<LayerId[] | undefined>(undefined);
    const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
    const dirtyRef = useRef(false);
    dirtyRef.current = dirty;
    const keptRef = useRef(false);
    keptRef.current = kept;
    const activeRef = useRef<string | null>(null);

    /** The diagram as it is: its exchange file, or the XML it was last drawn from. */
    const reload = useCallback(async () => {
      const id = api.getActiveDiagramId();
      activeRef.current = id;
      const diagram = api.getDiagram();
      setHasDiagram(!!diagram);
      if (!diagram || !id) {
        setText("");
        return;
      }
      const stored = await api.storage.get<Stored>(storageKey(id));
      if (activeRef.current !== id) return;
      if (stored) {
        setText(stored.source);
        setView(stored.view);
        setLayers(stored.layers);
        setKept(true);
      } else {
        // A diagram drawn from an import shows that file, with all its views, not the smaller one
        // it would export.
        const imported = await recallImport(diagram.components.map((c) => c.label));
        if (activeRef.current !== id) return;
        if (imported) {
          setText(imported);
          setKept(true);
          await api.storage.set<Stored>(storageKey(id), { source: imported, view: VIEW_FIRST });
        } else {
          setText(toExchange(diagram));
          setKept(false);
        }
        setView(VIEW_FIRST);
        setLayers(undefined);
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
      // Follow the diagram while the pane only mirrors it; follow the user to another diagram.
      return api.onDiagramChange(() => {
        const changedDiagram = api.getActiveDiagramId() !== activeRef.current;
        if (changedDiagram || (!dirtyRef.current && !keptRef.current)) void reload();
      });
    }, [reload]);

    const read = useMemo(() => readArchimate(text), [text]);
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
    const present = useMemo(() => {
      const counts = new Map<LayerId, number>();
      for (const element of read.elements) {
        const layer = elementByXsi(element.type)?.layer;
        if (layer) counts.set(layer, (counts.get(layer) ?? 0) + 1);
      }
      return LAYERS.filter((layer) => counts.has(layer.id)).map((layer) => ({
        layer,
        count: counts.get(layer.id) ?? 0,
      }));
    }, [read]);

    /** Draws `text` as `nextView` and `nextLayers` in place of what the diagram has, as one step. */
    const apply = async (nextView: string, nextLayers: LayerId[] | undefined) => {
      setMessage(null);
      try {
        const result = await importArchimate(
          text,
          { existingComponents: {}, existingConnections: {}, anchor: { x: 0, y: 0 } },
          { view: nextView, ...(nextLayers ? { layers: nextLayers } : {}) },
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
          await api.storage.set<Stored>(storageKey(id), {
            source: text,
            view: nextView,
            ...(nextLayers ? { layers: nextLayers } : {}),
          });
        }
        setView(nextView);
        setLayers(nextLayers);
        setKept(true);
        setDirty(false);
        setMessage({
          kind: "ok",
          text: t("applied", locale, {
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

    const toggleLayer = (id: LayerId) => {
      const every = present.map((entry) => entry.layer.id);
      const current = layers ?? every;
      const next = current.includes(id) ? current.filter((l) => l !== id) : [...current, id];
      if (next.length === 0) return; // at least one layer stays
      void apply(view, next.length === every.length ? undefined : next);
    };

    if (!hasDiagram) {
      return <p className="p-4 text-xs text-muted-foreground">{t("empty", locale)}</p>;
    }

    const viewOptions = [
      { value: VIEW_FIRST, label: t("viewFirst", locale) },
      { value: VIEW_ALL, label: t("viewAll", locale) },
      ...read.views.map((candidate) => ({
        value: candidate.id,
        label: candidate.name || candidate.id,
      })),
    ];
    const chosen = layers ?? present.map((entry) => entry.layer.id);

    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="space-y-2 border-b border-border px-4 py-3">
          <p className="text-xs text-muted-foreground">{t("intro", locale)}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={dirty ? "secondary" : "outline"}>
              {dirty ? t("edited", locale) : kept ? t("showing", locale) : t("inSync", locale)}
            </Badge>
            <Badge variant={errors > 0 ? "destructive" : "outline"}>
              {markers.length > 0
                ? t("problems", locale, { n: markers.length })
                : t("noProblems", locale)}
            </Badge>
            <Badge variant="outline">{t("elements", locale, { n: read.elements.length })}</Badge>
          </div>
          <div className="space-y-1.5 pt-1" role="group" aria-label={t("settings", locale)}>
            <p className="text-xs font-medium text-foreground">{t("settings", locale)}</p>
            <div className="flex items-center gap-2">
              <span className="w-14 text-xs text-muted-foreground">{t("view", locale)}</span>
              <Select
                aria-label={t("view", locale)}
                value={viewOptions.some((o) => o.value === view) ? view : VIEW_FIRST}
                options={viewOptions}
                disabled={errors > 0 || !read.model}
                onValueChange={(value) => void apply(value, layers)}
              />
            </div>
            {present.length > 0 && (
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("layers", locale)}</span>
                <div className="flex flex-wrap gap-1.5">
                  {present.map(({ layer, count }) => (
                    <Button
                      key={layer.id}
                      size="sm"
                      variant={chosen.includes(layer.id) ? "default" : "outline"}
                      aria-pressed={chosen.includes(layer.id)}
                      data-testid={`archimate-layer-${layer.id}`}
                      disabled={errors > 0}
                      onClick={() => toggleLayer(layer.id)}
                    >
                      {locale === "pt-BR" ? layer.ptBR : layer.en} · {count}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              {kept ? t("viewNote", locale) : t("settingsHint", locale)}
            </p>
          </div>
        </div>
        <div className="min-h-0 flex-1">
          <CodeEditor
            value={text}
            language="xml"
            path="archimate://active-diagram.xml"
            markers={markers}
            onChange={(value) => {
              setText(value);
              setDirty(true);
            }}
            onSave={() => void apply(view, layers)}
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
              onClick={() => void apply(view, layers)}
            >
              {t("apply", locale)}
            </Button>
          </div>
        </div>
      </div>
    );
  };
}
