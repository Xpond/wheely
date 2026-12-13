#!/usr/bin/env node
// Find what the wheel's search misses in rows Omarchy added since the queries were saved: a local
// model writes what people would type for each new row, the wheel's own search runs it, and the
// misses print with what showed instead. Fix those with a synonym (MenuIndex.js SYNONYMS) or, for
// one item's own words, an alias upstream; then --save adds the new queries to the score
// tests/wheel-live.js gates on, and drops the saved ones whose rows Omarchy removed.
// Usage: scripts/search-audit.js [--save]   OMARCHY_PATH, OLLAMA_HOST, OLLAMA_MODEL as usual.
const G = require("../tests/search-gate.js")

const MODEL = process.env.OLLAMA_MODEL || "gemma4:e4b"
const HOST = process.env.OLLAMA_HOST || "http://localhost:11434"
const PROMPT = `These are items in the search of a Linux desktop launcher (Omarchy, Hyprland). For each item,
write 4 different search queries a person would really type to find it: lowercase, 1 to 3 words.
Write two as someone who knows the item's name, and two as a new user who does not, describing the
goal or the problem. Answer JSON only: {"1": [...], "2": [...], ...}

`

async function ask(batch) {
  const prompt = PROMPT + batch.map((r, n) => `${n + 1}. "${r.label}"  (${r.trail || ""})`).join("\n")
  const response = await fetch(HOST + "/api/generate", { method: "POST", body: JSON.stringify({
    model: MODEL, prompt, stream: false, think: false, format: "json", options: { temperature: 0.3 } }) })
  if (!response.ok) throw new Error(`${MODEL} at ${HOST}: ${response.status} ${await response.text()}`)
  const out = JSON.parse((await response.json()).response)
  return batch.map((r, n) => [r, [...new Set((out[n + 1] || []).filter(q => typeof q === "string")
    .map(q => q.trim().toLowerCase()).filter(Boolean))]])
}

async function main() {
  const { items, binds } = G.installed(process.env.OMARCHY_PATH || "/usr/share/omarchy")
  const rows = G.rowsFor(items, binds), saved = G.saved()
  // Keybindings are each machine's own, so only menu, panel and setting rows are kept.
  const fresh = rows.filter(r => r.kind !== G.M.KIND.bind && !saved[G.M.keyOf(r)])
  const before = G.score(rows, saved)
  console.log(`${fresh.length} rows without saved queries; saved ones find their row ` +
              `${(100 * before.share).toFixed(1)}% of the time`)
  if (before.gone.length) console.log(`gone from the menu: ${before.gone.join(", ")}`)
  const added = {}
  for (let i = 0; i < fresh.length; i += 8)
    for (const [r, qs] of await ask(fresh.slice(i, i + 8))) if (qs.length) added[G.M.keyOf(r)] = qs
  const audit = G.score(rows, added)
  for (const m of audit.misses)
    console.log(`  miss  "${m.query}" → ${rows.find(r => G.M.keyOf(r) === m.id).label} (${m.id})` +
                `   shows: ${m.top.join(", ") || "nothing"}`)
  console.log(`new rows: ${audit.found} of ${audit.total} queries find their row in the top ${G.SHOWN}`)
  if (!process.argv.includes("--save")) return
  for (const id of before.gone) delete saved[id]
  G.save({ ...saved, ...added })
  console.log(`saved ${Object.keys(added).length} rows' queries, dropped ${before.gone.length} gone`)
}

main().catch(e => { console.error(e.message); process.exit(1) })
