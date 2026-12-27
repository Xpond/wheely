# The wheel

A radial launcher for Omarchy. Tap `SUPER+Z` if you added it as a plugin, `SUPER+A` with the
[full install](install.md) (or your own key, see Settings): your bar's panels sit on a ring, and typing
turns the centre into one search for anything.

Every key is in the manual: type `help` in the wheel, or see
[`manual.md`](../plugins/xpo.wheel/manual.md).

| ![The manual sheet, Tidal theme](images/tidal/04-help.avif) | ![The manual sheet, Wheelie theme](images/wheelie/04-help.avif) |
|---|---|

## The ring

| ![The wheel, Tidal theme](images/tidal/01-wheel.avif) | ![The wheel, Wheelie theme](images/wheelie/01-wheel.avif) |
|---|---|

`↑` `↓` jump to the slice at that compass point, `←` `→` and `Tab` step around, and
`Enter` opens it. With the mouse, flick or click toward a slice, or scroll to step.
`Backspace` goes back, and `Esc` clears, goes back, then closes. With the full install, `Backspace` also
goes back from a panel the wheel opened, and `SUPER+W` closes the wheel and whatever it opened. Hold
an arrow key for a few seconds for a surprise.

Remove › CLI Tool lists the tools Omarchy installs through mise on first run (agy, codex...),
which Omarchy's own Remove menu leaves out. Picking one removes it and keeps it from coming back.

Setup › Power switches the power profile, ticking the one in use. Omarchy switches it only in
its Power panel, which the bar hides on a computer without a battery.

## Search

Start typing to search the Omarchy menu, apps, open windows, keybindings, themes,
fonts, settings and the manual. Rows you pick often rise to the top. Everyday words work
too: `wifi` finds Network, `keep computer awake` Stay Awake, `super l` Lock, and rows matching
most of what you typed show below the ones matching all of it. `logs` finds the
last 24 hours of the system journal, all of it or only warnings and errors.
A row with a keybinding shows its keys last; on the selected row, keys that do not fit scroll.

| type | finds |
|---|---|
| anything | everything above |
| `workspace` | every open window; `workspace 2` the ones on 2 |
| `/` | files and folders under home and any folders you add; a pasted full path that exists, however deep |
| `=` | a calculation; `Enter` copies the answer |
| `help` | the manual; `Enter` shows it on one screen |
| `wheely settings` | the wheel's settings |

On a file, `Enter` opens it in [Files](files.md), `Ctrl+Y` copies its path and
`Ctrl+Enter` opens a terminal in its folder.

| ![A search, Tidal theme](images/tidal/02-search.avif) | ![A search, Wheelie theme](images/wheelie/02-search.avif) |
|---|---|
| ![The calculator, Tidal theme](images/tidal/03-calc.avif) | ![The calculator, Wheelie theme](images/wheelie/03-calc.avif) |

### From a script or an agent

Any agent can search and launch through the wheel, ranked as you would see it, without opening it.
Agents that speak MCP get `find` and `launch` as tools from `wheely-mcp`:

```bash
claude mcp add wheely -- wheely-mcp          # Claude Code
codex mcp add wheely -- wheely-mcp           # Codex
```

For Pi, add it to `~/.pi/agent/mcp.json` with `direct` exposure, or Pi keeps the tools from the
model until a script looks for them:

```json
{ "mcpServers": { "wheely": { "command": "wheely-mcp", "exposure": "direct" } } }
```

Tools are what makes small models use it: Pi on Gemma 4 E4B searched the wheel for each of four
desktop requests with them, and for one of the four with only the skill below.

Added as a plugin, neither command is on your `PATH`: use
`~/.config/omarchy/plugins/wheely/bin/wheely-mcp`, and `wheely` beside it. The full install puts both on
your `PATH` and moves that folder, so register `wheely-mcp` again after upgrading.

From a terminal, or an agent without MCP:

```bash
wheely find stay awake
# [{"label":"Stay Awake","trail":"Trigger › Toggle · Super Ctrl I","kind":"menu","key":"trigger.toggle.idle-lock-on","runs":"omarchy-toggle-idle"}]
wheely launch 'trigger.toggle.idle-lock-on'   # ok, or none
```

`wheely` calls `omarchy-shell shell call xpo.wheel find|launch` (`wheely` in place of `xpo.wheel` for the
plugin), joining its words into one query.
A find first has the wheel read its toggles, ticks and theme again, as opening it does, so one
switched by a key or a script reads right; that takes up to about 3 s.
The `wheely` skill teaches an agent both commands. `./install.sh --agent-skill` links it beside
Omarchy's own skills into each agent's skills folder that exists (`~/.claude/skills`, `~/.agents/skills`,
`~/.codex/skills`, `~/.pi/agent/skills` and the rest), and `revert.sh` removes the links.

`find` lists up to 10 rows that can run, each with its `kind`: apps, windows (keyed by address,
labelled by their title), menu entries, keybindings, themes and fonts. Submenus, settings, files
and the manual are left out. A launch from here does not count as your pick, so it does not
change your ranking.

## Pinning

`Ctrl+T` turns the search into a normal window that stays open beside your others:
each pick runs and the search is ready for the next. `Ctrl+T` again brings it back to
the wheel.

| ![The pinned search beside Files, Tidal theme](images/tidal/10-pinned-both.avif) | ![The pinned search beside Files, Wheelie theme](images/wheelie/10-pinned-both.avif) |
|---|---|

## Settings

Type `wheely settings`; `Enter` changes one without closing the wheel.

| setting | what it does |
|---|---|
| Wheely shortcut | the key that opens the wheel; must include SUPER |
| Wallpaper pause (full install) | the key that pauses Wheelie's or Tidal's animation |
| Wheely ring | edit which slices the ring shows (below) |
| Backdrop | how much the backdrop blurs and dims the desktop |
| Centered panels (full install) | bar panels centered over the backdrop, or beside their widget |
| Wallpaper depth (full install) | the wallpaper moves in 3D with the cursor and workspace switches; the first time, it says what it downloads |
| Searched folders | more folders for `/` to search |
| Skipped folders | folders `/` never searches |
| Wheely history | your past picks |
| Forget picks | reset what the wheel has learned you use |

## Your own ring

By default the ring shows your bar's panels and follows the bar. To choose it yourself,
open **Wheely ring**: type to find anything and `Enter` adds it, `Del` removes the
selected slice, `Shift+←` `Shift+→` move it, and `Ctrl+R` twice resets to the bar.
Changes save as you make them.

## Known limits

- The pinned search has no ring, so submenus, the ring editor and recording a shortcut
  work from the wheel only. Its results do not scroll with the mouse wheel.
- A window is found by its title or app id, not by what runs inside it: search `kitty`
  to list every kitty window.

How it is built: [`dev/wheel.md`](dev/wheel.md).
