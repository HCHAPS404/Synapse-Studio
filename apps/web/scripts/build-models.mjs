// Imports the 3D board models into the IDE (read-only on the source):
//   <models dir>/<any folder>/**/<board>.glb + pinout.json
//   -> public/models/<board>.glb          textures at most 2048 px, WebP (EXT_texture_webp)
//   -> public/models/<board>.pinout.json  pin and LED mapping (format "synapse-pinout")
//   -> public/models/<board>/pinout.svg   Martin's pinout diagram (sanitized, English texts)
//   -> public/models/<board>/board_top.webp
//   -> public/models/index.json           board -> files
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
