# Contributing

## Reporting a bug

Report a security problem privately instead: see [SECURITY.md](SECURITY.md).

Open an [issue](https://github.com/Xpond/wheely/issues) with what you did, what happened,
your GPU, and the output of:

```bash
omarchy-version
quickshell log -p "$OMARCHY_PATH/shell" -t 50
# The lock screen runs in its own process:
quickshell log -p /usr/local/share/wheely/lock-session -t 50
```

## Working on it

The full install patches Omarchy's packaged shell, so most of it can only be exercised on an
Omarchy desktop. `install.sh` links `plugins/` from your checkout, so edits there are the ones the
shell runs; `patches/shell/`, `lock/` and `lock-session/` are copied in, so rerun it after editing
them. `scripts/preview-lock.sh` shows a lock design without installing it.
What the checks cover, what they need and how to run them is in
[`tests/README.md`](tests/README.md); `./tests/all.sh` is what a release runs.

- The user docs are `docs/*.md`; maintenance notes, measurements and the traps that cost a
  debugging round live in `docs/dev/`.
- The repository is also a plugin: `omarchy plugin add` clones `main` as it is, so `main` must always work, on
  Omarchy's own shell too, and hold no links. A release sets `version` in the root `manifest.json`.
- `patches/orig/` holds the stock Omarchy shell files a patch was made against, and
  `patches/shell/` the patched ones. Keep a patch to its feature: every unrelated line makes
  the next Omarchy release harder to rebase onto.
- Shaders are committed both as GLSL and as `.qsb`; rebuild with `scripts/build-shaders.sh`
  after editing one.
- Wallpapers and art are AI-generated and shipped at 4K, JPEG quality 90 for photos; keep new ones in
  the same range so the repository stays small to clone. The screenshots in `docs/images/`
  are WebP at 1920×1080, quality 85.
