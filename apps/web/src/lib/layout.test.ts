// Project folders (spec project-layout PL-R1..PL-R6).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CELL, MANIFEST, RESERVED, compilerFiles, deviceFile, devicePins, deviceOfFile, migrateLayout, migratedPath } from "./layout";

describe("layout", () => {
  it("names the project files under sources and each device in its own folder", () => {
    expect([MANIFEST, CELL]).toEqual(["sources/neuron.toml", "sources/system.neuron"]);
    expect(deviceFile("uno")).toBe("uno/uno.neuron");
    expect(devicePins("uno")).toBe("uno/uno.pins.json");
    expect(deviceOfFile([{ id: "uno" }, { id: "plc" }], "plc/plc.neuron")?.id).toBe("plc");
    expect(deviceOfFile([{ id: "uno" }], "sources/system.neuron")).toBeNull();
    expect(RESERVED).toContain("sources");
  });

  it("sends the compiler only sources and the manifest", () => {
    const out = compilerFiles({ "uno/uno.neuron": "a", "sources/neuron.toml": "b", "sources/system.layout.json": "{}", "uno/uno.pins.json": "{}" });
    expect(Object.keys(out).sort()).toEqual(["sources/neuron.toml", "uno/uno.neuron"]);
  });
});

describe("migration of the old layout", () => {
  const old: { folders: string[]; files: Record<string, string> } = {
    folders: ["src", "docs"],
    files: {
      "neuron.toml": "[package]",
      "src/uno.neuron": "module uno",
      "src/uno.pins.json": "{}",
      "system.neuron": "cell x",
      "system.layout.json": "{}",
      "system.bench.json": "{}",
      "system.parts.json": "{}",
      "notes.md": "keep",
    },
  };

  it("moves every known file and leaves the rest", () => {
    const { project, changed } = migrateLayout(old);
    expect(changed).toBe(true);
    expect(Object.keys(project.files).sort()).toEqual(
      [
        "notes.md",
        "sources/neuron.toml",
        "sources/system.bench.json",
        "sources/system.layout.json",
        "sources/system.neuron",
        "sources/system.parts.json",
        "uno/uno.neuron",
        "uno/uno.pins.json",
      ].sort(),
    );
    expect(project.files["uno/uno.neuron"]).toBe("module uno");
    expect(project.folders).toEqual(["docs"]);
  });

  it("is idempotent and never overwrites a file at the target", () => {
    const once = migrateLayout(old).project;
    expect(migrateLayout(once).changed).toBe(false);
    const clash = migrateLayout({ folders: [], files: { "neuron.toml": "old", "sources/neuron.toml": "new" } });
    expect(clash.project.files["sources/neuron.toml"]).toBe("new");
    expect(clash.project.files["neuron.toml"]).toBe("old");
  });

  it("keeps every text and never loses a file, for any set of old paths", () => {
    const paths = ["neuron.toml", "system.neuron", "system.layout.json", "src/a.neuron", "src/b.pins.json", "src/c.neuron", "other/x.neuron", "readme.md"];
    fc.assert(
      fc.property(fc.subarray(paths), (chosen) => {
        const files = Object.fromEntries(chosen.map((p, i) => [p, `t${i}`]));
        const { project } = migrateLayout({ folders: [], files });
        expect(Object.keys(project.files).length).toBe(chosen.length);
        expect(Object.values(project.files).sort()).toEqual(Object.values(files).sort());
        for (const p of chosen) expect(project.files[migratedPath(p) ?? p]).toBe(files[p]);
      }),
    );
  });
});
