"""A video's preview: at once where Qt decodes in software, else a still first and the player after a rest."""
import subprocess
import qslog


def check(repo, base, run):
    clip = base / "clip.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=10", "-t", "1",
                    "-aspect", "32:9", "-c:v", "mpeg4", str(clip)], check=True)
    source = (repo / "plugins/xpo.files/FilesVideo.qml").read_text()
    (base / "FilesVideo.qml").write_text(qslog.patch(source, "  id: root\n",
        "  id: root\n  readonly property alias testPlayer: player\n  readonly property alias testStill: still\n", exactly=True))
    body = '''
  readonly property string clip: "file://%s"
  function check(ok, message) { if (!ok) { console.error("FAIL", message); Qt.exit(1) } }
  function started(video) { return String(video.testPlayer.source) === root.clip }
''' % clip
    quiet = (r"qt\.multimedia", r"PulseAudioService")   # nothing here needs sound
    run("video-still", body + '''
  FilesVideo { id: left; width: 400; height: 300; path: root.clip.slice(7) }
  FilesVideo { id: asked; width: 400; height: 300; path: root.clip.slice(7) }
  Timer { property int ticks: 0; interval: 50; running: true; repeat: true; onTriggered: {
    if (left.testStill.status !== Image.Ready && ++ticks < 25) return
    stop()
    check(String(left.testStill.source).startsWith("data:image/jpeg"), "no still came before the player")
    check(left.testStill.implicitWidth === 640, "wide pixels were drawn square: " + left.testStill.implicitWidth)
    check(!started(left) && !started(asked), "the player started before the selection rested")
    asked.toggle()
    check(started(asked), "asking to play did not start the player")
  } }
  Timer { interval: 1900; running: true; onTriggered: {
    check(started(left), "resting did not start the player"); console.log("PASS"); Qt.quit()
  } }
''', {"QT_FFMPEG_DECODING_HW_DEVICE_TYPES": ""}, quiet)
    run("video-at-once", body + '''
  FilesVideo { id: video; width: 400; height: 300; path: root.clip.slice(7) }
  Timer { interval: 300; running: true; onTriggered: {
    check(started(video) && !String(video.testStill.source), "software decoding waited, or drew a still"); console.log("PASS"); Qt.quit()
  } }
''', {"QT_FFMPEG_DECODING_HW_DEVICE_TYPES": ","}, quiet)
    print("ok: a video plays at once in software, and elsewhere shows a still until rested on or asked to play")
