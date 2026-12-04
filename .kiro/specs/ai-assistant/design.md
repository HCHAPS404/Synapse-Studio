# Design: AI assistant (Phase H)

## Where it lives

In the Core API (`services/core`), not the web. The web sends the request to the Core;
the Core holds the provider key and calls the model; the Core runs `neuron check` on the
result and returns a verified proposal. Reasons: the key never reaches the browser; the
verifier and auth are already there; the web just shows a panel.

```
web panel ── POST /v1/ai/propose ──> Core API ── provider.complete() ──> model
                                         │
                                         └── neuron check (compile runner) ── repair loop
```

## Decisions accepted by Hell (2026-12-04)

1. Provider-agnostic, OpenAI-compatible HTTP. Default demo model **Muse Ember**
   (`https://api.meta.ai/v1`, cheap: ~$0.10/$0.50 per 1M, made for coding subtasks), with
   **Muse Spark 1.3** as the heavy/MCP option, and the Neon AI Gateway as a third option.
   One env switch, no code change.
2. The key lives only on the server (Render env var, `sync: false`); never in the repo,
   the web, or logs.
3. The win is the verify-and-repair loop: the compiler catches the model's hallucinations.

## H1 Provider layer

`synapse_core/ai/provider.py`:

```python
class Provider(Protocol):
    async def complete(self, messages: list[Message], *, max_tokens: int) -> Completion: ...

class OpenAICompatibleProvider:   # Meta api.meta.ai/v1, Neon Gateway, any OpenAI-shaped API
    # base_url, api_key, model from settings; POST {base_url}/chat/completions
class DisabledProvider:           # classic mode; complete() raises ServiceError(NE1301)
```

Settings (env prefix `SYNAPSE_`, so `SYNAPSE_AI_*`):
- `ai_mode`: `classic` (default) | `assistant`
- `ai_base_url`: e.g. `https://api.meta.ai/v1`
- `ai_api_key`: `SecretStr | None` (server key; never logged)
- `ai_model`: e.g. `muse-ember`
- `ai_heavy_model`: e.g. `muse-spark-1.3` (optional, for retries/hard tasks)
- `ai_max_attempts`: default 3
- `ai_request_budget`: a soft cap (tokens or calls) for the public demo
- `ai_timeout_s`: default 60

A `provider_for(settings, byo_key)` factory returns the right provider: the server
provider in assistant mode, a one-shot provider built from `byo_key` for bring-your-own,
or `DisabledProvider` in classic mode. The bring-your-own key is read from the request,
used for that call, and never persisted.

The HTTP provider uses `httpx` (already a dependency) with a timeout; a 4xx/5xx or a
timeout becomes `NE1302`. It sends `Authorization: Bearer <key>`; the key is redacted in
any log by the existing logging filter (extend the redaction set with `ai_api_key` and
`authorization`).

## H2 Context assembly (the part that makes a new language work)

`synapse_core/ai/context.py` builds the system prompt deterministically, trimmed to a
token budget (default ~20k of the model's 1M, so it is cheap and fast). The model has
never seen Neuron, so the context is everything it needs:

1. **Role and rules**: "You write Neuron, an indentation-based language for industrial
   automation. Output only a Neuron program in one code block. Never invent syntax; use
   only what the grammar and examples show. The program will be checked by `neuron check`;
   if it fails you will be given the errors to fix."
2. **Grammar summary**: a trimmed form of `spec/grammar/neuron.ebnf` plus the one-page
   cheat-sheet of the dialect requested (`mcu`, `plc`, `hdl`, `robot`, `host`, `cell`),
   from `spec/language/09-dialects.md`. Only the requested dialect, to save tokens.
2b. **Units and safety reminders**: units are typed (`5 ms`, `24 V`); `?`/`not`/`if-then-
   else` not C ternary; every output needs a `safe_state`. (These are the mistakes a model
   makes most; stating them up front cuts repair rounds.)
3. **Curated examples**: 2–4 whole programs from `examples/corpus/<dialect>/` matching the
   request's dialect, chosen by a fixed order (shortest first) so the prompt is
   deterministic. The corpus is the model's only "training" on Neuron.
4. **Error catalogue (brief)**: the `NE####` codes and one-line meanings from
   `docs/errors/*.md`, so when a diagnostic comes back the model knows what it means.
5. **The user's request**: goal, current source (if editing), target board/device.

Token budget is enforced by trimming examples first, then the grammar, never the rules or
the user's request. A test checks the assembled prompt contains the grammar, the dialect
and at least one example, and is under budget.

## H2 Propose endpoint and the repair loop

`POST /v1/ai/propose` (auth + rate limit + guest quota), body: `{ goal, dialect, source?,
board?, mode?, byo_key? }`. Flow in `synapse_core/ai/assistant.py`:

```
ctx = build_context(goal, dialect, source, board)
program = extract_code_block(provider.complete(ctx))
for attempt in 1..max_attempts:
    result = compile_runner.check(program)        # reuse the E2.3 runner, `neuron check`
    if result.ok: return Proposal(program, verified=True, attempts=attempt, explanation)
    ctx += assistant_turn(program) + user_turn(result.diagnostics)   # feed errors back
    program = extract_code_block(provider.complete(ctx))
return Proposal(program, verified=False, attempts=max_attempts, diagnostics=result.diagnostics)
```

The repair loop reuses the existing compile runner (E2.3) with `kind=check`, so the AI
output is checked by the exact same sandboxed `neuron check` as everything else. The
response always carries whether it passed; a failed proposal is returned with its
diagnostics, never hidden or presented as good.

## Response

```json
{ "program": "...neuron source...",
  "verified": true,
  "attempts": 2,
  "explanation": "what it does and the trade-offs",
  "diagnostics": [],
  "model": "muse-ember",
  "usage": { "input_tokens": 1800, "output_tokens": 420 } }
```

## Audit and limits

Every call writes an audit row (E3.4): principal, timestamp, model, attempts, verified,
token usage — never the key or the full prompt. The rate limiter (E2.7) and the guest
quota (E2.8) apply. The public demo provider is bounded by `ai_request_budget` so a judge
cannot run up the bill.

## Security

The key is a server env var (`SYNAPSE_AI_API_KEY`), `sync: false` on Render. The logging
redaction filter is extended so `authorization` headers and the key never appear. A
bring-your-own key is used for one call and dropped. The model's output is untrusted: it
is only ever written to a sandboxed job dir and run through `neuron check`; it is never
executed, never deployed without the usual two human confirmations.

## Web panel (H2, with Martin)

`apps/web`: an assistant panel with a goal box, a "Propose" button, the returned program
with a verification badge (green "checked by neuron" / red "has errors: NE..."), an
explanation, and an "Insert into editor" button (explicit accept). The panel calls
`/v1/ai/propose` through the same `/core` proxy the web already uses. UI details are
coordinated with Martin; this spec owns the API and the contract.
