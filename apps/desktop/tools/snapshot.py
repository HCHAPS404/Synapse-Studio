"""Dev helper: load a page in Qt WebEngine, run JS steps, print the page console.

uv run --project apps/desktop python apps/desktop/tools/snapshot.py URL out.png [JS...]
Each JS step runs 2.5 s after the previous one (the first 4 s after the page loads).
Use `console.log(...)` in a step to print results. The PNG can be blank where
WebEngine renders on the GPU.
"""

from __future__ import annotations

import sys

from PySide6.QtCore import QTimer, QUrl
from PySide6.QtWebEngineCore import QWebEnginePage
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWidgets import QApplication


class Page(QWebEnginePage):
    def javaScriptConsoleMessage(self, level, message, line, source):
        print(f"console: {message}", flush=True)


def main() -> int:
    url, out, *steps = sys.argv[1:]
    app = QApplication(sys.argv[:1])
    view = QWebEngineView()
    view.setPage(Page(view))
    view.resize(1440, 900)
    view.show()

    def run(i: int) -> None:
        if i < len(steps):
            view.page().runJavaScript(steps[i])
            QTimer.singleShot(2500, lambda: run(i + 1))
        else:
            view.grab().save(out)
            app.quit()

    def loaded(ok: bool) -> None:
        print(f"loaded: {ok}", flush=True)
        QTimer.singleShot(4000, lambda: run(0))

    view.loadFinished.connect(loaded)
    view.page().renderProcessTerminated.connect(
        lambda status, code: print(f"renderer ended: {status} {code}", flush=True)
    )
    view.load(QUrl(url))
    QTimer.singleShot(90000, app.quit)
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
