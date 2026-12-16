// Search parity across cached queries, rebuilt sources, and changing usage/recency.
const assert = require("node:assert/strict")
const { method } = require("./qml.js")
const { M, wheelSource } = require("./wheel-source.js")

// Issue #1: a launcher without calculator keywords must still match "calc" inside its name.
const calculatorApps = [
  { entry: { id: "libreoffice-calc", name: "LibreOffice Calc" } },
  { entry: { id: "omacalc", name: "Omacalc", keywords: ["calculator"] } },
  { entry: { id: "omacalc-dev", name: "Omacalc (Development)" } }
]
const calculatorRows = M.liveRows({ apps: calculatorApps, windows: [
  { title: "Omacalc", address: "123", wayland: { appId: "omacalc-dev" } }
], focusOrder: [] })
for (const query of ["calc", "omacalc"]) {
  const hits = M.search(calculatorRows, query, 40, {})
  assert.ok(hits.some(r => r.appId === "omacalc-dev"), `${query} missed the development launcher`)
  assert.equal(hits.filter(r => r.address).length, 1)
  assert.equal(hits.find(r => r.address).trail, "Window · omacalc-dev")
  assert.equal(hits.find(r => r.appId === "omacalc-dev").trail, "App")
}
assert.equal(M.search(calculatorRows, "calc development", 40, {})[0].appId, "omacalc-dev")
assert.equal(M.search(calculatorRows.filter(r => !r.address), "omacalc", 40, {}).length, 2)

// A window that only contains a term mid-word does not outrank a label that starts with it.
assert.deepEqual(M.search(M.menuRows({ arch: { label: "Arch", action: "a" } }, M.NO_CONDITIONS).concat(
  M.liveRows({ apps: [], windows: [{ title: "~/x/omarchy-custom", address: "1", wayland: { appId: "kitty" } }],
  focusOrder: [] })), "ar", 40, {}).map(r => r.label), ["Arch", "~/x/omarchy-custom"])

// Window rows name their live workspace, so "workspace" lists every window, most recent first,
// above the bindings that mention one, and "workspace 2" the windows on 2 before the others.
const spread = M.liveRows({ apps: [], focusOrder: ["1", "2", "3"], windows: [
  { title: "Server", address: "1", wayland: { appId: "kitty" }, workspace: { name: "2" } },
  { title: "Docs", address: "2", wayland: { appId: "brave-browser" }, workspace: { name: "1" } },
  { title: "Notes", address: "3", wayland: { appId: "kitty" }, workspace: { name: "special:scratchpad" } }
] }).concat(M.bindRows("SUPER + 2 → Switch to workspace 2\tlua\thl.dsp.focus({ workspace = \"2\" })\n"))
assert.deepEqual(spread.filter(r => r.address).map(r => r.trail),
  ["Workspace 2 · kitty", "Workspace 1 · brave-browser", "Workspace scratchpad · kitty"])
assert.deepEqual(M.search(spread, "workspace", 40, {}).map(r => r.label),
  ["Server", "Docs", "Notes", "Switch to workspace 2"])
assert.deepEqual(M.search(spread, "workspace 2", 40, {}).map(r => r.label), ["Server", "Switch to workspace 2", "Docs", "Notes"])

// A terminal titled just "nvim" finds by the file it edits, run by its shell or directly; a
// browser's own processes and an idle shell add nothing, and flags are left out.
const commands = M.terminalCommands(["100 1 /usr/bin/kitty", "101 100 /usr/bin/fish", "102 101 nvim --clean groceries.md", "103 102 nvim --embed groceries.md",
  "104 100 kitten __watch_conf__ 100", "200 1 kitty", "201 200 -bash", "300 1 /opt/brave/brave", "301 300 brave --type=renderer",
  "400 1 kitty", "401 400 /usr/bin/btop", "500 1 kitty", "501 500 fish",
  "502 501 curl -H Authorization: Bearer sk-live-123 https://api.example.com/v1?key=abc -o out.json",
  "600 1 kitty", "601 600 psql postgres://me:hunter2@db/prod"].join("\n"))
assert.deepEqual(commands, { 100: "nvim groceries.md", 400: "btop", 500: "curl out.json", 600: "psql" },
  "only a program's name and its files count, never a token or password")
const editing = M.liveRows({ apps: [], focusOrder: [], commands, windows: [
  { title: "nvim", address: "a", lastIpcObject: { pid: 100 }, wayland: { appId: "kitty" }, workspace: { name: "3" } },
  { title: "nvim", address: "e", lastIpcObject: { pid: 500 }, wayland: { appId: "kitty" }, workspace: { name: "4" } }] })
assert.deepEqual(M.search(editing, "groceries list", 40, {}).map(r => r.trail), ["Workspace 3 · kitty · nvim groceries.md"])
assert.deepEqual(M.search(M.liveRows({ apps: [], focusOrder: [], commands: { 100: "nvim /home/u/notes/groceries.md" },
  windows: [{ title: "nvim", address: "a", lastIpcObject: { pid: 100 }, wayland: { appId: "kitty" }, workspace: { name: "3" } }] }), "notes", 40, {})
  .map(r => r.trail), ["Workspace 3 · kitty · nvim groceries.md"], "the trail names a file, its folders still search")

// A term found inside a word still finds a menu row, below rows it starts a word in.
const inside = M.menuRows({
  "trigger.capture.screenrecord": { label: "Screenrecording", action: "rec" },
  "trigger.toggle.nightlight-on": { label: "Nightlight On", action: "night" },
  "trigger.record": { label: "Record Audio", action: "audio" }
}, M.NO_CONDITIONS)
assert.deepEqual(M.search(inside, "record", 40, {}).map(r => r.label), ["Record Audio", "Screenrecording"])
assert.deepEqual(M.search(inside, "night light", 40, {}).map(r => r.label), ["Nightlight On"])
assert.deepEqual(M.search(M.menuRows({ "system.lock": { label: "Lock", action: "l" },
  "clock": { label: "Calendar", aliases: ["clock"], action: "c" }, "idle": { label: "Stay Awake", aliases: ["idle lock"], action: "i" }
}, M.NO_CONDITIONS), "lock", 40, {}).map(r => r.label), ["Lock", "Stay Awake", "Calendar"])

// Everyday words: a synonym finds the menu's name for it, filler is ignored, a row holding most of
// the words still shows, keys are words, and a synonym is a whole word ("up" is not Update's).
const everydayMenu = {
  install: { label: "Install" }, "install.ai": { label: "AI", action: "ai" },
  update: { label: "Update", action: "u" }, "system.lock": { label: "Lock", action: "omarchy-lock-screen" }
}
const everyday = M.withBindings(M.panelRows(M.PANELS).concat(M.menuRows(everydayMenu, M.NO_CONDITIONS)),
  M.bindRows("SUPER CTRL + L → Lock screen\texec\tomarchy-lock-screen\n" +
  "XF86AudioRaiseVolume → Volume up\texec\tvol +5\n"), everydayMenu)
const first = q => (M.search(everyday, q, 40, {})[0] || {}).label
assert.equal(first("wifi"), "Network")
assert.equal(first("open the wifi settings"), "Network")
assert.equal(first("install software"), "Install")
assert.equal(first("super l"), "Lock")
assert.equal(first("louder"), "Volume up")
assert.ok(!M.search(everyday, "louder", 40, {}).some(r => r.label === "Update"), "louder found Update")
assert.deepEqual(M.search(everyday, "the pizza", 40, {}), [], "filler alone found rows")
// Omarchy's search-only words, which unlike aliases are no menu routes, are search words here too.
assert.equal((M.search(M.menuRows({ "trigger.awake": { label: "Stay Awake", searchTerms: ["caffeine"], action: "a" } },
  M.NO_CONDITIONS), "caffeine", 40, {})[0] || {}).label, "Stay Awake")

// An Update row restarts or resets; it follows rows matching as well unless the query names its
// place, by its menu or its submenu's title: "wifi" opens Network, "restart wifi" restarts it.
const repairs = M.panelRows(M.PANELS).concat(M.menuRows({ update: { label: "Update" },
  "update.hardware": { label: "Hardware", title: "Restart" },
  "update.hardware.wifi": { label: "Wi-Fi", action: "omarchy-restart-wifi" } }, M.NO_CONDITIONS))
const leads = q => (M.search(repairs, q, 40, {})[0] || {}).label
assert.equal(leads("wifi"), "Network")
assert.equal(leads("restart wifi"), "Wi-Fi")
assert.equal(leads("update wifi"), "Wi-Fi")
// Keyboard shortcuts are the keybindings to look up, ahead of the Keyboard submenu's, which edits them.
const bindings = M.menuRows({ "learn.keybindings": { label: "Keybindings", action: "show" },
  "setup.keyboard": { label: "Keyboard" }, "setup.keyboard.keybindings": { label: "Keybindings", action: "edit" } },
  M.NO_CONDITIONS)
assert.deepEqual(M.search(bindings, "show me my keyboard shortcuts", 40, {}).map(M.keyOf),
  ["learn.keybindings", "setup.keyboard.keybindings"])
// The wheel's own shortcut is a keyboard shortcut too.
const withSettings = bindings.concat(M.settingRows(M.SHORTCUT, false, [], M.SKIPPED, 0, true, M.PAUSE_KEY))
assert.equal(M.keyOf(M.search(withSettings, "wheely keyboard shortcut", 40, {})[0]), "setting:shortcut")

// An independent scorer keeps stable ties in input order and returns original rows.
function reference(rows, query, limit, uses) {
  const sep = /[^\p{L}\p{M}\p{N}]+/gu
  const q = query.trim().toLowerCase()
  const squashed = q.replace(sep, "")
  if (!squashed) return []
  const typed = q.split(sep).filter(Boolean)
  const meant = typed.filter(t => !(t in M.FILLER))
  const terms = meant.length ? meant : typed
  const also = terms.map(t => Object.hasOwn(M.SYNONYMS, t) ? M.SYNONYMS[t].split(" ") : [])
  const spaced = q.replace(sep, " ").trim()
  const tokens = text => {
    const low = String(text || "").toLowerCase()
    return low.split(sep).filter(Boolean).concat(low.replace(sep, ""))
  }
  // 1: starts a word, or is a synonym's whole word or the ident's; 2: inside a word; 0: absent.
  const holds = (words, ident, t, n) => words.some(w => w.startsWith(t)) || also[n].some(a => words.includes(a))
    || ident.includes(t) ? 1 : words.some(w => w.includes(t)) ? 2 : 0
  const held = rows.map((entry, i) => {
    const words = tokens(entry.keywords + (entry.keys ? " " + entry.keys : "")), ident = tokens(entry.ident)
    const how = terms.map((t, n) => holds(words, ident, t, n))
    return how.some(Boolean) ? { entry, i, how } : null
  }).filter(Boolean)
  const weight = terms.map((t, n) => {
    const df = held.filter(h => h.how[n]).length
    return df ? Math.log(1 + rows.length / df) : 0
  })
  const total = weight.reduce((a, w) => a + w, 0)
  return held.map(({ entry, i, how }) => {
    const cover = how.reduce((a, h, n) => h ? a + weight[n] : a, 0) / total
    if (cover < M.PARTIAL) return null
    const label = entry.label.toLowerCase().replace(sep, "")
    const labelTokens = tokens(entry.label)
    const labelWords = " " + entry.label.toLowerCase().replace(sep, " ").trim() + " " + label + " "
    const inside = how.includes(2)
    const repair = entry.repair && !terms.some((t, n) => holds(tokens(entry.repair), [], t, n) === 1) ? 1 : 0
    const rank = entry.kind === M.KIND.window && !inside || label.startsWith(squashed) ? 0
      : inside ? 4 : labelWords.includes(" " + spaced) ? 1
      : terms.some((t, n) => holds(labelTokens, [], t, n) === 1) ? 2 : 3
    return { entry, order: [-cover, repair, rank, -(uses[M.keyOf(entry)] || 0), entry.kind, label === squashed ? 0 : 1,
      entry.recency || 0, entry.label.length, i] }
  }).filter(Boolean).sort((a, b) => {
    for (let i = 0; i < a.order.length; i++) if (a.order[i] !== b.order[i]) return a.order[i] - b.order[i]
    return 0
  }).slice(0, limit).map(hit => hit.entry)
}

const labels = ["Wi-Fi", "Wifi Settings", "Lock", "Lockscreen Designs", "Alacritty", "Visual Studio Code",
  "System Monitor", "Open Files", "Files", "éclair", "हिन्दी", "Телеграм", "Audio Output", "Music", "---"]
function fixture(renamed = false) {
  const menu = {}
  menu.update = { label: "Update", title: "Restart" }
  for (let i = 0; i < 200; i++) menu[(i % 4 ? "test.item" : "update.item") + i] = {
    label: labels[i % labels.length], aliases: ["utility", "screen", "system"],
    description: "Menu " + i, action: "action " + i
  }
  const apps = labels.map((label, i) => ({ entry: { id: "org.example.App-" + i,
    name: renamed ? "Renamed " + label : label, genericName: "App " + i, keywords: ["utility"] } }))
  const windows = labels.map((title, i) => ({ title, address: String(i), wayland: { appId: "App-" + i },
    lastIpcObject: { focusHistoryID: i % 3 } }))
  return M.panelRows(M.PANELS.concat(M.EXTRAS)).concat(M.menuRows(menu, M.NO_CONDITIONS),
    M.liveRows({ apps, windows, focusOrder: [] }), M.styles(labels, "", labels, ""))
}
const queries = ["", "  ", "a", "app", "ap", "0", "wifi", "wi fi", "wi-fi", "restart wifi", "update lock", "lock",
  "lockscreen",
  "files", "open f", "system", "sys m", "audio output", "screen", "utility", "renamed", "é", "हिन्दी", "тел",
  "---", "...", "  LOCK  ", "@#", "zzzz", "visual code", "audio - o", "acrit", "itor"]
let checked = 0
for (const renamed of [false, true]) {
  const rows = fixture(renamed)
  for (let round = 0; round < 3; round++) {
    const uses = {}
    rows.forEach((e, i) => { uses[M.keyOf(e)] = (i * 17 + round * 13) % 23; e.recency = (i + round) % 7 })
    for (const query of round % 2 ? [...queries].reverse() : queries) {
      for (const limit of [0, 1, 8, 40, 1000]) {
        const expected = reference(rows, query, limit, uses)
        const actual = M.search(rows, query, limit, uses)
        assert.deepEqual(actual, expected, `${query}, ${limit}, round ${round}`)
        actual.forEach((entry, i) => assert.equal(entry, expected[i]))
        checked++
      }
    }
  }
}

// Exercise the production refresh path after its live inputs change in place.
const desktop = { id: "org.example.editor", name: "Old Editor" }
const top = { title: "Old Document", address: "123", wayland: { appId: desktop.id } }
const root = { staticRows: [], styleRows: [], settingRows: [], manualRows: [], focusOrder: [], menuItems: {},
  bindRows: M.bindRows("SUPER + N → New thing\texec\tnew action\n"),
  appLibrary: { sortedEntries: () => [{ entry: desktop }] } }
const rebuild = method(wheelSource, "rebuildIndex", { root, MenuIndex: M, Hyprland: { toplevels: { values: [top] } } })
rebuild()
const previous = M.search(root.index, "old", 40, {})
assert.equal(previous.length, 2)
assert.equal(M.search(root.index, "thing", 40, {})[0].label, "New thing", "the binding is not a row")
desktop.name = "New Editor"; top.title = "New Document"
root.menuItems = { new: { label: "New Menu", action: "new action" } }
root.staticRows = M.menuRows(root.menuItems, M.NO_CONDITIONS)
rebuild()
assert.equal(M.search(root.index, "old", 40, {}).length, 0)
assert.equal(M.search(root.index, "new", 40, {}).length, 3)
assert.equal(M.search(root.index, "thing", 40, {})[0].label, "New Menu",
  "the binding did not join the menu row that runs its command")
assert.deepEqual(previous.map(e => e.label), ["Old Document", "Old Editor"])
console.log(`ok: ${checked} wheel searches preserve ordering, matching, ties, and live scores; production refresh replaces cached rows`)

// Apps match their generic name and full id tail; the focus handler keeps window recency.
{
  const live = M.liveRows({ apps: [{ entry: { id: "org.mozilla.firefox", name: "Firefox", genericName: "Web Browser" } },
                                   { entry: { id: "org.gnome.Nautilus", name: "Files" } }], windows: [], focusOrder: [] })
  assert.deepEqual(["browser", "nautilus", "naut"].map(q => M.search(live, q, 40, {}).map(r => r.label).join()), ["Firefox", "Files", ""])
  const focused = new Function("root", wheelSource.match(/^  onActiveWindowChanged: \{([^]*?)^  }/m)[1])
  const w = { focusOrder: ["a", "b", "c"], activeWindow: { address: "b" } }
  focused(w); w.activeWindow = null; focused(w)
  assert.deepEqual(w.focusOrder, ["b", "a", "c"], "window recency lost its order")
}
console.log("ok: apps by generic name and id, and window recency")
