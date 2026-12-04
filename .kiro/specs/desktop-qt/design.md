# Desktop app (G7) — design

## Choice: PySide6, not C++ Qt
- Installs with `uv` from PyPI wheels (Qt 6.12.1): no Qt account, CMake or MSVC.
- Includes QtWebEngine, QtWebChannel and QtSerialPort.
- Python 3.12 is already the services stack; the Edge Daemon (`services/edge-daemon`)
  can run in-process later ("embedded daemon" in G7).
- Rejected: a native Qt UI (every screen built twice), C++ Qt (toolchain cost, no gain
  for a shell around a web view).

## Layout
```
apps/desktop/
  pyproject.toml            uv project, entry point synapse-desktop
  src/synapse_desktop/
    __main__.py             QApplication, window, URL choice
    bridge.py               QObject exposed as `synapse` over QWebChannel
    flashing.py             argument validation, temp dir, QProcess running neuron flash
  tests/test_flashing.py    validation and command building (no Qt event loop)
```

## Bridge
`qwebchannel.js` is served by Qt at `qrc:///qtwebchannel/qwebchannel.js`; the bridge
injects it with a `QWebEngineScript` at document creation, then creates
`window.synapse` once the channel opens and fires a `synapse-ready` event.
