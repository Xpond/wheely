# Files

A keyboard-driven file browser: the folder on the left, a preview of the selection on
the right. Open it by typing `files` in the wheel, or search a file with `/name` and
press `Enter` to land on it.

Every key is in the wheel's manual: type `help files` in the wheel, or see
[`manual.md`](../plugins/xpo.wheel/manual.md). The mouse works too: click to select,
double-click to open, right-click for the menu, `Ctrl`/`Shift`+click to mark.

| ![Files, Tidal theme](images/tidal/05-files.avif) | ![Files, Wheelie theme](images/wheelie/05-files.avif) |
|---|---|

## Getting around

- It opens at your home folder and stays within it and the folders the wheel searches
  (wheely settings › Searched folders). Those outside home are listed at home by path.
- Type to filter the folder. Start with `/` or `~` to type a path instead, from the
  folder you are in or from home; the list completes it as you go.
- `Enter` opens a folder, or a file in its app; text opens in your editor.
- `Ctrl+O` sorts by name, newest or largest. `Ctrl+H` shows hidden files.

## Previews

| selection | preview |
|---|---|
| folder | its contents, with sizes and dates; the header adds the folder's total size |
| image | the image, with its pixel size |
| video | plays muted; `Space` pauses (`Shift+Space` types a space), `Alt+M` toggles sound, the fullsize button opens mpv |
| audio (mp3, flac, wav, ogg, oga, opus, m4a, aac) | its cover, title and artist over its waveform, which fills in as it plays; `Space` plays and pauses, a click on the waveform seeks |
| PDF | every page, drawn as it scrolls into view; `Shift+↑` `Shift+↓` scroll |
| 3D model (glb, gltf, obj, stl, ply, fbx) | turns with a drag or `Shift`+arrows, zooms with the wheel; needs the optional `qt6-quick3d` and `assimp`. Converted outside the shell: past 8 MB that takes a moment, which the preview says. Past 128 MB, or for a point cloud such as a Gaussian splat (points, no faces), there is no preview, and it says why |
| Markdown | rendered |
| other text | syntax highlighted, with line numbers |
| anything else | its size |

Right-click › Properties shows the selection's kind, size, permissions, owner and dates in
the preview's place, until you move on or press `Esc`. Hovering a name, in the
list or a folder's preview, pops it up whole.

Drag over a text preview, code or rendered Markdown, to pick text as in a browser, and
`Shift`+click to extend; `Ctrl+C` copies it and `Esc` lets go. Pasting is for the editor.

Files over 256 KiB are not previewed. `Ctrl+B` hides the list so the preview takes the
whole card. Video previews need `qt6-multimedia` and `qt6-multimedia-ffmpeg`.

## Git changes

Inside a git repository the list shows git's letter on changed files (`M`, `A`, `D`,
`?`) and a dot on folders with changes inside. Deleted files stay listed below the
rest. `Ctrl+D` shows a changed file's diff instead of its contents.

## Moving, renaming and making files

- `Ctrl+X` or `Ctrl+C` takes the selection; go to another folder and `Ctrl+V` puts it
  there, and lets go of it. A paste skips names
  already taken and reports them; a move that only partly succeeds still releases what it
  held, so select the rest to retry.
- `F2` renames in place. `Ctrl+Shift+N` makes a new file or folder: a name with a dot,
  or ending in `.`, is a file; one ending in `/` is a folder.
- `Del` moves to the trash, so it can be restored. It asks twice.
- Nothing is ever overwritten: a name that is taken is reported, not replaced.
- A paste, extract, compress or trash shows in the header while it runs, with its time,
  how far it has got (`12.6G of 30G`) and a bar along the header's foot. `Ctrl+K` cancels it and
  leaves nothing half-made: a move to another drive copies everything before it removes
  the original. Paste a cancelled move again to finish it. A failed file copy or move removes
  what it made, so it can be pasted again. A folder that copies only in part keeps that part
  and says the copy is incomplete. A move to another drive takes read-only folders along. It
  leaves alone what sits in a folder you cannot write, and says `kept the copy; original not
  fully removed` when some of the original would not go: that copy is then the only whole one.
  One file job runs at a time.

## Marking several

`Ctrl+M` marks a row and steps on, `Ctrl+A` marks every row, and `Ctrl`+click or
`Shift`+click marks with the mouse. Cut, copy, copy path, trash and the menu then act on
all marks, including ones the filter hides; the header counts them. `Enter`, `F2` and
`Ctrl+E` still act on the selected row. `Esc` unmarks, and leaving the folder drops the
marks.

## The menu

Right-click an entry, or press `Menu` or `Shift+F10`, for what it can do. Right-click
the path or the empty space below the rows for the folder itself.

| ![The Files menu, Tidal theme](images/tidal/06-files-menu.avif) | ![The Files menu, Wheelie theme](images/wheelie/06-files-menu.avif) |
|---|---|

| selection | adds |
|---|---|
| any entry | Open with, Show in file manager, Share, Compress, Duplicate, Make link |
| image | Convert for sharing, Set as wallpaper, and Copy image under Share |
| video | Convert for sharing, Set as wallpaper |
| archive | Extract here |
| script | Run in a terminal, or Make executable |
| text | Edit |
| folder | Open in a terminal, paste into it |
| deleted file (git) | only Show changes and Copy path |

**Share** sends with LocalSend, to online Taildrop devices, or copies the files for
pasting into another app. **Convert for sharing** makes a smaller copy beside the
original and copies it.

## Editing

`Ctrl+E` edits the previewed text file in place and `Ctrl+S` saves. Long lines wrap to the
pane as in the preview, line for line, and `Ctrl+T` pops the edit out as a window. `Esc` leaves; with
unsaved changes, press it twice to discard. A save never overwrites a change made
elsewhere meanwhile: the new version is shown, your draft is kept, and saving again
overwrites. Files over 256 KiB, binary files, files that are not UTF-8, and files with
CR line endings, no-break spaces or a BOM (which Qt's editor would change) are preview
only. Picking a file in the wheel while an edit is unsaved keeps you on the edit until
you save or discard it.

## Popping out

`Ctrl+T` turns the browser into a normal window that tiles beside your others, and
`Ctrl+T` again brings it back to the overlay. Opened from a pinned search, it opens
inside that search's window.

## Known limits

- Colour arrives a moment after the text.
- Markdown tables render poorly.
- There is no undo, except restoring from the trash.
- A folder whose path holds `#`, `?` or `%` followed by two hex digits cannot be
  browsed (a Qt limitation). Open it in another file manager; search still finds the
  files inside.

How it is built: [`dev/files.md`](dev/files.md).
