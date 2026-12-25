"""Reactive wheel query, history, launch and menu reload behavior."""
import json
import os
import re
import subprocess


def check(wheel, base, run, block, line):
    # Real keys reach the field and its key map: typing edits the query, Ctrl+W puts the query and
    # caret back through the binding and queryAt, Enter runs the result and Esc clears. The real
    # field, minus its styling, and the real query handler are the fixture.
    field = re.search(r"^( +)TextInput \{\n +id: searchInput$.*?^\1}", wheel, re.S | re.M).group()
    (base / "field").mkdir()
    (base / "field/tst_field.qml").write_text('''import QtQuick
import QtTest
import "../MenuKeys.js" as MenuKeys
Item {
  id: root
  property string query: ""
  property string editing: ""
  property bool editingRing: false
  property string listing: ""
  property bool windowed: false
  property bool reading: false
''' + line(wheel, r"^  readonly property bool searching:.*$") + '''
  property var results: [{ action: "picked" }]
  property int resultIndex: 0
  property int resultTop: 0
  property int ran: 0
  function run(e) { if (e) root.ran++ }
''' + line(wheel, r"^  property alias queryAt:.*$") + block(wheel, r"  onQueryChanged: \{") + "\n"
        + "".join(l for l in field.splitlines(True) if not re.search(r"\b(Style|Color|Util)\.", l)) + '''
  TestCase {
    name: "QueryField"
    when: windowShown
    function test_keys() {
      for (const c of "fire fox") keyClick(c)
      compare(root.query, "fire fox", "typing missed the query")
      keyClick(Qt.Key_W, Qt.ControlModifier)
      compare(searchInput.text + "|" + searchInput.cursorPosition, "fire |5", "Ctrl+W lost the text or caret")
      keyClick(Qt.Key_Return)
      compare(root.ran, 1, "Enter never reached the wheel")
      keyClick(Qt.Key_Escape)
      compare(searchInput.text, "", "Esc did not clear the field")
    }
  }
}
''')
    # Qt 6's runner: the one on PATH may be Qt 5's.
    result = subprocess.run(["/usr/lib/qt6/bin/qmltestrunner", "-input", str(base / "field")],
                            env=dict(os.environ, QT_QPA_PLATFORM="offscreen", QT_QPA_PLATFORMTHEME="generic"),
                            capture_output=True, text=True, timeout=10)
    assert result.returncode == 0, result.stdout + result.stderr
    print("ok: query-field")

    # History opens from its own search, so the query clears before the list shows; typing then
    # leaves history for search, while a folder list keeps its typing. The real handlers are the fixture.
    run("history-open", '''
  property string query: "history"
  property string listing: ""
  property int resultIndex: 3
  property int resultTop: 0
''' + block(wheel, r"  onQueryChanged: \{") + "\n" + block(wheel, r"  function edit\(") + '''
  Timer { interval: 1; running: true; onTriggered: {
    root.edit({ setting: "history" })
    if (root.listing + "|" + root.query !== "history|") {
      console.error("FAIL history did not open from its own search", root.listing, root.query); Qt.exit(1); return
    }
    root.query = "l"
    if (root.listing !== "") { console.error("FAIL typing stayed in history"); Qt.exit(1); return }
    root.query = ""; root.listing = "folders"; root.query = "/m"
    if (root.listing !== "folders") { console.error("FAIL typing left a folder list"); Qt.exit(1); return }
    console.log("PASS"); Qt.quit()
  } }
''')

    # A pick unmaps immediately, then executes on the next tick so its target can receive focus.
    # Late input after unmapping must not run a second pick.
    run("launch-after-unmap", '''
  property bool opened: true
  property bool shown: true
  property var queued: null
  property string fileAction: "run"
  property int fadeDuration: 130
  property var backdrop: []
  property QtObject shell: QtObject {
    function releasePopout(owner) {}
    function hide(id) {}
    function panelSurfaceVisible(shown) { root.backdrop.push(shown) }
  }
  property var slices: []
  property int launchedAt: -1
  property string editing: ""
  property real daylight: 0
  property real charge: 0
  property real hold: 0
  property int markWait: 0
  property real markOpacity: 0
  property var copied: []
  property int picks: 0
  function countUse(e) { root.picks++ }
  function copy(text) { root.copied.push(text) }
  function dropScan() {}
  QtObject { id: spin; function stop() {} }
''' + "\n".join(block(wheel, pattern) for pattern in [r"  function run\(", r"  function act\(", r"  function close\(",
                                                      r"  Timer \{\n    id: unmap", r"  function dismiss\(",
                                                      r"  onOpenedChanged: \{"]) + '''
  Timer { interval: 1; running: true; onTriggered: {
    root.run({ copy: "first" }); root.run({ copy: "second" })
    if (root.opened || unmap.running || root.copied.length) {
      console.error("FAIL pick did not defer until after immediate unmap"); Qt.exit(1)
    }
  } }
  Timer { interval: 60; running: true; onTriggered: {
    if (JSON.stringify(root.copied) + root.picks !== '["first"]1' || root.backdrop.join() !== "false") {
      console.error("FAIL", JSON.stringify(root.copied), root.picks); Qt.exit(1)
    } else { console.log("PASS"); Qt.quit() }
  } }
''')

    # The wheel's condition scan as it runs: the script, its re-asking, and the menu's settling.
    conditions = (line(wheel, r"^  readonly property var conditions:.*$") + block(wheel, r"  Process {\n    id: conditionScan")
                  + "\n" + block(wheel, r"  function checkConditions\(") + "\n"
                  + line(wheel, r"^  Timer { id: menuSettle;.*$") + line(wheel, r"^  onMenuItemsChanged:.*$"))

    # A check asked for while one runs has to run once that one ends, with the newer script, and
    # an answer that comes back unchanged must rebuild nothing.
    run("conditions-recheck", '''
  property var menuItems: ({ slow: { label: "Slow", action: "s", when: "sleep 0.3" } })
  property string conditionText: ""
  property int changes: 0
  property int settled: -1
  onConditionsChanged: root.changes++
''' + conditions + '''
  Component.onCompleted: root.checkConditions()
  Timer { interval: 100; running: true; onTriggered:
    root.menuItems = MenuIndex.merge(root.menuItems, { quick: { label: "Quick", action: "q", when: "true" } }) }
  Timer { interval: 1200; running: true; onTriggered: {
    if (!root.conditions.when.quick) { console.error("FAIL the check asked mid-run was lost"); Qt.exit(1); return }
    root.settled = root.changes
    root.checkConditions()
  } }
  Timer { interval: 2200; running: true; onTriggered: {
    if (root.changes !== root.settled) { console.error("FAIL an unchanged answer rebuilt"); Qt.exit(1) }
    else { console.log("PASS"); Qt.quit() }
  } }
''')

    # A find from a script or an agent answers from the rows as the wheel last read them, so a toggle
    # switched since then reads wrong. reread runs what opening the wheel runs, and checking says "yes"
    # until every answer is in: the real checks, reread's other reads stood in by commands that end.
    flag = base / "agent-flag"
    reread = block(wheel, r"  function reread\(")
    reads = "".join('  Process { id: %s; command: ["true"] }\n' % p for p in re.findall(r"(\w+)\.running = true", reread))
    run("conditions-agent-recheck", '''
  property var menuItems: ({ flag: { label: "Flag", action: "f", when: "sleep 0.3; [[ -f ''' + str(flag) + ''' ]]" } })
  property string conditionText: ""
  FileView { id: flagFile; path: ''' + json.dumps(str(flag)) + '''; printErrors: false }
  QtObject { id: stock; property var item: ({ pluginList: pluginList }) }
''' + conditions + reads + reread + "\n" + block(wheel, r"  function checking\(") + '''
  Component.onCompleted: root.checkConditions()
  Timer { interval: 900; running: true; onTriggered: {
    if (root.conditions.when.flag || root.checking() !== "no") { console.error("FAIL the first check", root.checking()); Qt.exit(1); return }
    flagFile.setText("on")
    root.reread()
    if (root.checking() !== "yes") { console.error("FAIL checking said no as the checks began"); Qt.exit(1); return }
    waiting.start()
  } }
  Timer { id: waiting; interval: 50; repeat: true; property int left: 60; onTriggered: {
    if (root.checking() === "yes" && --left) return
    stop()
    if (!root.conditions.when.flag) { console.error("FAIL a find after the checks would read the old toggle"); Qt.exit(1) }
    else { console.log("PASS"); Qt.quit() }
  } }
''')

    # A pick that only bumps a count, as opening a submenu again does, rebuilds no setting rows.
    run("picks-keep-settings", '''
  property var uses: ({ a: 1 })
  property string shortcut: "SUPER + A"
  property var ringIds: null
  property var folders: []
  property var skipped: []
  property bool panelsCentered: true
  property bool animatedThemeInstalled: false
  property string pauseKey: ""
  property string depthTrail: "Off"
  property int rebuilt: 0
  onSettingRowsChanged: root.rebuilt++
''' + line(wheel, r"^  readonly property int picks:.*$") + line(wheel, r"^  readonly property var settingRows:.*\n.*\n.*$") + '''
  Timer { interval: 10; running: true; onTriggered: {
    root.rebuilt = 0
    root.uses = MenuIndex.withPick(root.uses, "a")
    var bumped = root.rebuilt
    root.uses = MenuIndex.withPick(root.uses, "b")
    if (bumped !== 0 || root.rebuilt !== 1) { console.error("FAIL rebuilt", bumped, root.rebuilt); Qt.exit(1) }
    else { console.log("PASS"); Qt.quit() }
  } }
''')

    # The menu arrives a file at a time as the shell starts; the pieces share one check.
    run("conditions-settle", '''
  property var menuItems: ({})
  property string conditionText: ""
  property int runs: 0
''' + conditions + '''
  Connections { target: conditionScan; function onRunningChanged() { if (conditionScan.running) root.runs++ } }
  Timer { interval: 40; running: true; repeat: true; property int piece: 0; onTriggered: {
    var add = {}; add["piece" + piece] = { label: "Piece", action: "p", when: "true" }
    root.menuItems = MenuIndex.merge(root.menuItems, add)
    if (++piece === 4) stop()
  } }
  Timer { interval: 900; running: true; onTriggered: {
    if (root.runs !== 1 || !root.conditions.when.piece3) { console.error("FAIL", root.runs, "checks for one menu"); Qt.exit(1) }
    else { console.log("PASS"); Qt.quit() }
  } }
''')

    # Saving the user's menu shows at once, and an entry taken out of it is gone, not merged over.
    menus = base / "menus"
    menus.mkdir()
    (menus / "default.jsonc").write_text('{"system": {"label": "System"}, "system.lock": {"label": "Lock", "action": "l"}}')
    (menus / "user.jsonc").write_text('{"notes": {"label": "Notes", "action": "n"}}')
    default_menu = block(wheel, r'  FileView {\n    path: root\.omarchyPath \+ "/default/omarchy/omarchy-menu\.jsonc"')
    user_menu = block(wheel, r'  FileView {\n    path: Quickshell\.env\("HOME"\) \+ "/\.config/omarchy/extensions/omarchy-menu\.jsonc"')
    run("menu-reload", '''
  property var defaultMenu: ({})
  property var userMenu: ({})
  property string lockText: ""
  property string toolText: ""
  readonly property string bin: ""
''' + line(wheel, r"^  readonly property var menuItems:[^\n]*\n.*$")
        + default_menu.replace('root.omarchyPath + "/default/omarchy/omarchy-menu.jsonc"', json.dumps(str(menus / "default.jsonc")))
        + "\n" + user_menu.replace('Quickshell.env("HOME") + "/.config/omarchy/extensions/omarchy-menu.jsonc"', json.dumps(str(menus / "user.jsonc"))) + '''
  FileView { id: editor; path: ''' + json.dumps(str(menus / "user.jsonc")) + '''; atomicWrites: true }
  Timer { interval: 400; running: true; onTriggered: {
    if (!root.menuItems.notes || !root.menuItems["system.lock"]) { console.error("FAIL menus did not load"); Qt.exit(1); return }
    editor.setText('{"todo": {"label": "Todo", "action": "t"}}')
  } }
  Timer { interval: 1400; running: true; onTriggered: {
    var ids = Object.keys(root.menuItems).sort().join(" ")
    if (ids !== "logs.all logs.warnings setup.power setup.power.balanced setup.power.performance setup.power.power-saver "
        + "system system.lock todo") { console.error("FAIL", ids); Qt.exit(1) }
    else { console.log("PASS"); Qt.quit() }
  } }
''')

    (base / "shell/plugins/panels/stub").mkdir(parents=True)
    (base / "shell/plugins/panels/stub/Icon.qml").write_text(
        "import QtQuick\nItem { property real iconSize; property color color; width: iconSize; height: iconSize }\n")
    # Incubate results before attaching their window, as the plugin loader does. Appearing under
    # a stationary pointer must not select; real movement and clicks still select and run rows.
    run("results-pointer", '''
  property int searchHeight: 48
  property int searchWidth: 480
  property int resultWidth: 560
  property int resultHeight: 44
  property int resultCap: 8
  property int resultTop: 0
  property int resultIndex: 0
  property int fadeDuration: 0
  property bool searching: false
  property var results: [0, 1, 2, 3].map(i => ({ label: "Result " + i, icon: "x", trail: "App" }))
  property var beads: root.results
  property string emptyText: ""
  property string editing: ""
  property string editNote: ""
  property string omarchyPath: ''' + json.dumps(str(base)) + '''
  property real backdrop: 0
  property color selectedFill: "blue"
  property color surfaceFill: "black"
  property color surfaceEdge: "gray"
  property color cometColor: "white"
  property string ran: ""
  function run(row) { root.ran = row.label }
''' + line(wheel, r"^  property point hoverAt: .*") + block(wheel, r"  function hoverMoved\(") + '''
  Pointer { id: pointer }
  Window { width: 800; height: 600; visible: true; Item { id: stage; anchors.fill: parent } }
  Loader {
    id: stack
    asynchronous: true
    sourceComponent: Component { WheelResults { wheel: root } }
    onLoaded: item.parent = stage
  }
  function find(item, wanted) {
    var out = []
    item.children.forEach(c => { if (wanted(c)) out.push(c); out.push(...root.find(c, wanted)) })
    return out
  }
  function cards() { return root.find(stack.item, c => !!c.modelData) }
  function center(row) {
    var card = root.cards()[row]
    return card.mapToItem(stage, card.width / 2, card.height / 2)
  }
  Timer { interval: 200; running: true; onTriggered: {
    var p = root.center(2)
    pointer.mouseMove(stage, p.x, p.y, -1, Qt.NoButton, Qt.NoModifier)
    root.searching = true
  } }
  Timer { interval: 400; running: true; onTriggered: {
    if (root.resultIndex !== 0) { console.error("FAIL stationary pointer stole selection"); Qt.exit(1); return }
    var p = root.center(2)
    pointer.mouseMove(stage, p.x + 1, p.y, -1, Qt.NoButton, Qt.NoModifier)
    if (root.resultIndex !== 2) { console.error("FAIL hovering a result did not select it"); Qt.exit(1); return }
    p = root.center(1)
    pointer.mouseClick(stage, p.x, p.y, Qt.LeftButton, Qt.NoModifier, -1)
    if (root.ran !== "Result 1") { console.error("FAIL clicking a result did not run it"); Qt.exit(1); return }
    // New rows reuse the cards, and the cards past them hide.
    var before = root.cards()
    root.results = [{ label: "Submenu", icon: "x", trail: "Menu", node: "a" }, { label: "4", copy: "4", icon: "=", trail: "" },
                    { label: "Shortcut", icon: "k", trail: "SUPER + A", setting: "shortcut" }]
    var after = root.cards()
    if (after.length !== before.length || after.some((c, i) => c !== before[i])) { console.error("FAIL rebuilt the cards"); Qt.exit(1); return }
    if (after.map(c => c.visible).join() !== "true,true,true,false,false,false,false,false") {
      console.error("FAIL shown", after.map(c => c.visible)); Qt.exit(1); return
    }
    // A card that drew a panel's own mark, then a row with a glyph, lines its label up with the rest.
    root.results = [{ label: "Mark", icon: "", iconFile: "stub/Icon.qml", trail: "Panel" }, { label: "Plain", icon: "x", trail: "App" }]
  } }
  Timer { interval: 600; running: true; onTriggered: root.results = [{ label: "Help", icon: "?", trail: "Manual" }, { label: "Plain", icon: "x", trail: "App" }] }
  Timer { interval: 800; running: true; onTriggered: {
    var x = root.cards().slice(0, 2).map(c => root.find(c, k => k.visible && k.text === c.modelData.label)[0].mapToItem(c, 0, 0).x)
    if (x[0] !== x[1]) { console.error("FAIL a reused card's label sat at", x[0], "not", x[1]); Qt.exit(1); return }
    console.log("PASS"); Qt.quit()
  } }
''')
