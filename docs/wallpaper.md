# Wallpaper depth

With Wallpaper depth on, the desktop wallpaper moves with you in 3D. Over the bare desktop it
leans away from the cursor, near things moving more than far ones, and each workspace switch
glides it toward the direction you went before it settles back. Moving the cursor also lights a
little dust in the air around it, and a click kicks up a few specks. Off, it is Omarchy's own still
wallpaper.

It draws only while it moves, so at rest it costs nothing, and at rest it is exactly the wallpaper
Omarchy draws: never zoomed or softened. It moves less toward the screen's edges, so nothing
outside the picture ever shows, and switching wallpapers slides it from one depth to the next.

## Turning it on

Type `wheely settings` in the wheel and pick **Wallpaper depth**. The first time, the row says what
it will download before anything happens: onnxruntime with numpy (42 MB, from PyPI) and the Depth
Anything V2 Small model (int8, 26 MB, Apache-2.0, from Hugging Face). They take 183 MB in your home
and need no root. `Enter` downloads them, the row counting the MB as they come down, and depth
turns on once they are in. After that the row turns it on and off at once, and keeps the download.

Each wallpaper gets its depth map the first time it shows: a few seconds on two cores at low
priority, kept in `~/.cache/wheely/depth/`. Until it is ready, the wallpaper moves as one flat
layer. The theme's other wallpapers get theirs right after, so cycling through them never waits.

Depth runs on Python 3.14. Once a system update moves on from it, wallpapers with a map keep theirs
and new ones stay flat. Turn depth off and on then: the row offers the download again, with a Python
of its own (35 MB more, 294 MB in all). To delete everything depth downloaded and made:

```bash
wheely-depth remove
```

## Known limits

- Video wallpapers stay still: OWE draws them, outside the shell. Where OWE or Omarchy's
  cover takes over a switch, a view leaning toward the cursor settles back at once.
- An abstract picture has no real depth, so its map is a guess and can bend it oddly.

How it works, and what was measured: [`dev/wallpaper.md`](dev/wallpaper.md).
