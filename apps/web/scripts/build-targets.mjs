// Converts the board and chip descriptions of `targets/` (read-only) into one JSON file
// for the IDE: public/targets/index.json (generated, git-ignored).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "smol-toml";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const targets = path.resolve(web, "../../targets");

function load(dir, suffix) {
  const out = {};
  for (const f of readdirSync(path.join(targets, dir)).sort()) {
    if (f.endsWith(suffix)) {
      const data = parse(readFileSync(path.join(targets, dir, f), "utf8"));
      out[data.name] = data;
    }
  }
  return out;
}

const chips = load("chips", ".chip.toml");
const boards = load("boards", ".board.toml");

const index = {
  generatedFrom: "targets/",
  chips: Object.values(chips).map((c) => ({
    name: c.name,
    arch: c.arch,
    flashBytes: c.flash_bytes ?? null,
    ramBytes: c.ram_bytes ?? null,
    voltageMv: c.voltage_mv ?? null,
    trust: c.trust ?? null,
    peripherals: (c.peripherals ?? []).map((p) => ({ name: p.name, kind: p.kind, bits: p.bits ?? null })),
    pins: (c.pins ?? []).map((p) => ({ name: p.name, functions: p.functions ?? [] })),
    maxHz: c.clock?.max_hz ?? null,
  })),
  boards: Object.values(boards)
    .filter((b) => chips[b.chip])
    .map((b) => ({
      name: b.name,
      kind: "mcu",
      chip: b.chip,
      runtime: b.runtime ?? null,
      tier: b.tier ?? null,
      trust: b.trust ?? null,
      note: b.note ?? "",
      crystalHz: b.crystal_hz ?? null,
      sysclkHz: b.sysclk_hz ?? null,
      voltageMv: b.voltage_mv ?? null,
      // Board label -> chip pin. Boards without [pins] use the chip pin names.
      pins: b.pins ?? null,
      leds: b.leds ?? {},
      buttons: b.buttons ?? {},
      programmer: b.programmer?.tool ?? null,
    })),
};

// FPGA boards (targets/fpga): listed with the boards; the "chip" is the FPGA part and
// its pins are the package pins the board uses (the first one is the system clock).
for (const f of readdirSync(path.join(targets, "fpga")).sort()) {
  if (!f.endsWith(".fpga.toml")) continue;
  const b = parse(readFileSync(path.join(targets, "fpga", f), "utf8"));
  const part = b.part ?? b.name;
  if (!index.chips.some((c) => c.name === part)) {
    index.chips.push({
      name: part,
      arch: b.family ?? "fpga",
      flashBytes: null,
      ramBytes: null,
      voltageMv: 3300,
      trust: b.trust ?? null,
      peripherals: [],
      pins: (b.pins ?? []).map((p) => ({ name: p, functions: ["gpio"] })),
      maxHz: null,
    });
  }
  index.boards.push({
    name: b.name,
    kind: "fpga",
    chip: part,
    clockPin: b.pins?.[0] ?? null,
    runtime: null,
    tier: null,
    trust: b.trust ?? null,
    note: b.note ?? "",
    crystalHz: null,
    sysclkHz: null,
    voltageMv: 3300,
    pins: null,
    leds: {},
    buttons: {},
    programmer: b.loader_args ? "openFPGALoader" : null,
  });
}

// Device manifests used by cells (devices/<class>/*.toml) and link media.
const devicesDir = path.resolve(web, "../../devices");
index.devices = [];
index.media = [];
for (const cls of readdirSync(devicesDir).sort()) {
  for (const f of readdirSync(path.join(devicesDir, cls)).sort()) {
    if (!f.endsWith(".toml")) continue;
    const data = parse(readFileSync(path.join(devicesDir, cls, f), "utf8"));
    if (data.medium) {
      index.media.push({
        name: data.medium.name,
        family: data.medium.family ?? null,
        speaks: data.medium.speaks ?? [],
        eventDriven: data.medium.event_driven ?? false,
        note: data.medium.note ?? "",
      });
    } else if (data.device) {
      index.devices.push({
        name: data.device.name,
        kind: data.device.kind,
        // The board it runs on: `target` (controllers) or `board` (FPGA manifests).
        target: data.device.target ?? data.device.board ?? null,
        dialects: data.device.dialects ?? [],
        note: data.device.note ?? "",
      });
    }
  }
}

mkdirSync(path.join(web, "public/targets"), { recursive: true });
writeFileSync(path.join(web, "public/targets/index.json"), JSON.stringify(index, null, 1));
console.log(
  `targets ready: ${index.boards.length} boards, ${index.chips.length} chips, ` +
    `${index.devices.length} device manifests, ${index.media.length} media`,
);
