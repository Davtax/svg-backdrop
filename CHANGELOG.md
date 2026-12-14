# Changelog

All notable changes to this extension are listed here. Versions follow
[Semantic Versioning](https://semver.org/).

## [0.3.0] - 2026-12-14

- Added: raster images with transparency open in SVG Backdrop too: `.png`, `.apng`, `.webp`, `.gif`,
  `.avif`, `.ico` and `.bmp`, with the same backgrounds, zoom, crosshair (in pixels) and live reload.
  Zoomed past 100 %, they show sharp square pixels. Like SVGs, they open in SVG Backdrop with
  **Open With…** or `workbench.editorAssociations`.
- Added: the compare view and all compare commands work for these images, also mixed (for example an
  SVG against the PNG exported from it). "Compare Selected SVGs Visually" and "Compare Visually with
  SVG File…" are renamed to "…Images…".

## [0.2.0] - 2026-12-10

- Changed: the Marketplace display name is now just "SVG Backdrop".
- Fixed: switching between SVG tabs flashed. A preview in a background tab was destroyed, and showing
  its tab again rebuilt it: a blank editor, then the background without the image, then the image.
  Previews in background tabs now stay loaded (new setting `svgBackdrop.keepTabsLoaded`, on by
  default; turn it off to save memory with many SVG tabs open), so switching back is instant.
- Faster: the SVG is now part of the preview page itself, so a preview that opens (or is rebuilt)
  shows the image in its first frame, without waiting for a message from the extension, and appears
  in one step instead of toolbar, then background, then image. A file that takes long to render shows
  "Loading…". The compare view also appears in one step, once both versions are ready.
- Changed: the scroll position of a zoomed-in preview is kept when you come back to its tab.
- Fixed: saving from editors that replace the file (delete, then create) briefly showed
  "File was deleted." in the preview.

## [0.1.0] - 2026-12-10

- Added: compare view for two versions of an SVG, with side by side, swipe, onion-skin and difference
  modes, a shared zoom and pan, and the same backgrounds as the preview. Open it from any open SVG diff
  (**Compare Diff Visually**), against Git HEAD or an older commit, or for two files selected in the
  Explorer. With the new setting `svgBackdrop.openDiffsVisually`, clicking an SVG in Source Control
  (or any other SVG diff) opens the compare view directly. The README explains how to make SVG
  Backdrop the editor for SVG diffs (`workbench.diffEditorAssociations`).
- Changed: the preview also opens Git versions of a file (for example inside a diff editor), and
  doesn't watch them for changes because they are read-only.
- Fixed: a broken-image icon and "SVG preview" text flashed while a preview was loading. The SVG is
  now decoded before it is shown, which also removes the blank frame on live reload.
- Faster: the file is read while the preview is still loading, and isn't read again when you switch
  back to its tab. Several change events from one save cause one reload.
- Fixed: sizes in `pt`, `mm`, `cm`, `in` and `pc` (as written by matplotlib, Inkscape, LaTeX) are
  converted to pixels, so 100 % shows the real size instead of the viewBox size. The crosshair now
  shows viewBox coordinates, including a viewBox that doesn't start at 0, 0.
- Fixed: after the editor was resized with the crosshair on, the crosshair lines stopped short of the
  right and bottom edges until the mouse moved.

## [0.0.1] - 2026-12-09

First release.

- Custom editor that previews `.svg` files without opening the source.
- Background switcher: checkerboard, white, light gray, dark gray, black and custom color, shared by all
  previews and remembered between sessions.
- Zoom menu, Fit to window, Actual size, Ctrl + wheel zoom around the cursor, and drag to pan.
- Crosshair that shows the cursor position in SVG user units.
- Live reload when the file changes on disk.
- Keyboard shortcuts: `+` / `-`, `0`, `1`, `c`.
- Settings `svgBackdrop.defaultBackground` and `svgBackdrop.customColor`.
- SVG shown only as an image under a strict Content Security Policy, so embedded scripts and external
  resources never run or load.
