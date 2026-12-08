/* The Archetypome, scrolled.
 *
 * One canvas holds a dot per character (2,000). Every scroll step names a
 * scene; a scene is a layout function returning a target x, y, radius, alpha
 * and colour for each dot, and the engine tweens from wherever the dots are.
 * Axes and labels that do not move with the dots live in an SVG overlay.
 */
(async function () {
  "use strict";

  const N = 2000, T = 464;
  const POLE_CSS = ["fool", "hero", "angel", "demon", "traditionalist", "adventurer",
    "lone-wolf", "diva", "outcast", "sophisticate", "brute", "geek"];
  const css = getComputedStyle(document.documentElement);
  const INK = css.getPropertyValue("--ink").trim();
  const MUTED = css.getPropertyValue("--muted").trim();
  const LINE = css.getPropertyValue("--line").trim();
  const PAPER = css.getPropertyValue("--paper").trim();
  const COLORS = POLE_CSS.map(n => css.getPropertyValue("--" + n).trim()).concat([INK]);
  const NEUTRAL = 12;
  const SURFACE = css.getPropertyValue("--card").trim();
  const DISPLAY = css.getPropertyValue("--serif").trim();
  // names from the Archetypome's ousiogram: plurals for the compass, and its "cube names" for pairs of the primary dimensions
  const PLURAL = { "Fool": "fools", "Hero": "heroes", "Angel": "angels", "Demon": "demons", "Traditionalist": "traditionalists",
    "Adventurer": "adventurers", "Lone Wolf": "lone wolves", "Diva": "divas", "Outcast": "outcasts", "Sophisticate": "sophisticates",
    "Brute": "brutes", "Geek": "geeks" };
  const CUBE = { "Demon-Hero": "dominators", "Angel-Hero": "paragons", "Angel-Fool": "innocents", "Demon-Fool": "wretches",
    "Adventurer-Hero": "rogue heroes", "Traditionalist-Hero": "commanders", "Traditionalist-Fool": "conformist fools",
    "Adventurer-Fool": "goofballs", "Adventurer-Angel": "playful angels", "Adventurer-Demon": "chaos agents",
    "Traditionalist-Demon": "martinets", "Traditionalist-Angel": "saints" };
  const OG = { coneA: "#fbf6e6", coneB: "#f2e9cf", ramp: ["#fbf1c4", "#f5b36c", "#e2574c"] };
  const GUIDE_NAMES = [["Walter White", "Breaking Bad"], ["Hermione Granger", "Harry Potter"],
    ["Michael Scott", "The Office"], ["Joffrey Baratheon", "Game of Thrones"], ["Ted Lasso", "Ted Lasso"]];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const stage = document.getElementById("stage");
  const canvas = document.getElementById("dots");
  const ctx = canvas.getContext("2d");
  const svg = d3.select("#overlay");
  const tooltip = document.getElementById("tooltip");
  const legend = document.getElementById("legend");

  // ---------- data ----------
  const [meta, buffer] = await Promise.all([d3.json("data/data.json"), d3.buffer("data/ratings.bin")]);
  if (document.fonts && document.fonts.load) {
    await Promise.all([document.fonts.load("700 18px Fraunces"), document.fonts.load("600 13px 'Schibsted Grotesk'")]).catch(() => {});
  }
  document.getElementById("loading").remove();
  document.getElementById("build").textContent = meta.build;
  const ratings = new Int8Array(buffer); // rating * 254, in [-127, 127]; negative = left word
  const chars = meta.chars, stories = meta.stories, traits = meta.traits;
  const POLES = meta.poles.flat();
  const rating = (i, j) => ratings[i * T + j] / 254;
  const traitIndex = new Map(traits.map((t, j) => [t[0] + "|" + t[1], j]));
  const traitMean = new Float64Array(T);
  for (let j = 0; j < T; j++) { let s = 0; for (let i = 0; i < N; i++) s += rating(i, j); traitMean[j] = s / N; }
  const dom = new Int8Array(N); // strongest pole of each character
  chars.forEach((c, i) => { dom[i] = c.d; });
  const guides = GUIDE_NAMES.map(([n, s]) => chars.findIndex(c => c.n === n && stories[c.s].title === s));
  const matrixGuides = [guides[1], guides[2]]; // Hermione Granger, Michael Scott
  const storyCast = new Map();
  chars.forEach((c, i) => { if (!storyCast.has(c.s)) storyCast.set(c.s, []); storyCast.get(c.s).push(i); });
  const archetypeName = c => c.a.map(p => POLES[p]).join("-");

  // matrix columns: flip each trait so that up is the Hero direction of dimension 1, sort by weight
  const colOrder = d3.range(T).sort((a, b) => Math.abs(meta.loadings[b][0]) - Math.abs(meta.loadings[a][0]));
  const colFlip = meta.loadings.map(l => (l[0] < 0 ? -1 : 1));
  const colOf = new Int16Array(T); colOrder.forEach((j, c) => { colOf[j] = c; });

  // ---------- engine state ----------
  let W = 0, H = 0;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const mk = () => ({ x: new Float32Array(N), y: new Float32Array(N), r: new Float32Array(N), a: new Float32Array(N), c: new Int8Array(N).fill(NEUTRAL) });
  let from = mk(), to = mk(), pos = mk();
  const delay = Float32Array.from({ length: N }, () => Math.random() * 0.3);
  const shuffled = d3.shuffle(d3.range(N));
  let t0 = 0, duration = 0, timer = null, tGlobal = 1;
  let cur = { labels: [], emph: new Set(), matrix: 0, plane: 0, shade: 0, title: "", you: null };
  let matrixFrom = 0, matrixNow = 0, matrixBitmap = null;
  let planeFrom = 0, planeNow = 0, shadeFrom = 0, shadeNow = 0;
  // 3D views of the three primary dimensions (used by the "turn" version of the page)
  let cueFrom = 0, cueNow = 0, axesFrom = 0, axesNow = 0, rotating = false, rotFromQ = null, rotToQ = null, curQ = null, turnBump = 0;
  const depth = new Float32Array(N), order3 = d3.range(N);
  let hover = -1, hoverCol = -1;
  let spec = null;

  function box() {
    const narrow = W < 700;
    return narrow ? { l: 26, r: W - 26, t: 64, b: Math.max(240, H * 0.5), narrow }
      : { l: 64, r: W - 64, t: 72, b: H - 84, narrow };
  }

  function go(L, instant) {
    for (const k of ["x", "y", "r", "a"]) from[k].set(pos[k]);
    // a dot that was mid colour-change keeps whichever colour it was nearer to
    for (let i = 0; i < N; i++) from.c[i] = easedFor(i) < 0.5 ? from.c[i] : to.c[i];
    to = { x: L.x, y: L.y, r: L.r, a: L.a, c: L.c };
    matrixFrom = matrixNow; planeFrom = planeNow; shadeFrom = shadeNow; cueFrom = cueNow; axesFrom = axesNow;
    // between two 3D views the cloud turns rigidly instead of each dot taking a straight line
    rotating = !!(curQ && cur.q && L.q && !instant && !reduceMotion);
    if (rotating) { rotFromQ = curQ; rotToQ = L.q; }
    else if (L.q) { curQ = L.q; setDepth(quatToMat(L.q)); }
    cur = { labels: L.labels || [], emph: new Set(L.emph || []), matrix: L.matrix ? 1 : 0, plane: L.plane ? 1 : 0, shade: L.shade ? 1 : 0,
      title: L.title || "", you: L.you || null, q: L.q || null, cue: L.depth ? 1 : 0, axes: L.axes ? 1 : 0 };
    duration = instant || reduceMotion ? 0 : 1200;
    t0 = performance.now();
    tGlobal = duration ? 0 : 1;
    if (timer) timer.stop();
    if (duration) timer = d3.timer(frame); else { timer = null; frame(); }
  }

  function easedFor(i) {
    if (tGlobal >= 1) return 1;
    return d3.easeCubicInOut(Math.max(0, Math.min(1, (tGlobal - delay[i]) / 0.7)));
  }

  function frame() {
    tGlobal = duration ? Math.min(1, (performance.now() - t0) / duration) : 1;
    const eg = d3.easeCubicInOut(tGlobal);
    turnBump = rotating ? Math.sin(Math.PI * eg) : 0;
    if (rotating) {
      curQ = slerp(rotFromQ, rotToQ, eg);
      const M = quatToMat(curQ), g = ringGeom();
      setDepth(M);
      for (let i = 0; i < N; i++) {
        const c = chars[i].c;
        pos.x[i] = g.cx + (M[0] * c[0] + M[1] * c[1] + M[2] * c[2]) / 100 * g.reach;
        pos.y[i] = g.cy - (M[3] * c[0] + M[4] * c[1] + M[5] * c[2]) / 100 * g.reach;
        pos.r[i] = from.r[i] + (to.r[i] - from.r[i]) * eg;
        pos.a[i] = from.a[i] + (to.a[i] - from.a[i]) * eg;
      }
      if (tGlobal >= 1) { rotating = false; curQ = rotToQ; }
    } else for (let i = 0; i < N; i++) {
      const u = easedFor(i);
      pos.x[i] = from.x[i] + (to.x[i] - from.x[i]) * u;
      pos.y[i] = from.y[i] + (to.y[i] - from.y[i]) * u;
      pos.r[i] = from.r[i] + (to.r[i] - from.r[i]) * u;
      pos.a[i] = from.a[i] + (to.a[i] - from.a[i]) * u;
    }
    matrixNow = matrixFrom + (cur.matrix - matrixFrom) * eg;
    cueNow = cueFrom + (cur.cue - cueFrom) * eg;
    axesNow = axesFrom + (cur.axes - axesFrom) * eg;
    planeNow = planeFrom + (cur.plane - planeFrom) * eg;
    shadeNow = shadeFrom + (cur.shade - shadeFrom) * eg;
    draw();
    if (tGlobal >= 1 && timer) { timer.stop(); timer = null; }
  }

  function dot(i, ring) {
    let a = pos.a[i];
    if (a < 0.01) return;
    let r = pos.r[i] + (ring ? 1.5 : 0);
    if (cueNow > 0.01) { r *= 1 + 0.3 * cueNow * depth[i]; a *= 1 - 0.5 * cueNow * (1 - (depth[i] + 1) / 2); }
    const x = pos.x[i], y = pos.y[i];
    if (x < -20 || x > W + 20 || y < -20 || y > H + 20) return;
    if (ring) {
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(x, y, r + 2, 0, 6.2832); ctx.fillStyle = PAPER; ctx.fill();
    }
    const u = easedFor(i);
    if (from.c[i] !== to.c[i] && u < 1) {
      ctx.globalAlpha = a * (1 - u);
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fillStyle = COLORS[from.c[i]]; ctx.fill();
      ctx.globalAlpha = a * u;
    } else ctx.globalAlpha = a;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fillStyle = COLORS[to.c[i]]; ctx.fill();
    if (ring) {
      ctx.globalAlpha = a; ctx.lineWidth = 1.25; ctx.strokeStyle = INK; ctx.stroke();
    }
  }

  function text(str, x, y, align, font, alpha) {
    ctx.globalAlpha = alpha;
    ctx.font = font; ctx.textAlign = align; ctx.textBaseline = "middle";
    ctx.lineWidth = 3.5; ctx.strokeStyle = PAPER; ctx.lineJoin = "round";
    ctx.strokeText(str, x, y);
    ctx.fillStyle = INK; ctx.fillText(str, x, y);
  }

  const LABEL_FONT = "600 12px " + css.getPropertyValue("--sans");
  const BOX_FONT = "600 13px " + css.getPropertyValue("--sans"), NUM_FONT = "500 11px " + css.getPropertyValue("--sans");

  // a name in a pale box with the character's distance from the centre, as on the Archetypome's ousiograms
  function boxLabel(l, x, y, alpha) {
    const x0 = l.align === "left" ? x : l.align === "right" ? x - l.w : x - l.w / 2;
    ctx.globalAlpha = alpha * 0.82; ctx.fillStyle = SURFACE;
    ctx.beginPath(); ctx.roundRect(x0, y - 10, l.w, 20, 3); ctx.fill();
    ctx.globalAlpha = alpha; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.font = BOX_FONT; ctx.fillStyle = INK; ctx.fillText(l.text, x0 + 4, y + 0.5);
    ctx.font = NUM_FONT; ctx.fillStyle = MUTED; ctx.fillText(l.num, x0 + l.w - l.nw - 4, y + 1);
  }

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (planeNow > 0.01) drawPlane(planeNow, shadeNow);
    if (matrixNow > 0.01) drawMatrix(matrixNow);
    const axesAlpha = Math.max(axesNow, turnBump * 0.9);
    if (axesAlpha > 0.01 && curQ) drawAxes3(axesAlpha, false);
    if (cueNow > 0.01) {
      order3.sort((i, j) => depth[i] - depth[j]); // far dots first
      for (const i of order3) if (!cur.emph.has(i) && i !== hover) dot(i, false);
    } else for (let i = 0; i < N; i++) if (!cur.emph.has(i) && i !== hover) dot(i, false);
    if (axesAlpha > 0.01 && curQ) drawAxes3(axesAlpha, true);
    for (const i of cur.emph) dot(i, true);
    if (hover >= 0 && matrixNow < 0.5) dot(hover, true);
    const la = d3.easeCubicIn(tGlobal);
    for (const l of cur.labels) {
      if (pos.a[l.i] < 0.05) continue;
      if (l.num !== undefined) boxLabel(l, pos.x[l.i] + l.dx, pos.y[l.i] + l.dy, la);
      else text(l.text, pos.x[l.i] + l.dx, pos.y[l.i] + l.dy, l.align, LABEL_FONT, la * (1 - matrixNow));
    }
    if (cur.you) drawYou(cur.you);
    if (cur.title) {
      const narrow = W < 700;
      text(cur.title, narrow ? W / 2 : 14, 22, narrow ? "center" : "left", "700 " + (narrow ? 19 : 24) + "px " + DISPLAY, la);
    }
    ctx.globalAlpha = 1;
  }

  function drawYou(you) {
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(you.x, you.y, 12, 0, 6.2832); ctx.fillStyle = PAPER; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.arc(you.x, you.y, 7, 0, 6.2832); ctx.fillStyle = COLORS[you.c]; ctx.fill();
    text(you.name, you.x, you.y - 22, "center", "700 14px " + css.getPropertyValue("--sans"), 1);
  }

  // ---------- matrix (all 464 traits) ----------
  function matrixGeom() {
    const b = box();
    return { b, cw: (b.r - b.l) / T, y: v => (b.t + b.b) / 2 - v * (b.b - b.t) };
  }

  function buildMatrix() {
    const g = matrixGeom(), w = Math.round(W * DPR), h = Math.round(H * DPR);
    const counts = new Float32Array(w * h);
    for (let c = 0; c < T; c++) {
      const j = colOrder[c], f = colFlip[j];
      const x0 = Math.floor((g.b.l + c * g.cw) * DPR), x1 = Math.max(x0 + 1, Math.floor((g.b.l + (c + 0.8) * g.cw) * DPR));
      for (let i = 0; i < N; i++) {
        const yy = Math.round(g.y(f * rating(i, j)) * DPR);
        for (let x = x0; x < x1; x++) for (let k = -1; k <= 2; k++) counts[(yy + k) * w + x] += (k === 0 || k === 1 ? 0.5 : 0.25) * (DPR > 1 ? 1 : 1.5);
      }
    }
    const off = document.createElement("canvas"); off.width = w; off.height = h;
    const octx = off.getContext("2d"), img = octx.createImageData(w, h);
    const ink = d3.rgb(INK), scale = 2000 / ((g.b.b - g.b.t) * DPR) * 1.6 * Math.max(1, 1 / (g.cw * DPR));
    for (let p = 0; p < counts.length; p++) {
      if (!counts[p]) continue;
      img.data[4 * p] = ink.r; img.data[4 * p + 1] = ink.g; img.data[4 * p + 2] = ink.b;
      img.data[4 * p + 3] = 255 * (1 - Math.exp(-counts[p] / scale));
    }
    octx.putImageData(img, 0, 0);
    matrixBitmap = off;
  }

  function drawMatrix(alpha) {
    if (!matrixBitmap) buildMatrix();
    const g = matrixGeom();
    ctx.globalAlpha = alpha;
    ctx.drawImage(matrixBitmap, 0, 0, W, H);
    if (hoverCol >= 0) {
      ctx.fillStyle = INK; ctx.globalAlpha = 0.18 * alpha;
      ctx.fillRect(g.b.l + hoverCol * g.cw - 1, g.b.t, Math.max(2, g.cw + 2), g.b.b - g.b.t);
    }
    let lx = g.b.l, ly = g.b.t - 40;
    matrixGuides.forEach(i => {
      for (let c = 0; c < T; c++) {
        const j = colOrder[c], x = g.b.l + (c + 0.4) * g.cw, y = g.y(colFlip[j] * rating(i, j));
        ctx.globalAlpha = alpha;
        const gr = g.b.narrow ? 1.3 : 2;
        ctx.beginPath(); ctx.arc(x, y, gr + 0.9, 0, 6.2832); ctx.fillStyle = PAPER; ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, gr, 0, 6.2832); ctx.fillStyle = COLORS[dom[i]]; ctx.fill();
      }
      // key: coloured dot + name in ink
      ctx.font = LABEL_FONT;
      const tw = ctx.measureText(chars[i].n).width + 30;
      ctx.beginPath(); ctx.arc(lx + 5, ly, 5, 0, 6.2832); ctx.fillStyle = COLORS[dom[i]]; ctx.fill();
      text(chars[i].n, lx + 15, ly, "left", LABEL_FONT, alpha);
      lx += tw;
    });
  }

  // ---------- label placement ----------
  function placeLabels(L, list, forced, avoid, nums, within) {
    ctx.font = LABEL_FONT;
    const out = [];
    const boxes = list.map(i => ({ x: L.x[i] - L.r[i], y: L.y[i] - L.r[i], w: 2 * L.r[i], h: 2 * L.r[i], i }));
    if (avoid) boxes.push(avoid);
    const forcedSet = new Set(forced || []);
    const order = list.slice().sort((a, b) => (forcedSet.has(b) ? 1 : 0) - (forcedSet.has(a) ? 1 : 0));
    for (const i of order) {
      const str = chars[i].n, num = nums ? String(nums(i)) : undefined;
      let w = ctx.measureText(str).width, h = 14, nw = 0;
      if (nums) { ctx.font = BOX_FONT; w = ctx.measureText(str).width; ctx.font = NUM_FONT; nw = ctx.measureText(num).width; w += nw + 13; h = 20; ctx.font = LABEL_FONT; }
      const r = L.r[i] + 4;
      const x = L.x[i], y = L.y[i];
      const cand = [
        { dx: r, dy: 0, align: "left", bx: x + r, by: y - h / 2 },
        { dx: -r, dy: 0, align: "right", bx: x - r - w, by: y - h / 2 },
        { dx: 0, dy: -r - 6, align: "center", bx: x - w / 2, by: y - r - 6 - h / 2 },
        { dx: 0, dy: r + 7, align: "center", bx: x - w / 2, by: y + r + 7 - h / 2 },
      ];
      let chosen = null;
      for (const c of cand) {
        if (c.bx < 2 || c.bx + w > W - 2) continue;
        // keep boxed labels inside the plot circle, clear of the compass ring
        if (within && [[c.bx, c.by], [c.bx + w, c.by], [c.bx, c.by + h], [c.bx + w, c.by + h]]
          .some(q => Math.hypot(q[0] - within.cx, q[1] - within.cy) > within.r)) continue;
        if (boxes.some(b => b.i !== i && c.bx < b.x + b.w + 2 && c.bx + w + 2 > b.x && c.by < b.y + b.h && c.by + h > b.y)) continue;
        chosen = c; break;
      }
      if (!chosen && forcedSet.has(i)) chosen = cand[x > W / 2 ? 1 : 0];
      if (!chosen) continue;
      boxes.push({ x: chosen.bx, y: chosen.by, w, h });
      out.push({ i, text: str, dx: chosen.dx, dy: chosen.dy, align: chosen.align, num, w, nw });
    }
    return out;
  }

  // ---------- overlay ----------
  let overlayKey = null;
  function setOverlay(key, drawFn, instant) {
    if (key === overlayKey && !instant) return;
    overlayKey = key;
    const ms = instant || reduceMotion ? 0 : 400;
    svg.selectAll("g.layer").interrupt().classed("layer", false).transition().duration(ms).attr("opacity", 0).remove();
    if (!drawFn) return;
    const g = svg.append("g").attr("class", "layer").attr("opacity", 0)
      .attr("font-family", css.getPropertyValue("--sans")).attr("font-size", 13).attr("fill", INK);
    drawFn(g);
    g.transition().delay(ms ? 500 : 0).duration(ms).attr("opacity", 1);
  }

  // ---------- 3D views (turn version) ----------
  // A view is a rotation taking (dim 1, dim 2, dim 3) to (screen right, screen up, toward the reader),
  // stored as a quaternion [x, y, z, w] so that two views can be joined by one smooth turn.
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => { const m = Math.hypot(...a); return a.map(v => v / m); };
  function matToQuat(m) { // m: rows right, up, toward
    const [a, b, c, d, e, f, g, h, i] = m, tr = a + e + i;
    let q;
    if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(h - f) / s, (c - g) / s, (d - b) / s, s / 4]; }
    else if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; q = [s / 4, (b + d) / s, (c + g) / s, (h - f) / s]; }
    else if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; q = [(b + d) / s, s / 4, (f + h) / s, (c - g) / s]; }
    else { const s = Math.sqrt(1 + i - a - e) * 2; q = [(c + g) / s, (f + h) / s, s / 4, (d - b) / s]; }
    return q;
  }
  function quatToMat([x, y, z, w]) {
    return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
  }
  function slerp(a, b, t) {
    let dotp = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (dotp < 0) { b = b.map(v => -v); dotp = -dotp; }
    if (dotp > 0.9995) return unit(a.map((v, k) => v + (b[k] - v) * t));
    const th = Math.acos(dotp), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return a.map((v, k) => v * wa + b[k] * wb);
  }
  const viewQuat = (right, up) => matToQuat([...right, ...up, ...cross(right, up)]);
  const cornerToward = unit([0.55, -0.6, 0.58]), cornerRight = unit(cross([0, 0.45, 0.9], cornerToward));
  const VIEW3 = {
    "12": { q: viewQuat([1, 0, 0], [0, 1, 0]), plane: [0, 1] },   // Fool-Hero across, Angel-Demon up
    "13": { q: viewQuat([1, 0, 0], [0, 0, 1]), plane: [0, 2] },   // a quarter turn about the Fool-Hero axis
    "23": { q: viewQuat([0, 1, 0], [0, 0, 1]), plane: [1, 2] },   // then a quarter turn about the vertical
    "iso": { q: viewQuat(cornerRight, cross(cornerToward, cornerRight)), plane: null },
  };
  function setDepth(M) {
    for (let i = 0; i < N; i++) { const c = chars[i].c; depth[i] = (M[6] * c[0] + M[7] * c[1] + M[8] * c[2]) / 100; }
  }

  // the three axes, a dashed circle of radius 100 in each plane, and the six pole names
  function drawAxes3(alpha, pills) {
    const g = ringGeom(), M = quatToMat(curQ);
    const P = v => [g.cx + (M[0] * v[0] + M[1] * v[1] + M[2] * v[2]) / 100 * g.reach, g.cy - (M[3] * v[0] + M[4] * v[1] + M[5] * v[2]) / 100 * g.reach];
    if (!pills) {
      ctx.globalAlpha = alpha * 0.6; ctx.lineWidth = 1; ctx.strokeStyle = INK;
      for (let k = 0; k < 3; k++) {
        const a = [0, 0, 0], b = [0, 0, 0]; a[k] = -100; b[k] = 100;
        const pa = P(a), pb = P(b);
        ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
      }
      ctx.globalAlpha = alpha; ctx.strokeStyle = MUTED; ctx.setLineDash([3, 4]);
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        for (let s = 0; s <= 96; s++) {
          const t = s / 96 * 6.2832, v = [0, 0, 0];
          v[(k + 1) % 3] = 100 * Math.cos(t); v[(k + 2) % 3] = 100 * Math.sin(t);
          const p = P(v); if (s) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
        }
        ctx.globalAlpha = alpha * 0.45; ctx.stroke();
      }
      ctx.setLineDash([]);
      return;
    }
    const size = g.narrow ? 13 : 17;
    ctx.font = "700 " + size + "px " + DISPLAY; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (let p = 0; p < 6; p++) {
      const v = [0, 0, 0]; v[p >> 1] = (p % 2 ? 1 : -1) * 108;
      const s = P(v), away = Math.hypot(s[0] - g.cx, s[1] - g.cy) / g.reach;
      const fade = Math.max(0, Math.min(1, (away - 0.3) * 4)); // a pole pointing at the reader would sit on the data
      if (fade <= 0) continue;
      const w = ctx.measureText(POLES[p]).width + size * 1.3, h = size * 1.6;
      ctx.globalAlpha = alpha * fade;
      ctx.fillStyle = d3.interpolateRgb(SURFACE, COLORS[p])(0.34);
      ctx.beginPath(); ctx.roundRect(s[0] - w / 2, s[1] - h / 2, w, h, h / 2); ctx.fill();
      ctx.fillStyle = INK; ctx.fillText(POLES[p], s[0], s[1] + 1);
    }
  }

  function view3Layout(name) {
    const L = mk(), g = ringGeom(), view = VIEW3[name], M = quatToMat(view.q);
    for (let i = 0; i < N; i++) {
      const c = chars[i].c;
      L.x[i] = g.cx + (M[0] * c[0] + M[1] * c[1] + M[2] * c[2]) / 100 * g.reach;
      L.y[i] = g.cy - (M[3] * c[0] + M[4] * c[1] + M[5] * c[2]) / 100 * g.reach;
      L.r[i] = g.narrow ? 2.2 : 3; L.a[i] = 0.78; L.c[i] = dom[i];
    }
    guides.forEach(i => { L.a[i] = 1; });
    L.emph = guides; L.labels = placeLabels(L, guides, guides, null, null, view.plane ? { cx: g.cx, cy: g.cy, r: g.ringRadius } : null);
    L.legend = true; L.q = view.q;
    if (view.plane) { L.plane = true; L.overlay = dimsOverlay(view.plane[0], view.plane[1]); }
    else { L.depth = true; L.axes = true; L.overlay = ["none", null]; }
    return L;
  }

  // ---------- layouts ----------
  function cloud() {
    const L = mk(), b = box();
    const cx = (b.l + b.r) / 2, cy = (b.t + b.b) / 2;
    const R = Math.min(b.r - b.l, b.b - b.t) / 2, c = R / Math.sqrt(N);
    shuffled.forEach((i, k) => {
      const rad = c * Math.sqrt(k + 0.5), th = k * 2.39996323;
      L.x[i] = cx + rad * Math.cos(th); L.y[i] = cy + rad * Math.sin(th);
      L.r[i] = Math.max(1.4, c * 0.62); L.a[i] = 0.6; L.c[i] = NEUTRAL;
    });
    guides.forEach(i => { L.a[i] = 1; });
    L.emph = guides; L.labels = placeLabels(L, guides, guides);
    L.overlay = ["none", null];
    return L;
  }

  function traitLayout(j) {
    const L = mk(), b = box();
    const base = b.t + (b.b - b.t) * 0.82, wPlot = b.r - b.l, maxH = (b.b - b.t) * 0.72;
    let r = 4.5, bins, dd;
    for (; r >= 1; r -= 0.25) {
      dd = 2 * r + 0.6;
      bins = new Int16Array(Math.ceil(wPlot / dd) + 1);
      let peak = 0;
      for (let i = 0; i < N; i++) { const k = Math.floor((rating(i, j) + 0.5) * wPlot / dd); if (++bins[k] > peak) peak = bins[k]; }
      if (peak * dd <= maxH) break;
    }
    bins.fill(0);
    let lo = 0, hi = 0;
    for (let i = 0; i < N; i++) {
      const v = rating(i, j), k = Math.floor((v + 0.5) * wPlot / dd);
      L.x[i] = b.l + (k + 0.5) * dd; L.y[i] = base - (bins[k]++ + 0.5) * dd;
      L.r[i] = r; L.a[i] = 0.6; L.c[i] = NEUTRAL;
      if (v < rating(lo, j)) lo = i; if (v > rating(hi, j)) hi = i;
    }
    const em = Array.from(new Set(guides.concat([lo, hi])));
    em.forEach(i => { L.a[i] = 1; });
    L.emph = em; L.labels = placeLabels(L, em, em);
    L.overlay = ["trait" + j, g => {
      g.append("line").attr("x1", b.l).attr("x2", b.r).attr("y1", base + 6).attr("y2", base + 6).attr("stroke", MUTED);
      g.append("line").attr("x1", (b.l + b.r) / 2).attr("x2", (b.l + b.r) / 2).attr("y1", base + 2).attr("y2", base + 12).attr("stroke", MUTED);
      const fs = b.narrow ? 16 : 20;
      g.append("text").attr("x", b.l).attr("y", base + 34).attr("font-size", fs).attr("font-weight", 700).text("← " + traits[j][0]);
      g.append("text").attr("x", b.r).attr("y", base + 34).attr("font-size", fs).attr("font-weight", 700).attr("text-anchor", "end").text(traits[j][1] + " →");
      g.append("text").attr("x", (b.l + b.r) / 2).attr("y", base + 30).attr("text-anchor", "middle").attr("fill", MUTED).attr("font-size", 12).text("neutral");
    }];
    return L;
  }

  let lastTrait = 0;
  function matrixLayout() {
    const L = mk(), g = matrixGeom(), j = lastTrait, b = g.b;
    for (let i = 0; i < N; i++) {
      L.x[i] = b.l + (colOf[j] + 0.4) * g.cw; L.y[i] = g.y(colFlip[j] * rating(i, j));
      L.r[i] = 0.8; L.a[i] = 0; L.c[i] = NEUTRAL;
    }
    L.matrix = true;
    L.overlay = ["matrix", gg => {
      gg.append("text").attr("x", b.l).attr("y", b.b + 22).attr("fill", MUTED).text("464 trait pairs, most tied to Fool ⇔ Hero on the left →");
      gg.append("text").attr("transform", `translate(${b.l - 10},${b.b}) rotate(-90)`).attr("fill", MUTED).text("the word nearer Fool");
      gg.append("text").attr("transform", `translate(${b.l - 10},${b.t}) rotate(-90)`).attr("text-anchor", "end").attr("fill", MUTED).text("the word nearer Hero");
    }];
    return L;
  }

  // two overlapping traits and a rotatable axis
  const PA = traitIndex.get("cruel|kind"), PB = traitIndex.get("poisonous|nurturing");
  const pairStats = (() => {
    const ma = traitMean[PA], mb = traitMean[PB];
    let aa = 0, bb = 0, ab = 0;
    for (let i = 0; i < N; i++) { const a = rating(i, PA) - ma, b = rating(i, PB) - mb; aa += a * a; bb += b * b; ab += a * b; }
    return { ma, mb, aa, bb, ab, best: 0.5 * Math.atan2(2 * ab, aa - bb) };
  })();
  let pairTheta = 0, pairUpdate = null;
  const pairShare = th => {
    const c = Math.cos(th), s = Math.sin(th), p = pairStats;
    return (c * c * p.aa + 2 * c * s * p.ab + s * s * p.bb) / (p.aa + p.bb);
  };

  function pairLayout() {
    const L = mk(), b = box();
    const side = Math.min(b.r - b.l, b.b - b.t), cx = (b.l + b.r) / 2, cy = (b.t + b.b) / 2;
    const sx = v => cx + v * side, sy = v => cy - v * side;
    for (let i = 0; i < N; i++) {
      L.x[i] = sx(rating(i, PA)); L.y[i] = sy(rating(i, PB));
      L.r[i] = b.narrow ? 2 : 2.6; L.a[i] = 0.5; L.c[i] = NEUTRAL;
    }
    guides.forEach(i => { L.a[i] = 1; });
    L.emph = guides; L.labels = placeLabels(L, guides, guides);
    L.overlay = ["pair", g => {
      const h = side / 2;
      g.append("rect").attr("x", cx - h).attr("y", cy - h).attr("width", side).attr("height", side).attr("fill", "none").attr("stroke", LINE);
      g.append("text").attr("x", cx - h).attr("y", cy + h + 18).attr("font-weight", 700).text("← cruel");
      g.append("text").attr("x", cx + h).attr("y", cy + h + 18).attr("font-weight", 700).attr("text-anchor", "end").text("kind →");
      g.append("text").attr("transform", `translate(${cx - h - 8},${cy + h}) rotate(-90)`).attr("font-weight", 700).text("← poisonous");
      g.append("text").attr("transform", `translate(${cx - h - 8},${cy - h}) rotate(-90)`).attr("font-weight", 700).attr("text-anchor", "end").text("nurturing →");
      const line = g.append("line").attr("stroke", COLORS[3]).attr("stroke-width", 2.5);
      const handle = g.append("circle").attr("class", "handle").attr("r", 11).attr("fill", COLORS[3]).attr("stroke", PAPER).attr("stroke-width", 2);
      const read = g.append("text").attr("x", cx).attr("y", cy - h - 14).attr("text-anchor", "middle").attr("font-size", 16).attr("font-weight", 700);
      const ox = sx(pairStats.ma), oy = sy(pairStats.mb), len = h * 0.92;
      pairUpdate = () => {
        const c = Math.cos(pairTheta), s = Math.sin(pairTheta);
        line.attr("x1", ox - c * len).attr("y1", oy + s * len).attr("x2", ox + c * len).attr("y2", oy - s * len);
        handle.attr("cx", ox + c * len).attr("cy", oy - s * len);
        read.text("This axis captures " + Math.round(100 * pairShare(pairTheta)) + "% of the spread");
      };
      handle.call(d3.drag().on("drag", ev => { pairTheta = Math.atan2(-(ev.y - oy), ev.x - ox); pairUpdate(); }));
      pairUpdate();
    }];
    return L;
  }

  // The plane scenes follow the Archetypome's ousiogram: one archetype dimension across, one up, inside a
  // circle of radius 100 (a character's whole size), with the eight compass directions named on a ring.
  function ringGeom(rad = 100) {
    const narrow = W < 700;
    const size = narrow ? Math.min(W - 6, Math.max(250, H * 0.54)) : Math.min(W - 30, H - 16);
    const half = size / 2, cx = W / 2, cy = narrow ? 34 + half : H / 2;
    const font = narrow ? 13 : 18, bandHalf = 1.3 * font;
    const ringMiddle = half - bandHalf - 2, ringRadius = ringMiddle - bandHalf, reach = ringRadius - 6;
    return { narrow, half, cx, cy, font, ringMiddle, ringRadius, reach, sx: v => cx + v / rad * reach, sy: v => cy - v / rad * reach };
  }
  // The circle is radius 100 on planes of the primary dimensions (as on the Archetypome). The secondary
  // dimensions spread characters much less, so their planes zoom in to the data and say so.
  function planeRadius(kx, ky) {
    if (kx < 3 && ky < 3) return 100;
    return Math.ceil(d3.max(chars, c => Math.hypot(c.c[kx], c.c[ky])) * 1.03 / 5) * 5;
  }

  let densityBitmap = null;
  function buildDensity() {
    const G = 128, grid = new Float32Array(G * G), tmp = new Float32Array(G * G);
    for (let i = 0; i < N; i++) {
      const gx = Math.round((chars[i].c[0] + 100) / 200 * (G - 1)), gy = Math.round((100 - chars[i].c[1]) / 200 * (G - 1));
      if (gx >= 0 && gx < G && gy >= 0 && gy < G) grid[gy * G + gx] += 1;
    }
    const sigma = 3.6, R = 11, kernel = d3.range(-R, R + 1).map(k => Math.exp(-k * k / (2 * sigma * sigma)));
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      let v = 0; for (let k = -R; k <= R; k++) { const xx = x + k; if (xx >= 0 && xx < G) v += grid[y * G + xx] * kernel[k + R]; }
      tmp[y * G + x] = v;
    }
    let largest = 0;
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      let v = 0; for (let k = -R; k <= R; k++) { const yy = y + k; if (yy >= 0 && yy < G) v += tmp[yy * G + x] * kernel[k + R]; }
      grid[y * G + x] = v; if (v > largest) largest = v;
    }
    const off = document.createElement("canvas"); off.width = G; off.height = G;
    const octx = off.getContext("2d"), img = octx.createImageData(G, G);
    const ramp = d3.scaleLinear([0, 0.5, 1], OG.ramp).interpolate(d3.interpolateRgb);
    for (let p = 0; p < G * G; p++) {
      const level = Math.sqrt(grid[p] / largest), c = d3.rgb(ramp(level));
      img.data[4 * p] = c.r; img.data[4 * p + 1] = c.g; img.data[4 * p + 2] = c.b;
      img.data[4 * p + 3] = Math.round(255 * Math.min(1, level / 0.22));
    }
    octx.putImageData(img, 0, 0);
    densityBitmap = off;
  }

  function drawPlane(alpha, shade) {
    const g = ringGeom(), rad = Math.PI / 180;
    ctx.globalAlpha = alpha;
    for (let cone = 0; cone < 8; cone++) {
      ctx.beginPath(); ctx.moveTo(g.cx, g.cy);
      ctx.arc(g.cx, g.cy, g.reach, (cone * 45 - 22.5) * rad, (cone * 45 + 22.5) * rad); ctx.closePath();
      ctx.fillStyle = cone % 2 ? OG.coneB : OG.coneA; ctx.fill();
    }
    if (shade > 0.01) {
      if (!densityBitmap) buildDensity();
      ctx.save();
      ctx.beginPath(); ctx.arc(g.cx, g.cy, g.reach, 0, 6.2832); ctx.clip();
      ctx.globalAlpha = alpha * shade; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.drawImage(densityBitmap, g.cx - g.reach, g.cy - g.reach, 2 * g.reach, 2 * g.reach);
      ctx.restore();
    }
    ctx.globalAlpha = alpha;
    ctx.setLineDash([3, 4]); ctx.lineWidth = 1; ctx.strokeStyle = LINE;
    ctx.beginPath(); ctx.arc(g.cx, g.cy, g.reach, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
    ctx.lineWidth = 2; ctx.strokeStyle = INK;
    ctx.beginPath(); ctx.moveTo(g.cx - 14, g.cy); ctx.lineTo(g.cx + 14, g.cy); ctx.moveTo(g.cx, g.cy - 14); ctx.lineTo(g.cx, g.cy + 14); ctx.stroke();
  }

  let ringCounter = 0;
  function drawRing(g, geo, labels) {
    const { cx, cy, ringMiddle: middle } = geo, rad = Math.PI / 180;
    const polar = (r, deg) => [cx + r * Math.cos(deg * rad), cy + r * Math.sin(deg * rad)];
    const arcPath = (r, from, to, cw) => {
      const a = polar(r, from), b = polar(r, to);
      return `M${a[0].toFixed(2)},${a[1].toFixed(2)} A${r.toFixed(2)},${r.toFixed(2)} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${cw ? 1 : 0} ${b[0].toFixed(2)},${b[1].toFixed(2)}`;
    };
    const tint = (p, share) => d3.interpolateRgb(SURFACE, COLORS[p])(share);
    let fontScale = 1, placed = [], defs = null, prefix = "";
    for (let attempt = 0; attempt < 10; attempt++) {
      g.selectAll("g.ring").remove();
      const ring = g.append("g").attr("class", "ring");
      defs = ring.append("defs");
      prefix = "ring" + (++ringCounter) + "-";
      const textOnArc = (group, content, radius, angle, cw, font, id, weight) => {
        defs.append("path").attr("id", id).attr("d", arcPath(radius, cw ? angle - 80 : angle + 80, cw ? angle + 80 : angle - 80, cw));
        const t = group.append("text").attr("font-family", DISPLAY).attr("font-weight", weight).attr("font-size", font.toFixed(1));
        t.append("textPath").attr("href", "#" + id).attr("startOffset", "50%").attr("text-anchor", "middle").text(content);
        let len = 0;
        try { len = t.node().getComputedTextLength(); } catch (e) { len = 0; }
        return len || content.length * font * 0.55;
      };
      placed = labels.map((label, k) => {
        const cw = !(label.angle > 20 && label.angle < 160);
        const group = ring.append("g");
        const band = group.append("path").attr("fill", "none").attr("stroke-linecap", "round");
        const font = geo.font * fontScale;
        let length, outerWord = 0;
        if (label.lines && label.lines.length > 1) {
          // upright text reads top line first: along the top and sides that is the outer line, along the bottom the inner
          const outerR = cw ? middle + 0.12 * font : middle + 1.0 * font, innerR = cw ? middle - 1.0 * font : middle - 0.12 * font;
          outerWord = cw ? 0 : 1;
          length = Math.max(textOnArc(group, label.lines[0], cw ? outerR : innerR, label.angle, cw, font, prefix + k + "a", 600),
            textOnArc(group, label.lines[1], cw ? innerR : outerR, label.angle, cw, font, prefix + k + "b", 600));
        } else {
          length = textOnArc(group, label.lines ? label.lines[0] : label.text, cw ? middle - 0.36 * font : middle + 0.36 * font,
            label.angle, cw, font, prefix + k, label.lines ? 600 : 700);
        }
        return { label, band, font, width: 2.55 * font, halfSpan: (length / 2 + font * 0.3) / middle / rad, cw, outerWord };
      });
      const widest = d3.max(placed, d => d.halfSpan);
      placed.forEach(d => { d.halfSpan = widest; });
      if (2 * (widest + placed[0].width / 2 / middle / rad) + 2 <= 45) break;
      fontScale *= 0.94;
    }
    placed.forEach((d, k) => {
      const a = d.label.angle;
      d.band.attr("d", arcPath(middle, d.cw ? a - d.halfSpan : a + d.halfSpan, d.cw ? a + d.halfSpan : a - d.halfSpan, d.cw)).attr("stroke-width", d.width.toFixed(1));
      const cols = d.label.colours;
      if (cols.length === 1) d.band.attr("stroke", tint(cols[0], 0.34));
      else {
        const outer = middle + d.width / 2, id = prefix + "grad" + k;
        const grad = defs.append("radialGradient").attr("id", id).attr("gradientUnits", "userSpaceOnUse").attr("cx", cx).attr("cy", cy).attr("r", outer.toFixed(1));
        grad.append("stop").attr("offset", ((middle - 0.25 * d.font) / outer).toFixed(4)).attr("stop-color", tint(cols[1 - d.outerWord], 0.32));
        grad.append("stop").attr("offset", ((middle + 0.25 * d.font) / outer).toFixed(4)).attr("stop-color", tint(cols[d.outerWord], 0.32));
        d.band.attr("stroke", `url(#${id})`);
      }
    });
  }

  function ringLabels(kx, ky) {
    const left = 2 * kx, right = 2 * kx + 1, bottom = 2 * ky, top = 2 * ky + 1;
    const cardinal = (p, angle) => ({ angle, text: PLURAL[POLES[p]], colours: [p] });
    const corner = (a, b, angle) => {
      const hi = a > b ? a : b, lo = a > b ? b : a; // higher dimension first
      const cube = hi < 6 && lo < 6 ? CUBE[(POLES[hi] + "-" + POLES[lo]).replace(/ /g, "-")] : null;
      let lines = [POLES[hi].toLowerCase() + "-", PLURAL[POLES[lo]]];
      if (cube) { const w = cube.split(" "); lines = w.length > 1 ? [w[0], w.slice(1).join(" ")] : [cube]; }
      return { angle, lines, colours: [hi, lo] };
    };
    return [cardinal(right, 0), corner(right, bottom, 45), cardinal(bottom, 90), corner(left, bottom, 135),
      cardinal(left, 180), corner(left, top, 225), cardinal(top, 270), corner(right, top, 315)];
  }

  function dimsOverlay(kx, ky) {
    const rad = planeRadius(kx, ky);
    return ["ring" + kx + ky, g => {
      const geo = ringGeom();
      drawRing(g, geo, ringLabels(kx, ky));
      if (rad !== 100) g.append("text").attr("x", geo.cx + geo.half - 2).attr("y", geo.cy + geo.half - 4).attr("text-anchor", "end")
        .attr("fill", MUTED).attr("font-size", 12).text(`Zoomed in: circle radius ${rad}, not 100`);
    }];
  }

  function dimsLayout(kx, ky) {
    const L = mk(), g = ringGeom(planeRadius(kx, ky));
    for (let i = 0; i < N; i++) {
      L.x[i] = g.sx(chars[i].c[kx]); L.y[i] = g.sy(chars[i].c[ky]);
      L.r[i] = g.narrow ? 2.2 : 3; L.a[i] = 0.78; L.c[i] = dom[i];
    }
    guides.forEach(i => { L.a[i] = 1; });
    L.emph = guides; L.labels = placeLabels(L, guides, guides, null, null, { cx: g.cx, cy: g.cy, r: g.ringRadius });
    L.overlay = dimsOverlay(kx, ky); L.legend = true; L.plane = true;
    return L;
  }

  const poleCount = d3.rollup(d3.range(N), v => v.length, i => dom[i]);
  const pureCount = d3.rollup(d3.range(N).filter(i => chars[i].a.length === 1), v => v.length, i => dom[i]);
  const barOrder = d3.range(12).sort((a, b) => (poleCount.get(b) || 0) - (poleCount.get(a) || 0));

  function barsLayout(pure) {
    const L = mk(), b = box();
    const labelW = b.narrow ? 0 : 150, labelH = b.narrow ? 15 : 0;
    const x0 = b.l + labelW, barW = b.r - x0, top = b.t - 30, slot = (b.b + 30 - top) / 12;
    const maxN = d3.max(barOrder, p => poleCount.get(p) || 0);
    let rows = 1, dd = 0;
    for (let k = 1; k <= 14; k++) {
      const d = Math.min((slot - labelH - 5) / k, barW / Math.ceil(maxN / k));
      if (d > dd) { dd = d; rows = k; }
    }
    const members = d3.group(d3.range(N), i => dom[i]);
    barOrder.forEach((p, row) => {
      const list = (members.get(p) || []).slice().sort((i, j) =>
        (chars[i].a.length === 1 ? 0 : 1) - (chars[j].a.length === 1 ? 0 : 1) || chars[j].e - chars[i].e);
      const y0 = top + row * slot + labelH + (slot - labelH - rows * dd) / 2;
      list.forEach((i, m) => {
        L.x[i] = x0 + (Math.floor(m / rows) + 0.5) * dd; L.y[i] = y0 + ((m % rows) + 0.5) * dd;
        L.r[i] = Math.max(0.9, dd / 2 - 0.4); L.c[i] = p;
        L.a[i] = pure && chars[i].a.length > 1 ? 0.25 : 0.95;
      });
    });
    L.emph = [];
    L.overlay = ["bars" + (pure ? 1 : 0), g => {
      barOrder.forEach((p, row) => {
        const n = poleCount.get(p) || 0, np = pureCount.get(p) || 0;
        const label = POLES[p], num = pure ? `${np} pure of ${n}` : String(n);
        const y = top + row * slot;
        if (b.narrow) {
          const t = g.append("text").attr("x", x0).attr("y", y + 11).attr("font-size", 12);
          t.append("tspan").attr("font-weight", 700).text(label + " ");
          t.append("tspan").attr("fill", MUTED).text(num);
        } else {
          g.append("text").attr("x", x0 - 10).attr("y", y + slot / 2 - 7).attr("text-anchor", "end").attr("font-weight", 700).attr("dy", "0.35em").text(label);
          g.append("text").attr("x", x0 - 10).attr("y", y + slot / 2 + 9).attr("text-anchor", "end").attr("fill", MUTED).attr("font-size", 12).attr("dy", "0.35em").text(num);
        }
      });
    }];
    return L;
  }

  function storyLayout(sid) {
    const L = dimsLayout(0, 1), g = ringGeom();
    const far = Math.hypot(W, H) * 0.75;
    const cast = storyCast.get(sid) || [], inCast = new Set(cast);
    for (let i = 0; i < N; i++) {
      if (inCast.has(i)) { L.r[i] = g.narrow ? 4.5 : 5.5; L.a[i] = 1; continue; }
      let dx = L.x[i] - g.cx, dy = L.y[i] - g.cy; const m = Math.hypot(dx, dy) || 1;
      L.x[i] = g.cx + dx / m * far; L.y[i] = g.cy + dy / m * far; L.a[i] = 0;
    }
    L.emph = cast;
    L.labels = placeLabels(L, cast, [], null, i => Math.round(Math.hypot(chars[i].c[0], chars[i].c[1])), { cx: g.cx, cy: g.cy, r: g.ringRadius });
    L.title = stories[sid].title; L.shade = true;
    return L;
  }

  // ---------- builder ----------
  const quizState = { k: 12, values: new Map(), name: "" };
  function estimate() {
    const w = meta.quiz[quizState.k - 1].w, out = [0, 0, 0, 0, 0, 0];
    for (let q = 0; q < quizState.k; q++) {
      const j = meta.quiz[q].t, v = quizState.values.has(j) ? quizState.values.get(j) / 100 : traitMean[j];
      for (let d = 0; d < 6; d++) out[d] += w[q][d] * v;
    }
    for (let d = 0; d < 6; d++) out[d] += w[quizState.k][d];
    return out;
  }
  function tierOne(c) {
    const norm = Math.hypot(...c) || 1, e = c.map(v => (v / norm) ** 2);
    const order = d3.range(6).sort((a, b) => e[b] - e[a]);
    const group = [order[0]]; let sum = e[order[0]];
    for (const k of order.slice(1)) { if (e[k] >= sum / group.length / 2) { group.push(k); sum += e[k]; } else break; }
    return group.map(k => 2 * k + (c[k] > 0 ? 1 : 0));
  }
  function nearest(c, n) {
    return d3.range(N).map(i => [Math.hypot(...chars[i].c.map((v, d) => v - c[d])), i]).sort((a, b) => a[0] - b[0]).slice(0, n);
  }

  function buildLayout() {
    const L = dimsLayout(0, 1);
    for (let i = 0; i < N; i++) { L.a[i] = 0.3; L.r[i] *= 0.85; }
    L.emph = []; L.labels = [];
    if (quizState.values.size) {
      const c = estimate(), g = ringGeom(), near = nearest(c, 5).map(d => d[1]);
      const k = Math.min(1, 100 / (Math.hypot(c[0], c[1]) || 1)); // keep the marker inside the circle
      near.forEach(i => { L.a[i] = 1; L.r[i] = 5; });
      const p = tierOne(c);
      L.you = { x: g.sx(c[0] * k), y: g.sy(c[1] * k), c: p[0], name: quizState.name || "You" };
      L.emph = near;
      L.labels = placeLabels(L, near, [], { x: L.you.x - 40, y: L.you.y - 32, w: 80, h: 46, i: -1 });
    }
    return L;
  }

  function renderQuiz() {
    const root = d3.select("#quiz");
    const items = root.selectAll("div.q").data(meta.quiz.slice(0, quizState.k), d => d.t);
    const enter = items.enter().append("div").attr("class", "q");
    const ends = enter.append("div").attr("class", "ends");
    ends.append("span").text(d => traits[d.t][0]);
    ends.append("span").text(d => traits[d.t][1]);
    enter.append("input").attr("type", "range").attr("min", -50).attr("max", 50).attr("step", 1)
      .attr("aria-label", d => traits[d.t][0] + " to " + traits[d.t][1])
      .on("input", function (ev, d) { quizState.values.set(d.t, +this.value); updateBuild(); });
    items.exit().remove();
    root.selectAll("div.q").classed("unanswered", d => !quizState.values.has(d.t))
      .select("input").property("value", d => quizState.values.has(d.t) ? quizState.values.get(d.t) : 0);
    document.getElementById("more-traits").hidden = quizState.k >= 24;
  }

  function renderResult() {
    const el = document.getElementById("result");
    const who = quizState.name || "You";
    if (!quizState.values.size) { el.innerHTML = "<p class='fine'>Move a slider to start.</p>"; return; }
    const c = estimate(), p = tierOne(c), near = nearest(c, 5);
    const esc = s => s.replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
    const bars = meta.poles.map((pair, d) => {
      const v = Math.max(-100, Math.min(100, c[d])), col = COLORS[2 * d + (v > 0 ? 1 : 0)];
      const left = v < 0 ? 50 + v / 2 : 50, width = Math.abs(v) / 2;
      return `<span>${pair[0]}</span><span class="track"><b style="left:${left}%;width:${width}%;background:${col}"></b></span><span>${pair[1]}</span>`;
    }).join("");
    el.innerHTML = `<h3>${esc(who)}: ${quizState.values.size} of ${quizState.k} traits answered</h3>
      <div class="pills">${p.map(q => `<span style="background:${COLORS[q]}">${POLES[q]}</span>`).join("")}</div>
      <div class="dimbars">${bars}</div>
      <div>Closest characters:</div>
      <ol>${near.map(([, i]) => `<li>${esc(chars[i].n)} <i>${esc(stories[chars[i].s].title)}, ${archetypeName(chars[i])}</i></li>`).join("")}</ol>`;
  }

  function updateBuild() {
    d3.select("#quiz").selectAll("div.q").classed("unanswered", d => !quizState.values.has(d.t));
    renderResult();
    if (spec && spec.type === "build") {
      const L = buildLayout();
      to.a = L.a; to.r = L.r; pos.a.set(L.a); pos.r.set(L.r);
      cur.emph = new Set(L.emph); cur.labels = L.labels; cur.you = L.you || null;
      if (!timer) draw();
    }
  }

  function hashFor(withResult) {
    const parts = [];
    if (quizState.name) parts.push("for=" + encodeURIComponent(quizState.name));
    if (withResult) {
      parts.push("k=" + quizState.k);
      parts.push("r=" + meta.quiz.slice(0, quizState.k).map(q => quizState.values.has(q.t) ? quizState.values.get(q.t) : "x").join("."));
    }
    return location.origin + location.pathname + "#" + parts.join("&");
  }
  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get("for")) { quizState.name = h.get("for").slice(0, 40); document.getElementById("who").value = quizState.name; }
    if (h.get("k") === "24") quizState.k = 24;
    if (h.get("r")) h.get("r").split(".").slice(0, quizState.k).forEach((v, q) => {
      if (v !== "x" && isFinite(+v)) quizState.values.set(meta.quiz[q].t, Math.max(-50, Math.min(50, +v)));
    });
    return h.has("for") || h.has("r");
  }
  async function copy(textToCopy) {
    const status = document.getElementById("copy-status");
    try { await navigator.clipboard.writeText(textToCopy); status.textContent = "Copied."; }
    catch (e) { window.prompt("Copy this link", textToCopy); }
    setTimeout(() => { status.textContent = ""; }, 2500);
  }

  // ---------- scenes ----------
  function layoutFor(s) {
    switch (s.type) {
      case "cloud": return cloud();
      case "trait": lastTrait = s.trait; return traitLayout(s.trait);
      case "matrix": return matrixLayout();
      case "pair": return pairLayout();
      case "view3": return view3Layout(s.view);
      case "dims12": return dimsLayout(0, 1);
      case "dims13": return dimsLayout(0, 2);
      case "dims45": return dimsLayout(3, 4);
      case "dims46": return dimsLayout(3, 5);
      case "bars": return barsLayout(s.pure);
      case "story": return storyLayout(s.story);
      case "build": return buildLayout();
    }
  }

  function apply(s, instant) {
    spec = s;
    hover = -1; hoverCol = -1; tooltip.hidden = true;
    freed = false; drag = null; resetButton.hidden = true;
    hint.hidden = s.type !== "view3"; canvas.classList.toggle("turnable", s.type === "view3");
    const L = layoutFor(s);
    setOverlay(L.overlay[0], L.overlay[1], instant);
    legend.hidden = !L.legend;
    go(L, instant);
  }

  function specFromStep(el) {
    const type = el.dataset.scene;
    if (type === "trait") return { type, trait: el.dataset.chosen ? +el.dataset.chosen : traitIndex.get(el.dataset.trait) };
    if (type === "view3") return { type, view: el.dataset.view };
    if (type === "bars") return { type, pure: el.dataset.pure === "1" };
    if (type === "story") return { type, story: el.dataset.chosen ? +el.dataset.chosen : stories.findIndex(st => st.title === el.dataset.story) };
    return { type };
  }

  // ---------- chrome ----------
  legend.innerHTML = POLES.map((p, k) => `<span><i style="background:${COLORS[k]}"></i>${p}</span>`).join("");

  (function scree() {
    const w = 340, h = 150, m = { l: 4, r: 4, t: 16, b: 20 }, v = meta.variance;
    const x = d3.scaleBand(d3.range(v.length), [m.l, w - m.r]).paddingInner(0.18);
    const y = d3.scaleLinear([0, d3.max(v)], [h - m.b, m.t]);
    const s = d3.select("#scree").append("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("role", "img")
      .attr("aria-label", "Share of spread by dimension: " + v.slice(0, 6).map((d, i) => `${i + 1}: ${d}%`).join(", "));
    s.selectAll("rect").data(v).join("rect").attr("x", (d, i) => x(i)).attr("width", x.bandwidth())
      .attr("y", d => y(d)).attr("height", d => y(0) - y(d)).attr("rx", 2).attr("fill", (d, i) => (i < 6 ? INK : "#b9b7cc"))
      .append("title").text((d, i) => `Dimension ${i + 1}: ${d}%`);
    s.selectAll("text.v").data(v.slice(0, 6)).join("text").attr("class", "v").attr("x", (d, i) => x(i) + x.bandwidth() / 2)
      .attr("y", d => y(d) - 4).attr("text-anchor", "middle").attr("font-size", 10).attr("fill", INK).text(d => Math.round(d) + "%");
    s.selectAll("text.n").data(v).join("text").attr("class", "n").attr("x", (d, i) => x(i) + x.bandwidth() / 2)
      .attr("y", h - 6).attr("text-anchor", "middle").attr("font-size", 9).attr("fill", MUTED).text((d, i) => (i < 6 || (i + 1) % 5 === 0 ? i + 1 : ""));
  })();

  const traitSelect = d3.select("#trait-select");
  traitSelect.selectAll("option").data(d3.range(T).sort((a, b) => d3.ascending(traits[a][0].toLowerCase(), traits[b][0].toLowerCase())))
    .join("option").attr("value", d => d).text(d => traits[d][0] + " ⇔ " + traits[d][1]);
  traitSelect.property("value", traitIndex.get("cruel|kind")).on("change", function () {
    const el = this.closest(".step"); el.dataset.chosen = this.value;
    apply(specFromStep(el));
  });
  const storySelect = d3.select("#story-select");
  storySelect.selectAll("option").data(d3.range(stories.length)).join("option").attr("value", d => d)
    .text(d => `${stories[d].title} (${(storyCast.get(d) || []).length})`);
  storySelect.property("value", stories.findIndex(s => s.title === "Harry Potter")).on("change", function () {
    const el = this.closest(".step"); el.dataset.chosen = this.value;
    apply(specFromStep(el));
  });

  document.getElementById("snap-best").addEventListener("click", () => {
    const start = pairTheta;
    let end = pairStats.best;
    while (end - start > Math.PI / 2) end -= Math.PI;
    while (end - start < -Math.PI / 2) end += Math.PI;
    const tm = d3.timer(el => {
      const u = reduceMotion ? 1 : Math.min(1, el / 900);
      pairTheta = start + (end - start) * d3.easeCubicInOut(u);
      if (pairUpdate && overlayKey === "pair") pairUpdate();
      if (u >= 1) tm.stop();
    });
  });

  document.getElementById("who").addEventListener("input", function () { quizState.name = this.value.trim().slice(0, 40); updateBuild(); });
  document.getElementById("more-traits").addEventListener("click", () => { quizState.k = 24; renderQuiz(); updateBuild(); });
  document.getElementById("reset-quiz").addEventListener("click", () => { quizState.values.clear(); quizState.k = 12; renderQuiz(); updateBuild(); });
  document.getElementById("copy-blank").addEventListener("click", () => copy(hashFor(false)));
  document.getElementById("copy-result").addEventListener("click", () => copy(hashFor(true)));

  // ---------- hover ----------
  function pointer(ev) {
    const rect = stage.getBoundingClientRect(), mx = ev.clientX - rect.left, my = ev.clientY - rect.top;
    if (spec && spec.type === "matrix") {
      const g = matrixGeom(), c = Math.floor((mx - g.b.l) / g.cw);
      const ok = c >= 0 && c < T && my > g.b.t - 10 && my < g.b.b + 10;
      hoverCol = ok ? c : -1;
      if (ok) {
        const j = colOrder[c], up = colFlip[j] > 0 ? 1 : 0;
        showTip(mx, Math.max(my, 60), `<b>${traits[j][up]}</b><i>↑ top of column</i><br><b>${traits[j][1 - up]}</b><i>↓ bottom</i>`);
      } else tooltip.hidden = true;
      if (!timer) draw();
      return;
    }
    let best = -1, bd = 16 * 16;
    for (let i = 0; i < N; i++) {
      if (pos.a[i] < 0.15) continue;
      const dx = pos.x[i] - mx, dy = pos.y[i] - my, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    if (best !== hover) { hover = best; if (!timer) draw(); }
    if (best < 0) { tooltip.hidden = true; return; }
    const c = chars[best];
    const sw = p => `<span class="sw" style="background:${COLORS[p]}"></span>${POLES[p]}`;
    showTip(pos.x[best], Math.max(pos.y[best], 70),
      `<b>${c.n}</b><i>${stories[c.s].title}</i><br>${c.a.map(sw).join(" ")}${c.b.length ? "<br><i>with</i> " + c.b.map(sw).join(" ") : ""}`);
  }
  function showTip(x, y, htmlText) {
    tooltip.innerHTML = htmlText; tooltip.hidden = false;
    tooltip.style.left = Math.max(125, Math.min(W - 125, x)) + "px"; tooltip.style.top = y + "px";
  }
  // ---------- free rotation of the 3D views ----------
  // Dragging a 3D view turns the cloud. The compass ring and cones belong to a face-on plane, so they
  // give way to the three axes until "Reset view" or the next step. Touch: sideways drags turn, vertical ones scroll.
  const hint = document.createElement("div");
  hint.className = "stagehint"; hint.hidden = true;
  hint.innerHTML = '<span>Drag to rotate</span> <button type="button" hidden>Reset view</button> · <a href="explorer.html">Open the 3D explorer</a>';
  stage.appendChild(hint);
  const resetButton = hint.querySelector("button");
  let drag = null, freed = false;
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  function showFree() {
    const M = quatToMat(curQ), g = ringGeom();
    setDepth(M);
    for (let i = 0; i < N; i++) {
      const c = chars[i].c;
      pos.x[i] = to.x[i] = g.cx + (M[0] * c[0] + M[1] * c[1] + M[2] * c[2]) / 100 * g.reach;
      pos.y[i] = to.y[i] = g.cy - (M[3] * c[0] + M[4] * c[1] + M[5] * c[2]) / 100 * g.reach;
    }
    draw();
  }
  canvas.addEventListener("pointerdown", ev => {
    if (!spec || spec.type !== "view3" || timer || !curQ) return;
    drag = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, moved: false };
  });
  window.addEventListener("pointermove", ev => {
    if (!drag || ev.pointerId !== drag.id) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) {
      drag.moved = true; hover = -1; tooltip.hidden = true;
      try { canvas.setPointerCapture(drag.id); } catch (e) { /* the drag still works without capture */ }
      canvas.classList.add("dragging");
      if (!freed) { // leave the face-on plane for the free 3D view
        freed = true; resetButton.hidden = false;
        setOverlay("none", null);
        cur.plane = 0; cur.axes = 1; cur.cue = 1; planeNow = 0; axesNow = 1; cueNow = 1;
        cur.labels = cur.labels.map(l => ({ ...l, dx: to.r[l.i] + 4, dy: 0, align: "left" }));
      }
    }
    drag.x = ev.clientX; drag.y = ev.clientY;
    const ay = dx * 0.008, ax = dy * 0.008; // about the screen's vertical, then its horizontal
    curQ = unit(qmul([Math.sin(ax / 2), 0, 0, Math.cos(ax / 2)], qmul([0, Math.sin(ay / 2), 0, Math.cos(ay / 2)], curQ)));
    cur.q = curQ;
    showFree();
  });
  const endDrag = ev => { if (drag && ev.pointerId === drag.id) { drag = null; canvas.classList.remove("dragging"); } };
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  resetButton.addEventListener("click", () => { if (spec && spec.type === "view3") apply(spec); });

  canvas.addEventListener("pointermove", ev => { if (!(drag && drag.moved)) pointer(ev); });
  canvas.addEventListener("pointerdown", pointer);
  canvas.addEventListener("pointerleave", () => { hover = -1; hoverCol = -1; tooltip.hidden = true; if (!timer) draw(); });

  // ---------- sizing and scroll ----------
  function resize() {
    W = stage.clientWidth; H = stage.clientHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    svg.attr("viewBox", `0 0 ${W} ${H}`);
    matrixBitmap = null;
    if (spec) apply(spec, true);
  }
  resize();
  const fromLink = readHash();
  renderQuiz(); renderResult();
  apply({ type: "cloud" }, true);

  const scroller = scrollama();
  scroller.setup({ step: ".step", offset: window.innerWidth < 900 ? 0.8 : 0.6 }).onStepEnter(({ element }) => {
    document.querySelectorAll(".step.is-active").forEach(el => el.classList.remove("is-active"));
    element.classList.add("is-active");
    apply(specFromStep(element));
  });
  let resizeTimer = null, lastW = window.innerWidth;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      // mobile browsers fire resize as the address bar hides; only relayout on real changes
      if (window.innerWidth === lastW && Math.abs(stage.clientHeight - H) < 120) return;
      lastW = window.innerWidth; resize(); scroller.resize();
    }, 150);
  });

  const stepParam = new URLSearchParams(location.search).get("step");
  const steps = document.querySelectorAll(".step");
  if (stepParam !== null && steps[+stepParam]) steps[+stepParam].scrollIntoView({ block: "center" });
  else if (fromLink) steps[steps.length - 1].scrollIntoView({ block: "start" });
})();
