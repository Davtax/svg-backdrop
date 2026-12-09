// @ts-check
'use strict';

const vscode = require('vscode');
const crypto = require('crypto');

const VIEW_TYPE = 'svgPreviewer.preview';
const MAX_BYTES = 20 * 1024 * 1024;
const BACKGROUNDS = ['checker', 'white', 'light', 'dark', 'black', 'custom'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const BG_KEY = 'svgPreviewer.background';

/** @param {vscode.ExtensionContext} context */
function activate(context) {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(VIEW_TYPE, new SvgPreviewProvider(context), {
      webviewOptions: { retainContextWhenHidden: false },
      supportsMultipleEditorsPerDocument: true,
    })
  );
}

/** @implements {vscode.CustomReadonlyEditorProvider} */
class SvgPreviewProvider {
  /** @param {vscode.ExtensionContext} context */
  constructor(context) {
    this.context = context;
    /** @type {Set<vscode.WebviewPanel>} */
    this.panels = new Set();
  }

  /**
   * The background the user picked last (kept across tabs and sessions),
   * otherwise the one from the settings. Always checked before use.
   * @returns {{ bg: string, color: string }}
   */
  getBackground() {
    const cfg = vscode.workspace.getConfiguration('svgPreviewer');
    /** @type {{ bg?: unknown, color?: unknown }} */
    const stored = this.context.globalState.get(BG_KEY) || {};
    let bg = typeof stored.bg === 'string' ? stored.bg : cfg.get('defaultBackground', 'checker');
    if (!BACKGROUNDS.includes(bg)) bg = 'checker';
    let color = typeof stored.color === 'string' ? stored.color : cfg.get('customColor', '#808080');
    if (!HEX.test(color)) color = '#808080';
    return { bg, color };
  }

  /** @param {vscode.Uri} uri */
  openCustomDocument(uri) {
    return { uri, dispose() {} };
  }

  /**
   * @param {{ uri: vscode.Uri }} document
   * @param {vscode.WebviewPanel} panel
   */
  async resolveCustomEditor(document, panel) {
    const mediaRoot = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    const webview = panel.webview;

    // Scripts are needed only for our own toolbar. The SVG itself is never
    // loaded as a document: the webview gets its bytes and shows them as an <img>.
    webview.options = { enableScripts: true, localResourceRoots: [mediaRoot] };
    webview.html = this.getHtml(webview, mediaRoot);

    const send = async () => {
      try {
        const stat = await vscode.workspace.fs.stat(document.uri);
        if (stat.size > MAX_BYTES) {
          webview.postMessage({ type: 'error', message: 'File too large to preview.' });
          return;
        }
        const bytes = await vscode.workspace.fs.readFile(document.uri);
        const buf = Buffer.from(bytes);
        const size = svgSize(buf.toString('utf8', 0, Math.min(buf.length, 64 * 1024)));
        webview.postMessage({ type: 'update', data: buf.toString('base64'), w: size.w, h: size.h });
      } catch (err) {
        webview.postMessage({ type: 'error', message: 'Could not read file.' });
      }
    };

    /** @type {vscode.Disposable[]} */
    const disposables = [];

    disposables.push(
      webview.onDidReceiveMessage((msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ready') send();
        else if (msg.type === 'background' && BACKGROUNDS.includes(msg.bg) && HEX.test(msg.color)) {
          const pick = { bg: String(msg.bg), color: String(msg.color) };
          this.context.globalState.update(BG_KEY, pick);
          // Other open previews switch too.
          for (const p of this.panels) {
            if (p !== panel) p.webview.postMessage({ type: 'background', ...pick });
          }
        }
      })
    );

    // Reload when the file changes on disk.
    const folder = vscode.Uri.joinPath(document.uri, '..');
    const name = document.uri.path.split('/').pop() || '';
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, name));
    disposables.push(watcher, watcher.onDidChange(send), watcher.onDidCreate(send));
    disposables.push(
      watcher.onDidDelete(() => webview.postMessage({ type: 'error', message: 'File was deleted.' }))
    );

    this.panels.add(panel);
    panel.onDidDispose(() => {
      this.panels.delete(panel);
      disposables.forEach((d) => d.dispose());
    });
  }

  /**
   * @param {vscode.Webview} webview
   * @param {vscode.Uri} mediaRoot
   */
  getHtml(webview, mediaRoot) {
    const nonce = crypto.randomBytes(16).toString('base64');
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'preview.js'));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'preview.css'));

    const { bg, color } = this.getBackground();

    // img-src only allows data: (the SVG we create) and blob:. Nothing else
    // can be fetched, and only our nonce'd script runs.
    const csp = [
      "default-src 'none'",
      'img-src data: blob:',
      `style-src ${webview.cspSource}`,
      `script-src 'nonce-${nonce}'`,
    ].join('; ');

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${styleUri}">
<title>SVG Preview</title>
</head>
<body data-bg="${bg}" data-color="${color}">
<div class="toolbar" role="toolbar" aria-label="Preview controls">
  <div class="group" role="group" aria-label="Background">
    <button class="swatch sw-checker" data-set="checker" title="Checkerboard"></button>
    <button class="swatch sw-white" data-set="white" title="White"></button>
    <button class="swatch sw-light" data-set="light" title="Light gray"></button>
    <button class="swatch sw-dark" data-set="dark" title="Dark gray"></button>
    <button class="swatch sw-black" data-set="black" title="Black"></button>
    <label class="swatch sw-custom" title="Custom color"><input type="color" id="color" aria-label="Custom color"></label>
  </div>
  <span class="sep"></span>
  <div class="zoom-wrap">
    <button id="zoomLabel" class="zoom-label" title="Choose zoom. Ctrl+wheel or +/- to zoom" aria-haspopup="menu" aria-expanded="false">100%</button>
    <div id="zoomMenu" class="zoom-menu" role="menu" hidden>
      <button role="menuitem" data-zoom="0.25">25%</button>
      <button role="menuitem" data-zoom="0.5">50%</button>
      <button role="menuitem" data-zoom="1">100%</button>
      <button role="menuitem" data-zoom="2">200%</button>
    </div>
  </div>
  <button id="fit" class="icon" title="Fit to window (0)" aria-label="Fit to window">
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="5" y="5" width="6" height="6" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>
  </button>
  <button id="actual" class="icon" title="Actual size (1)" aria-label="Actual size">
    <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M4 5h3M4 5v3M12 11H9M12 11V8" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>
  </button>
  <button id="cross" class="icon" title="Crosshair for checking alignment (C)" aria-label="Crosshair">
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1v14M1 8h14" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>
  </button>
</div>
<div class="stage" id="stage">
  <div class="canvas" id="canvas"><img id="img" alt="SVG preview" draggable="false"></div>
  <p id="msg" hidden></p>
</div>
<div class="crosshair" id="crosshair" hidden>
  <div class="ch-h" id="chH"></div><div class="ch-v" id="chV"></div><div class="ch-label" id="chLabel"></div>
</div>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}

/**
 * Intrinsic size of an SVG, from the root element's width/height (px or
 * unitless) or else its viewBox. Only numbers leave this function.
 * @param {string} text
 * @returns {{ w: number, h: number }}
 */
function svgSize(text) {
  const fallback = { w: 300, h: 150 };
  const tag = /<svg\b[^>]*>/i.exec(text);
  if (!tag) return fallback;
  /** @param {string} name */
  const attr = (name) => {
    const m = new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag[0]);
    return m ? m[1].trim() : null;
  };
  /** @param {string | null} v */
  const len = (v) => {
    const m = v && /^([0-9]*\.?[0-9]+)\s*(px)?$/i.exec(v);
    return m ? parseFloat(m[1]) : NaN;
  };
  /** @param {number} n */
  const ok = (n) => Number.isFinite(n) && n > 0 && n < 1e6;

  let w = len(attr('width'));
  let h = len(attr('height'));
  const vb = (attr('viewBox') || '').split(/[\s,]+/).map(Number);
  if (vb.length === 4 && ok(vb[2]) && ok(vb[3])) {
    const ratio = vb[2] / vb[3];
    if (!ok(w) && ok(h)) w = h * ratio;
    else if (ok(w) && !ok(h)) h = w / ratio;
    else if (!ok(w) && !ok(h)) { w = vb[2]; h = vb[3]; }
  }
  return ok(w) && ok(h) ? { w, h } : fallback;
}

function deactivate() {}

module.exports = { activate, deactivate };
