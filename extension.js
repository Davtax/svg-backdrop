// @ts-check
'use strict';

const vscode = require('vscode');
const crypto = require('crypto');

const VIEW_TYPE = 'svgBackdrop.preview';
const MAX_BYTES = 20 * 1024 * 1024;
const BACKGROUNDS = ['checker', 'white', 'light', 'dark', 'black', 'custom'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const B64 = /^[A-Za-z0-9+/=]*$/;
const BG_KEY = 'svgBackdrop.background';
const COMPARE_TYPE = 'svgBackdrop.compare';
const SVG_MIME = 'image/svg+xml';
/**
 * Image types the preview opens, by file extension. Raster images are shown the
 * same way as SVGs (an <img> with a data: URL), so the same protections apply.
 * Keep in step with the selectors and menu conditions in package.json.
 */
const MIME_TYPES = /** @type {Record<string, string>} */ ({
  svg: SVG_MIME,
  png: 'image/png',
  apng: 'image/apng',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
});
const MIMES = Object.values(MIME_TYPES);

/** @typedef {{ uri: vscode.Uri, label: string }} Side */

/** @param {vscode.ExtensionContext} context */
function activate(context) {
  const provider = new SvgPreviewProvider(context);
  /**
   * @param {string} id
   * @param {(...args: any[]) => any} fn
   */
  const command = (id, fn) => vscode.commands.registerCommand(id, fn);
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(VIEW_TYPE, provider, {
      // Read once: VS Code takes this option only when the provider is registered.
      webviewOptions: { retainContextWhenHidden: keepTabsLoaded() },
      supportsMultipleEditorsPerDocument: true,
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration('svgBackdrop.keepTabsLoaded')) return;
      vscode.window
        .showInformationMessage('Reload the window to apply the SVG Backdrop setting "Keep Tabs Loaded".', 'Reload Window')
        .then((pick) => pick && vscode.commands.executeCommand('workbench.action.reloadWindow'));
    }),
    command('svgBackdrop.compareDiff', (arg) => compareDiff(provider, arg)),
    command('svgBackdrop.compareWithHead', (arg) => compareWithGit(provider, arg, false)),
    command('svgBackdrop.compareWithRevision', (arg) => compareWithGit(provider, arg, true)),
    command('svgBackdrop.compareSelected', (arg, all) => compareFiles(provider, arg, all)),
    command('svgBackdrop.compareWithFile', (arg) => compareFiles(provider, arg)),
    ...redirectDiffs(provider)
  );
}

/**
 * Whether previews in background tabs stay loaded. A webview that isn't kept is
 * destroyed when its tab is hidden and rebuilt when shown, and the editor is
 * blank while VS Code builds it: switching between SVG tabs then blinks. VS
 * Code's own image preview is part of the workbench and has no such step.
 * Keeping them costs memory per open preview, so it can be turned off.
 */
const keepTabsLoaded = () => vscode.workspace.getConfiguration('svgBackdrop').get('keepTabsLoaded', true) !== false;

// ---- compare commands ------------------------------------------------------

/** MIME type of a file we can show, from its extension, or undefined. @param {vscode.Uri} uri */
const mimeOf = (uri) => {
  const m = /\.([a-z0-9]+)$/i.exec(uri.path);
  const ext = m ? m[1].toLowerCase() : '';
  return Object.prototype.hasOwnProperty.call(MIME_TYPES, ext) ? MIME_TYPES[ext] : undefined;
};
/** @param {vscode.Uri} uri */
const isImage = (uri) => mimeOf(uri) !== undefined;
/** @param {vscode.Uri} uri */
const baseName = (uri) => uri.path.split('/').pop() || '';

/** The file a command was run on: its argument, else the active tab. @param {any} arg */
function targetUri(arg) {
  if (arg instanceof vscode.Uri) return arg;
  if (arg && arg.resourceUri instanceof vscode.Uri) return arg.resourceUri; // Source Control row
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText) return input.uri;
  if (input instanceof vscode.TabInputTextDiff) return input.modified;
  return undefined;
}

/**
 * Short name for a version: the Git ref of a git: URI, otherwise `fallback`.
 * @param {vscode.Uri} uri
 * @param {string} fallback
 */
function versionLabel(uri, fallback) {
  if (uri.scheme !== 'git') return fallback;
  let ref = '';
  try {
    const q = JSON.parse(uri.query);
    if (q && typeof q.ref === 'string') ref = q.ref;
  } catch {
    return 'Git';
  }
  if (ref === '' || ref === '~') return 'Index';
  if (/^[0-9a-f]{40}$/i.test(ref)) return ref.slice(0, 7);
  return ref;
}

/**
 * The diff in the active tab (Git changes, Timeline, Compare Selected…), shown visually.
 * @param {SvgPreviewProvider} provider
 * @param {any} arg
 */
function compareDiff(provider, arg) {
  const group = vscode.window.tabGroups.activeTabGroup;
  const pair = diffPair(provider, group, arg);
  if (!pair) {
    vscode.window.showInformationMessage('Open a diff of an image first, for example from Source Control.');
    return;
  }
  showVisually(provider, pair);
}

/**
 * Opens the compare view for the two sides of a diff.
 * @param {SvgPreviewProvider} provider
 * @param {{ original: vscode.Uri, modified: vscode.Uri }} pair
 */
function showVisually(provider, { original, modified }) {
  const git = original.scheme === 'git' || modified.scheme === 'git';
  /** @param {vscode.Uri} u */
  const plain = (u) => (git ? 'Working Tree' : vscode.workspace.asRelativePath(u));
  provider.openCompare(
    { uri: original, label: versionLabel(original, plain(original)) },
    { uri: modified, label: versionLabel(modified, plain(modified)) }
  );
}

/**
 * The two sides of the diff in a group's active tab.
 * A diff of text editors is a `TabInputTextDiff`. When SVGs open in our preview
 * (via `workbench.editorAssociations`), VS Code shows the diff as two previews side
 * by side and the API only reports an unknown tab input; the two sides are then the
 * two visible previews in that group. Which one is the modified (right) side: the
 * URI the editor title passes as `arg`, else the non-git: one of a Git diff, else
 * the tab label "original ↔ modified", else the one opened second.
 * @param {SvgPreviewProvider} provider
 * @param {vscode.TabGroup} group
 * @param {any} [arg]
 * @returns {{ original: vscode.Uri, modified: vscode.Uri } | undefined}
 */
function diffPair(provider, group, arg) {
  const tab = group.activeTab;
  const input = tab?.input;
  if (input instanceof vscode.TabInputTextDiff) return { original: input.original, modified: input.modified };
  if (!tab || input !== undefined) return undefined; // a normal (non-diff) tab
  const uris = provider.visiblePreviews(group.viewColumn);
  if (uris.length !== 2) return undefined;
  let modIndex = 1;
  const given = arg instanceof vscode.Uri ? arg.toString() : '';
  const gitIndex = uris.findIndex((u) => u.scheme === 'git');
  if (given && uris[0].toString() === given && uris[1].toString() !== given) modIndex = 0;
  else if (!given && gitIndex !== -1 && uris[1 - gitIndex].scheme !== 'git') modIndex = 1 - gitIndex;
  else if (!given) {
    const parts = tab.label.split(' ↔ ');
    if (parts.length === 2 && parts[1] === baseName(uris[0]) && parts[0] !== baseName(uris[0])) modIndex = 0;
  }
  return { original: uris[1 - modIndex], modified: uris[modIndex] };
}

/**
 * With `svgBackdrop.openDiffsVisually` on, a diff of an SVG (clicked in Source
 * Control, Timeline, "Compare with Selected"…) is replaced by the compare view.
 * VS Code has no API for an extension to provide a diff editor, so the diff tab is
 * opened as usual, then closed. Text diffs are recognised at once; a diff shown as
 * two of our previews only once both previews are visible, so the check also runs
 * when a preview appears.
 * @param {SvgPreviewProvider} provider
 * @returns {vscode.Disposable[]}
 */
function redirectDiffs(provider) {
  /** Tabs already being replaced, so a burst of events handles each once. */
  const replacing = new WeakSet();
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  const enabled = () => vscode.workspace.getConfiguration('svgBackdrop').get('openDiffsVisually', false);
  const check = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!enabled()) return;
      for (const group of vscode.window.tabGroups.all) {
        const tab = group.activeTab;
        if (!tab || replacing.has(tab)) continue;
        const pair = diffPair(provider, group);
        if (!pair || !isImage(pair.original) || !isImage(pair.modified)) continue;
        replacing.add(tab);
        showVisually(provider, pair);
        vscode.window.tabGroups.close(tab).then(undefined, () => undefined);
      }
    }, 50);
  };
  provider.onPreviewShown = check;
  return [
    vscode.window.tabGroups.onDidChangeTabs(check),
    { dispose: () => clearTimeout(timer) },
  ];
}

/** The built-in Git extension's API, or undefined if Git is disabled. */
async function gitApi() {
  const ext = vscode.extensions.getExtension('vscode.git');
  if (!ext) return undefined;
  try {
    const exports = ext.isActive ? ext.exports : await ext.activate();
    return exports && exports.enabled ? exports.getAPI(1) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Compare the working file with HEAD, or with a revision picked from its history.
 * @param {SvgPreviewProvider} provider
 * @param {any} arg
 * @param {boolean} pick
 */
async function compareWithGit(provider, arg, pick) {
  const uri = targetUri(arg);
  if (!uri || !isImage(uri)) {
    vscode.window.showInformationMessage('Select or open an image file first.');
    return;
  }
  const git = await gitApi();
  const repo = git && git.getRepository(uri);
  if (!repo) {
    vscode.window.showInformationMessage(`${baseName(uri)} is not in an open Git repository.`);
    return;
  }
  let ref = 'HEAD';
  let label = 'HEAD';
  if (pick) {
    /** @type {any[]} */
    let commits = [];
    try {
      commits = await repo.log({ maxEntries: 200, path: uri.fsPath });
    } catch {
      // No commits yet, or Git failed: the list stays empty.
    }
    if (!commits.length) {
      vscode.window.showInformationMessage(`No Git history for ${baseName(uri)}.`);
      return;
    }
    const choice = await vscode.window.showQuickPick(
      commits.map((c) => ({
        label: `$(git-commit) ${String(c.hash).slice(0, 7)}`,
        description: String(c.message || '').split('\n')[0],
        detail: [c.authorName, c.authorDate ? new Date(c.authorDate).toLocaleString() : '']
          .filter(Boolean)
          .join(', '),
        hash: String(c.hash),
      })),
      { title: `Compare ${baseName(uri)} with…`, placeHolder: 'Pick a commit', matchOnDescription: true }
    );
    if (!choice) return;
    ref = choice.hash;
    label = choice.hash.slice(0, 7);
  }
  provider.openCompare({ uri: git.toGitUri(uri, ref), label }, { uri, label: 'Working Tree' });
}

/**
 * Compare two image files: the two selected in the Explorer, or one and a file picked in a dialog.
 * @param {SvgPreviewProvider} provider
 * @param {any} arg
 * @param {any} [all]
 */
async function compareFiles(provider, arg, all) {
  /** @type {vscode.Uri[]} */
  let uris = Array.isArray(all) ? all.filter((u) => u instanceof vscode.Uri) : [];
  if (uris.length !== 2) {
    const first = targetUri(arg);
    if (!first) {
      vscode.window.showInformationMessage('Select or open an image file first.');
      return;
    }
    const picked = await vscode.window.showOpenDialog({
      title: `Compare ${baseName(first)} with…`,
      defaultUri: vscode.Uri.joinPath(first, '..'),
      filters: { Images: Object.keys(MIME_TYPES) },
      canSelectMany: false,
    });
    if (!picked || !picked[0]) return;
    uris = [first, picked[0]];
  }
  if (!uris.every(isImage)) {
    vscode.window.showInformationMessage('Both files must be images (SVG, PNG, GIF, WebP, AVIF, ICO or BMP).');
    return;
  }
  /** @param {vscode.Uri} u */
  const side = (u) => ({ uri: u, label: vscode.workspace.asRelativePath(u) });
  provider.openCompare(side(uris[0]), side(uris[1]));
}

// ---- file access -------------------------------------------------------------

/**
 * Reads an image for the webview: base64 bytes and MIME type, plus for an SVG its
 * intrinsic size (and viewBox), or an error text. A raster image has no w/h here:
 * the webview takes its pixel size from the decoded image, which is reliable for
 * raster formats (unlike SVG, see svgSize()).
 * @param {vscode.Uri} uri
 * @returns {Promise<{ data: string, mime: string, w?: number, h?: number, vb?: number[] } | { error: string }>}
 */
async function readImage(uri) {
  const mime = mimeOf(uri);
  if (!mime) return { error: 'Not a supported image type.' };
  const tooLarge = { error: 'File too large to preview.' };
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    if (stat.size > MAX_BYTES) return tooLarge;
    const buf = Buffer.from(await vscode.workspace.fs.readFile(uri));
    if (buf.length > MAX_BYTES) return tooLarge;
    // Git returns an empty file for a path that doesn't exist in that version.
    if (uri.scheme === 'git' && buf.length === 0) return { error: 'Not in this version.' };
    if (mime !== SVG_MIME) return { data: buf.toString('base64'), mime };
    const size = svgSize(buf.toString('utf8', 0, Math.min(buf.length, 64 * 1024)));
    return { data: buf.toString('base64'), mime, w: size.w, h: size.h, vb: size.vb };
  } catch (err) {
    if (uri.scheme === 'git') return { error: 'Not in this version.' };
    if (err instanceof vscode.FileSystemError && err.code === 'FileNotFound') return { error: 'File not found.' };
    return { error: 'Could not read file.' };
  }
}

/**
 * Reads a file once and keeps the result until `invalidate()`. With
 * retainContextWhenHidden off, switching back to a tab rebuilds the webview;
 * the file needn't be read again for that.
 * @param {vscode.Uri} uri
 */
function cachedRead(uri) {
  /** @type {ReturnType<typeof readImage> | undefined} */
  let pending;
  return {
    get: () => (pending ??= readImage(uri)),
    invalidate() {
      pending = undefined;
    },
  };
}

/**
 * Calls `onChange` when the file changes, is created or is deleted. A save often
 * fires several events in a row (some editors save by deleting and re-creating the
 * file), so they are merged into one call: the file is read once it has settled,
 * and an atomic save never shows "File not found" in between. Read-only file
 * systems (such as a Git revision) never change, so they aren't watched.
 * @param {vscode.Uri} uri
 * @param {() => void} onChange
 * @returns {vscode.Disposable[]}
 */
function watchFile(uri, onChange) {
  if (vscode.workspace.fs.isWritableFileSystem(uri.scheme) === false) return [];
  try {
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(onChange, 50);
    };
    const folder = vscode.Uri.joinPath(uri, '..');
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, baseName(uri)));
    return [
      watcher,
      watcher.onDidChange(changed),
      watcher.onDidCreate(changed),
      watcher.onDidDelete(changed),
      { dispose: () => clearTimeout(timer) },
    ];
  } catch {
    return [];
  }
}

/** @implements {vscode.CustomReadonlyEditorProvider} */
class SvgPreviewProvider {
  /** @param {vscode.ExtensionContext} context */
  constructor(context) {
    this.context = context;
    /** @type {Set<vscode.WebviewPanel>} */
    this.panels = new Set();
    /** Preview panels (not compare panels) and the file each shows. @type {Map<vscode.WebviewPanel, vscode.Uri>} */
    this.previews = new Map();
    /** Called when a preview is created or becomes visible. */
    this.onPreviewShown = () => {};
    /** Previews stay loaded while hidden (as registered in activate()). */
    this.retain = keepTabsLoaded();
    /**
     * For panels that aren't kept loaded while hidden: sets the HTML again, with the
     * current background. Such a hidden webview gets no messages, so a background
     * picked meanwhile must be in the HTML it is rebuilt from.
     * @type {Map<vscode.WebviewPanel, () => void>}
     */
    this.rebuild = new Map();
  }

  /**
   * Files of the previews visible in an editor group, in the order they were opened.
   * @param {vscode.ViewColumn | undefined} column
   */
  visiblePreviews(column) {
    return [...this.previews].filter(([p]) => p.visible && p.viewColumn === column).map(([, uri]) => uri);
  }

  /**
   * The background the user picked last (kept across tabs and sessions),
   * otherwise the one from the settings. Always checked before use.
   * @returns {{ bg: string, color: string }}
   */
  getBackground() {
    const cfg = vscode.workspace.getConfiguration('svgBackdrop');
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

    // Scripts are needed only for our own toolbar. The image itself is never
    // loaded as a document: the webview gets its bytes and shows them as an <img>.
    webview.options = { enableScripts: true, localResourceRoots: [mediaRoot] };

    // The file goes into the HTML itself, as the <img> data URL, so the image is there
    // from the first frame, without a round trip to the extension host. This matters
    // whenever VS Code builds the webview from this HTML: when the preview opens, and
    // each time its tab is shown again if previews aren't kept loaded (keepTabsLoaded).
    let closed = false;
    const closing = panel.onDidDispose(() => (closed = true));
    let content = await readImage(document.uri);
    closing.dispose();
    if (closed) return;
    /** Number of the latest read; the webview reports which one it shows. */
    let version = 1;
    /**
     * The file changed while the webview was running: it got the new file as a
     * message, so the HTML still has the old one. If the webview isn't kept while
     * hidden, the HTML is renewed once the tab is hidden, where setting it causes no
     * reload on screen. A kept webview gets every change as a message; should VS
     * Code still rebuild it from old HTML, it reports the old version when ready.
     */
    let stale = false;
    const setHtml = () => {
      webview.html = this.getHtml(webview, mediaRoot, content, version);
      stale = false;
    };
    setHtml();

    const send = () => {
      if ('error' in content) webview.postMessage({ type: 'error', message: content.error, v: version });
      else webview.postMessage({ type: 'update', v: version, ...content });
    };

    /** @type {vscode.Disposable[]} */
    const disposables = [];
    let disposed = false;
    let reads = 0;

    disposables.push(
      webview.onDidReceiveMessage((msg) => {
        if (!msg || typeof msg !== 'object') return;
        // An error is never put in the HTML, and a webview rebuilt from stale HTML needs the newer file.
        if (msg.type === 'ready') {
          if (msg.v !== version || 'error' in content) send();
        } else this.onBackground(panel, msg);
      }),
      // Reload when the file changes on disk.
      ...watchFile(document.uri, async () => {
        const id = ++reads;
        const next = await readImage(document.uri);
        if (disposed || id !== reads) return;
        content = next;
        version++;
        if (panel.visible || this.retain) {
          send();
          stale = true;
        } else setHtml();
      })
    );

    this.previews.set(panel, document.uri);
    if (!this.retain) this.rebuild.set(panel, setHtml);
    disposables.push(
      {
        dispose: () => {
          disposed = true;
          this.previews.delete(panel);
        },
      },
      panel.onDidChangeViewState(() => {
        if (panel.visible) this.onPreviewShown();
        else if (stale && !this.retain) setHtml();
      })
    );
    this.onPreviewShown();
    this.track(panel, disposables);
  }

  /**
   * A background picked in one preview: checked, remembered, and passed on to
   * the other open previews and compare views.
   * @param {vscode.WebviewPanel} panel
   * @param {any} msg
   */
  onBackground(panel, msg) {
    if (msg.type !== 'background' || !BACKGROUNDS.includes(msg.bg) || !HEX.test(msg.color)) return;
    const pick = { bg: String(msg.bg), color: String(msg.color) };
    this.context.globalState.update(BG_KEY, pick);
    for (const p of this.panels) {
      if (p === panel) continue;
      const rebuild = this.rebuild.get(p);
      // A hidden webview that isn't kept gets no messages; it's rebuilt from its HTML when shown.
      if (!p.visible && rebuild) rebuild();
      else p.webview.postMessage({ type: 'background', ...pick });
    }
  }

  /**
   * @param {vscode.WebviewPanel} panel
   * @param {vscode.Disposable[]} disposables freed when the panel closes
   */
  track(panel, disposables) {
    this.panels.add(panel);
    panel.onDidDispose(() => {
      this.panels.delete(panel);
      this.rebuild.delete(panel);
      disposables.forEach((d) => d.dispose());
    });
  }

  /**
   * Opens a compare view: `left` is the older version, `right` the newer one.
   * Both are shown as <img> data URLs, exactly like the preview.
   * @param {Side} left
   * @param {Side} right
   */
  openCompare(left, right) {
    const mediaRoot = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    const nl = baseName(left.uri);
    const nr = baseName(right.uri);
    const title =
      nl === nr ? `${nr} (${left.label} ↔ ${right.label})` : `${nl} ↔ ${nr}`;
    const retain = keepTabsLoaded();
    const panel = vscode.window.createWebviewPanel(COMPARE_TYPE, title, vscode.ViewColumn.Active, {
      enableScripts: true,
      localResourceRoots: [mediaRoot],
      retainContextWhenHidden: retain,
    });
    panel.iconPath = vscode.Uri.joinPath(this.context.extensionUri, 'images', 'icon.png');
    const webview = panel.webview;
    const files = { left: cachedRead(left.uri), right: cachedRead(right.uri) };
    files.left.get();
    files.right.get();
    webview.html = this.getCompareHtml(webview, mediaRoot);
    if (!retain) this.rebuild.set(panel, () => (webview.html = this.getCompareHtml(webview, mediaRoot)));

    /** @param {'left' | 'right'} name @param {Side} side */
    const send = async (name, side) => {
      const r = await files[name].get();
      webview.postMessage({ type: 'side', side: name, label: side.label, ...r });
    };
    const sendLeft = () => send('left', left);
    const sendRight = () => send('right', right);
    const reloadLeft = () => {
      files.left.invalidate();
      sendLeft();
    };
    const reloadRight = () => {
      files.right.invalidate();
      sendRight();
    };

    /** @type {vscode.Disposable[]} */
    const disposables = [
      webview.onDidReceiveMessage((msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ready') {
          sendLeft();
          sendRight();
        } else this.onBackground(panel, msg);
      }),
      ...watchFile(left.uri, reloadLeft),
      ...watchFile(right.uri, reloadRight),
    ];
    this.track(panel, disposables);
  }

  /**
   * The preview page. With `content`, the image is already in it as the <img> data
   * URL (checked base64, MIME type from our own list) and, for an SVG, its size as
   * data-* numbers, so it shows without waiting for a message. Errors are never put
   * in the HTML: they are sent as a message and set with textContent.
   * @param {vscode.Webview} webview
   * @param {vscode.Uri} mediaRoot
   * @param {Awaited<ReturnType<typeof readImage>>} [content]
   * @param {number} [version] number of the read in `content`, reported back by the webview
   */
  getHtml(webview, mediaRoot, content, version = 0) {
    const nonce = crypto.randomBytes(16).toString('base64');
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'preview.js'));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'preview.css'));

    const { bg, color } = this.getBackground();
    /** @param {unknown} n */
    const num = (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e6;
    let src = '';
    let sizeAttrs = '';
    if (content && 'data' in content && MIMES.includes(content.mime) && B64.test(content.data)) {
      const svg = content.mime === SVG_MIME;
      if (!svg || (num(content.w) && num(content.h))) {
        src = ` src="data:${content.mime};base64,${content.data}"`;
        sizeAttrs = ` data-v="${Number(version)}" data-mime="${content.mime}"`;
        if (svg) sizeAttrs += ` data-w="${content.w}" data-h="${content.h}"`;
        if (svg && content.vb && content.vb.length === 4 && content.vb.every(num)) sizeAttrs += ` data-vb="${content.vb.join(' ')}"`;
      }
    }
    /** @param {string} name */
    const pressed = (name) => `aria-pressed="${bg === name}"`;

    // img-src only allows data: (the image we create) and blob:. Nothing else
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
<title>Image Preview</title>
</head>
<body class="pending" data-bg="${bg}" data-color="${color}"${sizeAttrs}>
<div class="toolbar" role="toolbar" aria-label="Preview controls">
  <div class="group" role="group" aria-label="Background">
    <button class="swatch sw-checker" data-set="checker" title="Checkerboard" ${pressed('checker')}></button>
    <button class="swatch sw-white" data-set="white" title="White" ${pressed('white')}></button>
    <button class="swatch sw-light" data-set="light" title="Light gray" ${pressed('light')}></button>
    <button class="swatch sw-dark" data-set="dark" title="Dark gray" ${pressed('dark')}></button>
    <button class="swatch sw-black" data-set="black" title="Black" ${pressed('black')}></button>
    <label class="swatch sw-custom" title="Custom color" ${pressed('custom')}><input type="color" id="color" aria-label="Custom color" value="${color}"></label>
  </div>
  <span class="sep"></span>
  <div class="zoom-wrap">
    <button id="zoomLabel" class="zoom-label" title="Choose zoom. Ctrl+wheel or +/- to zoom" aria-haspopup="menu" aria-expanded="false"></button>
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
  <div class="canvas" id="canvas" hidden><img id="img" alt="Image preview" draggable="false"${src}></div>
  <p id="msg" hidden></p>
</div>
<div class="crosshair" id="crosshair" hidden>
  <div class="ch-h" id="chH"></div><div class="ch-v" id="chV"></div><div class="ch-label" id="chLabel"></div>
</div>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }

  /**
   * The compare view: same CSP and background swatches as the preview. The
   * labels (file names, Git refs, commit hashes) are sent later and set with
   * textContent, so nothing from the files or the repository is put in this HTML.
   * @param {vscode.Webview} webview
   * @param {vscode.Uri} mediaRoot
   */
  getCompareHtml(webview, mediaRoot) {
    const nonce = crypto.randomBytes(16).toString('base64');
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'compare.js'));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'preview.css'));
    const compareStyleUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'compare.css'));
    const { bg, color } = this.getBackground();
    /** @param {string} name */
    const pressed = (name) => `aria-pressed="${bg === name}"`;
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
<link rel="stylesheet" href="${compareStyleUri}">
<title>Image Compare</title>
</head>
<body class="pending" data-bg="${bg}" data-color="${color}" data-mode="side">
<div class="toolbar" role="toolbar" aria-label="Compare controls">
  <div class="group" role="group" aria-label="Background">
    <button class="swatch sw-checker" data-set="checker" title="Checkerboard" ${pressed('checker')}></button>
    <button class="swatch sw-white" data-set="white" title="White" ${pressed('white')}></button>
    <button class="swatch sw-light" data-set="light" title="Light gray" ${pressed('light')}></button>
    <button class="swatch sw-dark" data-set="dark" title="Dark gray" ${pressed('dark')}></button>
    <button class="swatch sw-black" data-set="black" title="Black" ${pressed('black')}></button>
    <label class="swatch sw-custom" title="Custom color" ${pressed('custom')}><input type="color" id="color" aria-label="Custom color" value="${color}"></label>
  </div>
  <div class="seg" role="group" aria-label="Compare mode">
    <button data-mode="side" title="Side by side (S)">Side by side</button>
    <button data-mode="swipe" title="Swipe: drag the divider (W)">Swipe</button>
    <button data-mode="onion" title="Onion skin: fade between versions (O)">Onion skin</button>
    <button data-mode="diff" title="Difference: unchanged pixels turn black (D)">Difference</button>
  </div>
  <input type="range" id="mix" min="0" max="100" value="50" aria-label="Swipe position">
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
</div>
<div class="labels">
  <span class="tag tag-old" id="labelL" title="Older version"></span>
  <span class="tag tag-new" id="labelR" title="Newer version"></span>
</div>
<div class="stage" id="stage">
  <div class="canvas">
    <div class="frame" id="frame">
      <div class="pane" id="paneL"><img id="imgL" alt="Older version" draggable="false" hidden><p class="side-msg" id="msgL" hidden></p></div>
      <div class="pane" id="paneR"><img id="imgR" alt="Newer version" draggable="false" hidden><p class="side-msg" id="msgR" hidden></p></div>
      <div class="divider" id="divider" title="Drag to move the divider"></div>
    </div>
  </div>
</div>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}

/** CSS px per unit for absolute lengths (CSS Values: 1in = 96px = 72pt). */
const PX_PER_UNIT = { '': 1, px: 1, pt: 96 / 72, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6 };

/**
 * Intrinsic size of an SVG in CSS px, from the root element's width/height
 * (px, unitless or an absolute unit such as pt or mm) or else its viewBox.
 * Also returns the viewBox, if valid, so the crosshair can show user units.
 * Only numbers leave this function.
 * @param {string} text
 * @returns {{ w: number, h: number, vb?: number[] }}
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
    // Relative units (%, em, ex) don't match and fall back to the viewBox.
    const m = v && /^([0-9]*\.?[0-9]+(?:e[+-]?[0-9]+)?)\s*(px|pt|pc|in|cm|mm|q)?$/i.exec(v);
    if (!m) return NaN;
    const unit = /** @type {keyof typeof PX_PER_UNIT} */ ((m[2] || '').toLowerCase());
    return parseFloat(m[1]) * PX_PER_UNIT[unit];
  };
  /** @param {number} n */
  const ok = (n) => Number.isFinite(n) && n > 0 && n < 1e6;

  let w = len(attr('width'));
  let h = len(attr('height'));
  const vb = (attr('viewBox') || '').split(/[\s,]+/).map(Number);
  const vbOk = vb.length === 4 && Number.isFinite(vb[0]) && Number.isFinite(vb[1])
    && Math.abs(vb[0]) < 1e6 && Math.abs(vb[1]) < 1e6 && ok(vb[2]) && ok(vb[3]);
  if (vbOk) {
    const ratio = vb[2] / vb[3];
    if (!ok(w) && ok(h)) w = h * ratio;
    else if (ok(w) && !ok(h)) h = w / ratio;
    else if (!ok(w) && !ok(h)) { w = vb[2]; h = vb[3]; }
  }
  if (!ok(w) || !ok(h)) return fallback;
  return vbOk ? { w, h, vb } : { w, h };
}

function deactivate() {}

module.exports = { activate, deactivate };
