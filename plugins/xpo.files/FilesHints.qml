pragma ComponentBehavior: Bound
import QtQuick
import qs.Commons
import qs.Commons as Commons

Item {
  id: root

  property var panel: null

  implicitHeight: hints.height

  // Delete confirmation takes priority over the key legend.
  readonly property bool arming: !!panel && !!root.panel.doomed
  readonly property var windowKey: ["ctrl+t", !!panel && (root.panel.host || root.panel.windowed) ? "unpin" : "window"]
  readonly property var listKey: ["ctrl+b", !!panel && root.panel.listShown ? "hide list" : "show list"]
  // Offered where there is something to diff, or a diff to leave. Lit while the diff is on,
  // since the browser reopens in it and a diff unexplained looks like a broken file.
  readonly property var diffKey: !panel || !root.panel.diffMode && !Object.keys(root.panel.changes).length ? []
    : [["ctrl+d", root.panel.diffMode ? "hide diff" : "show diff", root.panel.diffMode]]
  // With the list hidden the bare keys scroll the preview; see FilesKeys.
  readonly property var moves: (!panel || root.panel.listShown
    ? [["↑↓", "select"], ["enter", "open"], ["←", "up"], ["shift+↑↓", "scroll"]]
    : [["↑↓", "scroll"], ["enter", "open"], ["←", "list"]])
      .concat(panel && root.panel.showsVideo ? [["space", "play/pause"], ["alt+m", "mute"]] : [])
      .concat(panel && root.panel.showsAudio ? [["space", "play/pause"]] : [])
  readonly property var paste: !panel || !root.panel.held ? []
    : ["ctrl+v", (root.panel.held.move ? "move " : "copy ") + root.panel.held.name + " here"]
  // A window closes like any other, so only the overlay offers esc.
  readonly property var leave: !panel ? [] : root.panel.host ? [["esc", "search"]] : root.panel.windowed ? [] : [["esc", "close"]]

  readonly property var pairs:
    !panel ? []
    : root.arming ? [["del", "again to trash " + root.panel.doomedName],
                     ["any other key", "cancel"]]
    : root.panel.menu.open
      ? [["↑↓", "choose"], ["enter", "do it"]].concat(root.panel.menu.submenu ? [["←", "back"]] : [],
                                                      [["esc", "close"]])
    : root.panel.editing
      ? [["ctrl+s", "save"], ["ctrl+c/x/v", "clipboard"],
         root.windowKey,
         ["esc", root.panel.discarding ? "again to discard"
                 : root.panel.dirty ? "discard" : "back"]]
    : root.panel.naming
      ? (root.panel.naming === "new"
         ? [["type", "a name; a dot in it makes a file"],
            ["/ at the end", "a folder"], [". at the end", "a file"],
            ["enter", "make it"], ["esc", "cancel"]]
         : [["type", "the new name"],
            ["enter", { rename: "rename", copy: "duplicate", link: "make the link" }[root.panel.naming]],
            ["esc", "cancel"]])
    : root.panel.textHeld ? [["ctrl+c", "copy"], ["shift+click", "extend"], ["esc", "let go"]]
    : root.panel.marks.length
      ? root.moves.concat([["ctrl+m", "mark"], ["ctrl+a", "all"], ["ctrl+x/c", "move/copy"], ["del", "trash"]],
         root.panel.held ? [root.paste] : [], [["shift+f10", "menu"], ["esc", "unmark " + root.panel.marks.length]])
    : root.panel.held
      ? root.moves.concat([root.paste, ["ctrl+e", "edit"]], root.leave)
    // The everyday keys by default; F1 swaps in every key.
    : root.panel.allKeys
      ? root.moves.concat([["ctrl+x/c/v", "move/copy"],
         ["ctrl+e", "edit"], ["ctrl+enter", "terminal"], ["ctrl+y", "copy path"],
         ["ctrl+o", "sort"], ["f2", "rename"], ["ctrl+shift+n", "new"], ["del", "trash"],
         ["ctrl+m", "mark"], ["ctrl+a", "mark all"], ["shift+f10", "menu"], root.listKey],
         root.diffKey, [root.windowKey], root.leave,
         [["f1", "fewer keys"]])
    : root.moves.concat([["ctrl+e", "edit"], root.listKey], root.diffKey, root.leave, [["f1", "all keys"]])

  // A legend too long for one readable line takes two.
  readonly property var lines: root.pairs.length > 10
    ? [root.pairs.slice(0, Math.ceil(root.pairs.length / 2)), root.pairs.slice(Math.ceil(root.pairs.length / 2))]
    : [root.pairs]

  Column {
    id: hints
    anchors.horizontalCenter: parent.horizontalCenter
    spacing: Style.spacing.md

    Repeater {
      model: root.lines

      delegate: Row {
        id: hintLine
        required property var modelData
        anchors.horizontalCenter: parent.horizontalCenter
        // Shrink rather than clip when a tiled window is narrower than the line.
        scale: implicitWidth > root.width ? root.width / implicitWidth : 1
        spacing: Style.spacing.xxl

        Repeater {
          model: hintLine.modelData

          delegate: Row {
            id: hint
            required property var modelData
            spacing: Style.spacing.xs

            Text {
              text: hint.modelData[0]
              color: root.arming ? root.panel.danger : hint.modelData[2] ? Commons.Color.accent : Commons.Color.menu.text
              opacity: root.arming || hint.modelData[2] ? 1.0 : 0.72
              font.family: Style.font.menuFamily
              font.pixelSize: Style.font.caption
            }

            Text {
              textFormat: Text.PlainText
              text: hint.modelData[1]
              color: root.arming ? root.panel.danger : hint.modelData[2] ? Commons.Color.accent : Commons.Color.menu.text
              opacity: root.arming || hint.modelData[2] ? 0.9 : 0.36
              font.family: Style.font.menuFamily
              font.pixelSize: Style.font.caption
            }
          }
        }
      }
    }
  }
}
