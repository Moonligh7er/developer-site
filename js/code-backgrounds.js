/* ============================================================
   CODE BACKGROUNDS — full-page animated code-character backgrounds
   Same look as the jellyfish (a soft scene re-drawn as 0s, 1s and
   code symbols coloured by the scene underneath), built for sitting
   behind page content.

   USAGE in HTML (anywhere in <body>):
     <canvas data-code-bg="constellation"></canvas>
     <script src="js/code-backgrounds.js"></script>

   The canvas is pinned to the viewport behind everything
   (position:fixed, z-index:-1, no pointer events).

   AVAILABLE SCENES (data-code-bg):
     "constellation"  — drifting star map; amber signals hop node to node
     "mycelium"       — networks grow from seeds and flash where they meet
     "helix"          — triple helix turning on a diagonal axis
     "bonfire"        — beach bonfire at night under the stars and the moon, waves breaking on the sand
     "bonfire-runners" — the same beach, with two people and two dogs running the shoreline on a loop
     "vines-and-chains" — twin double helixes: flowering vines (left), chains, barbed wire and padlocks (right)
     "jellyfish"      — Code Ocean: jellyfish rising through light shafts (painted scene)
     "mushroom-cloud" — a slow, rolling mushroom cloud (painted scene)
   Showpieces: brighter, one big subject, made for heroes and stills as well as backgrounds:
     "black-hole"     — an observation deck facing a feeding black hole: bent light, torn gas, eruptions, jets
     "magnetar"       — the same deck under a magnetar: characters turn with the polarized light, field loops, starquakes
     "star-death"     — a supergiant boils, collapses, explodes and leaves a feeding black hole; two minutes a round
     "eclipse"        — over a city, every phase in order: sun rays, crescent, diamond, corona, and back
     "living-earth"   — the night side turning: city lights, auroras, signals between cities
     "hedge-maze"     — one flashlight; each time it swings back, the statue is closer
     "sleeping-mind"  — a sleeper whose head opens into the sea, jellyfish drifting out
     "the-pour"       — a colour-changing cocktail poured in a lit bar
     "great-tree"     — Yggdrasil between two mirrored worlds; its pulse bounces from heart to tips and back
     "jellyfish-hero" — compass and mauve stinger jellyfish rising slowly, their arms and tentacles made of a galaxy
     "bonfire-hero"   — the beach at full scale: tall fire, moon path, glowing surf
     "mycelium-waking" — a pulse runs through the threads and wakes the mushrooms
     "chains-to-flowers" — one helix, chain below, flowering vine above

   OPTIONS:
     data-intensity="0.7"  — scene brightness, 0..1 (default 0.7)
     data-cell="7"         — character cell size in px (default 7)
     style="z-index:-2"    — kept if set; otherwise the canvas sits at z-index -1

   Scenes paint light straight into a per-cell colour grid instead of
   reading pixels back from a canvas (getImageData), so browsers that
   randomise read-back (Firefox resistFingerprinting, Brave) render the
   same frames as Chrome. The character layer is drawn once; each frame
   only uploads a small colour+alpha image and stretches it over it.
   Painted scenes (the jellyfish, the mushroom cloud) keep their original
   canvas drawing code; the renderer samples one pixel per character on
   the GPU (drawImage, smoothing off) and applies their brightness curve
   as an SVG filter, so they never read pixels back either.
   Freezes to a still frame under prefers-reduced-motion.
   ============================================================ */
(function () {
  'use strict';

  const PALETTE = {
    void:  '#07070d',
    teal:  [0, 212, 170],
    violet:[139, 92, 246],
    amber: [212, 160, 32],
    rose:  [196, 74, 138],
  };

  const BINARY = '01', SYMBOLS = '{}[]<>():;=+-*/|!~∞∅∆∇⊕◇◆';
  const THEME = { constellation: '·+*×∘°', mycelium: '/\\|-_.,:;', helix: '∞~=|:·', bonfire: '^~*.,:', 'bonfire-runners': '^~*.,:', 'vines-and-chains': '@&%~§',
    'black-hole': '~=≈:·°', 'star-death': '~≈*:·°', magnetar: '~≈|:·°', eclipse: '|/\\°·*', 'living-earth': '·:+°~', 'hedge-maze': '#%&:.', 'sleeping-mind': '~≈.°z', 'the-pour': '~≈°o:', 'great-tree': 'YV|/\\*',
    'jellyfish-hero': '~≈.:|°', 'bonfire-hero': '^~*.,:', 'mycelium-waking': '/\\|.,°', 'chains-to-flowers': '@&%~§' };
  // painted scenes keep the character mix they were made with: [characters, share]
  const CHARSETS = {
    jellyfish: [['01{}[]<>():;=+-*/|!~アイウエオカキクケコサシスセソ∞∅∆∇⊕◇◆', .6], ['~≈∿-=.:;_|/\\', .4]],
    'mushroom-cloud': [['01{}[]<>():;=+-*/|!~#@_アイウカキ∞◇◆□∆∇⊕⊗', 1]],
  };
  // Showpieces are drawn by their characters alone. Which character a cell carries follows how much
  // light falls on it: specks in the dark, code in the middle, dense kana, runes and signs at the core.
  const INK = ['.·:-~,;', '01{}[]<>()=+*/|!∞∆∇⊕◇', 'アイウエオカキクケコサシスセソ01#%&@ΨΩΞΦᚠᚦᚱᛉᛟᛞᛗ◆⊗',
    '|│¦!', '-=—~', '/⟋', '\\⟍'];   // the last four follow an outline: upright, level, rising, falling
  const GLYPHS = [...new Set(INK.join('') + BINARY + SYMBOLS + Object.values(THEME).join('') + Object.values(CHARSETS).flat(2).filter(x => typeof x === 'string').join(''))];
  const GLYPH_INDEX = new Map(GLYPHS.map((g, i) => [g, i]));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // Smooth, saturating brightness curve (a stepped boost makes dim gradients blotchy).
  const tone = br => 255 * (1 - Math.exp(-br / 95));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- light field ----------
  class Field {
    constructor(cols, rows, cell) { this.cols = cols; this.rows = rows; this.cell = cell; this.d = new Float32Array(cols * rows * 3); }
    clear() { this.d.fill(0); }
    // soft radial light, (1-t²)² falloff; additive like canvas 'lighter'
    glow(x, y, r, c, a) {
      const s = this.cell, cx = x / s - .5, cy = y / s - .5, R = Math.max(1.5, r / s), R2 = R * R, { cols, rows, d } = this;
      const i0 = Math.max(0, Math.ceil(cx - R)), i1 = Math.min(cols - 1, Math.floor(cx + R));
      const j0 = Math.max(0, Math.ceil(cy - R)), j1 = Math.min(rows - 1, Math.floor(cy + R));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const q = ((i - cx) ** 2 + (j - cy) ** 2) / R2; if (q >= 1) continue;
        const w = a * (1 - q) * (1 - q), k = (j * cols + i) * 3; d[k] += c[0] * w; d[k + 1] += c[1] * w; d[k + 2] += c[2] * w;
      }
    }
    // disc with an antialiased rim so moving strokes fade cells in/out instead of popping
    disc(cx, cy, R, c, a) {
      const { cols, rows, d } = this, E = R + .5;
      const i0 = Math.max(0, Math.ceil(cx - E)), i1 = Math.min(cols - 1, Math.floor(cx + E));
      const j0 = Math.max(0, Math.ceil(cy - E)), j1 = Math.min(rows - 1, Math.floor(cy + E));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const cov = Math.min(1, E - Math.hypot(i - cx, j - cy)); if (cov <= 0) continue;
        const w = a * cov, k = (j * cols + i) * 3; d[k] += c[0] * w; d[k + 1] += c[1] * w; d[k + 2] += c[2] * w;
      }
    }
    // stroke of width w: a row of discs whose overlap sums to `a` on the centre line
    line(x1, y1, x2, y2, w, c, a) {
      const s = this.cell, r = Math.max(.5, w / 2 / s), len = Math.hypot(x2 - x1, y2 - y1) / s;
      const n = Math.max(1, Math.ceil(len / .5)), aa = a * Math.min(1, (len / n) / (2 * r + 1));
      for (let k = 0; k < n; k++) { const t = (k + .5) / n; this.disc((x1 + (x2 - x1) * t) / s - .5, (y1 + (y2 - y1) * t) / s - .5, r, c, aa); }
    }
    // filled dot of radius r, in page pixels (disc works in cells)
    dot(x, y, r, c, a) { this.disc(x / this.cell - .5, y / this.cell - .5, Math.max(.5, r / this.cell), c, a); }
    // darken under a tapered capsule p→q (radii r1→r2, page px): light there is multiplied by 1 − k·coverage
    shade(p, q, r1, r2, k) {
      const s = this.cell, { cols, d } = this;
      capsule(cols, this.rows, p[0] / s - .5, p[1] / s - .5, q[0] / s - .5, q[1] / s - .5, Math.max(.5, r1 / s), Math.max(.5, r2 / s), (i, j, cov) => {
        const m = 1 - k * cov, f = (j * cols + i) * 3; d[f] *= m; d[f + 1] *= m; d[f + 2] *= m;
      });
    }
  }

  // Visit the cells under a tapered capsule (cell units: centre line a→b, radius ra→rb) with an
  // antialiased rim: fn(i, j, coverage 0..1).
  function capsule(cols, rows, ax, ay, bx, by, ra, rb, fn) {
    const E = Math.max(ra, rb) + .5, vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx) - E)), i1 = Math.min(cols - 1, Math.floor(Math.max(ax, bx) + E));
    const j0 = Math.max(0, Math.ceil(Math.min(ay, by) - E)), j1 = Math.min(rows - 1, Math.floor(Math.max(ay, by) + E));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const u = L2 ? Math.min(1, Math.max(0, ((i - ax) * vx + (j - ay) * vy) / L2)) : 0;
      const cov = Math.min(1, ra + (rb - ra) * u + .5 - Math.hypot(i - ax - vx * u, j - ay - vy * u));
      if (cov > 0) fn(i, j, cov);
    }
  }

  // One figure's paint buffer (premultiplied colour + coverage) over a small window of cells.
  // Parts are painted "over" each other, so a near arm hides the body behind it instead of
  // adding up to a brighter blob; the finished figure is then laid over the field, hiding what
  // is behind it (a runner in front of the surf).
  class Layer {
    constructor(cell) { this.cell = cell; this.d = new Float32Array(0); }
    begin(x0, y0, x1, y1) {
      const s = this.cell; this.i0 = Math.floor(x0 / s); this.j0 = Math.floor(y0 / s);
      this.w = Math.floor(x1 / s) - this.i0 + 2; this.h = Math.floor(y1 / s) - this.j0 + 2;
      const n = this.w * this.h * 4; if (this.d.length < n) this.d = new Float32Array(n); else this.d.fill(0, 0, n);
      return this;
    }
    cap(p, q, r1, r2, c, a) {
      const s = this.cell, d = this.d, w = this.w;
      capsule(w, this.h, p[0] / s - .5 - this.i0, p[1] / s - .5 - this.j0, q[0] / s - .5 - this.i0, q[1] / s - .5 - this.j0, Math.max(.5, r1 / s), Math.max(.5, r2 / s), (i, j, cov) => {
        const al = Math.min(1, a * cov), k = (j * w + i) * 4;
        d[k] += (c[0] - d[k]) * al; d[k + 1] += (c[1] - d[k + 1]) * al; d[k + 2] += (c[2] - d[k + 2]) * al; d[k + 3] += (1 - d[k + 3]) * al;
      });
    }
    dot(x, y, r, c, a) { this.cap([x, y], [x, y], r, r, c, a); }
    // lay the finished figure over the field at opacity a
    over(F, a) {
      const { cols, rows, d: fd } = F, d = this.d, w = this.w;
      for (let j = 0; j < this.h; j++) {
        const fj = this.j0 + j; if (fj < 0 || fj >= rows) continue;
        for (let i = 0; i < w; i++) {
          const fi = this.i0 + i, k = (j * w + i) * 4, A = d[k + 3] * a; if (fi < 0 || fi >= cols || A <= 0) continue;
          const f = (fj * cols + fi) * 3;
          fd[f] = fd[f] * (1 - A) + d[k] * a; fd[f + 1] = fd[f + 1] * (1 - A) + d[k + 1] * a; fd[f + 2] = fd[f + 2] * (1 - A) + d[k + 2] * a;
        }
      }
    }
  }

  // Two-bone IK: the joint between root p and target q (bone lengths l1, l2), bent to the +x side
  // of the p→q line when bend = 1 (a knee, a dog's stifle) or the −x side when bend = −1 (a dog's
  // elbow). Returns [joint, end]; end falls short of q when q is out of reach.
  function ik(p, q, l1, l2, bend) {
    const dx = q[0] - p[0], dy = q[1] - p[1], d0 = Math.hypot(dx, dy) || 1e-6, ux = dx / d0, uy = dy / d0;
    const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, d0));
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    return [[p[0] + ux * a + uy * h * bend, p[1] + uy * a - ux * h * bend], [p[0] + ux * d, p[1] + uy * d]];
  }
  // Catmull-Rom through keyframes [[s, v1, v2…], …]: s ascending, the first and last rows are lead-in
  // and lead-out (they only shape the curve's ends). Returns [v1, v2…] at s.
  const cr = (a, b, c, d, u) => b + .5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  function keyed(K, s) {
    let i = 1; while (i < K.length - 3 && s > K[i + 1][0]) i++;
    const a = K[i - 1], b = K[i], c = K[i + 1], d = K[i + 2], u = Math.min(1, Math.max(0, (s - b[0]) / (c[0] - b[0])));
    const out = []; for (let j = 1; j < b.length; j++) out.push(cr(a[j], b[j], c[j], d[j], u)); return out;
  }
  const lerp2 = (p, q, u) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
  const dim = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  // point `len` px from p at angle `ang`, measured from straight down; positive leans toward +x
  const at = (p, ang, len) => [p[0] + Math.sin(ang) * len, p[1] + Math.cos(ang) * len];
  const seg = (F, p, q, w, c, a) => F.line(p[0], p[1], q[0], q[1], w, c, a);
  // fill every cell of the field with colour c(y) at alpha a(y), one row at a time
  function wash(F, fn) {
    const { cols, rows, d, cell } = F;
    for (let j = 0; j < rows; j++) {
      const [c, a] = fn((j + .5) * cell);
      for (let i = 0; i < cols; i++) { const k = (j * cols + i) * 3; d[k] += c[0] * a; d[k + 1] += c[1] * a; d[k + 2] += c[2] * a; }
    }
  }

  // ---------- scenes ----------
  class Constellation {
    init(W, H) {
      const n = Math.round(Math.min(170, Math.max(40, W * H / 9000)));
      this.nodes = Array.from({ length: n }, () => ({ x0: rnd(0, W), y0: rnd(0, H), ax: rnd(8, 30), ay: rnd(8, 30), f: rnd(.05, .18), ph: rnd(0, 6.28), m: Math.random() < .12 ? 1.8 : rnd(.6, 1.1) }));
      this.pulses = []; this.spawn = 0;
    }
    pos(n, t) { return [n.x0 + Math.sin(t * n.f + n.ph) * n.ax, n.y0 + Math.cos(t * n.f * .8 + n.ph) * n.ay]; }
    step(dt, t, W, H) {
      this.D = Math.min(170, Math.max(W, H) * .2); this.P = this.nodes.map(n => this.pos(n, t));
      this.spawn -= dt;
      if (this.spawn <= 0 && this.pulses.length < 16) { this.spawn = .3; const a = Math.floor(rnd(0, this.nodes.length)), b = this.near(a); if (b >= 0) this.pulses.push({ a, b, p: 0, hops: Math.floor(rnd(3, 7)) }); }
      for (const q of this.pulses) {
        q.p += dt * 1.1;
        if (q.p >= 1) { const nx = this.near(q.b, q.a); if (q.hops-- > 0 && nx >= 0) { q.a = q.b; q.b = nx; q.p = 0; } else q.dead = true; }
      }
      this.pulses = this.pulses.filter(q => !q.dead);
    }
    near(i, not) {
      const c = [], [x, y] = this.P[i];
      this.P.forEach(([px, py], j) => { if (j !== i && j !== not && Math.hypot(px - x, py - y) < this.D) c.push(j); });
      return c.length ? c[Math.floor(Math.random() * c.length)] : -1;
    }
    draw(F, W, H, p, t, cell) {
      const P = this.P, D = this.D;
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        const d = Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]); if (d > D) continue;
        F.line(P[i][0], P[i][1], P[j][0], P[j][1], cell, p.c2, Math.pow(1 - d / D, 1.2) * .6);
      }
      this.nodes.forEach((n, i) => F.glow(P[i][0], P[i][1], cell * 2 * n.m, p.c1, .6 + .3 * Math.sin(t * .8 + n.ph)));
      for (const q of this.pulses) {
        const [ax, ay] = P[q.a], [bx, by] = P[q.b], x = ax + (bx - ax) * q.p, y = ay + (by - ay) * q.p, b = Math.max(0, q.p - .35);
        F.line(ax + (bx - ax) * b, ay + (by - ay) * b, x, y, cell, p.c3, .5);
        F.glow(x, y, cell * 3.2, p.c3, .9);
      }
    }
  }

  class Mycelium {
    init(W, H, cell, cols, rows) { this.W = W; this.H = H; this.cell = cell; this.cols = cols; this.rows = rows; this.trail = new Field(cols, rows, cell); this.reset(); }
    reset() {
      const { W, H } = this;
      this.trail.clear(); this.occ = new Uint8Array(this.cols * this.rows);
      this.stepLen = Math.min(2.4, Math.max(1, Math.min(W, H) / 170));
      this.tips = []; this.paths = []; this.pulses = []; this.flashes = []; this.phase = 'grow'; this.timer = 0; this.alpha = 1;
      const seeds = Math.max(2, Math.min(6, Math.round(W / 300)));
      for (let k = 0; k < seeds; k++) {
        const sx = W * ((k + .5) / seeds + rnd(-.08, .08)), sy = H * rnd(.2, .8), m = Math.floor(rnd(4, 7));
        for (let j = 0; j < m; j++) this.tips.push({ x: sx, y: sy, a: j / m * 6.28 + rnd(-.3, .3), life: rnd(160, 300), w: 1.1, gen: 0, seed: k + 1, path: [[sx, sy]] });
      }
    }
    step(dt, t, W, H, p) {
      this.timer += dt;
      if (this.phase === 'grow') {
        const born = [];
        for (const tp of this.tips) {
          tp.a += rnd(-.22, .22);
          const nx = tp.x + Math.cos(tp.a) * this.stepLen, ny = tp.y + Math.sin(tp.a) * this.stepLen;
          this.trail.line(tp.x, tp.y, nx, ny, this.cell * tp.w, mix(p.c1, p.c2, Math.min(1, tp.gen / 4)), .5);
          tp.x = nx; tp.y = ny; tp.life--;
          if (tp.life % 4 < 1) tp.path.push([nx, ny]);
          const ci = Math.floor(ny / this.cell) * this.cols + Math.floor(nx / this.cell), cur = this.occ[ci];
          if (cur && cur !== tp.seed) { this.flashes.push({ x: nx, y: ny, a: 1 }); tp.dead = true; }
          else if (ci >= 0 && ci < this.occ.length) this.occ[ci] = tp.seed;
          if (Math.random() < .014 && this.tips.length + born.length < 320 && tp.gen < 6)
            born.push({ x: nx, y: ny, a: tp.a + (Math.random() < .5 ? -1 : 1) * rnd(.4, .9), life: tp.life * .75 + 30, w: Math.max(.55, tp.w * .82), gen: tp.gen + 1, seed: tp.seed, path: [[nx, ny]] });
          if (tp.life <= 0 || nx < -10 || ny < -10 || nx > W + 10 || ny > H + 10) tp.dead = true;
          if (tp.dead) this.paths.push(tp.path);
        }
        this.tips = this.tips.filter(x => !x.dead).concat(born);
        if (!this.tips.length) { this.phase = 'hold'; this.timer = 0; }
      } else if (this.phase === 'hold' && this.timer > 5) { this.phase = 'fade'; this.timer = 0; }
      else if (this.phase === 'fade') { this.alpha = 1 - smooth(0, 3, this.timer); if (this.timer >= 3) this.reset(); }
      const all = this.paths.concat(this.tips.map(x => x.path)).filter(x => x.length > 3);
      if (all.length && this.pulses.length < 22 && Math.random() < dt * 8) { const path = all[Math.floor(Math.random() * all.length)]; this.pulses.push({ path, i: path.length - 1 }); }
      for (const q of this.pulses) { q.i -= dt * 30; if (q.i <= 0) q.dead = true; }
      this.pulses = this.pulses.filter(q => !q.dead);
      for (const f of this.flashes) f.a -= dt * .6;
      this.flashes = this.flashes.filter(f => f.a > 0);
    }
    draw(F, W, H, p, t, cell) {
      const a = this.alpha * .8, src = this.trail.d, dst = F.d;
      for (let k = 0; k < dst.length; k++) dst[k] += Math.min(255, src[k]) * a;
      for (const tp of this.tips) F.glow(tp.x, tp.y, cell * 2.4, p.c1, .8 * this.alpha);
      for (const q of this.pulses) {
        const f = Math.max(0, q.i), i0 = Math.floor(f), i1 = Math.min(q.path.length - 1, i0 + 1), u = f - i0;
        F.glow(q.path[i0][0] + (q.path[i1][0] - q.path[i0][0]) * u, q.path[i0][1] + (q.path[i1][1] - q.path[i0][1]) * u, cell * 2.6, p.c3, .75 * this.alpha);
      }
      for (const f of this.flashes) F.glow(f.x, f.y, cell * 7 * (1.4 - f.a * .4), p.c3, f.a * this.alpha);
    }
  }

  // Three strands 120° apart winding round one axis that runs bottom-left to
  // top-right and slowly turns in 3D. Each strand has its own colour (teal,
  // violet, rose); front strands are brighter and fatter; triangular rungs tie
  // all three together at intervals.
  class Helix {
    init() { this.pulses = Array.from({ length: 7 }, (_, i) => ({ k: i % 3, u: Math.random(), sp: rnd(.03, .055) })); }
    geom(W, H, t) {
      const ang = -.5 + .06 * Math.sin(t * .05), len = Math.hypot(W, H) * 1.15;
      return {
        cx: W * (.5 + .04 * Math.sin(t * .07)), cy: H * (.5 + .04 * Math.sin(t * .09)),
        dx: Math.cos(ang), dy: Math.sin(ang), len,
        R: Math.min(Math.min(W, H) * .17, 170), freq: (Math.PI * 2) / Math.min(len * .32, 560), spin: t * .5,
      };
    }
    pt(g, u, k, t) {
      const s = (u - .5) * g.len, th = s * g.freq + g.spin + k * Math.PI * 2 / 3;
      const off = Math.cos(th) * g.R + Math.sin(u * 2.4 + t * .21) * g.R * .3;
      // viewed slightly off-axis: depth slides points along the axis, so the
      // cross-section is an ellipse and all three strands stay apart
      const z = Math.sin(th), sa = s + z * g.R * .18;
      return [g.cx + g.dx * sa - g.dy * off, g.cy + g.dy * sa + g.dx * off, z];
    }
    step(dt) { for (const q of this.pulses) q.u = (q.u + q.sp * dt) % 1; }
    draw(F, W, H, p, t, cell) {
      const g = this.geom(W, H, t), cols = [p.c1, p.c2, p.c4], N = Math.ceil(g.len / 6);
      for (let i = 0; i <= N; i += 8) {
        const P = [0, 1, 2].map(k => this.pt(g, i / N, k, t));
        for (let k = 0; k < 3; k++) { const a = P[k], b = P[(k + 1) % 3], depth = (a[2] + b[2]) * .25 + .5; F.line(a[0], a[1], b[0], b[1], cell * .8, mix(cols[k], cols[(k + 1) % 3], .5), .14 + .2 * depth); }
      }
      for (let k = 0; k < 3; k++) {
        let prev = this.pt(g, 0, k, t);
        for (let i = 1; i <= N; i++) {
          const cur = this.pt(g, i / N, k, t), depth = cur[2] * .5 + .5;
          F.line(prev[0], prev[1], cur[0], cur[1], cell * (1 + .8 * depth), cols[k], .38 + .45 * depth);
          if (depth > .6) F.glow(cur[0], cur[1], cell * 2.6, cols[k], .025 * depth);
          prev = cur;
        }
      }
      for (const q of this.pulses) { const [x, y, z] = this.pt(g, q.u, q.k, t); F.glow(x, y, cell * (2.5 + 1.5 * (z * .5 + .5)), p.c3, .45 + .45 * (z * .5 + .5)); }
    }
  }

  // A jogger facing right, from motion-capture-style keyframes: the thigh's swing and the knee's
  // bend over one stride (phase 0 = that foot lands). While a foot is down it is pinned to the sand
  // and the leg is solved with IK, so planted feet never slide; the heel peels up before toe-off,
  // the hips dip at each landing and rise in the flight between steps. Arms swing against the legs
  // with bent elbows, and shoulders and hips counter-rotate. All lengths are fractions of height S.
  const RUN = {
    stride: 1, duty: .34, hip: .5, bob: .015, lean: .14, thigh: .25, shin: .25, ankle: .035, toe: .065, peel: .6,
    // [phase, thigh angle (rad, + forward of vertical), knee bend (rad)]
    leg: [[-.05, .5, .32], [0, .38, .35], [.15, .09, .7], [.34, -.31, .35], [.45, -.26, 1.05], [.55, 0, 1.66], [.65, .44, 1.66],
      [.75, .7, 1.22], [.85, .73, .61], [.95, .5, .32], [1, .38, .35], [1.15, .09, .7]],
    // through the swing: how far the toe points down past square to the shin (rad)
    point: [[-.1, .8], [0, .75], [.3, .8], [.6, .35], [.85, .05], [1, -.12], [1.1, -.12]],
  };
  // where the ankle sits relative to the hip at phase φ, with the leg swung freely (×S)
  function runFK(φ) {
    const [th, kn] = keyed(RUN.leg, φ), k = [Math.sin(th) * RUN.thigh, Math.cos(th) * RUN.thigh];
    return [k[0] + Math.sin(th - kn) * RUN.shin, k[1] + Math.cos(th - kn) * RUN.shin];
  }
  const LAND = runFK(0)[0];   // the foot lands this far ahead of the hip

  // One leg of a runner whose body is at x: the ankle, knee and foot direction for leg phase φ.
  function runLeg(hipJ, x, g, S, φ) {
    // a planted foot: the ankle where it landed, or, once the heel peels up, swung up round the toe
    const R = RUN, peelMax = R.peel, stanceAt = (ph, ψ) => [x + (LAND - ph * R.stride + R.toe * (1 - Math.cos(ψ))) * S, g - (R.ankle + R.toe * Math.sin(ψ)) * S];
    let tgt, ψ, s = -1;
    if (φ < R.duty) {
      // heel strike, flat foot, then the heel peels up around the toe
      ψ = φ < .05 ? -.12 * (1 - φ / .05) : peelMax * smooth(.2, R.duty, φ);
      tgt = stanceAt(φ, Math.max(0, ψ));
    } else {
      s = (φ - R.duty) / (1 - R.duty);
      const fk = runFK(φ), free = [hipJ[0] + fk[0] * S, hipJ[1] + fk[1] * S];
      tgt = lerp2(stanceAt(φ, peelMax), free, smooth(0, .1, s));                        // leaving the ground where it was
      tgt = lerp2(tgt, [x + (LAND + (1 - φ) * R.stride) * S, g - R.ankle * S], smooth(.8, 1, s));   // landing on its mark
    }
    const [knee, ankle] = ik(hipJ, tgt, R.thigh * S, R.shin * S, 1);
    if (s >= 0) {
      // in the air the foot follows the shin, toe pointed, then squares up to land
      const ux = (ankle[0] - knee[0]) / (R.shin * S), uy = (ankle[1] - knee[1]) / (R.shin * S), q = keyed(R.point, s)[0] - Math.PI / 2;
      const free = Math.atan2(ux * Math.sin(q) + uy * Math.cos(q), ux * Math.cos(q) - uy * Math.sin(q));
      ψ = free + (peelMax - free) * (1 - smooth(0, .15, s)) + (-.12 - free) * smooth(.88, 1, s);
    }
    const f = [Math.cos(ψ), Math.sin(ψ)], sole = [ankle[0], ankle[1] + .008 * S];
    return { knee, ankle, heel: [sole[0] - f[0] * .02 * S, sole[1] - f[1] * .02 * S], toe: [sole[0] + f[0] * .075 * S, sole[1] + f[1] * .075 * S] };
  }

  // A runner in a hoodie and shorts, feet on y = g, S tall, near leg at stride phase φ (0..1).
  // col: { hoodie, shorts, skin, shoe, hair }. Drawn into layer Ly, laid over field F at opacity a.
  function person(Ly, F, x, g, S, φ, col, a) {
    const R = RUN, τ = Math.PI * 2, hH = R.hip + R.bob * Math.cos(2 * τ * (φ - .42)), P = [x, g - hH * S];
    const lean = R.lean + .02 * Math.sin(2 * τ * (φ - .1)), up = Math.PI - lean;
    const N = at(P, up, .32 * S), Sh = at(P, up, .27 * S), Hd = at(N, Math.PI - lean * .4, .09 * S);
    Ly.begin(x - .8 * S, g - 1.15 * S, x + .8 * S, g + .06 * S);
    const side = k => {
      const φs = (φ + k * .5) % 1, rot = k ? -1 : 1, c = k ? { hoodie: dim(col.hoodie, .58), shorts: dim(col.shorts, .58), skin: dim(col.skin, .58), shoe: dim(col.shoe, .58) } : col;
      const hipJ = [P[0] + rot * .02 * S * Math.cos(τ * (φ - .82)), P[1]], sh = [Sh[0] + rot * .025 * S * Math.cos(τ * (φ - .38)), Sh[1]];
      const L = runLeg(hipJ, x, g, S, φs);
      // the arm is forward while the leg on the same side is back
      const sw = Math.cos(τ * (φs - .38)), ua = .15 + .5 * sw, fa = ua + 1.3 + .35 * (.5 + .5 * sw);
      const el = at(sh, ua, .165 * S), wr = at(el, fa, .15 * S);
      return {
        leg: () => {
          Ly.cap(hipJ, L.knee, .05 * S, .043 * S, c.skin, 1);
          Ly.cap(L.knee, L.ankle, .043 * S, .027 * S, c.skin, 1);
          Ly.cap(L.heel, L.toe, .028 * S, .024 * S, c.shoe, 1);
          Ly.cap(hipJ, lerp2(hipJ, L.knee, .55), .082 * S, .066 * S, c.shorts, 1);
        },
        arm: () => {
          Ly.cap(sh, el, .04 * S, .036 * S, c.hoodie, 1);
          Ly.cap(el, wr, .036 * S, .03 * S, c.hoodie, 1);
          const hand = at(wr, fa, .02 * S); Ly.dot(hand[0], hand[1], .027 * S, c.skin, 1);
        },
      };
    };
    const near = side(0), far = side(1);
    far.arm(); far.leg();
    Ly.dot(P[0], P[1], .085 * S, col.shorts, 1);                              // seat of the shorts
    Ly.cap(at(P, 0, .03 * S), N, .08 * S, .088 * S, col.hoodie, 1);              // hoodie
    Ly.dot(N[0] - .05 * S, N[1] + .01 * S, .05 * S, dim(col.hoodie, .8), 1);   // hood, bunched behind the neck
    Ly.dot(Hd[0], Hd[1], .07 * S, col.skin, 1);
    Ly.dot(Hd[0] - .022 * S, Hd[1] - .026 * S, .05 * S, col.hair, 1);
    near.leg(); near.arm();
    Ly.over(F, a);
  }

  // A dog in a rotary gallop (near hind, far hind, far fore, near fore, then a gathered
  // suspension with all four tucked under), D tall at the withers, facing right. Paws are pinned
  // while down; the spine flexes as the hind legs reach forward and stretches as the front legs
  // reach out, the body pitches over the front feet and back over the hind, the head stays steadier
  // than the body, the ears bounce and the tail streams out behind. Lengths are fractions of D.
  const GALLOP = {
    stride: 1.9, duty: .3, land: .32,
    legs: [{ off: .08, hind: true, far: true }, { off: .4, hind: false, far: true }, { off: 0, hind: true, far: false }, { off: .48, hind: false, far: false }],
    // swing paths for the paw: [s, x ahead of the shoulder or hip, height] (first and last rows are lead-in/out)
    fore: [[-.12, -.09, 0], [0, -.25, 0], [.2, -.33, .13], [.45, -.08, .24], [.7, .3, .2], [.88, .42, .07], [1, .32, 0], [1.12, .16, 0]],
    hind: [[-.12, -.09, 0], [0, -.25, 0], [.2, -.42, .15], [.45, -.17, .21], [.7, .24, .16], [.88, .38, .06], [1, .32, 0], [1.12, .16, 0]],
    // where the wrist (front) or hock (hind) sits relative to the paw: folded back after lift-off, reaching before landing
    wrist: [[-.1, -.02, -.1], [0, -.02, -.1], [.2, .09, -.05], [.45, .07, -.08], [.75, -.06, -.08], [1, -.02, -.1], [1.1, -.02, -.1]],
    hock: [[-.1, -.07, -.18], [0, -.08, -.17], [.2, .12, -.13], [.45, .03, -.18], [.75, -.1, -.15], [1, -.07, -.18], [1.1, -.07, -.18]],
  };
  function dog(Ly, F, x, g, D, φ, fur, a) {
    const G = GALLOP, τ = Math.PI * 2, bob = .05 * D * Math.cos(τ * (φ - .88)), pitch = .08 * Math.cos(τ * (φ - .05)), flex = Math.cos(τ * (φ - .9));
    const c = [x, g - .72 * D - bob], cs = Math.cos(pitch), sn = Math.sin(pitch), rp = (dx, dy) => [c[0] + dx * cs + dy * sn, c[1] - dx * sn + dy * cs];
    const half = .4 * D * (1 - .07 * flex), shJ = rp(half, 0), hipJ = rp(-half, 0), mid = rp(0, -.06 * D * flex);
    Ly.begin(x - 1.25 * D, g - 1.45 * D, x + 1.15 * D, g + .06 * D);
    const leg = L => {
      const φl = ((φ - L.off) % 1 + 1) % 1, root = L.hind ? hipJ : shJ, base = x + (L.hind ? -.4 : .4) * D, col = L.far ? dim(fur, .58) : fur;
      let paw, off;
      if (φl < G.duty) { paw = [base + (G.land - φl * G.stride) * D, g - .035 * D]; off = L.hind ? [-.07, -.18] : [-.02, -.1]; }
      else {
        const s = (φl - G.duty) / (1 - G.duty), [px, ph] = keyed(L.hind ? G.hind : G.fore, s);
        paw = [base + px * D, g - (.035 + ph) * D]; off = keyed(L.hind ? G.hock : G.wrist, s);
      }
      const tgt = [paw[0] + off[0] * D, paw[1] + off[1] * D];
      if (L.hind) {
        const [stifle, hock] = ik(root, tgt, .32 * D, .32 * D, 1);
        Ly.cap(root, stifle, .12 * D, .075 * D, col, 1); Ly.cap(stifle, hock, .07 * D, .05 * D, col, 1); Ly.cap(hock, paw, .048 * D, .045 * D, col, 1);
      } else {
        const [elbow, wrist] = ik(root, tgt, .33 * D, .38 * D, -1);
        Ly.cap(root, elbow, .09 * D, .065 * D, col, 1); Ly.cap(elbow, wrist, .06 * D, .05 * D, col, 1); Ly.cap(wrist, paw, .05 * D, .048 * D, col, 1);
      }
    };
    for (const L of G.legs) if (L.far) leg(L);
    let tp = rp(-.5 * D, -.1 * D);                                    // tail, from the croup
    for (let k = 0; k < 3; k++) { const q = at(tp, -2.05 + .25 * Math.sin(τ * φ - k * .9) - k * .1, .16 * D); Ly.cap(tp, q, (.055 - .012 * k) * D, (.045 - .012 * k) * D, fur, 1); tp = q; }
    const hq = rp(-.42 * D, -.02 * D), ch = rp(.38 * D, .12 * D);
    Ly.dot(hq[0], hq[1], .19 * D, fur, 1);                            // haunch
    Ly.cap(rp(-.4 * D, 0), mid, .17 * D, .19 * D, fur, 1);            // loin, arching as the spine flexes
    Ly.cap(mid, rp(.32 * D, .04 * D), .19 * D, .21 * D, fur, 1);      // ribs
    Ly.dot(ch[0], ch[1], .19 * D, fur, 1);                            // deep chest
    const nb = rp(.36 * D, -.12 * D), head = [nb[0] + .2 * D, nb[1] - .2 * D + .5 * bob], snout = [head[0] + .21 * D, head[1] + .07 * D];
    Ly.cap(nb, head, .12 * D, .09 * D, fur, 1);
    Ly.dot(head[0], head[1], .13 * D, fur, 1);
    Ly.cap(head, snout, .075 * D, .052 * D, fur, 1);
    Ly.dot(snout[0], snout[1], .03 * D, dim(fur, .35), 1);           // nose
    const flap = .06 * D * Math.cos(τ * (φ - .75));
    Ly.cap([head[0] - .05 * D, head[1] - .08 * D], [head[0] - .13 * D, head[1] + .05 * D - flap], .055 * D, .04 * D, dim(fur, .75), 1);   // ear
    for (const L of G.legs) if (!L.far) leg(L);
    Ly.over(F, a);
  }

  // Two people in hoodies and shorts and their two dogs. off: place in the group (runner
  // heights); dy: depth (negative is farther up the beach, toward the water); sc: size;
  // ph: where in its stride each starts; wob, amp: the dogs ranging ahead and back (kept far
  // enough apart that they never run through each other).
  const RUNNERS = [
    { off: 0, dy: 0, sc: 1, hoodie: 'c1', shorts: 'c2', hair: [72, 50, 42], ph: 0 },
    { off: -1.15, dy: -.018, sc: .94, hoodie: 'c4', shorts: 'c1', hair: [44, 34, 32], ph: .33 },
    { dog: true, off: 1.3, dy: -.008, sc: 1, fur: [214, 168, 96], ph: .11, wob: .7, amp: .35 },
    { dog: true, off: 2.8, dy: .008, sc: .9, fur: [150, 118, 196], ph: .52, wob: 3.3, amp: .25 },
  ];
  const SHOE = [215, 222, 235];
  // star colours by temperature, blue-white to orange, and how common each is
  const STAR_T = [[165, 190, 255], [200, 218, 255], [240, 244, 255], [255, 240, 214], [255, 214, 168], [255, 186, 146]];
  const STAR_W = [.14, .26, .27, .2, .09, .04];
  const starColour = () => { let r = Math.random(); for (let i = 0; i < STAR_T.length; i++) if ((r -= STAR_W[i]) < 0) return STAR_T[i]; return STAR_T[2]; };

  // A bonfire on a beach at night. Above: stars of different colours and brightness that
  // twinkle more near the horizon, the Milky Way with its dark rift, a shooting star now and
  // then, and the moon laying a path on the water. Waves break into foam, wash up the sand and
  // drain back. "bonfire-runners" (BonfireRunners, below) adds two people and two dogs running
  // along the sand, left to right, on a loop, in front of the surf; the firelight warms them
  // and throws their shadows up the beach as they pass.
  class Bonfire {
    get runners() { return false; }
    init(W, H, cell) {
      this.lay = new Layer(cell);
      const n = Math.round(Math.min(380, Math.max(70, W * H / 4200)));
      this.stars = Array.from({ length: n }, () => ({ u: Math.random(), v: Math.random() ** 1.15, m: Math.random() ** 3.2, c: starColour(), ph: rnd(0, 6.28), f1: rnd(1.1, 2.9), f2: rnd(1.7, 4.3) }));
      this.band = Array.from({ length: Math.round(n * 1.6) }, () => ({ s: Math.random(), off: (Math.random() + Math.random() + Math.random() - 1.5) * .1, m: rnd(.1, .42) * Math.random() ** .6, c: starColour() }));
      this.meteor = null; this.nextMeteor = rnd(2, 6);
      this.sparks = []; this.spawn = 0; this.licks = []; this.lickT = 0;
    }
    layout(W, H) {
      const land = W > H;
      return {
        hy: H * .4, sy: H * .565, gy: H * .75,                     // horizon, waterline, where the runners' feet land
        S: Math.min(210, Math.max(70, Math.min(H * .2, W * .27))),    // a runner's height, smaller on narrow screens
        fx: W * (land ? .26 : .5), fy: H * (land ? .88 : .9), fs: Math.min(110, Math.max(38, Math.min(W, H) * .09)),
        mx: W * (land ? .76 : .72), my: H * .13, mr: Math.max(12, Math.min(W, H) * .05),
      };
    }
    // a point on the Milky Way's centre line, s from its lower-left end to its upper-right end
    bandAt(s, W, hy) { return [s * W, hy * (.92 - .86 * s + .12 * Math.sin(Math.PI * s))]; }
    step(dt, t, W, H) {
      const L = this.L = this.layout(W, H);
      this.spawn -= dt;
      while (this.spawn <= 0) {
        this.spawn += .045;
        this.sparks.push({ x: L.fx + rnd(-.3, .3) * L.fs, y: L.fy - L.fs * rnd(.3, .9), vx: rnd(-12, 12), vy: -rnd(40, 95), life: 0, max: rnd(1.4, 3.2), ph: rnd(0, 6.28) });
      }
      for (const s of this.sparks) { s.life += dt; s.x += (s.vx + Math.sin(t * 2.3 + s.ph) * 14) * dt; s.y += s.vy * dt; s.vy *= 1 - .25 * dt; }
      this.sparks = this.sparks.filter(s => s.life < s.max);
      // licks of flame that tear off the tips and vanish as they rise
      this.lickT -= dt;
      if (this.lickT <= 0) { this.lickT = rnd(.08, .22); this.licks.push({ x: L.fx + rnd(-.3, .3) * L.fs, y: L.fy - L.fs * rnd(1, 1.5), vy: -L.fs * rnd(1.6, 2.6), life: 0, max: rnd(.22, .4), ph: rnd(0, 6.28) }); }
      for (const q of this.licks) { q.life += dt; q.y += q.vy * dt; }
      this.licks = this.licks.filter(q => q.life < q.max);
      this.nextMeteor -= dt;
      if (!this.meteor && this.nextMeteor <= 0) {
        const dir = Math.random() < .5 ? 1 : -1, an = rnd(.25, .6);
        this.meteor = { x: rnd(.15, .85) * W, y: rnd(.03, .25) * L.hy, vx: dir * Math.cos(an), vy: Math.sin(an), sp: rnd(520, 900), life: 0, max: rnd(.45, .85) };
        this.nextMeteor = rnd(6, 14);
      }
      const m = this.meteor;
      if (m) { m.life += dt; m.x += m.vx * m.sp * dt; m.y += m.vy * m.sp * dt; if (m.life >= m.max || m.y > L.hy * .95) this.meteor = null; }
    }
    atmosphere(F, p, t, W, H) {
      const { hy, sy } = this.L || this.layout(W, H), sea = mix(p.c1, p.c2, .4), sand = mix(p.c2, p.c4, .55);
      wash(F, y => y < hy ? [mix(p.c2, p.c1, y / hy), .035 + .03 * y / hy]
        : y < sy ? [sea, .06]
        : [sand, .04 + .025 * (y - sy) / (H - sy)]);
    }
    sky(F, W, H, p, t, cell, L) {
      const { hy, mx, my, mr } = L, ext = v => smooth(0, .22, 1 - v), glare = (x, y) => 1 - .9 * Math.exp(-((x - mx) ** 2 + (y - my) ** 2) / (mr * 6) ** 2);
      const snap = v => (Math.floor(v / cell) + .5) * cell;
      // the Milky Way: haze along the band, split by a dark rift, and a dust of faint stars
      const haze = mix(p.c2, [235, 235, 255], .35);
      for (let k = 0; k <= 12; k++) {
        const s = k / 12, [x, y] = this.bandAt(s, W, hy), rift = 1 - .55 * Math.exp(-(((s - .42) / .12) ** 2));
        F.glow(x, y, hy * .3, haze, .055 * rift * ext(y / hy));
      }
      const t0 = this.bandAt(0, W, hy), t1 = this.bandAt(1, W, hy), nl = Math.hypot(t1[0] - t0[0], t1[1] - t0[1]), nx = (t0[1] - t1[1]) / nl, ny = (t1[0] - t0[0]) / nl;
      for (const b of this.band) {
        const [x0, y0] = this.bandAt(b.s, W, hy), x = snap(x0 + nx * b.off * hy * 1.8), y = snap(y0 + ny * b.off * hy * 1.8);
        if (y < 0 || y > hy) continue;
        const rift = 1 - .8 * Math.exp(-((b.off / .03) ** 2)) * Math.exp(-(((b.s - .42) / .14) ** 2));
        F.disc(x / cell - .5, y / cell - .5, .5, b.c, b.m * rift * ext(y / hy) * glare(x, y));
      }
      // stars: most are single faint points; the brightest get a halo and short twinkling spikes
      for (const s of this.stars) {
        const x = snap(s.u * W), y = snap(s.v * hy * .97);
        const tw = 1 + (.15 + .45 * s.v) * Math.sin(t * s.f1 + s.ph) * Math.sin(t * s.f2 + s.ph * 1.7), a = (.1 + .9 * s.m) * tw * ext(s.v) * glare(x, y);
        if (a < .02) continue;
        F.disc(x / cell - .5, y / cell - .5, .5, s.c, s.m < .45 ? a * 1.1 : a);
        if (s.m < .45) continue;
        F.glow(x, y, cell * 1.5, s.c, a * .5);                       // a faint cross of light on the four neighbours
        if (s.m > .9) { const l = cell * (1.6 + 14 * (s.m - .9)), b = a * .3 * tw; F.line(x - l, y, x + l, y, cell * .5, s.c, b); F.line(x, y - l, x, y + l, cell * .5, s.c, b); }
      }
      // a shooting star
      const m = this.meteor;
      if (m) {
        const fade = Math.sin(Math.PI * m.life / m.max), tail = Math.min(m.life, .18) * m.sp;
        for (let k = 0; k < 6; k++) { const a0 = k / 6, a1 = (k + 1) / 6; F.line(m.x - m.vx * tail * a0, m.y - m.vy * tail * a0, m.x - m.vx * tail * a1, m.y - m.vy * tail * a1, cell * .8, [235, 240, 255], .55 * fade * (1 - a0)); }
        F.glow(m.x, m.y, cell * 1.8, [240, 245, 255], .8 * fade);
      }
      // the moon, a little past full, with its seas, hiding the stars behind it
      const moon = mix(p.c1, [235, 240, 255], .55), mare = dim(mix(moon, p.c2, .5), .8);
      F.glow(mx, my, mr * 5.5, moon, .07); F.glow(mx, my, mr * 2.2, moon, .14);
      const Lm = this.lay.begin(mx - mr * 1.2, my - mr * 1.2, mx + mr * 1.2, my + mr * 1.2);
      Lm.dot(mx, my, mr, moon, 1);
      for (const [ox, oy, rr] of [[-.28, -.22, .3], [.2, -.1, .26], [-.02, .3, .2], [.34, .28, .14]]) Lm.dot(mx + ox * mr, my + oy * mr, rr * mr, mare, .55);
      Lm.dot(mx - mr * .62, my, mr * .55, dim(moon, .45), .35);       // the shaded limb
      Lm.over(F, .8);
      return moon;
    }
    draw(F, W, H, p, t, cell) {
      const L = this.L || this.layout(W, H), { hy, sy, gy, S, fx, fy, fs, mx } = L;
      const flick = .82 + .18 * Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1.7);
      const FIRE = p.c3, EMBER = p.c4, foam = mix(p.c1, [235, 245, 255], .35), wet = mix(p.c1, foam, .3);
      const moon = this.sky(F, W, H, p, t, cell, L);

      // sea: dashed swell lines that close up toward the horizon and drift shoreward
      for (let j = 0; j < 9; j++) {
        const v = (j + (t * .06) % 1) / 9, y = hy + (sy - hy) * v * v, c = mix(p.c2, p.c1, v);
        for (let x = 0; x < W; x += 26) {
          const m = Math.sin(x * .013 * (1.6 - v) + j * 1.7 + t * .35);
          if (m > .35) F.line(x, y, x + 22, y, cell * .7, c, (.12 + .2 * v) * (m - .35) / .65);
        }
      }
      // moon path on the water: broken glints on the wave tops that shimmer and slide, widening toward the shore
      for (let k = 0; k < 26; k++) {
        const u = k / 25, y = hy + (sy - hy) * u * u, hw = (4 + 46 * u) * Math.min(1.4, W / 1200), base = (1 - .4 * u) * (1 - .3 * Math.abs(u - .35));
        F.line(mx - hw * .25, y, mx + hw * .25, y, cell * .7, moon, .12 * base);
        for (let d = 0; d < 3; d++) {
          const c = mx + hw * .85 * Math.sin(t * (.9 + .3 * d) + k * 2.3 + d * 2.1), l = hw * (.12 + .1 * (.5 + .5 * Math.sin(t * 1.3 + k + d * 4)));
          F.line(c - l, y, c + l, y, cell * .8, moon, (.15 + .35 * Math.max(0, Math.sin(t * 2.6 + k * 1.9 + d * 2.7))) * base);
        }
      }
      // the shoreline: the tide in and out, and every few seconds a wave that steepens and breaks
      // into foam, washes up the sand, and drains back, leaving the sand wet and shining a moment
      const tide = H * .01 * Math.sin(t * .33), shore = x => sy + tide + H * .005 * Math.sin(x * .011 + t * .5) + H * .003 * Math.sin(x * .027 - t * .8);
      let px = 0, py = shore(0);
      for (let x = 12; x <= W + 12; x += 12) { const y = shore(x); F.line(px, py, x, y, cell * .9, foam, .2 + .12 * (.5 + .5 * Math.sin(x * .045 - t * 1.6))); px = x; py = y; }
      for (const [P, o, run] of [[7.3, 0, .03], [10.1, 4.2, .022]]) {
        const w = ((t + o) / P) % 1, n = x => .55 + .45 * Math.sin(x * .021 + o * 5 + w * 4) * Math.sin(x * .053 + o * 2);
        if (w < .4) {
          const u = w / .4, y0 = sy - (sy - hy) * .16 * (1 - u) ** 1.4, a = .05 + .4 * u * u, wv = x => y0 + H * .003 * Math.sin(x * .02 + o);
          for (let x = 0; x < W; x += 14) F.line(x, wv(x), x + 14, wv(x + 14), cell * (.7 + .5 * u), foam, a * n(x));
        } else {
          const u = (w - .4) / .6, reach = u < .45 ? Math.sin(u / .45 * Math.PI / 2) : 1 - smooth(.45, 1, u), top = run * H, edge = u < .45 ? 1 : 1 - smooth(.6, 1, u);
          const sheet = u < .45 ? .05 : .045 * (1 - smooth(.45, 1, u)), ey = x => shore(x) + top * reach * (.75 + .25 * Math.sin(x * .013 + o * 3));
          for (let x = 0; x <= W; x += 14) {
            const y0 = ey(x), y1 = ey(x + 14), b0 = shore(x), b1 = shore(x + 14);
            F.line(x, y0, x + 14, y1, cell * .9, foam, (.32 - .2 * u) * n(x) * edge);
            F.line(x, (y0 + b0) / 2, x + 14, (y1 + b1) / 2, Math.max(cell, y0 - b0), wet, sheet);
          }
          F.line(mx, shore(mx), mx, ey(mx), cell * 2.2, moon, sheet * 3);    // the moon caught in the wet sand
        }
      }

      // firelight pooled on the sand, then the runners' shadows thrown away from the fire
      F.glow(fx, fy - fs * .2, fs * 5, mix(FIRE, EMBER, .3), .16 * flick);
      if (this.runners) this.drawRunners(F, W, H, p, t, L, flick);
      this.drawFire(F, H, p, t, cell, L, flick);
    }
    drawRunners(F, W, H, p, t, L, flick) {
      const { gy, S, fx, fy } = L, FIRE = p.c3;
      const v = S * 1.45, span = W + S * 6, skin = mix(p.c3, p.c4, .45), group = RUNNERS.map(r => {
        const drift = r.dog ? Math.sin(t * .6 + r.wob) * S * r.amp : 0, dist = t * v + drift;   // the dogs range ahead and drop back
        const x = ((dist + r.off * S) % span + span) % span - S * 3, warm = Math.exp(-(((x - fx) / (W * .22)) ** 2)) * flick;
        return { r, dist, x, warm, g: gy + r.dy * H, sc: S * r.sc };
      });
      for (const q of group) {
        if (q.warm < .04) continue;
        const dx = q.x - fx, dy = q.g - fy, d = Math.hypot(dx, dy) || 1, len = q.sc * (q.r.dog ? .5 : 1.1), ux = dx / d * len, uy = dy / d * len * .6, w = q.sc * (q.r.dog ? .09 : .08);
        for (let k = 0; k < 3; k++) F.shade([q.x + ux * k / 3, q.g + uy * k / 3], [q.x + ux * (k + 1) / 3, q.g + uy * (k + 1) / 3], w * (1 - .25 * k), w * (.75 - .25 * k), .5 * q.warm * (1 - .3 * k));
      }
      // the runners, farthest first, warmed by the firelight as they pass it
      for (const q of group.sort((a, b) => a.r.dy - b.r.dy)) {
        const { r, x, warm, g, sc } = q, tint = c => mix(c, FIRE, .3 * warm), a = Math.min(1, .88 * (1 + .25 * warm)) * (1 + 3 * r.dy);
        if (r.dog) { const D = sc * .4; dog(this.lay, F, x, g, D, ((q.dist / (D * GALLOP.stride) + r.ph) % 1 + 1) % 1, tint(r.fur), a); }
        else person(this.lay, F, x, g, sc, ((q.dist / (sc * RUN.stride) + r.ph) % 1 + 1) % 1, { hoodie: tint(p[r.hoodie]), shorts: tint(p[r.shorts]), skin: tint(skin), shoe: tint(SHOE), hair: tint(r.hair) }, a);
      }
    }
    drawFire(F, H, p, t, cell, L, flick) {
      const { fx, fy, fs } = L, FIRE = p.c3, EMBER = p.c4;
      // the fire, in front of everything: a ring of stones, logs, embers, flame tongues, licks
      // tearing off the tips, the hot core, sparks and smoke
      const stone = mix(EMBER, p.c2, .6), log = mix(EMBER, p.c2, .5);
      for (let k = 0; k < 10; k++) {   // the stones behind the fire face it and catch its light
        const an = k / 10 * 6.283 + .2;
        F.dot(fx + Math.cos(an) * fs * .95, fy + fs * .14 + Math.sin(an) * fs * .26, fs * .12, stone, (.16 + .14 * Math.max(0, -Math.sin(an))) * flick);
      }
      F.line(fx - fs * .75, fy + fs * .12, fx + fs * .65, fy - fs * .1, fs * .16, log, .3);
      F.line(fx - fs * .6, fy - fs * .12, fx + fs * .75, fy + fs * .14, fs * .16, log, .3);
      F.glow(fx, fy, fs * .9, EMBER, .5 * flick);
      for (let k = 0; k < 7; k++) {
        const o = (k - 3) / 3, h = fs * (1.7 - .7 * Math.abs(o)) * (.72 + .28 * Math.sin(t * (6 + k) + k * 1.3)), bx = fx + o * fs * .42;
        let prev = [bx, fy - fs * .05];
        for (let i = 1; i <= 7; i++) {
          const u = i / 7, cur = [bx + Math.sin(t * 5.5 + k * 1.9 + u * 3) * fs * .1 * u - o * fs * .2 * u, fy - fs * .05 - h * u];
          seg(F, prev, cur, fs * .17 * (1 - u) ** .8 + cell * .4, mix(FIRE, EMBER, u ** 1.3), .7 * (1 - .4 * u));
          prev = cur;
        }
      }
      for (const q of this.licks) { const u = q.life / q.max; seg(F, [q.x, q.y], [q.x + Math.sin(t * 7 + q.ph) * fs * .05, q.y - fs * .3 * (1 - u)], fs * .09 * (1 - u) + cell * .4, mix(FIRE, EMBER, .4 + .6 * u), .55 * (1 - u)); }
      F.glow(fx, fy - fs * .25, fs * .55, mix(FIRE, [255, 236, 190], .5), .85 * flick);
      for (const s of this.sparks) { const a = 1 - s.life / s.max; F.glow(s.x, s.y, cell * 1.2, mix(FIRE, EMBER, 1 - a), .9 * a); }
      for (let k = 0; k < 5; k++) {
        const u = (t * .05 + k / 5) % 1;
        F.glow(fx + Math.sin(t * .3 + k) * fs * .5 * u, fy - fs * 1.4 - u * H * .35, fs * (.6 + 1.2 * u), p.c2, .05 * (1 - u));
      }
    }
  }
  class BonfireRunners extends Bonfire { get runners() { return true; } }

  // Two double helixes turning side by side. Left, grown: twisted vines with leaves,
  // opening flowers and twig rungs, petals drifting off. Right, forged: chain-link
  // strands, barbed-wire rungs and swinging padlocks. Warm light on the left, a cold
  // blue beam on the right, a dark seam between them.
  const VINE = { bark: [200, 120, 72], leaf: [104, 172, 98], vein: [176, 212, 128], petal: [255, 196, 178], heart: [232, 168, 60] };
  const IRON = { link: [72, 132, 212], glint: [180, 220, 255], wire: [128, 172, 224], lock: [96, 128, 178] };

  class VinesAndChains {
    init(W, H) {
      const top = -H * .1, bot = H * 1.1;
      // leaves and flowers sit at fixed heights on the vine, so they turn with it
      this.leaves = []; this.flowers = []; this.petals = []; this.spawn = 0;
      for (let k = 0; k < 2; k++) for (let y = top + rnd(0, 20); y < bot; y += rnd(13, 24)) this.leaves.push({ k, y, side: Math.random() < .5 ? -1 : 1, l: rnd(.8, 1.25), ph: rnd(0, 6.28) });
      for (let k = 0; k < 2; k++) for (let y = top + rnd(0, 80); y < bot; y += rnd(90, 170)) this.flowers.push({ k, y, s: rnd(.8, 1.3), ph: rnd(0, 6.28), rot: rnd(0, 6.28) });
    }
    geom(W, H, t) {
      const land = W > H, pitch = Math.max(H * .55, 320);
      return {
        R: Math.min(W * .12, H * .2, 170), xl: W * (land ? .3 : .26), xr: W * (land ? .7 : .74),
        freq: 6.283 / pitch, rung: pitch / 10, top: -H * .1, bot: H * 1.1, spinL: t * .32, spinR: -t * .27,
      };
    }
    // strand k (0 or 1) of the helix standing at x = cx, at height y: [x, y, depth −1 back … 1 front]
    pt(g, cx, spin, k, y) {
      const th = y * g.freq + spin + k * Math.PI, z = Math.cos(th);
      return [cx + Math.sin(th) * g.R, y + z * g.R * .1, z];   // seen a little from above
    }
    step(dt, t, W, H) {
      const g = this.G = this.geom(W, H, t);
      this.spawn -= dt;
      if (this.spawn <= 0 && this.flowers.length) {
        this.spawn = rnd(.25, .6);
        const f = this.flowers[Math.floor(Math.random() * this.flowers.length)], [x, y, z] = this.pt(g, g.xl, g.spinL, f.k, f.y);
        if (z > -.2) this.petals.push({ x, y, vx: rnd(-8, 14), vy: rnd(14, 30), life: 0, max: rnd(4, 7), ph: rnd(0, 6.28) });
      }
      for (const q of this.petals) { q.life += dt; q.x += (q.vx + Math.sin(t * 1.3 + q.ph) * 18) * dt; q.y += q.vy * dt; }
      this.petals = this.petals.filter(q => q.life < q.max && q.y < H + 20);
    }
    atmosphere(F, p, t, W, H) {
      const g = this.G || this.geom(W, H, t), { cols, rows, d, cell } = F, warm = mix(p.c4, p.c3, .45), cold = [36, 104, 206];
      for (let i = 0; i < cols; i++) {
        const u = (i + .5) * cell / W, c = mix(warm, cold, smooth(.38, .62, u)), a = .04 - .018 * Math.exp(-(((u - .5) / .08) ** 2));
        for (let j = 0; j < rows; j++) { const k = (j * cols + i) * 3, aa = a * (.75 + .25 * j / rows); d[k] += c[0] * aa; d[k + 1] += c[1] * aa; d[k + 2] += c[2] * aa; }
      }
      F.glow(g.xl, H * .5, g.R * 3.4, warm, .09);
      for (let k = 0; k <= 6; k++) { const u = k / 6; F.glow(W * (.98 - .22 * u), H * (-.05 + .8 * u), g.R * (1.6 + 1.2 * u), cold, .055); }
    }
    draw(F, W, H, p, t, cell) {
      const g = this.G || this.geom(W, H, t);
      this.vines(F, g, t, cell);
      this.chains(F, g, t, cell);
    }
    vines(F, g, t, cell) {
      const cx = g.xl, spin = g.spinL, dz = z => z * .5 + .5;
      // twig rungs, sagging a little; the half nearer the viewer is brighter
      for (let y = Math.ceil(g.top / g.rung) * g.rung; y < g.bot; y += g.rung) {
        const a = this.pt(g, cx, spin, 0, y), b = this.pt(g, cx, spin, 1, y), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + g.R * .06];
        seg(F, a, m, cell * 1.1, VINE.bark, .14 + .22 * dz(a[2]));
        seg(F, m, b, cell * 1.1, VINE.bark, .14 + .22 * dz(b[2]));
      }
      // the two strands, each with a thinner tendril twisting round it
      for (let k = 0; k < 2; k++) {
        let prev = this.pt(g, cx, spin, k, g.top), tprev = prev;
        for (let y = g.top + 6; y <= g.bot; y += 6) {
          const cur = this.pt(g, cx, spin, k, y), z = dz(cur[2]), tw = [cur[0] + Math.sin(y * .09 + t * .8 + k * 2) * cell * 1.3, cur[1]];
          seg(F, prev, cur, cell * (1.3 + 1.2 * z), VINE.bark, .26 + .42 * z);
          seg(F, tprev, tw, cell * .7, mix(VINE.bark, VINE.leaf, .45), .12 + .25 * z);
          prev = cur; tprev = tw;
        }
      }
      for (const L of this.leaves) {
        const [x, y, zz] = this.pt(g, cx, spin, L.k, L.y), z = dz(zz), len = cell * 4.8 * L.l * (.7 + .3 * z);
        const tip = at([x, y], L.side * 2.1 + .18 * Math.sin(t * 1.2 + L.ph), len);   // up and outward, stirring
        seg(F, [x, y], tip, len * .55, VINE.leaf, .22 + .46 * z);
        seg(F, [x, y], tip, cell * .5, VINE.vein, .1 + .26 * z);
      }
      for (const f of this.flowers) {
        const [x0, y0, zz] = this.pt(g, cx, spin, f.k, f.y), z = dz(zz), out = Math.sign(x0 - cx) || 1, c = [x0 + out * cell * 1.2, y0 - cell * .6];
        const r = cell * 2.2 * f.s * (.78 + .22 * Math.sin(t * .35 + f.ph)) * (.75 + .25 * z), a = .2 + .5 * z;   // flowers slowly open and close
        F.glow(c[0], c[1], r * 4, VINE.petal, .16 * z);
        for (let i = 0; i < 5; i++) { const an = f.rot + t * .05 + i * 1.2566; F.dot(c[0] + Math.cos(an) * r, c[1] + Math.sin(an) * r, r * .72, VINE.petal, a); }
        F.dot(c[0], c[1], r * .45, VINE.heart, a);
      }
      for (const q of this.petals) F.dot(q.x, q.y, cell * .7, VINE.petal, .5 * (1 - q.life / q.max));
    }
    chains(F, g, t, cell) {
      const cx = g.xr, spin = g.spinR, dz = z => z * .5 + .5, link = Math.max(cell * 3.4, g.R * .26), ly = link * .75;
      // barbed-wire rungs: two wires twisted together, a barb every few twists, a padlock on every third
      for (let y = Math.ceil(g.top / g.rung) * g.rung; y < g.bot; y += g.rung) {
        const a = this.pt(g, cx, spin, 0, y), b = this.pt(g, cx, spin, 1, y), len = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(4, Math.round(len / 6));
        let p0 = a, p1 = a;
        for (let i = 1; i <= steps; i++) {
          const u = i / steps, z = dz(a[2] + (b[2] - a[2]) * u), x = a[0] + (b[0] - a[0]) * u, yy = a[1] + (b[1] - a[1]) * u;
          const tw = Math.sin(u * len * .25) * cell * .45, q0 = [x, yy + tw], q1 = [x, yy - tw], al = .1 + .26 * z;
          seg(F, p0, q0, cell * .55, IRON.wire, al);
          seg(F, p1, q1, cell * .55, IRON.wire, al);
          if (i % 4 === 2) { const s = cell * .9; seg(F, [x - s, yy - s], [x + s, yy + s], cell * .5, IRON.wire, al * 1.2); seg(F, [x - s, yy + s], [x + s, yy - s], cell * .5, IRON.wire, al * 1.2); }
          p0 = q0; p1 = q1;
        }
        const r = Math.round(y / g.rung);
        if (r % 3 === 0) { const end = a[2] > b[2] ? a : b; this.padlock(F, end, .22 * Math.sin(t * 1.1 + r * 1.7), link * 1.1, dz(end[2]), cell); }
      }
      // the strands: links at fixed heights on the helix so they turn with it, alternating
      // face-on (an oval ring) and edge-on (a bar); a glint runs down each chain
      for (let k = 0; k < 2; k++) for (let i = Math.floor(g.top / ly); i * ly < g.bot; i++) {
        const c0 = this.pt(g, cx, spin, k, i * ly), c1 = this.pt(g, cx, spin, k, (i + 1) * ly);
        const m = [(c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2], sp = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) || 1;
        const dir = [(c1[0] - c0[0]) / sp, (c1[1] - c0[1]) / sp], nrm = [-dir[1], dir[0]], z = dz((c0[2] + c1[2]) / 2);
        const glint = Math.max(0, Math.sin(i * ly * .02 - t * 1.6 + k * 3)) ** 8, col = mix(IRON.link, IRON.glint, .25 * z + .6 * glint), a = .16 + .5 * z, A = sp * .62;
        if (i & 1) {
          const B = link * .3; let q0 = null;
          for (let s = 0; s <= 10; s++) {
            const an = s / 10 * 6.283, q = [m[0] + dir[0] * Math.cos(an) * A + nrm[0] * Math.sin(an) * B, m[1] + dir[1] * Math.cos(an) * A + nrm[1] * Math.sin(an) * B];
            if (q0) seg(F, q0, q, cell * .75, col, a);
            q0 = q;
          }
        } else seg(F, [m[0] - dir[0] * A, m[1] - dir[1] * A], [m[0] + dir[0] * A, m[1] + dir[1] * A], cell * 1.1, col, a);
      }
    }
    // a padlock hanging by its shackle from `top`, swung `sw` rad off vertical; s sets its size
    padlock(F, top, sw, s, z, cell) {
      const a = .25 + .55 * z, w = s * 1.2, h = s, y0 = s * .6;
      const P = (lx, ly) => [top[0] + Math.cos(sw) * lx + Math.sin(sw) * ly, top[1] - Math.sin(sw) * lx + Math.cos(sw) * ly];
      let prev = P(-w * .3, y0);
      for (let i = 1; i <= 8; i++) { const an = Math.PI * i / 8, cur = P(-Math.cos(an) * w * .3, y0 - Math.sin(an) * y0); seg(F, prev, cur, cell * .8, IRON.link, a); prev = cur; }
      const n = Math.max(2, Math.round(h / (cell * .8)));
      for (let i = 0; i <= n; i++) { const ly = y0 + h * i / n; seg(F, P(-w / 2, ly), P(w / 2, ly), cell * .9, IRON.lock, a * .6); }
      seg(F, P(-w / 2, y0), P(-w / 2, y0 + h), cell * .6, IRON.glint, a * .5);   // lit edge
    }
  }

  // ---------- painted scenes ----------
  // The jellyfish (Code Ocean) and the mushroom cloud were first drawn with the canvas API and
  // sampled back with getImageData. Their drawing code is kept as it was; a painted scene draws a
  // page-sized canvas in paint(ctx, W, H) and the renderer samples it on the GPU (renderPainted).
  // Their motion was tuned per frame at 60 fps, so it runs on a fixed 60 Hz tick (t += 0.016).
  // ink: how much lighter their translucent fillText characters were than the engine's opaque
  // glyph mask (measured in Chrome against the originals), so they come out as bright as before.
  class Ticked {
    init(W, H) { this.W = W; this.H = H; this.t = 0; this.acc = 0; this.bg = '#000'; this.setup(); }
    step(dt, t, W, H) { this.W = W; this.H = H; this.acc += dt; while (this.acc >= 1 / 60) { this.acc -= 1 / 60; this.t += .016; this.tick(); } }
  }

  class Jelly {
    constructor(x, y, size, isTeal) {
      this.x = x; this.y = y; this.size = size; this.isTeal = isTeal;   // x, y: 0-1 of the page; size: bell radius, px
      this.speed = 0.0003 + Math.random() * 0.0004;
      this.driftX = (Math.random() - 0.5) * 0.00003;
      this.pulseFreq = 0.12 + Math.random() * 0.08;
      this.pulseOffset = Math.random() * Math.PI * 2;
      this.wobblePhase = Math.random() * Math.PI * 2;
      this.tentacleCount = 7 + Math.floor(Math.random() * 5);
      this.tentacleSeeds = [];
      for (let i = 0; i < this.tentacleCount; i++) {
        this.tentacleSeeds.push({ lengthMul: 0.6 + Math.random() * 0.8, waveMul: 0.8 + Math.random() * 0.6, offset: Math.random() * Math.PI * 2, thickness: 1 + Math.random() * 2 });
      }
      this.bubbles = [];
      this.bubbleTimer = Math.random() * 100;
    }
    update({ t, W, H }) {
      const pulse = Math.sin(t * this.pulseFreq + this.pulseOffset);
      const boost = pulse > 0.4 ? 0.00002 : 0;
      this.y -= this.speed + boost;
      this.wobblePhase += 0.002;
      this.x += this.driftX + Math.sin(this.wobblePhase) * 0.00002;
      // reset when well off screen
      if (this.y < -0.15) { this.y = 1.15 + Math.random() * 0.1; this.x = 0.1 + Math.random() * 0.8; }
      this.bubbleTimer += 1;
      if (this.bubbleTimer > 30 + Math.random() * 60) {
        this.bubbleTimer = 0;
        const bx = this.x * W + (Math.random() - 0.5) * this.size * 1.2, by = this.y * H - this.size * 0.2;
        this.bubbles.push({ x: bx, y: by, vy: -0.3 - Math.random() * 0.5, r: 3 + Math.random() * 6, life: 0 });
      }
      for (let i = this.bubbles.length - 1; i >= 0; i--) {
        const b = this.bubbles[i];
        b.y += b.vy; b.x += Math.sin(t * 0.5 + i) * 0.08; b.life++;
        if (b.life > 500 || b.y < -20) this.bubbles.splice(i, 1);
      }
    }
    draw(sctx, { t, W, H }) {
      const cx = this.x * W, cy = this.y * H;
      const pulse = Math.sin(t * this.pulseFreq + this.pulseOffset);
      const bellW = this.size * (0.9 + pulse * 0.1), bellH = this.size * (0.65 + pulse * -0.08);
      const hue = this.isTeal ? 180 : 300, sat = this.isTeal ? 80 : 70;
      // dissolve into light in the top ~20% of the screen
      let dissolve = 1;
      if (this.y < 0.20) { dissolve = Math.max(0, this.y / 0.20); dissolve = dissolve * dissolve; }
      if (dissolve <= 0) return;
      sctx.save();
      sctx.globalAlpha = dissolve;
      // outer glow (bioluminescence)
      const glow = sctx.createRadialGradient(cx, cy - bellH * 0.2, 0, cx, cy, this.size * 3);
      glow.addColorStop(0, `hsla(${hue}, ${sat}%, 65%, 0.6)`);
      glow.addColorStop(0.3, `hsla(${hue}, ${sat}%, 50%, 0.3)`);
      glow.addColorStop(0.6, `hsla(${hue}, ${sat}%, 35%, 0.1)`);
      glow.addColorStop(1, 'transparent');
      sctx.fillStyle = glow;
      sctx.fillRect(cx - this.size * 3, cy - this.size * 3, this.size * 6, this.size * 6);
      // bell
      sctx.beginPath();
      sctx.moveTo(cx - bellW, cy + 2);
      sctx.quadraticCurveTo(cx - bellW, cy - bellH * 1.4, cx, cy - bellH * 1.5);
      sctx.quadraticCurveTo(cx + bellW, cy - bellH * 1.4, cx + bellW, cy + 2);
      for (let i = 0; i < 8; i++) {
        const progress = i / 8;
        sctx.lineTo(cx + bellW - progress * bellW * 2, cy + 2 + Math.sin(progress * Math.PI * 8 + t * 0.3) * 3);
      }
      sctx.closePath();
      const bellGrad = sctx.createRadialGradient(cx, cy - bellH * 0.5, 0, cx, cy, bellW);
      bellGrad.addColorStop(0, `hsl(${hue}, ${sat}%, 75%)`);
      bellGrad.addColorStop(0.4, `hsl(${hue}, ${sat}%, 60%)`);
      bellGrad.addColorStop(0.8, `hsl(${hue}, ${sat - 10}%, 45%)`);
      bellGrad.addColorStop(1, `hsla(${hue}, ${sat - 15}%, 35%, 0.7)`);
      sctx.fillStyle = bellGrad;
      sctx.fill();
      // bright centre of the bell
      sctx.beginPath();
      sctx.ellipse(cx, cy - bellH * 0.4, bellW * 0.45, bellH * 0.55, 0, 0, Math.PI * 2);
      sctx.fillStyle = `hsla(${hue}, ${sat + 10}%, 85%, 0.5)`;
      sctx.fill();
      // tentacles: three waves at different speeds
      for (let ti = 0; ti < this.tentacleCount; ti++) {
        const seed = this.tentacleSeeds[ti];
        const startX = cx - bellW * 0.7 + (ti / (this.tentacleCount - 1)) * bellW * 1.4, tentLen = this.size * 2.0 * seed.lengthMul;
        sctx.beginPath();
        sctx.moveTo(startX, cy + 4);
        for (let s = 1; s <= 16; s++) {
          const progress = s / 16;
          const wave1 = Math.sin(t * 0.25 * seed.waveMul + ti * 0.7 + progress * 3 + seed.offset) * (10 + progress * 18);
          const wave2 = Math.sin(t * 0.6 + ti * 1.3 + progress * 6 + seed.offset) * (3 + progress * 8);
          const wave3 = Math.sin(t * 0.08 + ti * 0.4 + progress * 1.5) * (4 + progress * 6);
          sctx.lineTo(startX + wave1 + wave2 + wave3 + (ti - this.tentacleCount / 2) * progress * 2.5, cy + 4 + progress * tentLen);
        }
        sctx.strokeStyle = `hsla(${hue}, ${sat}%, 55%, ${0.55 + Math.sin(t * 0.2 + ti) * 0.1})`;
        sctx.lineWidth = seed.thickness + 0.5;
        sctx.stroke();
      }
      // oral arms: thicker central tentacles
      for (let oa = 0; oa < 3; oa++) {
        const oaX = cx + (oa - 1) * bellW * 0.3, oaLen = this.size * 2.5;
        sctx.beginPath();
        sctx.moveTo(oaX, cy + 3);
        for (let s = 1; s <= 18; s++) {
          const p = s / 18;
          const wave = Math.sin(t * 0.18 + oa * 1.2 + p * 4) * (6 + p * 22) + Math.sin(t * 0.4 + oa * 0.8 + p * 7) * (2 + p * 10);
          sctx.lineTo(oaX + wave, cy + 3 + p * oaLen);
        }
        sctx.strokeStyle = `hsla(${hue + 15}, ${sat}%, 60%, 0.55)`;
        sctx.lineWidth = 2.5 + (1 - oa / 3) * 2;
        sctx.stroke();
      }
      // bubbles
      for (const b of this.bubbles) {
        const bAlpha = Math.max(0, 0.7 - b.life * 0.001);
        const bg = sctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 2.5);
        bg.addColorStop(0, `hsla(${hue}, 60%, 70%, ${bAlpha * 0.4})`);
        bg.addColorStop(1, 'transparent');
        sctx.fillStyle = bg;
        sctx.fillRect(b.x - b.r * 3, b.y - b.r * 3, b.r * 6, b.r * 6);
        sctx.beginPath();
        sctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        sctx.fillStyle = `hsla(${hue}, 55%, 70%, ${bAlpha * 0.5})`;
        sctx.fill();
        sctx.strokeStyle = `hsla(${hue}, 70%, 80%, ${bAlpha * 0.7})`;
        sctx.lineWidth = 1;
        sctx.stroke();
        sctx.beginPath();
        sctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.3, 0, Math.PI * 2);
        sctx.fillStyle = `hsla(${hue}, 40%, 90%, ${bAlpha * 0.6})`;
        sctx.fill();
      }
      sctx.restore();
    }
  }

  // Code Ocean: six jellyfish rising through the deep, under a rippling surface with light shafts.
  class Ocean extends Ticked {
    get ink() { return .62; }
    setup() { this.jellies = [[.18, .55, 65, true], [.42, .72, 55, true], [.55, .40, 70, false], [.72, .62, 50, false], [.32, .85, 60, true], [.82, .48, 45, true]].map(a => new Jelly(...a)); }
    tick() { for (const jf of this.jellies) jf.update(this); }
    surface(sctx, W, H, t) {
      sctx.save();
      // bright band at the waterline
      const surfaceH = H * 0.06, surfGrad = sctx.createLinearGradient(0, 0, 0, surfaceH);
      surfGrad.addColorStop(0, 'rgba(60, 160, 240, 0.35)');
      surfGrad.addColorStop(0.3, 'rgba(30, 100, 200, 0.20)');
      surfGrad.addColorStop(0.7, 'rgba(15, 60, 140, 0.08)');
      surfGrad.addColorStop(1, 'transparent');
      sctx.fillStyle = surfGrad;
      sctx.fillRect(0, 0, W, surfaceH);
      // rippling caustics along the surface, each flickering on its own
      for (let i = 0; i < 12; i++) {
        const baseX = (i / 12) * W, rippleY = 3 + Math.sin(t * 0.3 + i * 0.8) * 2;
        const cx = baseX + Math.sin(t * 0.05 + i * 1.3) * 40, cy = rippleY + Math.sin(t * 0.08 + i * 0.6) * 3, cw = 30 + Math.sin(t * 0.06 + i) * 15;
        const patchFlicker = Math.max(0, Math.sin(t * 0.8 + i * 1.9) * 0.4 + Math.sin(t * 1.5 + i * 3.2) * 0.2 + 0.5);
        const cGrad = sctx.createRadialGradient(cx, cy, 0, cx, cy, cw);
        cGrad.addColorStop(0, `rgba(100, 200, 255, ${0.30 * patchFlicker})`);
        cGrad.addColorStop(0.5, `rgba(50, 140, 220, ${0.12 * patchFlicker})`);
        cGrad.addColorStop(1, 'transparent');
        sctx.fillStyle = cGrad;
        sctx.fillRect(cx - cw, cy - cw, cw * 2, cw * 2);
      }
      // light shafts from the surface, swaying, widening with depth, flickering like light through ripples
      sctx.globalCompositeOperation = 'lighter';
      const shaftCount = 6;
      for (let i = 0; i < shaftCount; i++) {
        const baseX = W * (0.08 + (i / (shaftCount - 1)) * 0.84);
        const swayX = Math.sin(t * 0.025 + i * 1.1) * 50 + Math.sin(t * 0.04 + i * 0.7) * 25, topX = baseX + swayX;
        const topW = 8 + Math.sin(t * 0.035 + i * 0.9) * 4, botW = 50 + Math.sin(t * 0.02 + i * 1.4) * 25 + i * 8;
        const botX = topX + Math.sin(t * 0.015 + i * 0.5) * 30, depth = H * (0.45 + Math.sin(t * 0.018 + i * 0.8) * 0.15);
        const flickerTotal = Math.max(0, 0.5 + Math.sin(t * 0.7 + i * 2.3) * 0.3 + Math.sin(t * 0.23 + i * 1.7) * 0.2 + Math.sin(t * 0.05 + i * 0.9) * 0.15 + Math.sin(t * 1.3 + i * 3.1) * 0.1);
        const intensity = (0.14 + Math.sin(t * 0.03 + i * 1.2) * 0.04) * flickerTotal;
        const shaftGrad = sctx.createLinearGradient(topX, 0, botX, depth);
        shaftGrad.addColorStop(0, `rgba(60, 160, 240, ${intensity + 0.08})`);
        shaftGrad.addColorStop(0.1, `rgba(45, 130, 210, ${intensity})`);
        shaftGrad.addColorStop(0.4, `rgba(25, 90, 180, ${intensity * 0.5})`);
        shaftGrad.addColorStop(0.7, `rgba(15, 60, 140, ${intensity * 0.2})`);
        shaftGrad.addColorStop(1, 'transparent');
        sctx.fillStyle = shaftGrad;
        sctx.beginPath();
        sctx.moveTo(topX - topW, 0); sctx.lineTo(topX + topW, 0); sctx.lineTo(botX + botW, depth); sctx.lineTo(botX - botW, depth);
        sctx.fill();
        const coreGrad = sctx.createLinearGradient(topX, 0, botX, depth * 0.6);
        coreGrad.addColorStop(0, `rgba(100, 190, 255, ${intensity * 0.6})`);
        coreGrad.addColorStop(0.3, `rgba(60, 140, 220, ${intensity * 0.2})`);
        coreGrad.addColorStop(1, 'transparent');
        sctx.fillStyle = coreGrad;
        sctx.beginPath();
        sctx.moveTo(topX - topW * 0.3, 0); sctx.lineTo(topX + topW * 0.3, 0); sctx.lineTo(botX + botW * 0.3, depth * 0.6); sctx.lineTo(botX - botW * 0.3, depth * 0.6);
        sctx.fill();
      }
      // caustic dapple on the deeper water
      for (let i = 0; i < 20; i++) {
        const cx = Math.sin(t * 0.02 + i * 2.1) * W * 0.4 + W * 0.5 + Math.cos(t * 0.03 + i) * 60;
        const cy = H * 0.05 + Math.sin(t * 0.025 + i * 1.7) * H * 0.2 + i * H * 0.015;
        const cr = 8 + Math.sin(t * 0.04 + i * 0.9) * 5, cAlpha = 0.04 + Math.sin(t * 0.05 + i * 1.3) * 0.02;
        if (cAlpha > 0) {
          const dGrad = sctx.createRadialGradient(cx, cy, 0, cx, cy, cr);
          dGrad.addColorStop(0, `rgba(80, 180, 240, ${cAlpha})`);
          dGrad.addColorStop(1, 'transparent');
          sctx.fillStyle = dGrad;
          sctx.fillRect(cx - cr, cy - cr, cr * 2, cr * 2);
        }
      }
      sctx.restore();
    }
    paint(sctx, W, H) {
      const t = this.t, bg = sctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#051530'); bg.addColorStop(0.3, '#030c20'); bg.addColorStop(0.7, '#020816'); bg.addColorStop(1, '#01040c');
      sctx.fillStyle = bg;
      sctx.fillRect(0, 0, W, H);
      this.surface(sctx, W, H, t);
      for (const jf of [...this.jellies].sort((a, b) => a.y - b.y)) jf.draw(sctx, this);
    }
  }

  // Smoke that rises, rolls inward and billows out.
  class Smoke {
    constructor(x, y, r, hue, sat, light, alpha, vx, vy, life) {
      this.x = x; this.y = y; this.r = r; this.hue = hue; this.sat = sat; this.light = light; this.alpha = alpha;
      this.vx = vx; this.vy = vy; this.life = life; this.maxLife = life; this.seed = Math.random() * 100;
    }
    update(t) {
      this.life--;
      this.x += this.vx + Math.sin(t * 0.1 + this.seed) * 0.15;
      this.y += this.vy;
      this.vx *= 0.998; this.vy *= 0.999;
      this.r += 0.08 + (1 - this.life / this.maxLife) * 0.05;
      this.alpha = this.alpha * (this.life / this.maxLife);
    }
  }

  // A mushroom cloud: a ground flash, a roiling stem, a rolling cap with a hot core, smoke, a shockwave ring.
  class MushroomCloud extends Ticked {
    get ink() { return .51; }
    setup() { this.particles = []; }
    tick() {
      const { W, H, t } = this, P = this.particles;
      if (P.length < 200 && Math.random() < 0.3) {   // stem smoke, rising from the base
        P.push(new Smoke(W * 0.5 + (Math.random() - 0.5) * 30, H * 0.82 + (Math.random() - 0.5) * 10, 8 + Math.random() * 12,
          15 + Math.random() * 20, 70 + Math.random() * 20, 40 + Math.random() * 25, 0.25 + Math.random() * 0.15,
          (Math.random() - 0.5) * 0.3, -0.6 - Math.random() * 0.4, 300 + Math.random() * 200));
      }
      if (P.length < 200 && Math.random() < 0.4) {   // cap smoke, billowing out and curling up
        const angle = Math.random() * Math.PI * 2, dist = 20 + Math.random() * W * 0.15, outward = 0.2 + Math.random() * 0.3;
        P.push(new Smoke(W * 0.5 + Math.cos(angle) * dist, H * 0.25 + Math.sin(angle) * dist * 0.5 + (Math.random() - 0.5) * 30, 15 + Math.random() * 25,
          10 + Math.random() * 30, 50 + Math.random() * 30, 30 + Math.random() * 30, 0.12 + Math.random() * 0.12,
          Math.cos(angle) * outward, -0.15 - Math.random() * 0.25 + Math.sin(angle) * 0.1, 250 + Math.random() * 250));
      }
      for (let i = P.length - 1; i >= 0; i--) { P[i].update(t); if (P[i].life <= 0 || P[i].alpha < 0.005) P.splice(i, 1); }
    }
    paint(sctx, W, H) {
      const t = this.t, sky = sctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#0a0414'); sky.addColorStop(0.3, '#120820'); sky.addColorStop(0.6, '#1a0c28'); sky.addColorStop(0.85, '#0d0618'); sky.addColorStop(1, '#060310');
      sctx.fillStyle = sky;
      sctx.fillRect(0, 0, W, H);
      sctx.save();
      sctx.globalCompositeOperation = 'lighter';
      // ground flash
      const flashX = W * 0.5, flashY = H * 0.82, flashPulse = 0.85 + Math.sin(t * 0.15) * 0.1;
      const flash = sctx.createRadialGradient(flashX, flashY, 0, flashX, flashY, W * 0.22);
      flash.addColorStop(0, `rgba(255, 220, 180, ${0.65 * flashPulse})`);
      flash.addColorStop(0.1, `rgba(255, 160, 100, ${0.40 * flashPulse})`);
      flash.addColorStop(0.25, `rgba(255, 100, 60, ${0.18 * flashPulse})`);
      flash.addColorStop(0.5, `rgba(200, 50, 30, ${0.05 * flashPulse})`);
      flash.addColorStop(1, 'transparent');
      sctx.fillStyle = flash;
      sctx.fillRect(0, flashY - W * 0.25, W, W * 0.5);
      // the stem: a rising, roiling column
      const stemCX = W * 0.5, stemSway = Math.sin(t * 0.03) * 5;
      for (let i = 0; i < 4; i++) {
        const cx = stemCX + Math.sin(t * 0.07 + i * 1.2) * 6 + stemSway, stemTop = H * 0.30, stemBot = H * 0.82, width = 20 + i * 6;
        sctx.beginPath();
        sctx.moveTo(cx - width * 1.1, stemBot);
        for (let p = 0; p <= 8; p++) {
          const prog = p / 8, py = stemBot - prog * (stemBot - stemTop);
          const turb = Math.sin(t * 0.12 + prog * 5 + i) * (8 + prog * 12) + Math.sin(t * 0.2 + prog * 8 + i * 2) * 4;
          sctx.lineTo(cx - width * (0.7 + Math.sin(prog * Math.PI) * 0.6) + turb, py);
        }
        for (let p = 8; p >= 0; p--) {
          const prog = p / 8, py = stemBot - prog * (stemBot - stemTop);
          const turb = Math.sin(t * 0.12 + prog * 5 + i + 3) * (8 + prog * 12) + Math.sin(t * 0.2 + prog * 8 + i * 2 + 2) * 4;
          sctx.lineTo(cx + width * (0.7 + Math.sin(prog * Math.PI) * 0.6) + turb, py);
        }
        sctx.closePath();
        const stemG = sctx.createLinearGradient(cx, stemBot, cx, stemTop), a = 0.22 - i * 0.03;
        stemG.addColorStop(0, `rgba(255, 140, 60, ${a})`);
        stemG.addColorStop(0.3, `rgba(200, 70, 40, ${a * 0.7})`);
        stemG.addColorStop(0.6, `rgba(140, 40, 40, ${a * 0.4})`);
        stemG.addColorStop(1, `rgba(80, 25, 35, ${a * 0.2})`);
        sctx.fillStyle = stemG;
        sctx.fill();
      }
      // the cap: rolling rings of turbulence
      const capCX = W * 0.5 + stemSway * 0.5, capCY = H * 0.25 + Math.sin(t * 0.04) * 3, capRX = W * 0.27, capRY = H * 0.16;
      for (let ring = 0; ring < 5; ring++) {
        const rScale = 0.5 + ring * 0.2, cx = capCX + Math.sin(t * 0.06 + ring * 1.8) * 12 * rScale, cy = capCY + Math.sin(t * 0.08 + ring * 1.3) * 6 * rScale;
        const rg = sctx.createRadialGradient(cx, cy, capRX * rScale * 0.15, cx, cy, capRX * rScale), a = 0.20 - ring * 0.025;
        rg.addColorStop(0, `rgba(220, 100, 50, ${a})`);
        rg.addColorStop(0.3, `rgba(160, 55, 40, ${a * 0.6})`);
        rg.addColorStop(0.6, `rgba(100, 30, 40, ${a * 0.3})`);
        rg.addColorStop(1, 'transparent');
        sctx.fillStyle = rg;
        sctx.beginPath();
        sctx.ellipse(cx, cy, capRX * rScale, capRY * rScale, 0, 0, Math.PI * 2);
        sctx.fill();
      }
      // hot core, pulsing
      const corePulse = 0.9 + Math.sin(t * 0.1) * 0.1, coreG = sctx.createRadialGradient(capCX, capCY - 8, 0, capCX, capCY, capRX * 0.22);
      coreG.addColorStop(0, `rgba(255, 240, 200, ${0.45 * corePulse})`);
      coreG.addColorStop(0.3, `rgba(255, 180, 120, ${0.25 * corePulse})`);
      coreG.addColorStop(1, 'transparent');
      sctx.fillStyle = coreG;
      sctx.fillRect(capCX - capRX * 0.3, capCY - capRY * 0.4, capRX * 0.6, capRY * 0.6);
      // smoke
      for (const p of this.particles) {
        const pg = sctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        pg.addColorStop(0, `hsla(${p.hue}, ${p.sat}%, ${p.light}%, ${p.alpha})`);
        pg.addColorStop(0.5, `hsla(${p.hue}, ${p.sat - 10}%, ${p.light - 10}%, ${p.alpha * 0.4})`);
        pg.addColorStop(1, 'transparent');
        sctx.fillStyle = pg;
        sctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      }
      // shockwave ring
      const ringR = W * 0.38 + Math.sin(t * 0.02) * W * 0.02;
      sctx.beginPath();
      sctx.ellipse(W * 0.5, H * 0.80, ringR, ringR * 0.1, 0, 0, Math.PI * 2);
      sctx.strokeStyle = 'rgba(200, 100, 60, 0.07)'; sctx.lineWidth = 3; sctx.stroke();
      sctx.strokeStyle = 'rgba(160, 70, 45, 0.03)'; sctx.lineWidth = 12; sctx.stroke();
      // purple haze
      const haze = sctx.createLinearGradient(0, 0, 0, H);
      haze.addColorStop(0, 'rgba(50, 15, 70, 0.05)'); haze.addColorStop(0.5, 'rgba(35, 10, 50, 0.025)'); haze.addColorStop(1, 'rgba(15, 5, 28, 0.06)');
      sctx.fillStyle = haze;
      sctx.fillRect(0, 0, W, H);
      // ground
      const gnd = sctx.createLinearGradient(0, H * 0.88, 0, H);
      gnd.addColorStop(0, 'transparent'); gnd.addColorStop(0.3, 'rgba(12, 5, 20, 0.18)'); gnd.addColorStop(1, 'rgba(8, 3, 14, 0.30)');
      sctx.fillStyle = gnd;
      sctx.fillRect(0, H * 0.88, W, H * 0.12);
      sctx.restore();
    }
  }

  // The brightness curve the jellyfish was made with, as an SVG filter for the GPU to apply: each
  // character's colour is multiplied by a gain picked by its brightness (luma): dim light ×2.5,
  // mid ×1.8, bright ×1.2, faded the dimmer it is, nothing below 1/255. The gain table holds
  // gain/2.5 (filters work in 0..1) and the composite multiplies it back by 2.5. Built once.
  let toneFilterId;
  function toneFilter() {
    if (toneFilterId) return toneFilterId;
    const n = 64, vals = [], lum = '.299 .587 .114 0 0';
    for (let i = 0; i <= n; i++) { const c = 255 * i / n, boost = c < 20 ? 2.5 : c < 60 ? 1.8 : 1.2; vals.push((c < 1 ? 0 : boost * Math.min(.95, .2 + c / 50) / 2.5).toFixed(4)); }
    const cap = Array.from({ length: 21 }, (_, i) => Math.min(.949, i / 20).toFixed(3)).join(' ');   // nothing brighter than 0.95 × 255, as before
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    svg.innerHTML = `<filter id="code-bg-tone" color-interpolation-filters="sRGB">
      <feColorMatrix in="SourceGraphic" type="matrix" values="${lum} ${lum} ${lum} 0 0 0 1 0" result="luma"/>
      <feComponentTransfer in="luma" result="gain">${['R', 'G', 'B'].map(ch => `<feFunc${ch} type="table" tableValues="${vals.join(' ')}"/>`).join('')}</feComponentTransfer>
      <feComposite in="SourceGraphic" in2="gain" operator="arithmetic" k1="2.5" k2="0" k3="0" k4="0"/>
      <feComponentTransfer>${['R', 'G', 'B'].map(ch => `<feFunc${ch} type="table" tableValues="${cap}"/>`).join('')}</feComponentTransfer></filter>`;
    document.body.appendChild(svg);
    return toneFilterId = 'url(#code-bg-tone)';
  }

  // ---------- showpiece scenes: shared tools ----------
  // Bright, full-frame scenes made to hold a page on their own (heroes, stills, banners). They set
  // `code`, which draws them by their characters alone (see renderCode). Costly
  // geometry (light paths, coastlines, maze views, branching) is worked out once per resize into
  // per-cell tables; each frame only looks things up.

  // tileable cloud noise, 256 × 256, 0..1, built the first time a scene asks for it. u and v are in
  // tiles, so any whole-number multiple of a turn wraps without a seam.
  let NOISE;
  function noiseTable() {
    if (NOISE) return NOISE;
    const N = 256, out = new Float32Array(N * N); let lo = 9, hi = -9;
    for (let n = 8, amp = 1; n <= 128; n *= 2, amp *= .55) {
      const g = Float32Array.from({ length: n * n }, Math.random), s = n / N;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const fx = x * s, fy = y * s, i = fx | 0, j = fy | 0, a = smooth(0, 1, fx - i), b = smooth(0, 1, fy - j), i1 = (i + 1) % n, j1 = (j + 1) % n;
        out[y * N + x] += amp * ((g[j * n + i] * (1 - a) + g[j * n + i1] * a) * (1 - b) + (g[j1 * n + i] * (1 - a) + g[j1 * n + i1] * a) * b);
      }
    }
    for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
    return NOISE = out;
  }
  function nz(u, v) {
    const x = (u - Math.floor(u)) * 256, y = (v - Math.floor(v)) * 256, i = x & 255, j = y & 255, a = x - Math.floor(x), b = y - Math.floor(y), i1 = (i + 1) & 255, j1 = ((j + 1) & 255) << 8, j0 = j << 8;
    return (NOISE[j0 + i] * (1 - a) + NOISE[j0 + i1] * a) * (1 - b) + (NOISE[j1 + i] * (1 - a) + NOISE[j1 + i1] * a) * b;
  }
  // colour ramp [[t, rgb], …] baked into 128 steps: ramp(stops) → (t) → rgb
  function ramp(stops) {
    const lut = Array.from({ length: 129 }, (_, k) => { const t = k / 128; let i = 0; while (i < stops.length - 2 && t > stops[i + 1][0]) i++; const [a, ca] = stops[i], [b, cb] = stops[i + 1]; return mix(ca, cb, Math.min(1, Math.max(0, (t - a) / (b - a)))); });
    return t => lut[t <= 0 ? 0 : t >= 1 ? 128 : (t * 128) | 0];
  }
  const WHITE = [255, 244, 226], ICE = [214, 236, 255];
  const put = (d, k, c, a) => { d[k] += c[0] * a; d[k + 1] += c[1] * a; d[k + 2] += c[2] * a; };
  const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
  // how much of each cell a closed outline (page px) covers, 0..1
  function cover(cols, rows, cell, pts) {
    const out = new Float32Array(cols * rows), SUB = 4;
    for (let r = 0; r < rows * SUB; r++) {
      const y = (r + .5) / SUB * cell, xs = [];
      for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; if ((p[1] > y) !== (q[1] > y)) xs.push((p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])) / cell); }
      xs.sort((a, b) => a - b);
      const row = ((r / SUB) | 0) * cols;
      for (let k = 0; k + 1 < xs.length; k += 2) { const a = Math.max(0, xs[k]), b = Math.min(cols, xs[k + 1]); for (let i = Math.floor(a); i < b; i++) out[row + i] += Math.max(0, Math.min(b, i + 1) - Math.max(a, i)) / SUB; }
    }
    return out;
  }
  // smooth curve through points, n steps between each pair
  function curve(P, n) {
    const out = []; for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)]; for (let k = 0; k < n; k++) out.push([cr(a[0], b[0], c[0], d[0], k / n), cr(a[1], b[1], c[1], d[1], k / n)]); }
    out.push(P[P.length - 1]); return out;
  }
  const poly = (F, P, w, c, a) => { for (let i = 1; i < P.length; i++) seg(F, P[i - 1], P[i], w, c, a); };
  // still water or a polished floor: every cell below edge(x) shows the light the same distance above it
  function mirror(F, edge, k, fade, rip) {
    const { cols, rows, cell, d } = F;
    for (let i = 0; i < cols; i++) {
      const x = (i + .5) * cell, y0 = edge(x);
      for (let j = Math.max(0, Math.ceil(y0 / cell)); j < rows; j++) {
        const dy = (j + .5) * cell - y0, w = rip ? rip(x, dy) : 0, sj = Math.round((y0 - dy * 1.25) / cell - .5), si = Math.min(cols - 1, Math.max(0, i + Math.round(w)));
        const o = (j * cols + i) * 3; if (sj < 0) { d[o] = d[o + 1] = d[o + 2] = 0; continue; }
        const s = (sj * cols + si) * 3, a = k * Math.exp(-dy / fade); d[o] = d[s] * a; d[o + 1] = d[s + 1] * a; d[o + 2] = d[s + 2] * a;
      }
    }
  }
  // a natural sky: single-cell stars of every brightness, never joined up. vis(x, y) → 0..1 hides them
  class Stars {
    constructor(W, H, per) { this.s = Array.from({ length: Math.round(Math.min(420, W * H / per)) }, () => ({ u: Math.random(), v: Math.random(), m: .07 + .93 * Math.random() ** 7, c: starColour(), f: rnd(.6, 2.4), ph: rnd(0, 6.28) })); }
    draw(F, W, H, t, cell, vis) {
      for (const s of this.s) {
        const x = (Math.floor(s.u * W / cell) + .5) * cell, y = (Math.floor(s.v * H / cell) + .5) * cell, a = s.m * (1 + .25 * Math.sin(t * s.f + s.ph)) * (vis ? vis(x, y) : 1); if (a < .02) continue;
        F.disc(x / cell - .5, y / cell - .5, .5, s.c, a * .9); if (s.m > .55) F.glow(x, y, cell * 1.6, s.c, a * .4);
      }
    }
  }
  // An instrument of light: thin rings cut with ticks, a star polygon, and runes that orbit. o: rings
  // [[radius, speed, gaps]…], ticks, star [points, skip, radius], runes [[count, radius, speed]…],
  // flat (0..1 squashes it onto a floor), vis(x, y) hides parts of it. Radii are in units of R.
  function sigil(F, x, y, R, t, c, a, o) {
    const { cell } = F, fl = o.flat || 1, vis = o.vis, P = (an, r) => [x + Math.cos(an) * r * R, y + Math.sin(an) * r * R * fl], S = (p, q, w, col, al) => { const v = vis ? vis((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) : 1; if (v * al > .02) seg(F, p, q, w, col, al * v); };
    for (const [r, sp, gaps] of o.rings || []) { const n = Math.max(24, Math.min(220, Math.round(6.283 * r * R / (cell * 1.6)))); for (let k = 0; k < n; k++) { const u = k / n * 6.283, g = gaps ? smooth(-.55, -.3, Math.cos(u * gaps - t * sp * gaps)) : 1; if (g > .03) S(P(u, r), P(u + 6.283 / n, r), cell * .7, c, a * g); } }
    if (o.ticks) { const [n, r0, r1, sp] = o.ticks; for (let k = 0; k < n; k++) { const u = k / n * 6.283 + t * sp, l = k % 5 ? .5 : 1; S(P(u, r0), P(u, r0 + (r1 - r0) * l), cell * .7, c, a * (.4 + .6 * l)); } }
    if (o.star) { const [n, sk, r, sp] = o.star; for (let k = 0; k < n; k++) { const p = P(k / n * 6.283 + t * sp, r), q = P((k + sk) / n * 6.283 + t * sp, r); for (let m = 0; m < 8; m++) S([p[0] + (q[0] - p[0]) * m / 8, p[1] + (q[1] - p[1]) * m / 8], [p[0] + (q[0] - p[0]) * (m + 1) / 8, p[1] + (q[1] - p[1]) * (m + 1) / 8], cell * .7, c, a * .7); } }
    for (const [n, r, sp] of o.runes || []) for (let k = 0; k < n; k++) { const q = P(k / n * 6.283 + t * sp, r), v = vis ? vis(q[0], q[1]) : 1, b = .55 + .45 * Math.sin(t * 1.3 + k * 2.4); if (v > .05) F.disc(Math.round(q[0] / cell - .5), Math.round(q[1] / cell - .5), .5, mix(c, WHITE, .5 * b), v * a * (.8 + 1.1 * b)); }
  }
  // a mountain range drawn like a survey map: a bright crest, then contour lines that fade toward its foot.
  // m = 1 stands on `base`, m = −1 hangs below it as a mirror image. It hides whatever was behind.
  function peaks(F, W, base, amp, seed, m, c, a, t) {
    const { cols, rows, cell, d } = F; let last = 0;
    for (let i = 0; i < cols; i++) {
      const x = (i + .5) * cell / 1500 + seed, r1 = 1 - Math.abs(nz(x, seed) * 2 - 1), r2 = 1 - Math.abs(nz(x * 2.7 + .3, seed + .4) * 2 - 1), h = amp * clamp01((.75 * r1 ** 2.2 + .35 * r2 ** 2) * 1.05), n = Math.max(1, Math.round(h / cell)), rise = i ? n - last : 0; last = n;
      for (let q = 0; q <= n; q++) { const j = Math.floor(base / cell) + (m > 0 ? -q : q); if (j < 0 || j >= rows) continue; const k = (j * cols + i) * 3, dp = (n - q) / n, crest = n - q <= Math.max(0, Math.abs(rise) - 1) || q === n, u = (n - q) * .62 + 7 * nz(x * 3.1, q * cell / 900 + seed), line = smooth(.72, .98, Math.sin(u * 1.9)) * (.75 - .6 * dp), gl = Math.max(0, Math.sin(i * .05 - t * .8 + seed * 40)) ** 12; d[k] *= .06; d[k + 1] *= .06; d[k + 2] *= .06; put(d, k, crest ? mix(c, WHITE, .25 + .5 * gl) : c, a * (crest ? 1.15 + gl : line * .8)); }
    }
  }

  // One translucent jellyfish lit from within. o: x, y (centre of the bell's rim), R (bell radius),
  // ang (which way it swims, from straight up), a, c, c2 (colours), ph, tent, len (tentacle length
  // in bell radii), flow (px the ends drift sideways)
  function medusa(F, o, t, cell) {
    const { x, y, R, ang, a, c, c2, ph } = o, { cols, rows, d } = F, sa = Math.sin(ang), ca = Math.cos(ang), beat = Math.sin(t * .9 + ph), w0 = R * (1 - .09 * beat), h = R * (.86 + .08 * beat);
    const P = (u, v) => [x + ca * u + sa * v, y + sa * u - ca * v], hot = mix(c, ICE, .6), B = R * 1.3;
    
    // trailing first, so the bell sits on top: fine tentacles from the rim, then ruffled arms
    const L = R * o.len, N = Math.max(10, Math.min(34, Math.round(L / (cell * 2.2)))), flow = o.flow || 0;
    for (let k = 0; k < o.tent; k++) {
      const s = o.tent > 1 ? k / (o.tent - 1) * 2 - 1 : 0, q = Math.sin(k * 12.9898 + ph) * .5 + .5, len = L * (.55 + .45 * q); let prev = P(s * w0 * .97, -R * .04);
      for (let i = 1; i <= N; i++) {
        const u = i / N, sw = R * (.05 + .3 * u) * Math.sin(u * (3.2 + 1.6 * q) - t * (.7 + .25 * q) + k * .55 + ph) + R * .07 * u * Math.sin(u * 11 - t * 1.5 + k), cur = P(s * w0 * (.97 - .3 * u) + sw, -R * .04 - len * u); cur[0] += flow * u * u;
        const pk = Math.max(0, Math.sin(u * 9 - t * (2.2 + q) + k * 2.7)) ** 14; seg(F, prev, cur, cell * (R > cell * 12 ? .95 - .3 * u : .6), mix(mix(c, c2, u), WHITE, .6 * pk), a * ((.72 - .42 * u) * (.5 + .5 * q) + 1.1 * pk * (1 - .5 * u))); prev = cur;
      }
    }
    for (let k = 0; k < 4; k++) {
      const s = (k - 1.5) / 1.5, len = L * (.5 + .12 * Math.sin(k * 2.1 + ph)); let p0 = P(s * R * .2, R * .1), e0 = p0, e1 = p0;
      for (let i = 1; i <= N; i++) {
        const u = i / N, m = P(s * R * (.2 + .12 * u) + R * (.04 + .24 * u) * Math.sin(u * 4 - t * .6 + k * 1.3 + ph), R * .1 - len * u); m[0] += flow * .7 * u * u;
        const f = R * .13 * Math.sin(Math.PI * Math.min(1, u * 1.15 + .12)) * (.65 + .35 * Math.sin(u * 34 - t * 1.7 + k)), g0 = [m[0] - ca * f, m[1] - sa * f], g1 = [m[0] + ca * f, m[1] + sa * f];
        seg(F, p0, m, Math.max(cell, f * 1.4), c2, a * .16 * (1 - u)); seg(F, e0, g0, cell * .8, mix(c2, ICE, .4), a * .8 * (1 - u)); seg(F, e1, g1, cell * .8, mix(c2, ICE, .4), a * .8 * (1 - u)); p0 = m; e0 = g0; e1 = g1;
      }
    }
    const bx = x + sa * h * .4, by = y - ca * h * .4;
    for (let j = Math.max(0, Math.floor((by - B) / cell)); j <= Math.min(rows - 1, (by + B) / cell); j++) for (let i = Math.max(0, Math.floor((bx - B) / cell)); i <= Math.min(cols - 1, (bx + B) / cell); i++) {
      const dx = (i + .5) * cell - x, dy = (j + .5) * cell - y, u = dx * ca + dy * sa, v = (dx * sa - dy * ca) / h, frill = .05 * Math.sin(u / R * 24 + ph + t * .6) * (1.1 + beat); if (v > 1.02 || v < -.13 + frill) continue;
      const wm = w0 * (v > 0 ? Math.sqrt(Math.max(0, 1 - v ** 2.3)) : 1 - 1.4 * v * v - .5 * -v), e = Math.abs(u) / (wm || 1); if (e >= 1 || wm < .5) continue;   // at the very crown the width is zero
      const lon = Math.asin(u / wm), rib = Math.abs(Math.cos(lon * 9)) ** 9 * (.35 + .65 * Math.max(0, 1 - v)), edge = Math.min(1, (1 - e) * wm / cell);
      const inner = Math.max(0, 1 - ((u / (R * .62)) ** 2 + ((v - .3) / .42) ** 2)), org = Math.exp(-((u / (R * .3)) ** 2) - ((v - .66) / .17) ** 2);
      const hl = Math.exp(-(((u + R * .32) / (R * .22)) ** 2) - ((v - .68) / .15) ** 2), rim = Math.exp(-(((v - .01 - frill) / .055) ** 2)), k = (j * cols + i) * 3;
      if (R < cell * 9) { put(d, k, c, a * edge * (.2 + .5 * e ** 4 + .4 * rib)); put(d, k, hot, a * edge * (.4 * rim + .4 * org)); continue; }
      // the bell is a living circuit: traces run down its meridians and jump sideways at right angles, carrying packets
      const mer = lon / Math.PI * 14, lat = v * 7.5, mi = Math.round(mer), li = Math.round(lat), wx = Math.abs(mer - mi) * wm * .22 / cell, wy = Math.abs(lat - li) * h / 7.5 / cell, on1 = Math.abs(Math.sin(mi * 91.7 + Math.floor(lat) * 37.3 + ph)) > .3 ? 1 : 0, on2 = Math.abs(Math.sin(Math.floor(mer) * 53.1 + li * 71.9 + ph)) > .58 ? 1 : 0;
      const tr = Math.max(on1 * clamp01(1.15 - wx), on2 * clamp01(1.05 - wy)), node = wx < .8 && wy < .8 && on1 && on2 ? 1 : 0, pk = Math.max(0, Math.sin(v * 7 + t * 2.1 + mi * 1.9)) ** 10;
      put(d, k, c, a * edge * (.045 + .5 * e ** 7 + .42 * tr)); put(d, k, mix(hot, WHITE, .4), a * edge * (.75 * rim + .3 * hl + .35 * e ** 14 + .9 * tr * pk + .8 * node * (.5 + .5 * Math.sin(t * 2 + mi * 3 + li)) + .25 * org)); put(d, k, c2, a * edge * (.1 * inner + .5 * Math.max(0, .12 - v) / .12));
    }
  }

  // which stroke lies closest to an angle (radians, counter-clockwise, up is up): 3 | 4 - 5 / 6 \\
  const stroke = a => [4, 5, 3, 6][((Math.round(a / .7854) % 4) + 4) % 4];

  // An observation deck facing a black hole. Every cell's line of sight is bent by the hole's
  // gravity (light paths near a non-spinning hole, integrated once per resize), so the thin disc
  // behind it shows arched over and under the shadow, as it would. The gas orbits faster nearer in,
  // and the side coming toward you is brighter. The gas is a wreck: magnetism makes it turbulent, orbits shear the knots
  // into streamers, plasma boils off both faces, flux piles up at the hole until it erupts and whips outward as a white-hot
  // arm, the innermost gas has no orbit left and plunges, and the spinning hole flings two wound-up jets out of its poles.
  class BlackHole {
    static cell = 7; get code() { return { rain: .1, floor: 13 }; }
    // the light this sky throws on the platform: fire runs from where it dies away to where it is strongest
    get tone() { return { fire: [[0, [96, 26, 22]], [.35, [186, 62, 26]], [.7, [240, 128, 36]], [1, [255, 178, 84]]], edge: [255, 206, 128], body: [70, 32, 30], tube: [40, 22, 24], haze: [150, 46, 44] }; }
    layout(W, H) { const land = W > H, sh = land ? Math.min(H * .205, W * .135) : Math.min(W * .19, H * .13); return { cx: W * .5, cy: H * (land ? .4 : .38), sh, deck: H * (land ? .81 : .8), roll: -.15 }; }
    init(W, H, cell, cols, rows) {
      noiseTable(); this.src = Array.from({ length: Math.round(Math.min(380, W * H / 3800)) }, () => ({ u: Math.random(), v: Math.random(), m: .1 + .9 * Math.random() ** 5, c: starColour(), f: rnd(.6, 2.4), ph: rnd(0, 6.28) })); this.lay = new Layer(cell); this.L = this.layout(W, H);
      const n = cols * rows, pr = this.pr = new Float32Array(n), pa = this.pa = new Float32Array(n); for (let k = 0; k < n; k++) { const x = ((k % cols + .5) * cell - this.L.cx) / this.L.sh, y = (this.L.cy - (((k / cols) | 0) + .5) * cell) / this.L.sh; pr[k] = Math.hypot(x, y); pa[k] = Math.atan2(y, x) / 6.2832; }   // distance from the centre and angle in turns
      this.space(W, H, cell, cols, rows); this.stage(W, H, cell, cols, rows);
    }
    space(W, H, cell, cols, rows) {
      const L = this.L, px = L.sh / 2.7, D = 34, inc = .16, si = Math.sin(inc), ci = Math.cos(inc), cr = Math.cos(L.roll), sr = Math.sin(L.roll), hit = this.hit = [], wind = this.wind = [], Rf = new Float32Array(cols * rows);
      const top = Math.min(rows, Math.ceil((L.deck + H * .06) / cell));
      for (let j = 0; j < top; j++) for (let i = 0; i < cols; i++) {
        const ox = ((i + .5) * cell - L.cx) / px, oy = -((j + .5) * cell - L.cy) / px, X = ox * cr - oy * sr, Y = ox * sr + oy * cr; if (Math.abs(X) > 15 || Math.abs(Y) > 9) continue;
        let x = 0, y = D * si, z = D * ci, vx = X, vy = -D * si + Y * ci, vz = -D * ci - Y * si; const n = Math.hypot(vx, vy, vz); vx /= n; vy /= n; vz /= n;
        const h2 = (y * vz - z * vy) ** 2 + (z * vx - x * vz) ** 2 + (x * vy - y * vx) ** 2;
        for (let s = 0, m = 0, q2 = 0, wi = 1; s < 420 && m < 2; s++) {
          const r2 = x * x + y * y + z * z, r = Math.sqrt(r2); if (r < 1.03 || (r > D * 1.05 && s > 5)) break;
          const h = Math.max(.025, r > 6 ? r * .09 : r * .045), f = -1.5 * h2 / (r2 * r2 * r) * h, y0 = y, x0 = x, z0 = z; vx += x * f; vy += y * f; vz += z * f; x += vx * h; y += vy * h; z += vz * h;
          { const rho = Math.hypot(x, z), w1 = Math.abs(y) < .3 * rho ? 1 : 0; if (w1 !== wi && s && q2 < 3 && rho > 1.6 && rho < 10.5) { q2++; const b = Math.min(.55, Math.sqrt(.5 / rho)), los = (-z * vx + x * vz) / rho / Math.hypot(vx, vy, vz) * -b; if (rho > 3.4 || q2 === 1) wind.push((j * cols + i) * 3, rho, Math.atan2(z, x) / 6.2832 + (y > 0 ? 0 : .43), 1 / (1 - los), 1.05 * rho ** -1.5); } wi = w1; }
          if ((y0 > 0) !== (y > 0)) {
            const q = y0 / (y0 - y), hx = x0 + (x - x0) * q, hz = z0 + (z - z0) * q, R = Math.hypot(hx, hz);
            if (R > 1.5 && R < 12.5) { m++; if (!Rf[j * cols + i]) Rf[j * cols + i] = R; const b = Math.min(.58, Math.sqrt(.5 / (R - 1))), vn = Math.hypot(vx, vy, vz), los = (-hz * vx + hx * vz) / R / vn * -b; hit.push((j * cols + i) * 3, R, Math.atan2(hz, hx) / 6.2832, Math.sqrt((1 - 1 / R) * (1 - b * b)) / (1 - los), 1.15 * R ** -1.5); }
          }
        }
      }
      const ramped = ramp([[0, [70, 38, 170]], [.22, [150, 60, 190]], [.42, [214, 74, 128]], [.62, [240, 140, 40]], [.8, [255, 204, 110]], [1, [255, 250, 236]]]); this.col = [];
      for (let k = 0; k < hit.length; k += 5) this.col.push(ramped(Math.min(1, .98 * hit[k + 3] ** 1.1 * (3.1 / hit[k + 1]) ** .55)));
      this.em = Float32Array.from(this.col, (_, m) => { const r = hit[m * 5 + 1], g = hit[m * 5 + 3]; return smooth(12.5, 8.5, r) * (r < 3 ? .75 * smooth(1.4, 3, r) + .5 : .34 + 2.2 * Math.exp(-(r - 3) / 1.6)) * g ** 2.7; });
      this.hit = Float32Array.from(hit); const wf = ramp([[0, [96, 30, 110]], [.4, [206, 52, 78]], [.7, [255, 122, 40]], [1, [255, 214, 150]]]); this.wcol = []; for (let k = 0; k < wind.length; k += 5) this.wcol.push(wf(clamp01(.95 * wind[k + 3] * (2.6 / wind[k + 1]) ** .4 - .1))); this.wind = Float32Array.from(wind);
      // the gas is written along its own orbits: each character is a stroke that follows the flow
      const G = this.grain = new Uint8Array(cols * rows); for (let j = 1; j < rows - 1; j++) for (let i = 1; i < cols - 1; i++) { const n = j * cols + i; if (!Rf[n] || !Rf[n - 1] || !Rf[n + 1] || !Rf[n - cols] || !Rf[n + cols]) continue; G[n] = stroke(Math.atan2(Rf[n - cols] - Rf[n + cols], Rf[n + 1] - Rf[n - 1]) + Math.PI / 2); }
    }
    stage(W, H, cell, cols, rows) {
      const L = this.L, T = this.tone; this.fire = ramp(T.fire);
      { const ry = H * (W > H ? .078 : .05), rx = Math.min(W * (W > H ? .4 : .47), H * .76); this.plat = { px: L.cx, py: L.deck + ry, rx, ry, th: H * .022 }; }
      // the watcher, from behind: a fit eighteen-year-old, shirtless, in sweatpants gathered at the ankle; weight on one leg, a
      // hand in his pocket. Each part is a table of [height, left edge, right edge] in body heights; g is how much light reaches it
      const S = this.S = Math.min(H * .49, W * .56), fx = this.fx = L.cx - L.sh * (W > H ? 1.5 : 1.15), fy = this.fy = L.deck + H * .088, n = cols * rows, M = this.man = new Float32Array(n), lit = this.lit = new Float32Array(n), edge = this.edge = new Float32Array(n); this.Q = (u, v) => [fx + u * S, fy - v * S];
      const parts = [
        [.26, [[.5, -.103, 0], [.465, -.107, -.004], [.42, -.112, -.009], [.36, -.116, -.022], [.3, -.117, -.035], [.27, -.116, -.041], [.22, -.121, -.043], [.16, -.123, -.05], [.1, -.122, -.058], [.068, -.124, -.06], [.046, -.114, -.072], [.032, -.115, -.074], [.016, -.127, -.072], [-.006, -.136, -.072]]],
        [.95, [[.5, 0, .103], [.465, .004, .106], [.42, .006, .107], [.36, .01, .104], [.3, .015, .098], [.27, .018, .094], [.22, .017, .096], [.16, .02, .093], [.1, .025, .087], [.068, .025, .089], [.046, .036, .078], [.032, .037, .077], [.016, .034, .087], [-.004, .034, .094]]],
        [.42, [[.9, -.028, .03], [.88, -.029, .031], [.866, -.035, .037], [.856, -.047, .049], [.846, -.066, .068], [.836, -.085, .086], [.824, -.103, .103], [.81, -.115, .114], [.785, -.119, .118], [.75, -.117, .115], [.71, -.108, .107], [.67, -.096, .096], [.63, -.084, .085], [.6, -.08, .081], [.582, -.081, .082], [.576, -.087, .088], [.55, -.094, .094], [.52, -.101, .1], [.49, -.104, .103], [.462, -.105, .104]]],
        [1, [[1.006, -.008, .014], [1.001, -.022, .027], [.991, -.033, .037], [.973, -.041, .045], [.947, -.044, .047], [.922, -.041, .045], [.902, -.033, .038], [.884, -.027, .03]]],
        [0, [[.834, -.097, -.086], [.827, -.112, -.08], [.816, -.127, -.077], [.8, -.139, -.078], [.78, -.148, -.082], [.755, -.156, -.09], [.725, -.163, -.1], [.69, -.168, -.111], [.655, -.171, -.121], [.63, -.175, -.127], [.61, -.177, -.126], [.585, -.174, -.119], [.555, -.163, -.11], [.525, -.146, -.1], [.5, -.129, -.09], [.482, -.118, -.083]]],
        [1, [[.834, .086, .097], [.827, .08, .113], [.816, .077, .128], [.8, .078, .14], [.78, .081, .148], [.755, .087, .153], [.725, .094, .155], [.69, .101, .153], [.655, .107, .15], [.63, .111, .151], [.61, .112, .158], [.585, .114, .165], [.555, .119, .167], [.52, .127, .163], [.49, .134, .159], [.472, .136, .158], [.455, .133, .164], [.428, .132, .168], [.402, .137, .164], [.384, .143, .155]]],
      ];
      parts.forEach(([g, T], pi) => { for (let j = Math.max(0, Math.floor((fy - T[0][0] * S) / cell)); j < rows && j * cell < fy - T[T.length - 1][0] * S; j++) {
        const v = clamp01((fy - (j + .5) * cell) / S - T[T.length - 1][0]) + T[T.length - 1][0]; let k = 0; while (k < T.length - 2 && T[k + 1][0] > v) k++; const q = clamp01((T[k][0] - v) / (T[k][0] - T[k + 1][0])), wd = S, l = fx + (T[k][1] + (T[k + 1][1] - T[k][1]) * q) * wd, r = fx + (T[k][2] + (T[k + 1][2] - T[k][2]) * q) * wd;
        for (let i = Math.max(0, Math.floor(l / cell)); i < cols && i * cell < r; i++) {
          const a = clamp01(Math.min(r, (i + 1) * cell) / cell - Math.max(l, i * cell) / cell), c = j * cols + i, x = (i + .5) * cell, u = clamp01((x - l) / (r - l)) * 2 - 1;
          // round each part like the limb it is: bright where it turns to the light, falling to nothing by its middle
          let e = g * clamp01((u + .35) / 1.35) ** 2.5; if (pi === 2) { e *= 1 + 1.2 * smooth(.8, .84, v); const sp = (x - fx) / S, B = (a, b, p, q) => Math.exp(-(((sp - a) / p) ** 2) - ((v - b) / q) ** 2);   // bare back: shoulder blade and the long muscle beside the spine catch a little, the waistband a line
            e += .16 * B(.062, .775, .016, .034) + .1 * B(.03, .66, .01, .06) + (v > .566 && v < .582 ? .22 * smooth(.01, .085, sp) : 0); }
          if (pi === 1) e *= .8 + .45 * nz(v * 1.1 + .1, u * .12 + v * .5);   // folds in the cloth
          M[c] = Math.max(M[c], a); lit[c] = lit[c] * (1 - a) + a * e; edge[c] = edge[c] * (1 - a) + a * (pi === 2 ? .95 * smooth(.8, .84, v) : pi === 4 ? 0 : g) * clamp01(1.25 - (r - x) / cell);
        }
      } });
    }
    step(dt, t, W, H) { this.L = this.layout(W, H); }
    atmosphere() {}
    // thin glowing dust round the light, just enough for anything standing in front to show as a silhouette
    haze(F, cell, t, near, k = 1) {
      const { sh, deck } = this.L, { cols, d } = F, { pr, pa } = this, c = this.tone.haze, far = cols > F.rows ? 4.2 : 6.4, end = Math.min(pr.length, Math.floor((deck + sh * .3) / cell) * cols);
      for (let n = 0; n < end; n++) { const r = pr[n]; if (r < near || r > far) continue; const l = Math.log(r), q = nz(pa[n] + .42 * l + t * .006, l * .5 + t * .012), v = 1 - Math.abs(2 * q - 1), a = smooth(near, near + .6, r) * smooth(far, 1.3, r) ** (far > 5 ? .8 : 1.1); put(d, n * 3, c, k * a * (.2 + .24 * q + .5 * v ** 5)); }
    }
    draw(F, W, H, p, t, cell) { this.sky(F, W, H, p, t, cell); this.deck(F, W, H, p, t, cell); }
    sky(F, W, H, p, t, cell) { this.lens(F, W, H, t, cell, 1); this.haze(F, cell, t, 1.5); this.hole(F, t, cell, 1, 1, 1); }
    lens(F, W, H, t, cell, mass) {
      const L = this.L, { cx, cy, sh, deck } = L;
      // The sky behind is bent too. A star at offset b from the hole is seen at (b ± √(b² + 4E²)) / 2, where E is the
      // Einstein radius for this distance: E² = 2·rs·D. As the view drifts, stars slide round that ring and stretch along it.
      const E = Math.sqrt(2 * 34 * mass) * sh / 2.7, sw = W * 1.5, shh = H * 1.5;
      for (const s of this.src) {
        const bx = ((s.u * sw + t * 5) % sw) - sw / 2, by = (s.v - .5) * shh + bx * L.roll, b = Math.hypot(bx, by) || 1, q = Math.sqrt(b * b + 4 * E * E), tw = 1 + .25 * Math.sin(t * s.f + s.ph);
        for (const th of [(b + q) / 2, (b - q) / 2]) {
          const at = Math.abs(th); if (at < sh * 1.02) continue; const mu = Math.min(3, 1 / Math.abs(1 - (E / at) ** 4)), al = s.m * tw * (th > 0 ? 1 : .8) * Math.min(1.4, .25 + .75 * mu), an = Math.atan2(by, bx) + (th < 0 ? Math.PI : 0), half = Math.min(.5, cell * .5 * Math.min(7, at / b) / at), x0 = cx + Math.cos(an) * at, y0 = cy + Math.sin(an) * at; if (y0 > deck || al < .2) continue;
          if (at / b < 1.9) F.disc(Math.floor(x0 / cell), Math.floor(y0 / cell), .5, s.c, al); else for (let m = -2; m < 2; m++) F.line(cx + Math.cos(an + half * m / 2) * at, cy + Math.sin(an + half * m / 2) * at, cx + Math.cos(an + half * (m + 1) / 2) * at, cy + Math.sin(an + half * (m + 1) / 2) * at, cell * .6, s.c, al * .7);
        }
      }
    }
    // size: how wide the shadow has opened, 0..1. fed: how much gas is falling in (it lights from the outside inward). jet: its jets
    hole(F, t, cell, size, fed, jet) {
      const { cx, cy, sh } = this.L, { cols, rows, d } = F, h = this.hit, T = 16, a1 = (t / T) % 1, a2 = (a1 + .5) % 1, w1 = 1 - Math.abs(2 * a1 - 1), { pr } = this, S = size * .97;
      // the shadow swallows everything behind it
      for (let j = Math.max(0, Math.floor((cy - sh) / cell)); j < (cy + sh) / cell && j < rows; j++) for (let i = Math.max(0, Math.floor((cx - sh) / cell)); i < (cx + sh) / cell && i < cols; i++) { const n = j * cols + i; if (pr[n] < S) { const k = n * 3; d[k] = d[k + 1] = d[k + 2] = 0; } }
      // eruptions: a knot of trapped magnetism lets go near the edge, races outward, and its orbit winds it into an arm
      const N = 96, P = 15, er = []; let flare = 0; if (fed > .5) for (let e = 0; e < 3; e++) { const q = t / P + e / 3, g = (q % 1) * P, sd = Math.sin((Math.floor(q) * 3 + e) * 91.7) * 43758.5, p0 = sd - Math.floor(sd), am = smooth(0, 1.2, g) * Math.exp(-g / 4.5) * smooth(P, P - 3, g), at = new Float32Array(N), aa = new Float32Array(N); flare += am; for (let k = 0; k < N; k++) { const R = 1.5 + 11 * k / N, f = (R - 2.4 - g * .75) / (f0(R, g)); at[k] = p0 - 1.15 * R ** -1.5 * g; aa[k] = am * 3.2 * Math.exp(-f * f); } er.push([at, aa, .07 + .012 * g]); }
      function f0(R, g) { return R > 2.4 + g * .75 ? .7 : 1.6 + g * .22; }
      this.flare = Math.min(1, flare * .8) * fed; const rim = 13.5 - 12.5 * smooth(0, 1, fed), hot = [255, 238, 206];
      const flow = (u, v) => { const q = nz(u + .5, v * .7 + .3), w = q - .5, m = nz(u * 2 + .3 * w, v * 1.1 + .9 * w), r = 1 - Math.abs(2 * m - 1), f = 1 - Math.abs(2 * nz(u * 5 - .4 * w, v * 2.3 + 1.1 * w) - 1); return (r ** 9 * 1.5 + f ** 8 * .8) * smooth(.22, .66, q) + .1 * smooth(.5, .8, q); };
      for (let k = 0, m = 0; k < h.length; k += 5, m++) {
        const r = h[k + 1], ph = h[k + 2], om = h[k + 4], v = r * .23, on = fed >= 1 ? 1 : smooth(rim, rim + 2.5, r) * Math.min(1, fed * 1.6); if (on < .01) continue;   // two copies of the flow, cross-faded, so it never winds up
        const n = flow(ph + om * a1 * T, v) * w1 + flow(ph + .37 + om * a2 * T, v + .5) * (1 - w1); put(d, h[k], this.col[m], on * this.em[m] * (r < 3 ? 0 : .035 + 2.1 * n));
        if (r < 3) { const s = nz(ph * 3 + om * 2.4 * a1 * T - 1.1 * r, r * .1) * w1 + nz(ph * 3 + om * 2.4 * a2 * T - 1.1 * r, r * .1 + .5) * (1 - w1); put(d, h[k], this.col[m], on * 1.1 * smooth(1.5, 2.2, r) * smooth(.6, .76, s)); }
        const b = Math.min(N - 1, ((r - 1.5) / 11 * N) | 0); for (const [at, aa, w] of er) if (aa[b] > .02) { let q = ph - at[b]; q -= Math.round(q); q /= w; if (q > -1 && q < 1) put(d, h[k], hot, on * aa[b] * (1 - q * q) ** 2 * (.25 + 1.6 * n) * Math.min(1, .25 + this.em[m])); }
      }
      // plasma torn off both faces of the disc
      const wd = this.wind; for (let k = 0, m = 0; k < wd.length; k += 5, m++) {
        const r = wd[k + 1], ph = wd[k + 2], om = wd[k + 4], on = fed >= 1 ? 1 : smooth(rim, rim + 3, r) * fed; if (on < .01) continue; const f = (u, v) => { const q = nz(u, v), g = nz(u * 3 + .3 * (q - .5), v * 1.7 - t * .02 + .6 * (q - .5)), e = 1 - Math.abs(2 * g - 1); return e ** 9 * smooth(.45, .7, q); };
        const n = f(ph + om * a1 * T, r * .15) * w1 + f(ph + .37 + om * a2 * T, r * .15 + .5) * (1 - w1); if (n > .01) put(d, wd[k], this.wcol[m], on * n * (1.5 + 1.2 * this.flare) * wd[k + 3] ** 2 * smooth(10.5, 6, r) * (pr[wd[k] / 3] < 1.05 ? 0 : 1));
      }
      if (jet > .01) this.jets(F, t, cell, jet);
      if (size > .02) for (let k = 0; k < 90; k++) { const a = k / 90 * 6.2832, b = (k + 1) / 90 * 6.2832, q = sh * .965 * size; F.line(cx + Math.cos(a) * q, cy + Math.sin(a) * q, cx + Math.cos(b) * q, cy + Math.sin(b) * q, cell * .8, WHITE, size * (1 + .55 * Math.cos(a))); }   // light that has circled the hole
    }
    // field lines anchored to the spinning hole are wound like rope and fling plasma out along the axis
    jets(F, t, cell, gain) {
      const { cx, cy, sh, deck, roll } = this.L, sr = Math.sin(roll), cr = Math.cos(roll), cool = [122, 128, 255], hot = [224, 220, 255], edge = [214, 92, 240], fl = this.flare || 0;
      for (const up of [1, -1]) { const g = gain * (up > 0 ? 1 : .5), z0 = up > 0 ? .98 : 1.16, Z = 30, P = (z, x) => [cx + (sr * z * up + cr * x) * sh, cy - (cr * z * up - sr * x) * sh], wide = z => .05 + .15 * (z - z0 + .06) ** .62;
        for (let s = 0; s < 6; s++) { let a = null; for (let k = 0; k <= Z; k++) { const z = z0 + k / Z * 1.7, f = s * 1.0472 + 5.2 * (z - z0) ** .8 - t * 2.1 * up + .5 * Math.sin(z * 7 - t * 1.7 + s), b = P(z, wide(z) * Math.sin(f) * (1 + .22 * Math.sin(z * 11 - t * 2.6 + s * 2))), dp = .5 + .5 * Math.cos(f); if (b[1] > deck) break; if (a) { const kn = Math.max(0, Math.sin(z * 6 - t * 2.4 + s * .7)) ** 6; seg(F, a, b, cell * (.6 + .3 * dp), mix(mix(cool, edge, s % 3 / 2.4), hot, .3 * dp + .6 * kn), g * (.35 + 1.2 * dp + 1.3 * kn) * smooth(0, .1, k / Z) * (1.1 - .6 * k / Z) * (1 + fl)); } a = b; } }
        for (let k = 0; k < 22; k++) { const z = z0 + k / 22 * 1.7, [x, y] = P(z, 0); if (y < deck) F.glow(x, y, sh * (.1 + wide(z) * .9), cool, g * (.08 + .12 * nz(z * .22 - t * .09, .3)) * (1 - .5 * k / 22)); } }
    }
    deck(F, W, H, p, t, cell) {
      // a round observation platform: one solid disc, three clean rings, a rail along the far side
      const L = this.L, C = this.tone, d = F.d, { cols, rows } = F, rim = C.rail || mix(p.c3, WHITE, .45), rh = H * .085, { S, man: M, Q, plat: { px, py, rx, ry, th } } = this, vio = C.deck || mix(p.c2, ICE, .25), top = py - ry;
      for (let j = Math.floor(top / cell); j < rows; j++) for (let i = 0; i < cols; i++) {
        const x = ((i + .5) * cell - px) / rx, y = (j + .5) * cell, e = (y - py) / ry, q = Math.hypot(x, e), o = (j * cols + i) * 3;
        if (q < 1) { const sj = Math.max(0, Math.round((top - (y - top) * 2.1) / cell - .5)), s = (sj * cols + i) * 3, k = .2 * (1 - .75 * (e + 1) / 2), r0 = d[s] * k, r1 = d[s + 1] * k, r2 = d[s + 2] * k, ln = [.62, .972].reduce((a, g) => Math.max(a, 1.25 - Math.abs(q - g) * q / (Math.hypot(x / rx, e / ry) + 1e-6) / (cell * .75)), 0); if (this.grain) this.grain[o / 3] = 0; d[o] = r0; d[o + 1] = r1; d[o + 2] = r2; put(d, o, vio, .17 + .07 * (1 - q)); if (ln > 0) put(d, o, mix(rim, vio, .5 + .5 * e), Math.min(1, ln) * (.34 + .5 * (q > .9 ? 1 : 0))); }
        else if (Math.abs(x) < 1 && y > py && y < py + ry * Math.sqrt(1 - x * x) + th) { d[o] = d[o + 1] = d[o + 2] = 0; put(d, o, vio, .05); if (y > py + ry * Math.sqrt(1 - x * x) + th - cell) put(d, o, vio, .42); }
      }
      const Rl = (g, up) => [px + Math.cos(g) * rx * .975, py + Math.sin(g) * ry * .975 - up]; for (let k = 0; k <= 12; k++) { const g = Math.PI * (1 + k / 12), l = .35 + .65 * Math.sin(g + Math.PI); F.line(...Rl(g, 0), ...Rl(g, rh), cell * .7, rim, .45 * l); }
      for (let k = 0; k < 48; k++) { const g = Math.PI * (1 + k / 48), g1 = Math.PI * (1 + (k + 1) / 48), l = .35 + .65 * Math.sin(g + Math.PI); F.line(...Rl(g, rh), ...Rl(g1, rh), cell * .9, rim, .8 * l); }
      for (const [u, q] of [[.06, .9], [-.095, .9]]) F.shade(Q(u, 0), Q(u - .34, -.13), S * .03, S * .055, q);   // his shadow falls away from the hole
      // a silhouette. The hole's light only grazes the side of him that faces it: one thin gold line, dying to ember within a hand's width
      const fire = this.fire, gold = this.gold || C.edge, pulse = (1 + .1 * Math.sin(t * .5) + .05 * Math.sin(t * .83 + 1)) * (1 + .5 * (this.flare || 0)) * (this.power ?? 1);
      for (let k = 0; k < M.length; k++) if (M[k]) { if (this.grain) this.grain[k] = 0; const o = k * 3, m = 1 - M[k], q = this.lit[k], e = this.edge[k]; d[o] *= m; d[o + 1] *= m; d[o + 2] *= m; put(d, o, C.body, .3 * M[k]); put(d, o, fire(Math.min(1, q * 1.15)), M[k] * q * .8 * pulse); put(d, o, gold, M[k] * e * .72 * pulse); }
      // the telescope, trained on the hole
      { const S = this.S, tx = px + L.sh * (W > H ? 1.62 : 1.25), ty = py + ry * .1, V = (u, v) => [tx + u * S, ty - v * S], body = C.tube, ember = fire(.42), fire2 = mix(fire(1), gold, .4), lay = this.lay.begin(tx - S * .5, ty - S, tx + S * .5, ty + S * .1), cap = (a, b, r1, r2, c = body) => lay.cap(a, b, r1 * S, r2 * S, c, 1), ln = (P, a, c = fire2) => poly(F, P, cell * .85, c, a);
        cap(V(0, .5), V(-.02, -.02), .016, .012); cap(V(0, .5), V(-.17, .02), .02, .013); cap(V(0, .5), V(.17, .02), .02, .013); cap(V(0, .47), V(0, .54), .034, .04); cap(V(.27, .42), V(.2, .462), .018, .024); cap(V(.2, .462), V(-.12, .652), .036, .042); cap(V(-.12, .652), V(-.33, .776), .056, .062); lay.over(F, 1);
        ln([V(-.31, .825), V(-.345, .775), V(-.365, .722)], .95); for (let k = 0; k < 8; k++) { const u = k / 8, w = (k + 1) / 8, P = q => q < .45 ? V(-.365 + .23 * q / .45, .722 - .115 * q / .45) : V(-.135 + .315 * (q - .45) / .55, .607 - .182 * (q - .45) / .55), a = .95 * (1 - u) ** .9 + .1; ln([P(u), P(w)], a, mix(fire2, ember, u)); ln([P(u), P(w)].map(([x, y]) => [x + cell, y - cell]), a * .55, ember); }
        ln([V(-.03, .45), V(-.185, .03)], .5, mix(ember, fire2, .4)); ln([V(-.012, .44), V(-.03, 0)], .24, ember); ln([V(.03, .43), V(.155, .03)], .16, ember); }
    }
  }

  // The whole death of a massive star, seen from the same platform, and what it leaves. A red supergiant boils. Its skin turns
  // to glass and shows the shells burning inside it, hydrogen out to iron. Iron gives nothing back, so the core falls in at a
  // quarter of the speed of light and the light goes out. The rebound stalls, sloshes, breaks through the surface in one flash,
  // and the star comes apart in fingers of its own elements. What falls back opens a black hole, which feeds, throws jets,
  // starves and goes dark, until the dust gathers somewhere new. One round takes about two minutes.
  class StarDeath extends BlackHole {
    get code() { return { rain: .1, floor: 13, pace: .5 }; }
    space(W, H, cell, cols, rows) {
      super.space(W, H, cell, cols, rows); this.orbit = this.grain; this.radial = Uint8Array.from(this.pa, a => stroke(a * 6.2832)); this.grain = new Uint8Array(cols * rows);
      this.skin = ramp([[0, [44, 5, 12]], [.3, [150, 22, 18]], [.55, [236, 76, 26]], [.8, [255, 156, 60]], [1, [255, 226, 160]]]); this.debris = ramp([[0, [96, 84, 255]], [.3, [84, 120, 255]], [.4, [72, 190, 214]], [.52, [255, 186, 92]], [.74, [255, 96, 48]], [1, [226, 46, 86]]]);
      this.lights = [[[60, 14, 20], [196, 52, 28], [255, 150, 80]], [[34, 34, 110], [104, 140, 255], [226, 236, 255]], [[90, 26, 60], [240, 110, 90], [255, 216, 170]], [[96, 26, 22], [226, 110, 34], [255, 206, 128]]];
      this.fire = x => mix(x < .5 ? mix(this.lt[0], this.lt[1], x * 2) : this.lt[1], this.lt[2], Math.max(0, x * 2 - 1)); this.lt = this.lights[0];
    }
    stage(W, H, cell, cols, rows) { const f = this.fire; super.stage(W, H, cell, cols, rows); this.fire = f; }
    sky(F, W, H, p, t, cell) {
      const { cx, cy, sh, deck } = this.L, { d, cols } = F, { pr, pa, grain } = this, q = t % 64, end = pr.length, S = (a, b) => smooth(a, b, q), bell = (a, b, c, e) => S(a, b) * (1 - S(c, e));
      const dead = S(17, 20.5), born = S(57.5, 63.5), grow = q > 40 ? born : 1, flash = S(24, 24.9) * Math.exp(-Math.max(0, q - 24.9) / 1.3), size = bell(31, 35.5, 57, 60), fed = bell(33, 41, 54, 59), jet = bell(38.5, 41, 52, 55.5);
      // whose light falls on the platform: the red star, the flash, the wreck, the disc
      const k1 = bell(23.8, 24.6, 26.5, 30), k2 = bell(26.5, 30, 34, 40), k3 = bell(34, 40, 56, 60), k0 = Math.max(0, 1 - k1 - k2 - k3); this.lt = [0, 1, 2].map(i => [0, 1, 2].map(c => k0 * this.lights[0][i][c] + k1 * this.lights[1][i][c] + k2 * this.lights[2][i][c] + k3 * this.lights[3][i][c])); this.gold = this.lt[2];
      grain.fill(0); this.flare = 0; this.lens(F, W, H, t, cell, Math.max(.0001, size)); this.haze(F, cell, t, .2, (1 - .72 * bell(18, 20.5, 23.6, 24.6)) * (1 - .5 * S(38, 43) * (1 - S(57, 61))));
      if (size > 0) { this.hole(F, t, cell, size, fed, jet); if (fed > .3) for (let n = 0; n < end; n++) grain[n] = this.orbit[n]; }
      if (q < 25.5 || born > .02) {   // ---- the star
        const lim0 = 1.86 * grow * (1 + .018 * Math.sin(t * .9)), glass = bell(7.5, 12, 57, 57.1) * .93, burst = q < 40 ? S(24, 25.2) : 0, R = [1, .78, .6, .46, .34, .23, .13], C = [[255, 96, 56], [255, 168, 60], [255, 226, 120], [96, 230, 170], [70, 190, 255], [150, 116, 255], [255, 250, 240]];
        const fall = R.map((_, i) => i ? S(17 + (6 - i) * .45, 18.7 + (6 - i) * .55) : 0), still = 1 - S(22, 24), stall = bell(19.8, 20.6, 24.6, 25), shock = (.24 + .22 * S(19.8, 21) + 1.5 * S(21.8, 24.6) ** 1.6);
        for (let n = 0; n < end; n++) {
          const r = pr[n]; if (r > lim0 * 1.5) continue; const a = pa[n], k = n * 3, wob = nz(a * 2, t * .009 + .2), lim = lim0 * (.95 + .1 * wob);
          if (r > lim) { const e = (r - lim) / lim0, arc = nz(a * 5, e * .5 - t * .012), l = 1 - Math.abs(2 * arc - 1); put(d, k, [255, 74, 36], (1 - burst) * (.42 * Math.exp(-e / .06) + 1.1 * l ** 7 * Math.exp(-e / .13))); continue; }   // skin boiling over the edge
          const o = r / lim, z = Math.sqrt(1 - o * o), x = r * Math.cos(a * 6.2832) / (lim * (.5 + .5 * z)), y = r * Math.sin(a * 6.2832) / (lim * (.5 + .5 * z)), n1 = nz(x * .2 + t * .0035, y * .2 + .1), n2 = nz(x * .2 + .5, y * .2 - t * .004), m = nz(x * .5 + .3 * n1, y * .5 + .3 * n2 + t * .004), boil = clamp01(.58 + 1.7 * (n1 * .5 + n2 * .5 - .5) + .5 * (m - .5)), lane = Math.abs(2 * m - 1);
          const veil = 1 - glass * smooth(1, .82, o); d[k] = d[k + 1] = d[k + 2] = 0; put(d, k, this.skin(boil * (.66 + .34 * z)), veil * (1 - burst) * (.3 + 1.2 * boil * boil) * (.62 + .38 * z) * (.3 + .7 * smooth(0, .34, lane)));
          if (glass > .01) {
            let L = 0; for (let i = 1; i < 7; i++) if (r < lim * R[i] * (1 - fall[i]) * (.86 + .28 * nz(a * (1 + i % 3), i * .13 + t * .008))) L = i; const c = C[L], out = lim * R[L] * (1 - fall[L]) * (.86 + .28 * nz(a * (1 + L % 3), L * .13 + t * .008)), w = 1 - clamp01((out - r) / (.13 * lim0)), turb = nz(a * 3 + r * .2, r * .45 - t * .02 * (L + 1) + L * .3), dim = (1 - dead) * (1 - burst);
            put(d, k, c, glass * dim * (.05 + (.4 + .06 * L) * smooth(.4, .8, turb) + (L ? .6 : 0) * w ** 2 * smooth(.25, .7, turb)));
            if (L === 6) put(d, k, WHITE, glass * dim * .9);
            const inf = bell(17, 18.2, 22.5, 24); if (inf > .01) { const s = .6 * nz(a * 7, r * .16 + t * .2) + .4 * nz(a * 19, r * .3 + t * .3); put(d, k, mix([170, 70, 210], [255, 84, 60], o), inf * smooth(.5, .72, s) * smooth(1, .8, o) * 1.1); if (s > .5) grain[n] = this.radial[n]; }   // everything falling at once
          }
          if (stall > 0) { const sl = shock * (1 + still * (.26 * Math.cos(a * 6.2832 - 2.3 * t) + .13 * Math.cos(a * 12.566 + 1.7 * t)) + .16 * (nz(a * 4, t * .03) - .5)); if (r < sl) { const b = nz(a * 3 + .1 * r, r * .5 - t * .05), g = 1 - Math.abs(2 * b - 1); put(d, k, mix([255, 92, 60], [170, 200, 255], clamp01(1 - r / sl + .2)), stall * (.16 + 1.3 * g ** 4 + 1.5 * smooth(.88, 1, r / sl))); } }
        }
        const ember = S(17.5, 20) * (1 - S(25, 26)); if (ember > .01) { F.glow(cx, cy, sh * .5, [130, 170, 255], ember * .9); F.disc(cx / cell, cy / cell, Math.max(1.2, sh * .06 / cell), ICE, 2 * ember); }
      }
      const e = q - 24.5; if (e > 0 && q < 60) {   // ---- the star's body, thrown outward
        const Rx = 1.7 + 4.4 * (1 - Math.exp(-e / 6.5)), al = S(24.5, 25.4) * (1.6 * Math.exp(-e / 5.5) + .2) * (1 - S(53, 60)), clear = S(30, 36);
        // once it has spread, the wreck drifts too slowly to see, so a third of its rows are worked out each frame and the rest kept
        const B = this.wreck || (this.wreck = new Float32Array(end * 3)), rad = this.streak || (this.streak = new Uint8Array(end)), part = e > 11 && Math.abs(t - this.wreckAt) < .1, turn = this.turn = ((this.turn || 0) + 1) % 3; this.wreckAt = t;
        for (let n = 0; n < end; n++) {
          if (part && ((n / cols) | 0) % 3 !== turn) { n += cols - 1; continue; } const k = n * 3; B[k] = B[k + 1] = B[k + 2] = rad[n] = 0;
          const r = pr[n], a = pa[n], s = r / (Rx * (.87 + .2 * nz(a * 2, .37) + .07 * nz(a * 11, .6))); if (s > 1.04 || (clear > .9 && r < 1.9)) continue; const w = nz(a * 3, s * .4 + t * .002) - .5, u = a + .07 * w, f = 1 - Math.abs(2 * nz(u * 5, s * .3 + .25 * w) - 1), g = 1 - Math.abs(2 * nz(u * 12, s * .8 + .6 + .3 * w) - 1), body = smooth(.12, .5, s) * smooth(1.02, .88, s), I = (f ** 9 * 1.7 + g ** 9 * .9) * (.3 + 1.2 * smooth(.3, .7, nz(u * 2 + .3, s * .5))) + .012;
          put(B, k, this.debris(clamp01(s * .95 + .5 * w)), al * body * I * (1 - .96 * clear * smooth(3.4, 1.4, r))); put(B, k, [190, 214, 255], al * .8 * Math.exp(-(((s - .985) / .014) ** 2)) * (.4 + f)); put(B, k, [104, 96, 255], al * .3 * Math.exp(-s * 3.2) * (1 - clear));
          if (I > .3) rad[n] = 1;
        }
        for (let n = 0, k = 0; n < end; n++, k += 3) { d[k] += B[k]; d[k + 1] += B[k + 1]; d[k + 2] += B[k + 2]; if (rad[n] && !grain[n]) grain[n] = this.radial[n]; }
      }
      if (flash > .01) { for (let n = 0; n < end; n++) { const r = pr[n]; put(d, n * 3, [206, 222, 255], flash * (.03 + 2.1 * Math.exp(-r / 1.15) + .5 * smooth(.45, .75, nz(pa[n] * 7, .2)) * Math.exp(-r / 2.2))); } }
      this.flare = Math.max(this.flare, flash * 1.9); this.power = (.8 - .66 * bell(18, 20.5, 23.6, 24.4)) * grow + (1 - grow) * bell(40, 41, 56, 60) + .12;
    }
  }

  // The same platform under a magnetar: a dead star a few miles across with the strongest magnetism known, so strong that empty
  // space itself splits light in two. One kind trembles along the field, the other across it, and both turn to follow it as they
  // leave. That is drawn literally: every character out there is a stroke lying along the field (cyan) or across it (magenta),
  // and as each shell of light passes, the strokes swing a quarter turn. The field is a dipole wrung into a twist, leaning off
  // the axis it spins on. Now and then the crust slips: a starquake, a flash, a fireball caught in the loops, a wave going out.
  class Magnetar extends BlackHole {
    get tone() { return { fire: [[0, [36, 26, 110]], [.35, [70, 78, 216]], [.7, [84, 164, 255]], [1, [168, 222, 255]]], edge: [214, 242, 255], body: [36, 32, 74], tube: [24, 24, 50], haze: [74, 44, 170], rail: [150, 206, 255], deck: [92, 92, 214] }; }
    space(W, H, cell, cols, rows) {
      this.stars = new Stars(W, this.L.deck, 2300); this.lines = []; this.grain = new Uint8Array(cols * rows);
      for (const [l, n] of [[1.75, 7], [2.7, 9], [4.1, 9]]) for (let k = 0; k < n; k++) { const f0 = (k + l * .37) / n * 6.2832, a = Math.asin(1 / Math.sqrt(l)), N = Math.round(16 + l * 5), P = []; for (let i = 0; i <= N; i++) { const th = a + (Math.PI - 2 * a) * i / N, r = l * Math.sin(th) ** 2, f = f0 + 1.15 * Math.cos(th); P.push([r * Math.sin(th) * Math.cos(f), r * Math.cos(th), r * Math.sin(th) * Math.sin(f), (r - 1) / (l - 1), r]); } this.lines.push({ P, l, s: rnd(0, 6.28), v: k % 2 ? 1 : -1 }); }
    }
    sky(F, W, H, p, t, cell) {
      const { cx, cy, sh, deck } = this.L, { cols, rows, d } = F, { pr, pa, grain } = this, Rs = sh * .46, w = t * .2 + .6, q = t % 30, since = q - 5, fl = this.flare = smooth(4, 5.2, q) * Math.exp(-Math.max(0, q - 5.2) / 3.2), ball = smooth(4.6, 6, q) * Math.exp(-Math.max(0, q - 6) / 6) * (.8 + .2 * Math.cos(w * 2)), sn = Math.sin, cs = Math.cos;
      // magnetic frame → leaning off the spin axis → turned by the spin → tipped toward us and rolled
      const al = .52, tp = .3, ro = -.24, V = (x, y, z) => { let a = x * cs(al) - y * sn(al), b = x * sn(al) + y * cs(al), c = z; [a, c] = [a * cs(w) + c * sn(w), c * cs(w) - a * sn(w)]; [b, c] = [b * cs(tp) - c * sn(tp), b * sn(tp) + c * cs(tp)]; return [a * cs(ro) - b * sn(ro), a * sn(ro) + b * cs(ro), c]; };
      const [ax, ay, az] = V(0, 1, 0), al2 = Math.hypot(ax, ay) || 1, axis = Math.atan2(ay, ax), blue = [64, 132, 255], vio = [168, 70, 255], pink = [255, 92, 214], hot = [206, 238, 255], cyan = [58, 206, 255], mag = [240, 58, 206];
      this.stars.draw(F, W, deck, t, cell, (x, y) => smooth(2.4, 4, Math.hypot(x - cx, y - cy) / sh)); this.haze(F, cell, t, .3, .62 + .4 * fl); grain.fill(0);
      const end = Math.min(pr.length, Math.floor((deck + sh * .3) / cell) * cols), front = 1 + Math.max(0, since) * 1.5;
      for (let n = 0; n < end; n++) {
        const r = pr[n] / .46; if (r < 1.02 || r > 13) continue; const lr = Math.log(r), th = pa[n] * 6.2832 - axis + .34 * lr, c = cs(th), s = sn(th), k = n * 3;
        // the two kinds of light take turns, shell after shell, moving out; each lies in lanes that run the way it trembles
        const wave = sn(lr * 5.4 - t * .85 + .5 * sn(th * 2)), O = smooth(-.3, .3, wave), run = lr - 2 * Math.log(Math.abs(s) + .04), cross = 2 * lr - Math.log(Math.abs(c) + .05), lo = .5 + .5 * sn(run * 7.5), lx = .5 + .5 * sn(cross * 8 - t * .6), far = smooth(13, 3, r) * (.36 + .5 * Math.exp(-(r - 1) / 2.2)), gust = .4 + 1.1 * nz(th / 6.2832 * 2 + .1 * lr, lr * .4 - t * .012);
        const hit = since > 0 && since < 9 ? Math.exp(-(((r - front) / (.35 + .05 * front)) ** 2)) * (1 - since / 9) : 0;
        put(d, k, cyan, O * far * gust * (.1 + .95 * lo ** 5) * (1 + 1.5 * hit)); put(d, k, mag, (1 - O) * far * gust * (.12 + 1.05 * lx ** 5) * (1 + 1.5 * hit)); if (hit > .02) put(d, k, hot, hit * (.25 + .9 * lo ** 4));
        const dir = pa[n] * 6.2832 + Math.atan2(s, 2 * c) + .3; grain[n] = stroke(O > .5 ? dir : dir + Math.PI / 2);
        // light pouring off both magnetic poles, and the star's own glare
        const x = r * cs(pa[n] * 6.2832), y = r * sn(pa[n] * 6.2832), u = Math.abs(x * ax + y * ay) / al2, v = Math.abs(x * ay - y * ax) / al2, e = v / (.2 + .11 * u), b = e < 1 ? (1 - e * e) ** 1.5 * Math.exp(-u / (5 * al2 + .8)) * (.4 + .9 * smooth(.32, .68, nz(e * .3 + (x * ax + y * ay > 0 ? .2 : .7), u * .05 - t * .02))) : 0;
        if (b > .01) put(d, k, mix(hot, blue, clamp01(u / 7)), b * (.8 + .7 * fl)); put(d, k, blue, r < 1.12 ? 0 : Math.exp(-(r - 1.12) / .3) * (.7 + fl));
      }
      // the great loops ring when the star quakes
      const shake = fl * .16, loops = near => { for (const { P, l, s, v } of this.lines) { let a = null, n = 0; for (const m of P) { const h0 = m[3], j = 1 + shake * h0 * sn(n * .9 - t * 7 + s), c = V(m[0] * j, m[1] * j, m[2] * j), b = [cx + c[0] * Rs, cy - c[1] * Rs, c[2], h0]; if (a) { const z = (a[2] + b[2]) / 2, h = (a[3] + b[3]) / 2; if ((z >= 0) === near && b[1] < deck + sh * .3) { const dp = clamp01(.5 + z / l * .6), pk = Math.max(0, sn(n * .24 * v - t * 1.1 + s)) ** 12, ck = h < .45 ? mix(hot, blue, h / .45) : mix(blue, h > .8 ? mix(vio, pink, (h - .8) * 3) : vio, clamp01((h - .45) / .4)); seg(F, a, b, cell * (.62 + .35 * dp), mix(ck, WHITE, .3 + .6 * pk), (.35 + .85 * dp + 1.2 * pk * (.4 + .6 * dp) + .45 * fl) * smooth(-.02, .3, h)); } } a = b; n++; } } };
      const fire = () => { if (ball < .02) return; const [bx, by, bz] = V(1.45, -.1, .5), X = cx + bx * Rs, Y = cy - by * Rs, R = Rs * .72, i0 = Math.max(0, Math.floor((X - R) / cell)), i1 = Math.min(cols - 1, Math.ceil((X + R) / cell)); for (let j = Math.max(0, Math.floor((Y - R) / cell)); j <= Math.min(rows - 1, (Y + R) / cell); j++) for (let i = i0; i <= i1; i++) { const x = ((i + .5) * cell - X) / R, y = ((j + .5) * cell - Y) / R, r = Math.hypot(x, y); if (r > 1) continue; const g = 1 - Math.abs(2 * nz(x * .25 + t * .02, y * .25 + r * .1) - 1); put(d, (j * cols + i) * 3, mix(pink, WHITE, g ** 3), ball * (1 - r * r) * (.4 + 1.8 * g ** 3)); } return bz; };
      const behind = V(1.45, -.1, .5)[2] < 0; loops(false); if (behind) fire();
      // the star: white-hot at its poles, its crust crazed with bright cracks that open when it quakes
      for (let j = Math.max(0, Math.floor((cy - Rs) / cell)); j <= (cy + Rs) / cell && j < rows; j++) for (let i = Math.max(0, Math.floor((cx - Rs) / cell)); i <= (cx + Rs) / cell && i < cols; i++) {
        const x = ((i + .5) * cell - cx) / Rs, y = -((j + .5) * cell - cy) / Rs, r2 = x * x + y * y; if (r2 >= 1) continue; const z = Math.sqrt(1 - r2), k = (j * cols + i) * 3, lat = x * ax + y * ay + z * az, lon = Math.atan2(x, z) / 6.2832 + w / 6.2832, cap = smooth(.62, .95, Math.abs(lat)), g = nz(lon * 1.6 + 3, lat * .34 + .5), crack = clamp01(1 - Math.abs(g - .5) * 15) + .7 * clamp01(1 - Math.abs(nz(lon * 3.1, lat * .7 + 2) - .5) * 13);
        d[k] = d[k + 1] = d[k + 2] = 0; put(d, k, mix([96, 150, 255], [196, 232, 255], g), .5 + .3 * z + .5 * (1 - z) ** 2); put(d, k, mix(pink, WHITE, .35 + .5 * fl), crack * (.55 + 1.3 * fl)); put(d, k, WHITE, 1.5 * cap + .5 * fl);
      }
      if (!behind) fire(); loops(true); F.glow(cx + ax * Rs * .8, cy - ay * Rs * .8, Rs * .5, WHITE, (az > -.2 ? .45 : .05) + fl * .7);
    }
  }

  // A total eclipse over a city, in the order it really happens. First contact, a deepening crescent, Baily's beads
  // as the last sun shines through the moon's valleys, one diamond, then totality; and the same in reverse on the
  // other limb. While any of the sun shows, the light is hard and straight: rays, gold edges, dark windows. When it
  // goes, the light turns soft and curved: corona, stars, twilight all round the horizon, and the city lights itself.
  class Eclipse {
    static cell = 7; get code() { return { rain: .4, floor: 6, pace: .5 }; }
    layout(W, H) { const land = W > H; return { land, cx: W * .5, cy: H * (land ? .3 : .27), R: Math.min(H * .15, W * .19), lake: H * .87 }; }
    init(W, H, cell, cols, rows) {
      noiseTable(); this.stars = new Stars(W, H * .8, 2600); const L = this.L = this.layout(W, H), n = cols * rows, K = this.K = new Uint8Array(n), Z = this.Z = new Float32Array(n), Q = this.Q = new Float32Array(n), base = Math.floor(L.lake / cell); this.tips = []; this.base = base; this.calm = K;   // no code falls through the buildings, so their windows burn steadily
      // K: 1 wall, 2 roof line, 3 side line, 4 window, 5 lit sign. Three rows of buildings, each hiding the one behind
      const box = (x0, x1, y0, lay, wx, wy, seed) => { for (let j = Math.max(0, y0); j < base; j++) for (let i = Math.max(0, x0); i <= x1 && i < cols; i++) { const k = j * cols + i, h = Math.sin((i * 12.99 + j * 78.23 + seed) * 1.37) * 43758.5, q = h - Math.floor(h); Z[k] = lay; Q[k] = q; K[k] = j === y0 ? 2 : i === x0 || i === x1 ? 3 : (i - x0) % wx === wx >> 1 && (j - y0) % wy === wy - 1 && q > .3 ? 4 : 1; if (K[k] === 4) Q[k] = (q - .3) / .7; } };
      for (const [lay, lo, hi, wmin, wmax] of [[.4, .13, .3, 3, 6], [.7, .1, .27, 5, 9], [1, .05, .15, 8, 15]]) { let x = -2; while (x < cols) {
        const w = Math.round(rnd(wmin, wmax)) | 1, m = (x + w / 2) / cols, tall = .45 + .55 * Math.exp(-(((m - .5) / .2) ** 2)) + .25 * Math.exp(-(((m - .12) / .07) ** 2)) + .25 * Math.exp(-(((m - .86) / .08) ** 2)), hh = H * rnd(lo, hi) * Math.min(1.05, tall) / cell, top = Math.round(base - hh), seed = Math.random() * 99, wx = lay < .5 ? 2 : lay < 1 ? 2 : 3, wy = lay < 1 ? 2 : 3; let a = x, b = x + w - 1; box(a, b, top, lay, wx, wy, seed);
        if (lay < 1 && Math.random() < .6) { let y = top; for (let q = 0; q < 3 && b - a > 3; q++) { a++; b--; y -= Math.round(hh * rnd(.05, .12)); const y1 = y; for (let j = y1; j < top; j++) for (let i = Math.max(0, a); i <= b && i < cols; i++) { const k = j * cols + i; if (j < 0) continue; K[k] = j === y1 ? 2 : i === a || i === b ? 3 : (i - a) % 2 && (j - y1) % 2 ? 4 : 1; Z[k] = lay; Q[k] = Math.random(); } } const mx = (a + b) >> 1, ht = Math.round(hh * rnd(.1, .22)); for (let j = y - ht; j < y; j++) if (mx >= 0 && mx < cols && j >= 0) { K[j * cols + mx] = 3; Z[j * cols + mx] = lay; } this.tips.push([mx, y - ht, Math.random() * 6]); }
        else if (lay === .7 && Math.random() < .5) { const sx = a + 1 + Math.floor(Math.random() * (w - 2)), s0 = top + 3, sl = Math.min(base - 2, s0 + Math.round(hh * .4)); for (let j = s0; j < sl; j++) if (sx >= 0 && sx < cols && j >= 0) { K[j * cols + sx] = 5; Q[j * cols + sx] = seed / 99; } }
        x += w + (lay === 1 && Math.random() < .5 ? Math.round(rnd(1, 5)) : 0); } }
    }
    step(dt, t, W, H) {
      this.L = this.layout(W, H); const u = (t / 58 + .33) % 1, ez = q => 1 - (1 - q) ** 1.25, m = 1.04;
      const s = u < .05 ? 2.1 : u < .38 ? 2.05 - (2.05 - .04) * ez((u - .05) / .33) : u < .62 ? .04 - .08 * (u - .38) / .24 : u < .95 ? -2.05 + (2.05 - .04) * ez((.95 - u) / .33) : -2.1; this.s = s;
      const D = Math.abs(s); this.f = D >= 1 + m ? 1 : D <= m - 1 ? 0 : 1 - (Math.acos((D * D + 1 - m * m) / (2 * D)) + m * m * Math.acos((D * D + m * m - 1) / (2 * D * m)) - .5 * Math.sqrt((1 + m - D) * (D + 1 - m) * (D - 1 + m) * (D + 1 + m))) / Math.PI;   // the share of the sun still showing
      this.dark = 1 - smooth(0, .16, this.f); this.tot = 1 - smooth(0, .01, this.f); this.sun = this.f ** .35; this.bead = smooth(0, .0006, this.f) * (1 - smooth(.004, .035, this.f));
    }
    atmosphere() {}
    draw(F, W, H, p, t, cell) {
      const { cx, cy, R, lake } = this.L, { cols, rows, d } = F, { s, dark, tot, sun, bead } = this, dir = [.93, -.36], Rm = R * 1.04, mx = cx + dir[0] * s * R, my = cy + dir[1] * s * R, sd = s > 0 ? -1 : 1, bx = cx + sd * dir[0] * R * .99, by = cy + sd * dir[1] * R * .99, pearl = [255, 240, 214], gold = [232, 160, 32], flame = [217, 106, 10], ember = [196, 62, 12], silver = [201, 201, 201], limb = Math.atan2(by - cy, bx - cx);
      const { K, Z, Q } = this;
      for (let j = 0; j < this.base; j++) {
        const y = (j + .5) * cell, low = Math.exp(-(lake - y) / (H * .13));
        for (let i = 0; i < cols; i++) {
          const n = j * cols + i, k = n * 3; if (K[n]) continue; const x = (i + .5) * cell, dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy) / R, an = Math.atan2(dy, dx) / 6.2832, q = r - 1;
          put(d, k, ember, .34 * low * dark); put(d, k, flame, .05 * sun * Math.exp(-q * .3));
          const mr = Math.hypot(x - mx, y - my) / R, va = nz(Math.atan2(y - my, x - mx) / 6.2832 * 6, .71), vis = clamp01((mr - 1.04 + .03 * (va - .4)) * R / cell + .5);
          if (r < 1) { const e = Math.sqrt(1 - r * r), spot = smooth(.7, .78, nz(dx / R * .11 + .3, dy / R * .11 + .6)); put(d, k, mix(gold, pearl, .35 + .65 * e), 2.5 * vis * (.62 + .38 * e) * (1 - .6 * spot) * Math.min(1, (1 - r) * R / cell + .3)); put(d, k, silver, .035 * tot * (1 - vis) * nz(dx / R * .2, dy / R * .2)); continue; }
          // sunlight: straight, hard-edged, reaching across the whole sky
          if (sun > .02) { const ray = smooth(.5, .57, nz(an * 2, .21 + t * .0008) * .6 + nz(an * 3, .44) * .4), fine = smooth(.55, .62, nz(an * 5, .63 - t * .0006)), blk = .06 + .94 * vis; put(d, k, q < .8 ? mix(pearl, gold, q / .8) : mix(gold, flame, clamp01((q - .8) / 3)), blk * sun * (ray * .95 * Math.exp(-q * .5) + fine * .5 * Math.exp(-q * .85) + 1.1 * Math.exp(-q * 7))); }
          // coronal light: soft, curved, drawn out along the sun's equator, combed at its poles
          if (tot > .01 && r < 6) { const tl = an + .06, eq = Math.abs(Math.cos(tl * 6.2832)) ** 1.6, bn = an + .012 * Math.sin(tl * 12.566) * Math.min(1.5, q), str = smooth(.3, .72, nz(bn, .13 - t * .0012)), fi = nz(bn * 3, .6 + r * .012 - t * .002), I = (1.25 * Math.exp(-q * 7) + 1.3 * Math.exp(-q / (.34 + 1.5 * eq * (.35 + str))) * (.2 * eq + .06 + .85 * str ** (.4 + .8 * q)) * (.2 + 1.35 * smooth(.32, .68, fi))) * smooth(5.4, 2, r); put(d, k, q < .8 ? mix(pearl, silver, q / .8 * .6) : mix(silver, gold, clamp01((q - .8) / 2)), I * tot * vis); }
          if (q < .2 && dark > .3) { const near = .25 + .75 * Math.max(0, Math.cos(an * 6.2832 - limb)) ** 2; put(d, k, [255, 74, 40], dark * vis * near * Math.exp(-q / .035) * (.4 + 1.6 * nz(an * 7, .3) ** 3)); }
        }
      }
      this.stars.draw(F, W, H * .8, t, cell, (x, y) => { const n = Math.floor(y / cell) * cols + Math.floor(x / cell); return K[n] ? 0 : tot * smooth(1.7, 3, Math.hypot(x - cx, y - cy) / R) * smooth(lake, lake - H * .3, y); });
      // the diamond, on whichever limb the sun leaves by or comes back from
      if (bead > .01) { F.glow(bx, by, R * 1.5, pearl, .5 * bead); F.glow(bx, by, R * .32, WHITE, 2.4 * bead); for (let k = 0; k < 4; k++) { const an = .25 + k * .785, l = R * (k % 2 ? 1.1 : 2.4) * bead; for (const q of [1, -1]) for (let m = 0; m < 5; m++) seg(F, [bx + Math.cos(an) * l * q * m / 5, by + Math.sin(an) * l * q * m / 5], [bx + Math.cos(an) * l * q * (m + 1) / 5, by + Math.sin(an) * l * q * (m + 1) / 5], cell, pearl, .6 * bead * (1 - m / 5)); } }
      const bl = Math.max(tot, bead * .9); if (bl > .02) for (let j = Math.max(0, Math.floor((my - Rm) / cell)); j <= (my + Rm) / cell && j < rows; j++) for (let i = Math.max(0, Math.floor((mx - Rm) / cell)); i <= (mx + Rm) / cell && i < cols; i++) { const c = clamp01((Rm * .985 - Math.hypot((i + .5) * cell - mx, (j + .5) * cell - my)) / cell + .5) * bl, k = (j * cols + i) * 3, m = 1 - .96 * c; d[k] *= m; d[k + 1] *= m; d[k + 2] *= m; }
      // the city: gold edges by day, its own windows by eclipse
      const edge = mix(silver, gold, sun * .8); for (let j = 0; j < this.base; j++) for (let i = 0; i < cols; i++) {
        const n = j * cols + i, ty = K[n]; if (!ty) continue; const k = n * 3, z = Z[n]; d[k] = d[k + 1] = d[k + 2] = 0; const face = (i * cell - cx) * (i * cell - cx) < 0 ? 0 : 1;
        if (ty === 1) put(d, k, silver, .012 + .03 * (1 - z)); else if (ty === 2) put(d, k, edge, (.28 + .62 * sun) * (.45 + .55 * z)); else if (ty === 3) put(d, k, edge, (.13 + .2 * sun) * (.5 + .5 * z) * face);
        else if (ty === 4) { const on = smooth(Q[n] * .85, Q[n] * .85 + .14, dark); put(d, k, Q[n] < .12 ? silver : Q[n] > .8 ? flame : [255, 196, 96], .05 + on * (.35 + .55 * z) * (.97 + .03 * Math.sin(t * .12 + Q[n] * 60))); }
        else put(d, k, Q[n] > .5 ? [255, 90, 30] : gold, (.12 + .95 * dark) * (.85 + .15 * Math.sin(j * .5 - t * .2)));
      }
      for (const [i, j, ph] of this.tips) F.disc(i, j, .5, [255, 60, 30], dark * (.35 + .5 * (.5 + .5 * Math.sin(t * .3 + ph)) ** 2));
      for (let k = 0; k < 26; k++) { const v = k % 2 ? 1 : -1, x = (((k * .137 + t * .002 * v * (1 + k % 3 * .3)) % 1) + 1) % 1; F.disc(x * cols, this.base - (k % 2 ? 1 : 2), .5, k % 2 ? pearl : ember, .2 + .9 * dark); }
      mirror(F, () => this.base * cell, .36, H * .07, (x, dy) => Math.sin(dy * .16 - t * .8 + nz(x / 700, dy / 200 + t * .01) * 9) * (1 + dy * .03));
    }
  }

  // Coastlines as [lon, lat] pairs, drawn by hand from an atlas: enough for a globe a hundred or so
  // characters across, and small enough to ship.
  const COASTS = [
    [-168, 66, -162, 70, -156, 71, -141, 70, -128, 70, -115, 68, -108, 68, -95, 68, -94, 72, -86, 69, -82, 68, -87, 64, -94, 61, -94, 58, -88, 57, -82, 55, -82, 52, -79, 51, -79, 55, -77, 57, -78, 62, -73, 62, -69, 59, -65, 60, -61, 56, -56, 52, -60, 50, -66, 50, -65, 48, -61, 46, -66, 44, -70, 43, -70, 41.5, -74, 40.5, -76, 37, -76, 35, -81, 31, -80, 26, -81, 25, -83, 29, -85, 30, -90, 29, -94, 29.5, -97, 27, -97, 22, -95, 18.5, -91, 18.5, -90, 21, -87, 21, -88, 16, -83, 15, -83, 10, -80, 9, -77, 8, -80, 7.3, -83, 8.3, -86, 11, -88, 13, -94, 16, -97, 16, -105, 20, -106, 23, -109, 26, -113, 31, -114.5, 31, -112, 27, -110, 23, -112, 25, -115, 28, -117, 32.5, -120.5, 34.5, -124, 40, -124, 46, -123, 49, -128, 51, -131, 55, -136, 58, -140, 60, -147, 61, -152, 59, -157, 57, -163, 55, -158, 58.5, -162, 59, -165, 61, -161, 64, -167, 65],
    [-45, 60, -50, 62, -53, 67, -55, 70, -60, 76, -70, 77, -65, 81, -40, 83, -22, 82, -18, 77, -22, 72, -25, 70, -34, 66, -41, 63],
    [-72, 78, -80, 76, -90, 77, -92, 81, -80, 83, -64, 82], [-80, 73, -88, 73, -88, 70, -78, 70, -72, 67, -66, 62, -64, 66, -68, 70], [-117, 70, -105, 73, -110, 69], [-125, 72, -122, 75, -116, 73],
    [-77, 8, -72, 12, -62, 10.5, -52, 5, -50, 0, -44, -2.5, -35, -6, -35, -9, -39, -13, -39, -18, -41, -22, -48, -26, -49, -29, -53, -33, -57, -35, -57, -38, -62, -39, -65, -41, -65, -45, -68, -47, -66, -50, -69, -53, -72, -54, -75, -50, -73, -42, -73, -37, -71, -30, -70, -19, -76, -14, -81, -6, -80, -2, -78, 2],
    [-17, 21, -16, 28, -10, 30, -6, 35.5, 3, 37, 10, 37, 11, 34, 20, 31, 23, 33, 32, 31, 35, 28, 37, 21, 43, 12, 51, 12, 48, 5, 40, -3, 40, -15, 35, -20, 35, -25, 32, -28, 26, -34, 19, -34.5, 15, -27, 12, -17, 14, -10, 9, -1, 9, 4, 4, 6, -4, 5, -8, 4.5, -13, 9, -17, 14],
    [44, -16, 50, -15.5, 47, -25, 44, -24],
    [-9, 37, -9, 43, -2, 43.5, -1, 46, -5, 48.5, 2, 51, 8, 54, 8, 57, 10.5, 57.5, 11, 54, 19, 54.5, 21, 57, 24, 59, 30, 60, 22, 60.5, 21, 63, 25, 65.5, 21, 65.5, 17, 61, 19, 60, 16, 56.5, 13, 55.5, 11, 59, 7, 58, 5, 61, 12, 66, 19, 70, 28, 71, 41, 67.5, 33, 66.5, 40, 64.5, 44, 68, 54, 68.5, 68, 69, 73, 72, 81, 73, 104, 77.5, 113, 74, 130, 71.5, 141, 72.5, 160, 70, 180, 69, 180, 65, 178, 62.5, 170, 60, 163, 59, 162, 55, 157, 51, 156, 57, 163, 62, 155, 59.5, 142, 59, 135, 54.5, 141, 52.5, 139, 47, 131, 43, 128, 40, 129.5, 36, 126.5, 34.5, 125, 39, 121, 39, 118, 39, 122, 37, 119, 35, 122, 31, 120, 26, 114, 22, 108, 21.5, 106, 19, 109, 14, 107, 10.5, 105, 9, 102, 12.5, 100, 13.5, 100, 8, 103.5, 1.5, 100, 6, 98, 9, 98, 16, 94, 16, 92, 22, 87, 21.5, 80, 15.5, 80, 12, 77.5, 8, 73, 17, 72.5, 21, 67, 24.5, 57, 26, 54, 26.5, 50, 30, 48, 29.5, 51, 25, 56, 26, 59, 22.5, 55, 17, 44, 12.7, 42.5, 16, 39, 21, 35, 28, 34, 31.5, 36, 36.5, 30, 36.5, 27, 37, 26, 40, 33, 42, 41, 41.5, 38, 44.5, 39, 47, 35, 46, 31, 46.5, 28, 43.5, 28, 41.2, 23, 40.5, 24, 38, 22, 36.5, 19.5, 41, 13.5, 45.5, 13, 43.5, 18.5, 40, 16, 38, 15.5, 40, 10, 44, 3.5, 43.5, 3, 41.5, -.5, 38, -2, 36.8, -6, 36.5],
    [-5, 50, 1, 51.2, 1.5, 53, -2, 56, -2, 57.6, -4, 58.6, -6, 57, -3, 54, -5, 52], [-10, 52, -6, 52.2, -6, 55, -10, 54], [-24, 65.5, -22, 64, -18, 63.4, -14, 65, -16, 66.4, -21, 66],
    [130, 31.5, 132, 33.5, 136, 33.5, 140, 35, 142, 39.5, 141, 41.5, 139.5, 39, 136, 36.5, 131, 34.5], [140, 42, 145, 43.5, 142, 45.5], [142, 46, 143.5, 50, 142.5, 54],
    [120, 22, 121.8, 25, 120.2, 23.5], [120, 14, 124, 13, 122, 18, 120.5, 18], [122, 7, 126, 6, 126, 9.5], [95, 5.5, 104, -2, 106, -6, 102, -4], [105, -6.5, 114, -8.5, 110, -6.5], [109, 1.5, 117, 7, 119, 1, 116, -4, 110, -2.5], [120, -5, 122, -5, 121, -1, 125, 1.5, 120, 1], [80, 9.5, 82, 7, 80, 6],
    [131, -1, 137, -1.5, 147, -6, 150.5, -10.5, 143, -9, 138, -8.5, 133, -4],
    [114, -22, 122, -18, 129, -15, 132, -11.5, 136, -12, 135.5, -15, 140, -17.5, 142.5, -11, 146, -19, 153, -26, 153, -31, 150, -37.5, 144, -38.5, 138, -35, 135, -34.5, 131, -31.5, 124, -33, 118, -35, 115, -34], [145, -41, 148, -41, 147, -43.5],
    [173, -35, 178, -38, 175, -41.5, 174, -39], [173, -41, 174, -42, 171, -46.5, 167, -46], [-85, 22, -75, 20, -80, 23], [-74, 18, -68.5, 18.5, -72, 20],
    [-180, -85, -180, -78, -150, -77, -100, -74, -62, -64, -60, -75, -20, -73, 30, -69, 80, -67, 140, -66, 170, -72, 180, -78, 180, -85],
  ];
  // [lat, lon, size]
  const CITIES = [[40.7, -74, 1], [42.4, -71, .6], [39, -77, .7], [41.9, -87.6, .85], [34, -118, .95], [37.8, -122, .7], [47.6, -122, .5], [29.8, -95.4, .7], [32.8, -97, .7], [33.7, -84, .65], [25.8, -80, .65], [39.7, -105, .5], [44.9, -93, .5], [43.7, -79, .65], [45.5, -73.6, .5], [19.4, -99, 1], [20.7, -103, .5], [25.7, -100, .5], [23, -82, .4], [4.7, -74, .7], [10.5, -67, .5], [-12, -77, .7], [-33.5, -70.7, .6], [-34.6, -58, .9], [-23.5, -46.6, 1], [-22.9, -43, .85], [-8, -35, .5], [-13, -38.5, .5], [-15.8, -48, .5],
    [51.5, 0, 1], [53.4, -2.5, .6], [53.3, -6, .4], [48.9, 2.3, .95], [45.5, 9, .7], [52.4, 4.9, .7], [51.4, 7, .75], [52.5, 13.4, .7], [50, 14.4, .4], [48.2, 16.4, .5], [52.2, 21, .5], [40.4, -3.7, .7], [41.4, 2.2, .6], [38.7, -9, .5], [41.9, 12.5, .6], [40.8, 14.2, .5], [38, 23.7, .5], [59.3, 18, .45], [55.7, 12.5, .45], [59.9, 30.3, .6], [55.75, 37.6, 1], [50.4, 30.5, .5], [41, 29, .95], [30, 31.2, 1], [31.2, 30, .6], [36.8, 3, .45], [33.6, -7.6, .5], [6.5, 3.4, .9], [9, 7.5, .4], [5.6, -.2, .45], [-4.3, 15.3, .6], [-1.3, 36.8, .55], [9, 38.7, .5], [-26.2, 28, .8], [-33.9, 18.4, .5], [15.6, 32.5, .5],
    [31.8, 35, .5], [24.7, 46.7, .6], [25.2, 55.3, .7], [33.3, 44.4, .6], [35.7, 51.4, .8], [24.9, 67, .8], [31.5, 74.3, .7], [28.6, 77.2, 1], [19, 72.8, 1], [22.6, 88.4, .85], [13, 77.6, .8], [13.1, 80.3, .65], [23.8, 90.4, .8], [13.8, 100.5, .75], [10.8, 106.7, .7], [21, 105.8, .5], [1.35, 103.8, .7], [3.1, 101.7, .6], [-6.2, 106.8, .95], [-7.3, 112.7, .5], [14.6, 121, .85], [22.3, 114.2, .9], [23.1, 113.3, .9], [31.2, 121.5, 1], [39.9, 116.4, .95], [30.6, 104, .7], [30.6, 114.3, .65], [34.3, 109, .5], [25, 121.5, .65], [37.5, 127, .95], [35.7, 139.7, 1], [34.7, 135.5, .8], [43, 141, .4], [43.1, 131.9, .3], [55, 83, .4], [56.8, 60.6, .4], [-33.9, 151.2, .65], [-37.8, 145, .6], [-27.5, 153, .45], [-32, 115.9, .4], [-36.8, 174.8, .4], [21.3, -157.9, .35]];

  // The night side of the Earth, turning. City lights, dawn on the right-hand limb, auroras round
  // the north, and signals arcing from city to city. Satellites go round it as they really do: six
  // planes tilted 55 degrees and evenly turned (GPS), which cross one another, and one ring over the
  // equator that keeps pace with the ground (geostationary). The tilted ones go round twice a day.
  // Only the heights are drawn closer in than life.
  class LivingEarth {
    static cell = 7; get code() { return { rain: .5, floor: 5 }; }
    layout(W, H) { const land = W > H; return { cx: W * .5, cy: H * .5, R: land ? Math.min(H * .345, W * .27) : W * .345 }; }
    init(W, H, cell, cols, rows) {
      noiseTable(); this.stars = new Stars(W, H, 3200); this.L = this.layout(W, H); this.arcs = []; this.next = 0;
      if (!LivingEarth.map) {
        const m = new Float32Array(360 * 180), lit = new Float32Array(360 * 180);
        for (const s of COASTS) { const P = []; for (let i = 0; i < s.length; i += 2) P.push([s[i] + 180, 90 - s[i + 1]]); cover(360, 180, 1, P).forEach((v, i) => { if (v > m[i]) m[i] = v; }); }
        CITIES.forEach(([la, lo, w]) => { const r = 5; for (let y = -r; y <= r; y++) for (let x = -r * 2; x <= r * 2; x++) { const j = Math.floor(90 - la) + y, i = (Math.floor(lo + 180) + x + 360) % 360, q = Math.hypot(x * Math.cos(la * .01745), y), k = j * 360 + i; lit[k] += w * (Math.exp(-q * q / 1.1) + .3 * Math.exp(-q / 1.7) * Math.random() ** 1.5 * 1.8) * m[k] ** .3; } });
        LivingEarth.map = m; LivingEarth.lit = lit;
      }
      // each cell of the disc: its latitude row and its longitude before the globe turns
      const { cx, cy, R } = this.L, tl = .4, cT = Math.cos(tl), sT = Math.sin(tl), px = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const x = ((i + .5) * cell - cx) / R, y = -((j + .5) * cell - cy) / R, q = x * x + y * y; if (q >= 1) continue;
        const z = Math.sqrt(1 - q), Y = y * cT + z * sT, Z = z * cT - y * sT; px.push((j * cols + i) * 3, 90 - Math.asin(Y) * 57.2958, Math.atan2(x, Z) * 57.2958 + 180, z, x * .8 + y * .3 - z * .62);
      }
      this.px = Float32Array.from(px); this.tl = [cT, sT];
    }
    // a place on the turning globe: [screen x, screen y, depth] at height h above the ground (in radii)
    at(la, lo, h) { const { cx, cy, R } = this.L, a = la * .01745, b = (lo - this.spin) * .01745, x = Math.cos(a) * Math.sin(b), Y = Math.sin(a), Z = Math.cos(a) * Math.cos(b), [c, s] = this.tl; return [cx + x * h * R, cy - (Y * c - Z * s) * h * R, Y * s + Z * c]; }
    // a place on an orbit: tilt i, turned by n, u along it, r Earth radii out: [screen x, screen y, depth]
    orb(i, n, u, r) { const { cx, cy, R } = this.L, a = Math.cos(u), b = Math.sin(u) * Math.cos(i), x = a * Math.sin(n) + b * Math.cos(n), Y = Math.sin(u) * Math.sin(i), Z = a * Math.cos(n) - b * Math.sin(n), [c, s] = this.tl; return [cx + x * r * R, cy - (Y * c - Z * s) * r * R, Y * s + Z * c]; }
    orbits(F, p, t, cell, W) {
      const { cx, cy, R } = this.L, day = 2.4 * .01745 * t, P = [], hid = q => q[2] < 0 && Math.hypot(q[0] - cx, q[1] - cy) < R * 1.02;
      for (let k = 0; k < 6; k++) P.push([.96, k * 1.0472 + .3, 1.36, 4, 2 * day + k * .7, k % 2 ? p.c2 : p.c4]);
      P.push([0, 0, Math.min(1.8, W * .47 / R), 14, day, p.c3]);
      for (const [i, n, r, sats, go, c] of P) {
        let a = this.orb(i, n, 0, r); for (let k = 1; k <= 120; k++) { const b = this.orb(i, n, k * .05236, r); if (!hid(a) && !hid(b)) seg(F, a, b, cell * .9, c, b[2] > 0 ? .85 : .42); a = b; }
        for (let k = 0; k < sats; k++) { const u = go + k * 6.2832 / sats, q = this.orb(i, n, u, r); if (hid(q)) continue; const f = q[2] > 0 ? 1 : .55; let e = q; for (let m = 1; m < 5; m++) { const g = this.orb(i, n, u - m * .035, r); if (!hid(g)) seg(F, e, g, cell, c, f * (1 - m / 5)); e = g; } F.dot(q[0], q[1], cell * 1.15, mix(c, WHITE, .75), 1.5 * f); F.glow(q[0], q[1], cell * 3, c, .5 * f); }
      }
    }
    step(dt, t, W, H) {
      this.L = this.layout(W, H); this.spin = 12 - t * 2.4; this.next -= dt;
      if (this.next <= 0 && this.arcs.length < 9) {
        this.next = rnd(.35, .9); const up = CITIES.filter(c => this.at(c[0], c[1], 1)[2] > .3), a = up[Math.floor(Math.random() * up.length)], b = up[Math.floor(Math.random() * up.length)];
        if (a && b && a !== b) { const v = c => { const la = c[0] * .01745, lo = c[1] * .01745; return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)]; }, A = v(a), B = v(b), w = Math.acos(Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])); if (w > .15) this.arcs.push({ A, B, w, u: 0, sp: rnd(.28, .42), c: Math.random() < .6 ? 0 : 1 }); }
      }
      for (const q of this.arcs) q.u += dt * q.sp; this.arcs = this.arcs.filter(q => q.u < 1.35);
    }
    atmosphere() {}
    draw(F, W, H, p, t, cell) {
      const { cx, cy, R } = this.L, { cols, rows, d } = F, M = LivingEarth.map, C = LivingEarth.lit, px = this.px, air = mix(p.c1, [90, 170, 255], .55), gold = [255, 190, 92];
      this.stars.draw(F, W, H, t, cell, (x, y) => Math.hypot(x - cx, y - cy) > R * 1.04 ? 1 : 0);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const x = (i + .5) * cell - cx, y = (j + .5) * cell - cy, q = Math.hypot(x, y) / R; if (q < .985 || q > 1.6) continue;
        const sun = clamp01(.28 + .85 * (x * .9 - y * .28) / R / q); put(d, (j * cols + i) * 3, air, (1.05 * Math.exp(-(q - .985) / .022) + .24 * Math.exp(-(q - 1) / .13)) * (.14 + 1.25 * sun * sun));
      }
      for (let k = 0; k < px.length; k += 5) {
        const la = Math.min(178.99, px[k + 1]), lo = (((px[k + 2] + this.spin) % 360) + 360) % 360, z = px[k + 3], j = la | 0, i = lo | 0, a = lo - i, b = la - j, i1 = (i + 1) % 360, o = j * 360;
        const S = T => (T[o + i] * (1 - a) + T[o + i1] * a) * (1 - b) + (T[o + 360 + i] * (1 - a) + T[o + 360 + i1] * a) * b, g = S(M), c = S(C), tx = nz(lo / 72, la / 72), lim = 1 - z, dawn = smooth(.12, .7, px[k + 4]), K = px[k], cloud = Math.max(0, nz(lo / 120 + t * .0012, la / 60 + .3) - .52);
        const coast = 4 * g * (1 - g);
        put(d, K, [16, 62, 150], .05 + .2 * lim * lim); const gl = Math.max(0, 1 - Math.abs(((lo + 7.5) % 15) - 7.5) * Math.sin((la + .01) * .01745) * .9 * z), gt = Math.max(0, 1 - Math.abs(((la + 7.5) % 15) - 7.5) * .9 * z); put(d, K, [60, 90, 230], Math.max(gl, gt) * .24 * (1 - g)); put(d, K, [40, 168, 136], g * (.17 + .7 * tx * tx)); put(d, K, p.c1, coast * coast * .95 * (.4 + .6 * z)); put(d, K, ICE, cloud * .22);
        if (c > .02) put(d, K, gold, Math.min(2.2, c * 2.6) * (1 - .7 * dawn) * (.55 + .45 * z) * (.88 + .12 * Math.sin(t * 3 + K)));
        put(d, K, air, lim ** 5 * .5 * (.35 + clamp01(px[k + 4] + .6))); if (dawn > 0) { put(d, K, mix([90, 160, 255], g > .5 ? [190, 220, 170] : [120, 180, 255], .6), dawn * (.4 + cloud)); }
      }
      this.orbits(F, p, t, cell, W);
      // auroras: curtains standing on an oval round the magnetic pole
      for (let ring = 0; ring < 2; ring++) for (let k = 0; k < 150; k++) {
        const lo = k * 2.4 + ring, w = nz(k / 150 + ring * .4, t * .011 + ring * .3), la = 67 + ring * 5 + 7 * (w - .5) + 2 * Math.sin(k * .16 + t * .4), I = Math.max(0, nz(k / 75 + t * .012, .7 + ring * .2 + t * .009) - .3) * 1.5, a = this.at(la, lo, 1.005); if (a[2] < -.42) continue;
        const h = .05 + .17 * w, b = this.at(la, lo, 1 + h * .45), c = this.at(la, lo, 1 + h); seg(F, a, b, cell * 1.3, [60, 255, 170], .85 * I); seg(F, b, c, cell * 1.3, p.c2, .55 * I);
      }
      for (const q of this.arcs) {
        const hd = Math.min(1, q.u), tl = Math.max(0, q.u - .35), n = 16, col = q.c ? p.c4 : p.c1, P = s => { const a = Math.sin((1 - s) * q.w) / Math.sin(q.w), b = Math.sin(s * q.w) / Math.sin(q.w), x = q.A[0] * a + q.B[0] * b, y = q.A[1] * a + q.B[1] * b, z = q.A[2] * a + q.B[2] * b; return this.at(Math.asin(Math.max(-1, Math.min(1, y))) * 57.2958, Math.atan2(x, z) * 57.2958, 1 + .32 * q.w * s * (1 - s) * 2); }; let prev = P(tl);
        for (let i = 1; i <= n; i++) { const c = P(tl + (hd - tl) * i / n); if (c[2] > -.05) seg(F, prev, c, cell * .9, mix(col, WHITE, .35 * i / n), .85 * i / n); prev = c; }
        if (q.u < 1 && prev[2] > 0) F.glow(prev[0], prev[1], cell * 3, mix(col, WHITE, .6), 1.1); else if (prev[2] > 0) F.glow(prev[0], prev[1], cell * (3 + 16 * (q.u - 1)), col, .8 * (1.35 - q.u) / .35);
      }
    }
  }

  // A hedge maze at night from just above and behind someone with a flashlight. The light swings
  // away down a side path; each time it swings back, the statue in the long corridor is closer.
  // Then the light goes out. The view is ray-traced once per resize; each frame relights it.
  class HedgeMaze {
    static cell = 6; get code() { return { rain: .7, floor: 6 }; }
    init(W, H, cell, cols, rows) {
      noiseTable(); this.lay = new Layer(cell); this.beam = 0; this.on = 1; this.stage = 0;
      const GX = 63, GZ = 63, g = this.g = new Uint8Array(GX * GZ).fill(1), open = (x, z) => { g[z * GX + x] = 0; }, m = 31, st = [[1, 1]]; open(1, 1); this.GX = GX; this.GZ = GZ; this.m = m;
      while (st.length) { const [x, z] = st[st.length - 1], n = [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([a, b]) => x + a > 0 && x + a < GX - 1 && z + b > 0 && z + b < GZ - 1 && g[(z + b) * GX + x + a]); if (!n.length) { st.pop(); continue; } const [a, b] = n[Math.floor(Math.random() * n.length)]; open(x + a / 2, z + b / 2); open(x + a, z + b); st.push([x + a, z + b]); }
      for (let z = 1; z < GZ - 1; z++) open(m, z);   // one long straight path; every turning off it belongs to the maze
      const ax = (x, o) => { const r = Math.round(x / 2), f = x - r * 2; return o + 2 * r + (Math.abs(f) <= .5 ? 0 : f > 0 ? 1 : -1); }; this.ix = x => ax(x, m); this.iz = z => ax(z, 5);   // paths and hedges are both 1 wide
      const land = W > H, P = this.cam = { x: .5, y: 9, z: -4.6, p: land ? .84 : .86, f: land ? H * 1.42 : W * 2.1, cx: W * .5, cy: H * .5 }, cp = Math.cos(P.p), sp = Math.sin(P.p); this.cs = [cp, sp];
      const n = cols * rows, T = this.T = new Uint8Array(n), X = this.X = new Float32Array(n * 3), D = this.D = new Float32Array(n);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const u = ((i + .5) * cell - P.cx) / P.f, v = -((j + .5) * cell - P.cy) / P.f, dx = u, dy = v * cp - sp, dz = cp + v * sp, k = j * cols + i; if (dy > -.03) continue;
        let s = (1 - P.y) / dy, x = P.x + dx * s, y = 1, z = P.z + dz * s, was = true; const h = .035 / Math.hypot(dx, dz) * (1 + s * .05); D[k] = s;
        for (let q = 0; q < 900; q++) {
          const gx = this.ix(x), gz = this.iz(z); if (gz >= GZ || gx < 0 || gx >= GX) break;
          if (y <= 0) { T[k] = 3; break; } if (gz >= 0 && g[gz * GX + gx]) { T[k] = was ? 1 : 2; break; } was = false; s += h; x += dx * h; y += dy * h; z += dz * h;
        }
        X[k * 3] = x; X[k * 3 + 1] = Math.max(0, y); X[k * 3 + 2] = z; D[k] = s;
      }
      this.E = Float32Array.from(T, (v, k) => v === 1 && [k + 1, k - 1, k + cols, k - cols].some(q => T[q] && T[q] !== 1) ? 1 : 0);   // hedge rims, where the moon catches
    }
    at(x, y, z) { const P = this.cam, [c, s] = this.cs, dx = x - P.x, dy = y - P.y, dz = z - P.z, zc = dz * c - dy * s; return [P.cx + P.f * dx / zc, P.cy - P.f * (dy * c + dz * s) / zc, P.f / zc]; }
    step(dt, t) {
      const C = 5.6, n = 6, T = n * C, q = t % T, k = Math.floor(q / C), u = q % C, side = k % 2 ? 1 : -1;   // each round: hold the corridor, swing away, swing back
      this.stage = k; const away = smooth(2.6, 3.3, u) * (1 - smooth(4.7, 5.35, u));
      this.beam = side * .46 * away + .035 * Math.sin(t * 1.3) + .012 * Math.sin(t * 3.1);
      this.on = k === n - 1 ? (u < 1.5 ? (Math.sin(u * 43) + Math.sin(u * 29) > -.5 ? 1 : .12) : 0) : 1;   // the last time, it flickers and dies
      if (k === n - 1 && u > 4.4) this.on = smooth(4.4, 5.4, u);
      this.sz = [13, 10.8, 8.8, 6.8, 5.2, 4.1][k]; if (k === n - 1 && u > 3) this.sz = 13;
    }
    atmosphere() {}
    draw(F, W, H, p, t, cell) {
      const { d, cols, rows } = F, { T, X, D, g, GX, GZ, m } = this, sx = Math.sin(this.beam), sz = Math.cos(this.beam), lx = .1 + .34 * sx, ly = .64, lz = 2.06 + .34 * sz, dn = .13, cd = Math.cos(dn), sd = Math.sin(dn), on = this.on, leaf = [62, 148, 104], moon = mix(p.c2, ICE, .45), stone = [150, 142, 172], warm = [255, 230, 176], fog = mix(p.c1, p.c2, .55);
      for (let k = 0; k < T.length; k++) {
        const ty = T[k], o = k * 3, x = X[o], y = X[o + 1], z = X[o + 2], dist = D[k], hz = Math.exp(-dist / 30), i = k % cols, j = (k / cols) | 0, mist = clamp01((nz(x / 26 + t * .006, z / 26 - t * .004) - .28) * 1.7) * (1 - hz) * .85 + (1 - hz) * .13;
        put(d, o, fog, mist * .34); if (!ty) continue;
        const gr = nz(x * .47 + y * .4, z * .47 + y * .3), n = gr * gr; let c, a;
        if (ty === 1) { c = leaf; a = .3 + .5 * n; put(d, o, moon, (.08 * n + .42 * this.E[k]) * hz); { const s = nz(x / 14 - t * .035, z / 14 + t * .02); if (this.E[k] > .3 && s > .56) put(d, o, p.c1, this.E[k] * Math.min(1, (s - .56) * 9) * 1.1 * hz); } } else if (ty === 2) { c = leaf; a = (.02 + .12 * n) * y * y; } else { c = stone; a = .24 + .06 * n; }
        put(d, o, c, a * hz);
        const dx = x - lx, dy = y - ly, dz = z - lz, r = Math.hypot(dx, dz), R3 = Math.hypot(r, dy); if (on < .02 || r > 20) continue;
        const ca = ((dx * sx + dz * sz) * cd - dy * sd) / (R3 || 1), cone = smooth(.91, .985, ca); if (cone <= 0) continue;   // the angle from the beam's own line, in 3D: it leaves the hand and meets the path a few steps on
        let see = 1; const end = r - (ty === 3 ? .05 : .16), gy = ty === 1 ? .035 : ty === 3 ? .11 : .8;
        if (ty !== 1) for (let s = .3; s < end; s += .16) if (g[this.iz(lz + dz * s / r) * GX + this.ix(lx + dx * s / r)]) { see = 0; break; }
        const I = on * see * gy * cone * 6 / (1 + .035 * r * r); if (I > .01) { put(d, o, mix(c, warm, .45), I * (.25 + .85 * n) * Math.exp(-dist / 40)); put(d, o, warm, I * .16 * (.5 + mist)); }
      }
      // the beam hanging in the damp air
      let far = 15; for (let s = .5; s < 15; s += .2) if (g[this.iz(lz + sz * s) * GX + this.ix(lx + sx * s)]) { far = s; break; }
      const reach = Math.min(far, 5.4), Pt = (s, w = 0) => this.at(lx + (sx * s + sz * w) * cd, ly - sd * s, lz + (sz * s - sx * w) * cd);
      for (let k = 0; k < 26; k++) { const s = .06 + reach * (k / 25) ** 1.4, q = Pt(s); F.glow(q[0], q[1], Math.max(cell * 1.5, (.05 + .24 * s) * q[2]), warm, on * (.055 + .3 * Math.exp(-s * 2.6)) * (1 - .8 * k / 25)); }
      for (const e of [-1, 1]) for (let k = 0; k < 12; k++) { const s0 = reach * k / 12, s1 = reach * (k + 1) / 12; seg(F, Pt(s0, e * s0 * .19), Pt(s1, e * s1 * .19), cell * .7, warm, on * .2 * (1 - k / 12) ** 1.5); }
      this.statue(F, t, cell, on * smooth(.93, .985, sz), warm); this.walker(F, t, cell, p, on, warm, Pt);
    }
    statue(F, t, cell, lit, warm) {
      const z = this.sz, b = this.at(0, 0, z), s = b[2] * 1.2, near = this.stage >= 4, rock = [206, 210, 222], a = (.07 + lit * Math.min(.95, 1.5 / (1 + .006 * z * z)));
      { const e = this.at(0, 0, z + 6); F.shade([b[0], b[1]], [e[0], e[1]], s * .24, s * .16, .75 * lit); } const L = this.lay.begin(b[0] - s, b[1] - s * 1.4, b[0] + s, b[1] + s * .2), Q = (u, v) => [b[0] + u * s, b[1] - v * s], c = k => dim(mix(rock, warm, .3), k * a * 1.25), cap = (p, q, r1, r2, k) => L.cap(p, q, r1 * s, r2 * s, c(k), 1);
      cap(Q(0, .02), Q(0, .08), .25, .22, .5); cap(Q(0, .1), Q(0, .62), .2, .13, .8); cap(Q(-.09, .08), Q(-.06, .6), .045, .03, 1.2); cap(Q(0, .1), Q(.005, .56), .03, .02, .4); cap(Q(.1, .08), Q(.07, .6), .06, .035, .32); cap(Q(0, .6), Q(0, .74), .14, .12, .9);
      if (near) { cap(Q(-.13, .74), Q(-.3, .82), .045, .035, .95); cap(Q(-.3, .82), Q(-.3, 1.02), .035, .025, 1); cap(Q(.13, .74), Q(.3, .82), .045, .035, .8); cap(Q(.3, .82), Q(.3, 1.02), .035, .025, .85); }
      else { cap(Q(-.13, .74), Q(-.13, .52), .045, .04, 1); cap(Q(-.13, .52), Q(-.03, .6), .038, .03, 1.05); cap(Q(.13, .74), Q(.13, .52), .045, .04, .75); cap(Q(.13, .52), Q(.03, .6), .038, .03, .85); }
      cap(Q(0, .86), Q(0, .97), .1, .085, .85); cap(Q(0, .88), Q(0, .93), .058, .06, near ? .08 : .3); L.over(F, Math.min(1, .55 + a));
      if (near && lit > .1) for (const e of [-.028, .028]) F.glow(...Q(e, .925), Math.max(cell * .8, s * .022), [255, 90, 70], .9 * lit);
    }
    // a dark figure from behind, barely picked out by the moon; the hand is wherever the lamp is
    walker(F, t, cell, p, on, warm, Pt) {
      const b = this.at(0, 0, 2), s = b[2] * 1.16, k = Math.sin(t * 1.3) * .006, L = this.lay.begin(b[0] - s, b[1] - s * 1.3, b[0] + s, b[1] + s * .2), Q = (u, v) => [b[0] + (u + k * v) * s, b[1] - v * s], coat = [40, 30, 70], cap = (a, q, r1, r2, c) => L.cap(a, q, r1 * s, r2 * s, c, 1), hand = Pt(-.1), lens = Pt(.02), sh = Q(.115, .74), el = [(sh[0] + hand[0]) / 2 + s * .045, (sh[1] + hand[1]) / 2 + s * .07], rim = mix(p.c2, ICE, .4);
      F.shade(Q(0, 0), Q(-.1, -.12), s * .16, s * .1, .6); cap(hand, lens, .02, .024, coat); cap(sh, el, .035, .03, coat); cap(el, hand, .03, .026, coat);
      cap(Q(-.06, 0), Q(-.045, .46), .04, .055, dim(coat, .8)); cap(Q(.06, .01), Q(.045, .46), .04, .055, dim(coat, .8)); cap(Q(0, .42), Q(0, .74), .115, .1, coat); cap(Q(-.12, .74), Q(-.14, .46), .035, .028, coat); cap(Q(0, .8), Q(0, .84), .035, .035, coat); L.dot(...Q(0, .91), .072 * s, coat, 1); L.over(F, 1);
      poly(F, curve([Q(-.03, .985), Q(.03, .985), Q(.075, .92), Q(.05, .84), Q(.12, .79), Q(.15, .73)], 3), cell * .7, mix(rim, warm, .55 * on), .68); poly(F, curve([Q(-.075, .92), Q(-.05, .84), Q(-.13, .785), Q(-.165, .7), Q(-.17, .47)], 3), cell * .7, rim, .5); poly(F, [Q(-.1, .36), Q(-.1, .04)], cell * .7, rim, .28); poly(F, [Q(.115, .6), Q(.105, .3), Q(.1, .04)], cell * .7, mix(rim, warm, .4 * on), .34);
      F.glow(lens[0], lens[1], cell * 2.2, warm, 1.1 * on * smooth(-.16, .02, this.beam));   // turned across the body, the body hides it
    }
  }

  // Someone asleep on their back. The crown of the head has come open like a shoreline: the sea
  // inside runs out across the dark, and jellyfish rise from it, growing as they drift away.
  // The profile is drawn upright facing right ([depth from the back of the skull, height above the
  // chin], in head heights), then laid on its back.
  const PROFILE = [[.6, -.3], [.575, -.13], [.62, -.045], [.72, -.03], [.795, .005], [.822, .06], [.8, .115], [.782, .15], [.812, .178], [.822, .2], [.792, .225], [.836, .25], [.828, .285], [.822, .315], [.862, .328], [.915, .35], [.913, .38], [.878, .44], [.838, .505], [.822, .545], [.848, .6], [.856, .66], [.84, .75], [.795, .84], [.71, .925], [.58, .985], [.43, 1], [.27, .965], [.13, .87], [.045, .73], [.03, .57], [.075, .42], [.135, .3], [.165, .16], [.15, -.02], [.09, -.2]];
  class SleepingMind {
    static cell = 7; get code() { return { rain: .8, floor: 7 }; }
    layout(W, H) { const land = W > H, S = land ? Math.min(H * .8, W * .5) : Math.min(W * .8, H * .5); return { S, x: W * (land ? .31 : .16), y: H * (land ? 1.09 : .93) }; }
    // upright profile coordinates → page
    pt(q) { const { S, x, y } = this.L; return [x + (1 - q[1]) * S, y - q[0] * S]; }
    init(W, H, cell, cols, rows) {
      noiseTable(); this.stars = new Stars(W, H * .8, 3400); const L = this.L = this.layout(W, H), S = L.S;
      this.face = curve(PROFILE, 8).map(q => this.pt(q)); this.front = this.face.slice(0, 23 * 8);
      const chest = curve([[.6, -.3], [.6, -.42], [.67, -.55], [.8, -.75], [.9, -1.05], [.9, -1.5], [.8, -2.1], [.74, -4]], 8).map(q => this.pt(q)); this.chest = chest;
      const body = cover(cols, rows, cell, [...chest, this.pt([-1, -4]), this.pt([-1, -.2]), this.pt([.09, -.2])]); this.head = cover(cols, rows, cell, this.face); this.solid = body.map((v, i) => Math.max(v, this.head[i]));
      const sk = this.skin = new Field(cols, rows, cell), tone = [168, 150, 220]; for (const [w, a] of [[.04, .5], [.1, .3], [.2, .16]]) { poly(sk, this.front, S * w, tone, a); poly(sk, chest, S * w, tone, a * .8); }
      const ear = curve([[.39, .49], [.45, .52], [.5, .47], [.485, .4], [.44, .35], [.4, .31], [.37, .33]], 5).map(q => this.pt(q)); poly(sk, ear, cell * 1.1, tone, .3); poly(sk, curve([[.6, -.02], [.47, .1], [.42, .25]], 6).map(q => this.pt(q)), S * .03, tone, .16);
      for (let i = 0; i < this.solid.length; i++) { const y = ((i / cols | 0) + .5) * cell, g = .15 * Math.exp(-(((y - L.y + S * .62) / (S * .42)) ** 2)); for (let c = 0; c < 3; c++) sk.d[i * 3 + c] = (sk.d[i * 3 + c] + tone[c] * g) * this.solid[i]; }
      this.jel = Array.from({ length: W > H ? 7 : 5 }, (_, i, a) => ({ o: i / 7, x: rnd(-.05, .1), k: [.04, .82, .3, .98, .14, .62, .46][i], s: rnd(.8, 1.2), c: i % 3, ph: rnd(0, 6.28) }));
    }
    step(dt, t, W, H) { this.L = this.layout(W, H); }
    // height of the sea's surface at x: level with the brow inside the head, falling away outside it
    sea(x, t) { const { S, x: X, y } = this.L, u = (x - X) / S, f = smooth(-1.7, .2, u); return y - S * (.2 + .62 * f) + S * (.014 * Math.sin(u * 9 + t * .9) + .009 * Math.sin(u * 21 - t * 1.4)); }
    atmosphere() {}
    draw(F, W, H, p, t, cell) {
      const { S, x: X, y: Y } = this.L, { cols, rows, d } = F, deep = [16, 60, 140], foam = mix(p.c1, ICE, .55), solid = this.solid, head = this.head, sk = this.skin.d;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const n = nz(i / 380 + t * .0008, j / 260); put(d, (j * cols + i) * 3, p.c2, .035 + Math.max(0, n - .42) * .24); }
      const eye = this.pt([.885, .625]); sigil(F, eye[0], eye[1], S * .42, t, mix(p.c2, p.c4, .35), 1.05, { rings: [[1, .04, 0], [.86, -.1, 6], [.5, .08, 0]], ticks: [72, 1, 1.07, .015], star: [8, 3, .86, .03], runes: [[24, .93, -.03], [12, .58, .05]], vis: (x, y) => y < this.sea(x, t) && !(solid[Math.floor(y / cell) * cols + Math.floor(x / cell)] > .3) ? 1 : 0 });
      this.stars.draw(F, W, H * .8, t, cell, (x, y) => y < this.sea(x, t) - 8 ? smooth(H * .8, H * .5, y) : 0);
      for (let i = 0; i < cols; i++) {
        const x = (i + .5) * cell, u = (x - X) / S, ys = this.sea(x, t), into = 1 - smooth(.04, .42, u);
        for (let j = 0; j < rows; j++) {
          const y = (j + .5) * cell, k = j * cols + i, o = k * 3, sol = solid[k];
          if (sol) { const m = 1 - sol * .95 * (1 - into); d[o] *= m; d[o + 1] *= m; d[o + 2] *= m; const sw = 1 - .88 * into; d[o] += sk[o] * sw; d[o + 1] += sk[o + 1] * sw; d[o + 2] += sk[o + 2] * sw; }
          const wet = Math.max(head[k], 1 - smooth(.02, .3, u)) * into; if (wet < .02 || y < ys - cell) continue; const wy = Math.min(1, (y - ys) / cell + .6); if (wy <= 0) continue;
          const dp = Math.max(0, y - ys) / S, ca = Math.abs(nz(x / 620 + t * .01, dp * .5 + t * .006) - nz(x / 540 - t * .009, dp * .6 + .4)), web = Math.max(0, 1 - ca * 5), side = wy * (.25 + .75 * smooth(-2.6, -.2, u));
          put(d, o, mix(p.c1, deep, clamp01(dp * 2.2)), wet * side * (.09 + .42 * Math.exp(-dp * 5))); put(d, o, foam, wet * side * web ** 3 * .95 * Math.exp(-dp * 2.6));
        }
      }
      for (let x = 0; x < X + S * .42; x += 9) { const u = (x - X) / S, a = (1 - smooth(.08, .42, u)) * (.35 + .65 * smooth(-2.4, 0, u)); F.line(x, this.sea(x, t), x + 9, this.sea(x + 9, t), cell * 1.2, foam, .85 * a); }
      // moonlight along the profile, the closed eye, the breathing chest
      const lit = mix(foam, WHITE, .35), br = Math.sin(t * .8) * S * .012;
      for (let i = 1; i < this.front.length; i++) { const u = (this.front[i][0] - X) / S; seg(F, this.front[i - 1], this.front[i], cell * 1.5, lit, 1.3 * smooth(.1, .42, u)); }
      for (let i = 1; i < this.chest.length; i++) { const f = i / this.chest.length, a = this.chest[i - 1], b = this.chest[i], w = Math.sin(Math.PI * Math.min(1, f * 1.4)) * br; F.line(a[0], a[1] - w, b[0], b[1] - w, cell * 1.2, lit, .7 * (1 - f * .8)); }
      poly(F, curve([[.675, .515], [.71, .49], [.75, .484], [.778, .5]], 5).map(q => this.pt(q)), cell, lit, .8); for (const [a, b] of [[[.75, .484], [.785, .455]], [[.725, .486], [.752, .455]], [[.77, .493], [.808, .47]]]) seg(F, this.pt(a), this.pt(b), cell * .7, lit, .5);
      poly(F, curve([[.7, .605], [.76, .615], [.81, .59]], 4).map(q => this.pt(q)), cell * 1.4, lit, .34); poly(F, [this.pt([.745, .222]), this.pt([.792, .225])], cell * .8, lit, .4); seg(F, this.pt([.83, .335]), this.pt([.85, .345]), cell, lit, .25);
      const O = (P, w, a) => poly(F, curve(P, 6).map(q => this.pt(q)), cell * w, lit, a);
      O([[.34, .3], [.42, .2], [.52, .11], [.64, .03], [.74, -.01]], .8, .3); O([[.79, .27], [.765, .285], [.77, .315]], .8, .55); O([[.68, .42], [.62, .35], [.6, .24]], .7, .22); O([[.44, .55], [.52, .5], [.51, .4], [.45, .33], [.4, .36], [.41, .46], [.44, .55]], .8, .42); O([[.45, .5], [.48, .45], [.45, .39]], .7, .34);
      for (let k = 0; k < 5; k++) { const a = .7 + k * .024; seg(F, this.pt([a, .487]), this.pt([a - .006 + k * .008, .452]), cell * .6, lit, .6); }
      // the third eye, and the dreams that leave by it
      { const b = .75 + .25 * Math.sin(t * .8); F.glow(eye[0], eye[1], S * .2, mix(p.c4, WHITE, .3), .34 * b); F.glow(eye[0], eye[1], S * .05, WHITE, 1.1 * b); }
      const M = Math.min(W, H), cs = [p.c1, p.c4, p.c2], c2 = [p.c2, p.c2, p.c4];
      for (const q of [...this.jel].sort((a, b) => ((t / 44 + a.o) % 1) - ((t / 44 + b.o) % 1))) {
        const u = (t / 44 + q.o) % 1, x0 = eye[0] + q.x * S * .15, y0 = eye[1], e = u * u * (3 - 2 * u), x = x0 + (q.k * W - x0) * e + Math.sin(t * .3 + q.ph) * M * .02, y = y0 + (-M * .22 - y0) * (u ** 1.25), R = M * (.024 + .092 * u) * q.s;
        medusa(F, { x, y, R, ang: (q.k * W - x0) / W * .7 * (1 - u) + .12 * Math.sin(t * .4 + q.ph), a: smooth(0, .1, u) * 1.05, c: cs[q.c], c2: c2[q.c], ph: q.ph, tent: R > 60 ? 11 : 6, len: 2.6 }, t, cell);
      }
    }
  }

  // A drink being poured: a ribbon of light falls into a coupe and swirls from teal up through rose
  // to amber, settles, catches the bar lights, then is gone and the next one starts.
  class ThePour {
    static cell = 7; get code() { return { rain: .6, floor: 10, pace: .5 }; }
    layout(W, H) { const land = W > H, w = land ? Math.min(H * .182, W * .14) : Math.min(W * .24, H * .145), rim = H * (land ? .16 : .24); return { cx: W * .5, w, rim, dp: w * 2.02, ry: w * .17, base: rim + w * 4 }; }
    init(W, H, cell, cols, rows) { noiseTable(); this.L = this.layout(W, H); this.drops = []; this.bub = Array.from({ length: 46 }, () => ({ a: rnd(-1, 1), o: Math.random(), s: rnd(.05, .12), r: Math.random() })); this.shelves(W, H, cell, cols, rows); this.spawn = 0; }
    // the back bar: two lit shelves of bottles, each its own shape, glass and spirit
    shelves(W, H, cell, cols, rows) {
      const B = this.bar = new Field(cols, rows, cell), d = B.d, { cx, w, base } = this.L, glass = [[255, 150, 40], [40, 200, 130], [255, 70, 60], [90, 130, 255], [255, 206, 120], [210, 70, 220], [30, 190, 210], [255, 110, 40]], land = W > H; let n = 0;
      for (const [y0, hh] of land ? [[H * .36, H * .27], [H * .69, H * .27]] : [[H * .27, H * .17], [H * .5, H * .17], [H * .73, H * .17]]) {
        let x = -hh * .1; while (x < W + hh * .2) {
          const kind = n % 5, h = hh * [.92, .74, .84, .64, .98][kind] * rnd(.94, 1.04), r = hh * [.125, .19, .15, .2, .105][kind], c = glass[(n * 5 + (n >> 2)) % 8], fill = rnd(.35, .85), seed = Math.random(); x += r * 1.25; n++;
          const half = v => v < .56 ? (kind === 3 ? 1 - .25 * Math.abs(v / .56 - .5) : 1) : v < .7 ? 1 - .7 * smooth(.56, .7, v) : v > .93 ? .4 : .3;   // v: 0 foot, 1 cork
          for (let j = Math.max(0, Math.floor((y0 - h) / cell)); j < y0 / cell && j < rows; j++) for (let i = Math.max(0, Math.floor((x - r) / cell)); i <= (x + r) / cell && i < cols; i++) { const v = (y0 - (j + .5) * cell) / h, q = ((i + .5) * cell - x) / (r * half(v)); if (v < 0 || Math.abs(q) > 1) continue; const k = (j * cols + i) * 3, wet = v < fill * .62, z = Math.sqrt(1 - q * q), lab = v > .16 && v < .4 && Math.abs(q) < .8; if (v > .93) { put(d, k, [200, 160, 110], .5); continue; } put(d, k, c, wet ? .28 + .5 * z * (1 - v) + .4 * Math.abs(q) ** 5 : (v > .6 ? .34 : .14) + .6 * Math.abs(q) ** 4); if (q < -.45 && q > -.72) put(d, k, WHITE, .3); if (lab) { d[k] *= .35; d[k + 1] *= .35; d[k + 2] *= .35; put(d, k, [255, 226, 180], v > .2 && v < .36 && nz(q * .5 + seed, v * 3) > .5 ? .42 : .1); } }
          x += r * 1.25 + hh * .035;
        }
        for (let k = 0; k < 3; k++) B.line(0, y0 + cell * (.5 + k), W, y0 + cell * (.5 + k), cell, k ? [150, 74, 34] : [255, 196, 120], k ? .5 : 1.3);
      }
      // the room falls dark around the glass, so the drink stays the subject
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const x = (i + .5) * cell, y = (j + .5) * cell, k = (j * cols + i) * 3, m = (y > base - cell ? 0 : 1) * (.2 + .75 * smooth(w * 1.5, w * 2.9, Math.hypot(x - cx, (y - this.L.rim - w * 1.3) * .8))); d[k] *= m; d[k + 1] *= m; d[k + 2] *= m; }
    }
    wall(q) { return this.L.w * (.93 + .07 * Math.sin(Math.PI * Math.min(1, q / .8))) * Math.max(0, 1 - q ** 2.9) ** .62; }   // the bowl's half-width, q from the rim (0) to its foot (1)
    step(dt, t, W, H) {
      this.L = this.layout(W, H); const u = this.u = (t + 3) % 28, { cx, rim, dp } = this.L; this.fill = smooth(.6, 11.5, u); this.q = .97 - .8 * this.fill ** .75; this.on = smooth(.2, .7, u) * (1 - smooth(11, 11.7, u)); this.a = 1 - smooth(24, 27, u); this.top = u < 1 ? smooth(.1, .75, u) : 1; this.tail = smooth(10.9, 11.7, u);
      this.spawn -= dt * this.on; const ys = rim + dp * this.q;
      while (this.spawn < 0) { this.spawn += .05; const s = rnd(-1, 1); this.drops.push({ x: cx + s * 8, y: ys, vx: s * 90, vy: -rnd(70, 230), l: 0 }); }
      for (const s of this.drops) { s.l += dt; s.vy += 520 * dt; s.x += s.vx * dt; s.y += s.vy * dt; } this.drops = this.drops.filter(s => s.y < ys + 2 && s.l < 2);
    }
    atmosphere() {}
    draw(F, W, H, p, t, cell) {
      const { cx, w, rim, dp, ry, base } = this.L, { cols, rows, d } = F, ys = rim + dp * this.q, a = this.a, ws = this.wall(this.q), rs = ry * ws / w, col = this.col || (this.col = ramp([[0, [36, 44, 214]], [.26, [92, 52, 255]], [.48, [196, 44, 232]], [.66, [255, 52, 140]], [.84, [255, 116, 72]], [1, [255, 206, 110]]])), gold = [255, 190, 84], T = 14, a1 = (t / T) % 1, a2 = (a1 + .5) % 1, w1 = 1 - Math.abs(2 * a1 - 1);
      { const B = this.bar.d; for (let k = 0, i = 0; k < B.length; k += 3, i++) if (B[k] + B[k + 1] + B[k + 2] > 1) { const gl = .8 + .9 * Math.max(0, Math.sin((i % cols) * .035 - t * .5 + ((i / cols) | 0) * .012)) ** 16; d[k] += B[k] * gl; d[k + 1] += B[k + 1] * gl; d[k + 2] += B[k + 2] * gl; } }
      sigil(F, cx, rim + dp * .5, w * 1.7, t, [255, 170, 90], .4, { rings: [[1, .05, 0], [.94, -.1, 8]], ticks: [60, 1, 1.05, -.02], vis: (x, y) => y > base - cell || Math.abs(x - cx) < w * 1.05 && y > rim - ry && y < rim + dp ? 0 : 1 });
      const i0 = Math.max(0, Math.floor((cx - w * 1.1) / cell)), i1 = Math.min(cols - 1, Math.ceil((cx + w * 1.1) / cell)), j0 = Math.max(0, Math.floor((rim - ry) / cell)), j1 = Math.min(rows - 1, Math.ceil((rim + dp) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i + .5) * cell - cx, y = (j + .5) * cell, q = (y - rim) / dp, wq = q <= 0 ? w : this.wall(q), k = (j * cols + i) * 3, m = 1 - .72 * (q > 0 && Math.abs(x) < wq ? 1 : 0); d[k] *= m; d[k + 1] *= m; d[k + 2] *= m;
        const top = (x / (ws || 1)) ** 2 + ((y - ys) / (rs || 1)) ** 2;
        if (y > ys && q < 1 && Math.abs(x) < wq) {
          // liquid: colour by height, stirred by two cross-faded turns of the same current
          const e = Math.abs(x) / wq, ln = Math.asin(x / wq) / 6.2832, hgt = 1 - (q - this.q) / (1 - this.q), sp = .045 * (1.4 - q), n = nz(ln * 1.2 + a1 * T * sp, q * .45) * w1 + nz(ln * 1.2 + .4 + a2 * T * sp, q * .45 + .3) * (1 - w1), f = nz(ln * 3 + n * .5 + t * .015, q * 1.1 - n * .4), v = clamp01(hgt * .92 + (n - .5) * 1.05);
          put(d, k, col(v), a * (.35 + 1.9 * f * f + .45 * e ** 6) * Math.min(1, (1 - e) * wq / cell)); put(d, k, WHITE, a * .5 * Math.max(0, f - .62) * 2);
        }
        if (top < 1) { const rr = Math.hypot(x, (y - ys) * w / ry), ring = Math.sin(rr * .16 - t * 7) * Math.exp(-rr / (w * .45)) * this.on; put(d, k, mix(gold, WHITE, .15), a * clamp01((1 - top) * rs / cell) * this.fill ** .3 * (.42 + .45 * ring + .5 * top ** 4)); }
      }
      // the ribbon, thinning as it falls
      if (this.on > .02) { const y0 = H * -.03 + (ys) * this.tail, y1 = ys * this.top; let prev = null; for (let y = y0; y <= y1; y += 7) { const u = y / ys, x = cx + Math.sin(y * .022 - t * 5) * w * .016 * u + Math.sin(t * 1.1) * w * .012, r = w * (.1 - .045 * u) * (1 + .13 * Math.sin(y * .05 - t * 9)); if (prev) { F.line(prev[0], prev[1], x, y, r * 2, gold, .85); F.line(prev[0] - r * .3, prev[1], x - r * .3, y, Math.max(cell * .8, r * .5), WHITE, .75); } prev = [x, y]; } F.glow(cx, ys, w * .34, gold, .8 * this.on); }
      for (const s of this.drops) F.glow(s.x, s.y, cell * 1.7, gold, 1.1);
      for (const b of this.bub) { const u = (t * b.s + b.o) % 1, q = .96 - (.96 - this.q) * u, x = b.a * this.wall(q) * .8; if (this.fill > .2) F.glow(cx + x + Math.sin(t * 2 + b.o * 9) * 3, rim + dp * q, cell * (.9 + .8 * b.r), WHITE, .6 * a * Math.sin(Math.PI * u)); }
      for (const s of [-1, 1]) F.line(cx + s * w * .82, base + cell, s < 0 ? 0 : W, base + cell, cell, [255, 170, 90], .8); F.line(0, base + cell * 3, W, base + cell * 3, cell, [150, 74, 34], .35);
      // the glass
      const gl = ICE, wl = [], wr = []; for (let k = 0; k <= 26; k++) { const q = Math.sin(k / 26 * 1.5708), x = Math.max(w * .035, this.wall(q)); wl.push([cx - x, rim + dp * q]); wr.push([cx + x, rim + dp * q]); }
      poly(F, wl, cell * 1.1, gl, .95); poly(F, wr, cell * 1.1, gl, .75); poly(F, wl.slice(3, 15).map(([x, y]) => [x + w * .09, y]), cell * 1.4, WHITE, .4); poly(F, wr.slice(5, 11).map(([x, y]) => [x - w * .07, y]), cell, WHITE, .25);
      const ell = (y, rx, r, al) => { for (let k = 0; k < 44; k++) { const u = k / 44 * 6.2832, v = (k + 1) / 44 * 6.2832, hi = al * (.72 + .28 * Math.cos(u - 2.3)); F.line(cx + Math.cos(u) * rx, y + Math.sin(u) * r, cx + Math.cos(v) * rx, y + Math.sin(v) * r, cell, gl, hi); } };
      ell(rim, w * .93, ry, 1.5); const ft = rim + dp; for (const s of [-1, 1]) poly(F, curve([[cx + s * w * .1, ft - w * .02], [cx + s * w * .05, ft + (base - ft) * .22], [cx + s * w * .045, ft + (base - ft) * .75], [cx + s * w * .17, base - w * .07], [cx + s * w * .74, base]], 6), cell, gl, s < 0 ? .95 : .7);
      F.line(cx, ft, cx, base - w * .08, w * .04, mix(gold, p.c4, .4), .3 * this.fill * a); ell(base, w * .74, ry * .72, 1); 
      mirror(F, x => base + (Math.abs(x - cx) < w * .74 ? ry * .72 * Math.sqrt(1 - ((x - cx) / (w * .74)) ** 2) : 0) + cell, .42, H * .12, (x, dy) => (nz(x / 500, dy / 120) - .5) * 3);
    }
  }

  // Yggdrasil between two mirrored worlds. Above the water: a living crown, warm peaks, stars. Below it the
  // same tree and the same peaks, turned over, in another world's light. Eight worlds hang from the outermost
  // twigs and Midgard is the knot in the middle; the serpent circles it all with its tail in its mouth.
  // A pulse leaves the heart both ways at once, bounces off the leaves and the root tips, and comes home.
  class GreatTree {
    static cell = 6; get code() { return { rain: .22, floor: 6 }; }
    layout(W, H) { const land = W > H, R = Math.min(H * .47, W * .46); return { land, cx: W * .5, gy: H * .5, R, wx: land ? Math.min(W * .42, R * 1.42) : R * .86, wy: land ? R * .8 : R * 1.32 }; }
    init(W, H, cell, cols, rows) {
      noiseTable(); this.stars = new Stars(W, H * .5, 3000); this.L = this.layout(W, H); this.motes = [];
      const { cx, gy, R, wx, wy } = this.L, wood = this.wood = new Field(cols, rows, cell), D = this.D = new Float32Array(cols * rows).fill(9), bark = [214, 146, 84];
      // grown the way real crowns fill space: each tip reaches toward the points of light nearest it (x, y up, in units of R)
      const X = [0], Y = [0], up = [-1], S = [0], st = .016, pts = [], K = .86;
      while (pts.length < 900) { const a = rnd(.06, 3.08), r = K * Math.sqrt(Math.random()), x = Math.cos(a) * r * 1.06, y = Math.sin(a) * r; if (y > .17 + .16 * Math.abs(x) && r > .32) pts.push({ x, y, n: 0, d: 9 }); }
      const add = (x, y, p) => { X.push(x); Y.push(y); up.push(p); S.push(S[p] + st); return X.length - 1; }; for (let k = 0; k < 15; k++) add(Math.sin(k * .5) * .008, (k + 1) * st, k);
      let from = 0; for (let it = 0; it < 150 && pts.length; it++) {
        const to = X.length; for (const q of pts) for (let k = from; k < to; k++) { const e = Math.hypot(q.x - X[k], q.y - Y[k]); if (e < q.d) { q.d = e; q.n = k; } } from = to;
        const pull = new Map(); for (let k = pts.length - 1; k >= 0; k--) { const q = pts[k]; if (q.d < .03) { pts.splice(k, 1); continue; } const v = pull.get(q.n) || [0, 0]; v[0] += (q.x - X[q.n]) / q.d; v[1] += (q.y - Y[q.n]) / q.d; pull.set(q.n, v); }
        if (!pull.size) break; for (const [k, v] of pull) { const l = Math.hypot(v[0], v[1]) || 1; add(X[k] + (v[0] / l + rnd(-.3, .3)) * st, Y[k] + (v[1] / l + rnd(-.3, .3)) * st, k); } if (X.length > 6500) break;
      }
      const n = X.length, load = new Float32Array(n), kids = new Uint8Array(n); for (let k = n - 1; k > 0; k--) { if (!kids[k]) load[k] += 1; load[up[k]] += load[k]; kids[up[k]]++; } const smax = this.smax = Math.max(...S), full = load[0];
      const ink = (A, B, w, c, al, s) => { wood.line(A[0], A[1], B[0], B[1], w, c, al); const r = Math.max(.5, w / 2 / cell); capsule(cols, rows, A[0] / cell - .5, A[1] / cell - .5, B[0] / cell - .5, B[1] / cell - .5, r, r, (i, j) => { const o = j * cols + i; if (s < D[o]) D[o] = s; }); };
      this.leaf = [];
      for (let k = 1; k < n; k++) for (const m of [1, -1]) {
        const a = up[k], q = S[k] / smax, f = load[k] / full, w = Math.max(cell * .6, R * .15 * f ** .55), c = m > 0 ? mix(bark, [120, 220, 150], .6 * q) : mix([196, 132, 190], [110, 130, 255], Math.min(1, .15 + q)), A = [cx + X[a] * R, gy - m * Y[a] * R], B = [cx + X[k] * R, gy - m * Y[k] * R];
        if (f < .5) ink(A, B, w, c, .42 + .3 * f ** .3, q); if (!kids[k] && q > .34 && Math.random() < .8) { const v = Math.random(); this.leaf.push({ x: B[0], y: B[1], m, r: v, c: v < .62 ? 0 : v < .9 ? 1 : 2 }); }
      }
      // the trunk: heavy cords wound round one another, flaring into the first boughs and the first roots alike
      for (let c = 0; c < 11; c++) { let p = null; for (let k = -34; k <= 34; k++) { const v = k / 34, y = v * R * .33, w = R * (.082 + .17 * Math.abs(v) ** 2.4), an = c / 11 * 6.2832 + v * 2.6, z = Math.cos(an), q = [cx + Math.sin(an) * w, gy - y]; if (p) ink(p, q, cell * (z > 0 ? 2.1 : 1), v > 0 ? mix(bark, WHITE, .2 * Math.max(0, z)) : mix([214, 140, 176], WHITE, .15 * Math.max(0, z)), .22 + .6 * Math.max(0, z), Math.abs(v) * .33 / smax); p = q; } }
      for (let k = 0; k < wood.d.length; k++) wood.d[k] = Math.min(215, wood.d[k]);
      // eight worlds in four mirrored pairs, each hung from the crown or the roots by a long twig
      this.worlds = []; for (const [an, a, b] of [[27, [255, 196, 90], [150, 120, 255]], [59, [255, 246, 214], [120, 220, 255]], [121, [90, 255, 170], [255, 90, 150]], [153, [255, 120, 60], [120, 170, 255]]]) for (const m of [1, -1]) {
        const r = an * .01745, x = cx + Math.cos(r) * wx * (this.L.land || Math.abs(an - 90) < 40 ? 1 : 1.02), y = gy - m * Math.sin(r) * wy, dir = [x - cx, (y - gy) * .92], l = Math.hypot(...dir), k0 = [cx + dir[0] / l * R * .7, gy + dir[1] / l * R * .7], bend = (an < 90 ? 1 : -1) * m * R * .07, P = curve([[cx + dir[0] / l * R * .5, gy + dir[1] / l * R * .5], k0, [(k0[0] + x) / 2 + bend * .4, (k0[1] + y) / 2 - m * R * .05], [x, y]], 10);
        for (let k = 1; k < P.length; k++) ink(P[k - 1], P[k], cell, m > 0 ? bark : [150, 130, 230], .42, .62 + .38 * k / P.length); this.worlds.push({ x, y, m, c: m > 0 ? a : b, r: R * .112, id: this.worlds.length, tilt: rnd(-.5, .5) });
      }
    }
    step(dt, t, W, H) {
      this.L = this.layout(W, H); const P = 11, u = (t % P) / P; this.out = u < .5; this.h = .5 - .5 * Math.cos(u * 6.2832);   // 0 at the heart, 1 at the tips: slow at each turn, quick between
      this.tip = u > .46 ? Math.exp(-(u - .46) * P / 2.2) * smooth(.46, .5, u) : 0; this.heart = Math.exp(-u * P / 1.5) + smooth(.955, 1, u);
      if (this.tip > .3 && this.motes.length < 170 && Math.random() < dt * 60) { const q = this.leaf[Math.floor(Math.random() * this.leaf.length)]; this.motes.push({ x: q.x, y: q.y, m: q.m, l: 0, e: rnd(3, 7), ph: rnd(0, 6.28), c: q.c }); }
      for (const q of this.motes) { q.l += dt; q.y -= q.m * 13 * dt; q.x += Math.sin(t + q.ph) * 9 * dt; } this.motes = this.motes.filter(q => q.l < q.e);
    }
    pulse(s) { const e = (this.h - s) * (this.out ? 1 : -1); return e > 0 ? Math.exp(-e / .16) : Math.exp(-e * e / .0008); }
    atmosphere() {}
    draw(F, W, H, p, t, cell) {
      const { cx, gy, R } = this.L, { cols, rows, d } = F, w = this.wood.d, D = this.D, leaf = [[[96, 255, 160], [255, 200, 84], [255, 120, 150]], [[120, 150, 255], [196, 120, 255], [110, 230, 255]]], gold = [255, 214, 124], ice = [170, 190, 255];
      const lut = this.lut || (this.lut = new Float32Array(257)); for (let i = 0; i <= 256; i++) lut[i] = this.pulse(i / 256);
      this.stars.draw(F, W, H * .5, t, cell); for (const s of this.stars.s) if (s.m > .12) F.disc(Math.floor(s.u * W / cell), Math.floor((H - s.v * H * .5) / cell), .5, ice, s.m * .55 * (1 + .3 * Math.sin(t * s.f + s.ph)));
      // the sun of one world and the moon of the other, each behind its half of the tree
      for (const [m, c] of [[1, [255, 170, 80]], [-1, [130, 130, 255]]]) sigil(F, cx, gy - m * R * .5, R * .3, t * m, c, .3, { rings: [[1, .05, 0], [1.16, -.07, 6]], ticks: [48, 1, 1.08, .02] });
      // the same mountains twice, once in each world
      for (const [k, a, amp, s] of [[0, .24, .17, .13], [1, .42, .09, .57]]) { peaks(F, W, gy, H * amp, s, 1, mix([255, 150, 90], p.c4, k * .3), a, t); peaks(F, W, gy, H * amp, s, -1, mix([90, 120, 255], p.c1, k * .35), a, t); }
      // everything the trunk and boughs cover
      for (let k = 0; k < D.length; k++) { if (D[k] > 2) continue; const o = k * 3, q = lut[(clamp01(D[k]) * 256) | 0], ww = Math.min(1, (w[o] + w[o + 1] + w[o + 2]) / 150), b = .62 + .55 * q, hide = 1 - .85 * ww, up = k < cols * gy / cell; for (let c = 0; c < 3; c++) d[o + c] = d[o + c] * hide + w[o + c] * b; put(d, o, up ? gold : ice, q * ww * 1.15); }
      for (const l of this.leaf) { const q = Math.max(this.tip, lut[236] * .6), a = (.42 + .22 * Math.sin(t * .9 + l.r * 40)) + 1.25 * q, x = l.x + Math.sin(t * .8 + l.r * 20) * cell * .3; F.disc(x / cell - .5, l.y / cell - .5, .62 + .5 * l.r + .5 * q, leaf[l.m > 0 ? 0 : 1][l.c], a); }
      for (const q of this.motes) F.disc(q.x / cell - .5, q.y / cell - .5, .55, leaf[q.m > 0 ? 0 : 1][q.c], 1.1 * Math.sin(Math.PI * q.l / q.e));
      // the water between them
      for (let i = 0; i < cols; i++) { const x = (i + .5) * cell, j = Math.floor(gy / cell), e = Math.exp(-Math.abs(x - cx) / (R * 1.6)); for (let q = -2; q <= 2; q++) { const n = nz(x / 700 + q * .2 + t * .012 * (q || 1), .3 + q * .13); if (j + q >= 0 && j + q < rows) put(d, ((j + q) * cols + i) * 3, q < 0 ? gold : ice, (q ? smooth(.52, .7, n) * .5 : .55) * (.35 + .65 * e)); } }
      this.worlds.forEach(o => this.world(F, o, t, cell, lut[250])); this.serpent(F, t, cell);
      // Midgard, the knot at the centre; it flares as the light leaves and again as it comes home
      const f = this.heart; F.glow(cx, gy, R * (.1 + .16 * f), WHITE, .35 + 1.1 * f); sigil(F, cx, gy, R * .17, t, mix(gold, WHITE, .4), .35 + .8 * f, { rings: [[1, .1, 0], [1.22 + .5 * (1 - Math.min(1, f)) * (f > .02 ? 1 : 0), -.1, 4]] });
    }
    // a small turning globe, banded with its own weather, lit from the heart of the tree, inside a tilted ring
    world(F, o, t, cell, q) {
      const { cx, gy } = this.L, { d, cols, rows } = F, { x, y, r, c, id } = o, lx = cx - x, ly = gy - y, l = Math.hypot(lx, ly), hit = Math.max(q, this.tip), ring = (from, to) => { let a = null; for (let k = from; k <= to; k++) { const u = k / 40 * 6.2832, ex = Math.cos(u) * r * 1.65, ey = Math.sin(u) * r * .42, b = [x + ex * Math.cos(o.tilt) - ey * Math.sin(o.tilt), y + ex * Math.sin(o.tilt) + ey * Math.cos(o.tilt)]; if (a) seg(F, a, b, cell * .7, mix(c, WHITE, .3), .5 + .7 * Math.max(0, Math.sin(u * 2 - t * 1.4 + id)) ** 6); a = b; } };
      ring(20, 40);
      for (let j = Math.max(0, Math.floor((y - r) / cell)); j <= (y + r) / cell && j < rows; j++) for (let i = Math.max(0, Math.floor((x - r) / cell)); i <= (x + r) / cell && i < cols; i++) { const u = ((i + .5) * cell - x) / r, v = ((j + .5) * cell - y) / r, e = u * u + v * v; if (e > 1) continue; const z = Math.sqrt(1 - e), k = (j * cols + i) * 3, lit = clamp01(.12 + .95 * (u * lx / l * .8 + v * ly / l * .8 + z * .45)), n = nz(Math.atan2(u, z) / 6.2832 + t * .014 + id * .13, v * .3 + id * .21), s = smooth(.44, .56, n); d[k] = d[k + 1] = d[k + 2] = 0; put(d, k, mix(dim(c, .45), mix(c, WHITE, .35), s), lit * (.55 + .75 * s) + .3 * (1 - z) ** 2 + .8 * hit * z); }
      ring(0, 20); if (hit > .3) F.glow(x, y, r * 2.1, c, .3 * hit);
    }
    // Jörmungandr: two flanks, a back of moving scales, and a head closing on its own tail
    serpent(F, t, cell) {
      const { cx, gy, R, land } = this.L, rx = land ? R * 1.0 : R * .99, ry = R * 1.0, n = 190, hd = -.9 + t * .035, P = (u, o) => { const wv = 1 + .012 * Math.sin(u * 14 - t * 1.6); return [cx + Math.cos(u) * (rx * wv + o), gy + Math.sin(u) * (ry * wv + o)]; };
      for (let k = 0; k < n; k++) { const f = k / n, u = hd - f * 6.12, v = hd - (k + 1) / n * 6.12, w = R * .021 * Math.min(1, (1 - f) * 7) + .5, c = mix([60, 240, 190], [150, 110, 255], .5 + .5 * Math.sin(u)), gl = .5 + .5 * Math.max(0, Math.sin(f * 60 + t * 2.2)) ** 3; seg(F, P(u, w), P(v, w), cell * .7, c, .72); seg(F, P(u, -w), P(v, -w), cell * .7, c, .5); if (k % 2) seg(F, P(u, -w * .8), P(v, w * .8), cell * .7, c, .25 + .6 * gl); }
      const w = R * .045, c = [150, 255, 220], a = u => hd + u * .0011; poly(F, [P(a(0), w * .55), P(a(60), w), P(a(120), w * .75), P(a(190), w * .1)], cell, c, 1); poly(F, [P(a(0), -w * .55), P(a(60), -w), P(a(120), -w * .75), P(a(190), -w * .1)], cell, c, 1); const e = P(a(85), w * .3); F.glow(e[0], e[1], cell * 1.7, [255, 90, 90], 1.6);
    }
  }

  // Two real jellyfish, upright and drifting up. 'compass' (Chrysaora): a saucer dome, soft streaks running down it,
  // lappets, fine tentacles, four long ruffled arms. 'mauve' (Pelagia): a deeper, freckled dome, eight tentacles,
  // four frilled arms. The arms and tentacles are the galaxy: nebula colour, dark dust lanes and stars, all inside the body.
  function cosmic(F, o, t, cell) {
    const { x, y, R, ph, len } = o, lamp = o.lamp || (() => 1), beam = o.beam, a = o.a * lamp(0), sea = [120, 200, 255], { cols, rows, d } = F, mv = o.kind === 'mauve', beat = Math.sin(t * .8 + ph), w0 = R * (1 - .07 * beat), h = R * ((mv ? 1.02 : .84) + .07 * beat), sag = R * .2, L = R * len, big = R > cell * 14;
    const bell = mv ? [226, 92, 200] : [150, 112, 250], rimc = mv ? [255, 170, 226] : [126, 226, 236], mark = mv ? [255, 206, 232] : [255, 168, 128], sky = [[70, 60, 220], [150, 70, 235], [236, 84, 190], [255, 168, 150], [96, 214, 236]], neb = q => { q = clamp01(q) * 3.999; const i = q | 0; return mix(sky[i], sky[i + 1], q - i); };
    const wm = v => v >= 1 ? 0 : v <= 0 ? w0 * (1 + .5 * v) : w0 * Math.sqrt(1 - v ** (mv ? 2.7 : 2.15)), sway = (u, k) => R * (.05 + .3 * u) * Math.sin(u * 3.1 - t * .5 + ph + k) + R * .16 * u * u * Math.sin(t * .17 + ph), hs = k => { const s = Math.sin(k * 12.9898 + ph * 7.1) * 43758.5; return s - Math.floor(s); };
    if (y - h > rows * cell + 9 || y + L * 1.05 < -9) return;
    // tentacles from right round the margin, each a thin stream of stars; the far side is dimmer
    const N = Math.max(12, Math.min(44, Math.round(L / (cell * 2)))), T = mv ? 8 : big ? 24 : 14;
    for (let k = 0; k < T; k++) { const f = (k + .5) / T * 6.2832, bk = Math.cos(f) < 0, ln = L * (mv ? .95 : .62 + .34 * hs(k + 31)); let p0 = null; for (let i = 0; i <= N; i++) { const u = i / N, a = o.a * lamp(u), X = Math.sin(f) * w0 * (.97 - .42 * u ** .7), p1 = [x + X + sway(u, k * .37) + R * .035 * Math.sin(u * 17 - t * .9 + k * 2.1) * u, y + Math.cos(f) * sag * (1 - u) + ln * u]; if (p0) { const st = hs(k * 61 + i) > .8 ? .55 + .45 * Math.sin(t * 1.1 + i * 2 + k) : 0; seg(F, p0, p1, cell * .7, mix(neb(.15 + .7 * nz(u * .5 + k * .13, k * .21 + ph)), WHITE, .7 * st), a * (bk ? .5 : .85) * (1 - u) ** .7 * (.75 + 1.1 * st)); } p0 = p1; } }
    // four ruffled arms, filled like a strip of the Milky Way
    for (let k = 0; k < 4; k++) {
      const s = (k - 1.5) / 1.5, ln = L * (.7 + .22 * hs(k + 3)), y0 = y - h * .06;
      for (let j = Math.max(0, Math.floor(y0 / cell)); j <= (y0 + ln) / cell && j < rows; j++) {
        const u = ((j + .5) * cell - y0) / ln; if (u < 0 || u > 1) continue; const mx = x + s * R * (.25 + .13 * u) + sway(u, k * .8) + R * .13 * Math.sin(u * 5.5 - t * .4 + k * 1.7), f = R * (.04 + .095 * Math.sin(Math.PI * Math.min(1, u * 1.5 + .16))) * (1 - u) ** .55, fr = z => f * (1 + .34 * Math.sin(u * L / R * 9 - t * .7 * z + k * 2 + z) + .2 * Math.sin(u * L / R * 21 + t * .5 + z * 2 + k)) + cell * .3, l = fr(-1), r = fr(1);
        for (let i = Math.max(0, Math.floor((mx - l) / cell)); i <= (mx + r) / cell && i < cols; i++) {
          const dx = (i + .5) * cell - mx, q = dx / (dx < 0 ? l : r), e = Math.abs(q); if (e >= 1) continue; const o3 = (j * cols + i) * 3, n = nz(q * .07 + k * .27 + ph, u * .8 - t * .003), lane = smooth(.4, .62, nz(q * .1 + k * .31 + .5, u * 1.5 + ph)), id = Math.floor(u * ln / cell) * 37 + Math.round(q * 9) + k * 911, star = hs(id) > .91 ? .5 + .5 * Math.sin(t * 1.2 + id) : 0, al = o.a * lamp(u) * (1 - u) ** .45; if (beam) put(d, o3, sea, o.a * beam[o3 / 3] * .5 * (1 - u) * (.4 + .6 * e));
          put(d, o3, neb(.05 + 1.25 * n - .2 * (1 - e)), al * (.1 + .78 * lane) * (.75 + .4 * e ** 4)); put(d, o3, WHITE, al * (.95 * star + .1 * e ** 6));
        }
      }
    }
    // the bell, solved cell by cell as a dome seen slightly from above
    for (let j = Math.max(0, Math.floor((y - h * 1.03) / cell)); j <= (y + sag + R * .1) / cell && j < rows; j++) for (let i = Math.max(0, Math.floor((x - w0) / cell)); i <= (x + w0) / cell && i < cols; i++) {
      const X = (i + .5) * cell - x, v0 = (y - (j + .5) * cell) / h; let v = v0, r = 0; for (let q = 0; q < 3; q++) { r = wm(v); const c = Math.abs(X) < r ? Math.sqrt(1 - (X / r) ** 2) : 0; v = .5 * v + .5 * (v0 + sag * c * r / w0 / h); } if (v >= 1 || Math.abs(X) >= r) continue;
      const lon = Math.asin(X / r), lap = -.085 * Math.abs(Math.cos(lon * (mv ? 8 : 12))) ** .6; if (v < lap) continue; const e = Math.abs(X) / r, cov = Math.min(1, (r - Math.abs(X)) / cell + .15), k = (j * cols + i) * 3, m = 1 - .8 * cov; d[k] *= m; d[k + 1] *= m; d[k + 2] *= m; const A = a * cov, skin = nz(lon * .16 + ph, v * .3 + ph * .3); if (beam) put(d, k, sea, o.a * cov * ((.1 + beam[k / 3]) * (.12 + 1.15 * clamp01(v) ** 2.2 * (.6 + .6 * skin)) + .1 * e ** 5));
      put(d, k, mix(rimc, bell, smooth(-.05, .45, v)), A * (.2 + .22 * skin + .6 * e ** 6 + .16 * clamp01(v) ** 3)); put(d, k, rimc, A * .6 * Math.exp(-(((v - .015) / .04) ** 2)));
      if (mv) { if (v > .06) { const lb = v * 9, rw = Math.round(lb), la = lon * 6.5 + (rw % 2) * .5, c0 = Math.round(la), id = rw * 17 + c0, wx = (la - c0 + .5 * (hs(id) - .5)) / 6.5 * r * Math.cos(lon) / cell, wy = (lb - rw + .5 * (hs(id + 7) - .5)) / 9 * h / cell; put(d, k, mark, A * .85 * clamp01(R * (.012 + .018 * hs(id + 3)) / cell + .8 - Math.hypot(wx, wy))); } }
      else { const wob = .1 * (nz(v * .22 + ph, Math.round(lon * 2.6) * .17) - .5) * 4, band = .5 + .5 * Math.cos((lon + .12 + wob * .3) * 14); put(d, k, mark, A * .62 * band ** 3 * smooth(-.02, .16, v) * smooth(1, .62, v) * (.45 + 1.1 * skin)); put(d, k, mark, A * .22 * smooth(.7, 1, v)); }
      const gx = X / (R * .5), gy = (v0 - .34) * h / (R * .24); { const lobe = .62 + .3 * Math.abs(Math.cos(1.5 * Math.atan2(gy, gx) + .4)), g = Math.hypot(gx, gy); put(d, k, mv ? [255, 90, 170] : [255, 150, 190], A * .55 * Math.exp(-(((g - lobe) / .17) ** 2))); put(d, k, WHITE, A * .2 * Math.exp(-g * g * 2)); }   // the four-leafed organs glowing through
      put(d, k, WHITE, A * .4 * Math.exp(-(((lon + .75) / .22) ** 2) - ((v - .66) / .14) ** 2));
    }
  }
  // Galactic jellyfish under a moving surface. Shafts of light sway down through the water and catch their domes;
  // each one's own light swells, runs down its arms and goes out again in its own time. Bubbles slip off them and rise.
  class JellyfishHero {
    static cell = 6; get code() { return { rain: .1, floor: 6 }; }
    init(W, H, cell, cols, rows) { noiseTable(); this.beam = new Float32Array(cols * rows); const land = W > H, M = land ? H : Math.min(H * .72, W * 1.25);
      this.J = (land ? [[.07, .8, 1, .5, .82], [.93, .56, 0, .42, .3], [.155, .4, 0, .62, .52], [.71, .88, 1, .55, .78], [.24, .3, 1, .4, .98], [.56, .66, 0, .4, .12], [.97, .1, 1, .5, .74], [.8, .2, 1, .92, 1.42], [.4, 0, 0, 1, .43]] : [[.86, .5, 0, .5, .2], [.12, .8, 1, .6, .7], [.3, .4, 0, .45, .95], [.74, .2, 1, .9, 1.4], [.45, 0, 0, 1, .44]]).map(([x, ph, k, a, y], i, L) => ({ x, i, ph: ph * 9 + i, kind: k ? 'mauve' : 'compass', a, y0: y, R: M * (land ? [.05, .062, .092, .075, .045, .055, .06, .23, .3] : [.06, .08, .07, .2, .27])[i], len: i === L.length - 1 ? 2.9 : 3.2, sp: [.6, .7, .85, .75, .55, .62, .66, 1, 1][i + 9 - L.length] }));
      this.J.forEach((j, i) => { j.o = (i * .382 + .1) % 1; j.T = 11 + (i * 5 % 7) * .8; }); }
    step() {}
    atmosphere() {}
    // how brightly this one glows: dark, a slow swell, a while alight, a slow fade
    lamp(j, t) { const q = (((t / j.T + j.o) % 1) + 1) % 1; return .07 + .93 * smooth(0, .16, q) * smooth(.66, .42, q); }
    at(j, t, W, H) { const span = H + j.R * (j.len * 1.15 + 1.5), y = H + j.R * 1.1 - ((((t * H * .024 * j.sp + (H * (1 - j.y0) + j.R * 1.1)) % span) + span) % span); return [W * j.x + Math.sin(t * .09 + j.ph) * j.R * .22, y + Math.cos(t * .8 + j.ph) * j.R * .035]; }
    light(F, W, H, t, cell) {
      const { d, cols, rows } = F, B = this.beam.fill(0), n = W > H ? 7 : 4, U = Math.max(W, H * .8) / 1500, s = t * 1.7;
      for (let i = 0; i < n; i++) {
        const top = W * (.06 + i / (n - 1) * .86) + (Math.sin(s * .05 + i * 1.1) * 50 + Math.sin(s * .08 + i * .7) * 25) * U, lean = (34 * Math.sin(s * .03 + i * .5) + (top - W * .5) * .16) * U, w0 = (15 + 5 * Math.sin(s * .07 + i * .9)) * U, w1 = (92 + 34 * Math.sin(s * .04 + i * 1.4) + i % 3 * 22) * U, D = H * (.92 + .12 * Math.sin(s * .036 + i * .8)), fl = clamp01(.55 + .3 * Math.sin(s * .5 + i * 2.3) + .2 * Math.sin(s * .23 + i * 1.7));
        for (let j = 0; j < rows && (j + .5) * cell < D; j++) { const q = (j + .5) * cell / D, c = top + lean * q, w = w0 + (w1 - w0) * q, a = (.2 + .8 * fl) * (1 - q) ** 1.2; for (let k = Math.max(0, Math.floor((c - w * 1.3) / cell)); k <= (c + w * 1.3) / cell && k < cols; k++) { const e = Math.abs((k + .5) * cell - c) / (w * 1.3); if (e < 1) B[j * cols + k] += a * ((1 - e * e) ** 2 * .55 + .45 * Math.max(0, 1 - e * 3.2)) * (.7 + .6 * nz(((k + .5) * cell - c) / w * .22 + i * .37, .4 + t * .01)); } }
      }
      const hi = [120, 206, 255], lo = [34, 96, 206]; for (let j = 0; j < rows; j++) { const y = (j + .5) * cell / H, c = mix(hi, lo, clamp01(y * 1.7)), sf = Math.exp(-y / .035), wash = .15 * Math.exp(-y / .16); for (let i = 0; i < cols; i++) { const k = j * cols + i, b = B[k]; let a = b * .5; if (wash > .006) a += wash * (.35 + 1.1 * nz(i * cell / 260 / U, y * 2.2 - t * .008)); if (sf > .02) { const n = 1 - Math.abs(nz(i * cell / 520 / U + t * .016, y * 5 + t * .03) * 2 - 1); a += sf * (.14 + .95 * n ** 5); } put(d, k * 3, c, a); } }
    }
    // a bubble: a thin bright skin, stronger where the light from above strikes it, and one small highlight
    bubble(F, x, y, r, c, a, cell) {
      const n = Math.max(8, Math.round(r / cell * 3.2)); let p = null; for (let k = 0; k <= n; k++) { const g = k / n * 6.2832, q = [x + Math.cos(g) * r, y + Math.sin(g) * r]; if (p) seg(F, p, q, cell * .62, c, a * (.42 + .5 * Math.max(0, -Math.sin(g - .4)))); p = q; }
      F.disc((x - r * .36) / cell - .5, (y - r * .4) / cell - .5, Math.max(.5, r * .15 / cell), WHITE, a * 1.1);
    }
    bubbles(F, j, W, H, t, cell) {
      const big = j.R > cell * 14, n = big ? 8 : 3, P = 15, hue = j.kind === 'mauve' ? [255, 150, 222] : [130, 220, 244], hs = q => { const s = Math.sin(q * 12.9898 + j.i * 41.3) * 43758.5; return s - Math.floor(s); };
      for (let k = 0; k < n; k++) {
        const g = t / P + k / n + hs(k) * .08, id = Math.floor(g), age = (g - id) * P, h = q => hs(k * 17 + id * 7.7 + q), [x0, y0] = this.at(j, t - age, W, H), r = big ? cell * (2.3 + 3.4 * h(1) ** 2) : cell * (1.8 + 1.3 * h(1) ** 2), side = h(2) * 2 - 1, y = y0 - j.R * .1 - H * (.034 + .014 * h(3)) * age - H * .0016 * age * age, x = x0 + side * j.R * 1.12 + Math.sin(age * 1.1 + h(4) * 6) * cell * (.8 + age * .18);
        if (y < -r || y > H + r) continue; const a = smooth(0, 1.2, age) * smooth(P, P * .72, age) * (.42 + .4 * this.lamp(j, t)) * (big ? 1 : .75); if (a > .02) this.bubble(F, x, y, r, mix(hue, [170, 226, 255], .45), a, cell);
      }
    }
    draw(F, W, H, p, t, cell) {
      this.light(F, W, H, t, cell);
      for (const j of this.J) { const [x, y] = this.at(j, t, W, H), on = this.lamp(j, t); if (on > .2) F.glow(x, y, j.R * 2.3, j.kind === 'mauve' ? [190, 60, 190] : [70, 90, 230], .13 * on * j.a); cosmic(F, { ...j, x, y, beam: this.beam, lamp: u => this.lamp(j, t - u * 1.5) }, t, cell); this.bubbles(F, j, W, H, t, cell); }
    }
  }

  // The beach at full scale: a tall fire, a big moon laying its path over the water, and surf that
  // glows where it breaks.
  class BonfireHero extends Bonfire {
    static cell = 6; get code() { return { rain: .6, floor: 7, pace: .55 }; }
    init(W, H, cell) { noiseTable(); super.init(W, H, cell); this.stars = this.stars.filter((_, i) => i % 5 < 3); this.stars.forEach(s => { s.m **= 1.5; }); }
    layout(W, H) { const land = W > H, M = Math.min(W, H); return { land, hy: H * .43, sy: H * .66, gy: H * .8, S: M * .2, fx: W * (land ? .29 : .5), fy: H * (land ? .87 : .89), fs: land ? Math.min(H * .235, W * .15) : Math.min(W * .23, H * .13), mx: W * (land ? .72 : .7), my: H * .17, mr: M * .088 }; }
    draw(F, W, H, p, t, cell) {
      const { hy, sy, mx, mr } = this.L, glow = mix(p.c1, [70, 230, 255], .45), silver = [226, 238, 255], { cols, rows, d } = F;
      // moonlight across the water: a broken column of glints, wide near the shore
      for (let j = Math.floor(hy / cell); j < sy / cell && j < rows; j++) {
        const u = clamp01(((j + .5) * cell - hy) / (sy - hy)), hw = mr * (.7 + 2.6 * u);
        for (let i = 0; i < cols; i++) { const x = (i + .5) * cell, q = (x - mx) / hw, n = nz(x / (240 + 500 * u) + t * .012, u * 3.2 - t * .05 + .1 * Math.sin(x * .01)), k = (j * cols + i) * 3; put(d, k, [22, 74, 130], .12 + .5 * Math.max(0, n - .5)); put(d, k, silver, Math.exp(-q * q) * Math.max(0, n - .34) * 2.6 * (1 - .35 * u)); }
      }
      // breakers lit from inside, rolling in one behind another
      for (let b = 0; b < 4; b++) {
        const u = (t * .055 + b / 4) % 1, y = hy + (sy + H * .03 - hy) * (.3 + .7 * u ** 1.3), a = Math.sin(Math.PI * Math.min(1, u * 1.04)) ** .8 * smooth(0, .7, u), h = H * .02 * u;
        for (let x = 0; x < W; x += 11) { const n = nz(x / 900 + b * .3, t * .02 + b * .21), yy = X => y + Math.sin(X * .008 + b * 2 + t * .2) * H * .008 * u, c = Math.max(0, n - .34) * 2.2; F.line(x, yy(x), x + 11, yy(x + 11), cell * (1 + 1.6 * u), mix(glow, ICE, .45 * c), a * c); if (c > .1) F.line(x, yy(x) + h, x + 11, yy(x + 11) + h, cell * 2 + h, glow, a * c * .24); }
      }
      // dry sand catching both lights; the wet strip below the surf holds the moon
      for (let j = Math.floor(sy / cell); j < rows; j++) for (let i = 0; i < cols; i++) { const x = (i + .5) * cell, y = (j + .5) * cell, v = (y - sy) / (H - sy), n = nz(x / 210, y / 60), k = (j * cols + i) * 3, wet = Math.exp(-v / .22), q = (x - mx) / (mr * (3 + 2.4 * v)); put(d, k, [92, 84, 128], .17 + .18 * n * n); put(d, k, silver, Math.exp(-q * q) * (wet * (.2 + .75 * nz(x / 420, y / 40 - t * .015) ** 2) + .1)); }
      super.draw(F, W, H, p, t, cell);
      sigil(F, mx, this.L.my, mr, t, silver, .5, { rings: [[1.5, .05, 0], [1.95, -.07, 4]], ticks: [60, 1.5, 1.62, .02], runes: [[24, 1.72, .03]] });
    }
    sky(F, W, H, p, t, cell, L) { return super.sky(F, W, H, { ...p, c1: [196, 210, 236] }, t, cell, L); }
    // a round length of timber, shaded from the fire: bark along the grain, char where it burns, live coals in the cracks
    timber(F, P, Q, r, t, o) {
      const { cols, rows, cell, d } = F, { L } = this, dx = Q[0] - P[0], dy = Q[1] - P[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, nx = -uy, ny = ux, sd = o.seed, f = o.cap || 0;
      for (let j = Math.max(0, Math.floor((Math.min(P[1], Q[1]) - r * 1.2) / cell)); j <= (Math.max(P[1], Q[1]) + r * 1.2) / cell && j < rows; j++) for (let i = Math.max(0, Math.floor((Math.min(P[0], Q[0]) - r * 1.2) / cell)); i <= (Math.max(P[0], Q[0]) + r * 1.2) / cell && i < cols; i++) {
        const x = (i + .5) * cell - P[0], y = (j + .5) * cell - P[1], a = x * ux + y * uy, b = x * nx + y * ny, u = a / len; if (Math.abs(b) > r * 1.25 || a < -r || a > len) continue; const rr = r * (1 - .12 * u + .1 * (nz(u * .5 + sd, .3) - .5)), v = b / rr, k = (j * cols + i) * 3, e = f ? Math.hypot(a / (rr * f), v) : 9;
        if (e < 1) {   // the sawn end: pale wood, growth rings, a dark heart and a drying crack
          const ring = .5 + .5 * Math.sin(e * 17 + 2 * nz(Math.atan2(v, a) / 6.28, sd)), crack = Math.abs(v + a / rr * .5) < .1 && e < .75 ? .25 : 1; d[k] = d[k + 1] = d[k + 2] = 0; put(d, k, [255, 214, 168], (.16 + .6 * ring) * crack * o.lit * (e > .86 ? .35 : 1)); continue;
        }
        if (u < 0 || u > 1 || Math.abs(v) > 1.17) continue; if (Math.abs(v) > 1) { d[k] *= .12; d[k + 1] *= .12; d[k + 2] *= .12; continue; } const z = Math.sqrt(1 - v * v), lx = L.fx - (x + P[0]), ly = L.fy - L.fs * .55 - (y + P[1]), ll = Math.hypot(lx, ly) || 1, face = clamp01((nx * v * lx + ny * v * ly) / ll * .85 + z * .5), near = 1 / (1 + (ll / (L.fs * 1.5)) ** 2), g = nz(a / 420 + sd, Math.asin(v) * .11 + sd * 3), fis = smooth(.5, .36, g), hot = Math.exp(-(((u - o.at) / .24) ** 2)) * o.hot, live = hot * smooth(.46, .6, nz(a / 300 - sd, Math.asin(v) * .16 + t * .012)) * (.7 + .3 * Math.sin(t * 2.3 + a * .05));
        const up = clamp01((nx * v * lx + ny * v * ly) / ll), th = v * Math.sign(ny || 1), line = smooth(.3, .75, Math.sin(Math.asin(v) * 9 + 5 * nz(a / 900 + sd, sd))); d[k] = d[k + 1] = d[k + 2] = 0;
        put(d, k, [176, 100, 62], (.2 + .62 * z ** 1.3 * (.5 + g)) * (.32 + .68 * line) * (1 - .55 * clamp01(hot)) * o.lit); put(d, k, [255, 176, 96], 1.3 * up ** 4 * near * o.lit); put(d, k, mix([255, 70, 24], [255, 200, 100], live), .95 * live ** 3 * line);
      }
    }
    // a beach cobble: a lumpy ball lit on the side that faces the fire
    cobble(F, x0, y0, r, s, flick) {
      const { cols, rows, cell, d } = F, { L } = this; for (let j = Math.max(0, Math.floor((y0 - r) / cell)); j <= (y0 + r) / cell && j < rows; j++) for (let i = Math.max(0, Math.floor((x0 - r * 1.4) / cell)); i <= (x0 + r * 1.4) / cell && i < cols; i++) {
        const x = ((i + .5) * cell - x0) / (r * 1.25), y = ((j + .5) * cell - y0) / (r * .82), e = x * x + y * y, lim = .8 + .4 * nz(Math.atan2(y, x) / 6.28 + s, s); if (e > lim) continue; const z = Math.sqrt(Math.max(0, 1 - e / lim)), lx = L.fx - x0, ly = L.fy - L.fs * .5 - y0, l = Math.hypot(lx, ly) || 1, k = (j * cols + i) * 3, f = clamp01((x * lx + y * ly) / l + .25 * z); d[k] = d[k + 1] = d[k + 2] = 0; put(d, k, [150, 146, 196], .2 + .2 * nz(x * .3 + s, y * .3)); put(d, k, [255, 160, 90], .6 * f ** 4 * flick); }
    }
    flames(F, t, size, amt, col) {
      const { fx, fy, fs } = this.L, { cols, rows, cell, d } = F, K = Array.from({ length: 11 }, (_, k) => { const c = (k - 5) / 5; return [c * .74 + .05 * Math.sin(k * 5), 1 / (size * (.55 + 2.5 * (1 - Math.abs(c) ** 1.3)) * (.5 + .85 * nz(k * .19 + .05, t * .13 + k * .31))), k * 1.9 - t * 3.3]; });
      const S = new Float32Array(33); let Y = 0;
      for (let j = Math.max(0, Math.floor((fy - 3.7 * fs * size) / cell)); j <= (fy - fs * .02) / cell && j < rows; j++) for (let i = Math.max(0, Math.floor((fx - fs * 1.3) / cell)); i <= (fx + fs * 1.3) / cell && i < cols; i++) {
        const x = ((i + .5) * cell - fx) / fs; if (i === Math.max(0, Math.floor((fx - fs * 1.3) / cell))) { Y = (fy - fs * .1 - (j + .5) * cell) / fs; for (let k = 0; k < 11; k++) { const [bx, ih, ph] = K[k], v = Y * ih, vv = Math.max(0, v); if (v < -.15 || v > 1) { S[k * 3 + 1] = 0; continue; } S[k * 3] = bx * (1 - .5 * vv) + vv * (.1 + .2 * vv) * Math.sin(v * 5 + ph); S[k * 3 + 1] = 1 / Math.max(.02, .27 * (1 - vv) ** .8 * (1 + .35 * Math.sin(Math.PI * vv))); S[k * 3 + 2] = 1.05 - .5 * vv; } }
        const y = Y; let h = 0; for (let k = 0; k < 33; k += 3) { if (!S[k + 1]) continue; const e = 1 - Math.abs(x - S[k]) * S[k + 1]; if (e > 0) h = Math.max(h, e ** .55 * S[k + 2]) + .12 * e; }
        if (h > .02) { const st = nz(x * .6 + .5, y * .2 - t * .45); put(d, (j * cols + i) * 3, col(clamp01(h * .95 - .13 * y + (st - .5) * .9)), Math.min(1.3, h * (.3 + 1.4 * st)) * amt); }
      }
    }
    drawFire(F, H, p, t, cell, L, flick) {
      const { fx, fy, fs } = L, { cols, rows, d } = F, col = this.col || (this.col = ramp([[0, [120, 24, 70]], [.22, [206, 60, 70]], [.45, [244, 120, 30]], [.7, [255, 190, 70]], [1, [255, 246, 214]]]));
      // light on the ground gathers along the ripples in the sand and the lines of the swell; between them it is dark
      { const { hy, sy } = L; for (let j = Math.floor(hy / cell); j < rows; j++) { const y = (j + .5) * cell, wet = y < sy, v = clamp01((y - sy) / (rows * cell - sy)), sc = wet ? 1 : 22 - 13 * v; for (let i = 0; i < cols; i++) { const x = (i + .5) * cell, k = (j * cols + i) * 3, w = wet ? smooth(.42, .62, nz(x / 1500 + t * .004, y / 130 - t * .01)) : smooth(.25, .8, Math.sin(y / cell * (1.45 - .45 * v) + 3.2 * nz(x / 2600, y / 2600) + .9 * Math.sin(x / 170 + y / 90))), m = wet ? .25 + .75 * w : .42 + .7 * w; d[k] *= m; d[k + 1] *= m; d[k + 2] *= m; } } }
      F.glow(fx, fy, fs * 5.5, [255, 130, 50], .035 * flick); F.glow(fx, fy - fs, fs * 2.4, [255, 130, 50], .05 * flick);
      const X = (x, y) => [fx + x * fs, fy - y * fs], T = (x0, y0, x1, y1, r, at, hot, cap, seed, lit = 1) => this.timber(F, X(x0, y0), X(x1, y1), r * fs, t, { at, hot, cap, seed, lit: lit * flick }), ring = Array.from({ length: 15 }, (_, k) => { const a = k / 15 * 6.283 + .2 + .12 * Math.sin(k * 7), q = 1 + .07 * Math.sin(k * 3.7); return [Math.cos(a) * 1.42 * q, -Math.sin(a) * .36 * q, .13 + .05 * Math.sin(k * 5.3), k * .137]; });
      for (const [x, y, q, s] of ring) if (y > .02) this.cobble(F, ...X(x, y), q * fs * .9, s, flick);
      // the bed of coals, and shadows running out from the ring
      for (let j = Math.floor((fy - fs * .3) / cell); j <= (fy + fs * .3) / cell && j < rows; j++) for (let i = Math.max(0, Math.floor((fx - fs * 1.15) / cell)); i <= (fx + fs * 1.15) / cell && i < cols; i++) { const x = ((i + .5) * cell - fx) / fs / 1.12, y = ((j + .5) * cell - fy) / fs / .27, e = x * x + y * y; if (e > 1) continue; const n = nz(x * .9 + 3, y * .35 + t * .008), k = (j * cols + i) * 3; d[k] *= .2; d[k + 1] *= .2; d[k + 2] *= .2; put(d, k, mix([200, 40, 20], [255, 190, 80], clamp01(n * 1.6 - .5)), (1 - e) * (.2 + 1.5 * smooth(.42, .62, n)) * flick); }
      // laid the way people do it: a few heavy logs pushed in from the edge, one thinner one fallen against them. The fire burns behind and over the near timber
      T(-1.02, .4, .4, .84, .14, .8, .5, .4, .11); T(.72, .42, .02, 1.5, .09, .6, .4, 0, .47);
      this.flames(F, t, 1, flick, col);
      T(1.32, .2, -.12, .7, .175, .85, .7, .42, .83); T(-1.3, .0, .98, .1, .22, .52, .8, .36, .37);
      this.flames(F, t + 40, .2, .22 * flick, col);
      for (const [x, y, q, s] of ring) if (y <= .02) this.cobble(F, ...X(x * 1.06, y - .1), q * fs * .8, s, flick);
      if (L.land) T(2.3, -.06, 4.1, .08, .2, 0, 0, .42, .19, 1.2);
      for (const s of this.sparks) { const a = 1 - s.life / s.max; F.glow(fx + (s.x - fx) * 1.7, fy + (s.y - fy) * 1.9, cell * 1.4, mix(p.c3, WHITE, .35 * a), 1.1 * a); }
    }
  }

  // A pulse runs along the main cord, up a branch to each mushroom, and wakes it. Three real kinds, seen from
  // just below the cap so the gills show: fly agaric (warts, skirt, ringed bulb), a bell-capped mycena (fine
  // grooves, thin stem) and a parasol-brown cap with a pale rim.
  class MyceliumWaking {
    static cell = 6; get code() { return { rain: .12, floor: 11, up: true }; }
    static glows = [[92, 112, 255], [168, 92, 255], [255, 96, 214], [128, 84, 255], [66, 206, 255], [120, 100, 255], [214, 96, 255], [84, 160, 255]];
    init(W, H, cell, cols, rows) {
      noiseTable(); this.W = W; const land = W > H, gy = H * (land ? .64 : .62), gr = this.gr = x => gy + H * .03 * Math.sin(x / W * 5.2 + .8) + H * .008 * Math.sin(x / W * 17), M = Math.min(W, H);
      // [across, height, cap half-width, kind, lean]: they line both edges of the path, young ones at their feet
      this.caps = (land ? [[.055, .22, .062, 1, -.06], [.125, .31, .078, 1, .05], [.235, .42, .165, 0, -.04], [.335, .14, .062, 0, .08], [.665, .13, .062, 2, -.08], [.735, .26, .112, 2, .05], [.855, .47, .175, 0, .035], [.95, .3, .076, 1, .05]] : [[.12, .22, .09, 1, -.05], [.27, .36, .19, 0, -.03], [.72, .13, .08, 0, .08], [.84, .28, .15, 2, .04]])
        .map(([x, h, w, k, lean], i) => ({ x: x * W, y: gr(x * W) + cell, h: h * H * (land ? 1 : .8), w: w * M, k, lean, i, d: 0, on: 0, ph: i * 1.7 }));
      this.wood(W, H, cell, cols, rows, land);
      const n = cols * rows, A = this.A = new Float32Array(n), G = this.G = new Float32Array(n), D = this.D = new Float32Array(n).fill(1e9), sl = cell * .9;
      const ink = (x, y, u, v, w, a, g, s) => { const r = Math.max(.5, w / cell / 2), x0 = x / cell - .5, y0 = y / cell - .5, x1 = u / cell - .5, y1 = v / cell - .5, L = (x1 - x0) ** 2 + (y1 - y0) ** 2 || 1; for (let j = Math.max(0, Math.floor(Math.min(y0, y1) - r - 1)); j <= Math.max(y0, y1) + r + 1 && j < rows; j++) for (let i = Math.max(0, Math.floor(Math.min(x0, x1) - r - 1)); i <= Math.max(x0, x1) + r + 1 && i < cols; i++) { const q = clamp01(((i - x0) * (x1 - x0) + (j - y0) * (y1 - y0)) / L), c = a * clamp01(r + .5 - Math.hypot(i - x0 - q * (x1 - x0), j - y0 - q * (y1 - y0))), k = j * cols + i; if (c > A[k]) { A[k] = c; G[k] = g; D[k] = s; } } };
      // Mycelium as it grows: from the foot of every stem a fan of strands spreads through the soil, each forking at narrow
      // angles into finer and finer threads that wander, steer into open soil and fuse with any thread they meet. A few
      // irregular cords run from one mushroom to the next, so the light can travel between them.
      const own = new Int32Array(n), oc = (x, y) => { const i = Math.floor(x / cell), j = Math.floor(y / cell); return i < 0 || j < 0 || i >= cols || j >= rows ? 0 : own[j * cols + i]; }, mark = (x, y, id) => { const i = Math.floor(x / cell), j = Math.floor(y / cell); if (i >= 0 && j >= 0 && i < cols && j < rows && !own[j * cols + i]) own[j * cols + i] = id; };
      let s = 0, tips = [], ids = 1, side = 1; const tip = (x, y, a, z, g, l) => tips.push({ x, y, a, b: rnd(-.012, .012), s: z, g, l, p: 1, id: ++ids, n: 0, f: rnd(18, 46), o: (side = -side) });
      const feet = [{ x: -40, y: gr(0) + H * .1 }, ...this.caps, { x: W + 40, y: gr(W) + H * .12 }]; let e = 0;
      for (let k = 1; k < feet.length; k++) { const a = feet[k - 1], b = feet[k], dip = H * rnd(.07, .17), sd = Math.random(), N = Math.max(12, Math.ceil(Math.abs(b.x - a.x) / sl)); let q = [a.x, a.y], hop = rnd(20, 50); for (let u = 1; u <= N; u++) { const v = u / N, z = [a.x + (b.x - a.x) * v, a.y + (b.y - a.y) * v + dip * Math.sin(Math.PI * v) ** .7 + H * .07 * (nz(v * .5 + sd, sd) - .5) * Math.sin(Math.PI * v)], ds = Math.hypot(z[0] - q[0], z[1] - q[1]); e += ds; ink(q[0], q[1], z[0], z[1], cell * (1.25 + .6 * Math.abs(v - .5)), .95, .3, e); mark(z[0], z[1], 1); if ((hop -= ds) < 0) { hop = rnd(40, 90); tip(z[0], z[1], Math.atan2(z[1] - q[1], z[0] - q[0]) + side * rnd(.35, .9), e, 1.6, H * rnd(.12, .3)); } q = z; } if (b.h) b.d = e; }
      s = e; for (const m of this.caps) { const c = Math.max(3, Math.min(6, Math.round(m.w / cell * .24))); for (let k = 0; k < c; k++) tip(m.x + (k / (c - 1) - .5) * m.w * .34, m.y + cell, Math.PI * (.95 - .9 * (k + rnd(.2, .8)) / c), m.d, .5, H * rnd(.3, .5) * (.75 + m.w / M * 2.4)); }
      for (let all = 0; tips.length && all < 26000;) { const next = []; for (const q of tips) {
        all++; q.b = q.b * .94 + rnd(-.016, .016); let best = q.a + q.b; const clear = a => { for (let k = 2; k <= 7; k++) { const o = oc(q.x + Math.cos(a) * cell * k, q.y + Math.sin(a) * cell * k); if (o && o !== q.id && !(o === q.p && q.n < 12)) return k; } return 9; };
        let near = clear(best); if (near < 9) for (const o of [.2, -.2, .38, -.38]) { const c = clear(q.a + o); if (c > near) { near = c; best = q.a + o; } } q.a = best;
        let u = q.x + Math.cos(q.a) * sl, v = q.y + Math.sin(q.a) * sl; if (v < gr(u) + cell * 1.6) { q.a += Math.cos(q.a) > 0 ? .25 : -.25; v = Math.max(v, gr(u) + cell * 1.6); } if (v > H + 9 || u < -9 || u > W + 9) continue;
        const w = Math.max(.7, 1.5 - .4 * q.g), al = Math.max(.3, .98 - .13 * q.g) * Math.min(1, .4 + q.l / 80), hit = near <= 2 && q.n > 5; if (hit) { u += Math.cos(q.a) * cell; v += Math.sin(q.a) * cell; } ink(q.x, q.y, u, v, cell * w, al, Math.min(3, q.g * .7), q.s); mark(u, v, q.id); q.x = u; q.y = v; q.s += sl; q.l -= sl; q.n++; q.g += .004; if (hit || q.l < 0) continue;
        if ((q.f -= sl) < 0 && q.g < 6) { q.f = rnd(34, 84); q.o = -q.o; const a = q.a + q.o * rnd(.32, .75); q.a -= q.o * .12; if (!oc(u + Math.cos(a) * cell * 7, v + Math.sin(a) * cell * 7) && !oc(u + Math.cos(a) * cell * 4, v + Math.sin(a) * cell * 4)) next.push({ x: u, y: v, a, b: -q.o * .008, s: q.s, g: q.g + .9, l: q.l * .75 + 26, p: q.id, id: ++ids, n: 0, f: rnd(30, 70), o: -q.o }); }
        next.push(q); s = Math.max(s, q.s); } tips = next; }
      // the light each strand gives off into the soil around it, and the colour it carries
      let g0 = new Float32Array(n); for (let k = 0; k < n; k++) g0[k] = A[k] * Math.max(0, 1 - G[k] * .3); for (const [dx, dy] of [[1, 0], [0, 1], [1, 0], [0, 1]]) { const o = new Float32Array(n); for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { let a = 0; for (let k = -2; k <= 2; k++) { const x = i + k * dx, y = j + k * dy; if (x >= 0 && y >= 0 && x < cols && y < rows) a += g0[y * cols + x]; } o[j * cols + i] = a / 5; } g0 = o; } this.halo = g0;
      this.h1 = new Uint8Array(n); this.h2 = new Uint8Array(n); this.hw = new Float32Array(n); for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const x = (i + .5) * cell, y = (j + .5) * cell; let a = 0, b = 0, p = 0, q = 0; for (const m of this.caps) { const w = 1 / (((x - m.x) ** 2 + (y - m.y) ** 2) / (m.w * m.w) + .15) ** 1.6; if (w > a) { b = a; q = p; a = w; p = m.i; } else if (w > b) { b = w; q = m.i; } } const k = j * cols + i; this.h1[k] = p; this.h2[k] = q; this.hw[k] = b / (a + b); }
      this.len = s; this.per = Math.max(W * .95, 700); this.v = this.per / 9; this.sp = [];
    }
    // the wood at night, painted once: mist behind, trunks nearer and darker, and a path winding in between them
    wood(W, H, cell, cols, rows, land) {
      const B = this.wd = new Float32Array(cols * rows * 3), hy = this.gr(W / 2) - H * (land ? .25 : .2), vx = W * .52, mistc = [70, 150, 170], set = (k, c, a) => { B[k] = c[0] * a; B[k + 1] = c[1] * a; B[k + 2] = c[2] * a; };
      const bend = W * (land ? .13 : .2), mid = s => vx - W * .02 + (s < 1 ? bend * Math.sin((1 / (s + .2) - .833) * 1.7) * s ** .8 : -bend * 1.18 * (1 - Math.exp(-(s - 1) * 1.2)) / 1.2), half = s => W * ((land ? .092 : .15) * s + .007), pm = this.pm = new Float32Array(cols * rows), gapw = W * (land ? .062 : .11), open = x => Math.exp(-(((x - mid(0)) / gapw) ** 2)), mist = (x, y) => Math.exp(-(((x - mid(0)) / (gapw * 1.25)) ** 2) - ((y - hy + H * .05) / (H * .3)) ** 2); this.path = { hy, mid, half };
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const x = (i + .5) * cell, y = (j + .5) * cell, k = (j * cols + i) * 3, g = this.gr(x); if (y < hy) { // moonlit mist in the clearing; everywhere else the wood is closed, leaf behind leaf
          const m = mist(x, y), lf = smooth(.4, .68, nz(x / 170, y / 120)) * (.6 + .4 * nz(x / 45, y / 40)); set(k, mix([44, 74, 120], mistc, m), .62 * m + (1 - open(x)) * (.13 + .15 * lf)); continue; }
        const s = (y - hy) / (g - hy), q = (x - mid(s)) / half(s), z = 1 / (s + .12), n = nz(q * .11, z * .33), e = Math.abs(q), near = Math.max(0, s - 1), sf = Math.min(1, s); pm[j * cols + i] = clamp01((1 - e) * half(s) / (cell * 2)); if (s > 1 && e >= 1) continue; if (e < 1) { const st = smooth(.52, .6, nz(q * .19 + .3, z * .62)); const rut = Math.exp(-(((e - .5) / .13) ** 2)); set(k, mix([84, 92, 150], [170, 166, 224], sf), ((.13 + .11 * sf) * (.5 + .9 * n) + .24 * st * sf - .07 * rut * sf) / (1 + near * .5) + .26 * Math.exp(-(1 - e) * half(s) / (cell * 1.6)) * (.5 + n)); } else set(k, mix([50, 120, 116], [48, 104, 112], s), .4 * mist(x, hy) * Math.exp(-(y - hy) / (H * .035)) + (.17 + .16 * nz(x / 210 * z * .4, z * .5) + .2 * Math.max(0, 1 - (e - 1) * half(s) / (W * .035)) * s)); }
      // trunks, far to near: each hides what is behind it and catches the mist on the side that faces the path
      const T = []; for (const [s, n, w, tone] of (land ? [[.02, 84, .0042, .27], [.07, 52, .0068, .22], [.16, 30, .0105, .16], [.32, 15, .018, .1], [.62, 6, .031, .04]] : [[.02, 40, .0046, .27], [.07, 26, .0072, .22], [.16, 15, .011, .16], [.32, 8, .018, .1], [.62, 4, .03, .04]])) for (let i = 0; i < n; i++) { const x = W * (i + .5 + rnd(-.3, .3)) / n; if (Math.abs(x - mid(s)) < half(s) + W * w * 1.6 + gapw * (.95 - .55 * Math.min(1, s * 2)) * rnd(.85, 1.15)) continue; T.push({ x, s, w: (land ? W : W * 1.7) * w * rnd(.8, 1.2), tone, ln: rnd(-.03, .03), sd: Math.random() }); }
      for (const q of T) { const by = hy + (this.gr(q.x) - hy) * q.s, side = q.x < vx ? 1 : -1; for (let j = 0; j < by / cell && j < rows; j++) { const y = (j + .5) * cell, up = by - y, cx = q.x + up * q.ln + q.w * .5 * (nz(up / 900, q.sd) - .5) * 2, r = q.w * (1 - .3 * up / H + 1.1 * Math.exp(-up / (q.w * 1.5))); for (let i = Math.max(0, Math.floor((cx - r) / cell)); i <= (cx + r) / cell && i < cols; i++) { const u = ((i + .5) * cell - cx) / r; if (Math.abs(u) > 1) continue; const lit = clamp01(1 - (1 - u * side) * r / (cell * 1.5)), bark = q.w > cell * 2.5 ? smooth(.52, .62, nz(u * .22 + q.sd, up / 700)) : 0; set((j * cols + i) * 3, mix(mix([88, 92, 176], [66, 124, 158], q.sd), mistc, .75 * open(cx) ** .3), (q.tone * .5 + .17) * (.7 + .5 * nz(u * .3 + q.sd, up / 420)) + .16 * bark * (.4 + .6 * clamp01(u * side * .5 + .5)) + lit * (.2 + .45 * Math.exp(-Math.abs(cx - mid(0)) / (gapw * 2.6)))); } } }
      // boughs meeting overhead
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const x = (i + .5) * cell, y = (j + .5) * cell, edge = H * (.1 + .13 * (1 - open(x)) + .09 * Math.abs((x - vx) / W * 2) ** 1.4 + .16 * (nz(x / 520, .37) - .5) + .07 * (nz(x / 130, .81) - .5)); if (y > edge) continue; const n = nz(x / 330, y / 230), lip = clamp01(1 - (edge - y) / (cell * 2)); set((j * cols + i) * 3, mix([54, 104, 128], [58, 134, 108], nz(x / 260, y / 180 + .4)), .1 + .22 * smooth(.38, .7, n) * smooth(0, H * .06, y + H * .02) + .2 * lip * (.3 + mist(x, y))); }
      // ferns by the path
      const fern = (x, y, r) => { for (let k = 0; k < 7; k++) { const a = -1.57 + (k - 3) * .4, P = []; for (let q = 0; q <= 14; q++) { const u = q / 14; P.push([x + Math.cos(a) * r * u, y + Math.sin(a) * r * u + r * .42 * u * u * Math.abs(Math.cos(a))]); } for (let q = 1; q < P.length; q++) { const u = q / 14, l = r * .17 * Math.sin(Math.PI * Math.min(1, u * .9 + .12)), an = Math.atan2(P[q][1] - P[q - 1][1], P[q][0] - P[q - 1][0]); this.bgl(B, cols, rows, cell, P[q - 1], P[q], [84, 176, 176], .46); if (q % 2) for (const o of [-1, 1]) this.bgl(B, cols, rows, cell, P[q], [P[q][0] + Math.cos(an + o * 1.05) * l, P[q][1] + Math.sin(an + o * 1.05) * l], [70, 146, 160], .38); } } };
      for (const [x, r] of land ? [[.02, .13], [.4, .075], [.605, .08], [.79, .11], [.995, .12]] : [[.02, .1], [.6, .06], [.98, .09]]) fern(x * W, this.gr(x * W), r * H);
    }
    bgl(B, cols, rows, cell, p, q, c, a) { const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / (cell * .6))); for (let k = 0; k <= n; k++) { const i = Math.floor((p[0] + (q[0] - p[0]) * k / n) / cell), j = Math.floor((p[1] + (q[1] - p[1]) * k / n) / cell); if (i < 0 || j < 0 || i >= cols || j >= rows) continue; const o = (j * cols + i) * 3; for (let e = 0; e < 3; e++) B[o + e] = Math.max(B[o + e], c[e] * a); } }
    glow(s, t) { let b = 0; const w = (t * this.v) % this.per; for (let k = -1; k < 5; k++) { const u = w + k * this.per - s; b += u > 0 ? Math.exp(-u / (this.per * .13)) : Math.exp(-u * u / 700); } return Math.min(1.2, b); }
    step(dt, t) {
      for (const m of this.caps) { const g = this.glow(m.d, t); m.on += ((g > .3 ? 1 : 0) - m.on) * Math.min(1, dt * (g > .3 ? 3.2 : .1)); if (m.on > .6 && m.w > 60 && this.sp.length < 26 && Math.random() < dt * .9) this.sp.push({ x: m.x + m.lean * m.h + rnd(-.7, .7) * m.w, y: m.y - m.h * .93, vy: rnd(7, 15), l: 0, m: rnd(4, 7), ph: rnd(0, 6.28), c: mix(m.c || WHITE, WHITE, .35) }); }
      for (const s of this.sp) { s.l += dt; s.y += (s.l < 1.2 ? 1 : -1) * s.vy * dt; s.x += Math.sin(t * .9 + s.ph) * 9 * dt; } this.sp = this.sp.filter(s => s.l < s.m);
    }
    atmosphere() {}
    draw(F, W, H, p, t, cell) {
      const { cols, rows, d } = F, { A, G, D } = this, gold = [214, 190, 255], c1 = [150, 130, 255], h1 = this.h1, h2 = this.h2, hw = this.hw, pm = this.pm, G8 = MyceliumWaking.glows, halo = this.halo, soil = [44, 34, 84], lut = this.lut || (this.lut = new Float32Array(1025)), far = this.len * 1.4; for (let i = 0; i <= 1024; i++) lut[i] = this.glow(i / 1024 * far, t);
      // each mushroom drifts slowly from one colour to the next, and breathes
      for (const m of this.caps) { const q = m.i * 3 + t * .07, a = Math.floor(q); m.c = mix(G8[a % 8], G8[(a + 1) % 8], smooth(.25, 1, q - a)); m.lit = .5 + .12 * Math.sin(t * .6 + m.ph) + .5 * m.on; } const col = this.caps.map(m => m.c);
      for (let i = 0; i < cols; i++) { const x = (i + .5) * cell, g = this.gr(x); for (let j = 0; j < rows; j++) {
        const y = (j + .5) * cell, k = j * cols + i, o = k * 3; if (y < g) { const b = this.wd, f = .85 + .3 * nz(x / 1400 + t * .004, y / 900); d[o] += b[o] * f; d[o + 1] += b[o + 1] * f; d[o + 2] += b[o + 2] * f; continue; }
        const pa = pm[k], th = 1 - .62 * pa; if (pa) { const b = this.wd; d[o] += b[o]; d[o + 1] += b[o + 1]; d[o + 2] += b[o + 2]; } put(d, o, soil, .34 * (1 - pa) * Math.exp(-(y - g) / (H * .05))); const hc = mix(col[h1[k]], col[h2[k]], hw[k]); if (halo[k] > .05 && !A[k]) put(d, o, hc, Math.min(.07, halo[k] * .16) * th); if (!A[k]) continue; const q = lut[Math.min(1024, (D[k] / far * 1024) | 0)], z = 1 - G[k] / 3; put(d, o, mix(mix(hc, [104, 84, 236], .35 * (1 - z)), WHITE, .42 * z), th * A[k] * (.66 + .5 * q)); put(d, o, mix(hc, WHITE, .5), th * A[k] * q * .9); } }
      let gp = null; for (let x = 0; x <= W + cell; x += cell * 2) { const q = [x, this.gr(x)]; if (gp && !pm[Math.min(rows - 1, Math.floor(q[1] / cell) + 1) * cols + Math.min(cols - 1, Math.floor(x / cell))]) seg(F, gp, q, cell, mix(c1, [160, 200, 220], .3), .5); gp = q; }
      for (const m of [...this.caps].sort((a, b) => a.w - b.w)) this.shroom(F, m, t, cell);
      for (const s of this.sp) F.glow(s.x, s.y, cell * 1.2, s.c || gold, .7 * Math.sin(Math.PI * s.l / s.m));
    }
    shroom(F, m, t, cell) {
      const { x, y, h, w, k, on } = m, { cols, rows, d } = F, lean = m.lean + .006 * Math.sin(t * .5 + m.ph), tx = x + lean * h, hash = q => { const s = Math.sin(q * 12.9898 + m.i * 78.2) * 43758.5; return s - Math.floor(s); };
      const K = [{ cap: [238, 234, 255], deep: [92, 66, 196], stem: [232, 228, 250], gill: [206, 184, 255], ch: .74, sq: .2, r: .115, pw: 2.3 }, { cap: [150, 118, 255], deep: [58, 36, 160], stem: [214, 208, 246], gill: [200, 236, 255], ch: 1.25, sq: .17, r: .062, pw: 1.5 }, { cap: [226, 214, 255], deep: [70, 44, 176], stem: [226, 218, 248], gill: [236, 196, 255], ch: .5, sq: .24, r: .12, pw: 2.7 }][k], ch = w * K.ch, ry = w * K.sq, by = y - h + ch * .5, A = .62 + .5 * on, lum = m.c, lit = m.lit, over = (o, a) => { d[o] *= 1 - a; d[o + 1] *= 1 - a; d[o + 2] *= 1 - a; };
      F.glow(tx, by, w * 1.75, lum, .085 * lit); F.glow(tx, by + ry * 1.6, w * .95, lum, .16 * lit); F.glow(x, y - cell * 2, w * .8, lum, .12 * lit); F.shade([x - w * .3, y - cell], [x + w * .3, y - cell], w * .16, w * .16, .5);
      const jc = q => Math.max(0, Math.min(rows, q)), ic = q => Math.max(0, Math.min(cols - 1, q));
      // the cap: a dome above the near rim, and inside the rim the gills, fanning out from the stem
      for (let j = jc(Math.floor((by - ch * 1.02) / cell)); j < jc(Math.ceil((by + ry) / cell) + 1); j++) for (let i = ic(Math.floor((tx - w) / cell)); i <= ic(Math.ceil((tx + w) / cell)); i++) {
        const u = ((i + .5) * cell - tx) / w, dy = (j + .5) * cell - by, o = (j * cols + i) * 3, ey = dy / ry, rho = Math.hypot(u, ey);
        if (rho < 1) { over(o, 1); const th = Math.atan2(ey, u), n = Math.max(22, Math.min(64, Math.round(w / cell * 1.7))), fan = .5 + .5 * Math.cos(th * n), half = rho > .62 ? .5 + .5 * Math.cos(th * n + Math.PI) : 0, lip = smooth(.9, .98, rho), sh = .32 + .5 * rho; put(d, o, mix(K.gill, lum, .5 * on), A * ((.1 + .8 * fan ** 2 + .3 * half ** 4) * sh * (.7 + .5 * lit) * (1 - lip) + .8 * lip)); put(d, o, lum, lit * ((.35 + .4 * fan) * (1.15 - .6 * rho) + .3 * lip)); continue; }
        if (dy > 0) continue; const v = -dy / ch, wm = v < 1 ? (1 - v ** K.pw) ** (k === 1 ? .8 : .5) : 0, cov = clamp01((wm - Math.abs(u)) * w / cell + .5); if (cov <= 0) continue; over(o, cov);
        const q = Math.max(-1, Math.min(1, u / (wm || 1))), lon = Math.asin(q), z = Math.cos(lon), lamb = clamp01(.28 + .62 * z * (.4 + .6 * v) - .42 * q), vr = v - K.sq / K.ch * Math.sqrt(Math.max(0, 1 - u * u)); let c = mix(mix(K.deep, lum, .3), K.cap, clamp01(lamb * 1.5)), a = .3 + .62 * lamb;
        if (k === 1) a *= .55 + .6 * (.5 + .5 * Math.cos(lon * 15)) ** 1.5 * smooth(.95, .3, v) + .45 * smooth(.6, .95, v); if (k === 2) { a *= 1 + .5 * smooth(.45, .95, v); c = mix(c, [112, 74, 230], .55 * smooth(.16, .02, vr)); }
        put(d, o, c, cov * A * a); put(d, o, lum, cov * lit * (.2 + .62 * Math.exp(-(q * q * 1.5 + ((v - .22) / .5) ** 2)))); // light inside the flesh, strongest above the gills
         put(d, o, lum, cov * (.1 + on * .5) * Math.exp(-vr / .16)); put(d, o, WHITE, cov * A * .5 * Math.exp(-(((lon + .62) / .2) ** 2) - ((v - .68) / .1) ** 2));
        if (k === 0 && vr > .02) { const R = 6, lb = v * R; for (let e = Math.floor(lb) - 1; e <= lb + 1; e++) { const la = lon * 3.1 + (e & 1) * .5, f = Math.round(la), id = e * 31 + f * 7, hv = (e + .5 + .5 * (hash(id) - .5)) / R, hl = (f - (e & 1) * .5 + .45 * (hash(id + 3) - .5)) / 3.1, sz = w * (.045 + .04 * hash(id + 5)) * (.65 + .35 * z), D2 = Math.hypot((lon - hl) * wm * w * z, (v - hv) * ch * 1.25), b = clamp01((sz - D2) / cell + .5); if (b > 0) { over(o, b); put(d, o, mix([112, 66, 232], lum, .35 * on), b * A * (.7 + .6 * lamb)); } } }
      }
      // the stem: round, fibrous, thicker at the foot; the agaric wears a skirt and a ringed bulb
      const top = by + ry * .1, len = y - top; for (let j = jc(Math.floor(top / cell)); j < jc(Math.ceil((y + cell) / cell)); j++) {
        const v = clamp01((y - (j + .5) * cell) / len), cx = x + (tx - x) * (v * .55 + .45 * v * v), sk = k === 0 ? clamp01(1 - Math.abs(v - .74) / .075) : 0, skirt = k === 0 && v > .665 && v < .8 ? (.8 - v) / .135 : 0, bulb = k === 1 ? .15 * Math.exp(-v * 14) : .75 * Math.exp(-v * 9) + (k === 0 && v < .16 ? .13 * Math.max(0, Math.cos(v * 118)) : 0), r = w * K.r * (1 + .12 * v + bulb) + w * .17 * skirt ** .8;
        for (let i = ic(Math.floor((cx - r) / cell)); i <= ic(Math.ceil((cx + r) / cell)); i++) { const q = ((i + .5) * cell - cx) / r, cov = clamp01((1 - Math.abs(q)) * r / cell + .5); if (cov <= 0) continue; const o = (j * cols + i) * 3, z = Math.sqrt(Math.max(0, 1 - q * q)), sd = Math.max(.04, .32 + .62 * z - .3 * q), fib = nz(q * .16 + m.i * .21, v * .12 + m.i * .3); over(o, cov); put(d, o, lum, cov * lit * (.1 + .5 * v ** 1.6 + .25 * Math.exp(-v * 7)) * (.5 + .5 * z)); put(d, o, mix(K.stem, lum, .25), .82 * cov * A * sd * (skirt ? .75 + .35 * Math.cos(q * 13) + .3 * (skirt > .85 ? 1 : 0) : (.62 + .7 * fib) * (1 - .4 * smooth(.88, 1, v) * (1 - on))) * (k === 0 && v < .15 && Math.cos(v * 118) < -.3 ? .55 : 1)); }
      }
    }
  }

  // One double helix. Below, forged: chain and barbed wire in cold light. Above, grown: the same two
  // strands as flowering vine. The break between them travels slowly down as the chains give way.
  class ChainsToFlowers extends VinesAndChains {
    static cell = 7; get code() { return { rain: .5, floor: 9 }; }
    init(W, H, cell) { noiseTable(); super.init(W, H); this.all = this.leaves; this.buds = this.flowers; this.links = []; this.shed = 0; this.mid = H * .5; }
    geom(W, H, t) { const land = W > H, x = W * .5, s = t * .26; return { R: land ? Math.min(H * .21, W * .16) : Math.min(W * .27, H * .16), xl: x, xr: x, freq: 6.283 / (H * (land ? .74 : .5)), rung: H * (land ? .074 : .05), top: -H * .1, bot: H * 1.1, spinL: s, spinR: s }; }
    step(dt, t, W, H, pal) {
      this.mid = H * (.52 + .17 * Math.sin(t * .1 - .3)); this.flowers = this.buds.filter(f => f.y < this.mid - 40); super.step(dt, t, W, H, pal); const g = this.G; this.shed -= dt;
      if (this.shed <= 0) { this.shed = rnd(.25, .6); const k = Math.random() < .5 ? 0 : 1, [x, y] = this.pt(g, g.xr, g.spinR, k, this.mid); this.links.push({ x, y, vx: rnd(-46, 46), vy: rnd(-50, 10), a: rnd(0, 6.28), w: rnd(-2.5, 2.5), l: 0, s: rnd(.8, 1.2) }); }
      for (const q of this.links) { q.l += dt; q.vy += 62 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.a += q.w * dt; } this.links = this.links.filter(q => q.y < H + 30 && q.l < 6);
    }
    atmosphere() {}
    draw(F, W, H, p, t, cell) {
      const g = this.G, m = this.mid, warm = [255, 176, 104], cold = [40, 110, 220], { cols, rows, d } = F, big = Math.max(cell, g.R * .05), end = [0, 1].map(k => this.pt(g, g.xl, g.spinL, k, m));
      for (let j = 0; j < rows; j++) { const y = (j + .5) * cell, u = smooth(m - H * .3, m + H * .3, y), c = mix(warm, cold, u); for (let i = 0; i < cols; i++) { const x = ((i + .5) * cell - W / 2) / g.R; put(d, (j * cols + i) * 3, c, (.03 * Math.exp(-x * x / 4)) * (.55 + .9 * nz(i / 300, j / 220 + t * (.004 - .008 * u)))); } }
      const lv = this.all, grow = q => smooth(0, H * .13, m - q.y); this.leaves = lv.map(q => ({ ...q, l: q.l * (.15 + .95 * grow(q)) })).filter(q => q.y < m - 8); this.flowers = this.buds.map(q => ({ ...q, s: q.s * 1.15 * smooth(0, H * .2, m - q.y) })).filter(q => q.s > .15);
      if (W > H) for (const s of [-1, 1]) this.far(F, { ...g, R: g.R * .46, xr: W * (.5 + s * .335), freq: g.freq * 1.75, rung: g.rung * .56, spinR: -g.spinR * .8 + s }, m + s * H * .14, t, cell, H);
      const bl = this.flowers; this.flowers = []; this.vines(F, { ...g, bot: m }, t, big); this.leaves = lv; this.flowers = this.buds.filter(f => f.y < m - 40);
      for (const f of bl) {
        const [x0, y0, zz] = this.pt(g, g.xl, g.spinL, f.k, f.y), z = zz * .5 + .5, o = Math.sign(x0 - g.xl) || 1, r = g.R * .2 * Math.min(1.25, f.s) * (.7 + .3 * z), x = x0 + o * r * .5, y = y0 - r * .3, c = mix(VINE.petal, [255, 110, 170], f.k ? .55 : .15), a = .3 + .75 * z; F.shade([x, y], [x, y], r * 1.05, r * 1.05, .85 * z);
        for (let k = 0; k < 5; k++) { const an = f.rot + t * .05 + k * 1.2566, op = .82 + .18 * Math.sin(t * .4 + f.ph), P = (u, v) => [x + Math.cos(an) * u * r * op - Math.sin(an) * v * r, y + Math.sin(an) * u * r * op + Math.cos(an) * v * r]; seg(F, P(.35, 0), P(.8, 0), r * .34, c, a * .4); poly(F, curve([P(.18, 0), P(.55, .3), P(.92, .22), P(1.05, 0), P(.92, -.22), P(.55, -.3), P(.18, 0)], 3), cell * .8, mix(c, WHITE, .3), a); }
        F.disc(x / cell - .5, y / cell - .5, Math.max(.6, r * .16 / cell), [255, 220, 110], a * 1.4);
      }
      this.chains(F, { ...g, top: m + H * .012 }, t, Math.max(cell, big * .8));
      for (const e of end) { const s = .7 + .3 * Math.sin(t * 5 + e[2] * 3); F.glow(e[0], e[1], g.R * .16, WHITE, .9 * s); }
      for (const q of this.links) { const a = .85 * (1 - q.l / 6), s = g.R * .13 * q.s, c = Math.cos(q.a), n = Math.sin(q.a), P = v => { const x = Math.cos(v) * s, y = Math.sin(v) * s * .52; return [q.x + x * c - y * n, q.y + x * n + y * c]; }; for (let k = 0; k < 9; k++) seg(F, P(.5 + k * .6), P(.5 + (k + 1) * .6), Math.max(cell, big * .7), mix(IRON.glint, warm, Math.max(0, 1 - q.l)), a); }
      for (const q of this.petals) F.glow(q.x, q.y, big * 1.5, VINE.petal, .75 * (1 - q.life / q.max));
    }
    // the two helices in the distance: small and soft, but drawn whole, so each reads as a double helix at a glance.
    // Two unbroken strands and straight rungs; leaves above and link-like beads below hint at the big one.
    far(F, g, mm, t, cell, H) {
      const tint = (y, z) => mix(mix([132, 196, 104], [214, 176, 104], .5 + .5 * Math.sin(y * .03)), [84, 148, 232], smooth(mm - H * .05, mm + H * .05, y)).map(v => v * (.6 + .34 * z)), P = (k, y) => this.pt(g, g.xr, g.spinR, k, y), dz = z => z * .5 + .5, B = [];
      for (let y = Math.ceil(g.top / g.rung) * g.rung; y < g.bot; y += g.rung) { const a = P(0, y), b = P(1, y); if (Math.abs(a[0] - b[0]) > cell * 3) seg(F, a, b, cell * .9, tint(y, .3), .8); }
      for (const k of [0, 1]) for (let y = g.top; y < g.bot; y += 6) { const a = P(k, y), b = P(k, y + 6.5); B.push([a, b, (a[2] + b[2]) / 2, y, k]); }
      for (const [a, b, z, y, k] of B.sort((p, q) => p[2] - q[2])) {
        const u = dz(z); if (z > 0) F.shade(a, b, cell * 1.9, cell * 1.9, .75 * z); const n = Math.round(y / 6), bead = y > mm ? (n % 4 < 2 ? 1.25 : .8) : 1; seg(F, a, b, cell * (1.6 + .6 * u), tint(y, u), .95 * bead);
        if (y < mm - 10 && n % 7 === k * 3) { const o = n % 2 ? 1 : -1, r = cell * 2.6; seg(F, a, [a[0] + o * r, a[1] - r * .7], cell * 1.3, tint(y, u), .75); }
      }
    }
    // heavy chain: links alternate face-on (a rounded ring) and edge-on (a bar), each with a lit side
    chains(F, g, t, cell) {
      const dz = z => z * .5 + .5, ly = g.R * .27, st = Math.max(F.cell * 1.5, g.R * .062), cold = [58, 122, 214], lit = [196, 226, 255];
      for (let y = Math.ceil(g.top / g.rung) * g.rung; y < g.bot; y += g.rung) {
        const a = this.pt(g, g.xr, g.spinR, 0, y), b = this.pt(g, g.xr, g.spinR, 1, y), len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(3, Math.round(len / (g.R * .1))); let p0 = a, p1 = a;
        for (let i = 1; i <= n; i++) { const u = i / n, q = lerp2(a, b, u), al = .2 + .4 * dz(a[2] + (b[2] - a[2]) * u), w = Math.sin(u * n * 1.7) * g.R * .022, q0 = [q[0], q[1] + w], q1 = [q[0], q[1] - w]; seg(F, p0, q0, F.cell * .8, IRON.wire, al); seg(F, p1, q1, F.cell * .8, IRON.wire, al); if (i % 4 === 2) { const s = g.R * .06; seg(F, [q[0] - s, q[1] - s], [q[0] + s, q[1] + s], F.cell * .7, lit, al * 1.2); seg(F, [q[0] - s, q[1] + s], [q[0] + s, q[1] - s], F.cell * .7, lit, al * 1.2); } p0 = q0; p1 = q1; }
      }
      const L = []; for (const k of [0, 1]) for (let i = Math.floor(g.top / ly); i * ly < g.bot; i++) { if (i * ly < g.top) continue; const a = this.pt(g, g.xr, g.spinR, k, i * ly), b = this.pt(g, g.xr, g.spinR, k, (i + 1) * ly); L.push({ a, b, i, k, z: (a[2] + b[2]) / 2 }); }
      for (const { a, b, i, k, z } of L.sort((p, q) => p.z - q.z)) {
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], sp = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, e = [(b[0] - a[0]) / sp, (b[1] - a[1]) / sp], n = [-e[1], e[0]], d = dz(z), A = Math.max(ly * .5, sp * .74), B = ly * .34 * (.55 + .45 * d), al = .22 + .78 * d, gl = Math.max(0, Math.sin(i * .55 - t * 1.5 + k * 3)) ** 10, col = mix(cold, lit, .12 * d + .6 * gl), P = (u, v) => [m[0] + e[0] * u + n[0] * v, m[1] + e[1] * u + n[1] * v];
        F.shade(P(-A * .8, 0), P(A * .8, 0), B * 1.2, B * 1.2, .8 * d);
        if (i & 1) { let q0 = null; for (let s = 0; s <= 16; s++) { const an = s / 16 * 6.2832, c = Math.cos(an), h = Math.sin(an), q = P(Math.sign(c) * Math.abs(c) ** .7 * A, Math.sign(h) * Math.abs(h) ** .7 * B); if (q0) { seg(F, q0, q, st, col, al); if (h < -.2) seg(F, q0, q, F.cell * .7, lit, al * .55); } q0 = q; } }
        else { seg(F, P(-A * .92, 0), P(A * .92, 0), st * 1.25, col, al); seg(F, P(-A * .7, -st * .3), P(A * .7, -st * .3), F.cell * .7, lit, al * .7); }
      }
    }
  }

  const SCENES = { constellation: Constellation, mycelium: Mycelium, helix: Helix, bonfire: Bonfire, 'bonfire-runners': BonfireRunners, 'vines-and-chains': VinesAndChains, jellyfish: Ocean, 'mushroom-cloud': MushroomCloud,
    'black-hole': BlackHole, 'star-death': StarDeath, magnetar: Magnetar, eclipse: Eclipse, 'living-earth': LivingEarth, 'hedge-maze': HedgeMaze, 'sleeping-mind': SleepingMind, 'the-pour': ThePour, 'great-tree': GreatTree,
    'jellyfish-hero': JellyfishHero, 'bonfire-hero': BonfireHero, 'mycelium-waking': MyceliumWaking, 'chains-to-flowers': ChainsToFlowers };

  // ---------- renderer ----------
  class CodeBackground {
    constructor(canvas, opts = {}) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d');
      this.name = SCENES[opts.scene] ? opts.scene : 'constellation';
      this.cell = opts.cell || SCENES[this.name].cell || 7;
      this.intensity = opts.intensity != null ? opts.intensity : .7;
      this.pal = { c1: PALETTE.teal, c2: PALETTE.violet, c3: PALETTE.amber, c4: PALETTE.rose, faint: mix(hex(PALETTE.void), PALETTE.violet, .2) };
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.t = 0; this.running = false; this.pace = opts.pace || 1;
      this.atlas = document.createElement('canvas');
      this.mask = document.createElement('canvas'); this.mctx = this.mask.getContext('2d');
      this.glyphs = document.createElement('canvas'); this.gctx = this.glyphs.getContext('2d');
      this.tint = document.createElement('canvas'); this.tctx = this.tint.getContext('2d');
      Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', zIndex: canvas.style.zIndex || '-1', pointerEvents: 'none', display: 'block' });
      canvas.setAttribute('aria-hidden', 'true');
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
      this.resize();
      document.addEventListener('visibilitychange', () => document.hidden ? this.stop() : this.start());
      reduceMotion.addEventListener?.('change', () => reduceMotion.matches ? this.stop() : this.start());
      document.fonts?.ready.then(() => { if (!this.W) return; this.buildAtlas(); this.drawMask(); this.still(); });
      this.start();
    }
    buildAtlas() {
      const g = Math.round(this.cell * this.dpr), a = this.atlas, c = a.getContext('2d');
      a.width = g * GLYPHS.length; a.height = g; this.g = g;
      c.clearRect(0, 0, a.width, a.height);
      c.font = `${this.scene?.code || SCENES[this.name].cell ? '600 ' + (this.cell + .5) * this.dpr : (this.cell - 1) * this.dpr}px monospace`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
      GLYPHS.forEach((ch, i) => c.fillText(ch, i * g + g / 2, g / 2));
    }
    resize() {
      const r = this.canvas.getBoundingClientRect(); if (!r.width || !r.height) return;
      // ignore the small height jitter from mobile toolbars showing/hiding
      if (this.W === r.width && Math.abs(this.H - r.height) < 120 && this.F) return;
      this.W = r.width; this.H = r.height; this.cols = Math.ceil(this.W / this.cell); this.rows = Math.ceil(this.H / this.cell);
      this.canvas.width = Math.floor(r.width * this.dpr); this.canvas.height = Math.floor(r.height * this.dpr);
      this.buildAtlas();
      this.mask.width = this.glyphs.width = this.cols * this.g; this.mask.height = this.glyphs.height = this.rows * this.g;
      this.tint.width = this.cols; this.tint.height = this.rows; this.img = this.tctx.createImageData(this.cols, this.rows);
      this.F = new Field(this.cols, this.rows, this.cell);
      this.scene = new SCENES[this.name]();
      this.scene.init(this.W, this.H, this.cell, this.cols, this.rows);
      for (let i = 0; i < 90; i++) { this.t += 1 / 60; this.scene.step(1 / 60, this.t, this.W, this.H, this.pal); }
      const n = this.cols * this.rows; this.grid = new Uint8Array(n); this.faint = new Uint8Array(n);
      for (let i = 0; i < n; i++) { this.grid[i] = this.pick(); this.faint[i] = Math.random() < .12 ? 1 : 0; }
      this.lev = new Uint8Array(n).fill(1); this.thr = Float32Array.from({ length: n }, Math.random);
      this.rain = Array.from({ length: this.cols }, () => ({ o: Math.random() * 400, v: rnd(5, 15), l: rnd(9, 26), gap: rnd(34, 90) }));
      this.drawMask(); this.still();
    }
    pickInk(l) { const s = [...INK[l]]; if (l === 1 && Math.random() < .25) { const th = THEME[this.name]; return GLYPH_INDEX.get(th[Math.floor(Math.random() * th.length)]); } return GLYPH_INDEX.get(s[Math.floor(Math.random() * s.length)]); }
    pick() {
      const cs = CHARSETS[this.name];
      if (cs) { const set = cs.length > 1 && Math.random() >= cs[0][1] ? cs[1][0] : cs[0][0]; return GLYPH_INDEX.get(set[Math.floor(Math.random() * set.length)]); }
      const r = Math.random();
      if (r < .5) return GLYPH_INDEX.get(r < .25 ? '0' : '1');
      if (r < .75) return GLYPH_INDEX.get(SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]);
      const th = THEME[this.name]; return GLYPH_INDEX.get(th[Math.floor(Math.random() * th.length)]);
    }
    drawMask() { this.mctx.clearRect(0, 0, this.mask.width, this.mask.height); for (let i = 0; i < this.grid.length; i++) this.drawGlyph(i); }
    drawGlyph(i) {
      const g = this.g, c = i % this.cols, r = (i / this.cols) | 0;
      this.mctx.clearRect(c * g, r * g, g, g);
      this.mctx.drawImage(this.atlas, this.grid[i] * g, 0, g, g, c * g, r * g, g, g);
    }
    start() {
      if (this.running || reduceMotion.matches || document.hidden) return;
      this.running = true; this.last = performance.now();
      // a scene that costs more than 6 ms here (big window, slow machine) draws every other frame, so the page itself stays smooth
      const loop = now => {
        if (!this.running) return; this.raf = requestAnimationFrame(loop);
        if (this.cost > 6 && !(this.skip = !this.skip)) return;
        const a = performance.now(); this.frame(Math.min(.05, (now - this.last) / 1000)); this.last = now; this.cost = (this.cost || 0) * .95 + (performance.now() - a) * .05;
      };
      this.raf = requestAnimationFrame(loop);
    }
    stop() { this.running = false; cancelAnimationFrame(this.raf); }
    still() { if (!this.running && this.W) this.frame(0); }
    // dim ocean-like ambience: a vertical wash plus a few huge, slow light pools
    atmosphere(F, p, t) {
      const { cols, rows, d } = F;
      for (let j = 0; j < rows; j++) {
        const v = j / rows, c = mix(p.c2, p.c1, v), a = .06 - .035 * v;
        for (let i = 0; i < cols; i++) { const k = (j * cols + i) * 3; d[k] += c[0] * a; d[k + 1] += c[1] * a; d[k + 2] += c[2] * a; }
      }
      const { W, H } = this, R = Math.max(W, H) * .5;
      F.glow(W * (.3 + .2 * Math.sin(t * .031)), H * (.1 + .1 * Math.sin(t * .047)), R, p.c1, .07);
      F.glow(W * (.75 + .15 * Math.sin(t * .023 + 2)), H * (.35 + .15 * Math.sin(t * .037 + 1)), R * .8, p.c2, .06);
      F.glow(W * (.5 + .3 * Math.sin(t * .017 + 4)), H * (.95 + .05 * Math.sin(t * .029)), R * .9, p.c2, .05);
    }
    frame(dt) {
      if (!this.scene) return; // canvas had no size yet; resize() builds the scene once it does
      dt *= (this.scene.code ? this.scene.code.pace || .4 : 1) * this.pace;   // showpieces run slow: subtle, never busy
      this.t += dt;
      const { F, W, H, pal } = this;
      this.scene.step(dt, this.t, W, H, pal);
      // swap characters a trickle at a time (same ~10%/s as the jellyfish, no bursts)
      const swaps = Math.round(this.grid.length * .1 * dt);
      for (let s = 0; s < swaps; s++) { const i = Math.floor(Math.random() * this.grid.length); if (this.scene.calm?.[i] && Math.random() < .85) continue; this.grid[i] = this.scene.code ? this.pickInk(this.lev[i]) : this.pick(); this.drawGlyph(i); }
      if (this.scene.paint) { this.renderPainted(); return; }
      F.clear();
      this.scene.draw(F, W, H, pal, this.t, this.cell);
      if (this.intensity !== 1) for (let k = 0; k < F.d.length; k++) F.d[k] *= this.intensity;
      // a scene may light its own backdrop (sky, sea, sand); the rest share the ocean wash
      if (this.scene.atmosphere) this.scene.atmosphere(F, pal, this.t, W, H); else this.atmosphere(F, pal, this.t);
      this.render();
    }
    // A painted scene draws a page-sized canvas; one pixel per character cell is then taken on the
    // GPU (drawImage with smoothing off picks each cell's centre pixel, as the original sampling
    // did), run through the jellyfish's brightness curve and stretched over the characters.
    // Nothing is read back, so fingerprinting protection has nothing to scramble.
    renderPainted() {
      const { cols, rows, cell, g, gctx } = this, w = cols * cell, h = rows * cell;
      if (!this.paintCanvas) { this.paintCanvas = document.createElement('canvas'); this.pctx = this.paintCanvas.getContext('2d'); }
      const pc = this.paintCanvas;
      if (pc.width !== w || pc.height !== h) { pc.width = w; pc.height = h; }
      this.scene.paint(this.pctx, this.W, this.H);
      const tc = this.tctx;
      tc.globalCompositeOperation = 'copy'; tc.imageSmoothingEnabled = false; tc.filter = toneFilter();
      tc.drawImage(pc, 0, 0, w, h, 0, 0, cols, rows);
      tc.filter = 'none';
      // dim afterwards: alpha set during a filtered draw is applied before the filter, and the
      // filter's multiply step would then count it twice
      const k = this.intensity * (this.scene.ink || 1);
      if (k < 1) { tc.globalCompositeOperation = 'destination-in'; tc.globalAlpha = k; tc.fillRect(0, 0, cols, rows); tc.globalAlpha = 1; }
      tc.globalCompositeOperation = 'source-over';
      gctx.globalCompositeOperation = 'copy'; gctx.drawImage(this.mask, 0, 0);
      gctx.globalCompositeOperation = 'source-in'; gctx.imageSmoothingEnabled = false;
      gctx.drawImage(this.tint, 0, 0, cols * g, rows * g);
      this.present();
    }
    // Showpiece renderer: no picture underneath. Streams of data run through everything that is lit;
    // dim light thins out into scattered characters instead of a grey haze.
    renderCode() {
      const { cols, rows, g, gctx, img, lev, thr, rain, t } = this, d = this.F.d, px = img.data, { up, rain: amt, floor } = this.scene.code, calm = this.scene.calm, grain = this.scene.grain, Y = this.lum && this.lum.length === cols * rows ? this.lum : (this.lum = new Float32Array(cols * rows));
      for (let n = 0, k = 0; n < Y.length; n++, k += 3) Y[n] = d[k] * .299 + d[k + 1] * .587 + d[k + 2] * .114;
      for (let i = 0; i < cols; i++) {
        const q = rain[i], span = q.gap + q.l, head = (q.o + t * q.v) % span;
        for (let j = 0; j < rows; j++) {
          const n = j * cols + i, k = n * 3, o = n * 4, R = d[k], G = d[k + 1], B = d[k + 2], br = Y[n] - floor; if (br <= 0) { px[o + 3] = 0; continue; }
          const y = up ? rows - j : j, back = ((head - y) % span + span) % span, still = calm && calm[n], st = still ? .3 : back < q.l ? 1 - back / q.l : 0, lead = !still && back < 1 ? 1 : 0;
          const seen = smooth(thr[n] * 24 - 4, thr[n] * 24 + 4, br * (1 + .8 * st)); if (seen <= .01) { px[o + 3] = 0; continue; }
          const L = br * (1 - .38 * amt + .75 * amt * st); let l = L > 62 ? 2 : L > 17 ? 1 : 0;
          // on an outline or a thin line, the character is a stroke that runs along it
          const gr = grain && grain[n];
          if (l && gr && thr[n] < (l === 1 ? .8 : .45)) l = gr;   // a scene can say which way its light runs
          else if (l === 1 && i && j && i < cols - 1 && j < rows - 1 && thr[n] < .6) {
            const c0 = Y[n], v = Y[n - cols] + Y[n + cols], h = Y[n - 1] + Y[n + 1], r1 = Y[n - cols + 1] + Y[n + cols - 1], f1 = Y[n - cols - 1] + Y[n + cols + 1], hi = Math.max(v, h, r1, f1);
            if (hi - Math.min(v, h, r1, f1) > c0 * .8) l = hi === v ? 3 : hi === h ? 4 : hi === r1 ? 5 : 6;
          }
          if (l !== lev[n]) { const a = lev[n], edge = a === 2 || l === 2 ? 62 : 17; if (l > 2 || a > 2 ? Math.random() < .2 : Math.abs(L - edge) > 3) { lev[n] = l; this.grid[n] = this.pickInk(l); this.drawGlyph(n); } }
          let s = tone(L * 1.75) / (br + floor), m = Math.max(R, G, B) * s, w = lead * 70 * Math.min(1, br / 40); if (m > 255) { w += Math.min(110, (m - 255) * .3); s *= 255 / m; }
          px[o] = R * s + w; px[o + 1] = G * s + w; px[o + 2] = B * s + w; px[o + 3] = 255 * seen * Math.min(1, .3 + L / 34);
        }
      }
      this.tctx.putImageData(img, 0, 0);
      gctx.globalCompositeOperation = 'copy'; gctx.drawImage(this.mask, 0, 0);
      gctx.globalCompositeOperation = 'source-in'; gctx.imageSmoothingEnabled = false; gctx.drawImage(this.tint, 0, 0, cols * g, rows * g);
      this.present();
    }
    render() {
      if (this.scene.code) { this.renderCode(); return; }
      const { cols, rows, pal, g, gctx, img } = this, d = this.F.d, px = img.data, fr = pal.faint;
      for (let i = 0, n = cols * rows; i < n; i++) {
        const k = i * 3, o = i * 4, R = d[k], G = d[k + 1], B = d[k + 2], br = R * .299 + G * .587 + B * .114;
        if (br < 1) { px[o] = fr[0]; px[o + 1] = fr[1]; px[o + 2] = fr[2]; px[o + 3] = this.faint[i] ? 200 * (1 - br) : 0; continue; }
        const s = tone(br) / br;
        px[o] = R * s; px[o + 1] = G * s; px[o + 2] = B * s;
        px[o + 3] = 255 * Math.min(.95, .2 + br / 50) * smooth(0, 3, br);
      }
      this.tctx.putImageData(img, 0, 0);
      gctx.globalCompositeOperation = 'copy'; gctx.drawImage(this.mask, 0, 0);
      gctx.globalCompositeOperation = 'source-in'; gctx.imageSmoothingEnabled = true; gctx.imageSmoothingQuality = 'high';
      gctx.drawImage(this.tint, 0, 0, cols * g, rows * g);
      this.present();
    }
    present() {
      const { cols, rows, g, ctx } = this;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = this.scene.bg || PALETTE.void; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.drawImage(this.glyphs, 0, 0, cols * g, rows * g, 0, 0, cols * this.cell * this.dpr, rows * this.cell * this.dpr);
    }
  }

  function hex(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }

  // ---------- auto-init ----------
  function init() {
    document.querySelectorAll('canvas[data-code-bg]').forEach(c => {
      if (c._codeBg) return;
      c._codeBg = new CodeBackground(c, {
        scene: c.dataset.codeBg,
        cell: c.dataset.cell ? +c.dataset.cell : undefined, pace: c.dataset.pace ? +c.dataset.pace : undefined,
        intensity: c.dataset.intensity ? +c.dataset.intensity : undefined,
      });
    });
  }

  window.CodeBackgrounds = { init, CodeBackground, scenes: SCENES };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
