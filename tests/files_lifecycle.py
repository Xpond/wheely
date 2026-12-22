"""Closed file panels must not restart previews when their directory changes or keep a folder listed,
and popping out into a window must keep the preview it had. Rows follow every change to the directory, query and order."""


def check(files, run, block, line):
    run("files-lifecycle", '''
  property bool opened: false
  property bool windowed: false
  property var shell: null
  property var sel: null
  property var settledSel: null
  property bool editing: false
  property bool dirty: false
  property bool discarding: false
  property string naming: ""
  property int stage: 0
  property var entries: []
  readonly property var listedEntries: entries
  property string query: ""
  property string order: "name"
  property string home: "/home"
  property string dir: "/home/big"
  function enter(next) { root.dir = next }
  QtObject { id: ops; property string doomed: "" }
  QtObject { id: preview; function focusEditor() {} }
  function readChanges() {}
  QtObject { id: gitStatus; function cancel() {} }
  QtObject { id: statusSoon; function stop() {} }
  function check(ok, message) {
    if (!ok) { console.error("FAIL", message); Qt.exit(1) }
  }
''' + line(files, r"^  readonly property bool shown: .*") + line(files, r"^  readonly property var orderedEntries: .*")
        + line(files, r"^  readonly property var rows: .*")
        + "\n".join(block(files, pattern) for pattern in [r"^  onSelChanged: \{", r"^  onShownChanged: \{",
                                                          r"^  Timer \{\n    id: settle", r"^  function popOut\(\) \{"]) + '''
  Component.onCompleted: {
    entries = [{ name: "zAlpha", size: 9, isDir: false },
               { name: "alpha", size: 2, isDir: false }]
    query = "alpha"
    check(rows[0].name === "alpha", "prefix ordering")
    order = "size"
    check(rows[0].name === "zAlpha", "order change did not rebuild sorting")
    entries = [{ name: "newAlpha", size: 3, isDir: false }]
    check(rows.length === 1 && rows[0].name === "newAlpha", "directory update left stale rows")
    query = "missing"
    check(rows.length === 0, "query change left stale rows")
    query = ""
    check(rows.length === 1, "clearing query lost full listing")
    sel = ({ path: "initial" })
  }
  Timer { interval: 120; running: true; repeat: true; onTriggered: {
    switch (root.stage++) {
    case 0:
      root.check(!root.settledSel, "initial closed selection started preview")
      root.opened = true; break
    case 1:
      root.check(root.settledSel === root.sel, "opening did not preview cached selection")
      root.sel = ({ path: "lone-step" })
      var lone = root.sel
      root.check(root.settledSel === lone, "a lone step waited")
      root.sel = ({ path: "visible-change" })
      root.check(root.settledSel === lone, "a step right after another did not wait"); break
    case 2:
      root.check(root.settledSel === root.sel, "visible selection did not settle")
      root.editing = root.dirty = root.discarding = true; root.naming = "rename"
      root.opened = false
      root.sel = ({ path: "hidden-change" }); break
    case 3:
      root.check(!root.settledSel, "hidden directory update restarted preview")
      root.check(!root.editing && !root.dirty && !root.discarding && !root.naming,
                 "close retained editing, dirty, discard or naming state")
      root.check(root.dir === root.home, "close left the folder listed")
      root.dir = "/home/big"
      root.opened = true; break
    case 4:
      root.check(root.settledSel === root.sel, "reopen did not preview updated selection")
      root.sel = ({ path: "pending" }); root.opened = false; break
    case 5:
      root.check(!root.settledSel, "close did not cancel pending preview")
      root.opened = true; break
    case 6:
      root.editing = root.dirty = root.discarding = true; root.naming = "new"
      root.dir = "/home/big"
      root.popOut()
      root.check(root.settledSel === root.sel, "popping out dropped the preview")
      root.check(root.editing && root.dirty && root.discarding && root.naming === "new",
                 "popping out discarded active editing state")
      root.check(root.dir === "/home/big", "popping out left the folder")
      root.sel = ({ path: "windowed-change" }); break
    case 7:
      root.check(root.settledSel === root.sel, "windowed selection did not settle")
      root.sel = ({ path: "closing" }); root.windowed = false; break
    case 8:
      root.check(!root.settledSel, "closing the window did not cancel pending preview")
      root.check(!root.editing && !root.dirty && !root.discarding && !root.naming,
                 "closing the window retained editing state")
      console.log("PASS"); Qt.quit()
    }
  } }
''')

    # A save that reorders the folder, or a file landing above, must not move an edit, a naming or
    # the menu's row; a row gone from under its menu closes the menu.
    run("files-rows-hold-edit", '''
  property int index: 0
  property var settledSel: null
  property bool editing: false
  property string naming: ""
  property var menu: ({ open: false, entry: null, closed: 0, close() { this.open = false; this.closed++ } })
  property var entries: []
  readonly property var listedEntries: entries
  property string query: ""
  property string order: "date"
  function claimPending() {}
  function file(name, modified) { return { name: name, path: "/d/" + name, modified: modified, isDir: false } }
  function check(ok, message) {
    if (!ok) { console.error("FAIL", message); Qt.exit(1) }
  }
''' + line(files, r"^  readonly property var orderedEntries: .*") + line(files, r"^  readonly property var rows: .*")
        + line(files, r"^  readonly property var sel: .*\n.*") + block(files, r"^  onRowsChanged: \{") + '''
  Timer { interval: 50; running: true; onTriggered: {
    entries = [file("a", 2000), file("b", 1000)]
    index = 1; settledSel = sel; editing = true
    entries = [file("a", 2000), file("b", 3000)]
    check(sel.path === "/d/b", "a save that made the file newest moved the edit to another file")
    editing = false; naming = "rename"
    entries = [file("a", 2000), file("b", 3000), file("c", 4000)]
    check(sel.path === "/d/b", "a new file above moved the rename to another file")
    naming = ""
    entries = [file("a", 2000), file("b", 3000), file("c", 5000), file("d", 6000)]
    check(sel.path === "/d/c", "browsing rows no longer stay by position")
    settledSel = sel; naming = "copy"
    entries = entries.concat([file("e", 7000)])
    check(sel.path === "/d/c", "a new file above moved a duplicate's naming to another file")
    naming = ""; index = 3; menu.open = true; menu.entry = sel
    entries = entries.concat([file("f", 8000)])
    check(sel.path === "/d/b", "a new file above moved the menu's row")
    entries = entries.filter(e => e.name !== "b")
    check(menu.closed === 1 && !menu.open, "the menu outlived its row")
    // A menu on an entry of a folder's preview keeps that folder selected, and no row is its own.
    index = 1; settledSel = sel; menu.open = true; menu.aside = true; menu.entry = { path: "/d/x/inner" }
    entries = entries.concat([file("g", 9000)])
    check(sel.path === settledSel.path && menu.open, "a menu on a preview's entry moved the selection or closed")
    console.log("PASS"); Qt.quit()
  } }
''')
