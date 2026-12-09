# Tasks: web design system and engineering-platform UI

- [x] DS1 Palette and tokens in the DTCG files; contrast test (DS-R1, DS-R2)
- [x] DS2 Global styles, icon set, primitives in `src/components/ui/` (DS-R3, DS-R11)
- [x] DS3 Command registry, palette and app header (DS-R4, DS-R5, DS-R9)
- [x] DS4 Landing page (DS-R6)
- [x] DS5 Auth layout, login, register; `web-auth` L-R6 updated (DS-R7)
- [x] DS6 Projects, workbench, lab and system restyled on the primitives (DS-R8)
- [x] DS7 404 page; Spanish messages; steering file for the design system (DS-R10, DS-R11)
- [x] DS8 Checks: typecheck, lint, tests, `next build`; screenshots of each page in both themes
- [x] DS9 Remove the generic "AI" look (DS-R12): flat landing, login and 404; icons out of tiles; no blinking dots; `Icon` instead of glyphs; landing copy without kickers or slogans; quiet bench grid; icons aligned with text in plain controls

## Results (2026-12-04)

72 contrast checks and 4 ranking properties added; 112 web tests, typecheck, lint and
`next build` (7 static routes) green. Screenshots of the landing, login, register,
projects, editor, lab, palette and 404 checked in dark and light. Not verified: a manual
keyboard pass with a screen reader, Safari, and the register flow against a Core API that
has the route (it does not exist yet).

## Results of DS9 (2026-12-04)

- **Already in the working copy (by Martin's flat-design pass):**
  - No grid texture, glow, blur or pulse on the landing, login and 404 pages.
  - The workflow is a numbered row on one rule; the final call is left-aligned.
  - Composite shadows, regenerated from `build-tokens.mjs`.
  - `Icon` instead of glyphs in the Explorer, the PLC monitor and the diagram's play
    button; the dialog backdrop uses the scrim token; the bench colours come from tokens.
- **Added in DS9:**
  - Icons out of tinted tiles: auth points, empty projects, safety notice, 404 code, the
    `.neuron` chip of the interop diagram.
  - The IDE "running" dot no longer blinks.
  - `Icon` instead of `●`/`✓` in the system diagram ports and part blocks.
  - Kickers removed and slogan headings rewritten on the landing (en and es).
  - The bench grid uses `border-subtle`.
  - The landing mock's rail matches the IDE (Files, Devices, Lab).
  - Inline icons sit on the text's centre in plain buttons, paragraphs and cells.
- **Grep checks:**
  - `@keyframes` only in spinners and dialogs.
  - No Unicode icon glyphs in `.tsx`.
  - `accent-subtle` backgrounds only for selection, the live run panel and the avatar.
