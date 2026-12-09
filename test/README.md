# Manual tests

Press F5, open each file with "Open With…" → "SVG Previewer", and compare with the expected result.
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
| `mm-units.svg` | 80 × 40. **Known limitation:** mm aren't converted, so this is smaller than the real 80 × 40 mm (≈ 302 × 151 px). |
| `tiny-icon.svg` | 16 × 16. Fit (`0`) enlarges it to fill the window. |
| `huge.svg` | 6000 × 4000. Fit shows it all; the crosshair reads about 6000, 4000 at "bottom right". |
| `offset-viewbox.svg` | 200 × 200. **Known limitation:** the crosshair reads 100, 100 at the centre, not 0, 0: coordinates start at the image's top-left corner, not the viewBox origin. |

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

## errors/

| File | Expected |
| --- | --- |
| `broken.svg` | "This SVG could not be rendered." |
| `empty.svg` | "This SVG could not be rendered." |
| `not-svg.svg` | "This SVG could not be rendered." |
| `wrong-namespace.svg` | "This SVG could not be rendered." (no `xmlns`, so it isn't an SVG image) |

Files over 20 MB must show "File too large to preview." No such file is included; make one outside
OneDrive to test it.

## Background memory

1. Open two SVGs side by side. Pick "dark" in one: the other switches too.
2. Close both, open another SVG: it opens with "dark".
3. Pick a custom color, restart with Ctrl+Shift+F5: the color is still selected.
