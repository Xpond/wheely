// Every design shares five idle seconds, with recovery time after waking a powered-off monitor.
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const { method } = require("./qml.js")
const read = file => fs.readFileSync(path.join(__dirname, "../patches/shell/plugins/lock", file), "utf8")
const source = read("Service.qml"), view = read("LockView.qml")
const trigger = "(function() {" + source.match(/id: idleBlankTimer[^]*?onTriggered: \{([^]*?)^    }/m)[1] + "})()"
const idleChanged = "(function() {" + source.match(/id: lockIdleMonitor[^]*?onIsIdleChanged: \{([^]*?)^    }/m)[1] + "})()"
const wakeExit = source.match(/id: wakeProcess[^]*?onExited: (.+)/)[1]
const blankExit = source.match(/id: blankProcess[^]*?onExited: (.+)/)[1]
let now = 100000, blankAt = 0, hidden = false, plays = 0
const scope = { Date: { now: () => now }, lockRequested: true, waking: false, unlocking: false,
  authenticatingPassword: false, lastInput: 0, wakeUntil: 0, wakeDelayMs: 0, logEvent() {},
  fingerprintPaused: false, fingerprintResumeTimer: { running: false },
  pauseFingerprint() {}, resumeFingerprint() {}, nudgeFingerprint() {},
  wakeProcess: { running: false }, blankProcess: { running: false },
  // The compositor's report: no input at all for five seconds.
  lockIdleMonitor: { isIdle: true },
  // logind answers at once: no suspend pending.
  sleepCheck: { get running() { return false }, set running(on) { if (on) scope.unlockUnlessSleeping(false) } },
  unlockTimer: { starts: 0, running: false, restart() { this.starts++; this.running = true }, stop() { this.running = false } },
  idleBlankTimer: { idleMs: 5000, resumeMs: Number(source.match(/resumeMs: (\d+)/)[1]), get running() { return blankAt > now }, restart() { blankAt = now + this.interval }, stop() { blankAt = 0 } } }
const display = { loadBackground: true, driving: false, tell(name) { if (name === "play") plays++ } }
Object.defineProperty(display, "blanked", { get: () => hidden })
vm.createContext(display)
Object.defineProperty(scope, "blanked", { get: () => hidden, set: value => {
  if (value === hidden) return
  hidden = value
  vm.runInContext(view.match(/^  onBlankedChanged: (.+)$/m)[1], display)
} })
scope.root = scope
Object.defineProperty(scope, "isIdle", { get: () => scope.lockIdleMonitor.isIdle })
for (const key of ["interval", "armedAt", "resumeMs"])
  Object.defineProperty(scope, key, { get: () => scope.idleBlankTimer[key] })
for (const name of ["armBlankTimer", "runWake", "finishWake", "runBlank", "wakeOnInput", "driveOffThenUnlock", "unlockUnlessSleeping", "noteSleepRequested"])
  method(source, name, scope)
function exit(process, handler) { process.running = false; vm.runInContext(handler, scope) }

scope.armBlankTimer()
assert.equal(blankAt - now, 5000, "initial timeout")
scope.runBlank()
// A key arriving while the display-off command runs must queue the wake behind it.
now += 100
scope.wakeOnInput()
assert.equal(scope.wakeProcess.running, false, "wake raced an unfinished blank command")
assert.equal(blankAt, 0, "blank countdown runs while waking")
exit(scope.blankProcess, blankExit)
assert.equal(scope.wakeProcess.running, true, "queued wake was lost")
now += 4000 // A slow wake must not consume the five seconds available for typing.
exit(scope.wakeProcess, wakeExit)
assert.equal(scope.blanked, false)
assert.equal(plays, 1, "wake required another key to start the animation")
assert.equal(blankAt - now, 30000, "monitor wake allowance")
const recoveryEnds = blankAt
now += 4200 // Measured monitor delay AFTER the wake command returns.
scope.wakeOnInput()
exit(scope.wakeProcess, wakeExit)
assert.equal(blankAt, recoveryEnds, "typing extended or discarded the monitor recovery allowance")
now += 300 // Typing within the wake allowance must not shorten it.
scope.wakeOnInput()
assert.equal(blankAt, recoveryEnds, "a second key shortened monitor recovery")
while (now + 1000 < recoveryEnds) { now += 1000; scope.wakeOnInput() } // Slow typing through the allowance.
now += 1000
scope.wakeOnInput()
assert.equal(blankAt - now, 5000, "password input timeout")
assert.equal(plays, 1, "ordinary typing restarted the animation")
now = blankAt
vm.runInContext(trigger, scope)
assert.equal(scope.blanked, true, "idle did not blank")
exit(scope.blankProcess, blankExit)
// A bound key, as volume or power, never reaches the lock view: only the compositor tells of it.
function reportIdle(idle) { scope.lockIdleMonitor.isIdle = idle; vm.runInContext(idleChanged, scope) }
reportIdle(false)
assert.equal(scope.wakeProcess.running, true, "a bound key left the lock blanked")
scope.wakeOnInput() // Any other key arrives both ways.
exit(scope.wakeProcess, wakeExit)
assert.deepEqual([scope.blanked, plays, scope.wakeProcess.running], [false, 2, false], "input after a blank did not wake it once")
reportIdle(true)
assert.equal(scope.blanked, false, "going idle cut the monitor's wake allowance short")
reportIdle(false)
now = blankAt
vm.runInContext(trigger, scope)
assert.equal(scope.blanked, false, "blanked under a bound key still in use, so the next one could not wake it")
reportIdle(true)
assert.equal(scope.blanked, true, "never blanked once input went quiet")
exit(scope.blankProcess, blankExit)
scope.armBlankTimer()
assert.equal(blankAt - now, 5000, "a display lit by resume was never blanked again")
scope.blanked = false
scope.armBlankTimer()
now = blankAt + 10000
vm.runInContext(trigger, scope)
assert.equal(scope.blanked, false, "resuming from suspend blanked immediately")
assert.equal(blankAt - now, 60000, "resume did not give the panel a minute to light")
scope.authenticatingPassword = true
now = blankAt
vm.runInContext(trigger, scope)
assert.equal(scope.blanked, false, "an in-flight password check was blanked")
scope.lockRequested = false
scope.driveOffThenUnlock()
assert.equal(scope.unlockTimer.starts, 0, "an unlocked session started an unlock")
scope.lockRequested = true
scope.driveOffThenUnlock()
scope.driveOffThenUnlock()
assert.equal(scope.unlockTimer.starts, 1, "authentication started the exit more than once")
// A suspend asks for the lock first; mid-exit that request must hold it, or the machine wakes unlocked.
scope.noteSleepRequested()
assert.deepEqual([scope.unlocking, scope.unlockTimer.running], [false, false], "a lock asked for during the exit still unlocked")
// The design, already leaving, comes back; after a finished unlock, its input off, it does not.
const told = [], shown = { inputEnabled: true, blanked: false, driving: true, tell: name => told.push(name), Qt: { callLater: f => f() } }
method(view, "replay", shown)
const drivingChanged = view.match(/^  onDrivingChanged: (.+)$/m)[1]
for (const [driving, inputEnabled] of [[true, false], [false, true], [true, false], [false, false]])
  vm.runInContext(drivingChanged, Object.assign(shown, { driving, inputEnabled }))
assert.deepEqual(told, ["leave", "play", "leave"], "a cancelled unlock left the design gone")
console.log("ok: one wake replays the design; monitor recovery, overlapping commands and password keys preserve usable typing time")

// Ready outputs lock immediately; a missing output still follows the stabilization path.
let ready = true
Object.assign(scope, {
  hasRealScreen: () => ready,
  sessionLock: { locked: false, secure: false },
  sessionLockStabilizeTimer: { running: false, restart() { this.running = true } },
  pendingSessionLockTimer: { running: false, start() { this.running = true }, stop() { this.running = false } }
})
for (const name of ["queueSessionLock", "requestSessionLock"]) method(source, name, scope)
scope.queueSessionLock()
assert.equal(scope.sessionLock.locked, true, "a ready screen still waits before locking")
assert.equal(scope.sessionLockStabilizeTimer.running, false)
scope.sessionLock.locked = false
ready = false
scope.queueSessionLock()
assert.equal(scope.sessionLock.locked, false, "locked without a real output")
assert.equal(scope.sessionLockStabilizeTimer.running, true)
ready = true
scope.requestSessionLock()
assert.equal(scope.sessionLock.locked, false, "bypassed an ongoing output stabilization")
scope.sessionLockStabilizeTimer.running = false
scope.requestSessionLock()
assert.equal(scope.sessionLock.locked, true, "never locked after the output settled")
console.log("ok: ready outputs lock immediately; missing outputs retain stabilization")
