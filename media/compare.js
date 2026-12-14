// @ts-check
'use strict';

// Compare view: two versions of an image (SVG or raster), each shown only as an <img> data URL.
(function () {
  // @ts-ignore provided by the webview host
  const vscode = acquireVsCodeApi();
  const BACKGROUNDS = ['checker', 'white', 'light', 'dark', 'black', 'custom'];
  const MODES = ['side', 'swipe', 'onion', 'diff'];
  const HEX = /^#[0-9a-fA-F]{6}$/;
  const B64 = /^[A-Za-z0-9+/=]*$/;
  const SVG_MIME = 'image/svg+xml';
  // The image types the extension sends (its MIME_TYPES); anything else counts as SVG.
  const MIMES = [SVG_MIME, 'image/png', 'image/apng', 'image/gif', 'image/webp', 'image/avif', 'image/x-icon', 'image/bmp'];
  /** @param {unknown} m @returns {string} */
  const checkMime = (m) => (typeof m === 'string' && MIMES.includes(m) ? m : SVG_MIME);
  const MIN_ZOOM = 0.05;
  const MAX_ZOOM = 64;
  const STEPS = [0.05, 0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];
  const PAD = 32; // .canvas padding, both sides
  const GAP = 16; // between the panes in side-by-side mode
  const FALLBACK = { w: 300, h: 150 };

  /** @param {string} id */
  const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const body = document.body;
  const stage = $('stage');
  const frame = $('frame');
  const divider = $('divider');
  const mixInput = /** @type {HTMLInputElement} */ ($('mix'));
  const colorInput = /** @type {HTMLInputElement} */ ($('color'));
  const zoomLabel = $('zoomLabel');
  const fitBtn = $('fit');
  const actualBtn = $('actual');

  /**
   * @typedef {{ pane: HTMLElement, img: HTMLImageElement, msg: HTMLElement, label: HTMLElement,
   *   name: string, size: {w:number,h:number} | null, error: string, shown: number, raster: boolean }} SideView
   * size is null until the version is loaded or when it can't be shown. shown counts
   * updates, so a slow decode can't replace a newer version.
   */
  /** @param {string} s @returns {SideView} */
  const side = (s) => ({
    pane: $('pane' + s), img: /** @type {HTMLImageElement} */ ($('img' + s)), msg: $('msg' + s),
    label: $('label' + s), name: '', size: null, error: '', shown: 0, raster: false,
  });
  const sides = { left: side('L'), right: side('R') };

  const saved = vscode.getState() || {};
  const state = {
    bg: BACKGROUNDS.includes(body.dataset.bg || '') ? body.dataset.bg || 'checker' : 'checker',
    color: HEX.test(body.dataset.color || '') ? body.dataset.color || '#808080' : '#808080',
    fit: saved.fit !== false,
    zoom: typeof saved.zoom === 'number' && saved.zoom >= MIN_ZOOM && saved.zoom <= MAX_ZOOM ? saved.zoom : 1,
    mode: MODES.includes(saved.mode) ? saved.mode : 'side',
    mix: typeof saved.mix === 'number' && saved.mix >= 0 && saved.mix <= 1 ? saved.mix : 0.5,
  };

  /** @param {number} z */
  const clamp = (z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
  const save = () => vscode.setState(state);

  /** Sizes used for layout. A missing version takes the other one's size, as a placeholder. */
  function sizes() {
    const l = sides.left.size || sides.right.size || FALLBACK;
    const r = sides.right.size || sides.left.size || FALLBACK;
    return { l, r };
  }

  function fitZoom() {
    const { l, r } = sizes();
    const aw = Math.max(1, stage.clientWidth - PAD);
    const ah = Math.max(1, stage.clientHeight - PAD);
    if (state.mode === 'side') return clamp(Math.min((aw - GAP) / (l.w + r.w), ah / Math.max(l.h, r.h)));
    return clamp(Math.min(aw / Math.max(l.w, r.w), ah / Math.max(l.h, r.h)));
  }

  const currentZoom = () => (state.fit ? fitZoom() : state.zoom);

  function layout() {
    const z = currentZoom();
    const { l, r } = sizes();
    /** @type {[SideView, {w:number,h:number}][]} */
    const pairs = [[sides.left, l], [sides.right, r]];
    for (const [s, sz] of pairs) {
      const w = sz.w * z + 'px';
      const h = sz.h * z + 'px';
      s.img.style.width = s.pane.style.width = w;
      s.img.style.height = s.pane.style.height = h;
      // Enlarged pixels of a raster image stay sharp squares.
      s.img.classList.toggle('pixelated', s.raster && z > 1);
    }
    // Overlay modes stack both panes in one box as large as the larger version.
    frame.style.width = state.mode === 'side' ? '' : Math.max(l.w, r.w) * z + 'px';
    frame.style.height = state.mode === 'side' ? '' : Math.max(l.h, r.h) * z + 'px';
    zoomLabel.textContent = Math.round(z * 100) + '%';
    fitBtn.setAttribute('aria-pressed', String(state.fit));
    actualBtn.setAttribute('aria-pressed', String(!state.fit && state.zoom === 1));
    applyMix();
  }

  /**
   * Swipe position or onion-skin opacity. Both versions are clipped / faded, not
   * only the newer one: SVGs are often transparent, and the older version would
   * otherwise show through the newer one's empty areas.
   */
  function applyMix() {
    const left = sides.left.pane;
    const right = sides.right.pane;
    left.style.clipPath = right.style.clipPath = '';
    left.style.opacity = right.style.opacity = '';
    if (state.mode === 'swipe') {
      const x = state.mix * frame.offsetWidth;
      left.style.clipPath = `inset(0 calc(100% - ${x}px) 0 0)`;
      right.style.clipPath = `inset(0 0 0 ${x}px)`;
      divider.style.left = x + 'px';
    } else if (state.mode === 'onion') {
      left.style.opacity = String(1 - state.mix);
      right.style.opacity = String(state.mix);
    }
    mixInput.value = String(Math.round(state.mix * 100));
  }

  /** @param {number} m 0..1 */
  function setMix(m) {
    state.mix = Math.min(1, Math.max(0, m));
    applyMix();
    save();
  }

  /** @param {string} mode */
  function setMode(mode) {
    if (!MODES.includes(mode)) return;
    state.mode = mode;
    body.dataset.mode = mode;
    document.querySelectorAll('.seg [data-mode]').forEach((b) => {
      b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.mode === mode));
    });
    mixInput.hidden = mode !== 'swipe' && mode !== 'onion';
    const what = mode === 'swipe' ? 'Swipe position' : 'Opacity of the newer version';
    mixInput.setAttribute('aria-label', what);
    mixInput.title = what + ' (← / →)';
    // In overlay modes, say which version is on top.
    sides.left.label.title = mode === 'side' ? 'Older version (left)' : 'Older version (below)';
    sides.right.label.title = mode === 'side' ? 'Newer version (right)' : 'Newer version (on top)';
    layout();
    save();
  }

  /** @param {boolean} [remember] true when the user picked it here */
  function applyBackground(remember) {
    if (remember) vscode.postMessage({ type: 'background', bg: state.bg, color: state.color });
    body.dataset.bg = state.bg;
    stage.style.setProperty('--custom', HEX.test(state.color) ? state.color : '#808080');
    colorInput.value = state.color;
    document.querySelectorAll('[data-set]').forEach((b) => {
      b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.set === state.bg));
    });
    colorInput.parentElement?.setAttribute('aria-pressed', String(state.bg === 'custom'));
    save();
  }

  /**
   * Zoom to z, keeping the point under (clientX, clientY) still.
   * @param {number} z
   * @param {number} [clientX]
   * @param {number} [clientY]
   */
  function setZoom(z, clientX, clientY) {
    const before = currentZoom();
    z = clamp(z);
    const rect = stage.getBoundingClientRect();
    const cx = clientX === undefined ? rect.left + stage.clientWidth / 2 : clientX;
    const cy = clientY === undefined ? rect.top + stage.clientHeight / 2 : clientY;
    const fr = frame.getBoundingClientRect();
    const ux = (cx - fr.left) / before;
    const uy = (cy - fr.top) / before;
    state.fit = false;
    state.zoom = z;
    layout();
    const after = frame.getBoundingClientRect();
    stage.scrollLeft += after.left + ux * z - cx;
    stage.scrollTop += after.top + uy * z - cy;
    save();
  }

  /** @param {1 | -1} dir */
  function step(dir) {
    const z = currentZoom();
    const next = dir > 0 ? STEPS.find((s) => s > z + 1e-6) : [...STEPS].reverse().find((s) => s < z - 1e-6);
    setZoom(next ?? z);
  }

  function setFit() {
    state.fit = true;
    layout();
    save();
  }

  // ---- panning, and dragging the swipe divider -------------------------------

  let drag = /** @type {{x:number,y:number,sl:number,st:number}|null} */ (null);
  let swiping = false;
  stage.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (divider.contains(/** @type {Node} */ (e.target))) {
      swiping = true;
      e.preventDefault();
      return;
    }
    drag = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop };
    stage.classList.add('dragging');
  });
  window.addEventListener('mousemove', (e) => {
    if (swiping) {
      const fr = frame.getBoundingClientRect();
      setMix((e.clientX - fr.left) / Math.max(1, fr.width));
    } else if (drag) {
      stage.scrollLeft = drag.sl - (e.clientX - drag.x);
      stage.scrollTop = drag.st - (e.clientY - drag.y);
    }
  });
  window.addEventListener('mouseup', () => {
    drag = null;
    swiping = false;
    stage.classList.remove('dragging');
  });

  // ---- controls ------------------------------------------------------------

  document.querySelectorAll('[data-set]').forEach((b) => {
    b.addEventListener('click', () => {
      const v = /** @type {HTMLElement} */ (b).dataset.set;
      if (v && BACKGROUNDS.includes(v)) {
        state.bg = v;
        applyBackground(true);
      }
    });
  });
  colorInput.addEventListener('input', () => {
    if (HEX.test(colorInput.value)) {
      state.color = colorInput.value;
      state.bg = 'custom';
      applyBackground(true);
    }
  });
  colorInput.addEventListener('click', () => {
    state.bg = 'custom';
    applyBackground(true);
  });

  document.querySelectorAll('.seg [data-mode]').forEach((b) => {
    b.addEventListener('click', () => setMode(/** @type {HTMLElement} */ (b).dataset.mode || ''));
  });
  mixInput.addEventListener('input', () => setMix(Number(mixInput.value) / 100));

  // ---- zoom dropdown -------------------------------------------------------

  const zoomMenu = $('zoomMenu');
  const menuItems = /** @type {HTMLElement[]} */ ([...zoomMenu.querySelectorAll('[data-zoom]')]);

  /** @param {boolean} open */
  function setMenu(open) {
    zoomMenu.hidden = !open;
    zoomLabel.setAttribute('aria-expanded', String(open));
    if (open) {
      const z = currentZoom();
      const current = menuItems.find((b) => Math.abs(Number(b.dataset.zoom) - z) < 1e-6);
      menuItems.forEach((b) => b.setAttribute('aria-checked', String(b === current)));
      (current || menuItems[0]).focus();
    }
  }

  zoomLabel.addEventListener('click', (e) => {
    e.stopPropagation();
    setMenu(zoomMenu.hidden);
  });
  menuItems.forEach((b) => {
    b.addEventListener('click', () => {
      const z = Number(b.dataset.zoom);
      if (Number.isFinite(z)) setZoom(z);
      setMenu(false);
      zoomLabel.focus();
    });
  });
  zoomMenu.addEventListener('keydown', (e) => {
    const i = menuItems.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    if (e.key === 'ArrowDown') menuItems[(i + 1) % menuItems.length].focus();
    else if (e.key === 'ArrowUp') menuItems[(i - 1 + menuItems.length) % menuItems.length].focus();
    else if (e.key === 'Escape') { setMenu(false); zoomLabel.focus(); }
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  document.addEventListener('mousedown', (e) => {
    if (!zoomMenu.hidden && !(/** @type {Node} */ (e.target)).parentElement?.closest('.zoom-wrap')) setMenu(false);
  });
  window.addEventListener('blur', () => setMenu(false));
  fitBtn.addEventListener('click', setFit);
  actualBtn.addEventListener('click', () => setZoom(1));

  stage.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom(currentZoom() * Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY);
    },
    { passive: false }
  );

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const mixing = state.mode === 'swipe' || state.mode === 'onion';
    switch (e.key) {
      case '+': case '=': step(1); break;
      case '-': case '_': step(-1); break;
      case '0': setFit(); break;
      case '1': setZoom(1); break;
      case 's': case 'S': setMode('side'); break;
      case 'w': case 'W': setMode('swipe'); break;
      case 'o': case 'O': setMode('onion'); break;
      case 'd': case 'D': setMode('diff'); break;
      case 'ArrowLeft': if (!mixing) return; setMix(state.mix - 0.05); break;
      case 'ArrowRight': if (!mixing) return; setMix(state.mix + 0.05); break;
      default: return;
    }
    e.preventDefault();
  });

  new ResizeObserver(() => {
    if (state.fit) layout();
  }).observe(stage);

  // ---- content -------------------------------------------------------------

  /** @param {unknown} n */
  const validSize = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < 1e6;

  // The page is rebuilt each time its tab is shown: it stays invisible until both
  // versions are ready, so it appears in one frame (see body.pending in preview.css).
  const revealTimer = setTimeout(() => body.classList.replace('pending', 'loading'), 400);

  /** @param {SideView} s */
  function render(s) {
    const missing = !!s.error;
    s.pane.classList.toggle('missing', missing);
    s.img.hidden = missing;
    s.msg.hidden = !missing;
    s.msg.textContent = s.error; // textContent, never innerHTML
    s.label.textContent = missing ? `${s.name} (${s.error})` : s.name;
    layout();
    const done = (/** @type {SideView} */ v) => !!(v.size || v.error);
    if (done(sides.left) && done(sides.right)) {
      clearTimeout(revealTimer);
      body.classList.remove('pending', 'loading');
    }
  }

  window.addEventListener('message', (event) => {
    const m = event.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'side' && (m.side === 'left' || m.side === 'right')) {
      const s = sides[/** @type {'left' | 'right'} */ (m.side)];
      s.name = typeof m.label === 'string' ? m.label.slice(0, 300) : '';
      const id = ++s.shown;
      if (typeof m.data === 'string' && B64.test(m.data)) {
        const mime = checkMime(m.mime);
        const raster = mime !== SVG_MIME;
        // Shown as an image: its scripts don't run and it loads nothing.
        // Decoded off-screen first, so no broken-image icon or blank frame shows.
        const url = 'data:' + mime + ';base64,' + m.data;
        const probe = new Image();
        probe.src = url;
        probe.decode().then(
          () => {
            if (id !== s.shown) return;
            // A raster image's pixel size comes from the decoded image; an SVG's from the extension.
            const [w, h] = raster ? [probe.naturalWidth, probe.naturalHeight] : [m.w, m.h];
            s.size = validSize(w) && validSize(h) ? { w, h } : FALLBACK;
            s.raster = raster;
            s.error = '';
            s.img.src = url;
            render(s);
          },
          () => {
            if (id !== s.shown) return;
            s.size = null;
            s.error = 'This image could not be rendered.';
            s.img.removeAttribute('src');
            render(s);
          }
        );
      } else {
        s.size = null;
        s.error = typeof m.error === 'string' ? m.error.slice(0, 200) : 'Could not read file.';
        s.img.removeAttribute('src');
        render(s);
      }
    } else if (m.type === 'background' && BACKGROUNDS.includes(m.bg) && HEX.test(m.color)) {
      state.bg = m.bg;
      state.color = m.color;
      applyBackground();
    }
  });

  for (const s of [sides.left, sides.right]) {
    s.img.addEventListener('error', () => {
      if (!s.img.getAttribute('src')) return;
      s.size = null;
      s.error = 'This image could not be rendered.';
      render(s);
    });
  }

  applyBackground();
  setMode(state.mode);
  vscode.postMessage({ type: 'ready' });
})();
