/**
 * Entry of the editable embed (`embed-editor.html`, built with `npm run build:embed`): the
 * Structura canvas on one in-memory diagram (its storage is in memory too), for hosts such as the VSCode extension that bind
 * it to files. Protocol: ./protocol.ts.
 */
// First: everything after it must see the in-memory storage.
import "./memory-storage";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import "@/infrastructure/i18n/i18n";
import "@/features/cloud/bootstrap";
import "@/features/elements/localeBundles";
import "@/features/elements/bootstrap";
import { registerBuiltInDiagramKinds } from "@/features/diagram-kinds/bootstrap";
import { registerBuiltInLanguages } from "@/features/languages/bootstrap";
import "@/index.css";
import { Toaster } from "@/components/ui/sonner";
import { EmbedEditor } from "./EmbedEditor";

registerBuiltInDiagramKinds();
registerBuiltInLanguages();

createRoot(document.getElementById("root")!).render(
  <MemoryRouter>
    <EmbedEditor />
    <Toaster />
  </MemoryRouter>,
);
