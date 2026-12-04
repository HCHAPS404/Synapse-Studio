# Desktop app (G7) — tasks

- [x] DQ1 Install Qt (PySide6 6.12.x via uv) and scaffold `apps/desktop`.
- [x] DQ2 Window with the web IDE, URL choice, external links to the browser.
- [x] DQ3 `synapse` bridge: info, listPorts, neuronVersion, flash with streamed log.
  Results: PySide6 6.12.1; window, URL choice and bridge done; 10 tests (argument
  validation, path escapes). On Martin's PC Qt must live on C: (`run.ps1`) or the sandboxed
  renderer cannot load its DLLs. Flashing not run (no `neuron` binary built locally yet).
- [ ] DQ4 Web side: "Flash to board" button in the IDE when `window.synapse` exists.
- [ ] DQ5 Installers (PyInstaller or Briefcase) for Windows and Linux; bundle `neuron`.
- [ ] DQ6 Embedded Edge Daemon (after the combine phase with Hell).
- [ ] DQ-HW Flash a real UNO from the app (`neuron flash` needs avr-gcc/avrdude).
