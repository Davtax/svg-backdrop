// Builds harness pages that show the real webview (extension.js getHtml / getCompareHtml + media/) with
// icon.svg loaded. Compare scenarios show an edited copy of icon.svg as the older version.
// Used by shoot.sh. Usage: node make-harness.js <extensionDir> <outDir> (outDir holds scenarios.json)
const path = require('path');
const fs = require('fs');
const Module = require('module');
const { pathToFileURL } = require('url');

const [extDir, outDir] = process.argv.slice(2);

// ---- minimal vscode mock, enough for activate() and getHtml() ----
let provider = null;
let stored = {};
const Uri = {
  file: (p) => ({ fsPath: p, path: p }),
  joinPath: (u, ...parts) => ({ fsPath: path.join(u.fsPath, ...parts), path: path.join(u.fsPath, ...parts) }),
};
const vscodeMock = {
  Uri,
  window: {
    registerCustomEditorProvider: (_t, p) => { provider = p; return { dispose() {} }; },
    tabGroups: { all: [], onDidChangeTabs: () => ({ dispose() {} }) }, // for redirectDiffs()
  },
  commands: { registerCommand: () => ({ dispose() {} }) },
  workspace: { getConfiguration: () => ({ get: (_k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) },
  Disposable: class { dispose() {} },
};
const origLoad = Module._load;
Module._load = function (req, ...rest) { return req === 'vscode' ? vscodeMock : origLoad.call(this, req, ...rest); };

const ext = require(path.join(extDir, 'extension.js'));
ext.activate({
  extensionUri: Uri.file(extDir),
  subscriptions: [],
  globalState: { get: () => stored, update: async () => {} },
});
if (!provider) throw new Error('provider not captured');

const webview = {
  cspSource: 'file:',
  asWebviewUri: (u) => pathToFileURL(u.fsPath).href,
};
const svg = fs.readFileSync(path.join(extDir, 'images', 'icon.svg'));
const b64 = svg.toString('base64');
// "Older version" for the compare screenshots: other gradient colors and a shorter handle.
const oldB64 = Buffer.from(svg.toString('utf8')
  .replace('#ffb627', '#7fd1ff').replace('#ff5e3a', '#6c5ce7')
  .replace('y2="96"', 'y2="128"').replace('cy="96"', 'cy="128"')).toString('base64');

// VS Code "Dark Modern" colors used by preview.css.
const theme = `
:root {
  --vscode-font-family: "Segoe UI", system-ui, sans-serif; --vscode-font-size: 13px;
  --vscode-foreground: #cccccc; --vscode-editor-background: #1f1f1f; --vscode-panel-border: #2b2b2b;
  --vscode-focusBorder: #0078d4; --vscode-toolbar-hoverBackground: rgba(90,93,94,.31);
  --vscode-inputOption-activeBackground: rgba(36,137,219,.51); --vscode-inputOption-activeBorder: #2488db;
  --vscode-menu-background: #1f1f1f; --vscode-menu-foreground: #cccccc; --vscode-menu-border: #454545;
  --vscode-menu-selectionBackground: #0078d4; --vscode-menu-selectionForeground: #ffffff;
  --vscode-editorWidget-background: #202020; --vscode-editorWidget-foreground: #cccccc; --vscode-editorWidget-border: #313131;
  --vscode-widget-shadow: rgba(0,0,0,.36); --vscode-contrastBorder: rgba(128,128,128,.5);
  --vscode-button-background: #0078d4; --vscode-button-foreground: #ffffff;
  --vscode-gitDecoration-deletedResourceForeground: #f85149; --vscode-gitDecoration-addedResourceForeground: #2ea043;
}
/* Fixed page size: headless Edge changes the viewport while capturing, which would move the layout. */
html, body { width: 880px !important; height: 560px !important; }
.vs-tabs { display: flex; flex: none; height: 35px; background: #181818; border-bottom: 1px solid #2b2b2b; font: 13px "Segoe UI", sans-serif; }
.vs-tab { display: flex; align-items: center; gap: 6px; padding: 0 14px; color: #fff; background: #1f1f1f; border-top: 1px solid #0078d4; border-right: 1px solid #2b2b2b; }
.vs-tab i { width: 14px; height: 14px; border-radius: 2px; background: #ffb13b; display: inline-block; }
.vs-tab b { font-weight: normal; color: #9d9d9d; margin-left: 6px; }`;

/** scenario: { name, bg, color, saved, mouse: [x, y] in SVG user units, menu, compare: true } */
function page(s) {
  stored = { bg: s.bg, color: s.color || '#808080' };
  const media = Uri.file(path.join(extDir, 'media'));
  // The preview gets the SVG in its HTML, as in VS Code; the compare view gets both versions as messages.
  let html = s.compare
    ? provider.getCompareHtml(webview, media)
    : provider.getHtml(webview, media, { data: b64, mime: 'image/svg+xml', w: 256, h: 256 }, 1);
  const tab = s.compare ? 'icon.svg (HEAD ↔ Working Tree)' : 'icon.svg';
  html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''); // harness only: allow the stub script
  html = html.replace('</head>', `<style>${theme}</style></head>`);
  html = html.replace(/(<body[^>]*>)/, `$1<div class="vs-tabs"><div class="vs-tab"><i></i>${tab}<b>×</b></div></div>`);
  const stub = `<script>
    window.acquireVsCodeApi = () => ({ getState: () => (${JSON.stringify(s.saved || {})}), setState() {}, postMessage(m) {
      if (m.type === 'ready') setTimeout(() => {
        ${s.compare ? `window.postMessage({ type: 'side', side: 'left', label: 'HEAD', data: ${JSON.stringify(oldB64)}, w: 256, h: 256 }, '*');
        window.postMessage({ type: 'side', side: 'right', label: 'Working Tree', data: ${JSON.stringify(b64)}, w: 256, h: 256 }, '*');`
        : `if (!m.v) window.postMessage({ type: 'update', data: ${JSON.stringify(b64)}, w: 256, h: 256 }, '*');`}
        setTimeout(() => {
          ${s.mouse ? `const aim = () => requestAnimationFrame(() => { const r = document.getElementById('img').getBoundingClientRect(), k = r.width / 256;
            document.getElementById('stage').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.left + ${s.mouse[0]} * k, clientY: r.top + ${s.mouse[1]} * k })); });
          aim(); window.addEventListener('resize', () => setTimeout(aim, 50)); // keep the cursor on the same SVG point` : ''}
          ${s.menu ? `document.getElementById('zoomLabel').click();` : ''}
        }, 800); // after headless Edge has settled the viewport size
      }, 50);
    } });
  </script>`;
  html = html.replace(/(<script nonce)/, `${stub}$1`);
  fs.writeFileSync(path.join(outDir, s.name + '.html'), html);
}

const scenarios = JSON.parse(fs.readFileSync(path.join(outDir, 'scenarios.json'), 'utf8'));
scenarios.forEach(page);
console.log('wrote', scenarios.map((s) => s.name).join(', '));
