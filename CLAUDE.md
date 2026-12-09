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
- Syntax check: `node --check extension.js && node --check media/preview.js`
- Package: `npx @vscode/vsce package`. Publishing steps are in `PUBLISHING.md`: publisher `davtax`,
  repo `github.com/davtax/svg-backdrop`; pushing a `vX.Y.Z` tag runs `.github/workflows/release.yml`,
  which publishes with `vsce publish --oidc` (same setup as the Ferry extension). `README.md`
  (Marketplace page), `CHANGELOG.md` and `LICENSE` are shipped. `.vscodeignore` keeps `test/`,
  `.vscode/`, `CLAUDE.md`, `PUBLISHING.md` and `images/icon.svg` out of the `.vsix`. The icon is
  `images/icon.png`, rendered from `images/icon.svg` (the Marketplace does not accept SVG icons).
  Update the README when features, shortcuts or settings change, and rerun
  `bash tools/screenshots/shoot.sh` (README screenshots, from the real webview) when the UI changes.
- There are no automated tests. `test/` holds manual test files in `security/`, `sizes/`,
  `rendering/` and `errors/`; `test/README.md` says what each must show. The key one is
  `test/security/malicious.svg`: a green circle reading "safe", with no red background, no "HACKED"
  text and no network request.

## Architecture

- `extension.js` registers a `CustomReadonlyEditorProvider` (`svgBackdrop.preview`). It reads the
  file with `workspace.fs`, sends it to the webview as base64 (`{type:'update'}`) once the webview
  posts `{type:'ready'}`, and sends it again whenever a `FileSystemWatcher` sees the file change.
- The extension also reads the SVG's intrinsic size (`svgSize()`, from `width`/`height` in px or
  unitless, otherwise from `viewBox`, otherwise 300×150) and sends it as `w`/`h`. Zoom works by
  setting the `<img>` width and height to size × zoom; the browser's `naturalWidth` is not reliable
  for SVGs. The crosshair label shows coordinates in SVG user units based on that size.
- `media/preview.js` runs inside the webview. It shows the SVG and runs the toolbar: background
  swatches, a zoom percentage, fit, actual size and a crosshair that follows the mouse. Zoom also works
  with Ctrl+wheel, centred on the cursor. Shortcuts: `+`/`-` step zoom, `0` fit, `1` actual size,
  `c` crosshair. Dragging pans. Zoom and crosshair are kept per tab in `vscode.setState`.
- The background is shared by all previews: the webview posts `{type:'background', bg, color}`, the
  extension checks it, stores it in `globalState` (`svgBackdrop.background`) and forwards it to the
  other open previews. New previews get the stored pick, otherwise the settings
  `svgBackdrop.defaultBackground` / `svgBackdrop.customColor`, as `data-*` attributes on `<body>`.
- `package.json` uses `priority: "option"`, so the built-in image preview stays the default. Users
  pick this one with "Reopen Editor With…" or `workbench.editorAssociations`.

## Protection against code injection

Any change must keep all of these:

1. The SVG is shown **only** as `<img src="data:image/svg+xml;base64,…">`. In image mode the browser
   runs no scripts or event handlers in the SVG and loads no external resources. Never insert SVG
   markup into the DOM (`innerHTML`, `<object>`, `<iframe>`, `<embed>`, inline `<svg>`).
2. CSP: `default-src 'none'; img-src data: blob:; style-src <cspSource>; script-src 'nonce-…'`.
   The nonce is new each time, and the only script is `media/preview.js`.
3. `localResourceRoots` is limited to `media/`.
4. Anything placed in the HTML or set as a style is checked first: the background must be one of
   the allowed names, the color must match `^#[0-9a-fA-F]{6}$`, and the base64 payload must match
   `^[A-Za-z0-9+/=]*$`. Error text is set with `textContent`. Files over 20 MB are refused.
