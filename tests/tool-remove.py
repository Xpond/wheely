#!/usr/bin/env python3
"""The Remove list offers installed Omarchy tools, never the node and uv runtimes other tools need."""
import os
from pathlib import Path
import subprocess
import tempfile

repo = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix="tool-remove-") as temporary:
    commands = Path(temporary)
    stubs = {"omarchy-mise-default-tools": "printf '%s\\n' codex node uv gh amp",
             "mise": "echo '{\"codex\": [], \"node\": [], \"uv\": [], \"gh\": [], \"ruby\": []}'"}
    for name, body in stubs.items():
        (commands / name).write_text("#!/bin/sh\n" + body + "\n")
        (commands / name).chmod(0o755)
    env = dict(os.environ, PATH=str(commands) + os.pathsep + os.environ["PATH"])
    out = subprocess.run([str(repo / "bin/wheely-tool-remove"), "list"], env=env, check=True, capture_output=True, text=True)
    assert out.stdout.split() == ["codex", "gh"], out.stdout
print("ok: the Remove list skips node and uv")
