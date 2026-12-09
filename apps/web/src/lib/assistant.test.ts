// The assistant page (web-assistant A-R2, A-R4, A-R5, A-R7).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HISTORY_MAX, addExchange, lineDiff, parseHistory, parseProposal, proposeBody, proposeError, targetsOf, type Exchange } from "./assistant";
import type { Project } from "./projects";

describe("propose reply", () => {
  it("reads a verified and an unverified reply, and rejects anything else", () => {
    const ok = parseProposal({ program: "module m for mcu\n", verified: true, attempts: 2, explanation: "x", diagnostics: [], model: "m", usage: { input_tokens: 10, output_tokens: 3 } });
    expect(ok).toMatchObject({ verified: true, attempts: 2, model: "m", usage: { input: 10, output: 3 } });
    const bad = parseProposal({ program: "x", verified: false, diagnostics: [{ code: "NE0802", message: "no safe state", start: { line: 4 } }] });
    expect(bad?.diagnostics).toEqual([{ code: "NE0802", message: "no safe state", line: 4 }]);
    expect(bad?.attempts).toBe(1);
    expect(parseProposal({ verified: true })).toBeNull();
    expect(parseProposal("oops")).toBeNull();
  });

  it("maps failures to plain states", () => {
    expect(proposeError(503, "NE1301")).toBe("not_connected");
    expect(proposeError(404, undefined)).toBe("not_connected");
    expect(proposeError(429, "NE1104")).toBe("quota");
    expect(proposeError(502, "NE1302")).toBe("failed");
    expect(proposeError(401, undefined)).toBe("auth");
  });

  it("sends your own key only in bring-your-own mode", () => {
    const own = { baseUrl: "https://example.test/v1", model: "m", key: "sk-secret" };
    expect(proposeBody({ goal: "g", dialect: "mcu", mode: "assistant", own })).not.toHaveProperty("byo_key");
    expect(proposeBody({ goal: "g", dialect: "mcu", mode: "byo", own })).toMatchObject({ mode: "bring-your-own", byo_key: "sk-secret", byo_model: "m" });
  });
});

describe("context", () => {
  it("offers each device module with its dialect, and the cell", () => {
    const p: Project = {
      id: "p",
      name: "p",
      created: 0,
      updated: 0,
      folders: [],
      devices: [
        { id: "uno", kind: "mcu", type: "arduino_uno_r3" },
        { id: "fpga", kind: "fpga", type: "nexys_a7_100t" },
      ],
      files: { "uno/uno.neuron": "", "fpga/fpga.neuron": "", "sources/system.neuron": "" },
    };
    expect(targetsOf(p).map((t) => `${t.file}:${t.dialect}`)).toEqual(["uno/uno.neuron:mcu", "fpga/fpga.neuron:hdl", "sources/system.neuron:cell"]);
  });
});

describe("history", () => {
  it("keeps the newest exchanges, at most the limit, and never stores what it cannot read", () => {
    fc.assert(
      fc.property(fc.array(fc.string(), { maxLength: 40 }), (goals) => {
        let list: Exchange[] = [];
        goals.forEach((goal, i) => (list = addExchange(list, { id: `e${i}`, goal, at: i, file: null, reply: null, error: null })));
        expect(list.length).toBe(Math.min(goals.length, HISTORY_MAX));
        expect(list.at(-1)?.goal).toBe(goals.at(-1));
        expect(parseHistory(JSON.stringify(list))).toEqual(list);
      }),
    );
    expect(parseHistory("{not json")).toEqual([]);
    expect(parseHistory(JSON.stringify([{ id: 1 }]))).toEqual([]);
  });
});

describe("line diff", () => {
  const lines = fc.array(fc.constantFrom("a", "b", "c", "io led: gpio.output @ D13", ""), { maxLength: 12 }).map((l) => l.join("\n"));

  it("rebuilds both texts and keeps a longest run of shared lines", () => {
    fc.assert(
      fc.property(lines, lines, (before, after) => {
        const d = lineDiff(before, after);
        const norm = (s: string) => (s === "" ? [] : s.replace(/\n$/, "").split("\n"));
        expect(d.filter((x) => x.kind !== "del").map((x) => x.text)).toEqual(norm(after));
        expect(d.filter((x) => x.kind !== "add").map((x) => x.text)).toEqual(norm(before));
        expect(lineDiff(after, after).every((x) => x.kind === "same")).toBe(true);
      }),
    );
  });

  it("marks an added io line", () => {
    const d = lineDiff("io led: gpio.output @ D13\n", "io led: gpio.output @ D13\nio start: gpio.input(pull: up) @ D2\n");
    expect(d.map((x) => x.kind)).toEqual(["same", "add"]);
  });
});
