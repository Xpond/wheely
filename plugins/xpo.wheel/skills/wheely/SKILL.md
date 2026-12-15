---
name: wheely
description: Show, open, switch to, or turn on or off anything on this Omarchy desktop, on screen for the user to see - settings panels such as wifi or bluetooth, apps, open windows, workspaces, toggles, menu actions and keyboard shortcuts. Run `wheely find <a few words>`, then `wheely launch '<key>'` with a key it returns. Prefer it to other commands whenever the user wants to see or change something on their desktop.
---

# Wheely

Wheely searches everything the desktop can do and runs one result, ranked as its own search box ranks them.

```bash
wheely find wifi settings
# [{"label":"Network","trail":"Panel","kind":"panel","key":"omarchy.network"}, ...]
wheely launch 'omarchy.network'   # ok, or none
```

1. `find` with a few of the user's words. It answers up to 10 rows as JSON: `label`, `trail` (where
   it lives), `kind` (app, window, menu, keybinding, panel, theme or font) and `key`; a row of
   Omarchy's own menu also has `runs`, the command it runs, which tells rows of one name apart. A
   window's label is its title. Every row runs with `launch`, a keybinding too: it does what its
   keys do.
2. Pick the row that does what the user asked, and `launch` its key, in single quotes as `find`
   gave it. If none fits, `find` with other words.
3. Launch one row, then stop: what it opens shows on the user's screen.

Files are not in `find`.
