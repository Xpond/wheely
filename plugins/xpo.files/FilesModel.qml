import QtQuick
import QtQuick3D
import QtQuick3D.Helpers
import "FilesIndex.js" as FilesIndex

// A 3D model, scaled to a fixed size about its centre, turned by dragging and zoomed by scrolling.
// An import blocks its process until done, so Qt's balsam converts the model in a process of its own
// as assimp reads its bounds, and the shell only loads balsam's meshes. Loaded on its own so a shell
// without Qt Quick 3D only loses this preview.
View3D {
  id: root
  property string path: ""
  property bool loading: true
  // Without assimp, Qt has no importer for any model.
  property bool noImporter: false
  // Points with no faces, as a Gaussian splat: nothing for Qt Quick 3D to draw.
  property bool pointCloud: false
  property string scene: ""
  property vector3d low
  property vector3d high
  readonly property bool failed: !root.loading && (!root.scene || model.status === Loader3D.Error)

  function turn(dx, dy) {
    origin.eulerRotation = Qt.vector3d(origin.eulerRotation.x + dx, origin.eulerRotation.y + dy, 0)
  }

  // Each conversion clears the last one's files. Its children die with it, as when the preview moves on.
  // balsam's complaint, if any, is read with the rest. The shell decodes textures as it shows them, a
  // 2048 px one in tens of milliseconds, so past 1024 px, more than a preview needs, they shrink here.
  FilesProcess {
    id: converter
    onFinished: (output, code) => {
      var qml = output.match(/^.*\.qml$/m)
      var lo = output.match(/^Minimum point\s+\((\S+) (\S+) (\S+)\)/m), hi = output.match(/^Maximum point\s+\((\S+) (\S+) (\S+)\)/m)
      root.noImporter = code === 127
      root.pointCloud = output.indexOf("No meshes remaining") >= 0
      if (!code && qml && lo && hi) {
        root.low = Qt.vector3d(+lo[1], +lo[2], +lo[3])
        root.high = Qt.vector3d(+hi[1], +hi[2], +hi[3])
        root.scene = FilesIndex.fileUrl(qml[0])
      }
      root.loading = false
    }
  }
  Component.onCompleted: converter.start(["sh", "-c", 'command -v assimp >/dev/null || exit 127; '
    + 'm=${XDG_CACHE_HOME:-$HOME/.cache}/wheely/models; rm -rf "$m" && mkdir -p "$m" && d=$(mktemp -d -p "$m") || exit 1; '
    + 'setpriv --pdeathsig TERM assimp info "$1" > "$d/info" & '
    + 'setpriv --pdeathsig TERM /usr/lib/qt6/bin/balsam -o "$d" "$1" 2>&1 >/dev/null || exit 1; '
    + '[ ! -d "$d/maps" ] || setpriv --pdeathsig TERM magick mogrify -resize "1024x1024>" -define png:compression-level=1 "$d"/maps/* 2>/dev/null; '
    + 'wait $! && ls "$d"/*.qml && cat "$d/info"',
    "files", root.path])

  environment: SceneEnvironment {
    backgroundMode: SceneEnvironment.Color
    clearColor: "black"
    antialiasingMode: SceneEnvironment.MSAA
  }

  // Seen from a little above and to the side, close enough that the model fills most of the pane.
  Node {
    id: origin
    eulerRotation: Qt.vector3d(-20, 30, 0)
    PerspectiveCamera {
      id: camera
      z: 170
      DirectionalLight { ambientColor: Qt.rgba(0.35, 0.35, 0.35, 1) }
    }
  }

  // Made over several frames, so a scene of many parts doesn't hold up the shell either.
  Loader3D {
    id: model
    source: root.scene
    asynchronous: true
    readonly property vector3d size: root.high.minus(root.low)
    readonly property real fit: 100 / Math.max(size.x, size.y, size.z, 1e-6)
    scale: Qt.vector3d(fit, fit, fit)
    position: root.high.plus(root.low).times(-fit / 2)
  }

  OrbitCameraController {
    anchors.fill: parent
    origin: origin
    camera: camera
  }
}
