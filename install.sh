#!/bin/bash
# Install plugins and rebase the shell patches onto upstream changes.
set -uo pipefail
# As root this would leave root's files in the user's config; it asks for sudo where it needs it.
(( EUID )) || { echo "Run as your own user, not root" >&2; exit 1; }
[[ $# == 0 || $* == --agent-skill ]] || { echo "Usage: install.sh [--agent-skill]" >&2; exit 1; }

SHELL_DIR=/usr/share/omarchy/shell
REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# Resolved, so a write replaces a symlink's target rather than the link.
CONF=$(realpath -m ~/.config/omarchy/shell.json)
STATE=~/.local/state/wheely
source "$REPO/scripts/shell-files.sh"

# Hook failures can scroll away, so report them on the desktop too.
alert() {
  printf '\n\e[31m%s\e[0m\n' "$1" >&2
  printf '%s\n' "${@:2}" >&2
  command -v notify-send >/dev/null && notify-send -u critical "wheely" "$1"
}

# Checked before anything changes, so a missing one never leaves a half-made install.
missing=()
for cmd in jq python3 git hyprctl sudo fd wl-copy gio xdg-open xdg-mime setsid; do
  command -v "$cmd" >/dev/null || missing+=("$cmd")
done
(( ${#missing[@]} )) && { alert "wheely needs ${missing[*]}"; exit 1; }

# patches/orig is this Omarchy release's; merged backwards, the patches would break an older shell.
BASE=4.5.0rc3
VERSION=${PACKAGE_DB##*/omarchy-}
# omarchy-dev counts from the 4.0.0 tag but tracks main, ahead of every release.
if [[ -n $PACKAGE_DB && $VERSION != dev-* ]] && (( $(vercmp "$VERSION" "$BASE") < 0 )); then
  alert "wheely needs Omarchy $BASE or newer; this is $VERSION"; exit 1
fi

# `omarchy plugin remove` would delete a checkout that `omarchy plugin add` made, with everything the
# install points to, so it moves out first.
added=~/.config/omarchy/plugins/wheely
checkout=~/.local/share/wheely/checkout
if [[ ! -L $added && $REPO -ef $added ]]; then
  [[ ! -e $checkout ]] || { alert "Not installed: $checkout is an earlier checkout" "Remove it, then rerun install.sh."; exit 1; }
  # Off first, or the running wheel would bind its own key again when Hyprland reloads below.
  omarchy plugin disable wheely >/dev/null 2>&1
  mkdir -p "${checkout%/*}" && mv "$REPO" "$checkout" || { alert "Could not move this checkout to $checkout"; exit 1; }
  REPO=$checkout
  # A stop before its links are in puts the plugin back.
  trap 'mv "$checkout" "$added" && omarchy plugin enable wheely && echo "Put the plugin back in $added"' EXIT
  echo "This checkout is now $REPO: update it there with git pull && ./install.sh"
fi

# A file or folder of the user's in a plugin's place would get our link nested inside it.
for p in "$REPO"/plugins/*/; do
  dest=~/.config/omarchy/plugins/$(basename "$p")
  if [[ -e $dest && ! -L $dest ]]; then
    alert "Not installed: $dest is not wheely's link" "Move it aside, then rerun install.sh."; exit 1
  fi
done

# Link the wallpaper's parallax before the patched background plugin loads it.
data=~/.local/share/wheely
mkdir -p "$data" && ln -sfn "$REPO/background" "$data/background" || { alert "Could not link the wallpaper parallax"; exit 1; }

# ------------------------------------------------------------------ plugins
# Link plugins for live editing and register them idempotently via a temp file.
# The reload below takes SUPER + A for the wheel, so read what held it first; a saved key was chosen.
replaced=""
[[ -e ~/.config/omarchy/wheel-shortcut ]] || replaced=$(hyprctl binds -j 2>/dev/null | jq -r 'first(.[] |
  select(.modmask == 64 and .key == "A" and .description != "Wheel") | (.description | select(. != "")) // .arg) // empty' 2>/dev/null)
python3 "$REPO/scripts/user-config.py" install ~/.config/hypr/hyprland.lua "$STATE" ~/.local/bin ||
  { alert "Could not update the Hyprland configuration"; exit 1; }
trap - EXIT
mkdir -p ~/.config/omarchy/plugins ~/.local/bin || exit 1
if [[ ! -e $CONF ]]; then
  cp "${OMARCHY_PATH:-/usr/share/omarchy}/config/omarchy/shell.json" "$CONF" || exit 1
fi
plugins_ok=1
ids=()
for p in "$REPO"/plugins/*/; do
  id=$(basename "$p")
  if ln -sfn "${p%/}" ~/.config/omarchy/plugins/"$id" &&
     jq --arg id "$id" 'if any(.plugins[]?; .id == $id) then .
                        else .plugins = (.plugins // []) + [{id: $id}] end' \
        "$CONF" > "$CONF.new" && mv "$CONF.new" "$CONF"; then
    ids+=("$id")
  else
    plugins_ok=0
    rm -f "$CONF.new"
    alert "Could not register $id in shell.json"
  fi
done

(( ${#ids[@]} )) && echo "plugins: ${ids[*]}"

# Agents get the skill only when asked for; once linked, it follows the checkout.
for dir in "${SKILL_DIRS[@]}"; do
  if is_our_skill "$dir/wheely" || [[ $# == 1 && -d $dir && ! -e $dir/wheely && ! -L $dir/wheely ]]; then
    ln -sfn "$REPO/plugins/xpo.wheel/skills/wheely" "$dir/wheely"
  fi
done

# The copied hook is a shell-quoted trampoline back to this checkout.
hook_dir=$(mktemp -d) || exit 1
printf '#!/bin/bash\nexec %q\n' "$REPO/install.sh" > "$hook_dir/wheely" &&
  omarchy hook install post-update "$hook_dir/wheely" || {
    plugins_ok=0
    alert "Could not install the post-update hook"
  }
rm -rf "$hook_dir"

# ------------------------------------------------------------------- patches
clear_copies
applied=()   # patch copied in
rebased=()   # patch re-based onto a new upstream version first
conflicts=() # merge failed; installed file left untouched
foreign=()   # neither stock nor ours; installed file left untouched
held=()      # lock file whose partner was left untouched; left untouched too
untested=()  # lock file upstream changed since our patch; Omarchy's own lock stays
failed=()    # recording or installation failed
ready=()     # patch due to be copied in
declare -A from=()  # the patch each ready file gets

# The lock is never merged: a clean merge can still leave it unable to lock. Once upstream changes
# either file, the pair stays Omarchy's own until patches/orig catches up.
lock_untested=0
for f in plugins/lock/{LockView,Service}.qml; do is_stock "$f" "$REPO/patches/orig/$f" || lock_untested=1; done

# The worker that takes the password and the designs around it are copied to where only root can write,
# before the patched lock loads them. The links go first: a copy that matches the checkout then has them.
if (( ! lock_untested )) && ! { diff -rq "$REPO/lock" "$LOCK_DIR/lock" &&
     diff -rq -x Lock -x Commons "$REPO/lock-session" "$LOCK_DIR/lock-session"; } &>/dev/null; then
  sudo rm -rf "$LOCK_DIR" && sudo mkdir -p "$LOCK_DIR/lock-session" &&
    sudo ln -s "$SHELL_DIR/plugins/lock" "$LOCK_DIR/lock-session/Lock" &&
    sudo ln -s "$SHELL_DIR/Commons" "$LOCK_DIR/lock-session/Commons" &&
    sudo cp -r "$REPO/lock" "$REPO/lock-session" "$LOCK_DIR" && sudo chmod -R u=rwX,go=rX "$LOCK_DIR" &&
    applied+=("$LOCK_DIR") || { alert "Could not copy the lock screen to $LOCK_DIR"; exit 1; }
fi

for f in "${FILES[@]}"; do
  installed="$SHELL_DIR/$f"
  ours="$REPO/patches/shell/$f"
  base="$REPO/patches/orig/$f"
  stock="$STATE/rebased/orig/$f"
  merged="$STATE/rebased/shell/$f"

  if [[ $f == plugins/lock/* ]] && (( lock_untested )); then untested+=("$f"); continue; fi
  # A patch made for another Omarchy version is rebased onto the installed one in the state, never in
  # the checkout, so git pull keeps working. Stock is kept there for reruns once the patch covers it.
  if is_stock "$f" "$base"; then
    rm -f "$stock" "$merged"
  elif ! cmp -s "$installed" "$ours"; then
    mkdir -p "$(dirname "$stock")" "$(dirname "$merged")"
    is_stock "$f" "$installed" && cp "$installed" "$stock"
    is_stock "$f" "$stock" || stock_copy "$f" "$stock" || { rm -f "$stock"; failed+=("$f"); continue; }
    cp "$ours" "$merged" && git merge-file -q "$merged" "$base" "$stock" ||
      { rm -f "$merged"; conflicts+=("$f"); continue; }
    ours=$merged
  fi
  cmp -s "$installed" "$ours" && continue
  [[ $ours == "$merged" ]] && rebased+=("$f")

  # Stock and any version of our patch are replaced; anything else is not ours to touch.
  is_stock "$f" "$installed" || is_ours "$f" "$installed" || { foreign+=("$f"); continue; }
  from[$f]=$ours
  ready+=("$f")
done

lock_backup=
lock_written=()
if [[ " ${ready[*]}" == *" plugins/lock/"* ]]; then
  lock_backup=$(mktemp -d "$STATE/lock-backup.XXXXXX") &&
    cp "$SHELL_DIR/plugins/lock/"{LockView,Service}.qml "$lock_backup/" ||
    { rm -rf "$lock_backup"; alert "Could not back up the lock screen's files"; exit 1; }
fi

for f in "${ready[@]}"; do
  # The lock's view and service only load as a pair, so one left untouched holds back the other.
  if [[ $f == plugins/lock/* && " ${conflicts[*]} ${foreign[*]} ${failed[*]}" == *" plugins/lock/"* ]]; then
    held+=("$f"); continue
  fi
  installed="$SHELL_DIR/$f"
  ours=${from[$f]}
  written="$STATE/installed/$f"

  # Record the bytes beside the last install's until they land, so a stopped run leaves both ours.
  if ! { mkdir -p "$(dirname "$written")" && cp "$ours" "$written.new"; }; then
    failed+=("$f"); continue
  fi
  [[ $f == plugins/lock/* ]] && lock_written+=("$f")
  if replace "$ours" "$installed" && cmp -s "$ours" "$installed" && mv "$written.new" "$written"; then
    applied+=("$f")
  else
    failed+=("$f")
  fi
done

# A failed copy leaves its own file alone, but its lock partner may already be installed.
if [[ " ${failed[*]}" == *" plugins/lock/"* ]]; then
  for f in "${lock_written[@]}"; do
    saved="$lock_backup/${f##*/}"
    installed="$SHELL_DIR/$f"
    written="$STATE/installed/$f"
    if ! { { cmp -s "$saved" "$installed" || replace "$saved" "$installed"; } &&
           cmp -s "$saved" "$installed" && cp "$saved" "$written"; }; then
      alert "Could not restore the lock screen; shell not restarted. Backups: $lock_backup"
      exit 1
    fi
  done
  for i in "${!applied[@]}"; do
    if [[ ${applied[i]} == plugins/lock/* ]]; then
      held+=("${applied[i]}"); unset 'applied[i]'
    fi
  done
fi
[[ -z $lock_backup ]] || rm -rf "$lock_backup"

(( ${#rebased[@]} )) && printf 'rebased onto new upstream: %s\n' "${rebased[*]}"
(( ${#applied[@]} )) && printf 'installed: %s\n' "${applied[*]}"
(( ${#applied[@]} + ${#conflicts[@]} + ${#foreign[@]} + ${#failed[@]} + ${#untested[@]} )) || echo "already up to date"

broken=("${conflicts[@]}" "${foreign[@]}" "${held[@]}" "${failed[@]}")
if (( ${#broken[@]} )); then
  msg=("Not patched: ${broken[*]}")
  (( ${#conflicts[@]} )) && msg+=("Merge conflicted; installed files left untouched." \
                                  "Rebase by hand: diff orig/ against shell/ for: ${conflicts[*]}")
  (( ${#foreign[@]} )) && msg+=("Files changed outside this project, left untouched: ${foreign[*]}" \
                                "Reinstall the omarchy package to restore them, then rerun install.sh.")
  (( ${#held[@]} )) && msg+=("Held back so the lock screen's files stay a matching pair: ${held[*]}")
  alert "${msg[@]}"
else
  # Earlier versions ran the lock through these links to the checkout.
  rm -rf "$data"/lock{,-session}
  # Toasts outlive restarts, so dismiss earlier runs' through the shell that owns them, and wait for it
  # to save that before the restart below, or it would bring them back.
  if omarchy-notification-dismiss wheely &>/dev/null; then
    for _ in $(seq 20); do
      jq -e 'any(.[]; .summary == "wheely")' ~/.local/state/omarchy/notifications/live.json &>/dev/null || break
      sleep 0.1
    done
  fi
fi
if (( ${#untested[@]} )); then
  echo "Lock screen left as Omarchy's: wheely is not yet updated for Omarchy $VERSION. Later: git pull && ./install.sh"
  # Critical: only those outlive the shell restart below.
  command -v notify-send >/dev/null && notify-send -u critical "wheely" "Lock screen left as Omarchy's until wheely supports Omarchy $VERSION"
fi

omarchy restart shell || { alert "Could not restart Omarchy shell"; exit 1; }

# Verify this shell's render thread; other Quickshell configs may have no windows. Over SSH there is no
# display to find the shell by.
render_ok=0
for _ in $(seq 20); do
  pid=$(quickshell list -j --any-display -p "$SHELL_DIR" | jq -r '.[0].pid // empty' 2>/dev/null)
  if [[ -n $pid ]] && grep -qs QSGRenderThread /proc/"$pid"/task/*/comm; then
    render_ok=1; break
  fi
  sleep 0.5
done

(( render_ok )) || alert "Could not verify Omarchy shell's threaded render loop" \
  'Check that shell.qml was patched;' \
  'Then: omarchy restart shell'

# Fail the hook when installation or rendering failed.
(( plugins_ok == 1 && ${#broken[@]} == 0 && render_ok == 1 )) || exit 1
[[ -n $replaced ]] && echo "SUPER + A was \"$replaced\"; it opens the wheel now. To change that, search the wheel for: wheely settings"
echo "wheely is installed. Press SUPER + A and type help."
