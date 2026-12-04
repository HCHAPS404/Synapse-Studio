# Requirements: Android remote (Phase G8)

Status: DRAFT v0.1 (2026-12-04). Owner: Martin. Reviewer: Hell. Roadmap row G8 (kept as the
roadmap says: a remote for cells, not an IDE). Design: Martin's Figma, frames 412x915
("Later" step of the Figma workflow). Protocol: `spec/protocols/relay.md` (Hell, v1).

## Goal

Watch a running cell from a phone: its devices, live telemetry, link budgets, alarms, and
an advisory stop request. Works without hardware and without login (demo cell), and
against the real relay when one is configured.

## Safety (non-negotiable)

The phone E-STOP is **supplementary**. It sends `advisory_estop_request` only. The screen
shows "stopped" only when an `estop_state` with `tripped` arrives from the daemon, never
because a request was sent, and shows "unknown" when the daemon is offline. Every E-STOP
screen says: "Supplementary. The hardwired E-STOP is the authority." No claim of IEC 61508
or ISO 13849 compliance anywhere.

## Requirements

| Id | Requirement | Acceptance |
|---|---|---|
| A-R1 | Kotlin Multiplatform + Compose Multiplatform, Android first (minSdk 26); shared module for protocol, state and demo source | `./gradlew :androidApp:assembleDebug` builds an APK |
| A-R2 | Protocol types generated from `spec/schemas/relay/*.schema.json` (never hand-written); a check fails when they drift | changing a schema without regenerating fails the build check |
| A-R3 | Connection: relay URL + pairing (E3 service token) in Settings; `hello`/`welcome`, `subscribe` to a cell, `ping`/`pong` clock offset, reconnect with backoff | connects to the relay of `services/core` locally; survives a relay restart |
| A-R4 | Demo cell (no hardware, no login): a bundled replay of the bottling cell made by our engine (`Session.replay`), played as `telemetry`/`trace`/`deployment_status` | first launch shows live data with the network off |
| A-R5 | Cells screen: cells with status (running, stopped, offline, fault) as icon + word + colour | |
| A-R6 | Cell screen: devices (kind icon and colour from the tokens, online/offline from `deployment_status`), links with their budgets from `cell_snapshot`, active alarms | |
| A-R7 | Telemetry screen: every tag/signal with value, unit, quality (good/stale/bad), signal state ON/OFF/FAULT/FORCED/UNKNOWN with icon and word, and a trend chart of the last 60 s for numeric tags | values match the replay at the same time |
| A-R8 | Supplementary E-STOP screen as in the safety section; the request needs a long press (1 s) to avoid accidental taps | the "stopped" state appears only after a `tripped` estop_state |
| A-R9 | Design tokens from `apps/web/design/tokens` (the same Figma Variables) turned into a Compose theme, dark default and light; Inter and Roboto Mono; English default, Spanish secondary | |
| A-R10 | APK published in GitHub Releases when we upload (combine phase) | |

## Not in this task

The 3D viewer of the roadmap row (needs the engine on Android; later), editing programs,
flashing.
