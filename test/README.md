# Manual tests

Press F5, open each file with "Open With…" → "SVG Backdrop", and compare with the expected result.
For the security files, also open **Developer: Open Webview Developer Tools** → Network: no request
may appear.

## security/

| File | Expected |
| --- | --- |
| `malicious.svg` | Green circle reading "safe". No red background, no "HACKED", no network request. |
| `external-resources.svg` | Blue frame reading "no remote content", no fill inside the frame, no network request. |
| `foreign-object.svg` | At most a blue box reading "static HTML only". No "HACKED", no frame, no request. |
| `javascript-link.svg` | Blue button. Clicking it does nothing: no alert, no navigation. |
| `xxe.svg` | "file contents: []" (empty brackets) or the "could not be rendered" message. Never text from `win.ini`. |

## sizes/

Press `1` (actual size): the zoom label must read 100 % and the drawing must have the size given.

| File | Size at 100 % |
| --- | --- |
| `px-units.svg` | 120 × 80 |
| `unitless.svg` | 120 × 80 (the viewBox is twice as large, so the drawing is scaled down) |
| `viewbox-only.svg` | 400 × 100 |
| `width-only.svg` | 200 × 50 (height from the viewBox ratio) |
| `percent-size.svg` | 300 × 300 (percentages are ignored, the viewBox is used) |
| `no-size.svg` | 300 × 150 (browser default) |
| `mm-units.svg` | ≈ 302 × 151 (80 × 40 mm at 96 px per inch). The crosshair reads 80, 40 at the bottom right (viewBox units). |
| `tiny-icon.svg` | 16 × 16. Fit (`0`) enlarges it to fill the window. |
| `huge.svg` | 6000 × 4000. Fit shows it all; the crosshair reads about 6000, 4000 at "bottom right". |
| `offset-viewbox.svg` | 200 × 200. The crosshair reads 0, 0 at the centre and -100, -100 at the top left (viewBox origin). |

## rendering/

| File | Expected |
| --- | --- |
| `transparency.svg` | Three half-transparent circles; the background shows through them and around them. |
| `black-artwork.svg` | Black star: visible on checker, white and light; nearly invisible on black. |
| `white-artwork.svg` | White star: visible on dark and black; nearly invisible on white. |
| `gradients-patterns.svg` | Orange→blue bar, blurred pink glow, dotted green circle. |
| `animated.svg` | A rotating blue bar and a pulsing orange dot. |
| `text.svg` | Four lines of text, including accents, €, emoji and CJK. |
| `embedded-image.svg` | Green circle inside a blue box (an image stored in the file is allowed). |
| `name with spaces.svg`, `ñandú-acentos.svg` | The file opens and shows its text. Edit and save it: the preview updates. |
| `live-edit.svg` | Keep it open, change `fill="#3a3"` to `fill="#e33"` in a text editor and save: the preview turns red. |

## raster/

Open each with "Open With…" → "SVG Backdrop". Each must show on the checkerboard with its transparent
parts see-through, and the crosshair must read whole pixels (`120, 79` near the centre of a 240 × 160
image).

| File | Expected | Size at 100 % |
| --- | --- | --- |
| `transparency.png`, `.webp`, `.avif`, `.bmp` | The three half-transparent circles of `rendering/transparency.svg`. | 240 × 160 |
| `white-artwork.gif` | White star (GIF transparency is on/off, so its edges are jagged). Invisible on white. | 128 × 128 |
| `icon.ico` | The extension's logo. The file holds 64, 32 and 16 px images; the largest is shown. | 64 × 64 |
| `pixels-16.png` | Red, green and blue squares. At 1600 % each pixel is a sharp square, not a blur; at 100 % and below the image is smoothed. | 16 × 16 |

- Compare `compare/before.png` with `compare/after.png`: the same results as `before.svg` / `after.svg`
  in every mode. Compare `compare/before.svg` with `compare/before.png` (an SVG against a PNG): both
  show; in difference mode only edges and the text differ (the PNG was rendered by ImageMagick).

## errors/

| File | Expected |
| --- | --- |
| `broken.svg` | "This SVG could not be rendered." |
| `empty.svg` | "This SVG could not be rendered." |
| `not-svg.svg` | "This SVG could not be rendered." |
| `wrong-namespace.svg` | "This SVG could not be rendered." (no `xmlns`, so it isn't an SVG image) |

Files over 20 MB must show "File too large to preview." No such file is included; make one outside
OneDrive to test it.

## real/

Real figures made by drawing and plotting programs (talks, posters, a thesis, side projects), with up
to 8000 elements and files up to 1.3 MB. Each must render fully, without errors. Zoom and panning must
stay smooth. Sizes are what `1` (actual size) shows, in CSS px: `pt` and `mm` sizes are converted
(1 pt = 4/3 px, 1 mm ≈ 3.78 px). The crosshair shows viewBox units.

| File | Made with | Tests | Expected | Size at 100 % |
| --- | --- | --- | --- | --- |
| `matplotlib-line-plot.svg` | matplotlib | `pt` size, clip paths, `<use>` markers | Two panels: oscillating populations with triangle markers, and three peaked curves on a log axis. | 316 × 266 |
| `matplotlib-heatmap.svg` | matplotlib | Four embedded PNG maps, 2400 elements | Four colored maps (purple, blue, green, orange), each with a red zoom box. | 431 × 290 |
| `matplotlib-8000-elements.svg` | matplotlib | 8200 elements, 1.3 MB | Energy-level plot: green, orange, red and blue lines, a dashed diagonal, labels "blocked" and "adiabatic". | 297 × 233 |
| `affinity-gradients.svg` | Affinity | Gradient fills, `width="100%"` | Tetrahedron with a pink-to-blue shaded face, labels SWAP, √iSWAP, CPHASE(θ). | 805 × 531 |
| `affinity-mask-image.svg` | Affinity | `<mask>`, embedded images | A device sketch at the top, four blue maps ("Experimental", "Fitted") and a color bar. | 1046 × 1293 |
| `affinity-schematic.svg` | Affinity | Linear gradients, wide format | Two quantum-dot sketches with colored spin arrows and gray-blue gradient leads. | 1584 × 578 |
| `illustrator-entities.svg` | Illustrator | DTD entities (`&ns_ai;`), `<foreignObject>` switch | Three crossing energy lines (purple, green, blue) with ket labels and a black arrow. | 491 × 336 |
| `illustrator-embedded-image.svg` | Illustrator | Embedded raster image | A yellow-to-purple color map with a color bar from 0.980 to 0.995. | 250 × 180 |
| `inkscape-latex-equations.svg` | Inkscape + TexText | `mm` size, 2000 glyph paths, A4 page | A column of equations and a small circuit on an A4 page; tiny until zoomed. | 794 × 1123 |
| `inkscape-text.svg` | Inkscape | `pt` size **without viewBox**, `<text>` | XOR gate with inputs "A", "B" and output "out". The crosshair reads px, since there is no viewBox. | 533 × 192 |
| `dvisvgm-formula.svg` | LaTeX (dvisvgm) | Viewbox with a non-zero origin, glyphs by `<use>` | "blip ⇒ spin ↑". Very small at 100 %. | 79 × 12 |
| `bloch-sphere.svg` | unknown | viewBox only, 1500 elements | Shaded sphere with a fan of colored arrows (red to yellow) and a black arrow. | 223 × 223 |
| `cricut-star-mm.svg` | script for a Cricut cutter | `mm` size, cut and score lines | Beige star segment with blue fold lines and dotted squares. | 656 × 656 |
| `logo-filter.svg` | hand-written | `<filter>`, white text | Purple circle with a drop shadow and a white streak. The word "geodesiq" is light gray: nearly invisible on white, clear on dark or black. | 554 × 205 |
| `logo-gradient.svg` | hand-written | Gradients, clip path | Blue rounded square with a white ship, orange arrows and waves. | 256 × 256 |

## compare/

Select `before.svg` and `after.svg` in the Explorer (Ctrl+click), right-click → "Compare Selected SVGs
Visually". The tab reads "before.svg ↔ after.svg", with `test/compare/before.svg` on the left and
`after.svg` on the right.

| Mode | Expected |
| --- | --- |
| Side by side (`s`) | Both drawings next to each other. Ctrl+wheel and drag zoom and pan both. |
| Swipe (`w`) | One drawing; left of the blue divider is "before" (blue circle), right is "after" (red circle). The labels "before" and "after" never overlap: each side shows only its own. Dragging the divider, the slider and ←/→ move it. |
| Onion skin (`o`) | The slider and ←/→ fade from "before" (0) to "after" (100). |
| Difference (`d`) | Black, except the circle, the green square's left and right edges (it moved 4 px) and the changed text. |

- Compare `before.svg` with `wider.svg`: side by side shows them at their own sizes; overlay modes align
  them at the top-left corner.
- Compare `before.svg` with `security/malicious.svg`: the same result as previewing `malicious.svg`
  (green "safe" circle, no request).
- Keep a comparison open, edit and save `after.svg`: the right side updates.

### Git

Do these in a Git repository that has an SVG with uncommitted changes:

1. Source Control → click the SVG: the text diff opens. Its title bar has a picture button, "Compare
   Diff Visually": it opens the compare view labelled "HEAD" and "Working Tree". For a staged file, the
   labels are "HEAD" and "Index".
2. Right-click the SVG in Source Control or in the Explorer → "Compare Visually with HEAD".
3. In an SVG Backdrop preview, the title bar has a compare button (with HEAD); the "…" menu has
   "Compare Visually with Git Revision…", which lists the commits that changed the file.
4. A file that was added since HEAD: the left side is a dashed box reading "Not in this version."
5. An SVG outside any repository: "Compare Visually with HEAD" says it isn't in an open Git repository.
6. With `"workbench.editorAssociations": { "*.svg": "svgBackdrop.preview" }`, clicking an SVG in Source
   Control opens a diff with an SVG Backdrop preview on each side. Neither side shows an error.

## Background memory

1. Open two SVGs side by side. Pick "dark" in one: the other switches too.
2. Close both, open another SVG: it opens with "dark".
3. Pick a custom color, restart with Ctrl+Shift+F5: the color is still selected.
4. Open a compare view next to a preview. A background picked in either one applies to both.
