# Publishing

SVG Backdrop is published the same way as Ferry (`davtax.ferry`): pushing a tag `vX.Y.Z` to
GitHub runs `.github/workflows/release.yml`, which packages the extension, creates a GitHub release
with the `.vsix`, and publishes it to the Marketplace with trusted publishing (`vsce publish --oidc`,
no token stored anywhere). This file is not included in the package (see `.vscodeignore`).

- Publisher: `davtax`
- Extension ID: `davtax.svg-backdrop`
- Repository: <https://github.com/davtax/svg-backdrop>

## One-time setup

1. ~~Create the GitHub repository `davtax/svg-backdrop` and push the code.~~ Done.
   (The name `svg-previewer` and the display name "SVG Previewer" are taken on the Marketplace,
   hence "SVG Backdrop".)
2. Make the extension exist on the Marketplace: build it with `npx @vscode/vsce package` and upload
   `svg-backdrop-0.0.1.vsix` by hand at
   <https://marketplace.visualstudio.com/manage/publishers/davtax> (**New extension → Visual Studio Code**).
3. In the extension's settings on that page, add the GitHub repository `davtax/svg-backdrop` with the
   workflow `release.yml` as a trusted publisher, as was done for Ferry.

## Each release

1. Update `version` in `package.json` and add an entry to `CHANGELOG.md`.
2. Run the manual tests in `test/README.md`, at least `test/security/malicious.svg`.
3. Optionally check the package: `npx @vscode/vsce ls`, `npx @vscode/vsce package`, then install the
   `.vsix` with `code --install-extension svg-backdrop-X.Y.Z.vsix`.
4. Commit, tag and push:

   ```sh
   git commit -am "X.Y.Z"
   git tag vX.Y.Z
   git push && git push --tags
   ```

The workflow refuses to publish if the tag does not match `version` in `package.json`. The extension
appears on the Marketplace a few minutes after the workflow finishes.

## Files used by the Marketplace

| File                | Purpose                                                         |
|---------------------|-----------------------------------------------------------------|
| `README.md`         | The extension's page on the Marketplace and in VS Code.         |
| `CHANGELOG.md`      | The **Changelog** tab.                                          |
| `LICENSE`           | License shown on the page.                                      |
| `images/icon.png`   | Extension icon (PNG, 256 × 256; SVG icons are not accepted).    |
| `images/icon.svg`   | Source of the icon. Not packaged.                               |
| `.vscodeignore`     | Files left out of the `.vsix`.                                  |

The README screenshots (`images/screenshot-*.png`) are rendered from the real webview code with
`images/icon.svg` as the example file. Regenerate them after changing the toolbar or the icon
(needs Node, Microsoft Edge and ImageMagick; run in Git Bash):

```sh
bash tools/screenshots/shoot.sh
```

To regenerate the icon after editing `images/icon.svg`:

```sh
inkscape images/icon.svg --export-type=png --export-filename=images/icon.png -w 256 -h 256
```

## Notes

- `npx` downloads `vsce` into the npm cache, not into the project, so no `node_modules` folder is
  created in OneDrive.
- Images in the README are taken from the GitHub repository (via `repository` in `package.json`), so
  they only show on the Marketplace once the repository is pushed. Screenshots must be PNG; only
  badges from known providers may be SVG.
