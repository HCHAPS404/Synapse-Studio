---
inclusion: fileMatch
fileMatchPattern: "apps/web/**/*.{ts,tsx,css}"
---

# Web design system (spec `.kiro/specs/web-design-system/`)

- Colours, spacing, radius and sizes come from the tokens (`var(--color-…)`,
  `var(--space-…)`). Never write a hex colour in a component or CSS module; only canvases
  that cannot read CSS variables (Three.js, Monaco) read the tokens with `tokenColor()`.
  New tokens go into `design/tokens/*.tokens.json` (DTCG), then `pnpm build:tokens`.
- Surfaces by layer: `bg-canvas` (editor, 3D, diagrams) < `bg-app` < `bg-panel` <
  `bg-raised` < `bg-overlay` (menus, palette). Dividers use `border-subtle`; control
  boundaries use `border-default` (3:1). `contrast.test.ts` must stay green.
- Use the primitives in `src/components/ui` (Button, ButtonLink, IconButton, TextField,
  PasswordField, Checkbox, Segmented, Badge, Kbd, Alert, PanelHeader, Dialog, Menu, Logo)
  before writing a new control. An IconButton always has a `label`.
- Operational pages (Projects, Editor, Lab, System) start with `AppHeader`; page actions
  for the palette are registered with `useCommands(owner, memoizedList)`.
- Never signal by colour alone: every status has an icon or a word. Simple mode is the
  default; technical data goes behind `useDetails()`.
- Every visible string goes through next-intl, in `messages/en.json` first and
  `messages/es.json` second. No vendor logos or trade dress; names only descriptively.
- Density: 13 px UI text, 30 px controls in panels, 38 px on auth and marketing pages.
