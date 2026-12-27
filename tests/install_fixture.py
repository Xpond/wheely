"""Temporary installer tree, fake system commands and package state."""
import gzip
import hashlib
import os
import re
import shlex
import shutil
import subprocess
from desktop import prepare
from qslog import patch


class Installer:
    def __init__(self, source, base):
        self.base = base
        self.repo = self.base / "repo with ' $(touch injected)"
        self.user = self.base / "user"
        self.shell = self.base / "shell"
        self.lock = self.base / "system/wheely"
        self.stubs = self.base / "stubs"
        self.package = self.base / "package"
        self.stubs.mkdir()
        prepare(source, self.repo, self.user, self.stubs)
        shutil.copytree(source / "patches", self.repo / "patches")
        shutil.copytree(source / "patches/orig", self.shell)
        shutil.copytree(source / "bin", self.repo / "bin")
        shutil.copytree(source / "lock/tunnel", self.repo / "lock/tunnel")
        (self.repo / "background").mkdir()
        shutil.copytree(source / "lock-session", self.repo / "lock-session")
        for plugin in (source / "plugins").iterdir():
            (self.repo / "plugins" / plugin.name).mkdir(parents=True)
        for name in ["install.sh", "revert.sh"]:
            text = (source / name).read_text()
            (self.repo / name).write_text(patch(text, "SHELL_DIR=/usr/share/omarchy/shell",
                                                "SHELL_DIR=" + shlex.quote(str(self.shell))))
            (self.repo / name).chmod(0o755)
        helper = self.repo / "scripts/shell-files.sh"
        text = patch(helper.read_text(), "PACKAGE_LOCAL=/var/lib/pacman/local",
                     "PACKAGE_LOCAL=" + shlex.quote(str(self.package / "local")))
        text = patch(text, "LOCK_DIR=/usr/local/share/wheely", "LOCK_DIR=" + shlex.quote(str(self.lock)))
        helper.write_text(patch(text, "PACKAGE_CACHE=/var/cache/pacman/pkg",
                                "PACKAGE_CACHE=" + shlex.quote(str(self.package / "cache"))))
        commands = {
            # Each rule stops a copy into a shell file partway: partial for shell.qml, and once:, again: or
            # always: NAME for that file's first copy in a run, its later ones, or all of them.
            "sudo": '''touch "$HOME/sudo-calls"
if [[ $1 == install && "${@: -1}" == *.wheely-new ]]; then
  name=$(basename "${@: -1}" .wheely-new)
  count=$(( $(cat "$HOME/copies-$name" 2>/dev/null || echo 0) + 1 )); echo "$count" > "$HOME/copies-$name"
  for rule in ${CHECK_FAIL:-}; do
    case $rule in
      partial) [[ $name == shell.qml ]] ;; "once:$name") (( count == 1 )) ;;
      "again:$name") (( count > 1 )) ;; "always:$name") true ;; *) false ;;
    esac && { head -c 20 "${@: -2:1}" > "${@: -1}"; exit 1; }
  done
fi
exec "$@"''',
            "notify-send": "exit 0",
            # The shell owns live.json: it drops dismissed rows itself.
            "omarchy-notification-dismiss": '''echo dismiss >> "$HOME/restarts"
live="$HOME/.local/state/omarchy/notifications/live.json"
jq --arg s "$1" 'map(select(.summary | contains($s) | not))' "$live" > "$live.new" && /usr/bin/mv "$live.new" "$live"''',
            # install.sh finds the shell with quickshell, never pgrep. A fallback to pgrep would find
            # this PID, so "no-shell" catches it even on a host where no Quickshell runs.
            "pgrep": "echo 1",
            # Over SSH there is no display, and only --any-display lists the desktop's shell.
            "quickshell": '''if [[ "$*" != "list -j --any-display -p $CHECK_SHELL" || "${CHECK_FAIL:-}" == no-shell ]]; then
  echo "No running instances"; exit 0
fi
echo '[{"pid": 424242}]' ''',
            "grep": '''case "$*" in
  *QSGRenderThread*)
    if [[ "$*" == *"/proc/424242/task/"* ]]; then
      [[ "${CHECK_FAIL:-}" != render ]]
    else
      [[ "${CHECK_FAIL:-}" == render || "${CHECK_FAIL:-}" == no-shell ]]
    fi ;;
  *) exec /usr/bin/grep "$@" ;;
esac''',
            "sleep": "exit 0",
            "mv": '[[ "${CHECK_FAIL:-}" == mv && "$*" == *shell.json* ]] && exit 1\nexec /usr/bin/mv "$@"',
            "omarchy": '''[[ "$1 $2" == "restart shell" ]] && echo restart >> "$HOME/restarts"
[[ $1 == plugin ]] && echo "$2 $3" >> "$HOME/plugin-calls"
if [[ "$1 $2" == "hook install" ]]; then
  [[ "${CHECK_FAIL:-}" == hook ]] && exit 1
  dest="$HOME/.config/omarchy/hooks/post-update.d"
  mkdir -p "$dest"
  cp "$4" "$dest/$(basename "$4")"
  chmod +x "$dest/$(basename "$4")"
fi
exit 0''',
        }
        for name, command in commands.items():
            script = self.stubs / name
            script.write_text("#!/bin/bash\n" + command + "\n")
            script.chmod(0o755)
        self.env = dict(os.environ, HOME=str(self.user), PATH=str(self.stubs) + ":" + os.environ["PATH"],
                        CHECK_SHELL=str(self.shell))

        self.stock = {p.relative_to(source / "patches/orig").as_posix(): p.read_bytes()
                      for p in (source / "patches/orig").rglob("*.qml")}
        self.files = sorted(self.stock)
        self.publish(self.stock)
        self.git("init", "-q")
        self.git("add", "patches")
        self.git("commit", "-qm", "patches")

    # A pacman package: its mtree checksums say what stock is, and its cached archive holds it.
    def publish(self, files, version=None, name="omarchy"):
        version = version or re.search(r"^BASE=(\S+)", (self.repo / "install.sh").read_text(), re.M)[1] + "-1"
        shutil.rmtree(self.package / "local", ignore_errors=True)
        root = self.package / "root"
        shutil.rmtree(root, ignore_errors=True)
        shutil.rmtree(self.package / "cache", ignore_errors=True)
        (self.package / "cache").mkdir(parents=True)
        lines = ["#mtree"]
        for relative, data in files.items():
            path = root / "usr/share/omarchy/shell" / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            lines.append(f"./usr/share/omarchy/shell/{relative} mode=644 "
                         f"sha256digest={hashlib.sha256(data).hexdigest()}")
        db = self.package / f"local/{name}-{version}"
        db.mkdir(parents=True, exist_ok=True)
        with gzip.open(db / "mtree", "wt") as stream:
            stream.write("\n".join(lines) + "\n")
        subprocess.run(["bsdtar", "-c", "--zstd", "-f", str(self.package / f"cache/{name}-{version}-x86_64.pkg.tar.zst"),
                        "-C", str(root), "usr"], check=True)

    def git(self, *args):
        return subprocess.run(["git", "-C", str(self.repo), "-c", "user.name=test", "-c", "user.email=test@example.com",
                               *args], check=True, capture_output=True)

    def run(self, script="install.sh", failure="", args=()):
        for count in self.user.glob("copies-*"): count.unlink()
        (self.user / "sudo-calls").unlink(missing_ok=True)
        return subprocess.run([str(self.repo / script), *args], cwd=self.base,
                              env=dict(self.env, CHECK_FAIL=failure),
                              text=True, capture_output=True, timeout=15)

    def installed(self, relative):
        return (self.shell / relative).read_bytes()

    def patched(self, relative):
        return (self.repo / "patches/shell" / relative).read_bytes()

    def all_stock(self):
        return all(self.installed(relative) == self.stock[relative] for relative in self.files)
