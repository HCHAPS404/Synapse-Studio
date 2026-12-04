# Design: web design system and engineering-platform UI

## Decisions

- **D-1 CSS modules + tokens, no Tailwind/shadcn.** The app already has ~1,400 lines of
  CSS modules on the token variables and no Tailwind. Moving now would rewrite every
  component for no user-visible gain. The primitives in `src/components/ui/` give the
  same reuse. Trade-off: `tech.md` lists Tailwind and shadcn; revisit after judging.
- **D-2 Tokens in DTCG files.** New tokens are added to `design/tokens/*.tokens.json` in
  the same object form Figma exports, so Martin can import them back into Figma
  Variables. `build-tokens.mjs` is unchanged apart from new shadows and plain CSS
  variables for motion and layers (not Figma variables).
- **D-3 Command registry as a module store.** `src/lib/commands.ts` keeps a map of
  commands with `useSyncExternalStore`; pages register theirs with `useCommands()` while
  mounted. The ranking (`rankCommands`) is a pure function with property tests.
- **D-4 Sign-up degrades.** `register()` posts to `POST /v1/auth/register`. The Core API
  has no such route today (accounts are created by an engineer, E3), so the form first
  asks `/core/openapi.json` whether the route exists; when it does not, the form shows
  that sign-up is off on this server and offers the guest path. No backend change here.
- **D-5 The product view on the landing page is HTML/SVG,** drawn from the same tokens
  (editor lines, a signal trace, status bar), so it follows the theme and never shows a
  vendor screen.

## Palette (dark default / light)

| Group | Tokens |
|---|---|
| Surfaces | canvas `#0a0e13`/`#eef1f4`, app `#0e1318`/`#f5f7f9`, panel `#131a21`/`#ffffff`, raised `#1a222b`/`#f0f3f6`, overlay `#212b35`/`#ffffff`, hover `#1d262f`/`#e9edf1`, active `#25303b`/`#dfe5eb`, inset `#0b1015`/`#ffffff` |
| Borders | subtle `#212a34`/`#e0e5ea` (dividers), default `#5b6b7d`/`#84909d` (control boundary, ≥ 3:1), strong `#7a8a9b`/`#5f6b78` |
| Text | primary `#e8edf2`/`#111a23`, secondary `#a3b0bd`/`#3e4c5a`, tertiary `#8794a1`/`#5b6875`, disabled `#5f6b78`/`#9aa5b0`, on-accent `#04201d`/`#ffffff` |
| Accent (teal) | default `#45d0c1`/`#0a7d72`, hover `#6ddccf`/`#08695f`, pressed `#2fb8aa`/`#065850`, subtle 12 %/10 % alpha, muted 45 %/40 % alpha |
| Status, signal, device, focus | unchanged from Martin's Figma set (Okabe–Ito signals, violet focus ring) |

Radius 4 / 6 / 10 and full; space adds 2, 6, 20, 40, 48, 64; controls 24 / 30 / 38 px;
app header 44 px, status bar 24 px.

## Layout

```
┌ AppHeader 44 px ─ logo · Projects | Editor | Lab · crumbs ······ [⌕ Search… Ctrl K] [Simple|Technical] ☾ (account) ┐
│ page body (workbench grid, projects list, lab canvas + inspector, system diagram)                                   │
└ status bar 24 px (editor only) ─ problems · board · simulated · save state · file · sim time ────────────────────────┘
```

- `src/components/shell/AppHeader.tsx`, `CommandPalette.tsx` (mounted once in the root
  layout), `ModeSwitch.tsx`.
- `src/components/ui/*`: primitives, one CSS module `ui.module.css`.
- `src/components/home/*`: landing sections; `HeroVisual.tsx` for the product view.
- `src/components/auth/AuthLayout.tsx`, `LoginForm.tsx`, `RegisterForm.tsx`.
- `src/app/register/page.tsx`, `src/app/not-found.tsx`.

## Testing

- `src/lib/contrast.test.ts`: WCAG contrast of the text and border pairs in both themes,
  read from the token files (DS-R1).
- `src/lib/commands.test.ts`: properties of `rankCommands` (results are a subset, every
  result matches the query as a subsequence, the empty query keeps the order) (DS-R5).
