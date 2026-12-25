const assert = require("node:assert/strict")
const { read, library, method, keymap } = require("./qml.js")
const F = library("plugins/xpo.files/FilesIndex.js")
const M = library("plugins/xpo.wheel/MenuIndex.js")

const source = read("plugins/xpo.files/Files.qml")
const calls = []
const root = { editing: true, dirty: true, saving: null, opened: true, enter: d => calls.push(d),
  focusedScreen: () => null, claimPending() {}, leaveEdit() { this.editing = false } }
const scope = { root, ops: { note: t => calls.push(t) },
  preview: { focusEditor: () => calls.push("editor focus") },
  keys: { forceActiveFocus() {} }, Qt: { callLater: fn => fn() } }
const open = method(source, "open", scope)
open('{"dir":"/home/test/other","select":"new.txt"}')
assert.equal(root.pending, undefined)
assert.equal(root.editing, true)
assert.equal(calls.length, 2)
root.dirty = false; root.saving = "pending write"
open('{"dir":"/home/test/other"}')
assert.equal(root.pending, undefined)
root.saving = null
open('{"dir":"/home/test/other","select":"new.txt"}')
assert.equal(root.editing, false)
assert.equal(root.pending, "new.txt")
assert.ok(calls.includes("/home/test/other"))
let hides = 0
const close = method(source, "close", scope)
root.shell = { hide: () => { hides++; close() } }
close()
assert.equal(root.opened, false)
assert.equal(hides, 1)
console.log("ok: navigation preserves dirty/pending edits; self-close does not recurse")

// Ctrl+T pops the overlay out into a window the shell no longer counts as open, and
// back again. A summon raises the window, and moves it only when a path asks.
const popped = []
const win = { opened: true, windowed: false, editing: false, filter: "", naming: "",
  get shown() { return this.opened || this.windowed }, focusedScreen: () => null,
  dir: "/home/test/here", shell: { hide: id => popped.push("hide " + id) },
  raise: () => popped.push("raise"), enter(d) { this.dir = d }, claimPending() {} }
const winScope = { root: win, keys: { forceActiveFocus() {} }, Qt: { callLater: fn => fn() } }
win.popOut = method(source, "popOut", winScope)
win.close = method(source, "close", winScope)
const winKey = keymap("plugins/xpo.files/FilesKeys.js", win, { doomed: "" }, {})
winKey("Key_T", 1 << 26)
assert.equal(win.windowed, true)
assert.equal(win.opened, false)
assert.deepEqual(popped, ["hide xpo.files"], "the shell forgets the overlay once")
winKey("Key_Escape")
assert.deepEqual(popped, ["hide xpo.files"], "a window does not close on Escape")
winKey("Key_T", 1 << 26)
assert.equal(win.opened, true, "ctrl+t again brings the overlay back")
assert.equal(win.windowed, false)
winKey("Key_T", 1 << 26)
const winOpen = method(source, "open", winScope)
winOpen("{}")
assert.equal(win.dir, "/home/test/here", "a bare summon keeps the window's place")
winOpen('{"dir":"/home/test/there","select":"a.txt"}')
assert.equal(win.dir, "/home/test/there")
assert.equal(win.pending, "a.txt")
assert.equal(win.opened, false, "a summon never reopens the overlay over the window")
assert.deepEqual(popped.slice(2), ["raise", "raise"])
console.log("ok: ctrl+t pops out and back; the window ignores Escape, keeps its place, and is raised")

const opsSource = read("plugins/xpo.files/FilesOps.qml")
const busy = { root: { note: text => calls.push(text) }, filer: { running: true } }
method(opsSource, "run", busy)(["cp"], {})
assert.equal(busy.root.op, undefined)
assert.match(calls.at(-1), /still running/)

const listSource = read("plugins/xpo.files/FilesList.qml")
// Hover only tints; a click selects and a double click opens, neither while naming or editing.
assert.doesNotMatch(listSource, /onPositionChanged|onEntered/, "hovering a row selects it")
const mouse = name => new Function("root", "entry", listSource.match(new RegExp(name + ":\\s*([^\\n]+)"))[1])
assert.match(listSource, /onClicked: mouse => root\.click\(entry\.index, mouse\.modifiers\)/)
const activated = [], row = { index: 4, modelData: { name: "picked" } }
const rows = Array.from({ length: 6 }, (_, i) => ({ name: "r" + i, path: "/d/r" + i }))
const marking = () => ({ marked: {}, mark(list, on) { list.forEach(e => { if (on) this.marked[e.path] = true; else delete this.marked[e.path] }) } })
const clicked = Object.assign({ index: 0, pending: "gone", naming: "", editing: false, rows, sel: rows[0] }, marking())
const operations = { activate: entry => activated.push(entry) }
const click = (panel, i, modifiers) =>
  method(listSource, "click", { root: { panel }, Qt: { ControlModifier: 1 << 26, ShiftModifier: 1 << 25 } })(i, modifiers || 0)
click(clicked, 4)
assert.deepEqual([clicked.index, clicked.pending, activated, clicked.marked], [4, "", [], {}], "a click must select, and only select")
click(clicked, 1, 1 << 26)
assert.deepEqual([clicked.index, Object.keys(clicked.marked)], [1, ["/d/r1"]], "a ctrl+click must select and mark its row")
click(clicked, 1, 1 << 26)
assert.deepEqual(clicked.marked, {}, "a second ctrl+click must unmark the row")
click(clicked, 3, 1 << 25)
assert.deepEqual([clicked.index, Object.keys(clicked.marked)], [3, ["/d/r1", "/d/r2", "/d/r3"]], "a shift+click marks from the selection")
mouse("onDoubleClicked")({ operations, panel: clicked }, row)
assert.deepEqual(activated, [row.modelData], "a double click does not open the row")
for (const busy of [{ naming: "rename" }, { editing: true }]) {
  const held = Object.assign({ index: 0, pending: "", naming: "", editing: false, rows, sel: rows[0] }, marking(), busy)
  click(held, 4, 1 << 26)
  assert.deepEqual([held.index, held.marked], [0, {}], "a click moved the selection away from the row being " + (held.naming ? "renamed" : "edited"))
}
mouse("onDoubleClicked")({ operations, panel: { naming: "rename" } }, row)
assert.equal(activated.length, 1, "a double click opened a row mid-rename")
assert.match(source, /FilesList\s*\{[^}]*operations:\s*ops/s,
  "Files.qml does not hand its operations object to the list")

const wheel = { root: { opened: true, bin: "", home: "/home/test", folders: ["/mnt"], countUse() {},
  dismiss(immediate) { assert.equal(immediate, true); this.queued() }, slices: [], copy: text => calls.push(text), shell: {
  summon: (id, payload) => calls.push([id, JSON.parse(payload)]),
  toggle() { throw new Error("navigation must summon") }
} }, unmap: { running: false }, MenuIndex: M,
  Quickshell: { execDetached: argv => calls.push([...argv]) },
  Hyprland: { dispatch: expression => calls.push(["dispatch", expression]) } }
wheel.root.act = method(read("plugins/xpo.wheel/Wheel.qml"), "act", wheel)
const runRow = method(read("plugins/xpo.wheel/Wheel.qml"), "run", wheel)
runRow({ path: "/home/test/new.txt" })
assert.equal(calls.at(-1)[0], "xpo.files")
assert.equal(calls.at(-1)[1].select, "new.txt")
assert.equal(wheel.root.launched, "xpo.files", "a browser opened from a path has no wheel to return to")
runRow({ path: "/mnt/share/movie.mkv" })
assert.deepEqual(calls.at(-1), ["xpo.files", { dir: "/mnt/share", select: "movie.mkv" }], "a searched folder skipped the browser")
runRow({ path: "/srv/movie.mkv" })
assert.deepEqual(calls.at(-1), ["omarchy-open-path", "/srv/movie.mkv"], "a path outside the roots went to the browser")
// A plugin's helpers are not on PATH, so the wheel and Files run them from its own bin/.
wheel.root.bin = "/plugins/xpo.wheel/bin/"
runRow({ path: "/srv/movie.mkv" })
assert.equal(calls.at(-1)[0], "/plugins/xpo.wheel/bin/omarchy-open-path")
const opener = {}
method(read("plugins/xpo.files/FilesOps.qml"), "activate", { root: { panel: { bin: "/plugins/xpo.wheel/bin/" } }, opener })({ path: "/home/test/a" })
assert.deepEqual([[...opener.command], opener.running], [["/plugins/xpo.wheel/bin/omarchy-open-path", "/home/test/a"], true])
runRow({ copy: "42" })
assert.equal(calls.at(-1), "42")
runRow({ dispatch: "hl.dsp.window.pseudo()" })
assert.deepEqual(calls.at(-1), ["dispatch", "hl.dsp.window.pseudo()"])
console.log("ok: busy operations report refusal; wheel paths summon the browser, answers are copied, Lua binds dispatch")

// The browser's whole rule: bare keys drive the list, shift drives the preview.
const scrolls = []
const browser = {
  rows: Array.from({ length: 100 }, (_, i) => ({ name: "row" + i })),
  index: 40, listPage: 10, editing: false, naming: "", listShown: true,
  move(step) { this.index = (this.index + step + this.rows.length) % this.rows.length }
}
const preview = { pageStep: 7, panStep: 3, scrollBy: d => scrolls.push(d),
  scrollTo: f => scrolls.push("to" + f), scrollAcross: d => scrolls.push("x" + d) }
browser.goTo = method(source, "goTo", { root: browser })
const key = keymap("plugins/xpo.files/FilesKeys.js", browser, { doomed: "" }, preview)
key("Key_End");      assert.equal(browser.index, 99)
key("Key_Home");     assert.equal(browser.index, 0)
key("Key_PageUp");   assert.equal(browser.index, 0, "a page off the top clamps")
key("Key_PageDown"); assert.equal(browser.index, 10)
browser.index = 95
key("Key_PageDown"); assert.equal(browser.index, 99, "a page off the end clamps")
assert.deepEqual(scrolls, [], "no bare key reaches the preview")
const shift = 1 << 25
key("Key_PageDown", shift); key("Key_PageUp", shift)
key("Key_Home", shift);     key("Key_End", shift)
key("Key_Right", shift);    key("Key_Left", shift)
assert.deepEqual(scrolls, [7, -7, "to0", "to1", "x3", "x-3"])
assert.equal(browser.index, 99, "no shifted key reaches the list")
// Ctrl+Enter is a terminal in the folder being browsed; Enter alone still opens the selection.
const browsed = []
const terminalScope = { root: { panel: { dir: "/home/test/My Dir", close: () => browsed.push("closed") } },
  Quickshell: { execDetached: argv => browsed.push([...argv]) } }
terminalScope.root.launch = method(read("plugins/xpo.files/FilesOps.qml"), "launch", terminalScope)
const terminalOps = { doomed: "", activate: () => browsed.push("open"),
  terminal: method(read("plugins/xpo.files/FilesOps.qml"), "terminal", terminalScope) }
const browserKey = keymap("plugins/xpo.files/FilesKeys.js", browser, terminalOps, preview)
browserKey("Key_Return", 1 << 26); browserKey("Key_Return")
assert.deepEqual(browsed, ["closed", ["uwsm-app", "--", "xdg-terminal-exec", "--dir=/home/test/My Dir"], "open"])
console.log("ok: browser bare keys drive the list, shift drives the preview, ctrl+enter opens a terminal")

// With the list hidden, bare keys scroll the preview and ← brings the list back.
scrolls.length = 0
browser.index = 5; browser.listShown = false; browser.lineHeight = 3; browser.up = () => scrolls.push("went up")
key("Key_Down"); key("Key_Home")
assert.deepEqual(scrolls, [9, "to0"], "a bare key missed the preview")
assert.equal(browser.index, 5, "a bare key moved the hidden list")
key("Key_Left")
assert.equal(browser.listShown, true, "← did not bring the list back")
browser.listShown = false; browser.filter = "a"
key("Key_Backspace")
assert.equal(browser.filter, "", "backspace kept the typed character")
assert.equal(browser.listShown, false, "deleting a character brought the list back")
key("Key_Backspace")
assert.equal(browser.listShown, true, "backspace did not bring the list back")
assert.deepEqual(scrolls, [9, "to0"], "← or backspace went up instead of showing the list")
key("Key_Down")
assert.equal(browser.index, 6, "the list did not take the keys back")
console.log("ok: a hidden list leaves the keys to the preview; ← and backspace bring it back")
// Ctrl+D swaps a changed file's contents for its diff and back, leaving the list where it was.
browser.diffMode = false
key("Key_D", 1 << 26); assert.equal(browser.diffMode, true)
key("Key_D", 1 << 26); assert.equal(browser.diffMode, false)
assert.equal(browser.index, 6, "ctrl+d moved the list")
console.log("ok: ctrl+d toggles the diff")

// → steps into folders but never opens a file.
const opened = []
const stepper = { editing: false, naming: "", listShown: true, sel: { name: "notes.md", isDir: false } }
const stepKey = keymap("plugins/xpo.files/FilesKeys.js", stepper,
  { doomed: "", activate: e => opened.push(e.name) }, {})
stepKey("Key_Right")
assert.deepEqual(opened, [], "→ opened a file")
stepper.sel = { name: "docs", isDir: true }
stepKey("Key_Right")
assert.deepEqual(opened, ["docs"], "→ did not enter a folder")
console.log("ok: → enters folders but opens no file")

// Backspace is one key with three jobs, taken in order: shorten the filter,
// walk up a directory, leave for the wheel. Home is the floor, so the press
// that cannot go up is the one that goes back.
const walk = { home: "/home/test", dir: "/home/test/a/b", filter: "ab",
  editing: false, naming: "", listShown: true, left: 0,
  up() { this.dir = F.parentOf(this.dir) }, toWheel() { this.left++ } }
const walkKey = keymap("plugins/xpo.files/FilesKeys.js", walk, { doomed: "" }, {})
walkKey("Key_Backspace"); assert.equal(walk.filter, "a", "the filter goes first")
walkKey("Key_Backspace"); assert.equal(walk.filter, "")
walkKey("Key_Backspace"); assert.equal(walk.dir, "/home/test/a")
walkKey("Key_Backspace"); assert.equal(walk.dir, "/home/test")
assert.equal(walk.left, 0, "nothing leaves while there is somewhere to go")
walkKey("Key_Backspace"); assert.equal(walk.left, 1, "home has nowhere left but out")
assert.equal(walk.dir, "/home/test", "and it does not climb past home on the way")
console.log("ok: backspace shortens, then climbs, then leaves for the wheel")

// Going up lands on the folder just left, not on whichever row sorts first.
const climber = { home: "/home/test", dir: "/home/test/a/docs", folders: ["/mnt"],
  enter(d) { this.dir = F.within(d, ["/home/test", "/mnt"]); this.pending = "" } }
const climb = method(source, "up", { root: climber, FilesIndex: F })
climb()
assert.equal(climber.dir, "/home/test/a")
assert.equal(climber.pending, "docs", "going up forgot the folder it came from")
climber.dir = "/home/test"
climb()
assert.equal(climber.pending, "", "home has nothing above it to land on")
climber.dir = "/mnt/share"
climb()
assert.deepEqual([climber.dir, climber.pending], ["/mnt", "share"])
climb()
assert.deepEqual([climber.dir, climber.pending], ["/home/test", "/mnt"], "above another root lies home, on its row")
assert.equal(F.within("/mnt2", ["/home/test", "/mnt"]), "/home/test", "a root matched a sibling")
// Dot segments are collapsed before the jail, so a typed .. cannot climb past the floor.
assert.equal(F.within("/home/test/../", ["/home/test", "/mnt"]), "/home/test", "a typed .. climbed past home")
assert.equal(F.within("/home/test/a/../b/./", ["/home/test"]), "/home/test/b/", "a typed path lost its trailing slash")
assert.equal(F.within("/mnt/../etc", ["/home/test", "/mnt"]), "/home/test", "a typed .. left a root")
assert.equal(F.within("/home/test//docs", ["/home/test"]), "/home/test/docs", "doubled slashes survived")
assert.deepEqual([F.display("/home/test", "/home/test"), F.display("/home/test/docs", "/home/test"),
  F.display("/home/test2/x", "/home/test")], ["~", "~/docs", "/home/test2/x"], "a sibling of home wore the tilde")
// Outside home the first crumb keeps its root slash, as the root's row at home reads.
assert.deepEqual([F.crumbs("/mnt/media", "/home/test"), F.crumbs("/home/test/docs", "/home/test"), F.crumbs("/", "/home/test")],
  [["/mnt", "media"], ["~", "docs"], ["/"]], "a root outside home lost its slash")
// Home lists the roots outside it, by full path, and only home does.
const listed = dir => F.withRoots([{ name: "a" }], dir, "/home/test", ["/mnt", "/home/test/inside"]).map(e => e.name)
assert.deepEqual([listed("/home/test"), listed("/home/test/"), listed("/mnt")], [["a", "/mnt"], ["a", "/mnt"], ["a"]],
  "a root outside home is unreachable from it, or shows where it should not")
console.log("ok: going up selects the folder it came from")

// A click in a folder's preview enters that folder and lands on the entry; a double click opens it.
const openedPicks = [], entry = { name: "b.txt", path: "/home/test/docs/b.txt" }
const picker = { showsDir: true, naming: "", previewEntries: [], dirRows: 1, dirPaneChars: 80, dirLimit: 400,
  settledSel: { path: "/home/test/docs" }, enter(d) { this.dir = d; this.pending = ""; this.index = 0 } }
const pickScope = { root: picker, ops: { activate: e => openedPicks.push(e) },
  FilesIndex: { columnEntry: (entries, rows, chars, limit, column, line) => column === 0 && line === 1 ? entry : null } }
const pick = method(source, "pickPreview", pickScope), openPicked = method(source, "openPicked", pickScope)
picker.previewEntry = method(source, "previewEntry", pickScope)
pick(0, 1)
assert.deepEqual([picker.dir, picker.pending, picker.index], ["/home/test/docs", "b.txt", -1], "a click did not land on the entry")
openPicked()
assert.deepEqual(openedPicks, [entry], "a double click did not open the entry")
picker.dir = "/home/test"; pick(0, 5)
assert.deepEqual([picker.dir, picker.picked], ["/home/test", null], "a click on no entry moved the list")
openPicked()
assert.deepEqual(openedPicks, [entry, null], "a double click on no entry opened the last one")
picker.naming = "rename"; pick(0, 1)
assert.deepEqual([picker.dir, picker.picked], ["/home/test", null], "a click mid-rename moved the list")
picker.picked = entry; openPicked()
assert.equal(openedPicks.length, 2, "a double click mid-rename opened the entry")
picker.naming = ""; picker.showsDir = false; pick(0, 1)
assert.equal(picker.picked, null, "a click on a file's preview picked an entry")
console.log("ok: a click in a folder's preview lands on its entry, a double click opens it")

// A leading / starts the path from the folder being browsed.
const typist = { home: "/home/test", dir: "/home/test/xpo/docs", filter: "", index: 3,
  editing: false, naming: "", listShown: true }
const typeKey = keymap("plugins/xpo.files/FilesKeys.js", typist, { doomed: "" }, {})
typeKey("Key_Slash", 0, "/")
assert.equal(typist.filter, "/xpo/docs/", "/ reset the path to home")
typeKey("Key_Slash", 0, "/")
assert.equal(typist.filter, "/xpo/docs//", "a later / is just a character")
typist.filter = ""; typist.dir = typist.home
typeKey("Key_Slash", 0, "/")
assert.equal(typist.filter, "/", "at home / is home")
typist.filter = ""; typist.dir = "/mnt/share"
typeKey("Key_Slash", 0, "/")
assert.equal(typist.filter, "/", "outside home / is home")
console.log("ok: / starts the path where you are")

// A key typed while going up waits for the parent is the user's choice; the landing gives way.
typist.pending = "gone"; typist.index = -1
typeKey("Key_G", 0, "g")
assert.equal(typist.pending, "", "typing left the landing armed to jump the filtered rows")
assert.equal(typist.index, 0)
console.log("ok: typing during a landing cancels it")

// Space plays a selected video; Shift+Space still types.
let toggles = 0, mutes = 0
const viewer = { filter: "movie", index: 7, editing: false, naming: "", listShown: true, showsVideo: true }
const viewKey = keymap("plugins/xpo.files/FilesKeys.js", viewer, { doomed: "" }, { togglePlay() { toggles++ }, toggleMute() { mutes++ } })
viewKey("Key_Space", 0, " ")
assert.deepEqual([toggles, viewer.filter, viewer.index], [1, "movie", 7], "Space did not toggle the video")
viewKey("Key_Space", 1 << 25, " ")
assert.deepEqual([toggles, viewer.filter], [1, "movie "], "Shift+Space did not type a space")
viewer.showsVideo = false; viewer.showsAudio = true
viewKey("Key_Space", 0, " ")
assert.deepEqual([toggles, viewer.filter], [2, "movie "], "Space did not toggle the song")
viewer.showsVideo = true; viewer.showsAudio = false
console.log("ok: Space plays a selected video or song, Shift+Space types")
viewKey("Key_M", 1 << 27, "m")
assert.deepEqual([mutes, viewer.filter], [1, "movie "], "Alt+M did not toggle the sound")
viewKey("Key_M", 0, "m")
assert.deepEqual([mutes, viewer.filter], [1, "movie m"], "a bare m did not type")
console.log("ok: Alt+M toggles a video's sound, m types")

// Ctrl+C copies text picked in the preview before the entries, and Esc lets go of it first.
const held = [], notes = [], picking = { picked: "two lines", copies: 0, copyPicked() { this.copies++ }, letGo() { this.picked = "" } }
const reader = { editing: false, naming: "", menu: null, marks: [], targets: ["entry"], filter: "" }
const readKey = keymap("plugins/xpo.files/FilesKeys.js", reader, { doomed: "", hold: t => held.push(t), note: n => notes.push(n) }, picking)
readKey("Key_C", 1 << 26)
assert.deepEqual([picking.copies, notes, held], [1, ["copied"], []], "Ctrl+C did not copy the picked text")
readKey("Key_Escape")
assert.equal(picking.picked, "", "Esc did not let go of the picked text")
readKey("Key_C", 1 << 26)
assert.deepEqual(held, [["entry"]], "with nothing picked Ctrl+C no longer takes the entries")
console.log("ok: Ctrl+C copies picked preview text, Esc lets go")
