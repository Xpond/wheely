import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Hyprland
import Qt.labs.folderlistmodel
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "FilesIndex.js" as FilesIndex
import "FilesKeys.js" as FilesKeys
import "../xpo.wheel/Pinned.js" as Pinned

// Keyboard-first browser rooted at $HOME. Writes never overwrite; deletes use trash.
Item {
  id: root

  property var shell: null
  // The folder of the helper that opens files, where it is not on PATH.
  property string bin: ""
  // The wheel that Backspace goes back to.
  property string wheelId: "xpo.wheel"
  // The pinned search's window, given by a wheel that brings Files along: each then has its own Pinned.js.
  property var pinnedWindow: null
  readonly property string home: Quickshell.env("HOME")
  // The folders the wheel searches outside home, so its results open here too.
  property var folders: []
  readonly property var roots: [root.home].concat(root.folders)

  property bool opened: false
  // Ctrl+T pops the overlay out into a Hyprland window. The shell then counts
  // the panel as closed, so the wheel and other panels leave the window alone.
  property bool windowed: false
  // The pinned search's window while Files shows inside it, opened from there.
  property var host: null
  readonly property bool shown: root.opened || root.windowed || !!root.host
  // Ctrl+B slides the list out so the preview takes its width; the choice lasts while the shell runs.
  property bool listShown: true
  // Ctrl+D shows a changed file's uncommitted diff in place of its contents; this lasts too.
  property bool diffMode: false
  // F1 swaps the legend's everyday keys for every key.
  property bool allKeys: false
  // Absolute, and without a trailing slash except at the root itself.
  property string dir: Quickshell.env("HOME")
  // A leading / or ~ enters path completion; both are rooted at $HOME.
  property string filter: ""
  readonly property bool pathMode: root.filter.charAt(0) === "/"
                                   || root.filter.charAt(0) === "~"
  readonly property string typedPath: root.pathMode
    ? root.home + "/" + root.filter.replace(/^[~\/]+/, "") : ""
  readonly property string typedDir: root.pathMode
    ? root.typedPath.slice(0, root.typedPath.lastIndexOf("/") + 1) : ""
  readonly property string typedLeaf: root.pathMode
    ? root.typedPath.slice(root.typedPath.lastIndexOf("/") + 1) : ""
  // The typed directory in path mode, jailed to the roots either way.
  readonly property string listedDir: root.pathMode
    ? FilesIndex.within(root.typedDir, root.roots) : root.dir
  property int index: 0
  property bool showHidden: false
  property string order: "name"
  function cycleOrder() {
    root.order = FilesIndex.nextOrder(root.order)
    root.index = 0
  }

  // Freeze the focused screen on open; pointer focus can otherwise move it.
  property var openScreen: null
  function focusedScreen() { return Pinned.focusedScreen(Hyprland.focusedMonitor, Quickshell.screens) }
  // An unplugged screen takes the window with it; the focused one stands in.
  readonly property var liveScreen: Pinned.focusedScreen(openScreen, Quickshell.screens) || focusedScreen()

  // FolderListModel cannot combine directory filtering with our ranking.
  property var entries: []
  readonly property var listedEntries: FilesIndex.withRoots(FilesIndex.withDeleted(root.entries, root.listedStatus,
    root.listedDir, "", root.showHidden), root.listedDir, root.home, root.folders)
  readonly property string query: root.pathMode ? root.typedLeaf : root.filter
  readonly property var orderedEntries: FilesIndex.ordered(root.listedEntries, root.order)
  readonly property var rows: FilesIndex.matching(root.orderedEntries, root.query, root.order)
  readonly property var sel: root.index >= 0 && root.index < root.rows.length
    ? root.rows[root.index] : null

  // Debounce preview work while the selection is moving; a lone step, or the first, previews at once.
  property var settledSel: null
  Timer {
    id: settle
    interval: 60
    onTriggered: root.settledSel = root.sel
  }
  // The menu shows what the preview knows of its row, so it settles at once.
  function settleNow() { settle.stop(); root.settledSel = root.sel }
  readonly property var crumbs: FilesIndex.crumbs(root.listedDir, root.home)

  readonly property color edge: Util.alpha(Commons.Color.menu.text, 0.13)
  readonly property color hoverFill: Util.alpha(Commons.Color.menu.text, 0.05)
  readonly property color activeFill: Util.alpha(Commons.Color.accent, 0.14)

  // Size both columns in the characters they render.
  TextMetrics {
    id: nameMetrics
    font.family: Style.font.menuFamily
    font.pixelSize: Style.font.body
    text: "0"
  }

  TextMetrics {
    id: codeMetrics
    font.family: Style.font.menuFamily
    font.pixelSize: Style.font.subtitle
    text: "0"
  }

  readonly property int listWidth: Math.round(nameMetrics.advanceWidth * 28)
    + Style.font.iconLarge + Style.spacing.rowPaddingX * 2 + Style.spacing.md
  readonly property int previewWidth: Math.round(codeMetrics.advanceWidth * 100)
  readonly property int gutterGap: Math.round(codeMetrics.advanceWidth * 2)
  readonly property int cardWidth: root.listWidth + root.previewWidth + Style.spacing.huge
                                   + Style.spacing.lg * 2 + Style.spacing.panelPadding * 2

  readonly property int rowHeight: Style.spacing.popupRowHeight + Style.spacing.md
  // A folder preview's rows, and the step keyboard scrolling takes.
  readonly property int lineHeight: Math.round(Style.font.subtitle * 1.75)

  readonly property int previewLimit: 262144
  // What an entry previews as: "image", "video", "audio", "pdf", "model" or "". A handler of settledSel
  // asks it of the entry, since it runs before the bindings below and would see the last entry's answer.
  function media(e) {
    return !e || e.isDir || e.missing ? ""
      : FilesIndex.isImage(e.name) ? "image" : FilesIndex.isVideo(e.name) ? "video"
      : FilesIndex.isAudio(e.name) ? "audio" : FilesIndex.isPdf(e.name) ? "pdf" : FilesIndex.isModel(e.name) ? "model" : ""
  }
  readonly property bool showsImage: root.media(root.settledSel) === "image"
  readonly property bool showsVideo: root.media(root.settledSel) === "video"
  readonly property bool showsAudio: root.media(root.settledSel) === "audio"
  // balsam converts a model in its own process, but the shell still loads what it makes, in a time
  // that grows with its size: past 128 MB, no preview.
  readonly property bool showsModel: root.media(root.settledSel) === "model" && root.settledSel.size <= 134217728
  readonly property bool showsPdf: root.media(root.settledSel) === "pdf"
  property string imageDims: ""
  FilesProcess {
    id: measurer
    onFinished: output => root.imageDims = output.split("\n")[0].trim()
  }
  // A selected folder's size, summed by du on its own filesystem; "≥" when part of it can't be read.
  // Each size is kept by path, so a folder seen again shows its last size while du measures anew.
  property string folderSize: ""
  FilesProcess {
    id: sizer
    property var sizes: ({})
    onFinished: function (output, code) {
      var n = parseInt(output, 10)
      root.folderSize = isNaN(n) ? "" : (code ? "≥ " : "") + FilesIndex.humanSize(n)
      sizer.sizes[root.settledPath] = root.folderSize
    }
  }
  // Properties stand in for the preview until the selection moves or Esc.
  property bool props: false
  readonly property bool showsProps: root.props && !root.editing && !root.diffMode
  // They hide the text, so nothing in it stays picked for Esc and Ctrl+C.
  onShowsPropsChanged: if (root.showsProps) preview.letGo()
  readonly property bool showsMarkdown: !root.showsDiff && !!root.settledSel && !root.settledSel.isDir
                                        && !root.settledSel.missing && FilesIndex.isMarkdown(root.settledSel.name)
  readonly property string previewPath:
    (root.settledSel && !root.settledSel.isDir && !root.settledSel.missing && !root.media(root.settledSel)
     && root.settledSel.size <= root.previewLimit) ? root.settledSel.path : ""
  // Keep the full file for safe editing. The preview lays out three screens of folder rows, over two of code,
  // and twice as many whenever scrolling nears their end.
  property string fullText: ""
  property bool utf8: false
  property bool rewrites: false
  property int shownLines: 1
  // The diff takes the file's place in the preview; edits still start from the file.
  readonly property string shownText: root.showsDiff ? root.diffText : root.fullText
  readonly property string previewText: FilesIndex.head(root.shownText, root.shownLines)
  readonly property bool previewCut: root.previewText !== root.shownText
  function showAll() { root.shownLines = root.shownText.split("\n").length }
  // Text picked in the preview, for Ctrl+C; other text lets go of it.
  readonly property bool textHeld: !!preview.picked
  onShownTextChanged: preview.letGo()
  onPreviewPathChanged: {
    root.fullText = ""; root.utf8 = false; root.rewrites = false; root.previewHtml = ""; root.saving = root.checking = null
    root.shownLines = 3 * Math.max(1, Math.ceil(preview.paneHeight / root.lineHeight))
  }

  // Highlight the settled file in Pygments: first twice the lines shown and two more, so head() finds
  // a line after them for its "…" (a blank last one reads as the end), then the whole, so scrolling
  // on and End find it coloured. Lexing runs from the top, so the first lines colour as they would
  // in the whole file.
  property string previewHtml: ""
  // The lines previewHtml holds; without end once it holds the whole file.
  property real htmlLines: 0
  readonly property string highlightScript:
    decodeURIComponent(String(Qt.resolvedUrl("highlight.py")).replace(/^file:\/\//, ""))
  readonly property bool showsCode: !!root.previewText && !root.showsMarkdown

  function highlight(lines) {
    highlighter.asked++
    if (!root.fullText || root.showsMarkdown) return
    highlighter.lines = lines
    highlighter.write(JSON.stringify([highlighter.asked, root.previewPath, lines]) + "\n")
  }
  // One Pygments for as long as the panel shows: starting it takes longer than colouring a screen.
  // An answer opens with its request's number, so one for a file since left is dropped.
  Process {
    id: highlighter
    property int asked: 0
    property int lines: 0
    running: root.shown
    command: ["python3", root.highlightScript]
    stdinEnabled: true
    stdout: SplitParser {
      onRead: answer => {
        if (parseInt(answer, 10) !== highlighter.asked) return
        var all = root.fullText.split("\n").length
        root.previewHtml = answer.slice(answer.indexOf(" ") + 1)
        root.htmlLines = highlighter.lines < all ? highlighter.lines : Infinity
        if (highlighter.lines < all) root.highlight(all)
      }
    }
  }

  onFullTextChanged: {
    root.previewHtml = ""
    root.highlight(2 * root.shownLines + 2)
  }

  // git's status of everything under the listed folder, reread whenever its rows load:
  // marks by entry name for the list, and for a folder's preview.
  property string status: ""
  // Only the parts shown are read: the listed folder's, and a selected folder's for its preview.
  readonly property var listedStatus: FilesIndex.readStatus(root.status, "")
  readonly property var childStatus: root.settledSel && root.settledSel.isDir
    ? FilesIndex.readStatus(root.status, root.settledSel.name) : FilesIndex.UNCHANGED
  readonly property string gitScript:
    decodeURIComponent(String(Qt.resolvedUrl("git-preview.py")).replace(/^file:\/\//, ""))
  readonly property var changes: root.listedStatus.marks
  readonly property var childChanges: root.childStatus.marks
  FilesProcess {
    id: gitStatus
    onFinished: function (output, code) {
      root.status = code === 0 ? output : ""
      // The rows came first, so a folder left that is in neither, as a hidden one, is not coming.
      if (root.index < 0) { root.pending = ""; root.index = 0 }
    }
  }
  function readChanges() {
    gitStatus.cancel()
    statusSoon.stop()
    if (root.shown) statusSoon.restart()
  }
  Timer {
    id: statusSoon
    interval: 60
    // Read once the rows are in, so the deleted rows it adds come below them.
    onTriggered: if (listedFolder.status !== FolderListModel.Loading)
      gitStatus.start(FilesIndex.statusCommand(root.listedDir, root.gitScript))
  }
  onListedDirChanged: {
    root.status = ""
    // Only rows that are there are cleared: at startup the first read of listedDir comes from inside
    // listedEntries, which a fresh [] would re-enter.
    if (root.entries.length) root.entries = []
    // Marks are this folder's.
    if (Object.keys(root.marked).length) root.marked = ({})
    root.readChanges()
    root.checkAccess(root.listedDir)
  }
  onEntriesChanged: root.readChanges()

  property string diffText: ""
  // A diff on its way: with the diff on, the preview waits for it instead of flashing the file.
  property bool diffLoading: false
  readonly property bool showsDiff: root.diffMode && (!!root.diffText || root.diffLoading) && !root.editing
  FilesProcess {
    id: differ
    onFinished: function (output, code) {
      // --no-index returns 1 when a new file has content.
      root.diffText = code === 0 || code === 1 ? FilesIndex.readableDiff(output) : ""
      root.diffLoading = false
    }
  }
  // Read whether shown or not, so the heading can count its lines. Only changed files have
  // a diff; the rest, and media of every kind, keep their usual preview.
  function readDiff() {
    differ.cancel()
    var e = root.settledSel
    root.diffLoading = !!e && !e.isDir && !root.media(e) && !!root.changes[e.name]
    if (!root.diffLoading) { root.diffText = ""; return }
    differ.start(FilesIndex.diffCommand(root.listedDir, e.name, root.gitScript))
  }
  onDiffModeChanged: preview.resetScroll()
  onChangesChanged: root.readDiff()

  // Fill folder previews down the pane, then across it.
  property var dirEntries: []
  readonly property var previewEntries: root.settledSel && root.settledSel.isDir
    ? FilesIndex.ordered(FilesIndex.withDeleted(root.dirEntries, root.childStatus, root.listedDir,
                                               root.settledSel.name, root.showHidden), "name") : []
  readonly property bool showsDir: !!root.settledSel && root.settledSel.isDir
                                   && root.previewEntries.length > 0
  readonly property int dirLimit: 400
  readonly property int dirRows: Math.max(1, Math.floor(preview.paneHeight / root.lineHeight))
  readonly property int listPage: Math.max(1, Math.floor(list.view.height / root.rowHeight) - 1)
  readonly property int dirPaneChars: Math.max(20, Math.floor(preview.paneWidth / codeMetrics.advanceWidth))
  readonly property var dirColumns: root.showsDir
    ? FilesIndex.columns(root.previewEntries, root.dirRows, root.dirPaneChars, root.dirLimit, root.childChanges) : []
  readonly property var dirMarks: root.showsDir
    ? FilesIndex.markColumns(root.previewEntries, root.dirRows, root.dirPaneChars, root.dirLimit, root.childChanges) : []
  // Align the first preview line with the centered text in the first list row.
  readonly property int dirTopPad: Math.max(0, Math.round((root.rowHeight - codeMetrics.height) / 2))
  readonly property string previewBody:
    root.showsMarkdown ? FilesIndex.airOut(FilesIndex.escapeTags(FilesIndex.flattenLinks(root.previewText)))
    : root.showsDiff ? FilesIndex.styledDiff(root.previewText)
    : root.showsCode ? (root.previewHtml && root.htmlLines >= root.shownLines ? FilesIndex.head(root.previewHtml, root.shownLines, "<br>")
                                         : FilesIndex.styledCode(root.previewText))
      : ""
  onSelChanged: {
    if (root.shown && (!settle.running || !root.settledSel)) root.settledSel = root.sel
    if (root.shown) settle.restart()
    ops.doomed = ""
  }
  // Saving rewrites the file and the folder answers with a new row for it, so only a new path
  // starts at the top.
  property string settledPath: ""
  // Clear stale folder and image data before the next preview loads.
  onSettledSelChanged: {
    var path = root.settledSel ? root.settledSel.path : ""
    if (path !== root.settledPath) {
      root.props = false
      root.folderSize = sizer.sizes[path] || ""
      // Only a new path: a reload around the same folder would start its walk over.
      sizer.cancel()
      if (root.settledSel && root.settledSel.isDir && !root.settledSel.missing)
        sizer.start(["du", "-sbxD", "--", root.settledSel.path])
      preview.resetScroll()
      root.diffText = ""
      root.shownLines = 3 * Math.max(1, Math.ceil(preview.paneHeight / root.lineHeight))
    }
    root.settledPath = path
    root.readDiff()
    // Read, not cleared: snapshot() drops another folder's rows, while a folder selected again,
    // as when the list reloads around it, keeps a model that never reloads to refill it.
    root.dirEntries = root.childEntries()
    root.imageDims = ""
    measurer.cancel()
    // As the format its name gives: left to the content, a .png holding PostScript runs Ghostscript.
    if (root.media(root.settledSel) === "image")
      measurer.start(["identify", "-ping", "-format", "%w×%h\n",
                      path.slice(path.lastIndexOf(".") + 1).toLowerCase() + ":" + path])
  }

  readonly property string metaLine:
    !root.settledSel ? ""
    : root.settledSel.missing ? (root.settledSel.isDir ? "deleted folder" : "deleted")
    : root.settledSel.isDir ? [root.childUnlisted ? "" : FilesIndex.countLabel(childFolder.count + root.previewEntries.length - root.dirEntries.length,
        childFolder.count + root.previewEntries.length - root.dirEntries.length, "", root.showHidden), root.folderSize]
        .filter(s => s).join("  ·  ")
    : FilesIndex.humanSize(root.settledSel.size)
      + (root.imageDims ? "  ·  " + root.imageDims : "")
      + (root.fullText ? "  ·  " + FilesIndex.lineLabel(root.fullText) : "")
      + (root.settledSel.modified
         ? "  ·  " + Qt.formatDateTime(root.settledSel.modified, "d MMM yyyy") : "")

  // Empty while the preview has content of its own, or waits for a diff, a landing or a listing: a
  // folder model keeps the last folder's rows until the next arrives, which reads as unlistable.
  readonly property string previewNote:
    root.editing ? ""
    : !root.settledSel ? (root.pending || listedFolder.status === FolderListModel.Loading ? ""
      : root.unlisted ? "Can't list this folder" : root.query ? "No match" : "Empty")
    : root.settledSel.isDir ? (root.showsDir || childFolder.status === FolderListModel.Loading ? ""
      : root.childUnlisted ? "Can't list this folder" : "Empty folder")
    : root.showsCode || root.previewBody || root.showsDiff ? ""
    : root.settledSel.missing ? "Deleted · Ctrl+D shows changes"
    : (root.showsVideo && preview.videoStatus !== Loader.Error) ? ""
    : (root.showsAudio && preview.audioStatus !== Loader.Error) ? ""
    // Past 8 MB, converting a model takes long enough to say so until it shows.
    : (root.showsModel && !preview.modelFailed && !(preview.modelLoading && root.settledSel.size > 8388608)) ? ""
    : (root.showsImage && preview.imageStatus !== Image.Error) ? ""
    : (root.showsPdf && !preview.pdfFailed) ? ""
    : FilesIndex.humanSize(root.settledSel.size) + "  ·  no preview"
      + (root.media(root.settledSel) !== "model" ? ""
         : !root.showsModel ? "\nOver 128 MB, too large to preview"
         : preview.modelLoading ? "\nLarge model, it takes a moment to load"
         : preview.modelNeeds ? "\nInstall " + preview.modelNeeds + " to preview 3D models"
         : preview.modelPoints ? "\nA point cloud, not a mesh" : "")

  // Payloads may choose a start; otherwise use the stable home directory.
  // A popped-out window is raised instead, and keeps its place unless sent elsewhere.
  function open(payloadJson) {
    var payload = {}
    try { payload = JSON.parse(payloadJson || "{}") || {} } catch (e) {}
    const search = payload.pinned && (root.pinnedWindow || Pinned.window)
    if (search && !root.shown) {
      root.host = search
      root.host.guest = keys
    }
    if (root.windowed || root.host) {
      root.raise()
      if (!payload.dir) return
    }
    if (root.editing && (root.dirty || root.saving !== null)) {
      ops.note("save or discard the current edit first")
      preview.focusEditor()
      return
    }
    if (root.editing) root.leaveEdit()
    root.naming = ""
    root.enter(payload.dir ? String(payload.dir) : root.home)
    root.pending = payload.select ? String(payload.select) : ""
    if (!root.windowed && !root.host) {
      root.openScreen = root.focusedScreen()
      root.opened = true
    }
    // Rows may already be loaded, so claim directly as well as onRowsChanged.
    Qt.callLater(function () { keys.forceActiveFocus(); root.claimPending() })
  }

  // A one-shot selection requested by the wheel handoff.
  property string pending: ""
  // Keep misses until asynchronous rows arrive.
  function claimPending() {
    if (!root.pending) return
    for (let i = 0; i < root.rows.length; i++) {
      if (root.rows[i].name === root.pending) {
        root.index = i
        root.pending = ""
        // Once the list holds the new rows: asked any sooner, it scrolls the old ones.
        Qt.callLater(function () { list.view.positionViewAtIndex(root.index, ListView.Contain) })
        return
      }
    }
  }

  function close() {
    if (!root.opened) return
    if (root.editing && root.dirty) { root.leaveEdit(); return }
    root.opened = false
    if (root.shell) root.shell.hide("xpo.files")
  }

  // Setting windowed before clearing opened keeps the panel shown, so the selection
  // and preview carry over. Pressed again, the window or the pinned search hands it
  // back to the overlay the same way.
  function popOut() {
    if (!root.shown) return
    if (root.editing) Qt.callLater(preview.focusEditor)
    if (root.opened) {
      root.windowed = true
      root.opened = false
      if (root.shell) root.shell.hide("xpo.files")
      return
    }
    root.openScreen = root.focusedScreen()
    root.opened = true
    root.windowed = false
    if (root.host) root.host.guest = null
  }

  // Focus the window the way the wheel focuses any other.
  function raise() { Pinned.raise(Hyprland, root.host ? root.host.title : window.title) }

  onOpenedChanged: if (root.shell) root.shell.panelSurfaceVisible(root.opened)
  // Drop preview state and pending work when the panel closes.
  onShownChanged: {
    if (root.shown) {
      // Rebuild a preview even when reopening on the same row, and catch changes made meanwhile.
      settle.restart()
      if (root.relistDue) root.relist()
      root.readChanges()
    } else {
      gitStatus.cancel()
      statusSoon.stop()
      settle.stop()
      root.settledSel = null
      root.editing = false
      root.dirty = false
      root.discarding = false
      root.naming = ""
      // Opening always enters a folder, so a big one left listed would only hold memory and rescans.
      root.enter(root.home)
    }
  }

  function enter(next) {
    var path = String(next).replace(/\/+$/, "")
    root.dir = FilesIndex.within(path || "/", root.roots)
    root.filter = ""
    root.index = 0
    root.pending = ""
  }

  // Land on the folder just left, which rows claim once the parent loads. A deleted one comes
  // only with git's status, after the rows, so nothing is selected until it lands.
  function up() {
    var from = root.dir
    root.enter(FilesIndex.parentOf(from))
    // Above another root lies home, which lands on that root's row.
    if (root.dir === FilesIndex.parentOf(from)) { root.pending = from.slice(from.lastIndexOf("/") + 1); root.index = -1 }
    else if (root.folders.indexOf(from) >= 0) { root.pending = from; root.index = -1 }
  }

  // A click on an entry in a folder's preview enters that folder, landing on the entry; the second
  // click of a double click opens it, whatever the preview shows by then.
  property var picked: null
  function previewEntry(column, line) {
    return root.showsDir ? FilesIndex.columnEntry(root.previewEntries, root.dirRows, root.dirPaneChars,
                                                   root.dirLimit, column, line) : null
  }
  function pickPreview(column, line) {
    root.picked = root.naming ? null : root.previewEntry(column, line)
    if (!root.picked) return
    root.enter(root.settledSel.path)
    root.pending = root.picked.name; root.index = -1
  }
  function openPicked() { if (!root.naming) ops.activate(root.picked) }

  function openVideo(path, position) {
    root.close()
    Quickshell.execDetached(["mpv", "--fullscreen", "--start=" + (position / 1000).toFixed(3), "--", path])
  }

  // At home, hand Backspace navigation to the wheel, or back to the pinned search.
  function toWheel() {
    if (root.host) { root.host.guest = null; return }
    Quickshell.execDetached(["omarchy-shell", "-q", "shell", "call",
                             root.wheelId, "back", ""])
  }

  // A move is the user's own choice, so a landing still on its way gives way to it. With nothing
  // selected, down starts above the first row and up below the last.
  function move(step) {
    var n = root.rows.length, from = root.index < 0 && step < 0 ? n : root.index
    root.pending = ""
    if (n > 0) root.index = (from + step + n) % n
    list.view.positionViewAtIndex(root.index, ListView.Contain)
  }

  function goTo(i) {
    root.move(Math.max(0, Math.min(i, root.rows.length - 1)) - root.index)
  }

  // Editing is modal so printable keys cannot also reach the filter.
  property bool editing: false
  property bool dirty: false
  property bool saveError: false
  // Never edit text a save would change: non-UTF-8, or characters the editor rewrites.
  readonly property bool editable: root.utf8 && !!root.previewPath && !root.rewrites
                                   && (!!root.fullText || root.settledSel.size === 0)

  // Saves go only to the file the edit began on.
  property string editedPath: ""
  function edit() {
    if (root.previewPath && !root.utf8) { ops.note("not UTF-8; preview only"); return }
    if (root.rewrites) { ops.note("text the editor would change; preview only"); return }
    if (!root.editable || root.editing) return
    root.editedPath = root.previewPath
    root.editBase = root.fullText
    ops.fileNote = ""
    preview.editorText = root.fullText
    root.dirty = false
    root.saveError = false
    preview.keepPlace()
    root.editing = true
    preview.focusEditor()
  }

  // FileView does not report write failure, so verify from disk after a delay.
  // null means idle; "" is a valid save in flight.
  property var saving: null
  // A save first rereads the file: a change since the edit began is reported, not overwritten.
  property var checking: null
  property string editBase: ""
  function save() {
    if (!root.editing || root.saving !== null || root.checking !== null) return
    if (root.previewPath !== root.editedPath) { ops.note("file is gone; not saved"); return }
    root.saveError = false
    ops.fileNote = ""
    root.checking = FilesIndex.endLine(preview.editorText)
    previewFile.reload()
  }

  Timer { id: verifySave; interval: 150; onTriggered: previewFile.reload() }

  // Escape asks twice before discarding a dirty edit.
  property bool discarding: false
  function leaveEdit() {
    if (root.dirty && !root.discarding) { root.discarding = true; discardArmed.restart(); return }
    // The preview comes back whole, so the editor's place maps onto it.
    root.showAll()
    preview.keepPlace()
    root.editing = false
    root.dirty = false
    root.discarding = false
    keys.forceActiveFocus()
  }

  Timer { id: discardArmed; interval: 2000; onTriggered: root.discarding = false }
  Timer { id: savedFlash; interval: 1500 }
  readonly property alias justSaved: savedFlash.running
  // Rename and create share the header's editable name field.
  property string naming: ""
  property string renameTo: ""
  property int renameAt: 0
  // What a rename, duplicate or link names: the selection, or the entry a menu was opened on.
  property var named: null

  function beginRename(e) {
    e = e || root.sel
    if (!e || e.missing || e.shortcut || root.editing) return
    root.named = e
    root.renameTo = e.name
    var dot = root.renameTo.lastIndexOf(".")
    root.renameAt = dot > 0 ? dot : root.renameTo.length
    root.naming = "rename"
  }

  function beginNew() {
    if (root.editing) return
    root.renameTo = ""
    root.renameAt = 0
    root.naming = "new"
  }

  // Duplicate and Make link name what they make in the same field: the name with "copy" or "link"
  // before its extension, the caret after the word.
  function beginCopyName(verb, e) {
    e = e || root.sel
    if (!e || e.missing || e.shortcut || root.editing) return
    var name = e.name, dot = e.isDir ? -1 : name.lastIndexOf(".")
    var cut = dot > 0 ? dot : name.length
    root.named = e
    root.renameTo = name.slice(0, cut) + " " + verb + name.slice(cut)
    root.renameAt = cut + verb.length + 1
    root.naming = verb
  }

  function renameKey(event) {
    var at = root.renameAt
    var t = root.renameTo
    switch (event.key) {
    case Qt.Key_Left:  root.renameAt = Math.max(0, at - 1); return
    case Qt.Key_Right: root.renameAt = Math.min(t.length, at + 1); return
    case Qt.Key_Home:  root.renameAt = 0; return
    case Qt.Key_End:   root.renameAt = t.length; return
    case Qt.Key_Backspace:
      if (!at) return
      root.renameTo = t.slice(0, at - 1) + t.slice(at)
      root.renameAt = at - 1
      return
    case Qt.Key_Delete:
      root.renameTo = t.slice(0, at) + t.slice(at + 1)
      return
    }
    if (event.modifiers & Qt.ControlModifier) {
      switch (event.key) {
      case Qt.Key_U: root.renameTo = t.slice(at); root.renameAt = 0; return
      case Qt.Key_K: root.renameTo = t.slice(0, at); return
      case Qt.Key_A: root.renameAt = 0; return
      case Qt.Key_E: root.renameAt = t.length; return
      // Pasted paths become plain names.
      case Qt.Key_V:
        const clip = String(Quickshell.clipboardText || "").replace(/[\s\/]+/g, " ").trim()
        root.renameTo = t.slice(0, at) + clip + t.slice(at)
        root.renameAt = at + clip.length
        return
      }
      return
    }
    if (event.text && event.text.length === 1 && event.text >= " ") {
      root.renameTo = t.slice(0, at) + event.text + t.slice(at)
      root.renameAt = at + event.text.length
    }
  }

  function commitName() {
    var verb = root.naming
    var name = root.renameTo.trim()
    root.naming = ""
    // `/` forces a folder and `.` forces a file; otherwise infer from extension.
    var slashed = verb === "new" && name.slice(-1) === "/"
    var dotted = verb === "new" && !slashed && name.slice(-1) === "."
    if (slashed || dotted) name = name.slice(0, -1).trim()
    if (!name) return
    if (name.indexOf("/") !== -1) { ops.note("a name cannot hold a /"); return }
    if (verb === "new") {
      const folder = slashed || (!dotted && name.indexOf(".") < 0)
      ops.run(["sh", "-c", 'if [ -e "$2" ] || [ -L "$2" ]; then exit 17; fi; exec "$1" -- "$2"',
                "files", folder ? "mkdir" : "touch", ops.inHere(name)],
               { name: name, land: true, done: "made " + name, fail: "could not make " + name })
      return
    }
    var e = root.named
    if (!e || name === e.name) return
    // A rename moves the entry; a duplicate copies it and a link points at it, each beside it, which
    // lands in view only in the folder listed.
    var how = { rename: ["mv", "renamed to ", "rename failed"], copy: ["cp -r", "duplicated as ", "duplicate failed"],
                link: ["ln -s", "linked as ", "link failed"] }[verb]
    var to = e.path.slice(0, e.path.lastIndexOf("/") + 1) + name
    ops.run(ops.guarded(how[0], e.path, to),
             { name: name, land: to === ops.inHere(name), done: how[1] + name, partial: "duplicate incomplete", fail: how[2] })
  }

  // Marks pick several entries for the verbs that take many. They are paths in the folder listed,
  // kept through the filter and dropped with the folder; the verbs take them, or the selection.
  property var marked: ({})
  readonly property var marks: root.listedEntries.filter(e => !e.missing && !!root.marked[e.path])
  // An object, not a Set: V4 builds a Set of a big folder's paths in quadratic time.
  readonly property int hiddenMarks: {
    if (!root.marks.length) return 0
    var visible = Object.create(null)
    root.rows.forEach(e => visible[e.path] = true)
    return root.marks.filter(e => !visible[e.path]).length
  }
  readonly property var targets: root.marks.length ? root.marks : root.sel ? [root.sel] : []
  function mark(list, on) {
    var next = Object.assign({}, root.marked)
    list.forEach(e => { if (e && !e.missing && !e.shortcut) { if (on) next[e.path] = true; else delete next[e.path] } })
    root.marked = next
  }
  // Ctrl+M marks or unmarks the selection and steps on, so a run of rows is a run of presses.
  function toggleMark() {
    if (!root.sel) return
    root.mark([root.sel], !root.marked[root.sel.path])
    root.move(1)
  }
  // Ctrl+A marks every row shown, or unmarks them when they all are.
  function markAll() {
    var free = root.rows.filter(e => !e.missing && !e.shortcut)
    root.mark(free, !free.every(e => root.marked[e.path]))
  }
  function unmarkAll() { root.marked = ({}) }
  // A Trash armed for some marks must not trash others.
  onMarkedChanged: ops.doomed = ""

  FilesOps { id: ops; panel: root }
  readonly property alias held: ops.held
  readonly property alias fileNote: ops.fileNote
  readonly property alias fileStatusHead: ops.statusHead
  readonly property alias fileStatusTail: ops.statusTail
  readonly property alias fileProgress: ops.progress
  readonly property alias filePercent: ops.percent
  readonly property alias doomed: ops.doomed
  readonly property alias doomedName: ops.doomedName
  readonly property alias danger: ops.danger
  readonly property alias menu: menu

  FolderListModel {
    id: listedFolder
    folder: "file://" + root.listedDir
    showDirsFirst: true
    showHidden: root.showHidden
    // Ready gates both initial loads and later count changes.
    onStatusChanged: root.reread()
    onCountChanged: root.reread()
  }
  readonly property bool unlisted: !root.entries.length
                                   && (listedFolder.count > 0 || root.unreadable === root.listedDir)
  // The selection's file while the folder is read again, so a row new above it does not move it.
  property var kept: null
  function relist() {
    root.relistDue = false
    relistSoon.stop()
    root.kept = root.sel
    root.entries = FilesIndex.snapshot(listedFolder, root.listedDir)
    root.kept = null
  }
  // A folder entered lists at once. One that changes in bursts, as under a copy, is read again at
  // most every 150 ms, and while the panel is hidden only once it shows.
  property bool relistDue: false
  Timer { id: relistSoon; interval: 150; onTriggered: if (root.shown) root.relist() }
  function reread() {
    if (listedFolder.status !== FolderListModel.Ready) return
    root.relistDue = true
    if (!root.entries.length) root.relist()
    else if (root.shown) relistSoon.start()
  }

  // FolderListModel lists an unreadable or gone folder as empty and its signals can't tell, so each
  // folder entered is asked, and a previewed one when it lists empty.
  property string unreadable: ""
  function checkAccess(dir) {
    access.start(["sh", "-c", 'test -r "$1" -a -x "$1" || printf %s "$1"', "files", dir])
  }
  FilesProcess { id: access; onFinished: output => root.unreadable = output }

  FolderListModel {
    id: childFolder
    folder: (root.settledSel && root.settledSel.isDir) ? "file://" + root.settledSel.path : ""
    showDirsFirst: true
    showHidden: root.showHidden
    onStatusChanged: if (status === FolderListModel.Ready) root.dirEntries = root.childEntries()
    onCountChanged: if (status === FolderListModel.Ready) root.dirEntries = root.childEntries()
  }

  readonly property bool childUnlisted: !root.dirEntries.length && !!root.settledSel
    && (childFolder.count > 0 || root.unreadable === root.settledSel.path)
  onDirEntriesChanged: if (!root.dirEntries.length && root.settledSel && root.settledSel.isDir)
    root.checkAccess(root.settledSel.path)
  function childEntries() {
    if (!root.settledSel || !root.settledSel.isDir) return []
    // One past what the preview displays preserves its overflow ellipsis.
    return FilesIndex.snapshot(childFolder, root.settledSel.path, root.dirLimit + 1)
  }

  FileView {
    path: root.home + "/.config/omarchy/wheel.json"
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
    onLoaded: { try { root.folders = JSON.parse(text()).folders || [] } catch (e) { root.folders = [] } }
    onLoadFailed: root.folders = []
  }

  FileView {
    id: previewFile
    path: root.previewPath
    printErrors: false
    // Preserve the old file if a write stops partway.
    atomicWrites: true
    onLoaded: {
      if (root.checking !== null) {
        var draft = root.checking
        root.checking = null
        // A file grown past the limit is neither decoded nor editable: never saved over unseen.
        var disk = data().byteLength > root.previewLimit ? null : text()
        // Already the draft: a retry after an unverified save.
        if (disk === root.editBase || disk === draft) {
          root.saving = draft
          // A write started inside this read's handler drops the read.
          Qt.callLater(() => { if (root.saving === draft) { previewFile.setText(draft); verifySave.restart() } })
          return
        }
        if (disk === null) { ops.note("file grew too large to edit; not saved"); return }
        // Saving again overwrites the change, now shown in the preview.
        root.editBase = disk
        ops.note("changed on disk; save again to overwrite")
      }
      // A file grown past the limit since it was listed is not decoded here: 200 MB blocks for seconds.
      // A save's own read-back still verifies.
      if (root.saving === null && data().byteLength > root.previewLimit) return
      root.utf8 = FilesIndex.isUtf8(data())
      root.rewrites = FilesIndex.hasBom(data()) || FilesIndex.rewritten(text())
      root.fullText = FilesIndex.looksBinary(text()) ? "" : text()
      // Typing during save verification leaves the editor dirty.
      if (root.saving !== null) {
        root.saveError = root.fullText !== root.saving
        root.dirty = root.saveError || FilesIndex.endLine(preview.editorText) !== root.saving
        if (!root.saveError) { root.editBase = root.saving; savedFlash.restart() }
        root.saving = null
      }
    }
    onLoadFailed: {
      root.fullText = ""
      // The draft stays, and saving again retries.
      if (root.checking !== null) ops.note("cannot read the file; not saved")
      if (root.saving !== null) root.saveError = root.dirty = true
      root.checking = root.saving = null
    }
  }

  onRowsChanged: {
    // A folder change shifts the rows; the selection, an open edit, naming or menu stays on its file, and a
    // menu on an entry of a folder's preview on that folder.
    var keep = root.menu.open ? (root.menu.aside ? root.settledSel : root.menu.entry)
      : root.editing || (root.naming && root.naming !== "new") ? root.settledSel : root.kept
    var held = keep ? root.rows.findIndex(e => e.path === keep.path) : -1
    if (held >= 0) root.index = held
    else if (root.index >= root.rows.length) root.index = 0
    // A row gone from under its menu takes the menu with it.
    if (held < 0 && root.menu.open && root.menu.entry && !root.menu.aside) root.menu.close()
    root.claimPending()
  }

  // The pinned search lets go on return or when its window closes; an unsaved edit then
  // returns to the overlay, as it does when Files' own window closes.
  Connections {
    target: root.host
    function onGuestChanged() {
      if (root.host.guest === keys) return
      if (root.editing && root.dirty) {
        root.openScreen = root.focusedScreen()
        root.opened = true
      }
      root.host = null
    }
  }

  // A plain toplevel, so Hyprland tiles, moves, and closes it like any other window.
  FloatingWindow {
    id: window
    visible: root.windowed
    title: "Files"
    color: keys.ground
    implicitWidth: root.cardWidth
    implicitHeight: Style.space(900)
    // Closing the window cannot ask twice, so an unsaved edit returns to the overlay.
    onClosed: {
      if (root.editing && root.dirty) {
        root.openScreen = root.focusedScreen()
        root.opened = true
      }
      root.windowed = false
    }
  }

  PanelWindow {
    id: surface
    // Read with the screen: Quickshell hides a window whose screen is unplugged, and the move shows it again.
    visible: root.opened && !!root.liveScreen
    screen: root.liveScreen
    anchors { top: true; bottom: true; left: true; right: true }
    color: "transparent"
    WlrLayershell.namespace: "omarchy-files"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
    exclusionMode: ExclusionMode.Ignore

    MouseArea { anchors.fill: parent; onClicked: root.close() }

    BorderSurface {
      id: card
      anchors.centerIn: parent
      width: Math.min(root.cardWidth, surface.width * 0.92)
      height: Math.min(Style.space(900), surface.height * 0.80)
      radius: Style.space(24)
      color: Util.alpha(Commons.Color.menu.background, 0.94)
      borderSpec: Border.flat(root.edge, Style.spacing.hairline)

      MouseArea { anchors.fill: parent; onClicked: {} }

      Item {
        id: keys
        // A window's ground, as solid as the overlay's card: Hyprland does not blur windows.
        readonly property color ground: Util.alpha(Commons.Color.menu.background, 0.94)
        // The window has its own border, so it takes the content without the card.
        parent: root.host ? root.host.contentItem : root.windowed ? window.contentItem : card
        anchors.fill: parent
        anchors.margins: Style.spacing.panelPadding
        anchors.bottomMargin: Style.spacing.xl
        focus: true
        Keys.onPressed: function (event) { FilesKeys.onKey(root, ops, preview, event) }

        FilesHeader {
          id: header
          panel: root
          anchors { top: parent.top; left: parent.left; right: parent.right }
        }

        Rectangle {
          id: rule
          anchors { top: header.bottom; left: parent.left; right: parent.right }
          height: Style.spacing.hairline
          color: root.edge
        }

        Item {
          clip: true
          anchors {
            top: rule.bottom; topMargin: Style.spacing.panelGap
            left: parent.left; right: parent.right
            bottom: footRule.top; bottomMargin: Style.spacing.panelGap
          }

          FilesList {
            id: list
            panel: root
            operations: ops
            // Above the preview, which a hovered name's whole may run over.
            z: 1
            anchors { top: parent.top; bottom: parent.bottom }
            x: root.listShown ? 0 : -root.listWidth - Style.spacing.huge
            Behavior on x { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }
            width: root.listWidth
          }

          // The preview rides along with the list at its narrow width and takes the freed
          // width only once the list is out, so it lays out once per slide, not every frame.
          FilesPreview {
            id: preview
            panel: root
            visible: !root.showsProps
            anchors {
              top: parent.top; bottom: parent.bottom
              left: list.right; leftMargin: Style.spacing.huge
            }
            width: list.x > -list.width - Style.spacing.huge
                   ? parent.width - list.width - Style.spacing.huge : parent.width
          }

          FilesProps {
            panel: root
            anchors.fill: preview
            visible: root.showsProps
          }
        }

        Rectangle {
          id: footRule
          anchors {
            bottom: hints.top; bottomMargin: Style.spacing.xl
            left: parent.left; right: parent.right
          }
          height: Style.spacing.hairline
          color: root.edge
        }

        FilesHints {
          id: hints
          panel: root
          anchors { bottom: parent.bottom; left: parent.left; right: parent.right }
        }

        // Last, so it draws over both panes and the legend. Over the overlay it has the whole screen, so
        // a submenu has room beside the card; a window or the pinned search keeps it inside.
        FilesMenu {
          id: menu
          parent: root.host || root.windowed ? keys : surface.contentItem
          anchors.fill: parent
          panel: root
          ops: ops
          list: list.view
        }
      }
    }
  }
}
