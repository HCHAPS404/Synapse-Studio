# Design: the assistant page

- **Files.** `src/app/assistant/page.tsx` (static shell), `components/assistant/AssistantPage.tsx`
  (page), `ProposalCard.tsx`, `assistant.module.css`; `lib/assistant.ts` (contract,
  availability probe, request, error mapping, history, line diff) with tests.
- **Contract.** `POST /core/v1/ai/propose` with `{goal, dialect, source?, board?, mode,
  byo_key?, byo_base_url?, byo_model?}` and `Authorization: Bearer <session>`; the reply
  `{program, verified, attempts, explanation, diagnostics, model, usage}` is parsed as
  untrusted JSON (every field checked). The types are written by hand from
  `ai-assistant/design.md` until H2.4 generates `sdk-ts` from the OpenAPI; then they are
  replaced by the generated ones. The bring-your-own base URL and model are extra fields
  proposed to Hell (the H1 factory builds a one-shot provider from them).
- **Availability.** `assistantStatus()` reads `/core/openapi.json` once: `ready` when the
  path has `post`, `missing` when it does not, `unknown` when the server does not answer.
  A reply with `NE1301` turns the page to `missing` for the session.
- **Context.** With a project: the file is a device's `src/<id>.neuron` (or
  `system.neuron`), the dialect follows the device kind (mcu, plc, fpga→hdl, robot,
  host, cell) and the board is the device type. Without a project: the dialect picker
  defaults to `mcu` on the Uno.
- **Diff.** A line diff (longest common subsequence, files are small) between the file
  and the program; the card shows added and removed lines and a "+n −m" summary.
- **History.** Per project in local storage (`synapse.assistant.<project|scratch>`), the
  last 20 exchanges `{goal, at, reply}`; keys are never part of it.
- **Accept.** Insert writes the program with `writeFile` and `saveProject`, then offers
  "Open in the editor". "Ask to fix" sends the program and its diagnostics as the next goal.
