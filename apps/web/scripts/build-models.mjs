// Imports the 3D board models into the IDE (read-only on the source):
//   <models dir>/<any folder>/**/<board>.glb + pinout.json
//   -> public/models/<board>.glb          textures at most 2048 px, WebP (EXT_texture_webp)
//   -> public/models/<board>.pinout.json  pin and LED mapping (format "synapse-pinout")
//   -> public/models/<board>/pinout.svg   Martin's pinout diagram (sanitized, English texts)
//   -> public/models/<board>/board_top.webp
//   -> public/models/index.json           board -> files
//   <models dir>/**/robot.json | bench.json + their .glb (robot arm, PLC bench)
//   -> public/models/<name>.glb, public/models/devices.json   device manifest -> model
// Node names, geometry and materials are not changed. The source folder comes from
// SYNAPSE_MODELS_DIR or from apps/web/.env.local (git-ignored); without it the step is
// skipped and the committed public/models/ is used as it is (CI, Vercel).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function modelsDir() {
  if (process.env.SYNAPSE_MODELS_DIR) return process.env.SYNAPSE_MODELS_DIR;
  const env = path.join(web, ".env.local");
  if (!existsSync(env)) return null;
  const m = /^SYNAPSE_MODELS_DIR=(.+)$/m.exec(readFileSync(env, "utf8"));
  return m?.[1]?.trim().replace(/^"|"$/g, "") ?? null;
}

function findAll(dir, test, out = []) {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) findAll(p, test, out);
    else if (test(f)) out.push(p);
  }
  return out;
}

function tool(args) {
  const bin = path.join(web, "node_modules", ".bin", process.platform === "win32" ? "gltf-transform.cmd" : "gltf-transform");
  // Fixed arguments: paths found on disk, not user input.
  if (process.platform === "win32") execFileSync("cmd.exe", ["/d", "/s", "/c", bin, ...args], { stdio: "pipe" });
  else execFileSync(bin, args, { stdio: "pipe" });
}

// Pinout diagrams (pinout.svg + board_top.png, made with the models) are exported in
// Spanish; the UI shown to judges is English, so their texts are translated here.
const EN = {
  "Pin del microcontrolador": "Microcontroller pin",
  "GPIO digital": "Digital GPIO",
  "Entrada analógica (ADC)": "Analog input (ADC)",
  "Serie (UART)": "Serial (UART)",
  "Interrupción": "Interrupt",
  "Alimentación": "Power",
  "Control / referencia": "Control / reference",
  "Sin conexión": "Not connected",
  "Señal de la placa": "Board signal",
  "Pin (bola) del FPGA": "FPGA pin (ball)",
  "LED de usuario": "User LED",
  "Interruptor": "Switch",
  "Botón": "Button",
  "Táctil": "Touch",
  "Pin de arranque (strapping)": "Boot (strapping) pin",
  "Otra función": "Other function",
  "Número de pin físico": "Physical pin number",
  "Pmod: fila superior pines 1–6, fila inferior 7–12. Abajo: LED (arriba) e interruptor (abajo) de cada columna.":
    "Pmod: top row pins 1–6, bottom row 7–12. Below: LED (top) and switch (bottom) of each column.",
  "Todos los GPIO admiten interrupción y PWM (LEDC). * = asignación habitual, se puede remapear.":
    "Every GPIO supports interrupts and PWM (LEDC). * = usual assignment, can be remapped.",
  "GPIO a 3.3 V (nunca conectar 5 V a un GPIO). Pines impares en la primera columna, pares en la segunda.":
    "GPIO at 3.3 V (never connect 5 V to a GPIO). Odd pins in the first column, even pins in the second.",
  "Todos los GPIO admiten interrupción y PWM. LED en GP25; GP23, GP24 y GP29 son internos (no salen al borde).":
    "Every GPIO supports interrupts and PWM. LED on GP25; GP23, GP24 and GP29 are internal (not on the edge).",
  "Todos los GPIO admiten interrupción y PWM. El LED está en el chip inalámbrico (WL_GPIO0), no en un GPIO.":
    "Every GPIO supports interrupts and PWM. The LED is on the wireless chip (WL_GPIO0), not on a GPIO.",
};
/** Parts of longer texts (pin tooltips, subtitles). */
const PHRASES = [
  ["solo analógico", "analog only"],
  ["flash/PSRAM octal del N16R8: no usar", "octal flash/PSRAM of the N16R8: do not use"],
  ["GPIO de 40 pines", "40-pin GPIO"],
  ["EEPROM del HAT", "HAT EEPROM"],
  ["centro de la placa, cara superior del PCB en y = 0", "board centre, top face of the PCB at y = 0"],
];
const english = (s) => PHRASES.reduce((t, [es, en]) => t.replaceAll(es, en), s);
/** The pinout data with its texts in English (all strings, deep). */
const englishJson = (v) =>
  typeof v === "string"
    ? english(v)
    : Array.isArray(v)
      ? v.map(englishJson)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, englishJson(x)]))
        : v;
const SPANISH = /[áéíóúñ¿¡]|\b(de|del|los|las|pines|fila|nunca|está|placa)\b/i;

/** Copies `pinout.svg` (sanitized, English) and the board image as WebP; returns the URL. */
async function pinoutDiagram(dir, board, pinout) {
  const svgPath = [path.join(dir, "pinout.svg"), path.join(dir, "out", "pinout.svg")].find(existsSync);
  if (!svgPath) return null;
  let svg = readFileSync(svgPath, "utf8");
  // Only markup and styles: no scripts, event handlers or foreign references.
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "");
  const dest = path.join(out, board);
  mkdirSync(dest, { recursive: true });
  const imgName = pinout.image?.file ?? "board_top.png";
  const img = path.join(path.dirname(svgPath), imgName);
  if (existsSync(img)) {
    const { default: sharp } = await import("sharp");
    await sharp(img).resize({ width: 2400, withoutEnlargement: true }).webp({ quality: 85 }).toFile(path.join(dest, "board_top.webp"));
  }
  const imgUrl = `/models/${board}/board_top.webp`;
  svg = svg.replace(/(xlink:href|href)="([^"]*)"/g, (_m, attr, url) => `${attr}="${url === imgName ? imgUrl : ""}"`);
  svg = svg.replace(/>([^<>]+)</g, (m, text) => {
    const tr = EN[text.trim()];
    if (tr) return `>${tr}<`;
    const s = english(text);
    if (SPANISH.test(s)) console.log(`models: ${board}: untranslated text "${s.trim()}"`);
    return `>${s}<`;
  });
  writeFileSync(path.join(dest, "pinout.svg"), svg);
  return `/models/${board}/pinout.svg`;
}

const src = modelsDir();
const out = path.join(web, "public/models");
if (!src || !existsSync(src)) {
  console.log("models: SYNAPSE_MODELS_DIR not set or missing; the IDE uses its procedural boards");
  process.exit(0);
}
mkdirSync(out, { recursive: true });
// Boards whose model and picture carry no third-party logo (product rule: no trademarks
// in demo assets). Only these are listed in the committed index.json; any other board
// stays in index.local.json (git-ignored) for local work until its logos are removed.
// 2026-12-04: logos, maker names and certification IDs were removed from the board specs
// of Martin's pipeline and every board below was rebuilt and checked by eye.
const LOGO_FREE = new Set([
  "arduino_uno_r3",
  "arduino_nano",
  "arduino_mega_2560",
  "esp32_s3_devkit",
  "raspberry_pi_5",
  "raspberry_pi_pico",
  "raspberry_pi_pico_2w",
  "nexys_a7_100t",
]);
const index = {};
for (const pinoutPath of findAll(src, (f) => f === "pinout.json")) {
  const pinout = JSON.parse(readFileSync(pinoutPath, "utf8"));
  if (pinout.format !== "synapse-pinout" || !pinout.board || !pinout.model?.glb) continue;
  const glb = path.join(path.dirname(pinoutPath), pinout.model.glb);
  if (!existsSync(glb)) {
    console.log(`models: ${pinout.board}: ${pinout.model.glb} not found, skipped`);
    continue;
  }
  const board = pinout.board.replace(/[^a-z0-9_]/gi, "");
  const tmp = path.join(out, `${board}.tmp.glb`);
  const dest = path.join(out, `${board}.glb`);
  tool(["resize", glb, tmp, "--width", "2048", "--height", "2048"]);
  tool(["webp", tmp, dest]);
  rmSync(tmp);
  writeFileSync(path.join(out, `${board}.pinout.json`), `${JSON.stringify(englishJson(pinout), null, 1)}\n`);
  index[board] = { glb: `/models/${board}.glb`, pinout: `/models/${board}.pinout.json`, title: pinout.title ?? board };
  const svg = await pinoutDiagram(path.dirname(pinoutPath), board, pinout);
  if (svg) index[board].svg = svg;
  const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
  console.log(`models: ${board}: ${kb(statSync(glb).size)} -> ${kb(statSync(dest).size)}`);
}
const published = Object.fromEntries(Object.entries(index).filter(([b]) => LOGO_FREE.has(b)));
writeFileSync(path.join(out, "index.json"), `${JSON.stringify(published, null, 1)}\n`);
writeFileSync(path.join(out, "index.local.json"), `${JSON.stringify(index, null, 1)}\n`);
console.log(`models ready: ${Object.keys(index).length} (${Object.keys(published).length} published)`);

// Device models for the lab bench (lab-bench B-R3 v2): Martin's robot arm and PLC
// training bench, each described by its own JSON (`robot.json`, `bench.json`), and the
// device manifests (devices/**) that are drawn with it. 2026-12-04: both checked for
// third-party marks: no logos or maker names; the plate labels are generic English
// ("AMPLIFIER", "DIGITAL INPUTS PORT", "I-1"…) and the HMI picture is generic.
const DEVICE_MODELS = {
  scara_400: { for: ["generic_scara"], title: "Four-axis SCARA arm, 400 mm reach", plug: "base" },
  servo_bench: { for: ["yaskawa_mp2600iec"], title: "Servo training bench", plug: "aux_terminals" },
};
/**
 * Footprint (x, z) in metres of a .glb at rest: the box of every mesh's POSITION bounds
 * through its node's world transform (glTF is y-up, so z is the depth on the bench).
 */
function footprint(file) {
  const buf = readFileSync(file);
  const gltf = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8"));
  const mul = (a, b) => {
    const o = new Array(16).fill(0);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  };
  const local = (n) => {
    if (n.matrix) return n.matrix;
    const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
    const [sx, sy, sz] = n.scale ?? [1, 1, 1];
    const [tx, ty, tz] = n.translation ?? [0, 0, 0];
    return [
      (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
      2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
      2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
      tx, ty, tz, 1,
    ];
  };
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const visit = (i, parent) => {
    const n = gltf.nodes[i];
    const m = mul(parent, local(n));
    for (const p of n.mesh !== undefined ? gltf.meshes[n.mesh].primitives : []) {
      const a = gltf.accessors[p.attributes.POSITION];
      for (const cx of [a.min[0], a.max[0]])
        for (const cy of [a.min[1], a.max[1]])
          for (const cz of [a.min[2], a.max[2]])
            for (let k = 0; k < 3; k++) {
              const v = m[k] * cx + m[4 + k] * cy + m[8 + k] * cz + m[12 + k];
              lo[k] = Math.min(lo[k], v);
              hi[k] = Math.max(hi[k], v);
            }
    }
    for (const c of n.children ?? []) visit(c, m);
  };
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const r of gltf.scenes[gltf.scene ?? 0].nodes) visit(r, I);
  return [+(hi[0] - lo[0]).toFixed(3), +(hi[2] - lo[2]).toFixed(3)];
}

const devices = {};
for (const descPath of findAll(src, (f) => f === "robot.json" || f === "bench.json")) {
  const desc = JSON.parse(readFileSync(descPath, "utf8"));
  const name = String(desc.name ?? "").replace(/[^a-z0-9_]/gi, "");
  const spec = DEVICE_MODELS[name];
  const glb = desc.glb?.file ? path.join(path.dirname(descPath), desc.glb.file) : null;
  if (!spec || !glb || !existsSync(glb)) continue;
  const tmp = path.join(out, `${name}.tmp.glb`);
  const dest = path.join(out, `${name}.glb`);
  tool(["resize", glb, tmp, "--width", "2048", "--height", "2048"]);
  tool(["webp", tmp, dest]);
  rmSync(tmp);
  const robot = desc.synapse_robot;
  // The whole model at rest (an arm at its zero pose with its conduit), as the bench
  // centres it, so the layout keeps other items out of its reach.
  const size = footprint(dest);
  const entry = {
    id: name,
    kind: robot ? "robot" : "plc",
    glb: `/models/${name}.glb`,
    title: spec.title,
    size,
    // The toggle switches, then the push buttons (ON, OFF): a port on %I<byte>.<bit> takes the node at byte * 8 + bit.
    inputs: [...(desc.digital_inputs?.items ?? []).map((i) => i.node), ...(desc.nodes?.buttons ?? [])],
    outputs: (desc.digital_outputs?.items ?? []).map((o) => o.node),
    plug: spec.plug,
  };
  for (const device of spec.for) devices[device] = entry;
  console.log(`models: ${name} (${spec.for.join(", ")}): ${(statSync(glb).size / 1024).toFixed(0)} KB -> ${(statSync(dest).size / 1024).toFixed(0)} KB`);
}
writeFileSync(path.join(out, "devices.json"), `${JSON.stringify(devices, null, 1)}\n`);
console.log(`device models ready: ${Object.keys(devices).length}`);
