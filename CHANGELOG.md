# Changelog

All notable changes to this extension are listed here. Versions follow
[Semantic Versioning](https://semver.org/).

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
