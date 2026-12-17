"use client";

// Code editor (W-R5): Monaco with Neuron highlighting, diagnostics from the compiler
// WASM (same NE#### codes as `neuron check`), hover, and format on Shift+Alt+F.
// Monaco is served from /monaco/vs (copied at build time), so it works offline.
import Editor, { loader, type BeforeMount, type OnMount } from "@monaco-editor/react";
import { useCallback, useEffect, useRef } from "react";
import type * as Monaco from "monaco-editor";
import { byteOffset, checkFiles, format, hover, type Diagnostic } from "@/compiler/client";
import { tokenColor } from "@/lib/tokens";
import { useTheme, type Theme } from "@/lib/theme";
import { NEURON_ID, registerNeuron } from "./neuronLanguage";

loader.config({ paths: { vs: "/monaco/vs" } });

const CHECK_DELAY_MS = 300;
const THEME = "synapse";
let providersRegistered = false;

/** Monaco theme on the design tokens (opaque colours only: Monaco needs hex). */
function defineTheme(monaco: typeof Monaco, theme: Theme) {
  const dark = theme === "dark";
  const c = (name: string, fallback: string) => {
    const v = tokenColor(name, fallback);
    return v.startsWith("#") ? v : fallback;
  };
  monaco.editor.defineTheme(THEME, {
    base: dark ? "vs-dark" : "vs",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": c("color-bg-canvas", dark ? "#0a0e13" : "#eef1f4"),
      "editorGutter.background": c("color-bg-canvas", dark ? "#0a0e13" : "#eef1f4"),
      "editor.lineHighlightBackground": c("color-bg-hover", dark ? "#1d262f" : "#e9edf1"),
      "editor.lineHighlightBorder": c("color-bg-hover", dark ? "#1d262f" : "#e9edf1"),
      "editorLineNumber.foreground": c("color-text-disabled", dark ? "#6f7c89" : "#8a95a1"),
      "editorLineNumber.activeForeground": c("color-text-secondary", dark ? "#a3b0bd" : "#3e4c5a"),
      "editorCursor.foreground": c("color-accent-default", dark ? "#45d0c1" : "#097368"),
      "editorWidget.background": c("color-bg-overlay", dark ? "#212b35" : "#ffffff"),
      "editorWidget.border": c("color-border-subtle", dark ? "#212a34" : "#e0e5ea"),
      "editorHoverWidget.background": c("color-bg-overlay", dark ? "#212b35" : "#ffffff"),
      "editorHoverWidget.border": c("color-border-subtle", dark ? "#212a34" : "#e0e5ea"),
    },
  });
}

function severity(monaco: typeof Monaco, s: string): Monaco.MarkerSeverity {
  if (s === "error") return monaco.MarkerSeverity.Error;
  if (s === "warning") return monaco.MarkerSeverity.Warning;
  return monaco.MarkerSeverity.Info;
}

/** Hover and format for every Neuron model; the file name comes from the model URI. */
function registerProviders(monaco: typeof Monaco) {
  if (providersRegistered) return;
  providersRegistered = true;
  const name = (m: Monaco.editor.ITextModel) => m.uri.path.replace(/^\//, "");
  monaco.languages.registerHoverProvider(NEURON_ID, {
    provideHover: async (m, position) => {
      const text = m.getValue();
      const r = await hover(name(m), text, byteOffset(text, m.getOffsetAt(position)));
      if (!r.ok || !r.hover) return null;
      return { contents: [{ value: r.hover.markdown }] };
    },
  });
  monaco.languages.registerDocumentFormattingEditProvider(NEURON_ID, {
    provideDocumentFormattingEdits: async (m) => {
      const r = await format(m.getValue());
      if (!r.ok || !r.changed) return [];
      return [{ range: m.getFullModelRange(), text: r.text }];
    },
  });
}

export function CodeEditor({
  file,
  value,
  onChange,
  onDiagnostics,
  ariaLabel,
  context,
  reveal,
  hide,
  plain,
  readOnly,
}: {
  /** Diagnostic codes not marked in the editor (expert notes in simple mode). */
  hide?: ReadonlySet<string>;
  /** A text file that is not Neuron (manifest, generated JSON): no Neuron checks. */
  plain?: boolean;
  readOnly?: boolean;
  /** Jump to a line (from the Problems panel); `n` changes on every request. */
  reveal?: { line: number; col: number; n: number } | null;
  /** Other files of the package, checked together with this one. */
  context?: Record<string, string>;
  file: string;
  value: string;
  onChange: (text: string) => void;
  onDiagnostics: (d: Diagnostic[]) => void;
  ariaLabel: string;
}) {
  const monacoRef = useRef<typeof Monaco | null>(null);
  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const report = useRef(onDiagnostics);
  const contextRef = useRef(context);
  const hideRef = useRef(hide);
  const decorations = useRef<string[]>([]);
  const theme = useTheme();
  // The editor follows the dark/light switch.
  useEffect(() => {
    const monaco = monacoRef.current;
    if (!monaco) return;
    defineTheme(monaco, theme);
    monaco.editor.setTheme(THEME);
  }, [theme]);
  const beforeMount: BeforeMount = (monaco) => defineTheme(monaco, theme);
  useEffect(() => {
    report.current = onDiagnostics;
    contextRef.current = context;
    hideRef.current = hide;
  }, [onDiagnostics, context, hide]);

  const runCheck = useCallback(
    (text: string) => {
      const monaco = monacoRef.current;
      const model = editorRef.current?.getModel();
      if (!monaco || !model) return;
      if (plain) {
        monaco.editor.setModelMarkers(model, "neuron", []);
        report.current([]);
        return;
      }
      const all = { ...(contextRef.current ?? {}), [file]: text };
      void checkFiles(all).then((r) => {
        const diags = r.ok ? r.diagnostics : (r.diagnostics ?? []);
        const here = diags.filter((d) => (!d.file || d.file === file) && !hideRef.current?.has(d.code));
        monaco.editor.setModelMarkers(
          model,
          "neuron",
          here.map((d) => ({
            severity: severity(monaco, d.severity),
            message: `${d.code} ${d.message}${d.help ? `\nhelp: ${d.help}` : ""}`,
            code: d.code,
            startLineNumber: d.start.line,
            startColumn: d.start.col,
            endLineNumber: d.end.line,
            endColumn: Math.max(d.end.col, d.start.col + 1),
          })),
        );
        // Whole-line highlight of every error line in this file (the squiggle marks the span).
        decorations.current = editorRef.current?.deltaDecorations(
          decorations.current,
          here
            .filter((d) => d.severity === "error")
            .map((d) => ({
              range: new monaco.Range(d.start.line, 1, d.start.line, 1),
              options: { isWholeLine: true, className: "neuron-error-line", glyphMarginClassName: "neuron-error-glyph" },
            })),
        ) ?? [];
        report.current(diags);
      });
    },
    [file, plain],
  );

  useEffect(() => {
    const ed = editorRef.current;
    if (!ed || !reveal) return;
    ed.revealLineInCenter(reveal.line);
    ed.setPosition({ lineNumber: reveal.line, column: Math.max(1, reveal.col) });
    ed.focus();
  }, [reveal]);

  // Check the text after the user stops typing.
  useEffect(() => {
    const timer = setTimeout(() => runCheck(value), CHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [value, runCheck]);

  const onMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    registerNeuron(monaco);
    registerProviders(monaco);
    const model = editor.getModel();
    if (model && !plain) monaco.editor.setModelLanguage(model, NEURON_ID);
    runCheck(editor.getValue());
  };

  return (
    <Editor
      height="100%"
      theme={THEME}
      defaultLanguage="plaintext"
      path={file}
      value={value}
      onChange={(v) => onChange(v ?? "")}
      beforeMount={beforeMount}
      onMount={onMount}
      options={{
        ariaLabel,
        readOnly,
        fontSize: 13.5,
        lineHeight: 22,
        padding: { top: 10 },
        renderLineHighlight: "all",
        minimap: { enabled: false },
        glyphMargin: true,
        tabSize: 2,
        insertSpaces: true,
        scrollBeyondLastLine: false,
        automaticLayout: true,
      }}
    />
  );
}
