# Tasks: AI assistant (Phase H)

Order: each task ends with tests green, a `docs/kiro-log.md` entry, the roadmap row, a
Conventional Commit with `-s`, and CI checked. One task per commit. H1 and H2 first; H3
and H4 are stretch. The provider key is a server env var, never in the repo or logs.

| Id | Task | Requirements | Needs a real model | Status |
|---|---|---|---|---|
| H1.1 | `synapse_core/ai/` package: settings (`SYNAPSE_AI_*`), `Provider` protocol, `OpenAICompatibleProvider` (httpx), `DisabledProvider`, `provider_for` factory; `NE1301`/`NE1302` and `docs/errors/ai.md`; log redaction of the key | H-R1, H-R5 | no (fake transport) | open |
| H1.2 | Unit tests of each provider with a fake transport: OpenAI-compatible request shape, timeout/4xx/5xx → `NE1302`, disabled → `NE1301`, key never logged | H-R1, H-R5 | no | open |
| H2.1 | Context assembly (`context.py`): grammar summary, dialect cheat-sheet, curated corpus examples, error catalogue, units/safety reminders; deterministic, token-budgeted | H-R4 | no | open |
| H2.2 | `extract_code_block` and the verify-and-repair loop (`assistant.py`) over the existing compile runner (`neuron check`); bounded attempts; returns verified yes/no with diagnostics | H-R3 | no (fake provider + real runner) | open |
| H2.3 | `POST /v1/ai/propose`: Pydantic request/response, auth + rate limit + guest quota, modes (classic/assistant/bring-your-own), audit row without the key; `NE1303` wiring | H-R2, H-R5, H-R6 | no | open |
| H2.4 | OpenAPI + generated `sdk-ts` updated (drift check); `docs/ai.md` user/operator guide; `render.yaml` lists `SYNAPSE_AI_*` secrets `sync: false`; `services/core/README` documents the `.env.local` lines | H-R2 | no | open |
| H2.5 | Web assistant panel in `apps/web` (goal box, Propose, verification badge, Insert into editor); calls `/v1/ai/propose` via the `/core` proxy | H-R7 | no | open (with Martin) |
| H-LIVE | Connect a real model (Muse Ember by default, Spark 1.3 heavy) end to end from the deployed web; confirm a judge can propose and insert verified Neuron with no login within the quota | H-R2, H-R6 | **yes (needs the key set on Render)** | pending (Hell sets the key) |
| H3 | AI Driver Builder as an MCP server: drafts device manifests from machine-readable sources (SVD, pin CSV), AI fills gaps, marked "AI-generated, unreviewed"; unreviewed manifests cannot deploy | (stretch) | no | open (stretch) |
| H4 | Kiro Crew app in a separate repository | (stretch) | no | open (stretch) |

Decisions accepted by Hell (2026-12-04): provider-agnostic OpenAI-compatible HTTP; default
demo model Muse Ember at `https://api.meta.ai/v1`, Spark 1.3 for heavy/MCP work, Neon AI
Gateway as a third option; the key stays on the server; the differentiator is the
verify-and-repair loop where `neuron check` catches the model's mistakes.

Env to set (local `services/core/.env.local`, and on Render as `sync: false`):
`SYNAPSE_AI_MODE=assistant`, `SYNAPSE_AI_BASE_URL=https://api.meta.ai/v1`,
`SYNAPSE_AI_API_KEY=...`, `SYNAPSE_AI_MODEL=muse-ember`,
`SYNAPSE_AI_HEAVY_MODEL=muse-spark-1.3`.
