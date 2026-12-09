<p align="center">
  <img src="images/icon.png" width="128" alt="SVG Backdrop logo">
</p>

<h1 align="center">SVG Backdrop</h1>

<p align="center">
  <b>See what an SVG really looks like, on the background you need.</b><br>
  Checkerboard, light, dark or any color, with zoom and a crosshair, without opening the source code.
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=davtax.svg-backdrop"><img src="https://vsmarketplacebadges.dev/version/davtax.svg-backdrop.svg?label=Marketplace&color=1A86D6" alt="Marketplace version"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=davtax.svg-backdrop"><img src="https://vsmarketplacebadges.dev/installs-short/davtax.svg-backdrop.svg?label=installs&color=1A86D6" alt="Installs"></a>
  <img src="https://img.shields.io/badge/license-MIT-FFB547" alt="MIT license">
</p>

![The extension's own logo in SVG Backdrop, on the checkerboard background with the crosshair showing SVG coordinates](images/screenshot-crosshair.png)

SVG Backdrop is a viewer for `.svg` files inside VS Code. White icons vanish on a white page and
black ones on a dark theme; here you switch the background with one click and check transparency,
size and alignment.

## Features

- **Switchable background:** checkerboard, white, light gray, dark gray, black or any custom color.
  Your last pick is remembered and shared by all open previews.
- **Zoom:** a zoom menu with preset levels, *Fit to window* and *Actual size*. Ctrl + mouse wheel
  zooms around the cursor.
- **Pan:** drag the image with the mouse.
- **Crosshair:** a cross that follows the mouse and shows the position in SVG user units, for checking
  alignment.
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

## Usage

1. Right-click an `.svg` file in the Explorer and choose **Open With… → SVG Backdrop**.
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

To edit the source of an SVG later, use **Reopen Editor With… → Text Editor**.

### Keyboard shortcuts

Click the preview first so it has focus.

| Key       | Action                 |
|-----------|------------------------|
| `+` / `-` | Zoom in / out          |
| `0`       | Fit to window          |
| `1`       | Actual size (100%)     |
| `c`       | Toggle the crosshair   |

## Settings

| Setting                           | Default   | Description                                                                                       |
|-----------------------------------|-----------|---------------------------------------------------------------------------------------------------|
| `svgBackdrop.defaultBackground`  | `checker` | Background used until you pick one in the toolbar: `checker`, `white`, `light`, `dark`, `black` or `custom`. |
| `svgBackdrop.customColor`        | `#808080` | Color of the `custom` background, as `#rrggbb`.                                                   |

## Security

SVG files can contain scripts and links to external resources. SVG Backdrop never runs them:

- The SVG is displayed only as an `<img>` with a `data:` URL. Browsers do not run scripts or load
  external resources for SVGs shown as images.
- The preview has a strict Content Security Policy: no network access, and the only script is the
  extension's own toolbar code.
- Files larger than 20 MB are not opened.

Because of this, SVGs that depend on external images, fonts or scripts are shown without them.
That is intended.

## Known limitations

- Animations made with CSS or SMIL play; animations driven by JavaScript do not.
- External fonts and images referenced by the SVG are not loaded (see Security).
- Sizes given in `%` or physical units such as `mm` fall back to the `viewBox`, or to 300 × 150 if there
  is none.

## Development

There is no build step and there are no dependencies: plain JavaScript.

```bash
node --check extension.js && node --check media/preview.js
npx @vscode/vsce package   # builds svg-backdrop-x.y.z.vsix
```

Press <kbd>F5</kbd> in VS Code to start an Extension Development Host with the test SVGs in `test/`.
To install the packaged extension, run `code --install-extension svg-backdrop-0.0.1.vsix`.

## License

[MIT](LICENSE)
