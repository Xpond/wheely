// File rows need no desktop: sigils, fd's trailing slash, payloads and use keys. Run: node tests/wheel-files.js
const assert = require("node:assert/strict")
const { M } = require("./wheel-source.js")

const home = "/home/test"
assert.equal(M.termOf("/wheel"), "wheel", "a leading sigil was kept")
assert.equal(M.termOf("wheel"), "wheel", "a sigil was stripped where none led")

// fd uses a trailing slash to distinguish directories.
const scanned = M.parseFiles([`${home}/Downloads/`, `${home}/.config/hypr/hyprland.conf`].join("\0"))
const dir = M.fileRows(scanned, "downloads", 1, home)[0]
const file = M.fileRows(scanned, "hyprland", 1, home)[0]
assert.ok(dir && dir.label === "Downloads" && dir.trail === "~",
  "a directory row is not named without its trailing slash: " + JSON.stringify(dir))
assert.ok(file && file.label === "hyprland.conf" && file.trail === "~/.config/hypr",
  "a file row does not carry the directory above it, relative to home: " + JSON.stringify(file))
assert.notEqual(dir.icon, file.icon, "files and directories wear the same mark")

assert.equal(M.pathPayload(`${home}/a/b.txt`), JSON.stringify({ dir: `${home}/a`, select: "b.txt" }),
  "a file payload does not name its directory and itself")
assert.equal(M.pathPayload(`${home}/a/`), JSON.stringify({ dir: `${home}/a` }),
  "a directory payload does not name itself and select nothing")

assert.equal(M.keyOf(M.fileRow(`${home}/a.txt`, home)), `file:${home}/a.txt`, "a file is not counted by its path")
console.log("ok: sigils strip once, file rows name themselves and their folder, payloads and use keys follow the path")

for (const [query, path] of [["/home/u/a/b.glb", "/home/u/a/b.glb"], ["  /home/u/models/ ", "/home/u/models"],
                             ["/home/u//", "/home/u"], ["//home/u/a", "/home/u/a"], ["/home//u/", "/home/u"],
                             ["/notes", ""], ["/", ""], ["//", ""], ["notes/a", ""]])
  assert.equal(M.pastedPath(query), path, query)
console.log("ok: a pasted absolute path is taken as written, a search term is not")

// The scan ranks a folder below children with shorter names; pasted, it leads.
const ranked = M.fileRows(M.parseFiles(["/u/projects/", "/u/projects/a.md", "/u/projects/web/"].join("\0")),
                          "u/projects", 40, "/u")
const pasted = M.fileRow("/u/projects/", "/u")
assert.notEqual(ranked[0].path, pasted.path, "the scan no longer ranks the folder below its children")
assert.equal(M.pastedFirst(pasted, ranked).map(r => r.path).join(" "),
             "/u/projects/ /u/projects/web/ /u/projects/a.md")
assert.equal(M.pastedFirst(null, ranked), ranked, "without a pasted path the results were not kept")
console.log("ok: a pasted path's row leads the results once")
