// Small line icons drawn for the app (24 × 24 grid, 1.5 stroke, currentColor). They stand
// in until the Figma icon set is exported; every use keeps a text label next to it.
import type { SVGProps } from "react";

const PATHS = {
  files: "M3.75 6.75a1.5 1.5 0 0 1 1.5-1.5h4.1l1.8 2.1h7.6a1.5 1.5 0 0 1 1.5 1.5v8.4a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5z",
  devices:
    "M8 8h8v8H8zM10 4v4M14 4v4M10 16v4M14 16v4M4 10h4M4 14h4M16 10h4M16 14h4",
  lab: "M9.5 3.75h5M10.5 3.75v5.1L5.4 17.6a1.6 1.6 0 0 0 1.4 2.4h10.4a1.6 1.6 0 0 0 1.4-2.4l-5.1-8.75v-5.1M7.6 14h8.8",
  error: "M12 3.75a8.25 8.25 0 1 1 0 16.5 8.25 8.25 0 0 1 0-16.5zM9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6",
  warning: "M12 4.5 3.75 19h16.5zM12 10v4M12 16.6v.4",
  info: "M12 3.75a8.25 8.25 0 1 1 0 16.5 8.25 8.25 0 0 1 0-16.5zM12 11v5M12 8v.4",
  play: "M8 5.5v13l10-6.5z",
  pause: "M8.5 5.5v13M15.5 5.5v13",
  rewind: "M11.5 6.5 5 12l6.5 5.5zM19 6.5 12.5 12l6.5 5.5z",
  restart: "M5.5 12a6.5 6.5 0 1 0 2-4.7M5.5 4.5v3.5H9",
  board: "M4.5 6h15v12h-15zM8 9.5h3v3H8zM14.5 9h2M14.5 12h2M14.5 15h2M7 6V4.5M10 6V4.5M13 6V4.5M16 6V4.5",
  arrow: "M5 12h14M13 6l6 6-6 6",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
