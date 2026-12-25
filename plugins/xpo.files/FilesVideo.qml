import QtQuick
import QtQuick.Layouts
import QtMultimedia
import Quickshell
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "FilesIndex.js" as FilesIndex

Rectangle {
  id: root

  property string path: ""
  property bool priming: true
  property bool muted: true
  property bool refreshPending: false
  signal fullsize(string path, int position)
  color: "black"

  readonly property bool loaded: player.mediaStatus !== MediaPlayer.LoadingMedia && player.mediaStatus !== MediaPlayer.NoMedia
  readonly property bool ready: !root.priming && root.loaded && player.hasVideo && player.error === MediaPlayer.NoError

  // The full install has Qt decode in software. Without it Qt starts the GPU's decoder for every video, which
  // on NVIDIA holds the whole shell up for 100 to 300 ms, so ffmpeg draws the first frame, and the player
  // starts once the selection has rested here, or when asked to play.
  property bool rested: !!Quickshell.env("QT_FFMPEG_DECODING_HW_DEVICE_TYPES")
  Timer { interval: 1500; running: !root.rested; onTriggered: root.rested = true }
  FilesProcess { id: stiller; onFinished: output => still.source = output ? "data:image/jpeg;base64," + output : "" }
  Component.onCompleted: if (!root.rested)
    stiller.start(["sh", "-c", 'ffmpeg -v error -threads 1 -i "$1" -frames:v 1 -vf "scale=iw*sar:ih,scale=min(1280\\,iw):-2'
                   + ':out_color_matrix=bt601:out_range=full" -c:v mjpeg -q:v 4 -f image2pipe - | base64 -w0', "sh", root.path])

  function toggle() {
    root.rested = true
    if (!root.ready) return
    if (player.playing) player.pause()
    else player.play()
  }

  function openNative() {
    if (handoff.running) return
    handoff.start()
    root.priming = false
    player.pause()
    root.fullsize(root.path, player.position)
  }

  MediaPlayer {
    id: player
    source: root.rested && root.path ? FilesIndex.fileUrl(root.path) : ""
    videoOutput: video
    audioOutput: AudioOutput { id: audio; volume: 0.7; muted: root.muted }
    // Play muted as soon as it loads.
    onMediaStatusChanged: {
      if (mediaStatus !== MediaPlayer.LoadedMedia || !root.priming) return
      root.priming = false
      if (hasVideo) play()
    }
  }
  Timer { id: handoff; interval: 1000 }
  // A paused VideoOutput loses its scene graph node when moved to another window.
  // Seek to the same position after the new window renders, to supply its frame again.
  Window.onWindowChanged: root.refreshPending = true
  Connections {
    target: root.Window.window
    function onFrameSwapped() {
      if (!root.refreshPending) return
      root.refreshPending = false
      if (root.ready && !player.playing && player.seekable) player.position = player.position
    }
  }
  Component.onDestruction: player.stop()

  // Under the video, whose own first frame covers it.
  Image { id: still; anchors.fill: video; fillMode: Image.PreserveAspectFit }
  VideoOutput {
    id: video
    anchors { top: parent.top; left: parent.left; right: parent.right; bottom: controls.top }
    fillMode: VideoOutput.PreserveAspectFit
    endOfStreamPolicy: VideoOutput.KeepLastFrame
  }

  MouseArea {
    anchors.fill: video
    enabled: root.ready || !root.rested
    cursorShape: Qt.PointingHandCursor
    onClicked: root.toggle()
  }

  Text {
    anchors.centerIn: video
    width: video.width - Style.spacing.lg * 2
    horizontalAlignment: Text.AlignHCenter
    wrapMode: Text.Wrap
    text: player.error !== MediaPlayer.NoError ? "Cannot preview this video · Open in mpv"
      : !root.priming && root.loaded && !player.hasVideo ? "No video track · Open in mpv"
      : !root.ready && still.status !== Image.Ready ? "Loading video…" : ""
    color: "white"
    font.family: Style.font.menuFamily
    font.pixelSize: Style.font.bodySmall
  }

  Rectangle {
    id: controls
    anchors { left: parent.left; right: parent.right; bottom: parent.bottom }
    height: transport.implicitHeight + Style.spacing.sm * 2
    color: Commons.Color.menu.background

    RowLayout {
      id: transport
      anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; margins: Style.spacing.sm }
      spacing: Style.spacing.sm

      Button {
        iconText: player.playing ? "󰏤" : "󰐊"
        tooltipText: player.playing ? "Pause" : "Play"
        foreground: Commons.Color.menu.text
        enabled: root.ready || !root.rested
        opacity: enabled ? 1 : 0.4
        onClicked: root.toggle()
      }

      Text {
        text: FilesIndex.clock(seek.dragging ? seek.liveValue : player.position) + " / " + FilesIndex.clock(player.duration)
        color: Commons.Color.menu.text
        font.family: Style.font.menuFamily
        font.pixelSize: Style.font.caption
      }

      PanelSlider {
        id: seek
        Layout.fillWidth: true
        Layout.minimumWidth: Style.space(24)
        value: player.position
        maximum: Math.max(1, player.duration)
        step: 5000
        integer: true
        enabled: root.ready && player.seekable
        opacity: enabled ? 1 : 0.4
        trackColor: Util.alpha(Commons.Color.menu.text, 0.18)
        fillColor: Commons.Color.accent
        knobColor: Commons.Color.menu.text
        onReleased: function(value) { player.position = Math.round(value) }
      }

      Button {
        iconText: root.muted || audio.volume === 0 ? "󰝟" : "󰕾"
        tooltipText: root.muted ? "Unmute" : "Mute"
        foreground: Commons.Color.menu.text
        enabled: player.hasAudio
        opacity: enabled ? 1 : 0.4
        onClicked: root.muted = !root.muted
      }

      PanelSlider {
        Layout.preferredWidth: Math.min(Style.space(80), root.width / 6)
        value: audio.volume
        step: 0.05
        enabled: player.hasAudio
        opacity: enabled && !root.muted ? 1 : 0.4
        trackColor: Util.alpha(Commons.Color.menu.text, 0.18)
        fillColor: Commons.Color.accent
        knobColor: Commons.Color.menu.text
        onMoved: function(value) { audio.volume = value; root.muted = false }
      }

      Button {
        iconText: handoff.running ? "󰑐" : "󰊓"
        iconSpinning: handoff.running
        tooltipText: handoff.running ? "Opening mpv…" : "Open in mpv"
        enabled: !handoff.running
        opacity: enabled ? 1 : 0.4
        foreground: Commons.Color.menu.text
        onClicked: root.openNative()
      }
    }
  }
}
