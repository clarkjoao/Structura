import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { AlertCircle, FileUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import {
  importAddedSomething,
  importLanguageText,
} from "@/features/canvas/chrome/languageTextPaste";
import { MERMAID_LANGUAGE_ID } from "@/features/languages/mermaid";
import { validateText } from "@/features/languages/service";
import { resolveLanguageText } from "@/features/languages/text";
import type { LanguageProblem } from "@/features/languages/language.types";

interface MermaidImportSectionProps {
  /** Import into the open diagram (the editor); otherwise create one in `targetFolderId`. */
  intoActiveDiagram: boolean;
  targetFolderId: string | null;
  onDone: () => void;
}

const EXTENSIONS = ".mmd,.mermaid,.md,.txt";

/**
 * The Import modal's Mermaid format (ADR-0015): paste a block or pick a file, see its problems as
 * you type, and import it through the Mermaid language — into the open diagram in the editor, or
 * into a new diagram on the dashboard.
 */
export function MermaidImportSection({
  intoActiveDiagram,
  targetFolderId,
  onDone,
}: MermaidImportSectionProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [problems, setProblems] = useState<LanguageProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!text.trim()) {
      setProblems([]);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      void validateText(MERMAID_LANGUAGE_ID, text).then((found) => {
        if (current) setProblems(found);
      });
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text]);

  const errors = problems.filter((problem) => problem.severity === "error");
  const others = problems.filter((problem) => problem.severity !== "error");
  const describe = (problem: LanguageProblem) =>
    (problem.line ? `${problem.line}: ` : "") +
    resolveLanguageText(problem.message, t, i18n.language);

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setText(await file.text());
  };

  const runImport = async () => {
    if (!text.trim() || errors.length > 0) return;
    setBusy(true);
    try {
      if (!intoActiveDiagram) {
        const name = fileName?.replace(/\.[^.]+$/, "") || t("import.mermaid.defaultName");
        const diagram = useDiagramStore
          .getState()
          .addDiagram(name, "container", undefined, targetFolderId);
        useDiagramStore.getState().openDiagram(diagram.id);
        const outcome = await importLanguageText(MERMAID_LANGUAGE_ID, text, { x: 0, y: 0 });
        if (!importAddedSomething(outcome)) return;
        onDone();
        navigate(`/model/${diagram.id}`);
        return;
      }
      const outcome = await importLanguageText(MERMAID_LANGUAGE_ID, text, { x: 0, y: 0 });
      if (importAddedSomething(outcome)) onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {intoActiveDiagram ? t("import.mermaid.hintEditor") : t("import.mermaid.hintDashboard")}
      </p>
      <Textarea
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setFileName(null);
        }}
        placeholder={t("import.mermaid.placeholder")}
        aria-label={t("import.mermaid.textLabel")}
        className="min-h-[160px] font-mono text-xs"
        spellCheck={false}
      />
      {(errors.length > 0 || others.length > 0) && (
        <ul className="space-y-1 text-xs" aria-live="polite">
          {[...errors, ...others].slice(0, 5).map((problem, index) => (
            <li
              key={`${problem.code}-${index}`}
              className={
                problem.severity === "error"
                  ? "flex items-start gap-1.5 text-destructive"
                  : "flex items-start gap-1.5 text-muted-foreground"
              }
            >
              <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
              <span>{describe(problem)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
          <FileUp className="mr-2 h-4 w-4" />
          {fileName ?? t("import.mermaid.chooseFile")}
        </Button>
        <Button
          type="button"
          className="flex-1"
          disabled={busy || !text.trim() || errors.length > 0}
          onClick={() => void runImport()}
        >
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {t("import.mermaid.import")}
        </Button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={EXTENSIONS}
        className="hidden"
        tabIndex={-1}
        aria-label={t("import.mermaid.chooseFile")}
        onChange={(event) => {
          void pickFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </div>
  );
}
