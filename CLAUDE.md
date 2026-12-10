# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Goal

A VS Code extension that previews `.svg` files with a background you can switch (checker, light,
dark or a custom color). **Opening an SVG must not open its source code:** the preview is a custom
editor for `*.svg`, not a "preview to the side" command.

## Commands

There is no build step and there are no dependencies: plain JavaScript checked with `// @ts-check`.
Keep it that way unless there is a strong reason. A `node_modules` or build-output folder must not be
created inside OneDrive (put them under `C:\dev\` if they ever become necessary).

- Run: press F5 ("Run Extension" in `.vscode/launch.json`). It opens the `test/` folder in an
  Extension Development Host. Then right-click an SVG → "Open With…" → "SVG Backdrop".
- Syntax check: `node --check extension.js && node --check media/preview.js && node --check media/compare.js`
- Package: `npx @vscode/vsce package`. Publishing steps are in `PUBLISHING.md`: publisher `davtax`,
  repo `github.com/davtax/svg-backdrop`; pushing a `vX.Y.Z` tag runs `.github/workflows/release.yml`,
  which publishes with `vsce publish --oidc` (same setup as the Ferry extension). `README.md`
  (Marketplace page), `CHANGELOG.md` and `LICENSE` are shipped. `.vscodeignore` keeps `test/`,
  `.vscode/`, `CLAUDE.md`, `PUBLISHING.md` and the other `images/` (screenshots) out of the `.vsix`.
  The icon is `images/icon.png`, rendered from `images/icon.svg` (the Marketplace does not accept SVG
  icons). `images/icon.svg` is shipped too: it is the title-bar icon of "Compare Visually with HEAD".
  Update the README when features, shortcuts or settings change, and rerun
  `bash tools/screenshots/shoot.sh` (README screenshots, from the real webview) when the UI changes.
- There are no automated tests. `test/` holds manual test files in `security/`, `sizes/`,
  `rendering/`, `errors/`, `compare/` and `real/` (real figures from plotting and drawing programs); `test/README.md` says what each must show. The key one is
  `test/security/malicious.svg`: a green circle reading "safe", with no red background, no "HACKED"
  text and no network request.

## Architecture

- `extension.js` registers a `CustomReadonlyEditorProvider` (`svgBackdrop.preview`). It reads the
  file with `workspace.fs`, sends it to the webview as base64 (`{type:'update'}`) once the webview
  posts `{type:'ready'}`, and sends it again whenever a `FileSystemWatcher` sees the file change.
- Reading goes through `cachedRead()`: it starts in `resolveCustomEditor` (before the webview is
  ready) and the result is reused until the watcher reports a change (debounced 50 ms), so a tab switch,
  which rebuilds the webview, doesn't read the file again. In the webview, a new SVG is decoded
  off-screen (`Image.decode()`) and only then put in the visible `<img>`; an update counter drops
  results that arrive after a newer one. `.canvas` starts `hidden`, so the empty `<img>` is never seen.
- The extension also reads the SVG's intrinsic size in CSS px (`svgSize()`, from `width`/`height`
  in px, unitless or an absolute unit (pt, pc, in, cm, mm, Q; converted at 96 px/in), otherwise from
  `viewBox`, otherwise 300×150) and sends it as `w`/`h`, plus the viewBox as `vb` if valid. Zoom works
  by setting the `<img>` width and height to size × zoom; the browser's `naturalWidth` is not reliable
  for SVGs. The crosshair label maps the cursor to viewBox user units (assuming the default
  `xMidYMid meet`); without a viewBox it shows px.
- `media/preview.js` runs inside the webview. It shows the SVG and runs the toolbar: background
  swatches, a zoom percentage, fit, actual size and a crosshair that follows the mouse. Zoom also works
  with Ctrl+wheel, centred on the cursor. Shortcuts: `+`/`-` step zoom, `0` fit, `1` actual size,
  `c` crosshair. Dragging pans. Zoom and crosshair are kept per tab in `vscode.setState`.
- The background is shared by all previews: the webview posts `{type:'background', bg, color}`, the
  extension checks it, stores it in `globalState` (`svgBackdrop.background`) and forwards it to the
  other open previews. New previews get the stored pick, otherwise the settings
  `svgBackdrop.defaultBackground` / `svgBackdrop.customColor`, as `data-*` attributes on `<body>`.
- **Compare view** (`openCompare(left, right)`, `media/compare.js` + `compare.css`, loaded after
  `preview.css`): a `WebviewPanel` showing two versions, left = older. Modes: side by side, swipe
  (CSS `clip-path` on the right pane), onion skin (opacity) and difference (`mix-blend-mode:
  difference` over black). Sources: `svgBackdrop.compareDiff` reads `original`/`modified` from the
  active `TabInputTextDiff`, so it works for any text diff; when SVGs open in our preview, VS Code
  shows a diff as two previews side by side (unknown tab input), and `diffPair()` takes the two
  visible previews in the active group instead (modified = the URI the editor title passes);
  with `svgBackdrop.openDiffsVisually` on, `redirectDiffs()` watches tabs and replaces any SVG diff
  tab with the compare view (activation `onStartupFinished` so it runs before any preview opens); `compareWithHead` / `compareWithRevision`
  use the built-in Git extension's API (`toGitUri`, `repo.log`); `compareSelected` / `compareWithFile`
  take two files. Versions arrive as `{type:'side', side, label, data, w, h}` or `{…, error}`. Labels
  (file names, refs) are set with `textContent`, never in the HTML. Compare panels join the same
  background sharing as previews.
- `readSvg()` reads any URI (also `git:`; Git returns an empty file for a path missing in that version).
  `watchFile()` skips read-only file systems such as `git:`.
- `package.json` uses `priority: "option"`, so the built-in image preview stays the default. Users
  pick this one with "Reopen Editor With…" or `workbench.editorAssociations`.

## Protection against code injection

Any change must keep all of these:

1. The SVG is shown **only** as `<img src="data:image/svg+xml;base64,…">`. In image mode the browser
   runs no scripts or event handlers in the SVG and loads no external resources. Never insert SVG
   markup into the DOM (`innerHTML`, `<object>`, `<iframe>`, `<embed>`, inline `<svg>`).
2. CSP: `default-src 'none'; img-src data: blob:; style-src <cspSource>; script-src 'nonce-…'`.
   The nonce is new each time, and the only script is `media/preview.js` (preview) or
   `media/compare.js` (compare view).
3. `localResourceRoots` is limited to `media/`.
4. Anything placed in the HTML or set as a style is checked first: the background must be one of
   the allowed names, the color must match `^#[0-9a-fA-F]{6}$`, and the base64 payload must match
   `^[A-Za-z0-9+/=]*$`. Error text is set with `textContent`. Files over 20 MB are refused.
