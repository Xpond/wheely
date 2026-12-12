#!/usr/bin/env python3
"""GPU captures of the wallpaper in depth: at rest, after a workspace glide and as the panel comes
back from OWE it is the wallpaper exactly as Omarchy draws it, never zoomed; leaning sideways,
its left and right edges hold still; and a switch to another wallpaper eases between their depth
maps instead of jumping.

Run from the desktop: python3 tests/parallax-render.py [/tmp/parallax-render]
Requires Quickshell, ImageMagick and a working Wayland/OpenGL session.
"""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import qslog

repo = Path(__file__).resolve().parents[1]
output = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/parallax-render").resolve()
output.mkdir(parents=True, exist_ok=True)

# The production component and shader, with the shell's services stubbed: no Hyprland, the cursor
# set by the test rather than the real pointer, and wheely-depth replaced by maps made here.
source = (repo / "background/Parallax.qml").read_text()
for old, new in [
    ("import Quickshell.Hyprland\n", ""),
    ("import qs.Commons as Commons\n", ""),
    ("readonly property int workspace: panel ? Hyprland.monitorFor(panel.screen)?.activeWorkspace?.id ?? 0 : 0",
     "property int workspace: 0"),
    ("readonly property real targetX: hover.hovered ? hover.point.position.x / width * 2 - 1 : 0", "property real targetX: 0"),
    ("readonly property real targetY: hover.hovered ? hover.point.position.y / height * 2 - 1 : 0", "property real targetY: 0"),
    ("HoverHandler { id: hover; enabled: root.depthOn }", "HoverHandler { id: hover; enabled: false }"),
    ("PointHandler {\n    enabled: root.depthOn", "PointHandler {\n    enabled: false"),
    ("Commons.Color.accent", '"white"'),
    ('readonly property bool depthOn: Commons.Color.shellValues["wheely.depth"] === "on"', "property bool depthOn: false"),
    ("!Commons.Util.isVideoPath(path)", "true"),
    ('Commons.WatchedFile { id: theme; path: Commons.Color.stateHome + "/omarchy/current/theme.name" }',
     'QtObject { id: theme; property string text: "" }'),
    ('["nice", "-n", "19", "wheely-depth", path, screenSize]', '["printf", "%s", OUTPUT + "/map-" + path + ".png"]'),
    ("Commons.Util.fileUrl(mapWanted)", '"file://" + mapWanted'),
    ("prefetchProc.running = true", "prefetchProc.running = false"),
]:
    source = qslog.patch(source, old, new, exactly=True)
assert "Commons." not in source and "Hyprland." not in source, "a shell service is still in use"
(output / "Parallax.qml").write_text(source.replace("OUTPUT", '"%s"' % output))
shutil.copy(repo / "background/parallax.frag.qsb", output)
# Map a: a near disc in the middle. Map b: far at the top, near at the bottom.
subprocess.run(["magick", "-size", "960x540", "xc:black", "-fill", "white", "-draw", "circle 480,270 480,420",
                "-blur", "0x30", str(output / "map-a.png")], check=True)
subprocess.run(["magick", "-size", "960x540", "gradient:black-white", str(output / "map-b.png")], check=True)

qml = '''import QtQuick
import Quickshell
Window {
  width: 640; height: 360; visible: true; color: "black"
  QtObject { id: panel; property bool visible: true; property var screen: null }
  Image { id: picture; anchors.fill: parent; source: PICTURE; fillMode: Image.PreserveAspectCrop
          asynchronous: false; smooth: true; mipmap: true }
  Parallax { id: view; panel: panel; Component.onCompleted: layers = [picture] }

  function fail(message) { console.error("FAIL " + message); Qt.exit(1) }
  function shot(name, next) {
    view.grabToImage(result => result.saveToFile(OUTPUT + "/" + name + ".png") ? next() : fail("capture " + name))
  }
  Timer { id: later; property var then; onTriggered: then() }
  function after(ms, then) { later.interval = ms; later.then = then; later.restart() }

  // Off; on at rest; settled after a workspace switch; leaning over map a; one frame after a
  // switch to map b, and once it has eased in; then back from OWE.
  Component.onCompleted: after(500, () => shot("omarchy", () => {
    view.depthOn = true
    after(500, () => shot("rest", () => {
      view.workspace = 1; view.workspace = 2
      after(3200, () => {
        if (!view.settled) return fail("the glide did not settle")
        shot("settled", () => {
          view.path = "a"; view.targetX = -1
          after(2500, () => {
            if (!view.settled || view.depthMix !== 1) return fail("did not lean over map a")
            shot("leaning", () => {
              view.path = "b"
              shot("switched", () => after(2000, () => {
                if (view.depthMix !== 1) return fail("map b did not ease in: " + [view.depthMix, view.mapShown, view.mapWanted])
                shot("map-b", () => {
                  panel.visible = false
                  after(300, () => {
                    panel.visible = true
                    if (view.lookX !== 0 || view.glide !== 0) return fail("the view did not start over")
                    shot("returned", () => { console.log("PASS captures"); Qt.quit() })
                  })
                })
              }))
            })
          })
        })
      })
    }))
  }))
}
'''.replace("PICTURE", '"file://%s"' % (repo / "lock/rally/neon-city.jpg")).replace("OUTPUT", '"%s"' % output)
(output / "shell.qml").write_text(qml)
env = dict(os.environ, QT_QPA_PLATFORM="wayland", QT_QPA_PLATFORMTHEME="generic",
           QT_QUICK_BACKEND="rhi", QSG_RHI_BACKEND="opengl")
with (output / "render.log").open("w") as log:
    result = subprocess.run(["timeout", "40s", "quickshell", "--no-color", "-p", str(output / "shell.qml")],
                            env=env, stdout=log, stderr=log, timeout=43)
log = (output / "render.log").read_text()
assert result.returncode == 0 and "PASS captures" in log, log
qslog.check(log)


def compare(a, b, *ops, metric="RMSE"):
    """How far apart two captures are, 0-1, after ops on both."""
    command = ["magick", str(output / f"{a}.png"), str(output / f"{b}.png"), *ops,
               "-metric", metric, "-compare", "-format", "%[distortion]", "info:"]
    return float(subprocess.run(command, capture_output=True, text=True, check=True).stdout)


def rmse(a, b):
    """At a quarter size, where the GPU's and ImageMagick's resampling of fine detail agree."""
    return compare(a, b, "-resize", "25%")


for name in ["rest", "settled"]:
    diff = rmse(name, "omarchy")
    assert diff < 0.001, f"{name} is not the wallpaper as Omarchy draws it: {diff}"
    print(f"ok: {name} is Omarchy's frame ({diff:.4f})")
# The largest difference in the two outermost columns at the left and the right.
held = max(compare("leaning", "omarchy", "-gravity", side, "-crop", "2x+0+0", "+repage", metric="PAE")
           for side in ("West", "East"))
moved = rmse("leaning", "omarchy")
assert moved > 0.02 and round(held * 255) <= 3, f"leaning moved {moved}, its sides by up to {held * 255:.0f}/255"
print(f"ok: leaning moves the scene ({moved:.4f}) and its sides hold (within {held * 255:.0f}/255)")
jump, eased = rmse("switched", "leaning"), rmse("map-b", "leaning")
assert jump < eased / 5, f"a switch jumped the scene {jump}, against {eased} once the new map eased in"
print(f"ok: a switch does not jump the scene ({jump:.4f}, against {eased:.4f} once its map eased in)")
back = rmse("returned", "omarchy")
assert back < moved / 4, f"back from OWE the view is not Omarchy's frame: {back}, leaning {moved}"
print(f"ok: back from OWE it starts from Omarchy's frame ({back:.4f})")
