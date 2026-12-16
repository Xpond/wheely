// The wheel's menu, panel and setting rows as the installed Omarchy gives them, and how many saved
// queries find their row among the results the wheel shows. wheel-live.js gates on the score, and
// scripts/search-audit asks a local model for queries to the rows that have none yet.
const fs = require("fs")
const path = require("path")
const { spawnSync } = require("child_process")
const M = require("./qml.js").library("plugins/xpo.wheel/MenuIndex.js")

const QUERIES = path.join(__dirname, "search-queries.json")
const SHOWN = 8
// 62.3% found when the queries were saved, 62.0% since Update's restarts stopped leading for words such as
// "browser" or "wifi" that some saved queries meant for them. Search is deterministic, so a drop is real; the margin
// absorbs the drift new Omarchy rows bring to the word weights.
const FLOOR = 0.60

const read = p => { try { return fs.readFileSync(p, "utf8") } catch { return "" } }

function installed(omarchy) {
  // As Wheel.qml's menuItems merges them, less the CLI tools this machine happens to have.
  const designs = spawnSync("omarchy-lock-design", ["list"], { encoding: "utf8" }).stdout || ""
  const items = M.merge(M.menuOf(read(`${omarchy}/default/omarchy/omarchy-menu.jsonc`)), M.LOGS, M.powerItems(),
    M.lockItems(M.lines(designs)), M.menuOf(read(`${process.env.HOME}/.config/omarchy/extensions/omarchy-menu.jsonc`)))
  const wheel = read(path.join(__dirname, "../plugins/xpo.wheel/Wheel.qml"))
  const command = JSON.parse(wheel.match(/id: bindList[^]*?command: (\[.*\])/)[1])
  const binds = M.bindRows(spawnSync(command[0], command.slice(1), { encoding: "utf8" }).stdout)
  return { items, binds }
}

// Every row, whatever its condition says now, so the score does not follow the machine's state.
function rowsFor(items, binds) {
  return M.withBindings([...M.panelRows([...M.panels(null), ...M.EXTRAS]), ...M.menuRows(items, M.NO_CONDITIONS),
    ...M.settingRows(M.SHORTCUT, false, [], M.SKIPPED, 0, true, M.PAUSE_KEY)], binds, items)
}

function saved() { return JSON.parse(read(QUERIES) || "{}") }

// Queries for an id the menu no longer has are left out of the score and listed as gone.
function score(rows, queries) {
  const byKey = new Map(rows.map(r => [M.keyOf(r), r]))
  let total = 0, found = 0
  const misses = [], gone = []
  for (const [id, qs] of Object.entries(queries)) {
    if (!byKey.has(id)) { gone.push(id); continue }
    for (const query of qs) {
      total++
      const hits = M.search(rows, query, SHOWN, {})
      if (hits.some(h => M.keyOf(h) === id)) found++
      else misses.push({ id, query, top: hits.slice(0, 3).map(h => h.label) })
    }
  }
  return { total, found, share: total ? found / total : 1, misses, gone }
}

// One id a line, so a new or renamed row is a one-line diff.
function save(queries) {
  const ids = Object.keys(queries).sort()
  fs.writeFileSync(QUERIES, "{\n" + ids.map(id => JSON.stringify(id) + ": " + JSON.stringify(queries[id]))
    .join(",\n") + "\n}\n")
}

module.exports = { M, SHOWN, FLOOR, installed, rowsFor, saved, score, save }
