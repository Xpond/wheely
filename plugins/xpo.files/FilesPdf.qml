import QtQuick
import qs.Commons

// A PDF's pages in a column, each drawn by pdftoppm only once it scrolls near the view.
// Every page takes the first page's shape; a page of another shape is fitted inside it.
ListView {
  id: root
  property string path: ""
  property int pages: 0
  property real aspect: 1.414
  property bool read: false
  readonly property bool failed: root.read && root.pages === 0

  clip: true
  spacing: Style.spacing.md
  boundsBehavior: Flickable.StopAtBounds
  model: root.pages

  function scrollBy(dy) {
    root.contentY = Math.max(root.originY, Math.min(root.contentY + dy,
                             root.originY + root.contentHeight - root.height))
  }

  FilesProcess {
    id: info
    onFinished: output => {
      var pages = output.match(/^Pages:\s+(\d+)/m), size = output.match(/^Page size:\s+([\d.]+) x ([\d.]+)/m)
      if (size) root.aspect = size[2] / size[1]
      root.pages = pages ? +pages[1] : 0
      root.read = true
    }
  }
  Component.onCompleted: info.start(["pdfinfo", root.path])

  delegate: Image {
    id: page
    required property int index
    width: ListView.view.width
    height: width * root.aspect
    fillMode: Image.PreserveAspectFit
    asynchronous: true
    FilesProcess {
      id: render
      onFinished: output => page.source = output ? "data:image/png;base64," + output : ""
    }
    Component.onCompleted: render.start(["sh", "-c",
      'pdftoppm -png -singlefile -f "$3" -l "$3" -scale-to-x "$2" -scale-to-y -1 "$1" | base64 -w0', "sh",
      root.path, String(Math.ceil(width * Screen.devicePixelRatio)), String(index + 1)])
  }
}
