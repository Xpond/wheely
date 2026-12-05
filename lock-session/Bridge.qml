pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Io

Item {
  id: root
  property var peer: null
  property var lockState: ({ locked: false, requested: false, secure: false })
  property var pending: null
  property int serial: 0
  property bool passwordPamConfigured: false
  readonly property bool locked: !!lockState.locked || !!(pending && pending.action === "lock")
  // Set by the shell, which tells the bar and plugins the screen is locked.
  property var publishSessionLocked: null
  function syncSessionLocked() { if (typeof publishSessionLocked === "function") publishSessionLocked(locked) }
  onLockedChanged: syncSessionLocked()
  onPublishSessionLockedChanged: syncSessionLocked()
  readonly property string directory: Quickshell.env("HOME") + "/.local/share/wheely/lock-session"
  readonly property string socketPath: Quickshell.env("XDG_RUNTIME_DIR") + "/omarchy-lock-" +
    Quickshell.env("WAYLAND_DISPLAY").replace(/[^a-zA-Z0-9_.-]/g, "_") + ".sock"

  function request(action) {
    if (pending && pending.action === "lock" && action !== "lock") return
    pending = { action: action, serial: Date.now() + "-" + (++serial) }
    if (peer) peer.write(JSON.stringify(pending) + "\n")
    else Qt.callLater(root.launch)
  }

  // Service.qml then locks in-process, taking over a lock this worker never took.
  signal failed(bool lock)
  function giveUp() {
    const lock = !!pending && pending.action === "lock"
    pending = null
    ipc.enabled = false // frees the target for the in-process lock
    failed(lock)
  }

  function launch() {
    if (peer || worker.running || retry.running) return
    worker.running = true
    startup.restart()
  }

  FileView {
    path: "/etc/pam.d/omarchy-lock-password"
    watchChanges: true
    printErrors: false
    onLoaded: root.passwordPamConfigured = true
    onLoadFailed: root.passwordPamConfigured = false
    onFileChanged: reload()
  }

  SocketServer {
    id: server
    path: root.socketPath
    active: true
    handler: Socket {
      id: connection
      onConnectedChanged: {
        if (connected) { root.peer = connection; startup.stop() }
        else if (root.peer === connection) {
          root.peer = null
          const recover = root.locked
          root.lockState = Object.assign({}, root.lockState, { locked: recover, requested: recover,
            pending: recover, sessionLocked: false, secure: false, authenticating: false })
          retry.restart()
          if (recover) root.request("lock")
          // SocketServer owns its disconnected handlers until the server closes.
          server.active = false
          server.active = true
        }
      }
      parser: SplitParser {
        onRead: data => {
          const message = JSON.parse(data)
          // A retiring worker says goodbye; hanging up first keeps its close out of the log.
          if (message.bye) { connection.connected = false; return }
          root.lockState = message.state
          if (root.pending && message.serial === root.pending.serial) root.pending = null
          if (root.pending) connection.write(JSON.stringify(root.pending) + "\n")
        }
      }
    }
  }

  // Detached so restarting the desktop shell cannot kill an active lock.
  // -n also reconnects to an existing worker after a shell crash/restart.
  Process {
    id: worker
    command: ["quickshell", "--no-color", "-n", "-d", "-p", root.directory]
    // Held as a var: bound directly, an object literal types as a map, not the hash Process takes.
    readonly property var variables: ({ OMARCHY_LOCK_SESSION: "1", OMARCHY_LOCK_SOCKET: root.socketPath,
                                        QS_DISABLE_FILE_WATCHER: "1", QS_NO_RELOAD_POPUP: "1" })
    environment: variables
    onExited: code => {
      if (code === 0) return
      console.error("Lockscreen worker failed to start: " + code)
      root.giveUp()
    }
  }
  Timer {
    // Let an exiting worker release its singleton before starting a replacement.
    id: retry
    interval: 100
    onTriggered: if (root.pending) root.launch()
  }
  Timer {
    id: startup
    interval: 5000
    onTriggered: if (!root.peer) {
      console.error("Lockscreen worker did not connect; check its Quickshell log")
      root.giveUp()
    }
  }
  // A short-lived initial worker performs the existing stranded-lock recovery check.
  Component.onCompleted: Qt.callLater(root.launch)

  IpcHandler {
    id: ipc
    target: "lock"
    function lock(): string {
      if (!root.passwordPamConfigured) return "missing-pam"
      // Locked, the worker still hears it: a suspend asks again, and the reader resumes after.
      if (!root.locked || root.peer || !root.pending) root.request("lock")
      return "ok"
    }
    function isLocked(): string { return root.locked ? "true" : "false" }
    // Opening a laptop lid asks for this; unlocked, omarchy-system-lid-open wakes the display itself.
    function wake(): string {
      if (!root.locked) return "unlocked"
      root.request("wake")
      return "ok"
    }
    function status(): string {
      const result = Object.assign({}, root.lockState)
      result.locked = root.locked
      result.requested = !!result.requested || !!(root.pending && root.pending.action === "lock")
      result.passwordPam = root.passwordPamConfigured
      return JSON.stringify(result)
    }
    function preview(): string { root.request("preview"); return "ok" }
    function hidePreview(): string {
      if (root.peer || root.pending) root.request("hidePreview")
      return "ok"
    }
  }
}
