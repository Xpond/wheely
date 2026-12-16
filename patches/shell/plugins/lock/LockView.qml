import QtQuick
import Quickshell
import Quickshell.Io
import QtQuick.Effects
import qs.Commons
import qs.Commons as Commons

Item {
  id: root

  property string backgroundPath: ""
  property string videoPosterPath: ""
  property int backgroundVersion: 0
  property string backgroundVersionPrefix: "v"
  property size wallpaperDecodeSize: Qt.size(0, 0)
  property bool fingerprintConfigured: false
  property bool fingerprintUnavailable: false
  property bool authenticatingPassword: false
  property string failureMessage: ""
  property int failedAttempts: 0
  property bool inputEnabled: true
  property bool loadBackground: true
  property string passwordText: ""
  property bool syncingPasswordText: false
  // Set once authentication succeeds: the design plays its exit before the lock releases.
  property bool driving: false
  property bool blanked: false
  // Designs live outside the shell, a folder each; lock-design names the one shown.
  property string designs: Quickshell.env("HOME") + "/.local/share/wheely/lock/"
  // A name, never a path: the file is anyone's who can write it, and a scene is code beside the password.
  property string design: /^[a-z0-9-]+$/.test(chosen.text().trim()) ? chosen.text().trim() : "wallpaper"
  property bool viewReady: false

  readonly property string placeholderText: Commons.I18n.t("lock.enterPassword")
  readonly property int fieldWidth: 380
  readonly property int fieldHeight: 56
  readonly property int fieldInset: 28
  readonly property int fieldFontSize: Style.font.heading
  readonly property int passwordDotFontSize: Math.round(Style.font.heading * 1.125)
  readonly property int passwordDotLetterSpacing: Math.round(Style.font.heading * 0.25)
  // Space to keep clear on each side of the field for the fingerprint icon
  // (icon width plus a gap) so the centered dots never run under it.
  readonly property real fingerprintReserve: fingerprintConfigured ? Math.round(fingerprintIcon.implicitWidth + 12) : 0
  // Shrink the dots to fit once the password outgrows the field, so every
  // keystroke stays visible — otherwise long passwords clip with no feedback.
  readonly property real passwordDotScale: dotMetrics.advanceWidth > 0
    ? Math.min(1, (passwordInput.width - 4) / dotMetrics.advanceWidth)
    : 1
  readonly property bool showPasswordCursor: inputEnabled && !authenticatingPassword && failureMessage.length === 0
  readonly property bool errorState: failureMessage.length > 0
  // The design's own light edges the field, white for designs without one.
  readonly property color edgeColor: errorState ? Commons.Color.lock.borderError : scene.item && scene.item.accent || "white"
  // How long the design's exit runs before the lock releases, 1.1s for designs without their own.
  readonly property int releaseDelay: scene.item && scene.item.releaseDelay || 1100
  // Once the password is accepted the field clears quickly, ahead of the design's exit.
  property real fieldOpacity: driving ? 0 : 1
  Behavior on fieldOpacity { NumberAnimation { duration: 300; easing.type: Easing.OutQuad } }

  // A video wallpaper shows its still poster: nothing plays behind the lock.
  readonly property bool video: Util.isVideoPath(root.backgroundPath)

  signal submitPassword(string password)
  signal passwordTextEdited(string password)
  signal clearFailureRequested()
  signal wakeRequested()

  function forcePasswordFocus() {
    passwordInput.forceActiveFocus()
  }

  function clearPassword() {
    passwordTextEdited("")
  }

  // Waking a DPMS-blanked display can stall the compositor for seconds while
  // the monitor modesets, so the wake key's release arrives late and client-side
  // key repeat floods the field with that character. A held key has no business
  // typing a password; only holding Backspace/Delete to clear stays useful.
  function dropsAutoRepeat(key) {
    return key !== Qt.Key_Backspace && key !== Qt.Key_Delete
  }

  function syncPasswordText() {
    if (passwordInput.text === passwordText) return
    syncingPasswordText = true
    passwordInput.text = passwordText
    syncingPasswordText = false
  }

  // A design is a Scene.qml given this view as its host; it may offer play(), hide() and leave().
  function showDesign() {
    scene.setSource("file://" + designs + design + "/Scene.qml", { host: root })
  }

  function tell(name) {
    if (scene.item && scene.item[name]) scene.item[name]()
  }

  // The field loses focus while a password is checked (it is disabled then),
  // and forcing focus onto it would not stick until the check ends.
  function restorePasswordFocus() {
    if (inputEnabled && passwordInput.enabled && !passwordInput.activeFocus) forcePasswordFocus()
  }

  onPasswordTextChanged: syncPasswordText()
  // Shake on a wrong password, not on initial construction or reset to 0.
  onFailedAttemptsChanged: {
    if (!viewReady) return
    if (failedAttempts > 0 && !Style.reduceMotion) {
      shakeAnimation.restart()
    } else {
      shakeAnimation.stop()
      shakeTransform.x = 0
    }
  }
  onInputEnabledChanged: {
    if (inputEnabled) Qt.callLater(forcePasswordFocus)
  }

  // A VT switch, which the NVIDIA driver forces around every suspend, takes the
  // keyboard away and Qt drops the field's focus with it. Nothing gives it back
  // when the keyboard returns, so typing went nowhere until the field was clicked.
  Window.onActiveFocusItemChanged: Qt.callLater(restorePasswordFocus)
  Component.onCompleted: {
    viewReady = true
    syncPasswordText()
    if (inputEnabled) Qt.callLater(forcePasswordFocus)
    showDesign()
  }
  onLoadBackgroundChanged: if (loadBackground) tell("play")
  // An unlock called off mid-exit, by a suspend asking for the lock, brings the design back; one that
  // finished has its input off already.
  function replay() { if (inputEnabled && !blanked) tell("play") }
  onDrivingChanged: driving ? tell("leave") : Qt.callLater(replay)
  onBlankedChanged: if (loadBackground && !driving) tell(blanked ? "hide" : "play")

  FileView {
    id: chosen
    path: Quickshell.env("HOME") + "/.config/wheely/lock-design"
    // Read at once, so the first design shown is the chosen one.
    blockLoading: true
    printErrors: false
  }

  // Measures the masked password at full size; passwordDotScale compares this
  // against the field width to decide how far the dots must shrink to fit.
  TextMetrics {
    id: dotMetrics
    font.family: Style.font.family
    font.pixelSize: root.passwordDotFontSize
    font.letterSpacing: root.passwordDotLetterSpacing
    text: "●".repeat(passwordInput.text.length)
  }

  Rectangle {
    anchors.fill: parent
    color: Commons.Color.background

    // A design that fails to load leaves this plain background, and the field still unlocks.
    Loader {
      id: scene
      anchors.fill: parent
      onLoaded: if (root.loadBackground) root.tell("play")
    }

    MouseArea {
      anchors.fill: parent
      hoverEnabled: true
      // Qt raises the pointer's arrival as the lock appears as a move; only a move from there is input.
      property point arrival: Qt.point(-1, -1)
      onClicked: { root.wakeRequested(); root.forcePasswordFocus() }
      onPositionChanged: function (mouse) {
        if (arrival.x < 0) arrival = Qt.point(mouse.x, mouse.y)
        else if (mouse.x !== arrival.x || mouse.y !== arrival.y) root.wakeRequested()
      }
    }

    // The field is frosted glass over the design, edged in its light, which glows faintly around it.
    Rectangle {
      id: halo
      anchors.fill: inputField
      radius: inputField.radius
      color: "transparent"
      border.width: 3
      border.color: root.edgeColor
      visible: false
    }

    MultiEffect {
      anchors.fill: halo
      source: halo
      blurEnabled: true
      blur: 1
      blurMax: 24
      opacity: 0.55 * root.fieldOpacity
      // A wrong password shakes the field; its glow and glass go with it.
      transform: shakeTransform
    }

    // The design behind the field, with a margin so the blur reaches past its edge.
    ShaderEffectSource {
      id: backdrop
      anchors.fill: inputField
      anchors.margins: -40
      sourceItem: scene
      sourceRect: Qt.rect(x, y, width, height)
      visible: false
    }

    Item {
      id: glassShape
      anchors.fill: backdrop
      visible: false
      layer.enabled: true
      Rectangle { anchors.fill: parent; anchors.margins: 40; radius: inputField.radius }
    }

    MultiEffect {
      anchors.fill: backdrop
      source: backdrop
      autoPaddingEnabled: false
      blurEnabled: true
      blur: 1
      blurMax: 40
      maskEnabled: true
      maskSource: glassShape
      opacity: root.fieldOpacity
      transform: shakeTransform
    }

    Rectangle {
      id: inputField
      width: root.fieldWidth
      height: root.fieldHeight
      anchors.horizontalCenter: parent.horizontalCenter
      anchors.bottom: parent.bottom
      // Whole pixels keep the edge a sharp hairline.
      anchors.bottomMargin: Math.round(parent.height * 0.08)
      color: Qt.rgba(0.02, 0.03, 0.05, 0.5)
      border.width: 1
      border.color: root.edgeColor
      radius: height / 2
      clip: true
      opacity: root.fieldOpacity

      transform: Translate {
        id: shakeTransform

        // A head shaking no: four swings that die down, 250ms in all.
        SequentialAnimation on x {
          id: shakeAnimation
          running: false
          NumberAnimation { to: -14; duration: Style.duration(45); easing.type: Easing.OutQuad }
          NumberAnimation { to: 12; duration: Style.duration(65); easing.type: Easing.InOutSine }
          NumberAnimation { to: -8; duration: Style.duration(55); easing.type: Easing.InOutSine }
          NumberAnimation { to: 4; duration: Style.duration(45); easing.type: Easing.InOutSine }
          NumberAnimation { to: 0; duration: Style.duration(40); easing.type: Easing.OutQuad }
        }
      }

      TextInput {
        id: passwordInput
        anchors.fill: parent
        anchors.rightMargin: root.fieldInset + root.fingerprintReserve
        anchors.leftMargin: root.fieldInset + root.fingerprintReserve
        verticalAlignment: TextInput.AlignVCenter
        horizontalAlignment: TextInput.AlignHCenter
        activeFocusOnPress: true
        clip: true
        enabled: root.inputEnabled && !root.authenticatingPassword
        readOnly: root.authenticatingPassword
        echoMode: TextInput.Password
        passwordCharacter: "\u25CF"
        passwordMaskDelay: 0
        color: "white"
        selectionColor: Commons.Color.lock.selection
        selectedTextColor: Commons.Color.lock.text
        font.family: Style.font.family
        font.pixelSize: text.length > 0 ? Math.max(1, Math.floor(root.passwordDotFontSize * root.passwordDotScale)) : root.fieldFontSize
        font.letterSpacing: text.length > 0 ? root.passwordDotLetterSpacing * root.passwordDotScale : 0
        cursorVisible: activeFocus && root.showPasswordCursor && text.length > 0
        cursorDelegate: Rectangle {
          width: 2
          color: "white"
          visible: passwordInput.cursorVisible
        }

        onTextChanged: {
          if (!root.syncingPasswordText) root.passwordTextEdited(text)
          if (text.length > 0) {
            root.wakeRequested()
          }
          if (text.length > 0 && root.failureMessage.length > 0) root.clearFailureRequested()
        }

        onAccepted: {
          var submitted = root.passwordText
          root.passwordTextEdited("")
          if (submitted.length > 0) root.submitPassword(submitted)
        }

        Keys.onPressed: function(event) {
          root.wakeRequested()
          if (event.isAutoRepeat && root.dropsAutoRepeat(event.key)) {
            event.accepted = true
            return
          }
          if (event.key === Qt.Key_Escape || (event.modifiers & Qt.ControlModifier && event.key === Qt.Key_U)) {
            root.passwordTextEdited("")
            event.accepted = true
          }
        }
      }

      Text {
        textFormat: Text.PlainText
        anchors.fill: passwordInput
        text: root.authenticatingPassword || root.driving ? Commons.I18n.t("lock.checking") : (root.failureMessage.length > 0 ? root.failureMessage : root.placeholderText)
        visible: passwordInput.text.length === 0
        color: root.authenticatingPassword || root.driving ? "white" : (root.failureMessage.length > 0 ? Commons.Color.lock.textError : Qt.rgba(1, 1, 1, 0.62))
        font.family: Style.font.family
        font.pixelSize: root.fieldFontSize
        horizontalAlignment: Text.AlignHCenter
        verticalAlignment: Text.AlignVCenter
        elide: Text.ElideRight
      }

      Text {
        id: fingerprintIcon
        objectName: "fingerprintIndicator"
        textFormat: Text.PlainText
        anchors.right: parent.right
        anchors.rightMargin: 22
        anchors.verticalCenter: parent.verticalCenter
        visible: root.fingerprintConfigured
        text: root.fingerprintUnavailable ? "󰺱" : "󰈷"
        color: root.fingerprintUnavailable ? Commons.Color.lock.textError : Qt.rgba(1, 1, 1, 0.62)
        font.family: Style.font.family
        font.pixelSize: Math.round(root.fieldFontSize * 1.1)
        horizontalAlignment: Text.AlignHCenter
        verticalAlignment: Text.AlignVCenter
      }
    }

    // The crossed-out icon has no meaning to a user who has never seen it — it
    // is not intuitive that it signals a broken reader — so the words carry the
    // explanation and the icon only reinforces it.
    Text {
      objectName: "fingerprintUnavailableNotice"
      textFormat: Text.PlainText
      anchors.top: inputField.bottom
      anchors.topMargin: 18
      anchors.horizontalCenter: inputField.horizontalCenter
      visible: root.fingerprintConfigured && root.fingerprintUnavailable
      text: Commons.I18n.t("lock.fingerprintUnavailable")
      color: Commons.Color.lock.textError
      font.family: Style.font.family
      font.pixelSize: Style.font.heading
      font.italic: true
      horizontalAlignment: Text.AlignHCenter
    }
  }
}
