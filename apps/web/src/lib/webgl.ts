"use client";

import { useSyncExternalStore } from "react";

let cached: boolean | undefined;

function probe(): boolean {
  if (cached === undefined) {
    try {
      const c = document.createElement("canvas");
      cached = !!(c.getContext("webgl2") ?? c.getContext("webgl"));
    } catch {
      cached = false;
    }
  }
  return cached;
}

const subscribe = () => () => {};

/** Whether this browser can create a WebGL context (`null` while rendering on the server). */
export function useWebGL(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribe, probe, () => null);
}
