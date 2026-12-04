# Tasks: web design system and engineering-platform UI

- [x] DS1 Palette and tokens in the DTCG files; contrast test (DS-R1, DS-R2)
- [x] DS2 Global styles, icon set, primitives in `src/components/ui/` (DS-R3, DS-R11)
- [x] DS3 Command registry, palette and app header (DS-R4, DS-R5, DS-R9)
- [x] DS4 Landing page (DS-R6)
- [x] DS5 Auth layout, login, register; `web-auth` L-R6 updated (DS-R7)
- [x] DS6 Projects, workbench, lab and system restyled on the primitives (DS-R8)
- [x] DS7 404 page; Spanish messages; steering file for the design system (DS-R10, DS-R11)
- [x] DS8 Checks: typecheck, lint, tests, `next build`; screenshots of each page in both themes

## Results (2026-12-04)

72 contrast checks and 4 ranking properties added; 112 web tests, typecheck, lint and
`next build` (7 static routes) green. Screenshots of the landing, login, register,
projects, editor, lab, palette and 404 checked in dark and light. Not verified: a manual
keyboard pass with a screen reader, Safari, and the register flow against a Core API that
has the route (it does not exist yet).
