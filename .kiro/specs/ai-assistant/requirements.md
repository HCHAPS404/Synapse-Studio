# Requirements: AI assistant (Phase H)

Goal: an optional AI assistant that proposes Neuron code from a plain-language request,
with the compiler as the guardrail. The AI never decides anything on the safety path; it
proposes, the verifier (`neuron check`) checks, and the user accepts. This is the product's
differentiator: a large model that has never seen Neuron will hallucinate, and the
compiler catches it and makes the model fix it.

Roadmap tasks: H1 (provider layer), H2 (assistant), H3 (AI Driver Builder, MCP), H4 (Kiro
Crew app). Phase H scope here is H1 and H2 end to end; H3 and H4 are stretch.

## Non-negotiables (from steering `product.md`)

- Three modes: **classic** (no AI, the default), **assistant** (proposes, user accepts,
  verifier checks), **bring-your-own** (user's key or a local model).
- AI is never in the safety path. Every AI output goes through the same schema validation,
  `neuron check` and safety checks as human-written code.
- Secrets only from the environment, never in the repo, never in logs. A user's own key
  (bring-your-own) is encrypted on the client and never logged.
- Works without AI: classic mode is fully functional on its own.

## Requirements

| Id | Requirement | Acceptance |
|---|---|---|
| H-R1 | A provider layer abstracts the model behind one interface: `complete(messages) -> text`. Providers: an OpenAI-compatible HTTP provider (Meta `https://api.meta.ai/v1`, the Neon AI Gateway, or any OpenAI-compatible endpoint), and a disabled/classic provider. Model, base URL and key come from env (`SYNAPSE_AI_*`); never hard-coded | a unit test with a fake transport drives each provider; the disabled provider raises a clear "AI is off" error |
| H-R2 | A **propose** endpoint takes a request (goal, optional current source, dialect, board/device context) and returns a Neuron program plus an explanation. The call runs server-side (the key stays on the Core API), behind auth and the rate limiter | a request with a fake provider returns a proposal; without a configured provider it is a clean `NE1301` (AI not configured), never a crash |
| H-R3 | **Verify-and-repair loop:** every proposal is run through `neuron check` (the existing compile runner). If it fails, the diagnostics are fed back to the model to correct, up to a bounded number of attempts (default 3). The response says whether the final program passed `neuron check`, and carries the diagnostics if it did not | a proposal that first fails `neuron check` and then passes is returned as `verified: true` with the attempt count; one that never passes is returned as `verified: false` with its diagnostics, not hidden |
| H-R4 | **Context assembly** is deterministic and bounded: the system prompt carries the Neuron grammar summary, the dialect rules for the requested dialect, a curated set of corpus examples, and the error-code catalogue, trimmed to a token budget. The user never sees raw internet; the model only gets project context | a test asserts the assembled context contains the grammar, the dialect, at least one example and stays under the token budget |
| H-R5 | Modes and keys: classic is the default and needs no provider; assistant uses the server provider; bring-your-own accepts a per-request key that is used once and never stored or logged. A log redaction test proves no key or prompt secret is written | the three modes are selectable; a test asserts the key never appears in logs or the stored audit row |
| H-R6 | Guest and rate limits: a guest (judge, no login) may use the assistant within a quota; the demo provider has a spending cap enforced by a request budget; every AI call is audited (who, when, model, tokens, verified yes/no), never the key | a guest over quota gets `NE1104`; the audit row records the call without the key |
| H-R7 | The web IDE (Martin's `apps/web`) has an assistant panel: the user types a goal, sees the proposal with its verification badge (passed / failed with errors), and accepts it into the editor. Accepting is an explicit user action | documented; the panel calls the propose endpoint and shows the badge; acceptance inserts the code (UI wiring is coordinated with Martin) |

## Out of scope (Phase H here)

H3 AI Driver Builder (a separate MCP server that drafts device manifests from datasheets,
marked "AI-generated, unreviewed"; needs the manifest schema and its own safety gate) and
H4 Kiro Crew app (a separate repository) are stretch, after H1/H2 are solid.

## New error codes

`NE1301` AI provider not configured. `NE1302` AI request failed (upstream error or
timeout). `NE1303` the model did not produce a program that passes `neuron check` within
the attempt budget (returned as a result with diagnostics, not a hard error unless asked).
Each gets a `docs/errors/ai.md` entry and a chapter-10 row.
