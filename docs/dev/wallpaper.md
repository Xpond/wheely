# Wallpaper depth: internals

Maintainer notes for [wallpaper depth](../wallpaper.md): how it fits into Omarchy's background
plugin, the depth maps, the decisions that were measured, and the traps.

## How it fits together

- `patches/shell/plugins/background/Background.qml` adds one `Loader` to each screen's panel. It
  loads `background/Parallax.qml` (linked as `~/.local/share/wheely/background/`) and hands it the
  panel, the wallpaper shown, and the three items that draw it: the base image, the outgoing frame
  and the incoming one. Parallax.qml reparents them into one item, layered while Wallpaper depth is
  on, so whatever the plugin draws, a still or the reveal between two, reaches `parallax.frag` as one
  texture. Off, the item draws unlayered and nothing is tracked: Omarchy's own wallpaper. The
  plugin's transitions, its decode sizes and the lock's share of them stay as they are. Without the
  file, the Loader fails and the items draw where they were.
- The view, `cam`, is the cursor's offset from the centre plus a glide that each workspace switch
  kicks. A HoverHandler gives the cursor only while it is over the bare desktop: windows and other
  layers take the pointer. Both ease in a FrameAnimation that stops once they settle, so nothing
  draws at rest. Video backgrounds hide the panel; a switch behind one is not kicked.
- The view starts centred as depth turns on and whenever the panel comes back: OWE's intros and
  videos end on the wallpaper as Omarchy draws it, so their last frame and the first of ours match.
- The shader finds, for each pixel, the source whose shifted position lands on it, in four
  fixed-point steps. Content moves by `cam × SHIFT × (depth − FOCUS)`, times the sine of the
  screen position along each axis: the shift across an edge eases to nothing at it, so what lands
  there is always inside the picture. Nothing is zoomed, and at rest the wallpaper is Omarchy's to
  the pixel. With `FOCUS` 0.25 the sky drifts a little against the cursor and the ground moves the
  most. A blurred map keeps the steps converging.
- A map's depth eases in and out over 400 ms, and a new map takes over only once the last one's
  has eased out, so a switch slides the scene from one depth to the other.
- Dust and click specks are drawn in the same pass, from hashes: no textures, nothing per particle.
  Three sheets of motes, at depths 0.45, 0.7 and 0.97, move with `cam` as the scene does and hide
  where the map stands nearer. A light around the cursor shows them: `glow` rises with the
  cursor's travel each frame and fades about a second after it stops. A click's start and seed go
  to `burst0`, the one before to `burst1`, and its 14 specks fly for at most `LIFE`. Over bright
  ground, where pale light cannot show, both are white in a glow of the theme's accent.

## Depth maps

`wheely-depth IMAGE WxH` prints a map for a screen of that size, making it first if needed. The
map is cropped the way the panel shows the wallpaper (scaled to cover, centred, as
`PreserveAspectCrop`), so the shader samples it at the screen's own coordinates and needs no size
uniform. Maps are 960 pixels on the long side, 8-bit grey, near edges dilated and then blurred:
moving, they stretch what lies behind them, not themselves. They are keyed by the file's content
and the screen's aspect, so a theme's copy of a wallpaper finds the original's map, and screens of
one shape share one, made under a lock.

The model runs in `~/.local/share/wheely/depth/venv`. Parallax.qml starts the helper at `nice 19`.
`tests/depth.py` runs it against a stub model whose depth is the picture's brightness.

## The setting and prefetch

Wallpaper depth in wheely settings writes `[wheely] depth = "on"` or `"off"` to shell.toml, which
the shell hands every reader as `Color.shellValues["wheely.depth"]`. Parallax.qml binds its layer,
its hover, its clicks and its request key to it, so turning depth on starts the motion and asks
for the map on screen at once, and turning it off leaves a still wallpaper. Until a map arrives,
the wallpaper moves as one flat layer. Turning it on asks
`wheely-depth installed` first. That imports onnxruntime in the environment, so one a Python
upgrade broke counts as missing. When it is missing, the row asks before `wheely-depth install`
downloads anything. The download runs in the wheel's process, carries on after the wheel
closes, and turns depth on when it ends. As it goes it prints `Downloaded N MB`, from pip's raw
progress (`Progress <bytes> of <size>` for each file over 512 KB) and then the model's own, and the
row shows `↓ N MB`. pip runs uncached, so it always downloads what the row said and leaves nothing
outside the depth folder. `tests/wheel-settings.js` walks each step.

After each map it gets, Parallax.qml runs `wheely-depth prefetch`, unless one is already running,
to map the theme's other stills one at a time under the same lock. A theme switched to while one
runs is prefetched after its next map. Cached stills cost only their hashes: 0.05 s for four 4K
WebPs.

## Decisions

- **No zoom: the shift eases out at the edges.** An 8% zoom left room to move, but Omarchy's
  cover and OWE's intros and videos draw the wallpaper unzoomed: 0-ship-at-sea's intro ends within
  2% RMSE of the still, and 14% of its zoom. Every handover jumped 8%, and growing into the zoom
  afterwards only slowed the jump into a visible zoom. Easing the shift out along a sine needs no
  room, so the wallpaper is never larger or softer than Omarchy's. The cost: the scene moves less
  toward the edges, and stretches there by up to 6% at full lean.
- **int8 model.** On five stock wallpapers, its maps are within 0.3–1.1% of fp32's (mean
  difference) on photos and paintings, and 4.7% on the abstract `0-dot-hands`, where every variant
  guesses. Same speed on CPU, a quarter of the download.
- **A private venv, not Arch's package.** `python-onnxruntime-cpu` pulls in scipy and sympy, about
  300 MB that inference never uses. The venv is 157 MB with its own numpy, so it is the same on
  every system, and needs no root. ImageMagick, which the shell already needs, decodes and writes
  the images, so Pillow is not needed either.
- **Everything pinned.** `config/depth-requirements.txt` pins numpy and onnxruntime by hash. onnxruntime
  also lists protobuf, flatbuffers and packaging, for tools no map uses; without them the maps are the
  same to the pixel. The wheels are for Python 3.14, which `uv`, part of Omarchy, finds on the system
  or downloads into the depth folder once the system has moved on, so a new Python needs no new pins.
  The model's download ends at the model's size, whatever is sent, in a temporary file with a random
  name, and is kept only if its checksum matches.
- **Two threads, none spinning.** By default onnxruntime took every core and spun between steps:
  1.3 s of inference a map. A screen recording of the first-time prefetch, about 20 s of that,
  dropped a frame a second while the wallpaper moved. On two threads it is 2.3 s (3.0 s a map in
  all), and the rest of the machine stays the desktop's.
- **Videos are left to OWE.** OWE decodes and presents video in its own process. Its lock feed can
  bring frames into QML, but copies each one from the GPU to shared memory and back for as long as
  the video shows. The better route is parallax in OWE's own video shader, which already takes
  `uv_offset` and `uv_scale`, with the view sent over its socket: a proposal for omacom/owe.

## Traps

- A released map reads as all far: with `depth.source` cleared, the shader samples zero. Cleared
  at a switch while its depth still showed, it jumped the whole scene in one frame, so the old map
  stays until its depth has eased out.
- The plugin's desktop double-clicks are a MouseArea above the Loader, and no pointer handler under
  it sees a press. So the patch puts the Loader at `z: 1`, and Parallax.qml watches clicks with a
  PointHandler, which only watches: a TapHandler there takes the clicks from the MouseArea.
- In Parallax.qml a bare `Color` was not Commons' singleton: `Color.shellValues` read as undefined.
  So it imports Commons only qualified, and writes `Commons.Color`, as the stock files do.

## Measurements

i7-8700K (12 threads), GTX 1080 Ti, one 1920×1080 screen at 120 Hz. CPU is the share of one thread;
medians of three interleaved 8-second rounds, moving the cursor with `wlrctl` (a `hyprctl` warp
sends no hover). The GPU's power state moves on its own, so its watts vary by a few between rounds.

| state | shell | Hyprland | GPU load | GPU power |
|---|---|---|---|---|
| at rest | 0.0% | 0.0% | 0% | 15 W |
| cursor moving over the bare desktop | 8.4% | 10.2% | 20% | 23 W |
| the same motion over a window | 0.0% | 3.4% | 0% | 18.5 W |

Drawing costs about 8% of a thread in the shell, 7% in Hyprland, a fifth of the GPU at a low clock,
and 4.5 W. It runs while the cursor moves over the desktop and about 2.5 s after each workspace
switch. Switching every 2.5 s measured the same as constant motion.

Depth maps, at `nice 19` on two threads: a new one takes 3.0 s, and its helper peaks at 540 MB
while the model runs; a cached one 0.05 s. Prefetching a theme's 9 stills with none cached took
27 s. A map is about 50 KB on disk. In memory: one screen-sized layer (8 MB at 1080p) and the map.
