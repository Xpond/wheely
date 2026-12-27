# Installing and reverting

What the plugin and the full install change, how updates are handled, and why the full install needs
`sudo`.

## As a plugin

`omarchy plugin add https://github.com/Xpond/wheely --enable` puts this repository, about 107 MB with its
history, in `~/.config/omarchy/plugins/wheely` and a line for it in `~/.config/omarchy/shell.json`.
Everything it needs comes with Omarchy, except the optional packages in the [README](../README.md).

It writes nothing to your Hyprland config. The wheel gives the running Hyprland its key, `SUPER+Z` or the
one you saved, and again after each reload, replacing what was on that key. It turns on Hyprland's blur
the same way, for its own backdrop only, unless you turned Omarchy's animations off. After
`omarchy plugin remove wheely` the key and the blur are as they were from the next `hyprctl reload` or login.

On Omarchy's own shell it goes without what needs a patch: centered panels, going
back from a panel with `Backspace`, `SUPER+W` closing the wheel, the lock screen's designs and the
wallpaper's depth. Qt decodes video previews on the GPU there, which is slow to start on NVIDIA, so a
video shows its first frame and plays once you rest on it, or on `Space`. It can stay on that frame for a
codec the GPU lacks.

`omarchy plugin update wheely` updates it. The shell keeps running the old code until
`omarchy restart shell`.

Its `install.sh` upgrades it to the full install below. The checkout moves to
`~/.local/share/wheely/checkout` first, since `omarchy plugin remove` would delete it along with
everything the install points to. The key becomes `SUPER+A`, unless you saved one.

## The full install: tested setup

Made for Omarchy stable (4.6.2); `scripts/test-channels.sh` also runs the tests against rc and edge's
current packages. Used only with Quickshell 0.3.2.r7, on one NVIDIA GPU and one monitor, without
fingerprint unlock; a second screen only as a virtual display, at a different scale. Before
4.6.2 and on edge, whose lock differs, wheely keeps Omarchy's own lock. The installer refuses an Omarchy
older than 4.5.0rc3 and does not check Quickshell.

It takes over `SUPER+A` and `SUPER+W`, and `Ctrl+Space` while one of its animated themes is
active.

## What install changes

Run from your Omarchy session, `install.sh`:

- links `plugins/` into `~/.config/omarchy/plugins/` and registers them in
  `~/.config/omarchy/shell.json`
- appends a marked block (keybinds, layer rules, blur) to `~/.config/hypr/hyprland.lua`
- links eight helpers and a shell-launch wrapper directory into `~/.local/bin`
- links the wallpaper parallax in `background/` into `~/.local/share/wheely/`
- copies the lock screen's worker and designs, `lock-session/` and `lock/`, to `/usr/local/share/wheely`
- patches nine shell files
- installs a post-update hook, and restarts the shell
- with `--agent-skill` only, links the `wheely` skill into your agents' skills folders, so they can
  [search and launch through the wheel](wheel.md#from-a-script-or-an-agent)

A file or folder of your own where a plugin's link goes stops it, and nothing stays changed.
Rerunning is safe, and `git pull && ./install.sh` updates it. Keep the checkout where it is:
the hook, plugins and helpers point to it. Run `./revert.sh` before moving or deleting it.
If it goes missing anyway, the lock screen still works.

The shell-launch wrapper delegates to Omarchy's own launcher with jemalloc background
purging enabled and a one-second decay time. This returns freed search pages while
the shell is idle. Existing `MALLOC_CONF` options take precedence; the setting applies
to the shell's process environment, not the whole desktop. It also turns transparent huge pages
off except where a program asks for them (kernel 6.18+), about 100 MiB less resident memory;
apps the shell launches inherit this. Its dedicated directory
precedes Omarchy on the compositor's command path without reordering other commands. Revert removes the wrapper and managed path configuration.

Video previews need `qt6-multimedia` and `qt6-multimedia-ffmpeg`
(`sudo pacman -S --needed qt6-multimedia qt6-multimedia-ffmpeg`). The fullsize button opens
native mpv, which Omarchy includes.

## Why sudo

The nine patched files live in `/usr/share/omarchy/shell`, owned by the Omarchy package, and the
lock screen's copy in `/usr/local/share/wheely`. Writing them (install) and restoring or removing
them (revert) are the only `sudo` calls, and each runs only when a file actually needs changing.
Everything else stays in your home directory.
The `shell.qml` patch sets two environment variables for the whole shell: a threaded render loop,
and software decoding for video previews.

The lock screen is copied because it takes your password. Like Omarchy's own, the worker and the
designs around the password field are files only root can write, so a change in this checkout reaches
them only when `install.sh` runs.

## Omarchy updates

Because the package owns the patched files, `omarchy update` overwrites them. The hook then
reruns `install.sh`, which merges the patches onto the new version; a conflict leaves the
shipped file as it is and is reported, on the desktop too when `notify-send` is available.
The lock screen's two files are never merged: when an update changes either, both stay
Omarchy's own until wheely is updated for it (`git pull && ./install.sh`).

## Revert

`./revert.sh` removes the hook, plugins, Hyprland block and helper links, puts back Omarchy's
original shell files, and removes the lock screen's copy and the wallpaper parallax, forgets the
chosen design and deletes the depth model and maps after a successful restore, then restarts the
shell. It also works from a TTY or over SSH when the desktop will not start.

Originals are checked against pacman's checksums before they are written, and a shell file
changed outside this project is left untouched and reported. If restoring fails, revert says
so and never restarts the shell into a lock screen whose two files do not match.

## What stays after revert

Your settings stay, so a reinstall starts where you left off:

- `wheel.json`, `wheel-blur`, `wheel-shortcut` and `wallpaper-pause-shortcut` in
  `~/.config/omarchy/`
- your picks in `~/.local/state/omarchy/wheel-uses.json`
- `[wheely] panels` and `[menu] scrim-alpha` in `~/.config/omarchy/shell.toml`. Omarchy's own
  menus keep using `scrim-alpha`, so delete that line to get the theme's back.

The checkout stays too. One that began as the plugin is `~/.local/share/wheely/checkout`, about 107 MB:
delete it when you are done with it, or before running the `install.sh` of a plugin you added again.

## Removing the themes

`revert.sh` leaves Tidal and Wheelie. To remove one, switch to another theme first:

```bash
omarchy theme set tokyo-night
omarchy theme remove tidal    # or wheelie
```

That deletes the theme's folder. Its two hooks then remove themselves and the animation in
`~/.local/share/wheely/themes/`, one at the next theme change and the other at the next boot.
The last of the two to go also removes `wheely-fetch`, its `fastfetch` aliases and the fastfetch config link.
