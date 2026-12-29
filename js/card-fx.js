/* ============================================================
   Card focus FX for the portfolio. Styles: "CARD FOCUS FX" in css/style.css.

   Point at a card, or tab into it, and:
   - it lifts, grows a little and tilts toward the pointer, with a rim light
     that follows the cursor, and its category line decodes out of glyphs;
   - its tile materializes in a panel that opens from the card's edge (above,
     or below when there's no room): a scan line sweeps out and glyphs tinted
     by the art itself resolve into the picture; on leave it dissolves back
     into glyphs and is drawn back into the card;
   - every other card dissolves into code tinted by its own content, in a wave
     that spreads out from the card in focus, and rematerializes the same way.

   Mouse and pen only: on touch screens, and without JS, the tile stays in the
   card as before. With reduced motion the states change without animating.

   No pixel read-back anywhere (Firefox resistFingerprinting and Brave
   farbling randomise getImageData / toDataURL): glyphs are tinted by drawing
   the art over them with source-in, as js/code-backgrounds.js does.
   ============================================================ */
(() => {
  'use strict';

  const mm = (q) => window.matchMedia(q).matches;
  if (!mm('(hover: hover) and (pointer: fine)') || mm('(forced-colors: active)')) return;

  const cards = [...document.querySelectorAll('.card-grid > .card')]
    .filter((c) => c.querySelector(':scope > .card__tile'));
  if (!cards.length) return;

  const REDUCED = mm('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  root.classList.add('fx-cards');

  // --- Tuning ---
  const CW = 7, CH = 10;            // glyph cell, CSS px (the code backgrounds' 7 px grid)
  const IN = 0.95, OUT = 0.5;       // seconds to materialize / dissolve the tile
  const BAND = 0.14;                // width of the glyph front, in reveal units
  const FRESH = 0.1;                // how long a just-resolved cell keeps glowing
  const WAVE = 2600;                // px per second the code wave travels between cards
  const GRACE = 220;                // ms the pointer may spend off the cards before focus ends
  const CODE = '0101100110<>/{}[]=+*;:#%|~^$&';
  const KANA = 'ｦｱｳｴｵｶｷｹｺｻｼｽｾｿﾀﾂﾃﾅﾆﾇﾈﾊﾋﾎﾏﾐﾑﾒﾓﾔﾕﾗﾘﾜ';
  const GLYPHS = CODE + CODE + KANA;
  const DECODE = '01<>/{}[]=+*#%';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (r) => r * (2 - r);  // one curve both ways, so reversing mid-way never jumps

  // --- Glyph field for the cards out of focus: an SVG tile used as a CSS mask ---
  const GW = 36 * CW, GH = 24 * CH;
  root.style.setProperty('--fx-glyphs', glyphField(36, 24));
  root.style.setProperty('--fx-glyph-w', GW + 'px');
  root.style.setProperty('--fx-glyph-h', GH + 'px');

  function glyphField(cols, rows) {
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const OPACITY = [1, 0.55, 0.28];
    const layers = OPACITY.map(() => Array.from({ length: rows }, () => ({ xs: [], s: '' })));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u = Math.random();
        const L = u < 0.34 ? 0 : u < 0.62 ? 1 : u < 0.82 ? 2 : -1;
        if (L < 0) continue;
        const row = layers[L][r];
        row.xs.push(c * CW + 1);
        row.s += CODE[(Math.random() * CODE.length) | 0];
      }
    }
    let body = '';
    layers.forEach((rowsOf, L) => rowsOf.forEach((row, r) => {
      if (row.s) body += `<text x='${row.xs.join(' ')}' y='${r * CH + 8}' fill-opacity='${OPACITY[L]}'>${esc(row.s)}</text>`;
    }));
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${cols * CW}' height='${rows * CH}'>` +
      `<g font-family='Consolas,Menlo,DejaVu Sans Mono,monospace' font-size='9' font-weight='700'>${body}</g></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  // --- Per-card setup: the tile moves into a hidden panel, a rim-light layer is added ---
  const S = new Map();
  for (const card of cards) {
    const tile = card.querySelector(':scope > .card__tile');
    const holo = document.createElement('div');
    holo.className = 'card__holo';
    holo.setAttribute('aria-hidden', 'true');
    holo.appendChild(tile);
    card.prepend(holo);
    const sheen = document.createElement('div');
    sheen.className = 'card__sheen';
    sheen.setAttribute('aria-hidden', 'true');
    card.appendChild(sheen);
    card.style.setProperty('--fx-gx', ((Math.random() * GW) | 0) + 'px');
    card.style.setProperty('--fx-gy', ((Math.random() * GH / CH) | 0) * CH + 'px');
    const cat = card.querySelector('.card__category');
    S.set(card, {
      card, holo, tile, cat, catText: cat ? cat.textContent : '',
      rgb: '', canvas: null, ctx: null, w: 0, h: 0, dpr: 1, cols: 0, rows: 0,
      t: null, ch: null, rnd: null, up: true, px: 0.5,
      R: 0, dir: 0, codeWhenOff: false, settleUntil: 0, nextFlicker: 0, flickerUntil: 0, flickerRow: 0,
      tilt: { x: 0, y: 0, tx: 0, ty: 0, mx: 50, my: 0, tmx: 50, tmy: 0 },
      decodeRaf: 0,
    });
  }

  // Grids join in once their scroll-in stagger has played (it owns the cards' transitions until then)
  document.querySelectorAll('.card-grid').forEach((grid) => {
    const go = () => setTimeout(() => grid.classList.add('fx-live'), REDUCED ? 0 : 1000);
    if (!grid.classList.contains('stagger') || grid.classList.contains('visible')) return go();
    const mo = new MutationObserver(() => {
      if (grid.classList.contains('visible')) { mo.disconnect(); go(); }
    });
    mo.observe(grid, { attributes: true, attributeFilter: ['class'] });
  });
  const isLive = (card) => card.parentElement.classList.contains('fx-live');

  // --- Focus state ---
  let active = null, origin = null, focusing = false, endTimer = 0, kbd = false;

  const angle = (dx, dy) => (Math.atan2(dx, -dy) * 180) / Math.PI;  // CSS angle pointing along (dx, dy)
  const center = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  function code(card, on, delay, ang) {
    card.style.setProperty('--fx-delay', delay.toFixed(3) + 's');
    card.style.setProperty('--fx-ang', ang.toFixed(1) + 'deg');
    clearTimeout(card._fxUnmask);
    if (on) { card.classList.add('fx-masked', 'fx-coded'); return; }
    card.classList.remove('fx-coded');
    // Drop the mask once the card is whole again, so idle cards cost nothing
    card._fxUnmask = setTimeout(() => {
      if (!card.classList.contains('fx-coded')) card.classList.remove('fx-masked');
    }, (delay + 0.9) * 1000);
  }

  function activate(card, e) {
    if (card === active) return;
    clearTimeout(endTimer);
    const prev = active;
    active = card;
    origin = center(card);
    focusing = true;

    for (const c of cards) {
      if (c === card || c === prev || !c.offsetParent || !isLive(c) || c.classList.contains('fx-coded')) continue;
      const q = center(c);
      const dx = q.x - origin.x, dy = q.y - origin.y;
      code(c, true, Math.min(Math.hypot(dx, dy) / WAVE, 0.6), angle(dx, dy));
    }
    // The mask would hide the tile's panel (it hangs outside the card), so the card in focus
    // drops it at once and comes back into focus out of its blur instead
    clearTimeout(card._fxUnmask);
    card.style.setProperty('--fx-delay', '0s');
    card.classList.remove('fx-coded', 'fx-masked');
    S.get(card).codeWhenOff = false;
    card.classList.remove('is-leaving');
    card.classList.add('is-active');
    if (prev) {
      release(prev);
      // ...and the card just left turns to code only once its tile has dissolved
      const ps = S.get(prev);
      if (ps.R > 0) ps.codeWhenOff = true;
      else codeFromOrigin(prev, 0);
    }

    const st = S.get(card);
    holoIn(st, e);
    decode(st);
    if (e) tiltTo(st, e);
    kick();
  }

  function codeFromOrigin(c, delay) {
    const q = center(c);
    code(c, true, delay, angle(q.x - origin.x, q.y - origin.y));
  }

  function release(card) {
    const st = S.get(card);
    card.classList.remove('is-active');
    if (st.R > 0) card.classList.add('is-leaving');
    st.dir = -1;
    st.tilt.tx = st.tilt.ty = 0;
    if (REDUCED) holoOff(st);
    kick();
  }

  function end() {
    if (!focusing) return;
    focusing = false;
    kbd = false;
    for (const c of cards) {
      if (!c.classList.contains('fx-coded')) continue;
      const q = center(c);
      const dx = q.x - origin.x, dy = q.y - origin.y;
      // Turned round, so each card comes back from the side facing the one that was in focus
      code(c, false, Math.min(Math.hypot(dx, dy) / WAVE, 0.6), angle(dx, dy) + 180);
    }
    for (const st of S.values()) st.codeWhenOff = false;
    if (active) release(active);
    active = null;
  }

  function scheduleEnd(ms) {
    clearTimeout(endTimer);
    endTimer = setTimeout(end, ms);
  }

  // --- Input ---
  function route(target, e) {
    const card = target && target.closest ? target.closest('.card') : null;
    if (card && S.has(card)) {
      clearTimeout(endTimer);
      if (isLive(card)) activate(card, e);
      return;
    }
    if (!focusing) return;
    if (target && target.closest && target.closest('.card-grid')) { clearTimeout(endTimer); return; }  // a gap between cards
    scheduleEnd(GRACE);
  }

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    kbd = false;
    route(e.target, e);
  }, { passive: true });

  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    if (active) { tiltTo(S.get(active), e); return; }
    // A grid can go live under a pointer that's already resting on one of its cards
    const card = e.target.closest ? e.target.closest('.card') : null;
    if (card && S.has(card) && isLive(card)) activate(card, e);
  }, { passive: true });

  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget && !kbd) scheduleEnd(60); });

  document.addEventListener('focusin', (e) => {
    const card = e.target.closest ? e.target.closest('.card') : null;
    if (!card || !S.has(card) || !isLive(card)) return;
    let visible = true;
    try { visible = e.target.matches(':focus-visible'); } catch (_) { /* older browsers */ }
    if (!visible) return;
    kbd = true;
    clearTimeout(endTimer);
    activate(card, null);
  });

  document.addEventListener('focusout', (e) => {
    if (!kbd) return;
    const next = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('.card') : null;
    if (!next || !S.has(next)) scheduleEnd(120);
  });

  window.addEventListener('resize', () => { end(); for (const st of S.values()) st.w = 0; }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) end(); });

  // --- The tile's panel ---
  function navBottom() {
    const nav = document.querySelector('.nav');
    return nav ? nav.getBoundingClientRect().bottom : 60;
  }

  function place(st) {
    const { card, holo } = st;
    const r = card.getBoundingClientRect();
    const grid = card.parentElement.getBoundingClientRect();
    const w = card.offsetWidth;
    const ceiling = Math.max(navBottom() + 12, grid.top - 8);
    // In focus the card rises 10px and grows 4% about its centre: leave room for both
    const rise = 10 + 0.02 * r.height + 4;
    const above = r.top - ceiling - rise;
    const below = window.innerHeight - 12 - r.bottom - Math.max(0, 0.02 * r.height - 10);
    const ideal = Math.min(w, 460);
    const least = Math.min(ideal, Math.round(w * 0.74));
    st.up = above >= least || above >= below;
    const h = Math.round(clamp(st.up ? above : below, least, ideal));
    holo.classList.toggle('card__holo--up', st.up);
    holo.classList.toggle('card__holo--down', !st.up);
    holo.style.height = h + 'px';
    const iw = w - 2, ih = h - 1;  // inside the panel's frame (it has none against the card)
    if (!REDUCED && (st.w !== iw || st.h !== ih || !st.canvas)) size(st, iw, ih);
    st.w = iw; st.h = ih;
    st.rgb = getComputedStyle(card).getPropertyValue('--fx-rgb').trim() || '0, 212, 170';
  }

  function size(st, w, h) {
    if (!st.canvas) {
      st.canvas = document.createElement('canvas');
      st.holo.appendChild(st.canvas);
      st.ctx = st.canvas.getContext('2d');
    }
    st.dpr = Math.min(window.devicePixelRatio || 1, 2);
    st.canvas.width = Math.round(w * st.dpr);
    st.canvas.height = Math.round(h * st.dpr);
    st.cols = Math.ceil(w / CW);
    st.rows = Math.ceil(h / CH);
    const n = st.cols * st.rows;
    st.t = new Float32Array(n);
    st.ch = new Uint8Array(n);
    st.rnd = new Float32Array(n);
    for (let i = 0; i < n; i++) { st.ch[i] = (Math.random() * GLYPHS.length) | 0; st.rnd[i] = Math.random(); }
  }

  // Reveal order: out from the card's edge, from where the pointer came in, with a ripple of noise
  function order(st) {
    const { cols, rows, t } = st;
    const s1 = Math.random() * 6.28, s2 = Math.random() * 6.28;
    for (let r = 0; r < rows; r++) {
      const e = st.up ? 1 - (r + 0.5) / rows : (r + 0.5) / rows;
      for (let c = 0; c < cols; c++) {
        const x = (c + 0.5) / cols;
        const n = 0.5 + 0.25 * Math.sin(c * 0.37 + r * 0.21 + s1) + 0.25 * Math.sin(c * 0.13 - r * 0.41 + s2);
        t[r * cols + c] = 0.68 * e + 0.14 * Math.abs(x - st.px) + 0.12 * n + 0.06 * st.rnd[r * cols + c];
      }
    }
  }

  function holoIn(st, e) {
    const { card, holo, tile } = st;
    if (st.R <= 0.001) {
      place(st);
      if (e) {
        const r = card.getBoundingClientRect();
        st.px = clamp((e.clientX - r.left) / r.width, 0, 1);
      } else st.px = 0.5;
      if (!REDUCED) order(st);
    }
    if (tile.loading === 'lazy' && !tile.complete) tile.loading = 'eager';
    holo.classList.add('is-on');
    st.dir = 1;
    if (REDUCED) {
      holo.classList.add('is-static');
      holo.style.opacity = '1';
      st.R = 1;
    }
  }

  function holoOff(st) {
    st.R = 0;
    st.dir = 0;
    st.holo.classList.remove('is-on', 'is-static');
    st.holo.style.opacity = '0';
    st.card.classList.remove('is-leaving');
    if (st.ctx) st.ctx.clearRect(0, 0, st.canvas.width, st.canvas.height);
    if (st.codeWhenOff) {
      st.codeWhenOff = false;
      if (focusing && st.card !== active && isLive(st.card)) codeFromOrigin(st.card, 0);
    }
  }

  // --- Category line decodes out of glyphs (monospace, so nothing reflows) ---
  function decode(st) {
    if (REDUCED || !st.cat) return;
    cancelAnimationFrame(st.decodeRaf);
    const text = st.catText, el = st.cat, start = performance.now(), D = 520;
    const step = (now) => {
      const k = Math.min(1, (now - start) / D);
      const settled = Math.floor(k * text.length);
      let s = text.slice(0, settled);
      for (let i = settled; i < text.length; i++) {
        const ch = text[i];
        s += ch === ' ' || ch === '\u00b7' ? ch : DECODE[(Math.random() * DECODE.length) | 0];
      }
      el.textContent = s;
      if (k < 1) st.decodeRaf = requestAnimationFrame(step);
      else el.textContent = text;
    };
    st.decodeRaf = requestAnimationFrame(step);
  }

  // --- Tilt and rim light follow the pointer ---
  function tiltTo(st, e) {
    if (REDUCED) return;
    const r = st.card.getBoundingClientRect();
    const x = clamp((e.clientX - r.left) / r.width, -0.25, 1.25);
    const y = clamp((e.clientY - r.top) / r.height, -1.5, 2.5);
    st.tilt.ty = (clamp(x, 0, 1) - 0.5) * 7;
    st.tilt.tx = -(clamp(y, 0, 1) - 0.5) * 5;
    st.tilt.tmx = x * 100;
    st.tilt.tmy = y * 100;
    kick();
  }

  // --- Drawing ---
  let scratch = null, sctx = null;
  function scratchFor(w, h) {
    if (!scratch) { scratch = document.createElement('canvas'); sctx = scratch.getContext('2d'); }
    if (scratch.width < w || scratch.height < h) {
      scratch.width = Math.max(scratch.width, w);
      scratch.height = Math.max(scratch.height, h);
    }
    return sctx;
  }

  const ready = (img) => img.complete && img.naturalWidth > 0;

  function cover(ctx, img, w, h, y, sh, dx) {
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const s = Math.max(w / iw, h / ih);
    const sx = (iw - w / s) / 2, sy = (ih - h / s) / 2;
    if (y === undefined) ctx.drawImage(img, sx, sy, w / s, h / s, 0, 0, w, h);
    else ctx.drawImage(img, sx, sy + y / s, w / s, sh / s, dx, y, w, sh);
  }

  function draw(st, now) {
    const { ctx, w, h, dpr, cols, rows, t, ch, rnd, tile, rgb } = st;
    const img = ready(tile) ? tile : null;
    const f = ease(st.R);
    const P = f * (1 + BAND);
    const open = clamp(f * 2.4, 0, 1);

    // The frame unfolds out of the card's edge ahead of the picture
    const gap = (1 - open) * h - open * 60;
    st.holo.style.clipPath = st.up ? `inset(${gap}px -60px -60px -60px)` : `inset(-60px -60px ${gap}px -60px)`;
    st.holo.style.opacity = clamp(f * 5, 0, 1).toFixed(3);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);

    const whole = st.R >= 1 && st.dir >= 0;
    const flicker = whole && now < st.flickerUntil;
    if (whole && !flicker && now >= st.settleUntil) {
      if (img) cover(ctx, img, w, h);
      return;
    }

    const glyphCells = [];
    // 1. Resolved cells show the picture (clipped to whole cells, run by run)
    ctx.save();
    ctx.beginPath();
    for (let r = 0; r < rows; r++) {
      const fl = flicker && (r === st.flickerRow || r === st.flickerRow + 1);
      let run = -1;
      for (let c = 0; c <= cols; c++) {
        const i = r * cols + c;
        const on = c < cols && !fl && P >= t[i] + BAND;
        if (on && run < 0) run = c;
        else if (!on && run >= 0) { ctx.rect(run * CW, r * CH, (c - run) * CW, CH); run = -1; }
        if (c < cols && (fl || (P >= t[i] && P < t[i] + BAND))) glyphCells.push(i);
      }
    }
    ctx.clip();
    if (img) cover(ctx, img, w, h);
    ctx.restore();

    // 2. Cells that just resolved glow for a moment
    if (!whole && img) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < t.length; i++) {
        const age = P - t[i] - BAND;
        if (age >= 0 && age < FRESH) ctx.rect((i % cols) * CW, ((i / cols) | 0) * CH, CW, CH);
      }
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35;
      cover(ctx, img, w, h);
      ctx.restore();
    }

    // 3. The glyph front, tinted by the art underneath (source-in, no read-back)
    ctx.font = '700 9px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (glyphCells.length) {
      const g = scratchFor(Math.ceil(w * dpr), Math.ceil(h * dpr));
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, w, h);
      g.font = ctx.font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff';
      for (const i of glyphCells) {
        if (Math.random() < 0.25) ch[i] = (Math.random() * GLYPHS.length) | 0;
        const b = flicker ? 0.5 : (P - t[i]) / BAND;
        g.globalAlpha = 0.55 + 0.45 * (1 - b);
        g.fillText(GLYPHS[ch[i]], (i % cols) * CW + CW / 2, ((i / cols) | 0) * CH + CH / 2);
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-in';
      if (img) cover(g, img, w, h);
      else { g.fillStyle = `rgb(${rgb})`; g.fillRect(0, 0, w, h); }
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(scratch, 0, 0, w * dpr, h * dpr, 0, 0, w, h);
      ctx.drawImage(scratch, 0, 0, w * dpr, h * dpr, 0, 0, w, h);

      // Its leading edge burns in the card's colour
      ctx.fillStyle = `rgb(${rgb})`;
      for (const i of glyphCells) {
        const b = (P - t[i]) / BAND;
        if (flicker || b > 0.35) continue;
        ctx.globalAlpha = (1 - b / 0.35) * 0.9;
        ctx.fillText(GLYPHS[ch[i]], (i % cols) * CW + CW / 2, ((i / cols) | 0) * CH + CH / 2);
      }
    }

    if (!whole) {
      // 4. Faint static charges the open frame ahead of the front
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgb(${rgb})`;
      for (let r = 0; r < rows; r++) {
        const e = st.up ? 1 - (r + 0.5) / rows : (r + 0.5) / rows;
        if (e > open) continue;
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          if (P >= t[i] || rnd[i] > 0.11) continue;
          if (Math.random() < 0.2) ch[i] = (Math.random() * GLYPHS.length) | 0;
          ctx.globalAlpha = 0.1 + 0.12 * Math.random();
          ctx.fillText(GLYPHS[ch[i]], c * CW + CW / 2, r * CH + CH / 2);
        }
      }

      // 5. Scan line at the front, and a bright edge where the frame is still opening
      const ef = (P - 0.13) / 0.68;
      if (ef > -0.05 && ef < 1.05) {
        const y = st.up ? h * (1 - ef) : h * ef;
        const grad = ctx.createLinearGradient(0, y - 26, 0, y + 26);
        grad.addColorStop(0, `rgba(${rgb}, 0)`);
        grad.addColorStop(0.5, `rgba(${rgb}, 0.2)`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.globalAlpha = 1;
        ctx.fillStyle = grad;
        ctx.fillRect(0, y - 26, w, 52);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.fillRect(0, y - 0.5, w, 1);
      }
      if (open < 1) {
        const y = st.up ? h * (1 - open) : h * open;
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = `rgb(${rgb})`;
        ctx.fillRect(0, y - 1, w, 2);
      }
    }

    // 6. Settling: a few slices of the picture jump sideways for an instant
    if (whole && img && now < st.settleUntil) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      cover(ctx, img, w, h);
      for (let k = 0; k < 3; k++) {
        const sh = 3 + Math.random() * 10, y = Math.random() * (h - sh);
        cover(ctx, img, w, h, y, sh, (Math.random() - 0.5) * 9);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = `rgb(${rgb})`;
        ctx.fillRect(0, y, w, sh);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // --- One loop for every card that's moving ---
  let raf = 0, last = 0, wakeTimer = 0;
  function kick() {
    clearTimeout(wakeTimer);
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }

  function tick(now) {
    raf = 0;
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    let busy = false, wake = Infinity;

    for (const st of S.values()) {
      const tl = st.tilt;
      const moving = !REDUCED && (Math.abs(tl.tx - tl.x) > 0.01 || Math.abs(tl.ty - tl.y) > 0.01 ||
        Math.abs(tl.tmx - tl.mx) > 0.1 || Math.abs(tl.tmy - tl.my) > 0.1);
      if (st.dir === 0 && st.R === 0 && st.card !== active && !moving) continue;
      let dirty = false;

      // Tilt and rim light ease toward the pointer
      const k = 1 - Math.pow(0.0015, dt);
      if (moving) {
        tl.x += (tl.tx - tl.x) * k; tl.y += (tl.ty - tl.y) * k;
        tl.mx += (tl.tmx - tl.mx) * k; tl.my += (tl.tmy - tl.my) * k;
        const s = st.card.style;
        s.setProperty('--fx-rx', tl.x.toFixed(2) + 'deg');
        s.setProperty('--fx-ry', tl.y.toFixed(2) + 'deg');
        s.setProperty('--fx-mx', tl.mx.toFixed(1) + '%');
        s.setProperty('--fx-my', tl.my.toFixed(1) + '%');
        busy = true;
      }
      if (REDUCED) { if (st.dir < 0) holoOff(st); continue; }

      // Materialize / dissolve
      if (st.dir > 0 && st.R < 1) {
        st.R = Math.min(1, st.R + dt / IN);
        if (st.R === 1) { st.settleUntil = now + 220; st.nextFlicker = now + 2200 + Math.random() * 2400; }
        dirty = true;
      } else if (st.dir < 0) {
        st.R = Math.max(0, st.R - dt / OUT);
        if (st.R === 0) { holoOff(st); continue; }
        dirty = true;
      }

      // Now and then a line of the picture flickers back into code
      if (st.card === active && st.R === 1) {
        if (now >= st.nextFlicker) {
          st.flickerUntil = now + 130;
          st.flickerRow = (Math.random() * (st.rows - 1)) | 0;
          st.nextFlicker = now + 2200 + Math.random() * 2600;
        }
        if (now < st.flickerUntil || now < st.settleUntil) { dirty = true; st.glitched = true; }
        else if (st.glitched) { dirty = true; st.glitched = false; }
        else wake = Math.min(wake, st.nextFlicker);
      }

      if (dirty && st.ctx) { draw(st, now); busy = true; }
    }

    if (busy) raf = requestAnimationFrame(tick);
    else if (wake < Infinity) wakeTimer = setTimeout(kick, Math.max(16, wake - performance.now()));
  }
})();
