import QtQuick
import QtQuick3D
import QtQuick3D.AssetUtils
import QtQuick3D.Helpers
import "FilesIndex.js" as FilesIndex

// A 3D model, scaled to a fixed size about its centre, turned by dragging and zoomed by scrolling.
// Loaded on its own so a shell without Qt Quick 3D only loses this preview.
View3D {
  id: root
  property string path: ""
  readonly property bool failed: model.status === RuntimeLoader.Error
  // Without assimp, Qt has no importer for any model and says so.
  readonly property bool noImporter: root.failed && model.errorString.startsWith("Unsupported")

  function turn(dx, dy) {
    origin.eulerRotation = Qt.vector3d(origin.eulerRotation.x + dx, origin.eulerRotation.y + dy, 0)
  }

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

  RuntimeLoader {
    id: model
    source: root.path ? FilesIndex.fileUrl(root.path) : ""
    readonly property vector3d size: bounds.maximum.minus(bounds.minimum)
    readonly property real fit: 100 / Math.max(size.x, size.y, size.z, 1e-6)
    scale: Qt.vector3d(fit, fit, fit)
    position: bounds.maximum.plus(bounds.minimum).times(-fit / 2)
  }

  OrbitCameraController {
    anchors.fill: parent
    origin: origin
    camera: camera
  }
}
