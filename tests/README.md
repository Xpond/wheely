# Tests

Run `./tests/all.sh` before release from an Omarchy Wayland desktop. It rebuilds every
shader into a temporary directory and fails if a compiled file differs from the tracked
one (so another `qsb` cannot dirty the checkout; `QSB_OUT=dir scripts/build-shaders.sh`
does the same by hand), runs all existing checks, stops on the first failure, and removes
its temporary render outputs. It needs Node.js, Python 3 with Pygments, Quickshell, Qt's
`qsb` and `qmltestrunner` (`/usr/lib/qt6/bin`), ImageMagick, `lua`, `bsdtar`, `fd`, `git`,
and the normal Omarchy tools. GPU checks open temporary preview windows.

`scripts/test-channels.sh [stable] [rc] [edge]` tests the other channels without switching
to them: it unpacks each channel's `omarchy` and `omarchy-settings` packages (the `-dev` ones
on edge) into `~/.cache/wheely/channels/`, again only when a channel's version changes,
checks that every shell patch applies to them, and runs each test that reads `OMARCHY_PATH`
against them. The rest of the suite does not read Omarchy's files, so `all.sh` covers it once.

For focused checks, run these entry points from the repository root:

| Command | Coverage and layout |
| --- | --- |
| `node tests/check.js` | 30 JavaScript logic suites: file operations and ordering, wheel menus/search/calculator/bindings/conditions/input/settings/file rows, shell panels, lock lifecycle/designs, mycelium, sky and trails. Every suite runs and each failure is reported. Four need an installed Omarchy: `wheel-settings.js` reads the shell's `Commons`, `wheel-folders.js` runs `fd`, `shell-panels.js` the `omarchy` CLI, and `scene.js` `qsb`. |
| `node tests/wheel-live.js` | Wheel invariants against this machine's installed Omarchy menu and keybindings, including the search score over `search-queries.json` (`search-gate.js`) and that every synonym still names a word Omarchy uses; requires a running desktop session. `scripts/search-audit.js` adds queries for new rows. |
| `python3 tests/runtime.py` | Offscreen QML behavior, after compiling each plugin whole, which needs a Wayland session. Calls `plugin_shell.py`, `stock_shell.py`, `wheel_refresh.py`, `wheel_scans.py`, `wheel_menu.py`, `file_runtime.py` (including `file_edits.py`), `files_info.py`, `files_model.py`, `files_lifecycle.py`, `files_video.py`, `files_git_runtime.py`, and `wheel_settings.py`. |
| `python3 tests/install.py` | Install/revert, package updates and failure recovery using temporary paths. `install_fixture.py` supplies the isolated system and command stubs. |
| `python3 tests/files-preview.py` | Offscreen Files previews: plain and highlighted text keep the same layout, with Pygments. |
| `python3 tests/wheel-manual-fit.py [dir]` | Offscreen renders of the manual sheet at 1080p, 1440p and in a pinned window: whole on screen and not shrunk past readable. A directory keeps the captures. |
| `python3 tests/files-markdown.py` | Native Wayland/threaded OpenGL: Markdown scrolling, incremental layout, resize, editing/code transitions, rendered frames and viewport-sized layers using the Files and Wheel dev docs, long enough to reproduce the crash. |
| `python3 tests/lock-process.py` | The lock worker against a simulated compositor and authentication: locking, status, designs, wake and fallback. |
| `python3 tests/mycelium-render.py`, `python3 tests/meadow-render.py` | Offscreen renders of those two designs, checked pixel by pixel; `lock-render.py` renders every design natively. |
| `python3 tests/desktop.py` | Hyprland setup by `scripts/user-config.py`: personal edits survive install/revert, interrupted or rejected installs roll back, and the shipped Lua (run through `desktop.lua`) binds the saved wheel key, and the wallpaper pause key only while an animated theme is active. `install.py` reuses its `verify`, and `install_fixture.py` its `prepare`. |
| `python3 tests/parallax-render.py [dir]` | Native renders of the wallpaper in depth: at rest, after a workspace glide and back from OWE it is the wallpaper exactly as Omarchy draws it; leaning, its sides hold still; a switch eases between depth maps without jumping. A directory keeps the captures. |
| `python3 tests/depth.py` | `wheely-depth` against a stub model whose depth is the picture's brightness: no model leaves the wallpaper flat, and a map is cropped as the screen shows the wallpaper, the right way up, made once per screen shape and found again by content; the theme's stills are prefetched once; maps outlive a Python upgrade; the model's download is cut at its size and checked; `remove` deletes it all. Needs numpy. |
| `python3 tests/wheely-mcp.py` | `wheely-mcp` answers the MCP handshake, lists `find` and `launch`, passes each argument whole to the wheel, finds only once the wheel has re-checked its toggles, and makes a launch that ran nothing an error. |
| `python3 tests/shell-launch.py` | The managed launcher preserves upstream supervision, arguments and exit status, and gives explicit allocator settings precedence over its defaults. |

Each JavaScript suite can also run alone, for example
`node tests/wheel-ring.js`. `qml.js` and `wheel-source.js` contain shared
source-loading helpers, and `qslog.py` the Quickshell log gate, source patching
and IPC polling the Python suites share; the Python modules listed above are called
by their entry points, rather than run separately.

The release command also runs `open-path.py` and `wheelie-install.py` in temporary
directories. Additional checks and their dependencies are documented with the features:

- [Wheel](../docs/wheel.md)
- [Files](../docs/files.md)
- [Shell panels](../docs/centered-panels.md)
- [Lock screen](../docs/lockscreen.md)
- [Tidal theme](../themes/tidal/README.md): `python3 tests/tidal.py` checks the palette,
  Omarchy app templates, both animated palettes, continuity, and the collection gallery, then calls
  `tidal-lifecycle.py` for colorful/muted/static switching, exiting for another theme,
  lock/DPMS/fullscreen pausing, manual pause/resume/toggle, theme re-apply, CLI selection, and
  installing only the runtime files;
  `python3 tests/tidal-geometry.py` checks cached geometry after resizing and at fractional scale.
- [Wheelie theme](../themes/wheelie/README.md):
  `python3 tests/wheelie-clock.py` checks animation cadence, 20 Hz storm steps,
  no frames while paused, and that a backward system clock cannot rewind the scene.
  `python3 tests/wheelie-lifecycle.py` checks pause/resume/toggle, lock/DPMS/fullscreen
  gating, static-background round trips, switching between the original and daylight posters,
  re-applying the theme, and exiting for another theme.
  `python3 tests/wheelie-dust.py` checks visible GPU dust, paused pixels, continuous
  resume, clock rollover with the spray, and the spray's order under the ambient dust;
  `QSG_RHI_BACKEND=vulkan` uses a temporary Wayland background window because Qt's
  offscreen platform cannot initialize Vulkan.
  `python3 tests/wheelie-install.py` checks staged installation and that failed copies
  leave the installed theme untouched, with temporary paths and command stubs; it needs
  no graphics session. It also checks the fastfetch link and aliases, that a user's own fastfetch
  config stays, and that the last theme removed takes `wheely-fetch`, the aliases and the link along.
- `python3 tests/fastfetch-play.py` plays a tiny scene through `wheely-fetch` on a
  pseudo-terminal with fastfetch stubbed, and checks plain fastfetch for arguments, pipes,
  terminals too short for the output, themes without a scene and a fastfetch config of the user's own.
- `python3 tests/wallpaper-toggle.py` checks that the shared pause shortcut routes
  to the active Tidal or Wheelie CLI and leaves other or missing themes alone.
- `python3 tests/theme-dpr.py` checks that both wallpapers size their textures from the
  window's true ratio at fractional scale, and that each display decodes its own Wheelie
  images, which the scene frees once uploaded; it opens a temporary Wayland window.

`files-markdown.py`, `lock-render.py`, `parallax-render.py`, `tidal.py`, and `tidal-geometry.py` use
native Wayland windows; the other rendering suites default to offscreen fixtures. `lock-process.py`
simulates the compositor and authentication.

`files-markdown.py` disables crash handling and core dumps in its temporary process.
Set `WHEELY_MARKDOWN_PREVIEW=/path/to/FilesPreview.qml` to test an older preview as a
negative control; the original preview crashes in this test on the affected Qt 6.12 stack.
