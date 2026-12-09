import QtQuick
import Quickshell.Hyprland
import Quickshell.Io
import qs.Commons as Commons

// The desktop wallpaper in depth, loaded by Omarchy's background plugin (patched
// Background.qml). The plugin hands over the layers that draw its wallpaper. With Wallpaper
// depth on in wheely settings they draw through parallax.frag: the scene leans as the cursor
// crosses the bare desktop and glides with each workspace switch, near things moving more than
// far ones by a depth map from wheely-depth; while a map is being made, it moves as one layer.
// Off, they draw as Omarchy's own. Nothing draws while nothing moves.
Item {
  id: root

  // Set by Background.qml: its window, the wallpaper's layers, and the wallpaper shown.
  property var panel: null
  property var layers: []
  property string path: ""

  // The cursor, -1..1 from the centre, and the workspace glide each ease toward a target.
  readonly property real targetX: hover.hovered ? hover.point.position.x / width * 2 - 1 : 0
  readonly property real targetY: hover.hovered ? hover.point.position.y / height * 2 - 1 : 0
  property real lookX: 0
  property real lookY: 0
  property real glide: 0
  property real glideTarget: 0
  readonly property bool settled: Math.abs(targetX - lookX) + Math.abs(targetY - lookY)
    + Math.abs(glide) + Math.abs(glideTarget) < 0.0005

  // A switch kicks the view toward the direction of travel, and it drifts home. Behind a
  // video the kick is skipped: it would only play once a still came back.
  readonly property int workspace: panel ? Hyprland.monitorFor(panel.screen)?.activeWorkspace?.id ?? 0 : 0
  property int lastWorkspace: 0
  onWorkspaceChanged: {
    if (depthOn && lastWorkspace > 0 && workspace > 0 && workspace !== lastWorkspace && panel.visible)
      glideTarget = Math.max(-1.2, Math.min(1.2, glideTarget + (workspace > lastWorkspace ? -1 : 1)))
    if (workspace > 0) lastWorkspace = workspace
  }

  onLayersChanged: {
    for (const layer of layers) layer.parent = scene
  }

  anchors.fill: parent

  HoverHandler { id: hover; enabled: root.depthOn }

  FrameAnimation {
    running: !root.settled && root.panel !== null && root.panel.visible
    onTriggered: {
      // After a stall, one long step would jump; none is longer than a 30 Hz frame.
      const dt = Math.min(frameTime, 1 / 30)
      const follow = 1 - Math.exp(-dt * 4)
      root.lookX += (root.targetX - root.lookX) * follow
      root.lookY += (root.targetY - root.lookY) * follow
      root.glideTarget *= Math.exp(-dt * 3)
      root.glide += (root.glideTarget - root.glide) * (1 - Math.exp(-dt * 9))
      if (root.settled) {
        root.lookX = root.targetX
        root.lookY = root.targetY
        root.glide = root.glideTarget = 0
      }
    }
  }

  Item {
    id: scene
    anchors.fill: parent
    layer.enabled: root.depthOn
    // Sampled zoomed and between pixels, so filtered.
    layer.smooth: true
    layer.effect: ShaderEffect {
      property var source
      readonly property var depthMap: depth
      readonly property vector2d resolution: Qt.vector2d(width, height)
      readonly property vector2d cam: Qt.vector2d(root.glide - root.lookX * 0.6, -root.lookY * 0.35)
      // Eased, so a map that lands while the scene moves does not jump it.
      property real depthMix: depth.status === Image.Ready ? 1 : 0
      Behavior on depthMix { NumberAnimation { duration: 400 } }
      fragmentShader: Qt.resolvedUrl("parallax.frag.qsb")
    }
  }

  // [wheely] depth in shell.toml. On, this wallpaper's depth map, cropped as this screen shows
  // it, is asked for at once.
  readonly property bool depthOn: Commons.Color.shellValues["wheely.depth"] === "on"
  readonly property string screenSize: width > 0 && height > 0 ? Math.round(width) + "x" + Math.round(height) : ""
  readonly property string depthKey: depthOn && screenSize && path && !Commons.Util.isVideoPath(path)
    ? path + "|" + screenSize : ""
  onDepthKeyChanged: requestDepth()

  // One request at a time: a wallpaper chosen meanwhile is asked for when it ends.
  function requestDepth() {
    if (depthProc.running || depthProc.key === depthKey) return
    depthProc.key = depthKey
    depth.source = ""
    if (!depthKey) return
    // A new map takes every core for a few seconds, so it yields to everything else.
    depthProc.command = ["nice", "-n", "19", "wheely-depth", path, screenSize]
    depthProc.running = true
  }

  // The theme's other stills get their maps after the one on screen, so cycling through them
  // never waits: when depth turns on, and again after each theme switch.
  Commons.WatchedFile { id: theme; path: Commons.Color.stateHome + "/omarchy/current/theme.name" }
  readonly property string prefetchKey: depthOn && screenSize ? theme.text.trim() + "|" + screenSize : ""
  onPrefetchKeyChanged: requestPrefetch()

  function requestPrefetch() {
    if (depthProc.running || prefetchProc.running || prefetchProc.key === prefetchKey) return
    prefetchProc.key = prefetchKey
    if (!prefetchKey) return
    prefetchProc.command = ["nice", "-n", "19", "wheely-depth", "prefetch", screenSize]
    prefetchProc.running = true
  }

  Image {
    id: depth
    visible: false
    asynchronous: true
  }

  Process {
    id: depthProc
    property string key: ""
    stdout: StdioCollector { id: depthOut }
    onExited: code => {
      if (code === 0 && key === root.depthKey) depth.source = Commons.Util.fileUrl(depthOut.text.trim())
      root.requestDepth()
      root.requestPrefetch()
    }
  }

  Process {
    id: prefetchProc
    property string key: ""
    onExited: root.requestPrefetch()
  }
}
