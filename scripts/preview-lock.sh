#!/usr/bin/env bash
# Show a lock-screen design as this checkout has it, in a window: no install, no password, and never a lock.
# Usage: scripts/preview-lock.sh [design]   (the chosen one by default)
set -euo pipefail
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
config=$(mktemp -d)
trap 'rm -rf "$config"' EXIT
ln -s "$repo/patches/shell/plugins/lock/LockView.qml" "$config"
ln -s "${OMARCHY_PATH:-/usr/share/omarchy}/shell/Commons" "$config/Commons"
cat > "$config/shell.qml" <<'QML'
//@ pragma Env QSG_RENDER_LOOP=threaded
import QtQuick
import Quickshell

ShellRoot {
  Window {
    visible: true
    onClosing: Qt.quit()
    LockView {
      anchors.fill: parent
      designs: Quickshell.env("DESIGNS")
      design: Quickshell.env("DESIGN")
      backgroundPath: Quickshell.env("BACKGROUND")
      inputEnabled: false
    }
  }
}
QML
DESIGNS=$repo/lock/ DESIGN=${1:-$("$repo/bin/omarchy-lock-design" current)} \
  BACKGROUND=$(readlink -f ~/.local/state/omarchy/current/background) quickshell -p "$config"
