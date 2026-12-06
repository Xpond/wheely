import QtQuick
import QtMultimedia
import qs.Commons
import qs.Commons as Commons
import "FilesIndex.js" as FilesIndex

// A song: its cover, title and artist over its waveform, which fills in as it plays. Space plays it;
// it never starts on its own, so stepping through a folder of music stays quiet.
Item {
  id: root
  property string path: ""
  property string cover: ""
  property string wave: ""

  function toggle() { if (player.playing) player.pause(); else player.play() }

  MediaPlayer {
    id: player
    source: root.path ? FilesIndex.fileUrl(root.path) : ""
    audioOutput: AudioOutput { volume: 0.7 }
  }
  Component.onDestruction: player.stop()

  // ffmpeg draws both as PNG data URLs: the embedded cover, if any, and the waveform in the accent.
  FilesProcess { id: coverer; onFinished: (output, code) => root.cover = code || !output ? "" : "data:image/png;base64," + output }
  FilesProcess { id: waver; onFinished: (output, code) => root.wave = code || !output ? "" : "data:image/png;base64," + output }
  Component.onCompleted: {
    coverer.start(["sh", "-c", 'ffmpeg -v error -i "$1" -an -frames:v 1 -c:v png -f image2pipe - | base64 -w0', "sh", root.path])
    waver.start(["sh", "-c", 'ffmpeg -v error -i "$1" -filter_complex "aformat=channel_layouts=mono,showwavespic=s=1600x240:scale=sqrt:colors=$2"'
                 + ' -frames:v 1 -c:v png -f image2pipe - | base64 -w0', "sh", root.path, String(Commons.Color.accent)])
  }

  Column {
    anchors.centerIn: parent
    width: parent.width * 0.8
    spacing: Style.spacing.md

    Image {
      anchors.horizontalCenter: parent.horizontalCenter
      visible: !!root.cover
      source: root.cover
      width: Math.min(parent.width, root.height * 0.45)
      height: width
      fillMode: Image.PreserveAspectCrop
    }
    Text {
      width: parent.width
      horizontalAlignment: Text.AlignHCenter
      elide: Text.ElideRight
      text: player.metaData.stringValue(MediaMetaData.Title) || root.path.slice(root.path.lastIndexOf("/") + 1)
      color: Commons.Color.menu.text
      font.family: Style.font.menuFamily
      font.pixelSize: Style.font.subtitle
    }
    Text {
      width: parent.width
      horizontalAlignment: Text.AlignHCenter
      elide: Text.ElideRight
      text: player.error !== MediaPlayer.NoError ? "Cannot play this file"
        : player.metaData.stringValue(MediaMetaData.ContributingArtist) || player.metaData.stringValue(MediaMetaData.AlbumArtist)
      color: Commons.Color.menu.text
      opacity: 0.6
      font.family: Style.font.menuFamily
      font.pixelSize: Style.font.bodySmall
    }

    // The waveform dim, and again in full up to where it plays; a click seeks there.
    Item {
      width: parent.width
      height: Style.space(120)
      Image { anchors.fill: parent; source: root.wave; opacity: 0.3 }
      Item {
        width: parent.width * player.position / Math.max(1, player.duration)
        height: parent.height
        clip: true
        Image { width: parent.parent.width; height: parent.height; source: root.wave }
      }
      MouseArea {
        anchors.fill: parent
        enabled: player.seekable
        cursorShape: Qt.PointingHandCursor
        onClicked: mouse => player.position = mouse.x / width * player.duration
      }
    }
    Text {
      anchors.horizontalCenter: parent.horizontalCenter
      function clock(ms) { var s = Math.floor(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") }
      text: (player.playing ? "󰏤  " : "󰐊  ") + clock(player.position) + " / " + clock(player.duration)
      color: Commons.Color.menu.text
      opacity: 0.6
      font.family: Style.font.menuFamily
      font.pixelSize: Style.font.caption
    }
  }
}
