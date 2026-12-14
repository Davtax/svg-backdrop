# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Goal

A VS Code extension that previews `.svg` files with a background you can switch (checker, light,
dark or a custom color). **Opening an SVG must not open its source code:** the preview is a custom
editor for `*.svg`, not a "preview to the side" command. Raster images that can be transparent
(`png apng gif webp avif ico bmp`) open in the same editor and compare view: `MIME_TYPES` in
`extension.js` lists them, and must stay in step with the `selector` and the `resourceExtname`
menu conditions in `package.json` and the `MIMES` lists in `media/preview.js` / `compare.js`.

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
  `rendering/`, `raster/`, `errors/`, `compare/` and `real/` (real figures from plotting and drawing programs); `test/README.md` says what each must show. The key one is
  `test/security/malicious.svg`: a green circle reading "safe", with no red background, no "HACKED"
  text and no network request.

## Architecture

- `extension.js` registers a `CustomReadonlyEditorProvider` (`svgBackdrop.preview`). It reads the
  file with `workspace.fs` and puts it **in the HTML**: the `<img src="data:…;base64,…">` plus
  `data-v`/`data-w`/`data-h`/`data-vb` on `<body>` (`getHtml(webview, root, content, version)`), so a
  webview built from that HTML shows the image in its first frame, without a round trip. When a
  `FileSystemWatcher` sees a change (change, create and delete are debounced together, 50 ms, so an
  atomic save never shows "not found"), the file is read again and sent as `{type:'update', v}`; if
  the webview is hidden and not kept, its HTML is replaced instead. The webview posts
  `{type:'ready', v}` with the version in its HTML and gets an update only if that is older (or the
  read failed: errors are never in the HTML, they come as `{type:'error'}`).
- **Tab switching.** VS Code's own image preview (1.149) is a workbench editor, not a webview: it
  never rebuilds anything. A webview that isn't kept is destroyed on hide and rebuilt on show, with a
  blank editor in between, which blinks. So previews and compare panels use
  `retainContextWhenHidden` per setting `svgBackdrop.keepTabsLoaded` (default on, read at activation;
  changing it prompts a window reload). With it off, `this.rebuild` re-sets the HTML of hidden panels
  when the background changes, since they get no messages.
- The page starts with `body.pending` (`visibility: hidden`) and is revealed in one go once the
  image is decoded (`img.decode()`) and laid out, or an error is shown; after 400 ms it shows the
  toolbar and "Loading…" (`body.loading`, no stage background). So no frame shows the background
  without its image. A newer SVG is decoded off-screen and only then put in the visible `<img>`; an
  update counter drops results that arrive after a newer one. The compare view reveals once both
  sides are rendered. Its sides are still read with `cachedRead()` and sent after `ready`.
- For a raster image the extension sends no size: the webview takes `naturalWidth`/`naturalHeight`
  after decoding (reliable for raster formats), shows the crosshair in whole pixels, and sets
  `image-rendering: pixelated` (class `pixelated`) above 100 %. Messages and `data-mime` carry the
  MIME type; the webview accepts only its `MIMES` list (anything else counts as SVG).
- The extension also reads the SVG's intrinsic size in CSS px (`svgSize()`, from `width`/`height`
  in px, unitless or an absolute unit (pt, pc, in, cm, mm, Q; converted at 96 px/in), otherwise from
  `viewBox`, otherwise 300×150) and sends it as `w`/`h`, plus the viewBox as `vb` if valid. Zoom works
  by setting the `<img>` width and height to size × zoom; the browser's `naturalWidth` is not reliable
  for SVGs. The crosshair label maps the cursor to viewBox user units (assuming the default
  `xMidYMid meet`); without a viewBox it shows px.
- `media/preview.js` runs inside the webview. It shows the SVG and runs the toolbar: background
  swatches, a zoom percentage, fit, actual size and a crosshair that follows the mouse. Zoom also works
  with Ctrl+wheel, centred on the cursor. Shortcuts: `+`/`-` step zoom, `0` fit, `1` actual size,
  `c` crosshair. Dragging pans. Zoom, crosshair and scroll position are kept per tab in `vscode.setState`.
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
- `readImage()` reads any URI (also `git:`; Git returns an empty file for a path missing in that version).
  `watchFile()` skips read-only file systems such as `git:`.
- `package.json` uses `priority: "option"`, so the built-in image preview stays the default. Users
  pick this one with "Reopen Editor With…" or `workbench.editorAssociations`.

## Protection against code injection

Any change must keep all of these:

1. The SVG is shown **only** as `<img src="data:image/svg+xml;base64,…">` (raster images likewise, with
   their MIME type from the `MIME_TYPES` allowlist). In image mode the browser
   runs no scripts or event handlers in the SVG and loads no external resources. Never insert SVG
   markup into the DOM (`innerHTML`, `<object>`, `<iframe>`, `<embed>`, inline `<svg>`).
2. CSP: `default-src 'none'; img-src data: blob:; style-src <cspSource>; script-src 'nonce-…'`.
   The nonce is new each time, and the only script is `media/preview.js` (preview) or
   `media/compare.js` (compare view).
3. `localResourceRoots` is limited to `media/`.
4. Anything placed in the HTML or set as a style is checked first: the background must be one of
   the allowed names, the color must match `^#[0-9a-fA-F]{6}$`, the MIME type must be in `MIMES`, and the base64 payload must match
   `^[A-Za-z0-9+/=]*$`. Error text is set with `textContent`. Files over 20 MB are refused.
