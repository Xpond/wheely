const assert = require("node:assert/strict")
const fs = require("node:fs")
const { read, method, keymap } = require("./qml.js")
const { M, wheelSource, binding, derive } = require("./wheel-source.js")

// Wheel settings are rows: `wheely settings` lists them and their own words find each. The wheel's
// own bindings mean nothing from inside it, so they are no rows, and no conflict for a new key.
{
  const records = [
    'SUPER + A                 → Wheel\tlua\thl.dsp.global("xpo.wheel:toggle")',
    "SUPER + W                 → Close window\texec\t/home/test/wheely/bin/omarchy-wheel-close",
    "SUPER + SPACE             → Omarchy menu\texec\tomarchy-menu toggle",
    "SUPER SHIFT CTRL + SPACE  → Theme menu\texec\tomarchy-menu toggle theme",
    "SUPER + C                 → Universal copy\t\t",
    "SUPER + X                 → \t\t"].join("\n")
  assert.deepEqual(M.bindRows(records).map(r => r.label), ["Omarchy menu", "Theme menu"],
    "the wheel's own bindings are rows")
  const rows = M.withBindings(M.settingRows("SUPER + A", false, [], M.SKIPPED, 0, true, "CTRL + SPACE"), M.bindRows(records), {})
  for (const query of ["wheely settings", "wheel", "preferences"])
    assert.deepEqual(M.search(rows, query, 40, {}).map(r => r.setting).filter(s => s !== "history").sort(),
      ["backdrop", "depth", "folders", "forget", "panels", "pause", "ring", "shortcut", "skipped"], query)
  // History matches only part of the query, so it may show, but below every setting.
  const listed = M.search(rows, "wheely settings", 40, {}).map(r => r.setting), at = listed.indexOf("history")
  assert.ok(at === -1 || listed.slice(at).every(s => !s || s === "history"), "history passed for a setting")
  for (const [setting, queries] of Object.entries({ shortcut: ["wheely shortcut", "shortcut", "keybind"],
       pause: ["wallpaper pause", "pause", "wheelie", "tidal"],
       ring: ["wheely ring", "ring", "slices", "pin"], backdrop: ["backdrop", "blur", "dim"], folders: ["searched folders"],
       skipped: ["skip"], forget: ["forget", "clear picks"], panels: ["centered panels", "panels", "center"],
       depth: ["wallpaper depth", "depth", "parallax"],
       history: ["history", "wheely history", "recent"] }))
    for (const query of queries) assert.equal(M.search(rows, query, 40, {})[0]?.setting, setting, query + " misses its row")
  assert.equal(M.indexOfEntry(M.settingRows("ALT + SPACE", false, [], M.SKIPPED, 0, true), rows[0]), 0, "saving a key lost the row")
  assert.deepEqual(M.settingRows("SUPER + A", true, ["/mnt"], ["a", "b"], 57, false).map(r => r.trail),
    ["SUPER + A", "Custom", "", "Off", "Off", "Home + 1", "2", "57", "57"])
  // Either animated theme exposes the shared pause key, including when installed alone.
  const wh = { shortcut: "SUPER + A", pauseKey: "ALT + P", uses: {}, folders: [], skipped: [], themeText: "White\n" }
  derive(wh, "animatedThemeInstalled", "picks", "settingRows")
  assert.equal(wh.settingRows.some(r => r.setting === "pause"), false, "the pause row showed without an animated theme")
  // A plugin has none of the full install's settings; its own key leaves Omarchy's SUPER + A alone, and a saved one wins.
  Object.assign(wh, { standalone: true, savedShortcut: "", themeText: "Wheelie\n" })
  delete wh.shortcut
  derive(wh, "shortcut")
  assert.deepEqual(wh.settingRows.map(r => r.setting), ["shortcut", "ring", "backdrop", "folders", "skipped", "forget", "history"])
  assert.equal(wh.settingRows[0].trail, "SUPER + Z")
  wh.savedShortcut = "SUPER + B"
  assert.equal(wh.shortcut, "SUPER + B")
  Object.assign(wh, { standalone: false, savedShortcut: "" })
  assert.equal(wh.shortcut, "SUPER + A")
  for (const themes of ["Tidal\nWhite\n", "Wheelie\nWhite\n", "Tidal\nWheelie\nWhite\n"]) {
    wh.themeText = themes
    assert.equal(wh.settingRows[1].setting + " " + wh.settingRows[1].trail, "pause ALT + P", themes + "hid the pause row")
  }

  assert.equal(M.comboOf("SUPER SHIFT CTRL + space"), "SUPER + CTRL + SHIFT + SPACE")
  assert.equal(M.bindingAt(records, "SUPER + CTRL + SHIFT + SPACE"), "Theme menu", "another spelling hid a binding")
  assert.equal(M.bindingAt(records, "SUPER + SPACE"), "Omarchy menu")
  assert.equal(M.bindingAt(records, "SUPER + C"), "Universal copy", "a binding no row runs gave up its key")
  assert.equal(M.bindingAt(records, "SUPER + X"), "another binding", "a binding without a description gave up its key")
  assert.equal(M.bindingAt(records, "SUPER + A") + M.bindingAt(records, "SUPER + B"), "")
  assert.equal(M.bindingAt("SUPER + T → Terminal\texec\tx", "SUPER + T"), "Terminal", "the first binding gave up its key")

  // The Hyprland block reads the file by the same rule, over the same cases (tests/desktop.py).
  for (const [saved, key] of [[undefined, "SUPER + A"], ["SUPER + SHIFT + B\n", "SUPER + SHIFT + B"],
       ["  ALT + SPACE \r\n", "ALT + SPACE"], ["SPACE\n", "SUPER + A"], ["", "SUPER + A"],
       ['super + b") os.execute("touch pwned\n', "SUPER + A"]])
    assert.equal(M.shortcutIn(saved, M.SHORTCUT), key, JSON.stringify(saved))
  assert.equal(M.shortcutIn("SPACE\n", M.PAUSE_KEY), "CTRL + SPACE", "an unreadable pause key is not CTRL + SPACE")

  // The backdrop sets one key of the user's shell.toml, as the shell's own reader reads it, and keeps the rest.
  const parseShell = method(fs.readFileSync((process.env.OMARCHY_PATH || "/usr/share/omarchy")
    + "/shell/Commons/Color.qml", "utf8"), "parseShell", {})
  for (const [raw, out] of [[undefined, "[menu]\nscrim-alpha = 0.3\n"],
       ["[font]\nbase-size = 12\n", "[font]\nbase-size = 12\n\n[menu]\nscrim-alpha = 0.3\n"],
       ["[menu] # mine\nscrim-alpha = 0.5\n[font]\nbase-size = 12", "[menu] # mine\nscrim-alpha = 0.3\n[font]\nbase-size = 12\n"],
       ['[menu]\nbackground = "#000"\n\n[polkit]\nscrim-alpha = 0.9\n',
        '[menu]\nbackground = "#000"\nscrim-alpha = 0.3\n\n[polkit]\nscrim-alpha = 0.9\n']]) {
    assert.equal(M.withShellValue(raw, "menu", "scrim-alpha", 0.3), out, JSON.stringify(raw))
    assert.deepEqual({ ...parseShell(out) }, { ...parseShell(raw), "menu.scrim-alpha": "0.3" }, "the shell reads " + out)
  }

  // Enter hands ←/→ the backdrop, snapped to a tenth; each step saves the dim, and the blur only when
  // it turns at 0%, since that reloads Hyprland. Every key stays the row's until Enter or Esc.
  const shellFile = { raw: "", text() { return this.raw }, setText(raw) { this.raw = raw } }
  const blurFile = { raw: "", setText(raw) { this.raw += raw } }
  const bd = { editing: "", drawn: 32, get backdrop() { return this.editing ? this.backdropDraft : this.drawn } }
  derive(bd, "editValue")
  for (const name of ["edit", "setBackdrop"])
    bd[name] = method(wheelSource, name, { root: bd, shellFile, blurFile, MenuIndex: M })
  const backdropKey = keymap("plugins/xpo.wheel/MenuKeys.js", bd)
  const state = () => [bd.editValue, parseShell(shellFile.raw)["menu.scrim-alpha"], blurFile.raw]
  bd.edit({ setting: "backdrop" })
  backdropKey("Key_Right")
  assert.deepEqual(state(), ["40%", "0.4", ""], "a step from 32")
  for (let i = 0; i < 5; i++) backdropKey("Key_Left")
  assert.deepEqual(state(), ["0%", "0", "off\n"], "0% is not clear")
  backdropKey("Key_Right")
  assert.deepEqual(state(), ["10%", "0.1", "off\non\n"], "10% is not blurred")
  for (let i = 0; i < 10; i++) backdropKey("Key_Right")
  assert.deepEqual(state(), ["100%", "1", "off\non\n"], "the backdrop passed opaque, or blur turned above 0%")
  assert.equal(backdropKey("Key_A").accepted && bd.editing, "backdrop", "a key escaped the backdrop row")
  backdropKey("Key_Return")
  const entered = bd.editing
  for (const key of ["Key_Escape", "Key_Backspace"]) {
    bd.edit({ setting: "backdrop" }); backdropKey(key)
    assert.deepEqual([entered, bd.editing], ["", ""], key + " left the row taking keys")
  }

  // Forget picks asks again: Enter forgets every pick; Esc or Backspace keeps them; other keys wait.
  const usesFile = { raw: "", setText(raw) { this.raw = raw } }
  const fg = { editing: "", uses: { "system.lock": 3, "file:/a": 1 } }
  derive(fg, "picks", "editValue")
  for (const name of ["edit", "forgetPicks"]) fg[name] = method(wheelSource, name, { root: fg, usesFile })
  const forgetKey = keymap("plugins/xpo.wheel/MenuKeys.js", fg)
  fg.edit({ setting: "forget" })
  assert.deepEqual([fg.editValue, forgetKey("Key_A").accepted, fg.editing], ["Forget 2 picks", true, "forget"],
    "a key other than Enter, Esc or Backspace left the question")
  for (const key of ["Key_Escape", "Key_Backspace"]) {
    fg.edit({ setting: "forget" }); forgetKey(key)
    assert.deepEqual([fg.editing, Object.keys(fg.uses).length, usesFile.raw], ["", 2, ""], key + " forgot the picks")
  }
  assert.equal(binding("settingRows", { root: { ...fg, picks: fg.picks, folders: [], skipped: [] }, MenuIndex: M })
    .find(r => r.setting === "forget").trail, "2",
    "the forget row miscounted the picks")
  fg.edit({ setting: "forget" }); forgetKey("Key_Return")
  assert.deepEqual([fg.editing, Object.keys(fg.uses).length, usesFile.raw], ["", 0, "{}\n"], "enter kept the picks")
  // A pick lands last in the file too, which is where history reads its order.
  const cu = { uses: { a: 1, b: 1 } }
  cu.countUse = method(wheelSource, "countUse", { root: cu, usesFile, MenuIndex: M })
  cu.countUse({ id: "a" })
  cu.countUse({ setting: "history" })
  assert.equal(usesFile.raw, '{"b":1,"a":2}\n', "a pick kept its place in the file, or a setting counted")

  // Centered panels flips [wheely] panels in shell.toml, which the shell's reader hands every panel;
  // until it is flipped there is no key, and panels center as they always have.
  const panelsFile = { raw: "[menu]\nscrim-alpha = 0.5\n", text() { return this.raw }, setText(raw) { this.raw = raw } }
  const pn = { panelsCentered: true }
  pn.edit = method(wheelSource, "edit", { root: pn, shellFile: panelsFile, MenuIndex: M })
  pn.edit({ setting: "panels" })
  assert.deepEqual({ ...parseShell(panelsFile.raw) }, { "menu.scrim-alpha": "0.5", "wheely.panels": "native" })
  pn.panelsCentered = false; pn.edit({ setting: "panels" })
  assert.equal(parseShell(panelsFile.raw)["wheely.panels"], "centered")
  const panelRule = 'Commons.Color.shellValues["wheely.panels"] !== "native"'
  const keyboardPanel = read("patches/shell/Ui/KeyboardPanel.qml")
  assert.ok(wheelSource.includes(panelRule) && keyboardPanel.includes(panelRule), "the panels read another key than the wheel writes")

  // Wallpaper depth flips [wheely] depth, which the wallpaper's parallax reads. Off, it turns on at once
  // when its model is here; when not, the row says what it downloads, and only Enter downloads it.
  const depthFile = { raw: "", text() { return this.raw }, setText(raw) { this.raw = raw } }
  const depthCheck = { running: false }, depthInstall = { running: false }
  const dp = { depthOn: false, depthState: "", editing: "", opened: true, windowed: false }
  for (const name of ["edit", "setDepth", "depthChecked", "downloadDepth", "depthProgress", "depthInstalled"])
    dp[name] = method(wheelSource, name, { root: dp, shellFile: depthFile, MenuIndex: M, depthCheck, depthInstall })
  derive(dp, "depthTrail", "editValue", "editNote")
  const depthKey = keymap("plugins/xpo.wheel/MenuKeys.js", dp)
  dp.edit({ setting: "depth" })
  assert.ok(depthCheck.running && !depthInstall.running, "turning depth on did not first ask whether its model is here")
  dp.depthChecked(0)
  assert.equal(parseShell(depthFile.raw)["wheely.depth"], "on", "a model already here did not turn depth on at once")
  dp.depthChecked(1)
  assert.deepEqual([dp.editing, dp.editValue, dp.editNote],
    ["depth", "Download onnxruntime + model", "68 MB · enter downloads"],
    "the first time, the row did not say what it downloads")
  for (const key of ["Key_Escape", "Key_Backspace"]) {
    dp.editing = "depth"; depthKey(key)
    assert.deepEqual([dp.editing, depthInstall.running], ["", false], key + " downloaded the model")
  }
  dp.editing = "depth"; depthKey("Key_Return")
  assert.deepEqual([dp.editing, depthInstall.running, dp.depthTrail], ["", true, "↓ 0 MB"], "enter did not download")
  // The row counts what has come down, from the lines wheely-depth install says it in; the rest are for a terminal.
  dp.depthProgress("Downloaded 34 MB"); dp.depthProgress("Downloading the depth model, 26 MB")
  assert.equal(dp.depthTrail, "↓ 34 MB", "the row did not count the download")
  dp.depthInstalled(1)
  assert.equal(dp.depthTrail, "Failed", "a failed download did not say so")
  // Installed by hand after that, the row turns depth on and no longer says Failed.
  depthCheck.running = depthInstall.running = false; dp.edit({ setting: "depth" }); dp.depthChecked(0); dp.depthOn = true
  assert.equal(dp.depthTrail, "On", "a failed download still showed with depth on")
  dp.depthOn = false
  depthFile.raw = ""; dp.depthInstalled(0)
  assert.deepEqual([dp.depthState, parseShell(depthFile.raw)["wheely.depth"]], ["", "on"], "a finished download left depth off")
  dp.depthOn = true; dp.edit({ setting: "depth" })
  assert.equal(parseShell(depthFile.raw)["wheely.depth"], "off", "depth did not turn off")
  const depthRule = 'Color.shellValues["wheely.depth"] === "on"'
  const parallax = read("background/Parallax.qml")
  assert.ok(wheelSource.includes(depthRule) && parallax.includes(depthRule), "the wallpaper reads another key than the wheel writes")

  // Recording: a modifier alone waits, plain Esc or Backspace gives up, Enter saves only a candidate,
  // and any other press is judged. shortcutOf's names are checked against real Qt in runtime.py.
  const Q = { ShiftModifier: 1 << 25, ControlModifier: 1 << 26, AltModifier: 1 << 27, MetaModifier: 1 << 28,
              Key_Escape: 1, Key_Return: 2, Key_Enter: 3, Key_Backspace: 4 }
  const saved = []
  const rec = { shortcut: "SUPER + A", bindText: records, saveShortcut: combo => saved.push(combo) }
  derive(rec, "refused", "pending", "taken", "editValue", "editNote")
  const edit = method(wheelSource, "edit", { root: rec })
  const record = method(wheelSource, "record",
    { root: rec, Qt: Q, MenuKeys: { shortcutOf: event => event.combo } })
  const press = (combo, key = 0, modifiers = Q.MetaModifier) => {
    record({ combo, key, modifiers })
    return rec.editValue + " | " + rec.editNote + " | " + rec.pending
  }
  edit({ setting: "shortcut" })
  assert.equal(press(null), "Press a shortcut | esc cancels | ", "a modifier alone was judged")
  assert.equal(press(""), "Press a shortcut | pick another key | ")
  assert.equal(press("SHIFT + B", 0, Q.ShiftModifier), "SHIFT + B | add SUPER | ")
  assert.equal(press("F13", 0, 0), "F13 | add SUPER | ")
  // CTRL or ALT alone is refused too: Hyprland would take the combo from every app.
  assert.equal(press("CTRL + C", 0, Q.ControlModifier), "CTRL + C | add SUPER | ")
  assert.equal(press("ALT + SPACE", 0, Q.AltModifier), "ALT + SPACE | add SUPER | ")
  assert.equal(press("SUPER + W"), "SUPER + W | closes the wheel | ")
  assert.equal(press("SUPER + A"), "SUPER + A | already set | ")
  assert.equal(press("SUPER + SPACE"), "SUPER + SPACE | replaces Omarchy menu | SUPER + SPACE")
  assert.equal(press("SUPER + RETURN", Q.Key_Return), "SUPER + RETURN | enter saves | SUPER + RETURN",
    "enter with a modifier was not a candidate")
  record({ key: Q.Key_Return, modifiers: 0 })
  assert.deepEqual(saved, ["SUPER + RETURN"])
  assert.equal(rec.editing, "", "saving left the row recording")
  // Enter saves only a candidate: after nothing, or after a refused combo, it saves nothing.
  for (const [presses, last] of [[[], "SUPER + RETURN"], [["SUPER + B", "SHIFT + B"], "SUPER + RETURN"],
                                 [["SUPER + B"], "SUPER + B"]]) {
    edit({ setting: "shortcut" })
    for (const combo of presses) press(combo, 0, combo.startsWith("SHIFT") ? Q.ShiftModifier : Q.MetaModifier)
    record({ key: Q.Key_Enter, modifiers: 0 })
    assert.equal(rec.editing + saved.at(-1), last, "enter after " + JSON.stringify(presses))
  }
  for (const key of [Q.Key_Escape, Q.Key_Backspace]) {
    edit({ setting: "shortcut" }); press("SUPER + C")
    record({ key, modifiers: 0 })
    assert.equal(rec.editing + saved.at(-1), "SUPER + B", "canceling saved the candidate")
  }

  // The pause row records the same way, but may do without SUPER, as CTRL + SPACE does; it still needs
  // CTRL, ALT or SUPER, and leaves the wheel's keys alone. Enter saves to the pause row's own file.
  const pauseFile = { raw: "", setText(raw) { this.raw = raw } }
  const pz = { shortcut: "SUPER + A", pauseKey: "CTRL + SPACE", bindText: records }
  derive(pz, "refused", "pending", "taken", "editValue", "editNote")
  pz.saveShortcut = method(wheelSource, "saveShortcut", { root: pz, pauseFile })
  const pauseRecord = method(wheelSource, "record", { root: pz, Qt: Q, MenuKeys: { shortcutOf: event => event.combo } })
  method(wheelSource, "edit", { root: pz })({ setting: "pause" })
  assert.deepEqual(["SHIFT + B", "F13", "CTRL + SPACE", "SUPER + W", "SUPER + A", "SUPER + SPACE", "ALT + P"]
    .map(combo => { pauseRecord({ combo, key: 0, modifiers: Q.ControlModifier }); return pz.editNote }),
    ["add CTRL, ALT or SUPER", "add CTRL, ALT or SUPER", "already set", "closes the wheel", "opens the wheel",
     "replaces Omarchy menu", "enter saves"])
  pauseRecord({ key: Q.Key_Return, modifiers: 0 })
  assert.deepEqual([pz.editing, pz.pauseKey, pauseFile.raw], ["", "ALT + P", "ALT + P\n"], "enter did not save the pause key")

  // While a row records, every key is the row's: none types, moves or closes.
  const recorded = []
  const editingKey = keymap("plugins/xpo.wheel/MenuKeys.js", { editing: "shortcut", record: e => recorded.push(e) })
  for (const key of ["Key_Escape", "Key_Return", "Key_Backspace", "Key_Up", "Key_A"])
    assert.equal(editingKey(key).accepted, true, key + " escaped the shortcut row")
  assert.equal(recorded.length, 5)

  // Held, the key that asked never answers: picks and the custom ring need a second press.
  for (const [state, key, modifiers] of [[{ editing: "forget" }, "Key_Return", 0],
                                          [{ editing: "", editingRing: true }, "Key_R", 1 << 26]]) {
    let answered = 0
    const asked = keymap("plugins/xpo.wheel/MenuKeys.js",
      { ...state, forgetPicks: () => answered++, resetRing: () => answered++ })
    assert.equal(asked(key, modifiers, "", true).accepted, true, "a held " + key + " escaped")
    assert.equal(answered, 0, "a held " + key + " confirmed")
    asked(key, modifiers)
    assert.equal(answered, 1, "a pressed " + key + " did not confirm")
  }

  // Enter on a setting row starts changing it; the wheel stays up.
  const setRow = { opened: true, countUse() {}, dismiss() { throw new Error("a setting row closed the wheel") },
                   slices: [], edited: "", edit(e) { this.edited = e.setting } }
  method(wheelSource, "run", { root: setRow, unmap: { running: false }, MenuIndex: M })(rows[0])
  assert.equal(setRow.edited, "shortcut")
}
console.log("ok: settings are rows, the wheel's own bindings are not, and the shortcut row records, judges and saves")
