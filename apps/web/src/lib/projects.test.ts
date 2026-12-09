// Tests of the project model (spec .kiro/specs/projects-and-system/, P-R2, P-R3, P-R5).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addDevice,
  allFolders,
  cleanPath,
  createProject,
  exportZip,
  importZip,
  movePath,
  removePath,
  toIdent,
  type Project,
} from "@/lib/projects";
import type { TargetIndex } from "@/lib/targets";

const targets: TargetIndex = {
  chips: [{ name: "atmega328p", arch: "avr8", flashBytes: 32768, ramBytes: 2048, voltageMv: 5000, trust: null, peripherals: [], pins: [{ name: "PB5", functions: ["gpio"] }], maxHz: null }],
  boards: [{ name: "arduino_uno_r3", kind: "mcu", chip: "atmega328p", runtime: null, tier: null, trust: null, note: "", crystalHz: null, sysclkHz: null, voltageMv: 5000, pins: { D13: "PB5" }, leds: { builtin: "PB5" }, buttons: {}, programmer: null }],
  devices: [],
  media: [],
};

const segment = fc.stringMatching(/^[a-z][a-z0-9_]{0,7}$/);
const path = fc.array(segment, { minLength: 1, maxLength: 3 }).map((p) => p.join("/"));
const project = fc
  .dictionary(path, fc.string({ maxLength: 40 }), { maxKeys: 8 })
  .filter((files) => {
    // A path cannot be both a file and a folder.
    const keys = Object.keys(files);
    return keys.every((a) => keys.every((b) => !b.startsWith(`${a}/`)));
  })
  .map(
    (files): Project => ({
      id: "p",
      name: "demo",
      created: 0,
      updated: 0,
      devices: [{ id: "uno", kind: "mcu", type: "arduino_uno_r3" }],
      folders: [],
      files,
    }),
  );

describe("wizard", () => {
  it("creates a two-device system with every file (P-R2)", () => {
    const p = createProject("line", "system", [
      { id: "uno", kind: "mcu", type: "arduino_uno_r3" },
      { id: "plc", kind: "plc", type: "generic_s7_1200" },
    ], targets);
    expect(Object.keys(p.files).sort()).toEqual(
      ["plc/plc.neuron", "sources/neuron.toml", "sources/system.layout.json", "sources/system.neuron", "uno/uno.neuron"],
    );
    expect(p.files["uno/uno.neuron"]).toContain("module uno for mcu on arduino_uno_r3");
    expect(p.files["uno/uno.neuron"]).toContain("io led: gpio.output @ D13");
    expect(p.files["sources/system.neuron"]).toContain("  device plc: generic_s7_1200 @ ip(192.168.0.11)");
  });

  it("adding a device writes its file and a device line (P-R4)", () => {
    const p = createProject("line", "system", [{ id: "uno", kind: "mcu", type: "arduino_uno_r3" }], targets);
    const q = addDevice(p, { id: "arm", kind: "robot", type: "generic_scara" }, targets);
    expect(q.files["arm/arm.neuron"]).toContain("module arm for robot");
    const lines = (q.files["sources/system.neuron"] ?? "").split("\n");
    expect(lines.indexOf("  device arm: generic_scara @ ip(192.168.0.11)")).toBe(lines.indexOf("  device uno: arduino_uno_r3 @ usb") + 1);
  });

  it("names become valid identifiers", () => {
    expect(toIdent("My PLC 1")).toBe("my_plc_1");
    expect(toIdent("1st")).toBe("device_1st");
    expect(cleanPath("/src//a/./b.neuron")).toBe("src/a/b.neuron");
    expect(cleanPath("../x")).toBeNull();
  });
});

describe("file operations (P-R3)", () => {
  it("moving a folder keeps every text, and moving back restores the project", () => {
    fc.assert(
      fc.property(project, segment, (p, target) => {
        const [first] = allFolders(p);
        if (!first || allFolders(p).includes(target) || p.files[target] !== undefined) return;
        const moved = movePath(p, first, target);
        expect(moved).not.toBeNull();
        if (!moved) return;
        expect(Object.values(moved.files).sort()).toEqual(Object.values(p.files).sort());
        expect(movePath(moved, target, first)?.files).toEqual(p.files);
      }),
    );
  });

  it("removing a folder removes exactly what is inside it", () => {
    fc.assert(
      fc.property(project, (p) => {
        for (const f of allFolders(p)) {
          const q = removePath(p, f);
          for (const path of Object.keys(p.files)) {
            const inside = path.startsWith(`${f}/`);
            expect(q.files[path] === undefined).toBe(inside);
          }
        }
      }),
    );
  });

  it("a move onto an existing path is refused", () => {
    const p = createProject("x", "blink", [{ id: "uno", kind: "mcu", type: "arduino_uno_r3" }], targets);
    expect(movePath(p, "uno/uno.neuron", "sources/neuron.toml")).toBeNull();
  });
});

describe("zip (P-R5)", () => {
  it("export then import gives the same files, folders and devices", () => {
    fc.assert(
      fc.property(project, fc.array(segment, { maxLength: 2 }), (p, empty) => {
        const withFolders = { ...p, folders: empty.filter((f) => !allFolders(p).includes(f) && p.files[f] === undefined) };
        const back = importZip(exportZip(withFolders), "x");
        expect(back.files).toEqual(withFolders.files);
        expect(back.devices).toEqual(withFolders.devices);
        expect([...back.folders].sort()).toEqual([...new Set(withFolders.folders)].sort());
        expect(back.name).toBe("demo");
      }),
    );
  });
});
