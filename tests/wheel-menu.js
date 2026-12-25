const assert = require("node:assert/strict")
const { read, method } = require("./qml.js")
const { M, wheelSource, binding, derive } = require("./wheel-source.js")

// Trailing commas go, a comma inside a string stays, as in a picked file's path.
assert.deepEqual(JSON.parse(JSON.stringify(M.parse('// note\n{ "file:/h/a, }.txt": 2, "q\\", ]": [1, 2,], "end\\\\": {"x": 1,}, }'))),
  { "file:/h/a, }.txt": 2, 'q", ]': [1, 2], "end\\": { x: 1 } })

// "lock" locks first until the designs row is picked more; the designs show only in its submenu.
const lockMenu = M.merge({ system: { label: "System" }, "system.lock": { label: "Lock", action: "omarchy-system-lock" },
  style: { label: "Style" } }, M.lockItems(["rally", "wallpaper"]))
const lockRows = M.menuRows(lockMenu, M.NO_CONDITIONS)
assert.deepEqual(M.search(lockRows, "lock", 40, {}).map(e => e.label), ["Lock", "Lockscreen Designs"])
assert.deepEqual(M.search(lockRows, "lock", 40, { "style.lockscreen": 9 }).map(e => e.label), ["Lockscreen Designs", "Lock"])
// A picked row beats an unpicked one of an earlier kind: "loc" finds Lock before LocalSend.
const localSend = { label: "LocalSend", appId: "localsend", kind: M.KIND.app, keywords: "LocalSend" }
assert.equal(M.search(lockRows.concat([localSend]), "loc", 40, { "system.lock": 1 })[0].label, "Lock")
// Picks never lift a weaker match: "br" finds Brave before Files, whose keywords say browser.
const brave = { label: "Brave", appId: "brave", kind: M.KIND.app, keywords: "Brave" }
const filesPanel = { label: "Files", plugin: "xpo.files", kind: M.KIND.slice, keywords: "Files browser" }
assert.deepEqual(M.search([filesPanel, brave], "br", 40, { "xpo.files": 105 }).map(e => e.label), ["Brave", "Files"])
// A pick moves its key last, through the file too.
let picks = {}
for (const k of ["system.lock", "file:/home/test/a.txt", "setting:ring", "gone", "system.lock"]) picks = M.withPick(picks, k)
assert.deepEqual(Object.entries(JSON.parse(JSON.stringify(picks))),
  [["file:/home/test/a.txt", 1], ["setting:ring", 1], ["gone", 1], ["system.lock", 2]])
assert.deepEqual(M.search(lockRows, "rally", 40, {}), [])
assert.deepEqual(M.childrenOf(lockMenu, "style.lockscreen", M.NO_CONDITIONS).map(e => [e.label, e.action]),
  [["Rally", "omarchy-lock-design set 'rally'"], ["Wallpaper", "omarchy-lock-design set 'wallpaper'"]])
console.log("ok: \"lock\" finds Lock, then one Lockscreen Designs row whose submenu sets a design")

// Omarchy takes `aliases` as one string or a list, and a bar widget as its bare id.
const aliased = M.menuRows({ notes: { label: "Notes", action: "notes", aliases: "memo" },
  todo: { label: "Todo", action: "todo", aliases: ["tasks"] } }, M.NO_CONDITIONS)
assert.deepEqual(M.search(aliased, "memo", 40, {}).map(r => r.label), ["Notes"])
assert.deepEqual(M.search(aliased, "tasks", 40, {}).map(r => r.label), ["Todo"])
assert.deepEqual(M.panels(M.barWidgets(JSON.stringify({ bar: { layout: {
  left: ["omarchy.audio"], right: [{ id: "omarchy.network" }, "omarchy.power"] } } }))).map(p => p.plugin),
  ["omarchy.audio", "omarchy.network", "omarchy.power", "omarchy.clipboard"])
console.log("ok: a string alias and a bare-id bar widget read as Omarchy reads them")

// Any script's letters are words; a query of symbols alone matches nothing.
const scripts = ["Телеграм", "日本語入力", "Café Bar", "Wi-Fi", "ⲁⲗⲫⲁ"].map(label => ({ label, kind: M.KIND.app, keywords: label }))
assert.deepEqual(["тел", "日本", "café", "bar", "wifi", "ⲁⲗ", "++", "—"].map(q => M.search(scripts, q, 40, {}).map(r => r.label)),
  [["Телеграм"], ["日本語入力"], ["Café Bar"], ["Café Bar"], ["Wi-Fi"], ["ⲁⲗⲫⲁ"], [], []])
console.log("ok: non-Latin names are found, and a symbol-only query matches nothing")

// A holding `checked` marks its row wherever it shows, as do the current theme and font, and an
// icon keeps the font it is drawn in.
const defaults = { setup: { label: "Setup" }, "setup.browser": { label: "Browser" },
  "setup.browser.brave": { label: "Brave", action: "b", when: "w", checked: "c" },
  "setup.browser.zen": { label: "Zen", action: "z", checked: "c", icon: "", iconFont: "omarchy" } }
const answered = M.parseConditions("setup.browser.brave:w\nsetup.browser.brave:c\n", defaults)
const browsers = M.childrenOf(defaults, "setup.browser", answered)
assert.deepEqual(browsers.map(e => e.label), ["Brave ✓", "Zen"])
assert.equal(browsers[1].iconFont, "omarchy")
const marked = M.menuRows(defaults, answered)
assert.deepEqual(M.search(marked, "brave", 40, {}).map(r => r.label), ["Brave ✓", "Zen"],
  "the current choice did not bring the other choices, which are its way off")
assert.deepEqual(M.search(marked, "zen", 40, {}).map(r => r.label), ["Zen"], "an unticked choice brought its group")
assert.deepEqual(M.search(marked, "brave", 1, {}).map(r => r.label), ["Brave ✓"], "the limit was exceeded")
for (const delegate of ["WheelResults.qml", "WheelRing.qml"])
  assert.match(read("plugins/xpo.wheel/" + delegate), /font\.family: \w+\.modelData\.iconFont \|\| Style\.font\.menuFamily/,
    delegate + " draws every icon in the menu font")
assert.deepEqual(M.styles(["Catppuccin", "Osaka Jade"], "Osaka Jade", ["Geist"], "Geist")
  .map(r => r.label + "|" + r.action), ["Catppuccin|omarchy theme set 'Catppuccin'",
  "Osaka Jade ✓|omarchy theme set 'Osaka Jade'", "Geist ✓|omarchy font set 'Geist'"])
assert.deepEqual(M.lockItems([]), {}, "designs not listed yet made an empty submenu")
console.log("ok: checked rows and the current theme and font are marked; icons keep their font")

const logMenu = M.merge({ system: { label: "System" } }, M.LOGS)
assert.deepEqual(M.search(M.menuRows(logMenu, M.NO_CONDITIONS), "logs", 40, {}).map(e => e.label), ["Logs", "Log Warnings"])
assert.deepEqual(M.childrenOf(logMenu, "", M.NO_CONDITIONS).map(e => e.label), ["System"], "logs joined a ring")
console.log("ok: the logs are one search away, yet no ring shows them")

// Omarchy switches power profiles only in its Power panel, which a desktop's bar hides. Setup › Power
// lists those this machine has, ticked as the one in use; a search for power opens it, picking none.
const powerMenu = M.merge({ setup: { label: "Setup" } }, M.powerItems())
const powerCond = M.parseConditions("setup.power.power-saver:w\nsetup.power.balanced:w\nsetup.power.balanced:c\n", powerMenu)
assert.deepEqual(M.childrenOf(powerMenu, "setup.power", powerCond).map(e => e.label + "|" + e.action),
  ["Power Saver|omarchy-powerprofiles-set autodetect power-saver", "Balanced ✓|omarchy-powerprofiles-set autodetect balanced"])
assert.equal(M.search(M.menuRows(powerMenu, powerCond), "power", 40, {})[0].node, "setup.power", "a search for power picked a profile")
assert.equal(M.search(M.menuRows(powerMenu, powerCond), "power profile", 40, {})[0].node, "setup.power")
console.log("ok: Setup › Power lists this machine's profiles, ticks the one in use, and leads a search for power")

// Search takes every panel the live bar can open, whether or not it has a disc.
const indexed = { staticRows: M.panelRows(M.OVERLAYS.concat(M.EXTRAS)),
  styleRows: [], bindRows: [], settingRows: M.settingRows(M.SHORTCUT, false, [], M.SKIPPED), manualRows: [], menuItems: {},
  focusOrder: [], appLibrary: null,
  shell: { panels: () => [
    { id: "omarchy.weather", name: "Weather", source: "omarchy.weather" },
    { id: "alice.audio", name: "Alice Audio", source: "omarchy.audio" },
    { id: "third.notes", name: "Notes", source: "third.notes" },
    { id: "xpo.files", name: "Files", source: "xpo.files" }] } }
const rebuildIndex = method(wheelSource, "rebuildIndex",
  { root: indexed, MenuIndex: M, Hyprland: { toplevels: { values: [] } } })
rebuildIndex()
const hits = query => M.search(indexed.index, query, 40, {}).map(r => r.plugin)
assert.ok(hits("weather").includes("omarchy.weather"), "Weather is not searchable")
assert.ok(hits("audio").includes("alice.audio"), "a clone is not searchable by its source")
assert.ok(hits("notes").includes("third.notes"), "a third-party panel is not searchable")
assert.equal(indexed.index.find(r => r.plugin === "alice.audio").icon, M.PANELS[0].icon,
  "a clone lost its source's mark")
assert.ok(indexed.index.find(r => r.plugin === "third.notes").icon, "an unknown panel has no mark")
assert.equal(indexed.index.filter(r => r.plugin === "xpo.files").length, 1,
  "a panel with a fixed search row was listed twice")
assert.ok(!M.panels(null).some(p => p.plugin === "omarchy.weather"), "Weather joined the ring")
indexed.shell = {}
rebuildIndex()
assert.equal(indexed.index.length, indexed.staticRows.length + indexed.settingRows.length,
  "a facade without panels() fills search")
console.log("ok: every panel the bar can open is searchable, on the ring or not")

// The default ring draws the bar's panels that search has, so Power without a battery is no dead slice.
indexed.shell = { panels: () => [{ id: "omarchy.audio", name: "Audio", source: "omarchy.audio" }] }
rebuildIndex()
Object.assign(indexed, { ringIds: null, panels: M.panels({ "omarchy.audio": true, "omarchy.power": true }) })
derive(indexed, "ringKeys", "ring")
assert.deepEqual(indexed.ring.map(r => r.label), ["Audio", "Clipboard"])
assert.deepEqual(indexed.ringKeys, ["omarchy.audio", "omarchy.power", "omarchy.clipboard"], "a hidden slice lost its place")
indexed.shell = { panels: () => [] }
rebuildIndex()
assert.deepEqual(indexed.ring.map(r => r.label), ["Audio", "Power", "Clipboard"], "a bar that does not say what it opens emptied the ring")
console.log("ok: the ring leaves out what the bar cannot open")

{
  // History lists picks newest first in the results, a file by its path, and leaves out keys that name
  // nothing today and settings, which older wheels counted as picks; Del has no list to remove from, an
  // empty history says so, and a submenu picked from it leaves the list rather than being added to one.
  const hist = { listing: "history", query: "", mode: "", uses: picks, home: "/home/test",
    index: lockRows.concat(M.settingRows(M.SHORTCUT, false, [], M.SKIPPED)) }
  assert.deepEqual(binding("results", { root: hist, MenuIndex: M }).map(r => r.label), ["Lock", "a.txt"])
  assert.deepEqual([binding("listed", { root: hist }), binding("emptyText", { root: hist })], [[], "Nothing picked yet"])
  const added = []
  const hr = { opened: true, listing: "history", editingRing: false, path: [], trail: [], countUse() {}, addEntry(e) { added.push(e) } }
  for (const name of ["run", "enter", "up"]) hr[name] = method(wheelSource, name, { root: hr, spin: { restart() {} }, unmap: { running: false } })
  hr.run({ node: "system", label: "System" })
  assert.deepEqual([added.length, hr.listing, hr.path.join(".")], [0, "", "system"], "a submenu from history was added, or kept the list")
  // Going up retraces the route: a submenu jumped to from search returns where the search began.
  hr.run({ node: "style.bar" })
  assert.deepEqual([hr.up(), hr.path.join(".")], [true, "system"], "a jump went up to its menu parent, not back")
  hr.run({ node: "style" }); hr.run({ node: "style.bar" })
  const route = [hr.up() && hr.path.join("."), hr.up() && hr.path.join("."), hr.up() && hr.path.join(".")]
  assert.deepEqual([route, hr.up()], [["style", "system", ""], false], "stepping back down a walked route lost a level")

}

// The extension file reads as Omarchy reads it: a null, a string or a list keeps the default instead
// of crashing the conditions, and a link opens its target's ring.
{
  const user = M.menuOf(`{ "s.full": null, "s.tool": "x", "s.bad": [1], "s.go": { "label": "Go", "target": "s.full" } }`)
  assert.deepEqual(Object.keys(user), ["s.go"])
  const items = M.merge({ s: { label: "Setup" }, "s.full": { label: "Full" }, "s.full.y": { label: "Y", action: "y" } }, user)
  M.conditionScript(items)
  const cond = M.parseConditions("", items)
  assert.deepEqual(M.childrenOf(items, "s", cond).map(e => [e.label, e.node]), [["Full", "s.full"], ["Go", "s.full"]])
  console.log("ok: the extension file reads as Omarchy reads it, and a link opens its target")
}

// Empty or failing submenus stay hidden; a submenu lists its direct children, and descriptions are searchable.
{
  const items = { s: { label: "Setup" }, "s.empty": { label: "Empty" }, "s.empty.x": { label: "X", action: "x", when: "a" },
    "s.full": { label: "Full" }, "s.full.y": { label: "Y", action: "y" }, "s.gone": { label: "Gone", when: "b" },
    "s.gone.z": { label: "Z", action: "z" }, "s.tool": { label: "Tool", action: "t", description: "screen ruler" } }
  const cond = M.parseConditions("s.tool:c\n", items)
  assert.deepEqual(M.childrenOf(items, "s", cond).map(e => [e.label, e.node || e.action]), [["Full", "s.full"], ["Tool ✓", "t"]],
    "a submenu showed empty, kept a failing one, or reached past its children")
  const rows = M.menuRows(items, cond)
  assert.deepEqual(M.search(rows, "ruler", 40, {}).map(r => r.label), ["Tool ✓"], "a description is not searchable")
  assert.deepEqual(rows.filter(r => r.node).map(r => r.label), ["Setup", "Full"], "search lost a submenu, or listed an empty one")
  const slices = path => binding("slices", { root: { menuItems: items, path, conditions: cond, ring: [{ label: "Home" }] }, MenuIndex: M })
  assert.deepEqual([slices([]).map(e => e.label), slices(["s"]).map(e => e.label)], [["Home"], ["Full", "Tool ✓"]],
    "the ring did not show home, or a submenu's own rows")
  const bar = { "p.top": { label: "Top" }, "p.bottom": { label: "Bottom" }, "p.left": { label: "Left" }, "p.right": { label: "Right" } }
  assert.deepEqual(M.ringSlices(bar, ["p"], M.NO_CONDITIONS, []).map(e => e.label), ["Top", "Right", "Bottom", "Left"],
    "a ring of directions does not sit where its labels point")
}
console.log("ok: submenus show what passes and list their own children, and descriptions search")

const toolMenu = M.merge({ remove: { label: "Remove" } }, M.toolItems(["antigravity-cli", "npm:@kilocode/cli"], ""))
assert.deepEqual(M.childrenOf(toolMenu, "remove.tool", M.NO_CONDITIONS).map(e => e.label + "|" + e.action),
  ["antigravity-cli|omarchy-launch-floating-terminal-with-presentation wheely-tool-remove 'antigravity-cli'",
   "@kilocode/cli|omarchy-launch-floating-terminal-with-presentation wheely-tool-remove 'npm:@kilocode/cli'"])
assert.match(M.toolItems(["agy"], "/plugin/bin/")["remove.tool.0"].action, / \/plugin\/bin\/wheely-tool-remove 'agy'$/)
assert.deepEqual(M.toolItems([], ""), {}, "no installed tools made an empty submenu")
console.log("ok: each installed Omarchy mise tool has a Remove row")
