// @ts-check
'use strict';

(function () {
  // @ts-ignore provided by the webview host
  const vscode = acquireVsCodeApi();
  const BACKGROUNDS = ['checker', 'white', 'light', 'dark', 'black', 'custom'];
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

  /** @param {string} id */
  const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const body = document.body;
  const stage = $('stage');
  const canvas = $('canvas');
  const img = /** @type {HTMLImageElement} */ ($('img'));
  const msg = $('msg');
  const colorInput = /** @type {HTMLInputElement} */ ($('color'));
  const zoomLabel = $('zoomLabel');
  const fitBtn = $('fit');
  const actualBtn = $('actual');
  const crossBtn = $('cross');
  const crosshair = $('crosshair');
  const chH = $('chH');
  const chV = $('chV');
  const chLabel = $('chLabel');

  const saved = vscode.getState() || {};
  // The background is shared by all previews: the extension remembers the last
  // pick and passes it in on <body>. Zoom and crosshair stay per tab.
  const state = {
    bg: BACKGROUNDS.includes(body.dataset.bg || '') ? body.dataset.bg || 'checker' : 'checker',
    color: HEX.test(body.dataset.color || '') ? body.dataset.color || '#808080' : '#808080',
    fit: saved.fit !== false,
    zoom: typeof saved.zoom === 'number' && saved.zoom >= MIN_ZOOM && saved.zoom <= MAX_ZOOM ? saved.zoom : 1,
    cross: saved.cross === true,
    // Scroll position when zoomed in, restored when the tab is shown again.
    sx: typeof saved.sx === 'number' && saved.sx >= 0 ? saved.sx : 0,
    sy: typeof saved.sy === 'number' && saved.sy >= 0 ? saved.sy : 0,
  };

  /**
   * Intrinsic size of the image in CSS px (for a raster image, its pixels), and an
   * SVG's viewBox [x, y, w, h] if it has one (for crosshair coordinates in user units).
   * @type {{w:number, h:number, vb?:number[]}}
   */
  let size = { w: 300, h: 150 };
  let loaded = false;
  /** A raster image (PNG, GIF…), not an SVG: shown pixelated when enlarged. */
  let raster = false;

  /** @param {number} z */
  const clamp = (z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
  const save = () => vscode.setState(state);

  function fitZoom() {
    const pad = 32;
    const w = Math.max(1, stage.clientWidth - pad);
    const h = Math.max(1, stage.clientHeight - pad);
    return clamp(Math.min(w / size.w, h / size.h));
  }

  function currentZoom() {
    return state.fit ? fitZoom() : state.zoom;
  }

  function layout() {
    const z = currentZoom();
    img.style.width = size.w * z + 'px';
    img.style.height = size.h * z + 'px';
    // Enlarged pixels stay sharp squares, as in VS Code's image preview.
    img.classList.toggle('pixelated', raster && z > 1);
    zoomLabel.textContent = loaded ? Math.round(z * 100) + '%' : '–';
    fitBtn.setAttribute('aria-pressed', String(state.fit));
    actualBtn.setAttribute('aria-pressed', String(!state.fit && state.zoom === 1));
  }

  /** Representative color of each fixed background (checker is mostly light). */
  const BG_COLORS = /** @type {Record<string, string>} */ ({
    checker: '#e6e6e6', white: '#ffffff', light: '#c8c8c8', dark: '#3c3c3c', black: '#000000',
  });

  /** Relative luminance (WCAG) of a #rrggbb color, 0..1. @param {string} hex */
  function luminance(hex) {
    const ch = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }

  /** @param {boolean} [remember] true when the user picked it here */
  function applyBackground(remember) {
    if (remember) vscode.postMessage({ type: 'background', bg: state.bg, color: state.color });
    body.dataset.bg = state.bg;
    // Set through the CSSOM, and only after checking the value is #rrggbb.
    const custom = HEX.test(state.color) ? state.color : '#808080';
    stage.style.setProperty('--custom', custom);
    // Crosshair: dark lines on light backgrounds, light lines on dark ones.
    // The halo in the opposite color keeps them visible over the SVG itself.
    const light = luminance(BG_COLORS[state.bg] || custom) > 0.4;
    crosshair.style.setProperty('--cross-fg', light ? '#000000' : '#ffffff');
    crosshair.style.setProperty('--cross-halo', light ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.75)');
    colorInput.value = state.color;
    document.querySelectorAll('[data-set]').forEach((b) => {
      b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.set === state.bg));
    });
    $('color').parentElement?.setAttribute('aria-pressed', String(state.bg === 'custom'));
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
    const imgRect = img.getBoundingClientRect();
    // Point under the cursor, in SVG units.
    const ux = (cx - imgRect.left) / before;
    const uy = (cy - imgRect.top) / before;

    state.fit = false;
    state.zoom = z;
    layout();

    const after = img.getBoundingClientRect();
    stage.scrollLeft += after.left + ux * z - cx;
    stage.scrollTop += after.top + uy * z - cy;
    save();
    updateCrossLabel();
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

  // ---- crosshair ---------------------------------------------------------

  let lastMouse = /** @type {{x:number,y:number}|null} */ (null);

  function applyCross() {
    crossBtn.setAttribute('aria-pressed', String(state.cross));
    stage.classList.toggle('crossing', state.cross);
    if (!state.cross) crosshair.hidden = true;
    save();
  }

  function updateCrossLabel() {
    if (!state.cross || !lastMouse || !loaded) return;
    const r = img.getBoundingClientRect();
    const z = currentZoom();
    let ux = (lastMouse.x - r.left) / z;
    let uy = (lastMouse.y - r.top) / z;
    const vb = size.vb;
    if (vb) {
      // px → user units, as placed by the default preserveAspectRatio
      // (xMidYMid meet): uniform scale, centred.
      const s = Math.min(size.w / vb[2], size.h / vb[3]);
      ux = vb[0] + (ux - (size.w - vb[2] * s) / 2) / s;
      uy = vb[1] + (uy - (size.h - vb[3] * s) / 2) / s;
    }
    /** @param {number} n */
    const fmt = (n) => (raster ? Math.floor(n) : Math.round(n * 10) / 10).toString(); // raster: pixel index
    chLabel.textContent = `${fmt(ux)}, ${fmt(uy)}`;
  }

  /** Sizes the crosshair to the stage and moves it to the last mouse position. */
  function placeCross() {
    if (!state.cross || !lastMouse) return;
    const r = stage.getBoundingClientRect();
    crosshair.hidden = false;
    crosshair.style.left = r.left + 'px';
    crosshair.style.top = r.top + 'px';
    crosshair.style.width = stage.clientWidth + 'px';
    crosshair.style.height = stage.clientHeight + 'px';
    const x = Math.round(lastMouse.x - r.left);
    const y = Math.round(lastMouse.y - r.top);
    chV.style.transform = `translateX(${x}px)`;
    chH.style.transform = `translateY(${y}px)`;
    // Keep the label inside the stage.
    const lx = x + 12 + 90 > stage.clientWidth ? x - 100 : x + 12;
    const ly = y + 12 + 20 > stage.clientHeight ? y - 28 : y + 12;
    chLabel.style.transform = `translate(${lx}px, ${ly}px)`;
    updateCrossLabel();
  }

  stage.addEventListener('mousemove', (e) => {
    lastMouse = { x: e.clientX, y: e.clientY };
    placeCross();
  });
  stage.addEventListener('mouseleave', () => {
    lastMouse = null;
    crosshair.hidden = true;
  });

  // ---- panning (drag) ------------------------------------------------------

  let drag = /** @type {{x:number,y:number,sl:number,st:number}|null} */ (null);
  stage.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop };
    stage.classList.add('dragging');
  });
  window.addEventListener('mousemove', (e) => {
    if (!drag) return;
    stage.scrollLeft = drag.sl - (e.clientX - drag.x);
    stage.scrollTop = drag.st - (e.clientY - drag.y);
  });
  window.addEventListener('mouseup', () => {
    drag = null;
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
  crossBtn.addEventListener('click', () => {
    state.cross = !state.cross;
    applyCross();
  });

  stage.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.002);
      setZoom(currentZoom() * factor, e.clientX, e.clientY);
    },
    { passive: false }
  );

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case '+': case '=': step(1); break;
      case '-': case '_': step(-1); break;
      case '0': setFit(); break;
      case '1': setZoom(1); break;
      case 'c': case 'C': state.cross = !state.cross; applyCross(); break;
      default: return;
    }
    e.preventDefault();
  });

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let scrollTimer;
  stage.addEventListener(
    'scroll',
    () => {
      if (!loaded) return;
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        state.sx = stage.scrollLeft;
        state.sy = stage.scrollTop;
        save();
      }, 150);
    },
    { passive: true }
  );

  new ResizeObserver(() => {
    if (state.fit) layout();
    // The editor was resized (e.g. a side panel opened): the crosshair must cover the new stage.
    placeCross();
  }).observe(stage);

  // ---- content -------------------------------------------------------------

  /** @param {unknown} n */
  const validSize = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < 1e6;
  /** @param {unknown} v @returns {v is number[]} */
  const validViewBox = (v) => Array.isArray(v) && v.length === 4
    && v.slice(0, 2).every((n) => typeof n === 'number' && Math.abs(n) < 1e6)
    && validSize(v[2]) && validSize(v[3]);

  /** Shows the page, once: everything that was laid out while it was hidden appears in one frame. */
  function reveal() {
    clearTimeout(revealTimer);
    body.classList.remove('pending', 'loading');
  }
  // A large SVG can take a while: show the toolbar and a note rather than nothing.
  const revealTimer = setTimeout(() => {
    if (!body.classList.contains('pending')) return;
    body.classList.replace('pending', 'loading');
    if (!loaded && msg.hidden) {
      msg.textContent = 'Loading…';
      msg.hidden = false;
    }
  }, 400);

  /** @param {string} text */
  function showError(text) {
    loaded = false;
    canvas.hidden = true;
    msg.hidden = false;
    msg.textContent = text; // textContent, never innerHTML
    layout();
    reveal();
  }

  /** Counts updates, so a slow decode can't replace a newer image. */
  let shown = 0;
  /** The scroll position saved in the tab's state is restored only on the first image. */
  let restoreScroll = true;

  /**
   * Decodes the image and only then shows it: no broken-image icon while loading,
   * and no blank frame when the file is reloaded.
   * @param {string | null} data base64, already checked; null for the image already in the page
   * @param {string} mime checked with checkMime()
   * @param {{w:number,h:number,vb?:number[]}} next intrinsic size and viewBox of an SVG (unused for raster images)
   */
  async function show(data, mime, next) {
    const id = ++shown;
    // An SVG shown through <img> is rendered as a static image: its scripts
    // don't run, it can't handle events, and it can't load external
    // resources. The markup never becomes part of this page.
    const url = data === null ? '' : 'data:' + mime + ';base64,' + data;
    // A new version is decoded off-screen, so the old one stays until it's ready.
    let target = img;
    if (data !== null) {
      target = new Image();
      target.src = url;
    }
    let ok = true;
    try {
      await target.decode();
    } catch {
      ok = false;
    }
    if (id !== shown) return;
    if (!ok) {
      showError('This image could not be rendered.');
      return;
    }
    raster = mime !== SVG_MIME;
    // A raster image's pixel size comes from the decoded image (reliable, unlike for SVGs).
    size = raster ? sizeOf(target.naturalWidth, target.naturalHeight) : next;
    if (data !== null) img.src = url; // already decoded: shows at once
    msg.hidden = true;
    canvas.hidden = false;
    loaded = true;
    layout();
    if (restoreScroll) {
      restoreScroll = false;
      if (!state.fit) {
        stage.scrollLeft = state.sx;
        stage.scrollTop = state.sy;
      }
    }
    placeCross();
    reveal();
  }

  /** @param {unknown} w @param {unknown} h @param {unknown} [vb] */
  const sizeOf = (w, h, vb) => ({
    ...(validSize(w) && validSize(h) ? { w: /** @type {number} */ (w), h: /** @type {number} */ (h) } : { w: 300, h: 150 }),
    vb: validViewBox(vb) ? vb.slice() : undefined,
  });

  window.addEventListener('message', (event) => {
    const m = event.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'update' && typeof m.data === 'string' && B64.test(m.data)) {
      show(m.data, checkMime(m.mime), sizeOf(m.w, m.h, m.vb));
    } else if (m.type === 'background' && BACKGROUNDS.includes(m.bg) && HEX.test(m.color)) {
      // Picked in another preview.
      state.bg = m.bg;
      state.color = m.color;
      applyBackground();
    } else if (m.type === 'error') {
      shown++; // an image still decoding must not replace this message
      showError(String(m.message));
    }
  });

  img.addEventListener('error', () => {
    if (img.getAttribute('src')) showError('This image could not be rendered.');
  });

  applyBackground();
  applyCross();
  layout();
  // The extension puts the file in the page (data URL, type and SVG size); the image has been
  // loading since the HTML was parsed. Without it (an error), the file comes as a message.
  const inPage = img.getAttribute('src') ? Number(body.dataset.v) || 0 : 0;
  if (inPage) {
    const vb = (body.dataset.vb || '').split(' ').map(Number);
    show(null, checkMime(body.dataset.mime), sizeOf(Number(body.dataset.w), Number(body.dataset.h), vb));
  }
  // The extension answers only if it has a newer version (or an error) than the page.
  vscode.postMessage({ type: 'ready', v: inPage });
})();
