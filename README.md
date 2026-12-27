# wheely

Stop remembering where things are. Wheely is a radial launcher for [Omarchy](https://omarchy.org):
one key puts your bar's panels on a ring; start typing to search for anything: apps, open windows,
keybindings, the Omarchy menu, themes, fonts and files. It works alongside Omarchy's own menu and
Walker, and any agent can search and launch through it too.

```bash
omarchy plugin add https://github.com/Xpond/wheely --enable
```

Then press `SUPER+Z` and type `help`. No `sudo`, and nothing of Omarchy's is changed.

https://github.com/user-attachments/assets/5cb1ead5-6387-4ee4-a0d2-a74311da6d23

> **Early release.** Made for Omarchy stable (4.6.2 or newer), and its tests also run against rc and edge's
> current packages. Used only with Quickshell 0.3.2.r7, one NVIDIA GPU and one monitor (a second
> screen only as a virtual display), without fingerprint unlock.

## Features

- **Wheel**: your panels on a ring, and one search for anything. Start with `/` for files,
  `=` to calculate; type `help` for every keybind. [Guide](docs/wheel.md)
- **Files**: a keyboard-driven file browser with previews and a right-click menu.
  [Guide](docs/files.md)
- **Agents**: any agent can search and launch through the wheel, ranked as you would see it,
  with the `find` and `launch` tools of `wheely-mcp` or the `wheely find` and `wheely launch`
  commands. [Guide](docs/wheel.md#from-a-script-or-an-agent)

The [full install](#the-full-install) adds:

- **Centered panels**: bar panels open centered over a blurred desktop, and `Backspace` in one
  goes back to the wheel. [Guide](docs/centered-panels.md)
- **Lock screen**: six designs, picked in the wheel under Style › Lockscreen Designs.
  [Guide](docs/lockscreen.md)
- **Wallpaper depth**: turned on in wheely settings, the wallpaper leans in 3D as the cursor
  crosses the desktop, lighting the dust around it, and glides with workspace switches.
  [Guide](docs/wallpaper.md)

## The plugin

`SUPER+Z` is free in Omarchy; if you use it, the wheel takes it over until you pick another key: type
`wheely settings` in the wheel. Update it with `omarchy plugin update wheely`, then
`omarchy restart shell`. `omarchy plugin remove wheely` removes it. The full install already includes it,
so don't add both.

Omarchy clones the whole repository, so adding it downloads about 54 MB and takes 107 MB on disk. The
plugin itself is 0.6 MB of that; most of the rest is images for the [themes](#themes), which it does
not use.

## The full install

It patches Omarchy's shell files and copies in its lock screen with `sudo`, and takes over `SUPER+A`
and `SUPER+W`, and `Ctrl+Space` while Tidal or Wheelie is the active theme. The lock screen is a work
in progress. Edge changed Omarchy's lock in r8178, so there wheely keeps Omarchy's own lock, without
the designs, and says so.

If you added the plugin, run its installer:

```bash
~/.config/omarchy/plugins/wheely/install.sh
```

That moves the plugin's checkout to `~/.local/share/wheely/checkout` and installs from there.
Otherwise clone it yourself.

Needs `jq`, `python3`, `git`, `hyprctl`, `sudo`, `fd`, `wl-copy`, `gio`, `xdg-open`,
`xdg-mime` and `setsid`. Optional: Pygments (code colours), ImageMagick (image sizes),
`qt6-multimedia` and `qt6-multimedia-ffmpeg` (video previews).

```bash
git clone https://github.com/Xpond/wheely
cd wheely
./install.sh
```

`./install.sh --agent-skill` also links a skill into your agents' skills folders, which teaches them
[`wheely find` and `wheely launch`](docs/wheel.md#from-a-script-or-an-agent).

Update with `git pull && ./install.sh`. Keep the checkout where it is, as the install points
to it; run `./revert.sh` before moving or deleting it.

`omarchy update` overwrites the patched files; a hook reapplies the patches automatically and
reports any conflict. What the install changes, and why it needs `sudo`:
[docs/install.md](docs/install.md).

### Uninstall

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
with or without Wheely. Adding the plugin downloads both but installs neither; for that, run:

```bash
~/.config/omarchy/plugins/wheely/themes/tidal/tidal install
~/.config/omarchy/plugins/wheely/themes/wheelie/wheelie install
```

They stay if you remove the plugin. From a clone, it is `./themes/tidal/tidal install` or
`./themes/wheelie/wheelie install`.

## Bugs and contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for what to include in a bug report, and how to work
on wheely.

## License

MIT, see [LICENSE](LICENSE). Files derived from Omarchy are under
[LICENSE.omarchy](LICENSE.omarchy). The fluid animation in the wheel's easter egg is adapted
from hyprglaze's `fluid.frag` shader, under [LICENSE.hyprglaze](plugins/xpo.wheel/LICENSE.hyprglaze).
The theme wallpapers and the rally lock screen's backdrop are AI-generated; each theme's
README and [`lock/rally/README.md`](lock/rally/README.md) name the model.
