pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Bluetooth
import Quickshell.Hyprland
import Quickshell.Io
import Quickshell.Services.UPower
import Quickshell.Wayland
import qs.Commons as Commons
import "../xpo.files" as Browser
import "MenuIndex.js" as MenuIndex

// Stands in for the shell where wheely's patches are not installed, as after `omarchy plugin add`:
// the calls they add to PluginShellApi.qml, made from what Omarchy's own shell lets a plugin do.
Scope {
  id: stock

  required property var wheel
  // Omarchy's own PluginShellApi.
  property var api: null
  readonly property var appLibrary: stock.api ? stock.api.appLibrary : null

  // Files is a plugin of its own only in the full install.
  Loader {
    id: files
    active: false
    sourceComponent: Browser.Files { bin: stock.wheel.bin; wheelId: stock.wheel.pluginId }
  }
  readonly property bool filesUp: !!files.item && files.item.opened

  // Omarchy lets a plugin open only itself, so other panels open through its command.
  function summon(id, payload) {
    if (id === stock.wheel.pluginId) stock.wheel.open()
    else if (id === "xpo.files") { files.active = true; files.item.open(payload) }
    else Quickshell.execDetached(["omarchy-shell", "-q", "shell", "summon", id, payload])
  }
  // Which other panels are open is not told, so one that is stays open.
  function toggle(id, payload) {
    if (id === stock.wheel.pluginId && stock.wheel.opened) stock.wheel.dismiss()
    else stock.summon(id, payload)
  }
  function hide(id) { return stock.api.hide(id) }
  function isPluginOpen(id) { return id === "xpo.files" && stock.filesUp }

  // Called as the wheel opens. hideAll would close the wheel too where the shell opened it, unless
  // the shell has let go of it first.
  function closePeers() {
    if (stock.wheel.opened) return { acted: false, clear: true }
    pluginList.running = true
    stock.api.hide(stock.wheel.pluginId)
    Quickshell.execDetached(["omarchy-shell", "-q", "shell", "hideAll"])
    const acted = stock.filesUp
    if (acted) files.item.close()
    // An unsaved edit keeps Files open, and the wheel hidden.
    return { acted: acted, clear: !stock.filesUp }
  }

  property var plugins: []
  // The bar hides these two without their hardware, and then they open nothing.
  function panels() {
    const battery = UPower.displayDevice && UPower.displayDevice.isPresent
    return MenuIndex.stockPanels(stock.plugins, stock.wheel.pluginId).filter(p =>
      (p.source !== "omarchy.power" || battery) && (p.source !== "omarchy.bluetooth" || Bluetooth.defaultAdapter))
  }
  onPluginsChanged: if (stock.wheel.opened) stock.wheel.rebuildIndex()
  Process {
    id: pluginList
    running: true
    command: ["omarchy-shell", "shell", "listPlugins"]
    stdout: StdioCollector { onStreamFinished: stock.plugins = MenuIndex.parse(text) }
  }

  // The bar has no popout slot to give.
  function claimPopout(owner) {}
  function releasePopout(owner) {}

  // The backdrop, as the patched bar draws it. It is held past a close, so it stays up from the
  // wheel to Files.
  property bool wheelUp: false
  function panelSurfaceVisible(shown) { stock.wheelUp = shown }
  readonly property bool backdropWanted: stock.wheelUp || stock.filesUp
  property bool backdropShown: false
  onBackdropWantedChanged: {
    if (stock.backdropWanted) { backdropHold.stop(); stock.backdropShown = true }
    else backdropHold.restart()
  }
  Timer { id: backdropHold; interval: 150; onTriggered: stock.backdropShown = false }
  Variants {
    model: Quickshell.screens
    delegate: PanelWindow {
      required property var modelData
      screen: modelData
      visible: stock.backdropShown
      color: Commons.Color.menu.scrim
      exclusionMode: ExclusionMode.Ignore
      mask: Region {}
      anchors { top: true; bottom: true; left: true; right: true }
      WlrLayershell.namespace: "omarchy-wheel-backdrop"
      WlrLayershell.layer: WlrLayer.Top
    }
  }

  // Added alone, the wheel has no block in hyprland.lua, so it gives the running Hyprland its key,
  // blur and layer rules, again after each reload, which forgets them.
  readonly property bool keyed: stock.wheel.standalone && stock.wheel.savedShortcut !== null
  Process {
    id: hyprSetup
    running: stock.keyed
    command: ["hyprctl", "eval", MenuIndex.hyprSetup(stock.wheel.shortcut, stock.wheel.backdrop > 0)]
  }
  Connections {
    target: Hyprland
    function onRawEvent(event) { if (event.name === "configreloaded" && stock.keyed) hyprSetup.running = true }
  }
  // `omarchy plugin add` prints only the plugin's id, so a new wheel says which key opens it.
  Process {
    running: stock.keyed && stock.wheel.unused
    command: ["omarchy-notification-send", "-g", "󱥸", "Press " + stock.wheel.shortcut + " to open Wheely"]
  }
}
