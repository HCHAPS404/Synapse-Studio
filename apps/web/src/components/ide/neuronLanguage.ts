// Neuron syntax highlighting for Monaco (Monarch). The keyword lists mirror the VS Code
// grammar in editors/vscode/syntaxes/neuron.tmLanguage.json; keep them in sync.
import type * as Monaco from "monaco-editor";

const KEYWORDS = (
  "and as assert atomic break cell class const continue elif else emit enum extern fault fn for if in " +
  "interface io is let loop match module mut not on or pass pub requires ensures invariant return safety " +
  "self signal struct task test then trusted type use var verify when while"
).split(" ");

const CONTEXTUAL = (
  "every offset prio deadline core reads writes stack interrupt after fsm state initial final entry exit do " +
  "sequence step parallel branch run until timeout wait safe_state watchdog rate reset never always implies " +
  "eventually_within max unit clocks from regs uses asm scan inputs outputs memory retain rung clock circuit " +
  "reg wire comb rising falling sync via instance frame tool point move ptp linear arc to speed accel blend " +
  "display screen bind at size row column grid theme device link within zone mutex between place event tag"
).split(" ");

export const NEURON_ID = "neuron";

export function registerNeuron(monaco: typeof Monaco): void {
  if (monaco.languages.getLanguages().some((l) => l.id === NEURON_ID)) return;
  monaco.languages.register({ id: NEURON_ID, extensions: [".neuron"] });
  monaco.languages.setLanguageConfiguration(NEURON_ID, {
    comments: { lineComment: "#" },
    brackets: [
      ["(", ")"],
      ["[", "]"],
      ["{", "}"],
    ],
    autoClosingPairs: [
      { open: "(", close: ")" },
      { open: "[", close: "]" },
      { open: "{", close: "}" },
      { open: '"', close: '"' },
    ],
    indentationRules: { increaseIndentPattern: /:\s*(#.*)?$/, decreaseIndentPattern: /^\s*$/ },
  });
  monaco.languages.setMonarchTokensProvider(NEURON_ID, {
    keywords: KEYWORDS,
    contextual: CONTEXTUAL,
    tokenizer: {
      root: [
        [/##.*$/, "comment.doc"],
        [/#.*$/, "comment"],
        [/"/, "string", "@string"],
        [/%[IQM][XBWDL]?[0-9]+(?:\.[0-9]+)?/, "number.address"],
        [/\b[0-9][0-9_]*(?:\.[0-9]+)?\s+(?:ms|us|ns|s|min|h|Hz|kHz|MHz|V|mV|A|mA|°C|%)\b/, "number.unit"],
        [/\b(?:0x[0-9A-Fa-f_]+|0b[01_]+|0o[0-7_]+|[0-9][0-9_]*(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)\b/, "number"],
        [/\b(?:true|false|none)\b/, "constant"],
        [/\b[A-Z][A-Za-z0-9_]*\b/, "type"],
        [
          /[a-z_][A-Za-z0-9_]*/,
          { cases: { "@keywords": "keyword", "@contextual": "keyword.control", "@default": "identifier" } },
        ],
        [/\|>|\?\?|->|=>|\.\.=?|[+\-*/%&|^~<>=!]=?|[?@]/, "operator"],
      ],
      string: [
        [/\\(?:[nrt\\"0{}]|x[0-9A-Fa-f]{2}|u\{[0-9A-Fa-f]+\})/, "string.escape"],
        [/\{[^}"]*\}/, "string.interpolation"],
        [/[^\\"{]+/, "string"],
        [/"/, "string", "@pop"],
      ],
    },
  });
}
