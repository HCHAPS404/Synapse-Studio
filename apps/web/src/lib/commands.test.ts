// DS-R5: properties of the command palette ranking.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { haystack, rankCommands, type Command } from "./commands";

const word = fc.stringMatching(/^[a-zA-Z0-9 ]{0,16}$/);
const command = fc.record({ title: word, group: word, keywords: fc.option(word, { nil: undefined }) });
const commands = fc.uniqueArray(command, { maxLength: 12, selector: (c) => c.title }).map((list) =>
  list.map((c, i): Command => ({ ...c, id: `c${i}`, run: () => undefined })),
);

function isSubsequence(q: string, text: string): boolean {
  let at = 0;
  for (const ch of q) {
    const i = text.indexOf(ch, at);
    if (i < 0) return false;
    at = i + 1;
  }
  return true;
}

describe("rankCommands", () => {
  it("returns a subset of the commands, each at most once", () => {
    fc.assert(
      fc.property(word, commands, (q, list) => {
        const ids = rankCommands(q, list).map((c) => c.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) expect(list.some((c) => c.id === id)).toBe(true);
      }),
    );
  });

  it("returns exactly the commands whose text contains the query as a subsequence", () => {
    fc.assert(
      fc.property(word, commands, (q, list) => {
        const query = q.toLowerCase().replace(/\s+/g, "");
        const got = new Set(rankCommands(q, list).map((c) => c.id));
        for (const c of list) expect(got.has(c.id)).toBe(isSubsequence(query, haystack(c)));
      }),
    );
  });

  it("keeps the registry order for an empty or blank query", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^ {0,4}$/), commands, (q, list) => {
        expect(rankCommands(q, list)).toEqual(list);
      }),
    );
  });

  it("ranks a title match above a keyword-only match", () => {
    const list: Command[] = [
      { id: "k", title: "Toggle theme", group: "View", keywords: "lab", run: () => undefined },
      { id: "t", title: "Virtual lab", group: "Go to", run: () => undefined },
    ];
    expect(rankCommands("lab", list).map((c) => c.id)).toEqual(["t", "k"]);
  });
});
