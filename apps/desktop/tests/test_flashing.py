import shutil

import pytest

from synapse_desktop.flashing import FlashError, prepare, safe_relpath


def test_prepare_writes_files_and_args():
    job = prepare({"src/main.neuron": "module m"}, "uno", "COM3", "neuron")
    try:
        assert (job.workdir / "src" / "main.neuron").read_text(
            encoding="utf-8"
        ) == "module m"
        assert job.args == [
            "flash",
            str(job.workdir),
            "--port",
            "COM3",
            "--board",
            "uno",
        ]
    finally:
        shutil.rmtree(job.workdir)


@pytest.mark.parametrize("port", ["COM3 & del x", "", "a;b", "$(x)"])
def test_bad_port_rejected(port):
    with pytest.raises(FlashError):
        prepare({"a.neuron": ""}, "uno", port, "neuron")


@pytest.mark.parametrize("name", ["../x", "/etc/p", "C:/x", "a//b", "a/../b"])
def test_path_escape_rejected(name):
    with pytest.raises(FlashError):
        safe_relpath(name)
