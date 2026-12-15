import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button } from "@structura/ui";
import type {
  PluginEditorMarker,
  PluginPanelProps,
  StructuraPluginApi,
} from "./types/plugin.types";
import { toCalm } from "./calm/export";
import { readCalm } from "./calm/read";
import { calmLanguage, englishOf } from "./language";
import { localeOf, t } from "./i18n";

export const PANE_ID = "calm-pane";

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
    const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
    const dirtyRef = useRef(false);
    dirtyRef.current = dirty;

    const reload = useCallback(() => {
      const diagram = api.getDiagram();
      setHasDiagram(!!diagram);
      setHasFlows((diagram?.flows?.length ?? 0) > 0);
      if (!diagram) {
        setText("");
        return;
      }
      setText(toCalm(diagram));
      setDirty(false);
    }, []);

    useEffect(() => {
      reload();
      // Follow the diagram while the user has not started editing the text.
      return api.onDiagramChange(() => {
        if (!dirtyRef.current) reload();
      });
    }, [reload]);

    const read = useMemo(() => readCalm(text), [text]);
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

    const apply = async () => {
      setMessage(null);
      try {
        const result = await calmLanguage.parse!(text, {
          existingComponents: {},
          existingConnections: {},
          anchor: { x: 0, y: 0 },
        });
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

    if (!hasDiagram) {
      return <p className="p-4 text-xs text-muted-foreground">{t("empty", locale)}</p>;
    }

    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="space-y-2 border-b border-border px-4 py-3">
          <p className="text-xs text-muted-foreground">{t("intro", locale)}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={dirty ? "secondary" : "outline"}>
              {dirty ? t("edited", locale) : t("inSync", locale)}
            </Badge>
            <Badge variant={errors > 0 ? "destructive" : "outline"}>
              {markers.length > 0
                ? t("problems", locale, { n: markers.length })
                : t("noProblems", locale)}
            </Badge>
          </div>
          {hasFlows && <p className="text-xs text-muted-foreground">{t("flowsNote", locale)}</p>}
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
            onSave={() => void apply()}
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
            <Button variant="outline" size="sm" onClick={reload}>
              {t("reload", locale)}
            </Button>
            <Button
              size="sm"
              disabled={!dirty || errors > 0}
              title={t("applyHint", locale)}
              onClick={() => void apply()}
            >
              {t("apply", locale)}
            </Button>
          </div>
        </div>
      </div>
    );
  };
}
