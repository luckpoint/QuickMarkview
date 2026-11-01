![QuickMarkview](img/logo.png)

# QuickMarkview

QuickMarkview is a macOS Markdown viewer for the Neovim + WezTerm + coding-agent (Codex or Claude Code) workflow. It renders Markdown and Mermaid locally, follows external saves (including atomic rename saves), opens at a source line, and maps a selection in the rendered document back to source line numbers.

The viewer loads the official `markdown-it@14.1.0` and `mermaid@11.12.1` distribution bundles from app resources. No network request is made while viewing a document: remote images are blocked. The WebKit page is loaded once; subsequent saves replace its DOM through a JavaScript bridge and preserve the current scroll position. Mermaid layout is awaited before the initial line jump.

## Demo

https://github.com/user-attachments/assets/960e2115-46bd-4214-8ebe-11b780b14d8b

Demo: Split WezTerm window with Neovim on the left and Claude Code on the right.
1. Code Selection: The user visually selects a block of Swift code in Neovim.
2. Payload Generation: A modal generates a structured prompt containing the file path, line range, and selected code, where the user adds the request (Explain).
3. Inter-pane Transfer: The prompt is sent directly into the Claude Code pane via WezTerm CLI.
4. Agent Execution: Claude Code receives the context, begins reasoning, and runs shell commands to analyze the codebase and explain the snippet.

## Build and Run

The target requires macOS 13 or newer and Xcode 26's Swift toolchain.

```sh
swift build -c release
.build/arm64-apple-macosx/release/QuickMarkview --line 42 path/to/note.md
```

For a Finder-launchable application bundle, run `scripts/build-app.sh`; it creates `dist/QuickMarkview.app`. The bundle script copies the SwiftPM resource bundle beside the executable, so the app does not depend on the repository working directory.

To install, run `scripts/install.sh`. It builds the bundle, moves it to `/Applications/QuickMarkview.app` (or `<dir>/QuickMarkview.app` with `scripts/install.sh <dir>`), and registers it with Launch Services so `open -a QuickMarkview` finds the installed copy. It also links the `qmv` command into `~/.local/bin` (override with `QMV_BIN_DIR`). Run it again to update.

`qmv` opens files in the running app, starting it if needed. Relative paths and `WEZTERM_PANE` come from the calling shell:

```sh
qmv --line 42 note.md
```

The command line options are:

```text
--line N          Scroll to one-based source line N.
--pane ID         Originating Neovim/WezTerm pane. Defaults to WEZTERM_PANE.
--target-pane ID  Explicit target when the tab has two coding-agent panes.
path              Markdown file to open. With no path, the Open button is shown.
```

The originating pane must be the leftmost pane in its current WezTerm tab. QuickMarkview calls `wezterm cli list --format json`, keeps only panes in that tab to the right of the origin, and accepts at most two. If two targets exist, choose one in the target menu before sending. Shift+Enter performs the same lookup again immediately before sending. It sends the reviewed prompt as stdin to `send-text`, waits 50 ms, then submits a literal carriage return with `--no-paste`. A prompt starting with `/btw` first types `/btw ` with `--no-paste` and pastes only the rest, because Claude Code does not run a slash command that arrives inside a paste.

## Neovim example

Copy or adapt `nvim/lua/quickmarkview.lua` into your configuration:

```lua
local quickmarkview = require("quickmarkview")
vim.keymap.set("n", "<leader>am", quickmarkview.open, { desc = "Open Markdown in QuickMarkview" })
```

The example passes the current buffer, cursor line, and `WEZTERM_PANE` through the `quickmarkview://` URL scheme and reuses the running app and its window. No resident-mode setting is needed; the old `--resident` flag is still accepted for compatibility. Set `quickmarkview.app` to an absolute app path if the bundle is not installed in `/Applications`.

The window opens over the left two thirds of the screen at full height. `q` and the close button hide the window; click its Dock icon or run `qmv` to show it again. ⌘Q quits. `q` is typed normally while the request panel has focus. The table-of-contents sidebar starts hidden; press ⌘L (View › Toggle Sidebar) to show or hide it. Press ⌘K (View › Go to Markdown File…) to find and open a Markdown file in the project. Press ⌘O (File › Open…) to pick any file, or ⌘E (File › Open Recent…) to fuzzy-search the last 50 opened files; the current file is left out, so ⌘E then Enter returns to the previous one. Press ⌘F (Edit › Find…) to search the page: Enter jumps to the next match, Shift+Enter to the previous one, and Esc closes the find bar with the cursor left on the match. The bar shows the match count (`2/5`), counted case-insensitively over visible text.

## Selection and sending

The viewer has a Vim-style cursor:

```text
+ / = / -   Zoom in / reset to 100% / zoom out.
h j k l     Move by character / line.
e           Edit the Markdown source of the paragraph, heading, list item, or table cell under the cursor; Enter saves, Shift+Enter adds a line (paragraphs), Esc cancels.
j k         Move to the same column in the next / previous table row; leave the table at its bottom / top edge.
J K         Move by rendered line within the current table cell.
↓ ↑         Move to the same column in the next / previous table row.
Shift+↓/↑   Move by rendered line within the current table cell.
<Tab>       Move to the next table cell.
0 $         Line start / end.
gg G        Document start / end.
<C-f> <C-b> Scroll half a page down / up; the cursor moves with it.
[[ / ]]     Previous / next unreviewed change, continuing across previously opened files.
<Space>cc   Mark all changes in all previously opened files reviewed.
v           Toggle visual selection; motions extend it. Esc leaves it.
V           Toggle linewise visual selection over whole rendered lines.
<Space>aa   Open the request panel for the stash plus the current selection (or the cursor line).
<Space>ay   Stash the current selection (or the cursor line) to send later with others.
<Space>ax   Remove stashed selections overlapping the cursor block or selection.
<Space>a<Esc> Clear the stash.
<C-]>       Open the local link under the cursor; clicking a local link also follows it.
<C-^>       Switch to the alternate file (press again to switch back).
<C-Left>    Open the previous Markdown file.
<C-Right>   Open the next Markdown file.
```

Zoom changes in 10 percentage point steps from 50% to 200%. A fixed-size toast shows the current zoom for three seconds. Zoom works in normal and visual modes, preserves the selection, and stays in effect across file switches and reloads within the same window. Text inputs keep their usual typing behavior.

Ctrl+Left/Right follows filename order within the current folder, skipping hidden items and non-Markdown files. At the folder's edge it searches the previous/next sibling folders, including their descendants in directory-first order. Empty folders are skipped; navigation stops when no candidate remains. This follows `file_navigation.lua` and does not ascend to higher ancestors. Ctrl+^ returns to the file you just left.

Stashed selections may come from several files; each stashed block gets an accent bar and the status bar shows the count (`📎 2`). The stash lives in memory until it is sent or cleared. When a file changes, each stashed range follows its lines through a line diff, or through the only exact copy of those lines if the block moved; a range whose own lines changed is dropped with a notice. With two or more selections the prompt tags each one as `<selection file="…" lines="a-b">`. If a stashed file changes after the panel opens, Shift+Enter rebuilds the prompt around the typed request instead of sending, so review it and press Shift+Enter again.

Changes are compared against each file's first-opened contents, or its contents when you last marked all changes reviewed. Added blocks are green, modified blocks are amber, and red deletion markers show where source was removed. Click a modified or deleted marker to read the previous source; it is kept separate from the current document's selections and edits.

`[[` and `]]` move between changes in document order, then between opened files in path order, stopping at either end. Only opened files are tracked, even after you switch away or delete them from disk. The toolbar counts changes across all tracked files. **Review All** or `<Space>cc` clears all marks and uses each file's current contents for future comparisons. Hiding the window keeps this session; quitting resets it.

Dragging with the mouse also selects. The viewer reports the nearest Markdown block source range and the selected rendered text. The request panel is a native text view prefilled with the full prompt in the same shape as the existing Neovim integration: source file, line range, an empty `Request:` section where the cursor starts, and the `<selection>` tags. Edit any part of it, then press Shift+Enter to send exactly that text, or Esc to cancel. Start the first line with `/btw` for a side chat request (supported by both Codex and Claude Code). A file reload clears the selection, and a revision check prevents a stale WebKit selection from being sent after a reload.

HTML is disabled except for `img` tags. Use `<C-]>` or click a local file link to follow it, then `<C-^>` to switch between the current and previous file. `http`, `https`, and `mailto` links open externally only when clicked or followed from the cursor. Arbitrary WebKit file navigation is rejected. Images are limited to safe URL schemes by markdown-it's renderer policy.

Markdown images are resolved relative to the opened Markdown file and displayed when the local image file exists. Image bytes are passed to the viewer directly, so the WebKit page does not need broader filesystem access. Remote images are replaced with a local placeholder and never fetched.

HTML images use the same local image resolution: `<img src="images/screenshot.png" alt="Screenshot" width="30%">`. Supported attributes are `src`, `alt`, `title`, `width`, and `height`; dimensions accept numbers (pixels) or percentages. Smart quotes (`“…”` and `‘…’`) are also accepted around attribute values. Other HTML tags remain plain text.

Click an image or Mermaid diagram to enlarge it in a modal, or focus it with Tab and press Enter or Space. Use the modal’s + / − buttons (or keys) to zoom, scroll to pan, and Fit (or =) to fit the window. Esc, Close, or clicking the backdrop returns to the document. Modal zoom is independent of document zoom. Dragging to select diagram text keeps the document open; a document reload closes the modal.

## Development

```sh
swift test
```

The tests cover prompt formatting and `/btw`, source-range clamping, pane ordering/target validation, pane ID zero, CLI parsing, JSON decoding, in-place watcher events, and atomic replacement saves. They never call the real WezTerm CLI or send a prompt.

## License

QuickMarkview is released under the MIT License. See `LICENSE`. Third-party notices and licenses are listed in `THIRD_PARTY_NOTICES.md`.
