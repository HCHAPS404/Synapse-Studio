"""Window with the web IDE in a Qt WebEngine view (DQ-R1)."""

from __future__ import annotations

import os
import sys
import urllib.request

from PySide6.QtCore import QFile, QIODevice, QUrl
from PySide6.QtGui import QDesktopServices
from PySide6.QtWebChannel import QWebChannel
from PySide6.QtWebEngineCore import QWebEnginePage, QWebEngineScript
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWidgets import QApplication, QMainWindow

from .bridge import Bridge

LOCAL = "http://localhost:3000"
HOSTED = "https://synapsest.vercel.app"

BOOT_JS = """
new QWebChannel(qt.webChannelTransport, function (ch) {
  window.synapse = ch.objects.synapse;
  window.dispatchEvent(new Event("synapse-ready"));
});
"""


def choose_url() -> str:
    env = os.environ.get("SYNAPSE_WEB_URL")
    if env:
        return env
    try:
        with urllib.request.urlopen(LOCAL, timeout=1):
            return LOCAL
    except OSError:
        return HOSTED


class Page(QWebEnginePage):
    """Keeps navigation on the app origin; other links open in the system browser."""

    def __init__(self, origin: QUrl, parent=None) -> None:
        super().__init__(parent)
        self._origin = origin

    def acceptNavigationRequest(self, url, nav_type, is_main_frame):
        same = (
            url.scheme() == self._origin.scheme() and url.host() == self._origin.host()
        )
        if is_main_frame and not same and url.scheme() in ("http", "https"):
            QDesktopServices.openUrl(url)
            return False
        return super().acceptNavigationRequest(url, nav_type, is_main_frame)


def channel_script() -> QWebEngineScript:
    f = QFile(":/qtwebchannel/qwebchannel.js")
    f.open(QIODevice.OpenModeFlag.ReadOnly)
    src = bytes(f.readAll().data()).decode("utf-8")
    f.close()
    s = QWebEngineScript()
    s.setName("synapse-bridge")
    s.setSourceCode(src + "\n" + BOOT_JS)
    s.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentCreation)
    s.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
    s.setRunsOnSubFrames(False)
    return s


def main() -> int:
    app = QApplication(sys.argv)
    app.setApplicationName("SYNAPSE Studio")
    url = QUrl(choose_url() + "/projects")

    view = QWebEngineView()
    page = Page(url, view)
    view.setPage(page)

    bridge = Bridge()
    channel = QWebChannel(page)
    channel.registerObject("synapse", bridge)
    page.setWebChannel(channel)
    page.scripts().insert(channel_script())

    win = QMainWindow()
    win.setWindowTitle("SYNAPSE Studio")
    win.setCentralWidget(view)
    win.resize(1440, 900)
    win.show()
    view.load(url)
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
