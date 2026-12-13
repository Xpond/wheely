# wheely

A radial launcher for [Omarchy](https://omarchy.org). `SUPER+A` puts your bar's panels on a
ring; start typing to search for anything: apps, open windows, keybindings, the Omarchy menu,
themes, fonts and files. It works alongside Omarchy's own menu and Walker, and any agent can
search and launch through it too.

https://github.com/user-attachments/assets/ae1dd625-12f5-46b3-b646-ba1e9c9a67e1

> **Early release.** Made for Omarchy stable (4.5), and its tests also run against rc and edge's
> current packages. Used only with Quickshell 0.3.2.r7, one NVIDIA GPU and one monitor (a second
> screen only as a virtual display), without fingerprint unlock. It patches Omarchy's shell files
> with `sudo`, so `omarchy plugin add` cannot install it. It takes over `SUPER+A` and `SUPER+W`,
> and `Ctrl+Space` while Tidal or Wheelie is the active theme. The lock screen is a work in
> progress. Edge changed Omarchy's lock in r8178, so there wheely keeps Omarchy's own lock,
> without the designs, and says so.

## Features

- **Wheel**: your panels on a ring, and one search for anything. Start with `/` for files,
  `=` to calculate; type `help` for every keybind. [Guide](docs/wheel.md)
- **Files**: a keyboard-driven file browser with previews and a right-click menu.
  [Guide](docs/files.md)
- **Centered panels**: bar panels open centered over a blurred desktop.
  [Guide](docs/centered-panels.md)
- **Lock screen**: six designs, picked in the wheel under Style › Lockscreen Designs.
  [Guide](docs/lockscreen.md)
- **Wallpaper depth**: turned on in wheely settings, the wallpaper leans in 3D as the cursor
  crosses the desktop, lighting the dust around it, and glides with workspace switches.
  [Guide](docs/wallpaper.md)
- **Agents**: any agent can search and launch through the wheel, ranked as you would see it,
  with the `find` and `launch` tools of `wheely-mcp` (`claude mcp add wheely -- wheely-mcp`) or
  the `wheely find` and `wheely launch` commands. In our test, Gemma 4 E4B did 81% of 26 desktop
  tasks this way against 42% with shell commands, in half the time.
  [Guide](docs/wheel.md#from-a-script-or-an-agent)

## Install

Needs `jq`, `python3`, `git`, `hyprctl`, `sudo`, `fd`, `wl-copy`, `gio`, `xdg-open`,
`xdg-mime` and `setsid`. Optional: Pygments (code colours), ImageMagick (image sizes),
`qt6-multimedia` and `qt6-multimedia-ffmpeg` (video previews).

```bash
git clone https://github.com/Xpond/wheely
cd wheely
./install.sh
```

Update with `git pull && ./install.sh`. Keep the checkout where it is, as the install points
to it; run `./revert.sh` before moving or deleting it.

`omarchy update` overwrites the patched files; a hook reapplies the patches automatically and
reports any conflict. What the install changes, and why it needs `sudo`:
[docs/install.md](docs/install.md).

## Uninstall

```bash
./revert.sh
```

Puts back Omarchy's original files and removes the plugins, keybinds, helpers and hook.
Your settings are kept for a reinstall ([what stays](docs/install.md#what-stays-after-revert)).
It also works from a TTY or over SSH.
The themes are installed separately and are [removed separately](docs/install.md#removing-the-themes).

## Themes

Wheely comes with two Omarchy themes with animated wallpapers: [Tidal](themes/tidal/README.md),
a light theme with a moving coast, and [Wheelie](themes/wheelie/README.md), a dark one with a
rider in Omarchy colours holding a wheelie in a building sandstorm. Each installs on its own,
with or without Wheely: `./themes/tidal/tidal install` or `./themes/wheelie/wheelie install`.

## Bugs and contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for what to include in a bug report, and how to work
on wheely.

## License

MIT, see [LICENSE](LICENSE). Files derived from Omarchy are under
[LICENSE.omarchy](LICENSE.omarchy). The fluid animation in the wheel's easter egg is adapted
from hyprglaze's `fluid.frag` shader, under [LICENSE.hyprglaze](plugins/xpo.wheel/LICENSE.hyprglaze).
The theme wallpapers and the rally lock screen's backdrop are AI-generated; each theme's
README and [`lock/rally/README.md`](lock/rally/README.md) name the model.
