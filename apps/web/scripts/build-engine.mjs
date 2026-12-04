// Builds the WebAssembly modules the IDE loads and copies the static assets:
//   src/engine/pkg/, public/engine/*.wasm      Synapse Engine (Martin, F1/F2)
//   src/compiler/pkg/, public/compiler/*.wasm  Neuron compiler API (Hell's E1, used as is)
//   public/scenes/*.json                       the repository's `scenes/`
//   public/monaco/vs/                          Monaco editor, served locally (offline)
// All outputs are generated and git-ignored. Needs Rust with wasm32-unknown-unknown and
// wasm-pack.
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(web, "../..");

function wasmPack(crate, outDir) {
  const args = ["build", path.join(root, "crates", crate), "--target", "web", "--release", "--no-pack", "--out-dir", outDir];
  // On Windows the npm-installed wasm-pack is a .cmd shim, which needs cmd.exe. The
  // arguments are fixed paths inside the repository, not user input.
  if (process.platform === "win32") {
    execFileSync("cmd.exe", ["/d", "/s", "/c", "wasm-pack", ...args], { stdio: "inherit" });
  } else {
    execFileSync("wasm-pack", args, { stdio: "inherit" });
  }
}

function module(crate, srcDir, publicDir, wasmName) {
  const pkg = path.join(web, "src", srcDir, "pkg");
  wasmPack(crate, pkg);
  mkdirSync(path.join(web, "public", publicDir), { recursive: true });
  copyFileSync(path.join(pkg, wasmName), path.join(web, "public", publicDir, wasmName));
}

module("synapse-engine", "engine", "engine", "synapse_engine_bg.wasm");
module("neuron-wasm", "compiler", "compiler", "neuron_wasm_bg.wasm");

mkdirSync(path.join(web, "public/scenes"), { recursive: true });
for (const f of readdirSync(path.join(root, "scenes"))) {
  if (f.endsWith(".scene.json")) {
    copyFileSync(path.join(root, "scenes", f), path.join(web, "public/scenes", f));
  }
}

cpSync(path.join(web, "node_modules/monaco-editor/min/vs"), path.join(web, "public/monaco/vs"), { recursive: true });
console.log("engine, compiler, scenes and editor ready");
