<p align="center">
  <img src="images/icon.png" width="128" alt="SVG Backdrop logo">
</p>

<h1 align="center">SVG Backdrop</h1>

<p align="center">
  <b>See what an SVG or a transparent PNG really looks like, on the background you need.</b><br>
  Checkerboard, light, dark or any color, with zoom and a crosshair, without opening the source code.
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=davtax.svg-backdrop"><img src="https://vsmarketplacebadges.dev/version/davtax.svg-backdrop.svg?label=Marketplace&color=1A86D6" alt="Marketplace version"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=davtax.svg-backdrop"><img src="https://vsmarketplacebadges.dev/installs-short/davtax.svg-backdrop.svg?label=installs&color=1A86D6" alt="Installs"></a>
  <img src="https://img.shields.io/badge/license-MIT-FFB547" alt="MIT license">
</p>

![The extension's own logo in SVG Backdrop, on the checkerboard background with the crosshair showing SVG coordinates](images/screenshot-crosshair.png)

SVG Backdrop is a viewer for `.svg` files inside VS Code, and for raster images with transparency:
`.png`, `.apng`, `.webp`, `.gif`, `.avif`, `.ico` and `.bmp`. White icons vanish on a white page
and black ones on a dark theme; here you switch the background with one click and check transparency,
size and alignment.

## Features

- **Switchable background:** checkerboard, white, light gray, dark gray, black or any custom color.
  Your last pick is remembered and shared by all open previews.
- **Zoom:** a zoom menu with preset levels, *Fit to window* and *Actual size*. Ctrl + mouse wheel
  zooms around the cursor.
- **Pan:** drag the image with the mouse.
- **Crosshair:** a cross that follows the mouse and shows the position in SVG user units (in pixels
  for PNG and other raster images), for checking alignment.
- **Sharp pixels:** raster images zoomed past 100 % show crisp square pixels instead of a blur.
- **Visual diffs:** compare two versions of an image side by side, with a swipe divider, as an onion
  skin or as a difference image. Works on Git changes, any commit in the file's history, or two files.
- **Live reload:** the preview updates when the file changes on disk, for example while you edit it in
  another program.
- **Safe:** the SVG is shown as an image, so scripts, event handlers and external resources inside it
  never run or load (see [Security](#security)).

### One SVG, any background

The same logo on the checkerboard, white, dark gray and a custom background:

![The logo on checkerboard, white, dark gray and teal backgrounds](images/screenshot-backgrounds.png)

### Zoom

Pick a preset from the zoom menu, fit the image to the window or show it at its actual size:

![Zoom menu open over the logo on a black background, at 100%](images/screenshot-zoom.png)

### Compare versions

See what changed in an SVG rather than reading an XML diff. Side by side, swipe, onion skin and
difference (unchanged pixels turn black):

![The logo's HEAD and working-tree versions in the four compare modes](images/screenshot-compare.png)

## Usage

1. Right-click an `.svg` file (or a `.png`, `.webp`, `.gif`…) in the Explorer and choose
   **Open With… → SVG Backdrop**.
   With the file already open, run **View: Reopen Editor With…** from the Command Palette.
2. Pick a background in the toolbar.

### Make it the default for SVG files

When you choose **Open With…**, select **Configure default editor for '*.svg'…** and pick
**SVG Backdrop**. Or add this to your `settings.json`:

```json
"workbench.editorAssociations": {
  "*.svg": "svgBackdrop.preview"
}
```

Do the same for each raster type you want to open in SVG Backdrop, for example
`"*.png": "svgBackdrop.preview"`. Without that, they keep opening in VS Code's own image preview.

To edit the source of an SVG later, use **Reopen Editor With… → Text Editor**.

### Use it for diffs too

Diffs have their own default editor, so SVG diffs keep opening in VS Code's image preview even
after the step above, and PNG diffs do too. To show both sides of a diff in SVG Backdrop previews, open an SVG diff, click
the editor name in the top-right corner of the diff (for example **Image Preview**) and pick
**SVG Backdrop**; then choose **Set Default (Diff Only)** in the same menu so it sticks. Or add
this to your `settings.json`:

```json
"workbench.diffEditorAssociations": {
  "*.svg": "svgBackdrop.preview"
}
```

Add `"*.png": "svgBackdrop.preview"` and so on for raster images. The two previews then show side
by side, and **Compare Diff Visually** in the title bar opens them in
the compare view (or turn on `svgBackdrop.openDiffsVisually`, see below).

### Compare two versions

Each of these opens a compare view, with the older version on the left:

- **From a diff:** when a diff of an image is open (for example after clicking a changed file in
  Source Control, or from the Timeline), click **Compare Diff Visually** (picture icon) in the editor
  title bar. This works with any diff of two SVGs, not only Git. For PNG and the other raster types,
  this needs SVG Backdrop as the diff editor (see above): VS Code's own image diff doesn't tell
  extensions which files it shows. To skip the extra click, turn on
  `svgBackdrop.openDiffsVisually`: every SVG diff then opens straight in the compare view.
- **With HEAD:** right-click an image in the Explorer or in Source Control → **Compare Visually with
  HEAD**, or click the SVG Backdrop icon in the title bar of an SVG Backdrop preview.
- **With an older commit:** in an SVG Backdrop preview, open the **…** menu → **Compare Visually with
  Git Revision…** and pick a commit from the file's history.
- **Two files:** select two images in the Explorer (Ctrl+click) → **Compare Selected Images
  Visually**, or run **SVG Backdrop: Compare Visually with Image File…** from the Command Palette.
  The two can be of different types, for example an SVG and the PNG exported from it.

The compare view shares the background with the previews. In swipe mode, drag the divider; in swipe
and onion-skin modes the slider sets the position or the opacity. The working-tree side updates when
the file is saved.

### Keyboard shortcuts

Click the preview first so it has focus.

| Key                   | Action                                                                 |
|-----------------------|------------------------------------------------------------------------|
| `+` / `-`             | Zoom in / out                                                          |
| `0`                   | Fit to window                                                          |
| `1`                   | Actual size (100%)                                                     |
| `c`                   | Toggle the crosshair (preview)                                         |
| `s` / `w` / `o` / `d` | Side by side / swipe / onion skin / difference (compare view)          |
| `←` / `→`             | Move the swipe divider or change the onion-skin opacity (compare view) |

## Settings

| Setting                           | Default   | Description                                                                                       |
|-----------------------------------|-----------|---------------------------------------------------------------------------------------------------|
| `svgBackdrop.defaultBackground`  | `checker` | Background used until you pick one in the toolbar: `checker`, `white`, `light`, `dark`, `black` or `custom`. |
| `svgBackdrop.customColor`        | `#808080` | Color of the `custom` background, as `#rrggbb`.                                                   |
| `svgBackdrop.openDiffsVisually`  | `false`   | Open diffs of SVG files (Source Control, Timeline, Compare with Selected) in the compare view instead of the diff editor. The diff tab shows briefly, then is replaced. For raster images, only diffs shown in SVG Backdrop previews (`workbench.diffEditorAssociations`). |
| `svgBackdrop.keepTabsLoaded`     | `true`    | Keep previews in background tabs loaded, so switching between SVG tabs is instant, with no blank frame. Each open preview then keeps its webview in memory; turn it off if you keep many SVG tabs open. Applies after reloading the window. |

## Security

SVG files can contain scripts and links to external resources. SVG Backdrop never runs them:

- The SVG (or PNG…) is displayed only as an `<img>` with a `data:` URL. Browsers do not run scripts or load
  external resources for SVGs shown as images.
- The preview has a strict Content Security Policy: no network access, and the only script is the
  extension's own toolbar code.
- Files larger than 20 MB are not opened.

Because of this, SVGs that depend on external images, fonts or scripts are shown without them.
That is intended.

## Known limitations

- Animations made with CSS or SMIL play; animations driven by JavaScript do not.
- External fonts and images referenced by the SVG are not loaded (see Security).
- Sizes given in `%`, `em` or `ex` fall back to the `viewBox`, or to 300 × 150 if there is none.
  Physical units (`pt`, `mm`, `cm`, `in`, `pc`) are converted to pixels at 96 px per inch.
- The crosshair assumes the default `preserveAspectRatio`; with another value its coordinates can be
  off when the size and the `viewBox` have different aspect ratios.

## Development

There is no build step and there are no dependencies: plain JavaScript.

```bash
node --check extension.js && node --check media/preview.js && node --check media/compare.js
npx @vscode/vsce package   # builds svg-backdrop-x.y.z.vsix
```

Press <kbd>F5</kbd> in VS Code to start an Extension Development Host with the test SVGs in `test/`.
To install the packaged extension, run `code --install-extension svg-backdrop-0.0.1.vsix`.

## License

[MIT](LICENSE)
