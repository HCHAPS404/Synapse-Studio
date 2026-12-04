# Desktop app (G7) — requirements

DG-1 decided: **Qt** (approved by Hell). The desktop app hosts the same web IDE and
adds what a browser cannot do: serial ports, flashing and local compilers.

## DQ-R1 Shell
The app opens a window with the web IDE (`/projects`, `/ide`, `/lab`) in a Qt WebEngine
view. The URL is `SYNAPSE_WEB_URL`, else `http://localhost:3000` when it answers, else
`https://synapsest.vercel.app`. External links open in the system browser.

## DQ-R2 Native bridge
The page reaches native features through `QWebChannel` object `synapse`:
`info()`, `listPorts()`, `neuronVersion()`, `flash(projectFiles, board, port)`.
All calls return JSON strings. The bridge is absent in a browser; the web app must
check `window.qt` before using it.

## DQ-R3 Flashing
`flash` writes the files to a temporary folder and runs `neuron flash <dir> --port P
--board B` (Hell's CLI, `NEURON_BIN` or `neuron` on `PATH`). Output lines stream to the
page via the `log` signal; the result carries the exit code. Port and board names are
validated (`^[A-Za-z0-9_./:-]{1,64}$`) and passed as an argument list, never a shell string.

## DQ-R4 Safety
Flashing is a user action (button) only; no flashing on page load. The app never claims
safety certification; the hardwired E-STOP stays the authority.

## DQ-R5 Packaging
`uv run synapse-desktop` runs it in development. Windows/Linux installers later (task DQ5).
