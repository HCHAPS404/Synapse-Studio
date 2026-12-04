// Line icons drawn for the app (24 × 24 grid, 1.5 stroke, currentColor), named by meaning.
// They stand in until the Figma icon set is exported; every use keeps a text label or an
// aria-label next to it. No vendor marks.
import type { SVGProps } from "react";

const RING = (cx: number, cy: number, r: number) => `M${cx} ${cy - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}z`;

const PATHS = {
  files: "M3.75 6.75a1.5 1.5 0 0 1 1.5-1.5h4.1l1.8 2.1h7.6a1.5 1.5 0 0 1 1.5 1.5v8.4a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5z",
  devices: "M8 8h8v8H8zM10 4v4M14 4v4M10 16v4M14 16v4M4 10h4M4 14h4M16 10h4M16 14h4",
  lab: "M9.5 3.75h5M10.5 3.75v5.1L5.4 17.6a1.6 1.6 0 0 0 1.4 2.4h10.4a1.6 1.6 0 0 0 1.4-2.4l-5.1-8.75v-5.1M7.6 14h8.8",
  error: `${RING(12, 12, 8.25)}M9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6`,
  warning: "M12 4.5 3.75 19h16.5zM12 10v4M12 16.6v.4",
  info: `${RING(12, 12, 8.25)}M12 11v5M12 8v.4`,
  success: `${RING(12, 12, 8.25)}M8.5 12.25l2.25 2.25 4.75-4.75`,
  play: "M8 5.5v13l10-6.5z",
  pause: "M8.5 5.5v13M15.5 5.5v13",
  stop: "M7 7h10v10H7z",
  rewind: "M11.5 6.5 5 12l6.5 5.5zM19 6.5 12.5 12l6.5 5.5z",
  restart: "M5.5 12a6.5 6.5 0 1 0 2-4.7M5.5 4.5v3.5H9",
  circle: RING(12, 12, 6.5),
  board: "M4.5 6h15v12h-15zM8 9.5h3v3H8zM14.5 9h2M14.5 12h2M14.5 15h2M7 6V4.5M10 6V4.5M13 6V4.5M16 6V4.5",
  arrow: "M5 12h14M13 6l6 6-6 6",
  search: `${RING(10.5, 10.5, 6)}M15 15l4.5 4.5`,
  plus: "M12 5v14M5 12h14",
  close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  check: "M5 12.5l4.5 4.5L19 7.5",
  chevronDown: "M6.5 9.5 12 15l5.5-5.5",
  chevronRight: "M9.5 6.5 15 12l-5.5 5.5",
  chevronLeft: "M14.5 6.5 9 12l5.5 5.5",
  sun: `${RING(12, 12, 3.75)}M12 2.75v2M12 19.25v2M2.75 12h2M19.25 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4`,
  moon: "M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z",
  user: `${RING(12, 8, 3.5)}M5 19.5c.8-3.3 3.6-5.25 7-5.25s6.2 1.95 7 5.25`,
  logout: "M14 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4M10 16l-4-4 4-4M6 12h9.5",
  login: "M14 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4M9.5 8l4 4-4 4M13.5 12H4.5",
  eye: `M2.75 12S6 5.75 12 5.75 21.25 12 21.25 12 18 18.25 12 18.25 2.75 12 2.75 12z${RING(12, 12, 2.75)}`,
  eyeOff:
    "M4 4l16 16M9.9 5.95A9 9 0 0 1 12 5.75c6 0 9.25 6.25 9.25 6.25a15 15 0 0 1-2.6 3.4M14.1 14.2A2.75 2.75 0 0 1 9.8 10M6.4 7.4C4 9.1 2.75 12 2.75 12S6 18.25 12 18.25a8.8 8.8 0 0 0 3.9-.9",
  lock: "M6.5 10.5h11v9h-11zM8.75 10.5V8a3.25 3.25 0 0 1 6.5 0v2.5M12 14v2",
  mail: "M4 6.5h16v11H4zM4.5 7l7.5 6 7.5-6",
  mcu: "M8 8h8v8H8zM10 4v4M14 4v4M10 16v4M14 16v4M4 10h4M4 14h4M16 10h4M16 14h4",
  plc: "M4.5 5.5h15v13h-15zM8.5 5.5v13M12.5 5.5v13M15 9h2.5M15 12h2.5M15 15h2.5",
  fpga: "M5.5 5.5h13v13h-13zM9.83 5.5v13M14.17 5.5v13M5.5 9.83h13M5.5 14.17h13",
  robot: `M4.5 19.5h8M6.5 19.5V17h4v2.5M8.5 17l2.5-6.5 6-3${RING(11, 10.5, 1.25)}M17 7.5l2.5 1.5M17 7.5l.5-2.75`,
  host: "M4.5 5.5h15v10h-15zM9 19h6M12 15.5V19",
  shield: "M12 3.75 19 6.5v5c0 4.5-3 7.5-7 8.75C8 19 5 16 5 11.5v-5zM9 12l2 2 4-4",
  signal: "M3 16h3V8h4v8h4V8h4v8h3",
  layers: "M12 4.5 20 8.5l-8 4-8-4zM4 12.5l8 4 8-4M4 16.5l8 4 8-4",
  external: "M14 4.5h5.5V10M19.5 4.5 11 13M17.5 13.5v5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1h5",
  book: "M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3",
  build: "M13 3.5 5.5 13.5H12l-1 7 7.5-10H12z",
  home: "M4.5 11 12 4.5l7.5 6.5M6.5 9.5v10h11v-10",
  code: "M9 7l-5 5 5 5M15 7l5 5-5 5",
  terminal: "M4.5 5.5h15v13h-15zM8 10l2.5 2L8 14M12.5 14.5H16",
  link: "M10 14a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1M14 10a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1",
  clock: `${RING(12, 12, 8.25)}M12 7.5V12l3 2`,
  upload: "M12 15.5V4.5M7.5 9 12 4.5 16.5 9M4.5 15.5v3a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-3",
  download: "M12 4.5v11M7.5 11 12 15.5 16.5 11M4.5 15.5v3a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-3",
  trash: "M5 7h14M10 4.5h4M7 7l.8 12a1.5 1.5 0 0 0 1.5 1.5h5.4a1.5 1.5 0 0 0 1.5-1.5L17 7M10.5 10.5v6M13.5 10.5v6",
  edit: "M14.5 5.5l4 4L9 19H5v-4zM12.5 7.5l4 4",
  copy: "M9 9h10.5v10.5H9zM15 9V4.5H4.5V15H9",
  more: `${RING(6, 12, 1)}${RING(12, 12, 1)}${RING(18, 12, 1)}`,
  grid: "M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z",
  cube: "M12 3.75 19.5 8v8L12 20.25 4.5 16V8zM4.5 8 12 12.25 19.5 8M12 12.25v8",
  pin: "M7 4.5h10M9 4.5v6l-2.5 3h11L15 10.5v-6M12 13.5v6",
  system: `${RING(6, 7, 2)}${RING(18, 7, 2)}${RING(12, 17.5, 2)}M8 7h8M7 8.8l3.9 6.9M17 8.8l-3.9 6.9`,
  sliders: "M5 7h8M17 7h2M5 12h2M11 12h8M5 17h10M15 5v4M9 10v4",
  fit: "M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15M9 9h6v6H9z",
  spark: "M12 3.5l1.9 5.2 5.2 1.9-5.2 1.9L12 17.7l-1.9-5.2-5.2-1.9 5.2-1.9zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z",
  send: "M12 19V5M6 11l6-6 6 6",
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
