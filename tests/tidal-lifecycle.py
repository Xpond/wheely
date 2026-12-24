#!/usr/bin/env python3
"""Check animated/static round trips and pausing against temporary Omarchy and monitor state."""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import qslog


repo = Path(__file__).resolve().parents[1]
output = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/tidal-lifecycle").resolve()
config = output / "controller"
shutil.copytree(repo / "themes/tidal/animated", config, dirs_exist_ok=True)
# Keep state outside the config so Quickshell hot reload cannot mask watcher bugs.
state = output / "state"
state.mkdir(exist_ok=True)
for name in ["one.jpg", "two.jpg", "00-living-coast-animated.jpg", "00-muted-coast-animated.jpg"]:
    (state / name).write_bytes(b"unused: this fixture creates no wallpaper surfaces")
background = state / "background"
background.unlink(missing_ok=True)
background.symlink_to(state / "one.jpg")
theme = state / "theme.name"
theme.write_text("tidal\n")
activity = state / "activity.json"
activity.write_text('{"dpmsStatus": true}')
shell = config / "shell.qml"
source = qslog.patch(shell.read_text(), 'Quickshell.env("HOME") + "/.local/state/omarchy/current"', json.dumps(str(state)))
# One windowless surface stands for the displays, and the compositor's monitor state comes from a file.
source = qslog.patch(source, "model: root.animated ? Quickshell.screens : []", "model: root.animated ? [0] : []")
source = qslog.patch(source, "PanelWindow {", "Item {\n      readonly property real devicePixelRatio: 1")
source, removed = re.subn(r"^      (screen:|anchors \{|color:|exclusionMode:|mask:|WlrLayershell\.).*\n", "", source, flags=re.M)
assert removed == 8, removed
source = qslog.patch(source, "monitor: Hyprland.monitorFor(screen)", "monitor: null")
source = qslog.patch(source, "monitorState: monitor ? monitor.lastIpcObject : ({})", "monitorState: root.activity")
source = qslog.patch(source, "onTriggered: Hyprland.refreshMonitors()", "onTriggered: {}")
source = qslog.patch(source, "Surface {", '''Surface {
        Component.onCompleted: console.log("SURFACE")
        onRunningChanged: console.log("RUNNING", running)''')
source = qslog.patch(source, "id: root", '''id: root
  property var activity: ({})
  FileView {
    path: %s; watchChanges: true
    onFileChanged: reload()
    // A rewrite read between its truncate and its write is empty; the write's own change follows.
    onLoaded: if (text()) root.activity = JSON.parse(text())
  }
  onAnimatedChanged: console.log("STATE", root.animated)
  Component.onCompleted: console.log("STATE", root.animated)''' % json.dumps(str(activity)), 1)
source = qslog.patch(source, "root.background = path", '''root.background = path
        console.log("SELECTION", path, root.animated, root.muted)
        if (root.tidalTheme) console.log("READY watching")''')
shell.write_text(source)
log_path = output / "run.log"
with log_path.open("w") as log:
    process = subprocess.Popen(["quickshell", "--no-color", "-p", str(config)],
        stdout=log, stderr=subprocess.STDOUT,
        env=dict(os.environ, QT_QPA_PLATFORMTHEME="generic"))
    try:
        def wait_for(expected, after=0):
            deadline = time.monotonic() + 4
            while True:
                content = log_path.read_text()
                assert process.poll() is None, content
                marker = expected.split(" ", 1)[0] + " "
                messages = [line.split(marker, 1)[1] for line in content[after:].splitlines() if marker in line]
                if messages and messages[-1] == expected[len(marker):]:
                    return
                assert time.monotonic() < deadline, content
                time.sleep(0.02)

        def select(name, animated, muted=False):
            after = len(log_path.read_text())
            replacement = state / "replacement"
            replacement.symlink_to(state / name)
            replacement.replace(background)
            wait_for(f"SELECTION {state / name} {str(animated).lower()} {str(muted).lower()}", after)

        wait_for("READY watching")
        wait_for("STATE false")
        for _ in range(2):
            select("00-living-coast-animated.jpg", True)
            select("00-muted-coast-animated.jpg", True, True)
            select("00-living-coast-animated.jpg", True)
            select("two.jpg", False)
        select("two.jpg", False)
        select("00-muted-coast-animated.jpg", True, True)
        (state / "unrelated").unlink(missing_ok=True)
        after = len(log_path.read_text())
        (state / "unrelated").write_text("changed")
        wait_for(f"SELECTION {background.resolve()} true true", after)

        # Display-off, the session lock and a fullscreen client pause the surface until they clear.
        for value, running in [({"solitaryBlockedBy": ["LOCK"]}, False), ({}, True), ({"dpmsStatus": False}, False),
                               ({}, True), ({"solitary": "abcdef"}, False), ({"solitary": "0"}, True)]:
            after = len(log_path.read_text())
            activity.write_text(json.dumps({"dpmsStatus": True, **value}))
            wait_for(f"RUNNING {str(running).lower()}", after)

        # Waking the display keeps a manual pause, and re-applying the theme, which empties theme.name
        # and replaces the folder the link points into, neither recreates the surface nor lifts it.
        (state / "theme").mkdir(exist_ok=True)
        (state / "theme/00-living-coast-animated.jpg").touch()
        select("theme/00-living-coast-animated.jpg", True)
        after = len(log_path.read_text())
        subprocess.run(["quickshell", "ipc", "-p", str(config), "call", "tidal", "pause"], check=True, timeout=5)
        wait_for("RUNNING false", after)
        activity.write_text('{"dpmsStatus": false}')
        time.sleep(0.2)
        activity.write_text('{"dpmsStatus": true}')
        shutil.rmtree(state / "theme")
        theme.write_text("")
        time.sleep(0.3)
        (state / "theme").mkdir()
        (state / "theme/00-living-coast-animated.jpg").touch()
        theme.write_text("tidal\n")
        time.sleep(0.3)
        assert not re.search(r"SURFACE|RUNNING true|STATE false", log_path.read_text()[after:]), log_path.read_text()
        subprocess.run(["quickshell", "ipc", "-p", str(config), "call", "tidal", "resume"], check=True, timeout=5)
        wait_for("RUNNING true", after)
        for running in (False, True):
            after = len(log_path.read_text())
            subprocess.run(["quickshell", "ipc", "-p", str(config), "call", "tidal", "toggle"], check=True, timeout=5)
            wait_for(f"RUNNING {str(running).lower()}", after)
        # Another theme ends the process, even through a replaced file; the theme-set hook starts it again.
        replacement = state / "replacement"
        replacement.write_text("another-theme\n")
        replacement.replace(theme)
        assert process.wait(timeout=4) == 0, log_path.read_text()
        qslog.check(log_path.read_text())
    finally:
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=3)
print("ok: colorful/muted/static selections resume the same controller and another theme ends it; lock/DPMS/fullscreen "
      "pause it, waking or re-applying keeps a manual pause, and toggle pauses/resumes", flush=True)

# Check the CLI's wallpaper paths without changing the desktop selection.
installed, theme_folder = output / "data/wheely/themes/tidal", output / "config/omarchy/themes/tidal"
installed.mkdir(parents=True, exist_ok=True)
shutil.copy2(repo / "themes/animated-theme", installed / "tidal")
bin_dir = output / "bin"
bin_dir.mkdir(exist_ok=True)
for name, script in {"quickshell": "exit 0", "omarchy": 'printf "%s\\n" "$@" > "$TIDAL_CLI_LOG"'}.items():
    command = bin_dir / name
    command.write_text("#!/bin/sh\n" + script + "\n")
    command.chmod(0o755)
cli_log = output / "cli.log"
cli_env = dict(os.environ, XDG_CONFIG_HOME=str(output / "config"), XDG_DATA_HOME=str(output / "data"),
               PATH=str(bin_dir) + os.pathsep + os.environ["PATH"], TIDAL_CLI_LOG=str(cli_log))
help_text = subprocess.check_output([str(installed / "tidal"), "help"], env=cli_env, text=True)
assert "animate [colorful|muted]" in help_text
for args, wallpaper in [([], "living"), (["colorful"], "living"), (["muted"], "muted")]:
    subprocess.run([str(installed / "tidal"), "animate", *args], env=cli_env, check=True)
    expected = Path.home() / f".local/state/omarchy/current/theme/backgrounds/00-{wallpaper}-coast-animated.jpg"
    assert cli_log.read_text().splitlines() == ["theme", "bg", "set", str(expected)]
invalid = subprocess.run([str(installed / "tidal"), "animate", "unknown"], env=cli_env, capture_output=True, text=True)
assert invalid.returncode == 1 and "Usage:" in invalid.stderr
print("ok: animate defaults to colorful, accepts muted, and rejects unknown palettes", flush=True)

# Install stages only what runs, so a file dropped from the theme leaves the installed copy too.
source = output / "source"
shutil.rmtree(source, ignore_errors=True)
# What runs goes apart from the theme's folder, which holds only data and is another theme's to replace.
data = ["colors.toml", "shell.toml", "icons.theme", "preview.jpg", "backgrounds/01-shoreline.jpg",
        "fastfetch/config.jsonc", "fastfetch/logo.txt", "fastfetch/scene.txt"]
runtime = ["animated/shell.qml", "animated/tidal.frag.qsb", "animated/noise.frag.qsb"]
for name in data + runtime + ["README.md", "preview.qml", "animated/tidal.frag", "animated/noise.frag", "animated/noise.glsl", "animated/bake-bubbles.py"]:
    (source / name).parent.mkdir(parents=True, exist_ok=True)
    (source / name).write_text(name)
shutil.copy2(repo / "themes/tidal/tidal", source / "tidal")
for shared in ("animated-theme", "animated-theme-hook"):
    shutil.copy2(repo / "themes" / shared, output / shared)
(output / "fastfetch-play").write_text("player")
(theme_folder / "backgrounds").mkdir(parents=True, exist_ok=True)
(theme_folder / "backgrounds/stale.jpg").write_text("removed from the theme")
subprocess.run([str(source / "tidal"), "install"], env=dict(cli_env, HOME=str(output / "home")), check=True, capture_output=True)
for folder, files in ((theme_folder, data), (installed, runtime + ["tidal"])):
    assert sorted(str(p.relative_to(folder)) for p in folder.rglob("*") if p.is_file()) == sorted(files), folder
assert not list((output / "config/omarchy").glob(".tidal-install-*"))
print("ok: install replaces the theme with only its runtime files", flush=True)
