// Execute the wheel's queued launch branches without opening desktop targets.
const assert = require("node:assert/strict")
const { method } = require("./qml.js")
const { M, wheelSource } = require("./wheel-source.js")
const openedSource = wheelSource.match(/^  onOpenedChanged: \{([^]*?)^  }/m)[1]

for (const [entry, expected] of [
  [{ appId: "org.example.Editor", label: "My Editor" }, ["app", "org.example.Editor", "My Editor"]],
  [{ action: "example-command --flag 'two words'" }, ["action", "example-command --flag 'two words'"]],
  [{ plugin: "third.notes" }, ["plugin", "third.notes", "{}"]],
  [{ dispatch: "example-dispatch" }, ["window", "example-dispatch"]],
  [{ copy: "42" }, ["copy", "42"]],
  [{ path: "/mnt/My Notes.txt" }, ["exec", ["omarchy-open-path", "/mnt/My Notes.txt"]]],
  [{ address: "0x123" }, ["window", 'hl.dsp.focus({ window = "address:0x123" })']]
]) {
  const effects = [], picks = [], dismissals = [], later = []
  const unmap = { running: false }
  const root = {
    home: "/home/test", bin: "", opened: true, launched: "", queued: null, slices: [entry], filePending: true, fileAction: "run",
    countUse: e => picks.push(e), dropScan() {},
    dismiss(immediate) { dismissals.push(immediate); unmap.running = !immediate },
    copy: text => effects.push(["copy", text]),
    appLibrary: { launch: (...args) => effects.push(["app", ...args]) },
    shell: { toggle: (...args) => effects.push(["plugin", ...args]), panelSurfaceVisible() {} }
  }
  const Qt = { callLater: fn => later.push(fn) }
  const scope = { root, unmap,
    Util: { execDetached: command => effects.push(["action", command]) },
    Quickshell: { execDetached: argv => effects.push(["exec", [...argv]]) },
    Hyprland: { dispatch: command => effects.push(["window", command]) } }
  root.act = method(wheelSource, "act", scope)
  const run = method(wheelSource, "run", scope)
  const openedChanged = new Function("root", "Qt", "spin", openedSource).bind(null, root, Qt, { stop() {} })

  run(null)
  assert.deepEqual([picks, dismissals, effects], [[], [], []], "an empty selection does nothing")
  run(entry)
  assert.equal(root.fileAction, "", "clicking a visible row must replace a pending keyboard action")
  assert.deepEqual(dismissals, [true], "a pick waited for the fade")
  assert.deepEqual(effects, [], "a target ran before the wheel unmapped")
  assert.equal(root.launched, "", "a plugin was recorded before it opened")
  assert.equal(typeof root.queued, "function")
  root.opened = false
  run({ action: "second click after closing" })
  assert.deepEqual(picks, [], "picks re-ranked before the deferred launch")
  openedChanged()
  assert.equal(root.queued, null, "unmapping must consume the queued callback")
  assert.equal(later.length, 1)
  assert.deepEqual(effects, [], "the target ran before the deferred unmap tick")
  openedChanged()
  assert.equal(later.length, 1, "a second close queued the action twice")
  later.shift()()
  assert.deepEqual(picks, [entry], "the deferred launch did not record its pick")
  assert.deepEqual(effects, [expected], "the queued target or its arguments changed")
  assert.equal(root.launched, entry.plugin || "")
}
console.log("ok: picks execute once after unmapping with exact arguments")

// Scripts and agents search and launch by key, through the same branches, without counting a pick.
{
  const effects = [], picks = [], rebuilt = []
  const rows = [
    { label: "Lock", id: "system.lock", action: "omarchy-lock-screen", keywords: "lock screen", kind: 4 },
    { label: "Suspend", id: "system.suspend", action: "my-suspend --token abc123", keywords: "suspend", kind: 4 },
    { label: "Install", id: "install", node: [], keywords: "install", kind: 4 },
    { label: "notes.md - Editor", address: "0xabc", trail: "Workspace 2", keywords: "notes md editor", kind: 1 }
  ]
  const root = { opened: false, home: "/home/test", folders: [], index: rows, launched: "clipboard",
    defaultMenu: { "system.lock": { action: "omarchy-lock-screen" }, "system.suspend": { action: "systemctl suspend" } },
    uses: {}, countUse: e => picks.push(e),
    rebuildIndex: () => rebuilt.push(1) }
  const scope = { root, MenuIndex: M,
    Util: { execDetached: command => effects.push(["action", command]) },
    Hyprland: { dispatch: command => effects.push(["window", command]) } }
  for (const name of ["act", "runnable", "rowKey", "stockRuns", "find", "launch"]) root[name] = method(wheelSource, name, scope)
  assert.deepEqual(JSON.parse(root.find("lock")),
    [{ label: "Lock", trail: "", kind: "menu", key: "system.lock", runs: "omarchy-lock-screen" }])
  assert.equal(JSON.parse(root.find("suspend"))[0].runs, undefined, "a command you wrote reached the agent")
  assert.deepEqual(JSON.parse(root.find("install")), [], "a submenu cannot be launched, so it is not listed")
  assert.deepEqual(JSON.parse(root.find("notes"))[0], { label: "notes.md - Editor", trail: "Workspace 2", kind: "window", key: "0xabc" },
    "a window is named by its address and told from an app")
  assert.equal(root.launch("system.lock"), "ok")
  assert.equal(root.launch("0xabc"), "ok")
  assert.equal(root.launch("omarchy-lock-screen"), "ok", "a row's stock command did not name it")
  assert.equal(root.launch("my-suspend --token abc123"), "none", "a command you wrote ran as a key")
  assert.equal(root.launch("install"), "none")
  assert.deepEqual(effects, [["action", "omarchy-lock-screen"], ["window", 'hl.dsp.focus({ window = "address:0xabc" })'],
    ["action", "omarchy-lock-screen"]])
  assert.deepEqual(picks, [], "an agent's launch counted as your pick")
  assert.equal(root.launched, "", "Backspace in a panel an agent opened would return to the wheel")
  assert.ok(rebuilt.length, "a closed wheel searched a stale index")
}
console.log("ok: find lists runnable rows as JSON and launch runs one by key")
