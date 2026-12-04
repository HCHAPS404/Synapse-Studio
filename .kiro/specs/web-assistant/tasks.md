# Tasks: the assistant page

- [x] WA1 `lib/assistant.ts`: contract parsing, availability, request with session/guest, error mapping, history, line diff; tests with property tests for the diff and the history (A-R2, A-R4, A-R5, A-R7)
- [x] WA2 `/assistant` page: header section, palette command, modes, start screen, conversation, proposal card, insert / copy / ask to fix (A-R1, A-R3, A-R5, A-R6, A-R8)
- [x] WA3 Messages en/es; browser check on the current Core API (not connected) and the states; kiro-log (A-R4, A-R8)

## Results (2026-12-04)

- **Tests:** 7 tests in `assistant.test.ts`: reply parsing, error mapping, the key only in
  bring-your-own mode, targets per device, and property tests of the history (limit,
  round trip) and the line diff (it rebuilds both texts). 141 web tests, typecheck, lint
  and `next build` are green.
- **Browser, on the current Core API:** Classic is the default and Send is disabled. In
  Assistant mode the page says "Not connected", because the OpenAPI has no
  `/v1/ai/propose`.
- **Browser, with test fixtures:** the proposal card was checked with two stored
  exchanges written by the test script, not by a model. A verified one shows "Checked by
  neuron after 2 tries", the diff and Insert; Insert wrote the file. An unverified one
  shows "Has 1 error" with `NE0802`, Ask to fix and no Insert.
- **Open:**
  - No real answer has been seen, because H2.3 (the endpoint) is not built yet.
  - The bring-your-own fields `byo_base_url` and `byo_model` are a proposal to Hell.
  - The types will move to `sdk-ts` in H2.4.

