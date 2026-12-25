import { useMemo, useState } from "react";
import { Download, Plus, Trash2, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { downloadFile, downloadZip } from "@/lib/export-service";
import {
  ADR_STATUSES,
  adrFileName,
  adrToMarkdown,
  describeAdrLink,
  formatAdrNumber,
  isAdrStatus,
  useAdrActions,
  useAllAdrs,
  useDiagrams,
} from "@/features/diagram";
import type { AdrLink, AdrMarkdownLabels, AdrRecord } from "@/features/diagram";

const SELECT_CLASS =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground";

export default function DecisionsPage() {
  const { t } = useTranslation();
  const adrs = useAllAdrs();
  const diagrams = useDiagrams();
  const { addAdr, updateAdr, deleteAdr } = useAdrActions();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [linkDiagramId, setLinkDiagramId] = useState("");
  const [linkComponentId, setLinkComponentId] = useState("");

  const selected: AdrRecord | undefined = adrs.find((a) => a.id === selectedId) ?? adrs[0];

  const labels = useMemo<AdrMarkdownLabels>(
    () => ({
      untitled: t("decisions.untitled"),
      missing: t("decisions.linkMissing"),
      status: t("decisions.fields.status"),
      date: t("decisions.fields.date"),
      related: t("decisions.fields.related"),
      context: t("decisions.fields.context"),
      decision: t("decisions.fields.decision"),
      consequences: t("decisions.fields.consequences"),
    }),
    [t],
  );

  const diagramList = useMemo(
    () => Object.values(diagrams).sort((a, b) => a.name.localeCompare(b.name)),
    [diagrams],
  );
  const componentList = useMemo(() => {
    const components = diagrams[linkDiagramId]?.snapshot?.components ?? {};
    return Object.values(components).sort((a, b) => a.name.localeCompare(b.name));
  }, [diagrams, linkDiagramId]);

  const addLink = () => {
    if (!selected || !linkDiagramId) return;
    const link: AdrLink = linkComponentId
      ? { diagramId: linkDiagramId, componentId: linkComponentId }
      : { diagramId: linkDiagramId };
    updateAdr(selected.id, { links: [...selected.links, link] });
    setLinkComponentId("");
  };

  const removeLink = (index: number) => {
    if (!selected) return;
    updateAdr(selected.id, { links: selected.links.filter((_, i) => i !== index) });
  };

  const exportOne = () => {
    if (!selected) return;
    downloadFile(adrToMarkdown(selected, diagrams, labels), adrFileName(selected), "text/markdown");
  };

  const exportAll = () => {
    void downloadZip(
      adrs.map((a) => ({ filename: adrFileName(a), content: adrToMarkdown(a, diagrams, labels) })),
      "decisions.zip",
    );
  };

  const remove = () => {
    if (!selected) return;
    if (!window.confirm(t("decisions.deleteConfirm"))) return;
    deleteAdr(selected.id);
    setSelectedId(null);
  };

  return (
    <div className="min-h-screen pt-14">
      <Navbar />
      <div className="px-6 py-8">
        <div className="mx-auto max-w-[1200px]">
          <div className="mb-6 flex items-center justify-between gap-4">
            <h1 className="text-2xl font-bold">{t("decisions.title")}</h1>
            <div className="flex gap-2">
              <Button variant="outline" onClick={exportAll} disabled={adrs.length === 0}>
                <Download className="mr-2 h-4 w-4" />
                {t("decisions.exportAll")}
              </Button>
              <Button onClick={() => setSelectedId(addAdr().id)}>
                <Plus className="mr-2 h-4 w-4" />
                {t("decisions.add")}
              </Button>
            </div>
          </div>

          {adrs.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("decisions.empty")}</p>
          ) : (
            <div className="grid gap-6 md:grid-cols-[280px_1fr]">
              <ul className="space-y-1" aria-label={t("decisions.title")}>
                {adrs.map((adr) => (
                  <li key={adr.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(adr.id)}
                      aria-current={adr.id === selected?.id}
                      className={`w-full rounded-md border px-3 py-2 text-left text-sm ${
                        adr.id === selected?.id
                          ? "border-primary bg-primary/10"
                          : "border-border hover:bg-muted"
                      }`}
                    >
                      <span className="block text-[11px] text-muted-foreground">
                        {formatAdrNumber(adr.number)} · {t(`decisions.status.${adr.status}`)}
                      </span>
                      <span className="block truncate">
                        {adr.title.trim() || t("decisions.untitled")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>

              {selected && (
                <div className="space-y-4" key={selected.id}>
                  <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
                    <label className="block text-sm">
                      <span className="mb-1 block font-medium">{t("decisions.fields.title")}</span>
                      <Input
                        value={selected.title}
                        onChange={(e) => updateAdr(selected.id, { title: e.target.value })}
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="mb-1 block font-medium">{t("decisions.fields.status")}</span>
                      <select
                        className={SELECT_CLASS}
                        value={selected.status}
                        onChange={(e) => {
                          const status = e.target.value;
                          if (isAdrStatus(status)) updateAdr(selected.id, { status });
                        }}
                      >
                        {ADR_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {t(`decisions.status.${s}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {(["context", "decision", "consequences"] as const).map((field) => (
                    <label className="block text-sm" key={field}>
                      <span className="mb-1 block font-medium">
                        {t(`decisions.fields.${field}`)}
                      </span>
                      <Textarea
                        rows={4}
                        value={selected[field]}
                        onChange={(e) => updateAdr(selected.id, { [field]: e.target.value })}
                      />
                    </label>
                  ))}

                  <fieldset className="space-y-2">
                    <legend className="mb-1 text-sm font-medium">
                      {t("decisions.fields.related")}
                    </legend>
                    <ul className="flex flex-wrap gap-2">
                      {selected.links.map((link, i) => (
                        <li
                          key={`${link.diagramId}:${link.componentId ?? ""}`}
                          className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs"
                        >
                          {describeAdrLink(link, diagrams, labels.missing)}
                          <button
                            type="button"
                            aria-label={t("decisions.removeLink")}
                            onClick={() => removeLink(i)}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                      <select
                        className={SELECT_CLASS}
                        aria-label={t("decisions.linkDiagram")}
                        value={linkDiagramId}
                        onChange={(e) => {
                          setLinkDiagramId(e.target.value);
                          setLinkComponentId("");
                        }}
                      >
                        <option value="">{t("decisions.linkDiagram")}</option>
                        {diagramList.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                      <select
                        className={SELECT_CLASS}
                        aria-label={t("decisions.linkComponent")}
                        value={linkComponentId}
                        disabled={!linkDiagramId}
                        onChange={(e) => setLinkComponentId(e.target.value)}
                      >
                        <option value="">{t("decisions.linkWholeDiagram")}</option>
                        {componentList.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name || c.id}
                          </option>
                        ))}
                      </select>
                      <Button variant="outline" onClick={addLink} disabled={!linkDiagramId}>
                        {t("decisions.addLink")}
                      </Button>
                    </div>
                  </fieldset>

                  <div className="flex justify-between border-t border-border pt-4">
                    <Button variant="outline" onClick={remove}>
                      <Trash2 className="mr-2 h-4 w-4" />
                      {t("decisions.delete")}
                    </Button>
                    <Button variant="outline" onClick={exportOne}>
                      <Download className="mr-2 h-4 w-4" />
                      {t("decisions.exportMarkdown")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
