# Wallpaper depth

The desktop wallpaper moves with you. Over the bare desktop it leans away from the cursor,
and each workspace switch glides it toward the direction you went before it settles back.
With depth on, near things move more than far ones, so a landscape reads in 3D; without it,
the wallpaper moves as one flat layer.

It draws only while it moves, so at rest it costs nothing. Every wallpaper is shown 8% larger
than before, which leaves it room to move.

## Depth

Depth is off until you turn it on: type `wheely settings` in the wheel and pick **Wallpaper
depth**. The first time, the row says what it will download before anything happens:
onnxruntime (27 MB, from PyPI) and the Depth Anything V2 Small model (int8, 25 MB, Apache-2.0,
from Hugging Face). They take 118 MB in your home and need no root. `Enter` downloads them, and
the row says Downloading until depth turns on. After that the row turns depth on and off at once,
and keeps the download.

Each wallpaper gets its depth map the first time it shows: a few seconds of CPU at low priority,
kept in `~/.cache/wheely/depth/`. The theme's other wallpapers get theirs right after, so cycling
through them never waits. If depth stops after a system update has upgraded Python, turn it off
and on: the row offers the download again and rebuilds what the upgrade broke. To delete
everything depth downloaded and made:

```bash
wheely-depth remove
```

## Known limits

- Video and GIF wallpapers stay still: OWE draws them, outside the shell. Switching to or from
  one, the picture jumps 8% in size where OWE takes over or hands back, as OWE draws its still
  unzoomed.
- The motion has no off switch yet; `./revert.sh` puts back Omarchy's wallpaper.
- An abstract picture has no real depth, so its map is a guess and can bend it oddly.
- The zoom makes a wallpaper slightly softer than Omarchy draws it.

How it works, and what was measured: [`dev/wallpaper.md`](dev/wallpaper.md).
