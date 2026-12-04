import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parsePinChoices, pinChoicesText } from "@/lib/pinChoices";

const label = fc.stringMatching(/^[A-Z][A-Z0-9_]{0,5}$/);
const rec = fc.dictionary(label, fc.stringMatching(/^[a-z0-9_.:]{1,10}$/), { maxKeys: 8 });

describe("pin choices (W11)", () => {
  it("text then parse gives the same choices, and the text is canonical", () => {
    fc.assert(
      fc.property(rec, rec, (assigned, names) => {
        const text = pinChoicesText({ version: 1, assigned, names });
        const back = parsePinChoices(text);
        expect(back.assigned).toEqual(assigned);
        expect(back.names).toEqual(names);
        expect(pinChoicesText(back)).toBe(text);
      }),
    );
  });

  it("a broken or foreign file gives empty choices", () => {
    expect(parsePinChoices("{nope").assigned).toEqual({});
    expect(parsePinChoices('{"assigned": [1, 2]}').assigned).toEqual({});
  });
});
