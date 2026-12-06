"""A 3D model converts outside the shell: what Files shows while it does, once it has, and when it can't."""
import re
import shutil

POLL = '''
  Timer { interval: 20; repeat: true; running: true; onTriggered: {
    if (model.loading) return
    var got = [model.failed, model.noImporter, %s]
    if (JSON.stringify(got) !== JSON.stringify(%s)) { console.error("FAIL", JSON.stringify(got)); Qt.exit(1) }
    else { console.log("PASS"); Qt.quit() }
  } }
'''


def check(files, base, run, block):
    # balsam's scene and assimp's bounds arrive together, in the cache; a damaged file fails without
    # blaming assimp, and without assimp the preview names it.
    (base / "box.obj").write_text("v 0 0 0\nv 2 0 0\nv 0 4 0\nv 0 0 6\nf 1 2 3\nf 1 2 4\nf 1 3 4\nf 2 3 4\n")
    (base / "broken.glb").write_bytes(b"glTF" + bytes(60))
    cache = f"file://{base}/cache/wheely/models/"
    run("files-model-converts", f'  FilesModel {{ id: model; path: "{base}/box.obj" }}' + POLL % (
        f'model.scene.startsWith("{cache}") && model.scene.endsWith("/Box.qml"), model.low.x, model.high.y, model.high.z',
        '[false, false, true, 0, 4, 6]'))
    run("files-model-fails", f'  FilesModel {{ id: model; path: "{base}/broken.glb" }}' + POLL % ('model.scene', '[true, false, ""]'))
    bare = base / "bare"
    bare.mkdir()
    for tool in ["quickshell", "sh"]:
        (bare / tool).symlink_to(shutil.which(tool))
    run("files-model-needs-assimp", f'  FilesModel {{ id: model; path: "{base}/box.obj" }}' + POLL % ('model.scene', '[true, true, ""]'),
        extra={"PATH": str(bare)})

    # Past 8 MB the note asks for a moment while the model converts; past 128 MB there is no preview.
    note = files[files.index("  readonly property string previewNote:"):files.index("  // Payloads may choose")]
    run("files-model-note", '''
  property bool editing: false
  property var settledSel: ({ name: "a.stl", size: 9437184 })
  property bool showsCode: false
  property string previewBody: ""
  property bool showsDiff: false
  property bool showsVideo: false
  property bool showsAudio: false
  property bool showsImage: false
  property bool showsPdf: false
  QtObject { id: preview; property bool modelFailed: false; property bool modelLoading: true; property string modelNeeds: "" }
''' + block(files, r"^  function media\(") + "\n" + re.search(r"^  readonly property bool showsModel:.*$", files, re.M).group()
        + "\n" + note + '''
  Timer { interval: 0; running: true; onTriggered: {
    var seen = [previewNote]
    settledSel = { name: "a.stl", size: 1048576 }
    seen.push(previewNote)
    preview.modelLoading = false
    seen.push(previewNote)
    preview.modelFailed = true; preview.modelNeeds = "assimp"
    seen.push(previewNote)
    settledSel = { name: "a.stl", size: 209715200 }
    seen.push(previewNote)
    var want = ["9.0M  ·  no preview\\nLarge model, it takes a moment to load", "", "",
                "1.0M  ·  no preview\\nInstall assimp to preview 3D models", "200M  ·  no preview"]
    if (JSON.stringify(seen) !== JSON.stringify(want)) { console.error("FAIL", JSON.stringify(seen)); Qt.exit(1) }
    else { console.log("PASS"); Qt.quit() }
  } }
''')
