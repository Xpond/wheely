// Also loaded by WorkerScript so file indexing and ranking stay off the UI thread.

// Match the shell's JSONC parsing; malformed input leaves the wheel usable.
function parse(raw, unreadable) {
  try {
    return JSON.parse(String(raw || "")
      .replace(/^\s*\/\/[^\n]*(\n|$)/gm, "")
      .replace(/("[^"\\]*(?:\\.[^"\\]*)*")|,(?=\s*[}\]])/g, "$1")) || {}
  } catch (e) {
    return unreadable || {}
  }
}

// Only objects are entries, as Omarchy reads a menu file: a null or a string never replaces a default.
function menuOf(raw) {
  var cfg = parse(raw), out = {}
  for (var id in cfg) if (cfg[id] && typeof cfg[id] === "object" && !Array.isArray(cfg[id])) out[id] = cfg[id]
  return out
}

// Later objects override earlier ones by id.
function merge() {
  var out = {}
  for (var i = 0; i < arguments.length; i++) for (var id in arguments[i]) out[id] = arguments[i][id]
  return out
}

// Dotted ids encode the menu hierarchy.
function trailOf(items, id) {
  var parts = String(id).split(".")
  var trail = []
  for (var i = 1; i < parts.length; i++) {
    var parent = items[parts.slice(0, i).join(".")]
    if (parent && parent.label) trail.push(parent.label)
  }
  return trail
}

// Search kind precedence.
var KIND = { slice: 0, window: 1, app: 2, style: 3, menu: 4, bind: 5, manual: 6 }

// Prefer stable ids for use counts; windows already sort by live focus.
function keyOf(e) {
  if (e.setting) return "setting:" + e.setting
  if (e.path) return "file:" + e.path
  if (e.plugin) return e.plugin
  if (e.id) return e.id
  if (e.appId) return "app:" + e.appId
  return e.action || e.dispatch || ""
}

// Keep the selected action through a refresh; a reused menu id with a new command is a new action.
function indexOfEntry(rows, previous) {
  if (!previous) return -1
  var key = keyOf(previous)
  for (var i = 0; i < rows.length; i++) {
    var e = rows[i]
    if (keyOf(e) === key && e.action === previous.action
        && e.address === previous.address && e.path === previous.path) return i
  }
  return -1
}

function crumb(items, path) {
  var out = []
  for (var i = 0; i < path.length; i++) {
    var e = items[path.slice(0, i + 1).join(".")]
    out.push((e && e.label) || path[i])
  }
  return out.join(" \u203a ")
}

function lines(raw) {
  var out = []
  var parts = String(raw || "").split("\n")
  for (var i = 0; i < parts.length; i++) {
    var value = parts[i].trim()
    if (value) out.push(value)
  }
  return out
}

// Shell-quote names.
function quote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'"
}

// Prefer observed focus order, then Hyprland's cached history.
function recencyOf(order, address, cachedHistory) {
  var seen = order.indexOf(address)
  return seen >= 0 ? seen : order.length + (Number(cachedHistory) || 0)
}

function styleRows(out, names, current, icon, trail, command) {
  for (var i = 0; i < names.length; i++) {
    var name = String(names[i])
    out.push({
      icon: icon, label: name + (name === current ? " ✓" : ""), trail: trail, kind: KIND.style,
      action: command + quote(name),
      keywords: (name + " " + trail).toLowerCase()
    })
  }
}

// Themes and fonts fire `omarchy theme|font set`; the current one is marked.
function styles(themes, theme, fonts, font) {
  var out = []
  styleRows(out, themes, theme, "󰸌", "Theme", "omarchy theme set ")
  styleRows(out, fonts, font, "󰛖", "Font", "omarchy font set ")
  return out
}

// Lock-screen designs as one Style submenu: search finds it, and each design shows only inside it.
function lockItems(names) {
  if (!names.length) return {}
  var out = { "style.lockscreen": { icon: "󰌾", label: "Lockscreen Designs" } }
  for (var i = 0; i < names.length; i++) {
    var name = names[i]
    out["style.lockscreen." + i] = { icon: "󰋩", label: name.charAt(0).toUpperCase() + name.slice(1),
                                     action: "omarchy-lock-design set " + quote(name), search: false,
                                     checked: "[[ $(omarchy-lock-design current) == " + quote(name) + " ]]" }
  }
  return out
}

// Omarchy's mise tools (agy, codex...) have no Remove rows of their own; installed ones get one under Remove.
function toolItems(names, bin) {
  if (!names.length) return {}
  var out = { "remove.tool": { icon: "󰆍", label: "CLI Tool" } }
  for (var i = 0; i < names.length; i++)
    out["remove.tool." + i] = { icon: "󰆍", label: names[i].replace(/^\w+:/, ""),
                                action: "omarchy-launch-floating-terminal-with-presentation " + bin + "wheely-tool-remove " + quote(names[i]) }
  return out
}

// The journal's last day in a floating terminal, paged from its end. No "logs" parent, so only search finds it.
// -24h, not "24 hours ago": the launcher splits its arguments again. -e alone would cap it at 1000 lines and this boot.
var LOGS = {
  "logs.all": { icon: "󱂅", label: "Logs", description: "journal journalctl last 24 hours",
                action: "omarchy-launch-tui --app-id=TUI.float journalctl --since -24h -e -n all -b all" },
  "logs.warnings": { icon: "󰀪", label: "Log Warnings", description: "journal journalctl errors last 24 hours",
                     action: "omarchy-launch-tui --app-id=TUI.float journalctl --since -24h -p warning -e -n all -b all" }
}

// Asked over the bus, in 3 ms: powerprofilesctl, which omarchy-powerprofiles-list runs too, is a Python that takes 100.
var POWER = "busctl get-property org.freedesktop.UPower.PowerProfiles /org/freedesktop/UPower/PowerProfiles org.freedesktop.UPower.PowerProfiles "

// Omarchy switches power profiles only in its Power panel, which the bar hides without a battery. Setup › Power
// lists the profiles this machine has, ticked as the one in use; a pick is remembered for AC or battery, as the
// panel's is. Labeled Power alone, it leads a search for power, so Enter opens it rather than picking a profile.
function powerItems() {
  var out = { "setup.power": { icon: "󰐥", label: "Power", searchTerms: ["profile"] } }
  var profiles = [["power-saver", "Power Saver", "󰾆"], ["balanced", "Balanced", "󰾅"],
                  ["performance", "Performance", "󰓅"]]
  for (var i = 0; i < profiles.length; i++) {
    var id = profiles[i][0]
    out["setup.power." + id] = { icon: profiles[i][2], label: profiles[i][1], action: "omarchy-powerprofiles-set autodetect " + id,
                                 when: "[[ $(" + POWER + "Profiles) == *" + id + "* ]]",
                                 checked: "[[ $(" + POWER + "ActiveProfile) == *" + id + "* ]]" }
  }
  return out
}

// Shell panels in ring order; branded marks use their own QML components.
var PANELS = [
  { plugin: "omarchy.audio", icon: "󰕾", label: "Audio" },
  { plugin: "omarchy.network", icon: "󰖩", label: "Network" },
  { plugin: "omarchy.bluetooth", icon: "󰂯", label: "Bluetooth" },
  { plugin: "omarchy.monitor", icon: "󰍹", label: "Display" },
  { plugin: "omarchy.clock", icon: "󰃭", label: "Calendar" },
  { plugin: "omarchy.tailscale", icon: "", iconFile: "tailscale/TailscaleIcon.qml", label: "Tailscale" },
  { plugin: "omarchy.agents", icon: "󱚣", label: "Agents" },
  { plugin: "omarchy.dropbox", icon: "", iconFile: "dropbox/DropboxIcon.qml", label: "Dropbox" },
  { plugin: "omarchy.power", icon: "󰂄", label: "Power" }
]

// Overlays are available independently of the bar layout.
var OVERLAYS = [
  { plugin: "omarchy.clipboard", icon: "", label: "Clipboard" }
]

// Searchable without adding another default ring slice.
var EXTRAS = [
  { plugin: "xpo.files", icon: "󰉋", label: "Files",
    keywords: "file manager browser folder directory explorer nautilus" }
]

// Searchable panels kept off the default ring so its count stays even.
var SEARCH_PANELS = [
  { plugin: "omarchy.weather", icon: "", label: "Weather" },
  { plugin: "omarchy.elsewhen", icon: "󰇧", label: "Elsewhen" }
]

// Clones keep their source's mark; unknown panels get a generic one. Panels
// that already have a fixed search row are not repeated.
function livePanels(live) {
  var marks = {}, fixed = {}
  var known = PANELS.concat(SEARCH_PANELS)
  for (var i = 0; i < known.length; i++) marks[known[i].plugin] = known[i]
  var rows = OVERLAYS.concat(EXTRAS)
  for (var k = 0; k < rows.length; k++) fixed[rows[k].plugin] = true
  var out = []
  for (var j = 0; j < live.length; j++) {
    var p = live[j]
    if (fixed[p.id]) continue
    var mark = marks[p.source] || { icon: "󰕮" }
    out.push({ plugin: p.id, icon: mark.icon, iconFile: mark.iconFile,
               label: p.id === mark.plugin ? mark.label : p.name,
               keywords: p.name + " " + (mark.label || "") })
  }
  return out
}

// The panels Omarchy's own shell can open, from its plugin list: enabled third-party ones, and the bar
// widgets known to have one, clones included. Any other widget may have none, which the list does not say.
function stockPanels(plugins, own) {
  var known = PANELS.concat(SEARCH_PANELS).map(function (p) { return p.plugin })
  return plugins.filter(function (p) {
    if (!p.enabled || p.id === own) return false
    if (p.kinds.some(function (k) { return k === "panel" || k === "overlay" || k === "menu" })) return !p.firstParty
    return known.indexOf(p.clonedFrom || p.id) >= 0
  }).map(function (p) { return { id: p.id, name: p.name, source: p.clonedFrom || p.id } })
}

// A list wheel.json keeps, or null for its default: an empty list is the default too.
function listIn(raw, key) {
  var list = parse(raw)[key]
  return list && list.length ? list : null
}

function barWidgets(raw) {
  var cfg = parse(raw)
  var layout = (cfg.bar && cfg.bar.layout) || null
  if (!layout) return null
  var ids = {}
  for (var section in layout) {
    var row = layout[section]
    if (!row) continue
    // Omarchy takes a widget as its id alone or as an object carrying one.
    for (var i = 0; i < row.length; i++) {
      var id = typeof row[i] === "string" ? row[i] : row[i] && row[i].id
      if (id) ids[id] = true
    }
  }
  return ids
}

// Bar membership chooses default slices; PANELS keeps their order stable.
function panels(barIds) {
  var out = []
  for (var i = 0; i < PANELS.length; i++)
    if (!barIds || barIds[PANELS[i].plugin]) out.push(PANELS[i])
  return out.concat(OVERLAYS)
}

// Read-only commands the checks ask again and again, each exactly as they ask it.
var CONDITION_READERS = [
  "omarchy-default-agent", "omarchy-default-browser", "omarchy-default-terminal", "omarchy-default-editor",
  "omarchy-default-dictation", "omarchy-dns", "omarchy-channel-current", "omarchy-lock-design current",
  "omarchy-bar position", "omarchy-bar background", "omarchy-bar get omarchy.clock format",
  "omarchy-bar get omarchy.clock verticalFormat", "omarchy-dock position", "omarchy-dock autohide", "omarchy-hw-x86",
  "omarchy-hyprland-workspace-layout-default", "omarchy-hyprland-corners", "omarchy-hyprland-window-transparency",
  "omarchy-shell notifications isDnd", POWER + "Profiles", POWER + "ActiveProfile",
  "omarchy-region", "omarchy-region-global", "omarchy-region-cn"
]

// Every `when` and `checked` in one bash script, echoing `<id>:w` or `<id>:c` for each that holds.
// Asked one at a time the package checks alone take over a second, so one `pacman -T` answers
// every name they ask about, and simple checks share known readers between custom expressions.
function conditionScript(items) {
  var checks = [], names = {}, group = 0
  for (var id in items) {
    var tags = { w: items[id].when, c: items[id].checked }
    for (var tag in tags) {
      if (!tags[tag]) continue
      var expr = String(tags[tag])
      var asked = /omarchy-pkg-(?:present|missing)((?:[ \t]+[\w@.+-]+)+)/g, m
      while ((m = asked.exec(expr))) m[1].trim().split(/\s+/).forEach(function (n) { names[n] = true })
      // Rewrite only whole comparisons of known readers and literals, or a bare reader check.
      // Everything else keeps its Bash meaning and ends the group: it may change the environment.
      // A shared read is `${__r<group>_<reader>=$(reader)}`: run on first use, then kept in this shell.
      var comparisons = []
      var shape = expr.replace(/("?)\$\(([\w ./-]+)\)\1 (==|!=) (\$'(?:\\.|[^'\\])*'|"[^"$`\\]*"|'[^']*'|[\w.*\/-]+)/g,
        function (match, quote, cmd, op, literal) {
          var r = CONDITION_READERS.indexOf(cmd)
          if (r < 0) return match
          comparisons.push(quote + "${__r" + group + "_" + r + "=$(" + cmd + ")}" + quote + " " + op + " " + literal)
          return "\0"
        })
      var bare = /^(! )?([\w ./-]+)$/.exec(expr)
      if (/^\[\[ \0(?: (?:&&|\|\|) \0)* \]\]$/.test(shape))
        expr = shape.replace(/\0/g, function () { return comparisons.shift() })
      else if (bare && CONDITION_READERS.indexOf(bare[2]) >= 0)
        expr = (bare[1] || "") + "[[ ${__s" + group + "_" + CONDITION_READERS.indexOf(bare[2]) + "=$(" + bare[2]
             + " >/dev/null; echo $?)} == 0 ]]"
      else group++
      checks.push("if { " + expr + "; } >/dev/null 2>&1; then echo " + id + ":" + tag + "; fi")
    }
  }
  var pkgs = Object.keys(names)
  // Asked names start installed and pacman -T prints those that are not; any other name, or a
  // query that failed, asks pacman itself, as omarchy-pkg-present does.
  var head = [
    "declare -A __pkg=(" + pkgs.map(function (n) { return "[" + n + "]=1" }).join(" ") + ")",
    "__missing=$(pacman -T -- " + pkgs.join(" ") + " 2>/dev/null)",
    "case $? in 0|127) for __p in $__missing; do __pkg[$__p]=0; done ;; *) __pkg=() ;; esac",
    "__has() { case ${__pkg[$1]-} in 1) return 0 ;; 0) return 1 ;; esac; pacman -Q \"$1\" &>/dev/null; }",
    "omarchy-pkg-present() { local p; for p; do __has \"$p\" || return 1; done; }",
    "omarchy-pkg-missing() { local p; for p; do __has \"$p\" || return 0; done; return 1; }"
  ]
  return head.concat(checks).join("\n")
}

var NO_CONDITIONS = { when: {}, checked: {}, full: {}, ready: false }

// Empty output signals evaluation failure; keep conditional rows visible.
function parseConditions(raw, items) {
  var ls = lines(raw)
  if (!ls.length) return NO_CONDITIONS
  var cond = { when: {}, checked: {}, ready: true }
  for (var i = 0; i < ls.length; i++) {
    var at = ls[i].lastIndexOf(":")
    var holds = ls[i].slice(at + 1) === "c" ? cond.checked : cond.when
    holds[ls[i].slice(0, at)] = true
  }
  cond.full = populated(items, cond)
  return cond
}

function passes(e, id, cond) {
  return !e.when || !cond.ready || cond.when[id] === true
}

// Mark ancestors of surviving actions so empty submenus stay hidden.
function populated(items, cond) {
  var out = {}
  for (var id in items) {
    var e = items[id]
    if (!e || (!e.action && !e.provider) || !passes(e, id, cond)) continue
    var parts = id.split(".")
    for (var i = parts.length - 1; i >= 1; i--) {
      var pid = parts.slice(0, i).join(".")
      var parent = items[pid]
      if (parent && !passes(parent, pid, cond)) break
      out[pid] = true
    }
  }
  return out
}

function shows(id, e, cond) {
  if (!passes(e, id, cond)) return false
  return e.action || e.provider || !cond.ready || cond.full[e.target || id] === true
}

// Providers hand off to Omarchy; nodes carry the id the ring drills into, a link its target's.
// Omarchy's own marks sit in a font of their own, at codepoints a Nerd Font fills with other glyphs.
function entryOf(id, e, cond) {
  var s = { id: id, icon: e.icon || "󰍜", label: (e.label || id) + (cond.checked[id] ? " ✓" : "") }
  if (e.iconFont) s.iconFont = e.iconFont
  if (e.action) s.action = e.action
  else if (e.provider) s.action = "omarchy-menu summon " + id
  else s.node = e.target || id
  return s
}

function childrenOf(items, parent, cond) {
  var prefix = parent ? parent + "." : ""
  var depth = parent ? parent.split(".").length + 1 : 1
  var out = []
  for (var id in items) {
    if (id.indexOf(prefix) !== 0 || id.split(".").length !== depth) continue
    var e = items[id]
    if (!shows(id, e, cond)) continue
    out.push(entryOf(id, e, cond))
  }
  return out
}

// A ring holds what search finds and keeps a key of its own: no window, file, answer or setting.
function pinnable(e) {
  return !!keyOf(e) && !e.setting && !e.path
}

function pinnableByKey(index) {
  var byKey = {}
  for (var i = 0; i < index.length; i++) if (pinnable(index[i])) byKey[keyOf(index[i])] = index[i]
  return byKey
}

// The ring's keys as the search rows they name, in order; a key that names nothing is dropped. With none of
// the bar's panels in search, the default ring draws them all: a replacement bar may not say what it can open.
function ringOf(index, keys, defaults) {
  var byKey = pinnableByKey(index)
  var out = []
  for (var j = 0; j < keys.length; j++) if (byKey[keys[j]]) out.push(byKey[keys[j]])
  return defaults && out.length <= OVERLAYS.length ? defaults : out
}

// A pick moves its key last, so the uses file reads oldest to newest and history needs no clock.
function withPick(uses, key) {
  var out = {}
  for (var k in uses) if (k !== key) out[k] = uses[k]
  out[key] = (uses[key] || 0) + 1
  return out
}

// Picks newest first: a file by its path, anything else as search finds it. Settings, and keys
// that name nothing today, are left out.
function historyRows(index, uses, home) {
  var byKey = pinnableByKey(index)
  return Object.keys(uses).reverse().map(function (k) {
    return k.indexOf("file:") === 0 ? fileRow(k.slice(5), home) : byKey[k]
  }).filter(Boolean)
}

// A file with more than comments that does not parse: saving over it would keep only the list saved.
function isBroken(raw) {
  var none = {}
  return !!String(raw || "").replace(/^\s*\/\/[^\n]*(\n|$)/gm, "").trim() && parse(raw, none) === none
}

// wheel.json with one list replaced, or gone back to its default; anything else in it stays.
function withList(raw, key, list) {
  var cfg = parse(raw)
  if (list) cfg[key] = list
  else delete cfg[key]
  return JSON.stringify(cfg, null, 2) + "\n"
}

// A ring of directions puts each where it points: the first slice is north, then clockwise.
var COMPASS = ["top", "right", "bottom", "left"]

function ringSlices(items, path, cond, ring) {
  if (!path.length) return ring
  var out = childrenOf(items, path.join("."), cond)
  var at = function (s) { return COMPASS.indexOf(s.label.toLowerCase()) }
  return out.every(function (s) { return at(s) >= 0 }) ? out.sort(function (a, b) { return at(a) - at(b) }) : out
}

function panelRows(panels) {
  var out = []
  for (var i = 0; i < panels.length; i++) {
    var p = panels[i]
    out.push({ icon: p.icon, iconFile: p.iconFile, label: p.label, trail: "Panel",
               kind: KIND.slice, plugin: p.plugin,
               keywords: (p.label + " " + (p.keywords || "")).toLowerCase() })
  }
  return out
}

// Cache flattened menu rows separately from sources that change on every open.
function menuRows(items, cond) {
  var out = []
  for (var id in items) {
    var e = items[id]
    if (!e || e.search === false || !shows(id, e, cond)) continue
    var trail = trailOf(items, id)
    var row = entryOf(id, e, cond)
    row.trail = trail.join(" › ")
    row.kind = KIND.menu
    // A checked row is one choice of its submenu; picking it again cannot turn it off.
    if (e.checked) { row.choice = id.slice(0, id.lastIndexOf(".")); row.ticked = !!cond.checked[id] }
    // A submenu's title is searched too: Update › Hardware is titled Restart.
    var titles = []
    for (var up = id; up.indexOf(".") > 0;) {
      up = up.slice(0, up.lastIndexOf("."))
      if (items[up] && items[up].title) titles.push(items[up].title)
    }
    // An Update action restarts, resets or updates; search leads with it only when asked where it lives.
    if (/^update\./.test(id) && e.action) row.repair = trail.concat(titles).join(" ")
    row.keywords = [e.label, trail.join(" "), titles.join(" "), String(id).replace(/[.]/g, " "),
                    [].concat(e.aliases || [], e.searchTerms || []).join(" "), e.description || ""]
                   .join(" ").toLowerCase()
    out.push(row)
  }
  return out
}

// What runs in each terminal, by the terminal's pid: a terminal titled just "nvim" still finds
// as "groceries" while it edits groceries.md. From `ps -e -o pid=,ppid=,args=`, a terminal's
// programs count, run directly or by its shell: each by its name and the files it was given, so a
// token or password on a command line never reaches the trail or an agent's find.
var TERMINALS = /^(kitty|alacritty|ghostty|foot|wezterm-gui|konsole|xterm)$/
var SHELLS = /^-?(bash|zsh|fish|sh|dash|nu)$/
var FILE = /^[^-\s?=:@][^\s?=:@]*\.\w{1,8}$/
function terminalCommands(ps) {
  var rows = lines(ps), parent = {}, args = {}
  for (var i = 0; i < rows.length; i++) {
    var m = rows[i].match(/^(\d+)\s+(\d+)\s+(.+)$/)
    if (m) { parent[m[1]] = m[2]; args[m[1]] = m[3].split(/\s+/) }
  }
  var name = function (pid) { return args[pid] ? args[pid][0].replace(/.*\//, "") : "" }
  var out = {}
  for (var pid in args) {
    var up = parent[pid]
    if (SHELLS.test(name(pid)) || name(pid) === "kitten") continue
    if (SHELLS.test(name(up))) up = parent[up]
    if (!TERMINALS.test(name(up))) continue
    var words = [name(pid)].concat(args[pid].slice(1).filter(function (a) { return FILE.test(a) })).join(" ")
    out[up] = ((out[up] ? out[up] + " " : "") + words).slice(0, 200)
  }
  return out
}

function liveRows(sources) {
  var out = []
  // App rows launch by desktop id and carry icon names.
  var apps = sources.apps
  var iconByAppId = {}
  for (var j = 0; j < apps.length; j++) {
    var a = apps[j].entry
    if (!a.id) continue
    var name = String(a.name || a.id)
    var appIcon = String(a.icon || a.id)
    iconByAppId[String(a.id).toLowerCase()] = appIcon
    out.push({
      icon: "󰖯", appIcon: appIcon, label: name, trail: "App",
      appId: String(a.id), kind: KIND.app,
      keywords: [name, a.genericName || "",
                 a.keywords && a.keywords.join ? a.keywords.join(" ") : ""]
                .join(" ").toLowerCase(),
      // Search only the dotted id tail as whole words.
      ident: String(a.id).split(".").pop().replace(/[_-]/g, " ").toLowerCase()
    })
  }
  // Store window addresses, and resolve icons through matching desktop entries. The trail names
  // the live workspace (lastIpcObject's goes stale) and is searchable: "workspace" lists windows.
  var windows = sources.windows
  for (var w = 0; w < windows.length; w++) {
    var t = windows[w]
    var ipc = t.lastIpcObject || {}
    var appId = String((t.wayland && t.wayland.appId) || "")
    var title = String(t.title || appId)
    if (!title) continue
    var where = t.workspace ? "Workspace " + t.workspace.name.replace(/^special:/, "") : "Window"
    // A terminal's command shows in its trail, telling two windows titled "nvim" apart.
    var command = (sources.commands || {})[ipc.pid] || ""
    if (title.toLowerCase().indexOf(command.toLowerCase()) !== -1) command = ""   // the title says it already
    out.push({
      icon: "󰖯", appIcon: iconByAppId[appId.toLowerCase()] || "", label: title,
      trail: where + (appId ? " · " + appId : "") + (command ? " · " + command.replace(/\S*\//g, "") : ""),
      address: "0x" + t.address,
      kind: KIND.window,
      recency: recencyOf(sources.focusOrder, t.address, ipc.focusHistoryID),
      keywords: (title + " " + appId + " " + where + " " + command).toLowerCase()
    })
  }
  return out
}

// The wheel's own bindings (open, commit, close) mean nothing from inside it.
var WHEEL_BIND = /xpo\.wheel|omarchy-wheel-close/

// Omarchy's keybinding records, `KEYS → Description<TAB>kind<TAB>arg`, as rows that wear their keys,
// `SUPER CTRL + L` as `Super Ctrl L`. Exec and Lua binds run from a row; a sendshortcut needs its web
// app focused, and a mouse bind needs the mouse.
function bindRows(raw) {
  var out = []
  var ls = lines(raw)
  for (var i = 0; i < ls.length; i++) {
    var f = ls[i].split("\t")
    var at = f[0].indexOf("→")
    if (at < 0 || /mouse/i.test(f[0].slice(0, at)) || !f[2] || (f[1] !== "exec" && f[1] !== "lua")
        || WHEEL_BIND.test(f.slice(2).join("\t"))) continue
    var label = f[0].slice(at + 1).trim()
    var keys = f[0].slice(0, at).trim().split(/\s+/).filter(function(k) { return k !== "+" })
      .map(function(k) {
        // Media keys are X keysyms: XF86AudioRaiseVolume reads Raise Volume, XF86MonBrightnessUp Screen Brightness Up.
        if (/^XF86./.test(k))
          return k.slice(4).replace(/^Audio/, "").replace(/^Mon/, "Screen").replace(/^Kbd/, "Keyboard")
            .replace(/([a-z])([A-Z])/g, "$1 $2")
        return k.length > 1 && k === k.toUpperCase() ? k[0] + k.slice(1).toLowerCase() : k
      }).join(" ")
    var row = { icon: "", label: label, trail: keys, keys: keys, kind: KIND.bind,
                keywords: label.toLowerCase() }
    row[f[1] === "lua" ? "dispatch" : "action"] = f.slice(2).join("\t")
    out.push(row)
  }
  return out
}

// What a binding runs to do what a row does: toggle its panel, run its command, or open
// Omarchy's menu at it by id or alias.
function bindTargets(row, items) {
  if (row.plugin) return ["omarchy-shell shell toggle " + row.plugin]
  var out = row.action ? [row.action] : []
  var routes = row.id ? [row.id].concat(items[row.id].aliases || []) : []
  for (var i = 0; i < routes.length; i++) out.push("omarchy-menu toggle " + routes[i])
  return out
}

// One action is one row: a binding that runs what a row runs lends that row its description as
// search words, and its keys after the trail unless an earlier binding did; the rest join as rows of
// their own. Rows outlive an open, so a lent row is a copy.
function withBindings(rows, binds, items) {
  var out = rows.slice()
  var at = {}
  for (var i = 0; i < out.length; i++) {
    var targets = bindTargets(out[i], items)
    for (var t = 0; t < targets.length; t++) if (at[targets[t]] === undefined) at[targets[t]] = i
  }
  for (var b = 0; b < binds.length; b++) {
    var bind = binds[b]
    var command = bind.action || bind.dispatch
    var j = at[command]
    if (j === undefined) { at[command] = out.length; out.push(bind); continue }
    var row = merge(out[j], { keywords: out[j].keywords + " " + bind.keywords, _search: null })
    if (!row.keys) { row.keys = bind.keys; row.trail = row.trail ? row.trail + " · " + bind.keys : bind.keys }
    out[j] = row
  }
  return out
}

// Every wheel setting wears the wheel's own ring of dots, which nothing in Omarchy wears.
var SETTING_ICON = "󱥸"

// Wheel settings are search rows: `wheely settings` lists them, and each is changed in place.
// Wheely history rides along, answering to `history` rather than `settings`. The wallpaper pause
// row comes with Wheelie and Tidal, the themes whose scenes it pauses: without its key, the row is left out.
// Standalone, so are the settings only the full install has.
function settingRows(shortcut, customRing, folders, skipped, picks, centered, pauseKey, depth, standalone) {
  return [{ icon: SETTING_ICON, label: "Wheely shortcut", trail: shortcut, kind: KIND.slice, setting: "shortcut",
            keywords: "wheely settings preferences shortcut keybinding keybind hotkey key launch open" },
          { icon: SETTING_ICON, label: "Wallpaper pause", trail: pauseKey, kind: KIND.slice, setting: "pause",
            keywords: "wheely settings preferences wallpaper wheelie tidal pause resume shortcut keybinding keybind hotkey key" },
          { icon: SETTING_ICON, label: "Wheely ring", trail: customRing ? "Custom" : "Bar", kind: KIND.slice,
            setting: "ring", keywords: "wheely settings preferences ring slices discs pin unpin order favorites" },
          { icon: SETTING_ICON, label: "Backdrop", trail: "", kind: KIND.slice, setting: "backdrop",
            keywords: "wheely settings preferences backdrop background blur dim darken frost glass scrim tint" },
          { icon: SETTING_ICON, label: "Centered panels", trail: centered ? "On" : "Off", kind: KIND.slice, setting: "panels",
            keywords: "wheely settings preferences centered center middle panels popups native bar position" },
          { icon: SETTING_ICON, label: "Wallpaper depth", trail: depth || "Off", kind: KIND.slice, setting: "depth",
            keywords: "wheely settings preferences wallpaper depth parallax 3d motion background model download" },
          { icon: SETTING_ICON, label: "Searched folders", trail: "Home" + (folders.length ? " + " + folders.length : ""),
            kind: KIND.slice, setting: "folders", keywords: "wheely settings preferences file search searched folders outside" },
          { icon: SETTING_ICON, label: "Skipped folders", trail: String(skipped.length), kind: KIND.slice,
            setting: "skipped", keywords: "wheely settings preferences file search skipped skip exclude ignore folders" },
          { icon: SETTING_ICON, label: "Forget picks", trail: String(picks), kind: KIND.slice, setting: "forget",
            keywords: "wheely settings preferences forget clear picks history remembered ranking uses" },
          { icon: "󰅐", label: "Wheely history", trail: String(picks), kind: KIND.slice, setting: "history",
            keywords: "wheely history recent picks used opened launched" }]
    .filter(function (r) {
      return (r.setting !== "pause" || pauseKey) && !(standalone && /^(pause|panels|depth)$/.test(r.setting))
    })
}

var MANUAL_ICON = "󰋗"

// manual.md's table rows are search rows, `help` lists them, and Enter on any shows the whole
// manual. None has a key of its own, so none is counted or pinned. Its SUPER+A is the key in use, and
// standalone leaves out the rows marked as the full install's.
function manualRows(raw, shortcut, standalone) {
  var out = [{ icon: MANUAL_ICON, label: "Wheely manual", trail: "", kind: KIND.slice, manual: true,
               keywords: "wheely manual help guide keys shortcuts docs" }]
  raw = raw.replace("`SUPER+A`", "`" + shortcut.replace(/ /g, "") + "`")
    .replace(standalone ? /^.*<!-- full install -->.*\n/gm : / <!-- full install -->/g, "")
  var ls = lines(raw), section = ""
  for (var i = 0; i < ls.length; i++) {
    if (ls[i].indexOf("## ") === 0) section = ls[i].slice(3)
    var quoted = ls[i].split("|").slice(1, -1).map(function (c) { return c.trim() })
    var cells = quoted.map(function (c) { return c.replace(/`/g, "") })
    // A table's first row, over its |---| line, is its heading.
    if (cells.length !== 2 || /^-+$/.test(cells[0]) || /^\|[-|]+\|$/.test(ls[i + 1] || "")) continue
    // What is quoted in the first cell is drawn as keys; anything else there is plain words.
    var caps = (quoted[0].match(/`[^`]+`/g) || []).map(function (c) { return c.slice(1, -1) })
    out.push({ icon: MANUAL_ICON, label: cells[1], trail: cells[0] + " \u00b7 " + section, kind: KIND.manual,
               manual: true, section: section, keys: cells[0], caps: caps,
               keywords: "manual help " + section + " " + cells[0] + " " + cells[1] })
  }
  return out
}

// The manual's rows in order, in the shortest columns that hold them. A section too long for
// what is left of its column carries on under its name at the top of the next, opening with three
// rows and never leaving one behind. Each heading counts as MANUAL_HEAD rows.
var MANUAL_HEAD = 2.5

function manualColumns(rows, count) {
  rows = rows.filter(function (r) { return !!r.section })
  var rest = [], total = 0
  for (var i = rows.length - 1; i >= 0; i--) {
    var same = i + 1 < rows.length && rows[i + 1].section === rows[i].section
    rest[i] = same ? rest[i + 1] + 1 : 1
    total += same ? 1 : 1 + MANUAL_HEAD
  }
  function pack(cap) {
    var columns = [[]], used = 0, card = null
    rows.forEach(function (r, i) {
      var fresh = !card || card.name !== r.section
      // A card opens with room for three rows, or for all of one too short to split.
      var need = fresh ? MANUAL_HEAD + (rest[i] <= 4 ? rest[i] : 3) : rest[i] === 2 ? 2 : 1
      if (used && used + need > cap) { columns.push([]); used = 0; fresh = true }
      if (fresh) { columns[columns.length - 1].push(card = { name: r.section, rows: [] }); used += MANUAL_HEAD }
      card.rows.push(r)
      used++
    })
    return columns
  }
  for (var cap = Math.ceil(total / count); ; cap++) {
    var columns = pack(cap)
    if (columns.length <= count) return columns
  }
}

// The longest column, in rows, counting each card's heading as MANUAL_HEAD rows.
function manualLength(columns) {
  return Math.max.apply(null, columns.map(function (c) {
    return c.reduce(function (n, card) { return n + card.rows.length + MANUAL_HEAD }, 0) }))
}

// A key cell as combos of keycaps, a combo split at its +; plain words are one combo of none.
function combosOf(row) {
  if (!row.caps.length) return [{ plain: row.keys, caps: [] }]
  return row.caps.map(function (c) { return { plain: "", caps: /^\S+\+\S+$/.test(c) ? c.split("+") : [c] } })
}

// The user's shell.toml with one [section] key set, read as the shell reads it; other lines stay.
function withShellValue(raw, name, key, value) {
  var ls = String(raw || "").replace(/\n$/, "").split("\n")
  var line = key + " = " + value, section = "", at = -1
  for (var i = 0; i < ls.length; i++) {
    var head = ls[i].match(/^\s*\[([A-Za-z0-9_-]+)\]\s*(#.*)?$/)
    if (head) section = head[1]
    if (section !== name) continue
    if (new RegExp("^\\s*" + key + "\\s*=").test(ls[i])) { ls[i] = line; return ls.join("\n") + "\n" }
    if (ls[i].trim()) at = i + 1
  }
  if (at >= 0) { ls.splice(at, 0, line); return ls.join("\n") + "\n" }
  return (ls.join("\n").trim() ? ls.join("\n") + "\n\n" : "") + "[" + name + "]\n" + line + "\n"
}

var SHORTCUT = "SUPER + A"
// Added with `omarchy plugin add`, the wheel leaves Omarchy's own SUPER + A, Select all, alone.
var PLUGIN_SHORTCUT = "SUPER + Z"
var PAUSE_KEY = "CTRL + SPACE"

// A saved shortcut by the rule the Hyprland block reads it with; anything else is the default.
function shortcutIn(raw, fallback) {
  var saved = String(raw || "").split("\n")[0].trim()
  return /^[A-Z0-9_][A-Z0-9_ +]*[A-Z0-9_]$/.test(saved) && saved.indexOf(" + ") >= 0 ? saved : fallback
}

// What config/hyprland.lua sets up in the full install: the wheel's key, the blur behind it, and no fade of
// Hyprland's over its own. The rules are added once per reload, which clears the flag with them. Blur stays
// off with Omarchy's Animations Off, which it also uses where the CPU draws the desktop.
function hyprSetup(shortcut, blur) {
  return 'hl.unbind("' + shortcut + '") hl.bind("' + shortcut + '", hl.dsp.global("xpo.wheel:toggle"), { description = "Wheel" }) '
    + 'if not wheely then wheely = true '
    + (blur ? 'if hl.get_config("animations.enabled") and not hl.get_config("decoration.blur.enabled") then hl.window_rule({ match = { class = ".*" }, no_blur = true }) '
      + 'hl.config({ decoration = { blur = { enabled = true, size = 4, passes = 2 } } }) end '
      + 'hl.layer_rule({ match = { namespace = "omarchy-panel-scrim" }, blur = true }) ' : '')
    + 'hl.layer_rule({ match = { namespace = "^(omarchy-wheel|omarchy-panel-scrim|omarchy-files)$" }, '
    + 'no_anim = true, animation = "none" }) end'
}

// One spelling for a combo however it was written: "SUPER SHIFT + b" is "SUPER + SHIFT + B".
function comboOf(keys) {
  var parts = String(keys || "").toUpperCase().split(/[\s+]+/).filter(Boolean)
  var key = parts.pop() || ""
  return ["SUPER", "CTRL", "ALT", "SHIFT"].filter(function (m) { return parts.indexOf(m) >= 0 })
    .concat([key]).join(" + ")
}

// What a combo already does, by its description in Omarchy's records; the wheel's own are not in the way.
function bindingAt(raw, combo) {
  var ls = lines(raw)
  for (var i = 0; i < ls.length; i++) {
    var f = ls[i].split("\t")
    var at = f[0].indexOf("→")
    if (at < 0 || comboOf(f[0].slice(0, at)) !== combo || WHEEL_BIND.test(f.slice(2).join("\t"))) continue
    return f[0].slice(at + 1).trim() || "another binding"
  }
  return ""
}

// Letters of any script are word characters; V4 has no \p{L}, so punctuation and symbols are the
// ASCII ones, U+2000-U+2BFF, U+2E00-U+303F, and what sits between.
var NON_WORD = /[^a-z0-9\u00c0-\u1fff\u2c00-\u2dff\u3040-\uffff]+/g

// Words padded with spaces, so " " + term finds a term starting one.
// Windows rank as direct hits unless a term only matched inside a word; squashed text keeps
// "wifi" matching "Wi-Fi".
function words(text) {
  var low = String(text || "").toLowerCase()
  return " " + low.replace(NON_WORD, " ").trim()
       + " " + low.replace(NON_WORD, "") + " "
}

function startsWord(padded, term) {
  return padded.indexOf(" " + term) !== -1
}

function squash(text) {
  return String(text || "").toLowerCase().replace(NON_WORD, "")
}

// Everyday words for what the menu names otherwise; a query word also finds these, as whole words.
// Each one helps: removing it loses queries in the audit behind tests/search-queries.json.
var SYNONYMS = {
  wifi: "network", internet: "network browser", connection: "network", sleep: "suspend awake idle",
  caffeine: "awake", sound: "audio volume", speaker: "audio", speakers: "audio",
  headphones: "audio bluetooth", louder: "up", quieter: "down", increase: "up", lower: "down",
  dim: "brightness down", brighter: "brightness up", darker: "brightness down", alerts: "notifications",
  colors: "theme", look: "appearance theme", wallpaper: "background", computer: "system", machine: "system",
  restart: "reboot", uninstall: "remove", delete: "remove", add: "install", get: "install",
  download: "install", software: "apps install", programs: "apps", application: "apps", applications: "apps",
  preferences: "setup", configuration: "setup config", command: "terminal cli", shell: "terminal",
  coding: "development editor code", programming: "development editor code", assistant: "ai",
  voice: "dictation", speech: "dictation", game: "gaming", games: "gaming",
  today: "calendar clock", alarm: "reminder", timer: "reminder", grab: "capture screenshot",
  video: "screenrecord", recording: "screenrecord", copy: "clipboard", paste: "clipboard",
  documents: "files folder", undo: "restore snapshot", revert: "restore snapshot", help: "learn manual",
  shortcuts: "keybindings", info: "about", version: "about", kill: "close", maximize: "full", taskbar: "bar",
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  ten: "10"
}

// How a row holds one query word: 1 starts one of its words, 2 sits inside one, 0 not at all.
// A synonym counts only as a whole word: "up" for louder is not the start of Update.
function holds(keywords, ident, term, also) {
  if (keywords.indexOf(" " + term) !== -1) return 1
  for (var a = 0; a < also.length; a++) if (keywords.indexOf(" " + also[a] + " ") !== -1) return 1
  if (ident && ident.indexOf(" " + term + " ") !== -1) return 1
  return keywords.indexOf(term) !== -1 ? 2 : 0
}

// Rows holding every word come first. A row holding only some still shows, below them, when the
// words it holds are most of the query; a word weighs more the fewer rows hold it, so "wifi" carries
// "open the wifi settings" and "the" does not. A word no row holds is ignored.
var PARTIAL = 0.3

// Words that say nothing about which row is meant, dropped unless the query is only these.
// Not "in" (zoom in, log in) or "i" (Super Ctrl I).
var FILLER = { the: 1, a: 1, an: 1, my: 1, me: 1, to: 1, of: 1, for: 1, and: 1, want: 1, please: 1,
               how: 1, do: 1, is: 1, it: 1, this: 1, open: 1, turn: 1, make: 1, can: 1 }

function search(index, query, limit, uses) {
  // Keyboard shortcuts are the menu's keybindings, not its Keyboard submenu. A query word matches a
  // word's start, so "keybinding" finds the Wheely shortcut's "keybinding" as well.
  var q = String(query || "").trim().toLowerCase().replace(/\bkeyboard shortcuts?\b/g, "keybinding")
  var squashed = squash(q)
  // A query of symbols alone has no term to match.
  if (!squashed) return []
  var terms = q.split(NON_WORD).filter(Boolean)
  var meant = terms.filter(function (t) { return !FILLER.hasOwnProperty(t) })
  if (meant.length) terms = meant
  var also = terms.map(function (t) { return SYNONYMS.hasOwnProperty(t) ? SYNONYMS[t].split(" ") : [] })
  var spaced = q.replace(NON_WORD, " ").trim()
  var held = [], df = terms.map(function () { return 0 })
  for (var i = 0; i < index.length; i++) {
    var e = index[i]
    // Rows are replaced when their sources refresh; normalize once on first search.
    var text = e._search || (e._search = {
      keywords: words(e.keywords + (e.keys ? " " + e.keys : "")), ident: e.ident ? words(e.ident) : "",
      repair: e.repair ? words(e.repair) : ""
    })
    var how = [], any = false
    for (var n = 0; n < terms.length; n++) {
      how[n] = holds(text.keywords, text.ident, terms[n], also[n])
      if (how[n]) { df[n]++; any = true }
    }
    if (any) held.push({ entry: e, text: text, how: how })
  }
  var weight = df.map(function (d) { return d ? Math.log(1 + index.length / d) : 0 })
  var total = weight.reduce(function (a, w) { return a + w }, 0)
  var hits = []
  for (var j = 0; j < held.length; j++) {
    var h = held[j], e = h.entry, text = h.text
    var got = 0
    for (var n = 0; n < terms.length; n++) if (h.how[n]) got += weight[n]
    var cover = got / total
    if (cover < PARTIAL) continue
    var inside = h.how.indexOf(2) !== -1
    if (text.squashed === undefined) { text.squashed = squash(e.label); text.label = words(e.label) }
    // Label prefix, label phrase, a word in the label, a word elsewhere, then only inside a word.
    var rank = e.kind === KIND.window && !inside ? 0
             : text.squashed.indexOf(squashed) === 0 ? 0
             : inside ? 4
             : startsWord(text.label, spaced) ? 1
             : terms.some(function (t, n) { return holds(text.label, "", t, also[n]) === 1 }) ? 2 : 3
    // An Update row follows rows matching as well unless a word names its place: "wifi" opens
    // Network, "restart wifi" or "update wifi" restarts it.
    var repair = text.repair && !terms.some(function (t, n) { return holds(text.repair, "", t, also[n]) === 1 }) ? 1 : 0
    hits.push({ cover: cover, repair: repair, rank: rank, exact: text.squashed === squashed ? 0 : 1,
                uses: -(uses[keyOf(e)] || 0), len: e.label.length, entry: e })
  }
  // Among equal matches, picked rows come first, most picked first.
  hits.sort(function (a, b) {
    return b.cover - a.cover
        || a.repair - b.repair
        || a.rank - b.rank
        || a.uses - b.uses
        || a.entry.kind - b.entry.kind
        || a.exact - b.exact
        || (a.entry.recency || 0) - (b.entry.recency || 0)
        || a.len - b.len
  })
  // The current choice brings the other choices of its submenu, unless they matched on their own.
  var out = [], found
  for (var j = 0; j < hits.length && out.length < limit; j++) {
    var e = hits[j].entry
    out.push(e)
    if (!e.ticked) continue
    found = found || new Set(hits.map(function (h) { return h.entry }))
    for (var k = 0; k < index.length; k++)
      if (index[k].choice === e.choice && !found.has(index[k])) out.push(index[k])
  }
  return out.slice(0, limit)
}

// Leading sigils select a search source.
var MODES = { "/": "file", "=": "calc" }

function modeOf(query) {
  return MODES[String(query || "").charAt(0)] || ""
}

function termOf(query) {
  var q = String(query || "")
  return modeOf(q) ? q.slice(1) : q
}

// What `/` skips until the list is changed: a name skips that folder anywhere. Keys and passwords
// have no business in a search that shows paths on screen.
var SKIPPED = [".cache", ".git", "node_modules", ".ssh", ".gnupg", ".password-store"]

// The scan `/` has always run over home, and a second over the folders added outside it. fd anchors
// a path only to the first folder it is given, so a skip with a slash goes to home's scan alone.
function scanCommand(roots, skipped, home) {
  var command = ["fd", "--hidden", "--no-ignore-vcs", "--print0", "--max-depth", "6"]
  for (var i = 0; i < skipped.length; i++) {
    // fd reads a skip as a glob, so a name holding brackets, braces or stars is escaped to mean itself.
    var skip = String(skipped[i]).replace(/[[\]{}*?!\\]/g, "\\$&")
    if (skip.indexOf("/") < 0) command.push("--exclude", skip)
    else if (roots[0] === home && skip.indexOf("~/") === 0) command.push("--exclude", skip.slice(1) + "/")
  }
  return command.concat(["."], roots)
}

// A folder as a list writes it: from ~ when home holds it, without fd's closing slash.
function listEntry(path, home) {
  var p = String(path).replace(/\/$/, "")
  return p.indexOf(home + "/") === 0 ? "~" + p.slice(home.length) : p
}

function listedRows(name, list) {
  return list.map(function (entry) {
    return { icon: name === "folders" ? "󰉋" : "󱧸", label: entry, trail: entry.indexOf("/") < 0 ? "anywhere" : "" }
  })
}

// The subfolders a typed path starts, as a shell completes one; home and the folders holding it
// are searched already.
function subfolderRows(paths, typed, home) {
  return paths.filter(function (p) {
    return p.indexOf(typed) === 0 && (p + "/").indexOf(home + "/") !== 0 && home.indexOf(p + "/") !== 0
  }).map(function (p) { return fileRow(p + "/", home) })
}

var NO_FILES = { paths: [], lower: [] }

// A scan batch is exact paths, each ended by a NUL but the last; fd marks directories with
// trailing slashes. Fold case and find names once per scan.
function parseFiles(raw, into) {
  var batch = raw ? raw.split("\0") : []
  var paths = into ? into.paths : batch, lower = into ? into.lower : [], starts = into ? into.starts : []
  var count = into ? paths.length : 0
  for (var i = 0; i < batch.length; i++) {
    var path = batch[i]
    paths[count++] = path
    var low = path.toLowerCase()
    lower.push(low)
    // The name follows the last slash, skipping a directory's trailing one.
    starts.push(low.lastIndexOf("/", low.length - 2) + 1)
  }
  paths.length = count
  return { paths: paths, lower: lower, starts: starts }
}

function fileRow(path, home) {
  var isDir = path.charAt(path.length - 1) === "/"
  var bare = isDir ? path.slice(0, -1) : path
  var cut = bare.lastIndexOf("/")
  var dir = bare.slice(0, cut) || "/"
  return {
    icon: isDir ? "󰉋" : "󰈔",
    label: bare.slice(cut + 1),
    trail: dir.indexOf(home) === 0 ? "~" + dir.slice(home.length) : dir,
    path: path
  }
}

// A pasted absolute path, its doubled and closing slashes dropped, or "" for a search term. `/` then
// a paste doubles the first.
function pastedPath(query) {
  var q = String(query || "").trim().replace(/\/+/g, "/")
  return q.charAt(0) === "/" && q.indexOf("/", 1) > 0 ? q.replace(/(.)\/$/, "$1") : ""
}

// The pasted path's row leads the results, which the scan may rank lower, and is not repeated.
function pastedFirst(row, rows) {
  return row ? [row].concat(rows.filter(function (r) { return r.path !== row.path })) : rows
}

// A directory's own path, or the directory holding a file.
function dirOf(path) {
  var p = String(path)
  return p.charAt(p.length - 1) === "/" ? p.slice(0, -1) : p.slice(0, p.lastIndexOf("/")) || "/"
}

// From the pinned search, Files opens inside its window.
function pathPayload(path, pinned) {
  var p = String(path)
  var name = p.slice(p.lastIndexOf("/") + 1)
  var out = name ? { dir: dirOf(p), select: name } : { dir: dirOf(p) }
  if (pinned) out.pinned = true
  return JSON.stringify(out)
}

// Resumable rank buckets retain only the first limit of each tie, per scan source.
function fileRank(term, limit, home, homeFolders, uses) {
  var q = String(term || "").trim().toLowerCase(), picks = {}
  for (var key in uses) if (key.indexOf("file:") === 0) picks[key.slice(5)] = uses[key]
  return { q: q, terms: q.split(/\s+/), limit: limit, home: home, homeFolders: homeFolders,
    picks: picks, buckets: [[], [], []], picked: [[], [], []], names: {} }
}

// Append to the current query's buckets, starting after its last ranked path.
function rankFiles(rank, src, from) {
  if (!rank.q) return
  var paths = src.paths, lower = src.lower, q = rank.q, terms = rank.terms
  var starts = src.starts, homeFolders = rank.homeFolders, prefix = rank.home + "/"
  var picks = rank.picks, picked = rank.picked, buckets = rank.buckets, limit = rank.limit
  for (var i = from; i < lower.length; i++) {
    var low = lower[i]
    if (low.indexOf(terms[0]) === -1) continue
    if (homeFolders && (low.charCodeAt(low.length - 1) !== 47 || paths[i].indexOf(prefix) !== 0)) continue
    var matched = true
    for (var t = 1; t < terms.length; t++) {
      if (low.indexOf(terms[t]) === -1) { matched = false; break }
    }
    if (!matched) continue
    var start = starts[i]
    var nameEnd = low.charCodeAt(low.length - 1) === 47 ? low.length - 1 : low.length
    var at = low.indexOf(q, start)
    if (at + q.length > nameEnd) at = -1
    var r = at === start ? 0 : (at !== -1 ? 1 : 2)
    if (homeFolders && q.indexOf("/") < 0 && at === start) rank.names[paths[i].slice(start, -1)] = true
    if (picks[paths[i]]) { picked[r].push(i); continue }
    var lengths = buckets[r], ties = lengths[nameEnd - start]
    if (!ties) ties = lengths[nameEnd - start] = []
    if (ties.length < limit) ties.push(i)
  }
}

// Merge ties in source order, so late home batches still precede added folders.
function rankedFileRows(sources, limit, home) {
  var out = []
  for (var r = 0; r < 3; r++) {
    var picked = [], lengths = 0
    for (var s = 0; s < sources.length; s++) {
      var source = sources[s], rank = source.rank
      lengths = Math.max(lengths, rank.buckets[r].length)
      for (var p = 0; p < rank.picked[r].length; p++) {
        var at = rank.picked[r][p], path = source.files.paths[at]
        picked.push({ path: path, count: rank.picks[path], source: s, at: at })
      }
    }
    picked.sort(function (a, b) { return b.count - a.count || a.source - b.source || a.at - b.at })
    for (var p = 0; p < picked.length && out.length < limit; p++) out.push(fileRow(picked[p].path, home))
    for (var len = 0; len < lengths && out.length < limit; len++) {
      for (var s = 0; s < sources.length && out.length < limit; s++) {
        var source = sources[s], ties = source.rank.buckets[r][len] || []
        for (var j = 0; j < ties.length && out.length < limit; j++) out.push(fileRow(source.files.paths[ties[j]], home))
      }
    }
    if (out.length >= limit) break
  }
  return out
}

function fileRows(files, term, limit, home, homeFolders, uses) {
  var src = files || NO_FILES, rank = fileRank(term, limit, home, homeFolders, uses)
  rankFiles(rank, src, 0)
  return rankedFileRows([{ files: src, rank: rank }], limit, home)
}

// Keep each source's buckets across batches; a changed query or pick count starts a new pass.
function fileSearch(scans, query, foldersOnly, home, uses) {
  var key = JSON.stringify([String(query).trim().toLowerCase(), foldersOnly, home, uses]), names = {}
  for (var i = 0; i < scans.length; i++) {
    var scan = scans[i]
    if (scan.key !== key) {
      scan.rank = fileRank(query, 40, home, foldersOnly, foldersOnly ? null : uses)
      scan.count = 0; scan.key = key
    }
    rankFiles(scan.rank, scan.files, scan.count)
    scan.count = scan.files.paths.length
    Object.assign(names, scan.rank.names)
  }
  return Object.keys(names).sort(function (a, b) { return a.length - b.length || (a < b ? -1 : 1) })
    .slice(0, 40).map(function (name) { return { icon: "󱧸", label: name, trail: "anywhere" } })
    .concat(rankedFileRows(scans, 40, home))
}

if (typeof WorkerScript !== "undefined" && typeof WorkerScript.sendMessage === "function") {
  var scanEpoch = -1, scans = []
  WorkerScript.onMessage = function (message) {
    var reply = { epoch: message.epoch, request: message.request, rows: [] }
    try {
      if (message.epoch !== scanEpoch) {
        scanEpoch = message.epoch
        scans = [{ files: parseFiles("") }, { files: parseFiles("") }]
      }
      if (message.reset) { if (!message.rescan) gc(); return }
      for (var i = 0; i < message.chunks.length; i++) {
        var chunk = message.chunks[i]
        parseFiles(chunk.text, scans[chunk.source === "home" ? 0 : 1].files)
      }
      reply.rows = fileSearch(scans, message.query, message.foldersOnly, message.home, message.uses)
    } catch (error) { reply.error = String(error) }
    WorkerScript.sendMessage(reply)
  }
}
