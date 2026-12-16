import type { EditorProps } from "@monaco-editor/react";

/**
 * The code editor the canvas shows JSON in when its host provides none: plain text, which is all a
 * reader needs and keeps a code editor (Monaco, ~20 MB of chunks) out of a viewer embedded in
 * another site (ADR-0020).
 */
export function PlainCodeEditor(props: EditorProps) {
  return (
    <pre className="h-full w-full overflow-auto p-2 text-xs">
      {props.value ?? props.defaultValue}
    </pre>
  );
}
