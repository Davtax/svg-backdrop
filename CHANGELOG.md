# Changelog

All notable changes to this extension are listed here. Versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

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
