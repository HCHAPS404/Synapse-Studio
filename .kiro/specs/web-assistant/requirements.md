# Requirements: the assistant page in the web app

Status: v0.1 (2026-12-04). Owner: Martin. Reviewer: Hell. Roadmap: H2.5 (web assistant
panel, `ai-assistant` H-R7). The API is Hell's (`ai-assistant` H-R2..H-R6,
`POST /v1/ai/propose`); this spec covers only the web side and uses that contract as
written in `ai-assistant/design.md`.

Layout reference: Martin's "model for colors and ia model" (Figma folder): a centred
greeting, one prompt box with context chips, three suggestion cards and the recent
conversations. Colours stay on the current tokens (the palette is a separate step).

| Id | Requirement | Acceptance |
|---|---|---|
| A-R1 | `/assistant` (optionally `?project=<id>`) is a section of the app header next to Projects, Editor and Lab, and a command in the palette | the header shows "Assistant"; Ctrl K lists "Open the assistant" |
| A-R2 | The three modes of the product as one switch: Classic (the default, no AI), Assistant (the server's model) and Your model (your own OpenAI-compatible endpoint and key). The choice is kept in this browser; a key is kept in memory only, sent with one request and never stored or logged | after a reload the key field is empty; local storage has no key |
| A-R3 | Start screen: a greeting, a one-line explanation of how proposals are checked, the prompt box (goal, the file and device it is about, the mode, Send), three suggestions that fill the prompt, and the recent conversations of the project | clicking a suggestion fills the prompt without sending it |
| A-R4 | Availability is stated, never guessed: the page reads the Core API's OpenAPI document; when `POST /v1/ai/propose` is missing, or the server answers `NE1301`, it says the assistant is not connected yet and that Classic mode works without it. Nothing is invented: no fake answers | on the current Core API the page shows "not connected" and Send is disabled |
| A-R5 | A conversation shows each request and its proposal: the explanation, the program with the lines it adds and removes against the open file, and a badge: "Checked by neuron" (with the number of attempts) or "Has errors" with the `NE####` diagnostics. Technical details (model, tokens) are behind Technical mode | a verified response shows the green badge with an icon and the word; an unverified one lists its codes |
| A-R6 | Accepting is an explicit action: "Insert into file" writes a verified program into the project file and links to the editor; an unverified program can only be copied or sent back with "Ask to fix" (which sends its diagnostics as the next request) | an unverified proposal has no Insert button |
| A-R7 | Failures are plain: not connected (`NE1301`), request failed (`NE1302`), over the guest quota (`NE1104`, `NE1103`), server unreachable. The request runs with the signed-in session, or a guest session created for it | a quota answer shows the quota message, not a crash |
| A-R8 | Accessibility and language: every control has a label; the conversation is a live region; statuses have an icon and a word; all strings in en and es | keyboard only: type, Ctrl Enter sends, Tab reaches Insert |

Out of scope: streaming answers, editing a proposal inline, conversations on the server
(they stay in this browser), the palette change (next step).
