// The robot arm program with the real compiler WASM (built by `pnpm build:engine`; skipped
// when it is missing): what a run of the SCARA starter program emits.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MANIFEST, deviceFile } from "@/lib/layout";
import { deviceSource } from "@/lib/projects";
import { poseAt, type MoveEvent } from "@/lib/robotPose";
import type { TargetIndex } from "@/lib/targets";

const wasm = path.resolve(__dirname, "../../public/compiler/neuron_wasm_bg.wasm");
const glue = path.resolve(__dirname, "../compiler/pkg/neuron_wasm.js");

describe.skipIf(!existsSync(wasm) || !existsSync(glue))("robot with the real compiler", () => {
  it("the starter program moves the arm home, to a point and back", async () => {
    const neuron = await import(/* @vite-ignore */ glue);
    await neuron.default({ module_or_path: readFileSync(wasm) });
    const source = deviceSource({ id: "arm", kind: "robot", type: "generic_scara" }, {} as TargetIndex);
    const files = { [deviceFile("arm")]: source, [MANIFEST]: '[package]\nname = "t"\nversion = "0.1.0"\nedition = "2026"\n' };
    const r = JSON.parse(neuron.run(JSON.stringify(files), 10e9)) as { ok: boolean; events?: MoveEvent[]; error?: { message: string }; diagnostics?: unknown[] };
    expect(r.ok).toBe(true);
    expect(r.diagnostics).toEqual([]);
    const moves = (r.events ?? []).filter((e) => e.kind === "MOVE");
    expect(moves.map((e) => e.t_ns)).toEqual([0, 1e9, 2e9]);
    // The moves become the poses the lab animates, ending back at home.
    expect(poseAt(r.events, 1.5e9)).toEqual([20, 30, -40, 0]);
    expect(poseAt(r.events, 5e9)).toEqual([0, 0, 0, 0]);
  });
});
