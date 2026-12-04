// Runs the compiler's interpreter off the main thread (web rule: heavy work in Web
// Workers), so the 3D view and the controls stay smooth during simulations.
import init, * as neuron from "./pkg/neuron_wasm";

interface Job {
  id: number;
  files: string;
  endNs: number;
  scenario: string | undefined;
}

const ready = init({ module_or_path: "/compiler/neuron_wasm_bg.wasm" });

self.onmessage = async (e: MessageEvent<Job>) => {
  const { id, files, endNs, scenario } = e.data;
  try {
    await ready;
    self.postMessage({ id, reply: neuron.run(files, endNs, scenario) });
  } catch (err) {
    self.postMessage({ id, reply: JSON.stringify({ ok: false, error: { kind: "internal", message: String(err) } }) });
  }
};
