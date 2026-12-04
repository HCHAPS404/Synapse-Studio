# AI assistant errors (Phase H)
Source of truth for the catalogue: `spec/language/10-diagnostics.md`. The design is in
`.kiro/specs/ai-assistant/`; the guide is `docs/ai.md`. These come from the optional AI
assistant, which proposes Neuron code that the compiler then verifies. The AI is never on
the safety path.
## Assistant
### NE1301 AI assistant not configured
The AI assistant was called but no provider is set up: the service is in classic mode
(`SYNAPSE_AI_MODE` is not `assistant`) or the base URL or key is missing. Classic mode is
the default and needs no AI. To enable the assistant, set `SYNAPSE_AI_MODE=assistant`,
`SYNAPSE_AI_BASE_URL`, `SYNAPSE_AI_API_KEY` and `SYNAPSE_AI_MODEL`. The key is a server
environment variable, never in the repository.
### NE1302 AI request failed
The AI provider did not answer, timed out, or returned an error status. The request is
never logged, because it carries the key. Retry; if it persists, check the provider base
URL, the key and the provider's own status. The rest of the service keeps working; only
the assistant endpoint is affected.
### NE1303 AI proposal did not pass `neuron check`
The model did not produce a program that passes `neuron check` within the attempt budget
(`SYNAPSE_AI_MAX_ATTEMPTS`, default 3). This is not a crash: the proposal is returned with
its diagnostics and `verified: false`, so the user sees exactly what is wrong. It means
the model could not write a valid Neuron program for the request; refine the goal, raise
the attempt budget, or try the heavier model. The compiler refusing bad AI output is the
assistant working as designed, not a failure of the service.
