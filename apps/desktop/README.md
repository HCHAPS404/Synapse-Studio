# SYNAPSE Studio desktop (Qt)

The web IDE in a Qt WebEngine window, plus serial ports and flashing through the
`neuron` CLI. Spec: `.kiro/specs/desktop-qt/`.

```powershell
apps/desktop/run.ps1          # first run installs Qt (PySide6 6.12) with uv
```

`run.ps1` keeps the Python environment in `%LOCALAPPDATA%\synapse-desktop\venv`. When
Qt is installed on a second drive (for example `D:\`), Chromium's sandboxed renderer
can fail to load Qt's DLLs, so every page crashes with exit code `0xC0000135`. The
sandbox stays on.

- `SYNAPSE_WEB_URL` picks the page (default: `http://localhost:3000` if it answers, else
  `https://synapsest.vercel.app`).
- `NEURON_BIN` points at the `neuron` binary (default: `neuron` on `PATH`).
- In the page, `window.synapse` exists only inside the desktop app (event `synapse-ready`).
