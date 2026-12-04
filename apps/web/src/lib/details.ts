// "Show technical details" (off by default): beginners see only what they need;
// chip data, raw traces, hashes and the system file appear when it is on. Stored in
// this browser and shared by every page.
import { useSyncExternalStore } from "react";

const KEY = "synapse.showDetails";
const EVENT = "synapse:details";

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setDetails(on: boolean): void {
  try {
    window.localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // Private mode: the switch works for this page only.
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Whether technical details are shown. Always `false` during server rendering. */
export function useDetails(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
