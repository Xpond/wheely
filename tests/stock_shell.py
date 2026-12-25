"""The wheel's stand-in for our shell patches, over the plugin API Omarchy itself ships."""
import json
import os
from pathlib import Path


def check(repo, wheel, base, run, block):
    # On a wheely desktop the installed API is the patched one; the stock copy the patch was made from is not.
    api = Path(os.environ.get("OMARCHY_PATH", "/usr/share/omarchy")) / "shell/services/PluginShellApi.qml"
    if "closePeers" in api.read_text():
        api = repo / "patches/orig/services/PluginShellApi.qml"
    folder = base / "stockshell"
    browser = folder / "browser"
    browser.mkdir(parents=True)
    (folder / "PluginShellApi.qml").write_text(api.read_text())
    (folder / "MenuIndex.js").write_text((repo / "plugins/xpo.wheel/MenuIndex.js").read_text())
    source = (repo / "plugins/xpo.wheel/StockShell.qml").read_text()
    # The backdrop's windows need Wayland; what shows them does not.
    windows = block(source, r"  Variants \{")
    assert "visible: stock.backdropShown" in windows and "Commons.Color.menu.scrim" in windows
    source = source.replace(windows, "").replace('"../xpo.files"', '"browser"')
    (folder / "StockShell.qml").write_text(source.replace("import qs.Commons as Commons\n", "").replace("import Quickshell.Wayland\n", ""))
    (browser / "Probe.js").write_text(".pragma library\nvar files = null\n")
    (browser / "Files.qml").write_text('''import QtQuick
import "Probe.js" as Probe
Item {
  property string bin: ""
  property string wheelId: ""
  property bool opened: false
  property bool dirty: false
  property string payload: ""
  function open(p) { payload = p; opened = true; Probe.files = this }
  function close() { if (!dirty) opened = false }
}
''')
    plugins = [
        {"id": "wheely", "name": "Wheely", "kinds": ["overlay", "menu"], "enabled": True, "firstParty": False},
        {"id": "omarchy.network", "name": "Network", "kinds": ["bar-widget"], "enabled": True, "firstParty": True},
        {"id": "omarchy.audio", "name": "Audio", "kinds": ["bar-widget"], "enabled": False, "firstParty": True},
        {"id": "omarchy.menu", "name": "Menu", "kinds": ["menu"], "enabled": True, "firstParty": True},
        {"id": "alice.network", "name": "Alice", "kinds": ["bar-widget"], "enabled": True, "firstParty": False, "clonedFrom": "omarchy.network"},
        {"id": "third.counter", "name": "Counter", "kinds": ["bar-widget"], "enabled": True, "firstParty": False},
        {"id": "third.radar", "name": "Radar", "kinds": ["bar-widget", "panel"], "enabled": True, "firstParty": False},
        {"id": "third.off", "name": "Off", "kinds": ["panel"], "enabled": False, "firstParty": False}]
    stubs, calls = folder / "bin", folder / "calls"
    stubs.mkdir()
    for name in ("omarchy-shell", "hyprctl", "omarchy-notification-send"):
        (stubs / name).write_text(f'''#!/bin/bash
echo "{name} $*" >> {calls}
[[ "$*" == "shell listPlugins" ]] && cat <<'EOF'
{json.dumps(plugins)}
EOF
exit 0
''')
        (stubs / name).chmod(0o755)

    run("stock-shell", '''
  property var failures: []
  property var hidden: []
  function check(ok, message) { if (!ok) failures = failures.concat([message]) }

  // What the wheel gives its stand-in, and the wheel's own hook that puts it in the shell's place.
  readonly property string pluginId: "wheely"
  property bool standalone: true
  property var savedShortcut: null
  property bool unused: true
  readonly property int backdrop: 50
  readonly property string shortcut: "SUPER + Z"
  readonly property string bin: "/checkout/bin/"
  property bool opened: false
  function open() { if (root.shell.closePeers().clear) root.opened = true }
  function dismiss() { root.opened = false; root.shell.hide(root.pluginId) }
  function rebuildIndex() {}
  property var shell: null
''' + block(wheel, r"  onShellChanged: if \(") + '''
  Loader { id: stock; active: false; sourceComponent: StockShell { wheel: root } }

  PluginShellApi {
    id: api
    pluginId: "wheely"
    appLibrary: ({ apps: true })
    _hide: function (id) { root.hidden = root.hidden.concat([id]); return true }
  }
  Component.onCompleted: { root.shell = api; root.savedShortcut = "" }
  Timer { interval: 400; running: true; onTriggered: {
    const shell = root.shell
    check(shell !== api && shell.appLibrary.apps, "Omarchy's API was not stood in for, or lost its apps")
    check(String(shell.panels().map(p => p.id + ":" + p.source)) ===
      "omarchy.network:omarchy.network,alice.network:omarchy.network,third.radar:third.radar", "panels " + shell.panels().map(p => p.id))

    // Opening closes the rest: the shell lets go of the wheel first, or hideAll would take it too.
    shell.panelSurfaceVisible(true)
    shell.toggle("wheely", "{}")
    check(root.opened && String(root.hidden) === "wheely", "the wheel did not open, or the shell still held it")
    check(shell.closePeers().clear && root.hidden.length === 1, "a wheel already up closed the panels again")
    shell.toggle("wheely", "{}")
    check(!root.opened, "a second press did not close the wheel")

    // Files comes along, on the one backdrop, and an unsaved edit in it keeps the wheel shut.
    shell.panelSurfaceVisible(false)
    shell.summon("xpo.files", "{\\"dir\\":\\"/tmp\\"}")
    const files = Probe.files
    check(files.opened && files.payload === "{\\"dir\\":\\"/tmp\\"}" && files.bin === "/checkout/bin/" && files.wheelId === "wheely", "Files did not open with its path, helpers and wheel")
    check(shell.isPluginOpen("xpo.files") && !shell.isPluginOpen("omarchy.network"), "the return from Files is lost")
    files.dirty = true
    root.open()
    check(!root.opened && files.opened, "the wheel opened over an unsaved edit")
    files.dirty = false
    root.open()
    check(root.opened && !files.opened, "the wheel opened over Files")
    check(shell.backdropShown, "the backdrop blinked between surfaces")
    shell.summon("omarchy.network", "{}")
    late.start()
  } }
  Timer { id: late; interval: 300; onTriggered: {
    check(!root.shell.backdropShown, "the backdrop outlived the wheel and Files")
    if (root.failures.length) { console.error("FAIL", JSON.stringify(root.failures)); Qt.exit(1) }
    else { console.log("PASS"); Qt.quit() }
  } }
''', {"PATH": f"{stubs}:{os.environ['PATH']}"}, imports='import "stockshell"\nimport "stockshell/browser/Probe.js" as Probe',
        expected=(r"quickshell\.service\.upower: Could not connect", r"quickshell\.(dbus|bluetooth)"))
    log = calls.read_text().splitlines()
    assert log.count("omarchy-shell -q shell summon omarchy.network {}") == 1, log
    assert "omarchy-shell -q shell hideAll" in log and not any("shell summon xpo" in c or "shell summon wheely" in c or "shell toggle" in c for c in log), log
    keyed = [c for c in log if c.startswith("hyprctl")]
    assert len(keyed) == 1 and keyed[0].startswith('hyprctl eval hl.unbind("SUPER + Z") hl.bind("SUPER + Z", hl.dsp.global("xpo.wheel:toggle")'), log
    assert "blur = true" in keyed[0], keyed
    assert [c for c in log if "notification" in c] == ["omarchy-notification-send -g 󱥸 Press SUPER + Z to open Wheely"], log
    print("ok: over Omarchy's own API the wheel opens panels by command, brings Files along, binds its key once, and names it when new")
