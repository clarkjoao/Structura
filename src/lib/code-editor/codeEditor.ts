import { createContext, useContext, type ComponentType } from "react";
import type { EditorProps } from "@monaco-editor/react";
import { PlainCodeEditor } from "./PlainCodeEditor";

export type CodeEditorProps = EditorProps;

/**
 * The code editor the canvas shows JSON in. The default is plain text; the editor provides Monaco
 * above its routes (`EditorCanvasProviders`).
 */
const CodeEditorContext = createContext<ComponentType<CodeEditorProps>>(PlainCodeEditor);

export const CodeEditorProvider = CodeEditorContext.Provider;

export const useCodeEditor = (): ComponentType<CodeEditorProps> => useContext(CodeEditorContext);
