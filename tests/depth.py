#!/usr/bin/env python3
"""wheely-depth with a stub model whose depth is the picture's brightness: no model, no map;
maps cropped as the screen shows the wallpaper, made once and found again by content; the theme's
stills prefetched. The model's own download is checked against a file standing in for it."""
import hashlib
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile

source = Path(__file__).resolve().parents[1]

with tempfile.TemporaryDirectory(prefix="wheely-depth-") as temporary:
    home = Path(temporary)
    env = {**os.environ, "HOME": str(home)}
    data = home / ".local/share/wheely/depth"

    def run(*args):
        return subprocess.run([source / "bin/wheely-depth", *map(str, args)], env=env, capture_output=True, text=True)

    def runs():
        return len((home / "runs").read_text().splitlines()) if (home / "runs").exists() else 0

    def size(image):
        return subprocess.run(["magick", "identify", "-format", "%wx%h", image], check=True, capture_output=True, text=True).stdout

    def mean(image, crop):
        return float(subprocess.run(["magick", image, "-crop", crop, "+repage", "-format", "%[fx:mean]", "info:"],
                                    check=True, capture_output=True, text=True).stdout)

    # Wider than the screen, dark on the left half, bright on the right.
    wide = home / "wide.png"
    subprocess.run(["magick", "-size", "200x100", "xc:black", "-size", "200x100", "xc:white", "+append", wide], check=True)
    result = run(wide, "1920x1080")
    assert result.returncode == 2 and not result.stdout, result
    assert run("installed").returncode == 1
    print("ok: without the model it exits 2, and the wallpaper stays flat")

    subprocess.run(["python3", "-m", "venv", "--system-site-packages", "--without-pip", data / "venv"], check=True)
    packages = subprocess.run([data / "venv/bin/python", "-c", "import sysconfig; print(sysconfig.get_paths()['purelib'])"],
                              check=True, capture_output=True, text=True).stdout.strip()
    (Path(packages) / "onnxruntime").mkdir()
    (Path(packages) / "onnxruntime/__init__.py").write_text('''
from pathlib import Path

class SessionOptions:
    intra_op_num_threads = 0
    spinning = "1"

    def add_session_config_entry(self, key, value):
        if key == "session.intra_op.allow_spinning":
            self.spinning = value

class InferenceSession:
    def __init__(self, model, options, providers):
        open(model).close()
        self.options = options

    def get_inputs(self):
        return [type("Input", (), {"name": "pixel_values"})]

    def run(self, outputs, feed):
        with open(Path.home() / "runs", "a") as runs:
            runs.write(f"{self.options.intra_op_num_threads} threads, spinning {self.options.spinning}\\n")
        return [feed["pixel_values"].mean(axis=1)]
''')
    (data / "depth-anything-v2-small-int8.onnx").touch()
    assert run("installed").returncode == 0

    result = run(wide, "1920x1080")
    assert result.returncode == 0, result.stderr
    landscape = Path(result.stdout.strip())
    assert size(landscape) == "960x540"
    # Cropped about the centre, the split stays in the middle: the map is dark left, bright right.
    assert mean(landscape, "25%x100%+0+0") < 0.2 and mean(landscape, "25%x100%+720+0") > 0.8
    print("ok: a map is cropped about the centre, as the screen shows the wallpaper")
    assert (home / "runs").read_text() == "2 threads, spinning 0\n"
    print("ok: the model runs on two threads, none spinning, and leaves the rest of the machine to the desktop")

    copy = home / "copy.png"
    shutil.copy(wide, copy)
    assert run(wide, "1920x1080").stdout.strip() == str(landscape) and run(copy, "1920x1080").stdout.strip() == str(landscape)
    assert runs() == 1
    print("ok: a map is made once and found again by content")

    # Taller than a portrait screen: dark above, bright below.
    tall = home / "tall.png"
    subprocess.run(["magick", "-size", "100x200", "xc:black", "-size", "100x200", "xc:white", "-append", tall], check=True)
    portrait = Path(run(tall, "1080x1920").stdout.strip())
    assert portrait != landscape and runs() == 2
    assert size(portrait) == "540x960"
    assert mean(portrait, "100%x25%+0+0") < 0.2 and mean(portrait, "100%x25%+0+720") > 0.8
    print("ok: a screen of another shape gets its own map, the right way up")

    # A photo tagged to be shown turned (EXIF orientation 6): Qt draws its pixels as stored, and so does its map.
    tagged = home / "tagged.jpg"
    subprocess.run(["magick", wide, tagged], check=True)
    exif = b"Exif\0\0MM\0*" + struct.pack(">IHHHIHHI", 8, 1, 0x0112, 3, 1, 6, 0, 0)
    jpeg = tagged.read_bytes()
    tagged.write_bytes(jpeg[:2] + b"\xff\xe1" + struct.pack(">H", len(exif) + 2) + exif + jpeg[2:])
    assert subprocess.run(["magick", "identify", "-format", "%[orientation]", tagged],
                          check=True, capture_output=True, text=True).stdout == "RightTop"
    unturned = Path(run(tagged, "1920x1080").stdout.strip())
    assert mean(unturned, "25%x100%+0+0") < 0.2 and mean(unturned, "25%x100%+720+0") > 0.8
    print("ok: a photo tagged to turn is mapped as Qt draws it, unturned")

    # A theme's stills, a GIF and a BMP among them, beside its loops of video, get their maps ahead of being shown.
    theme = home / ".local/state/omarchy/current/theme/backgrounds"
    (theme / "loops").mkdir(parents=True)
    for name, colours in [("1-dawn.png", "gradient:red-blue"), ("2-dusk.jpg", "gradient:green-white"),
                          ("3-glow.gif", "gradient:blue-black"), ("4-noon.bmp", "gradient:white-yellow")]:
        subprocess.run(["magick", "-size", "64x36", colours, theme / name], check=True)
    (theme / "5-loop.mp4").write_bytes(b"not a still")
    made = runs()
    for _ in range(2):
        assert run("prefetch", "1920x1080").returncode == 0 and runs() == made + 4
    print("ok: prefetch maps each of the theme's stills, once")

    # The system's Python moves on, and the environment's link to it with nothing behind it.
    python = data / "venv/bin/python"
    python.unlink()
    python.symlink_to("/usr/bin/python-gone")
    assert run("installed").returncode == 1
    assert run(wide, "1920x1080").stdout.strip() == str(landscape) and run(wide, "1080x1920").returncode == 1
    python.unlink()
    python.symlink_to("python3")
    print("ok: a Python upgrade keeps the maps already made, and the setting offers the download again")

    # The model's download: cut at the model's size, checked, and never written through a link left waiting for it.
    model, served, linked = data / "depth-anything-v2-small-int8.onnx", home / "served", home / "linked"
    model.unlink()
    linked.touch()
    (data / f"{model.name}.part").symlink_to(linked)
    script = (source / "bin/wheely-depth").read_text()
    for name, value in [("MODEL_URL", served.as_uri()), ("MODEL_SIZE", 100_000),
                        ("MODEL_SHA256", hashlib.sha256(bytes(100_000)).hexdigest())]:
        script, count = re.subn(rf"^{name} = .*", f"{name} = {value!r}", script, flags=re.M)
        assert count == 1, name
    trial = home / "wheely-depth"
    trial.write_text(script)
    before = sorted(data.iterdir())
    for content, fits in [(b"\1" * 100_000, False), (bytes(99_999), False), (bytes(300_000), True)]:
        served.write_bytes(content)
        result = subprocess.run(["python3", trial, "install"], env=env, capture_output=True, text=True)
        assert (result.returncode == 0) == fits, result
        assert fits or "did not match" in result.stderr and sorted(data.iterdir()) == before, result
    assert model.read_bytes() == bytes(100_000) and not linked.read_bytes()
    print("ok: a model of another content or size is deleted, and one sent on without end is cut at its size")

    result = run("remove")
    assert result.returncode == 0 and not data.exists() and not (home / ".cache/wheely/depth").exists(), result
    assert run(wide, "1920x1080").returncode == 2 and run("prefetch", "1920x1080").returncode == 2
    print("ok: remove deletes the model and its maps")
