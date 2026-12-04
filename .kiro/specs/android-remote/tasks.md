# Tasks: Android remote (G8)

| Id | Task | Requirements | Status |
|---|---|---|---|
| A0 | Install JDK 17 and Android Studio on Martin's PC | — | done (JDK 17.0.21, SDK platform 37.0, build tools 36) |
| A1 | Gradle KMP project `apps/mobile` (shared + androidApp), Compose theme from the design tokens | A-R1, A-R9 | done (local) |
| A2 | Generated protocol types (quicktype from the relay schemas) + drift check | A-R2 | done (local) |
| A3 | Demo source: bundled bottling replay from `synapse-engine` | A-R4 | done (local) |
| A4 | Screens: cells, cell, telemetry with trend, settings | A-R5, A-R6, A-R7 | done (local) |
| A5 | Supplementary E-STOP (long press, state only from the daemon) | A-R8 | done (local) |
| A6 | Relay client: hello, subscribe, ping, reconnect | A-R3 | done (local) |
| A7 | APK in Releases | A-R10 | combine phase |

## Results of A1–A6 (2026-12-04, local)

- Project `apps/mobile` (Gradle 9.9.3 wrapper, AGP 9.5.3, Kotlin 2.4.21, Compose BOM
  2026.09.00 because 2026.12.00 needs compileSdk 37.1; minSdk 26, target 37). Single
  Android module for now; the data layer has no Android imports so it can move to a KMP
  shared module unchanged.
- `scripts/gen-protocol.mjs` (quicktype 23.3.25 from `spec/schemas/relay/message.schema.json`,
  untagged unions as `JsonElement`, `--check` for drift) and `scripts/gen-theme.mjs` (Compose
  colours from Martin's Figma tokens, `--check`).
- Demo cell: `cargo run -p synapse-engine --example export_demo` writes the engine's bottling
  replay (189 events, 17 KB, positions every 100 ms) plus `bottling.cell.json`.
- Screens: Cells (status, devices with kind colour, links with budgets, alarms), Telemetry
  (every tag with value, unit, quality and ON/OFF/FAULT/FORCED/UNKNOWN chip, 60 s step trend),
  supplementary E-STOP (1 s hold, state only from `estop_state`, notice on screen; demo daemon
  answers), Settings (demo or relay URL + token + cell, theme). English and Spanish.
- Relay client: hello, subscribe after welcome, ping every 15 s, reconnect 1–30 s backoff.
- Tests: 7 JVM unit tests green (every spec example parses, outgoing messages, state model,
  E-STOP safety rule, demo matches the engine timings). Debug APK 12.1 MB, installed on the
  emulator and checked by Martin. Not tested against a running relay server yet.