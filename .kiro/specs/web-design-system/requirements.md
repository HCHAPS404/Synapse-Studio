# Requirements: web design system and engineering-platform UI

Status: DRAFT v0.1 (2026-12-04). Owner: Martin. Reviewer: Hell.
Roadmap: G1 (design system), G2 (IDE shell: command palette), G6 (judge path).

The web app works but looks like a prototype: each page has its own header, there are no
shared components, and the palette has one border and one accent colour. This spec turns
it into one coherent engineering tool, from the landing page to the workbench. The
workflow of EDA and automation suites (projects, document tabs, panels with headers,
inspectors, status bar, command search) is the inspiration; nothing is copied: no vendor
logos, colours, icons or screen layouts (`docs/figma-brief.md`).

## Requirements

| Id | Requirement | Acceptance |
|---|---|---|
| DS-R1 | Palette: neutral surfaces in layers (canvas, app, panel, raised, overlay, hover, active, inset), three border strengths (subtle dividers, default control boundary, strong), text (primary, secondary, tertiary, disabled, on-accent), one accent with hover/pressed/subtle/muted, status, signal (Okabe–Ito) and device colours, for dark (default) and light | Body text ≥ 4.5:1 and control borders ≥ 3:1 on their surfaces in both themes, checked by a unit test on the token files |
| DS-R2 | Tokens stay the single source: `design/tokens/*.tokens.json` (DTCG, Figma-importable) → `scripts/build-tokens.mjs` → CSS variables. No colour literal in components except the fallbacks of canvases that cannot read CSS variables (Three.js, Monaco), which read the tokens at run time | `pnpm build:tokens` regenerates `tokens.css`; grep finds no new hex literals in `.module.css` |
| DS-R3 | Shared primitives in `src/components/ui/`: Button (primary, secondary, ghost, danger; sm/md/lg; link form), IconButton (always labelled), text and password fields with label, hint and error, checkbox, segmented control, badge, kbd, alert, panel header, dialog, menu, logo | Every page uses them; keyboard and focus work on each |
| DS-R4 | One app header for Projects, Editor and Lab: logo, section tabs, breadcrumb, command search, Simple/Technical switch, theme, account menu | The three sections show the same header; the current section is marked with `aria-current` |
| DS-R5 | Command palette (Ctrl+K or ⌘K, also from the header): go to a section, new project, theme, technical details, log in/out, plus the commands of the current page (Run/Stop in the editor, play/pause/rewind/restart in the lab) | Typing filters by a ranked subsequence match; arrows + Enter run a command; Escape closes and returns focus |
| DS-R6 | Landing page: header, hero with a product view drawn from the app's own parts, workflow (design, verify, simulate, deploy), capabilities, interoperability (import/emit lists as implemented), targets, safety statement, final call to the virtual lab, footer with API status | Every claim matches the implemented features; no third-party logo; works at 360 px wide |
| DS-R7 | Auth pages share one layout: `/login` (email, password with show/hide, keep me signed in, guest path, link to sign up) and `/register` (email, password with rules, confirmation, acknowledgement) | Errors show icon + text; register explains when the server has sign-up off and offers the guest path (see `web-auth` L-R6) |
| DS-R8 | Workbench, projects, lab and system views restyled on the primitives: panel headers, compact tabs, property grid, status bar items with icons; account, theme and details move to the app header | No feature removed; existing tests pass |
| DS-R9 | Simple mode stays the default (P-R10); the switch is labelled "Simple / Technical" and is the same control everywhere | Fresh browser shows Simple |
| DS-R10 | A 404 page in the same style | Unknown URL shows it with links to the sections |
| DS-R11 | Accessibility: visible focus ring, never colour alone (icon or text with every status), `prefers-reduced-motion` respected, all strings through next-intl (English first, Spanish second) | Manual keyboard pass on every page |
| DS-R12 | (2026-12-04, Martin) No generic "AI" look. (1) No decorative effects: no gradients, glows, blur, textures or looping animation; motion only shows a state change (a dialog opening, a spinner while busy). (2) Icons sit inline in text colour, never in tinted tiles; the accent is kept for actions, selection and focus. (3) Icons come from `Icon`, never Unicode glyphs or emoji. (4) Copy states facts: no eyebrow labels over every heading, no slogan headings, rhetorical triads, "X, not Y" or "do for you"; the product slogan (steering `product.md`) and the safety statement keep their wording. (5) 3D canvases use quiet guides (a bench grid is a hint, not a pattern) | grep finds no gradient, `backdrop-filter`, `@keyframes` outside spinners and dialogs, Unicode icon glyph in a `.tsx`, or accent-tinted icon tile; the landing has no kicker paragraphs |

## Out of scope

Tailwind and shadcn/ui (the app is built on CSS modules and tokens; see design D-1),
Storybook, a locale switcher, cloud projects, password reset, the Figma icon set.
