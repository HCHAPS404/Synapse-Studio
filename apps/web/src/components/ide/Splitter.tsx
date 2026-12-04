"use client";

// A splitter between resizable panels (Figma 2B "splitter"): drag with the mouse, or
// focus it and use the arrow keys (16 px per press).
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import styles from "./ide.module.css";

export function Splitter({
  axis,
  value,
  min,
  max,
  invert = false,
  onChange,
  label,
  style,
}: {
  /** `x`: a vertical bar that changes a width; `y`: a horizontal bar that changes a height. */
  axis: "x" | "y";
  value: number;
  min: number;
  max: number;
  /** The panel grows when the bar moves left/up (panels on the right or bottom). */
  invert?: boolean;
  onChange: (v: number) => void;
  label: string;
  style?: CSSProperties;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v)));

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const start = axis === "x" ? e.clientX : e.clientY;
    const from = value;
    const move = (ev: globalThis.PointerEvent) => {
      const d = (axis === "x" ? ev.clientX : ev.clientY) - start;
      onChange(clamp(from + (invert ? -d : d)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const grow = axis === "x" ? (invert ? "ArrowLeft" : "ArrowRight") : invert ? "ArrowUp" : "ArrowDown";
    const shrink = axis === "x" ? (invert ? "ArrowRight" : "ArrowLeft") : invert ? "ArrowDown" : "ArrowUp";
    if (e.key === grow) onChange(clamp(value + 16));
    else if (e.key === shrink) onChange(clamp(value - 16));
    else return;
    e.preventDefault();
  };

  return (
    <div
      role="separator"
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      className={axis === "x" ? styles.splitterX : styles.splitterY}
      style={style}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    />
  );
}
