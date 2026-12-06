"""A 3D model converts outside the shell: what Files shows while it does, once it has, and when it can't."""
import glob
import re
import shutil
import subprocess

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
    # blaming assimp or calling itself a point cloud, points with no faces fail as one, and without
    # assimp the preview names it.
    (base / "box.obj").write_text("v 0 0 0\nv 2 0 0\nv 0 4 0\nv 0 0 6\nf 1 2 3\nf 1 2 4\nf 1 3 4\nf 2 3 4\n")
    (base / "broken.glb").write_bytes(b"glTF" + bytes(60))
    (base / "splat.ply").write_text("ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\n"
                                    "property float z\nend_header\n0 0 0\n1 0 0\n0 1 0\n")
    cache = f"file://{base}/cache/wheely/models/"
    run("files-model-converts", f'  FilesModel {{ id: model; path: "{base}/box.obj" }}' + POLL % (
        f'model.scene.startsWith("{cache}") && model.scene.endsWith("/Box.qml"), model.low.x, model.high.y, model.high.z',
        '[false, false, true, 0, 4, 6]'))
    run("files-model-fails", f'  FilesModel {{ id: model; path: "{base}/broken.glb" }}'
        + POLL % ('model.pointCloud, model.scene', '[true, false, false, ""]'))
    run("files-model-point-cloud", f'  FilesModel {{ id: model; path: "{base}/splat.ply" }}'
        + POLL % ('model.pointCloud, model.scene', '[true, false, true, ""]'))

    # A texture past 1024 px shrinks before the shell decodes it.
    (base / "skin.png").write_bytes(subprocess.run(["magick", "-size", "2048x1024", "xc:red", "png:-"],
                                                   capture_output=True, check=True).stdout)
    (base / "skinned.mtl").write_text("newmtl skin\nmap_Kd skin.png\n")
    (base / "skinned.obj").write_text("mtllib skinned.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 0 1\n"
                                      "usemtl skin\nf 1/1 2/2 3/3\n")
    run("files-model-textures", f'  FilesModel {{ id: model; path: "{base}/skinned.obj" }}'
        + POLL % ('!!model.scene', '[false, false, true]'))
    shrunk = subprocess.run(["identify", "-format", "%wx%h"] + glob.glob(f"{base}/cache/wheely/models/*/maps/skin.png"),
                            capture_output=True, text=True, check=True).stdout
    assert shrunk == "1024x512", shrunk
    print("ok: a model's texture shrinks to 1024 px, keeping its shape")
    bare = base / "bare"
    bare.mkdir()
    for tool in ["quickshell", "sh"]:
        (bare / tool).symlink_to(shutil.which(tool))
    run("files-model-needs-assimp", f'  FilesModel {{ id: model; path: "{base}/box.obj" }}' + POLL % ('model.scene', '[true, true, ""]'),
        extra={"PATH": str(bare)})

    # Past 8 MB the note asks for a moment while the model converts; past 128 MB, or for a point cloud,
    # there is no preview, and the note says why.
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
  QtObject {
    id: preview
    property bool modelFailed: false
    property bool modelLoading: true
    property string modelNeeds: ""
    property bool modelPoints: false
  }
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
    preview.modelNeeds = ""; preview.modelPoints = true
    seen.push(previewNote)
    settledSel = { name: "a.stl", size: 209715200 }
    seen.push(previewNote)
    var want = ["9.0M  ·  no preview\\nLarge model, it takes a moment to load", "", "",
                "1.0M  ·  no preview\\nInstall assimp to preview 3D models", "1.0M  ·  no preview\\nA point cloud, not a mesh",
                "200M  ·  no preview\\nOver 128 MB, too large to preview"]
    if (JSON.stringify(seen) !== JSON.stringify(want)) { console.error("FAIL", JSON.stringify(seen)); Qt.exit(1) }
    else { console.log("PASS"); Qt.quit() }
  } }
''')
