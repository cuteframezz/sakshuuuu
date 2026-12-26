/*
 * Birthday intro
 * --------------
 * A self-playing "Happy Birthday" scene: bunting, balloons, presents dropping in, a big
 * three-tier cake with candles that light up and get blown out, a bouncing rainbow banner,
 * confetti and fireworks.
 *
 * How it works: the scene is drawn with normal canvas shapes into a small hidden canvas
 * (a few pixels per character), then every character cell is turned into an ASCII glyph
 * picked by brightness and coloured by the scene, exactly like the portrait does.
 *
 * Plain JavaScript, no libraries. Settings live in birthday-config.js.
 * Exposes window.BirthdayIntro = { play(opts), skip(), active }.
 */
(() => {
  "use strict";

  const cfg = Object.assign({
    name: "",
    wish: "~ make a wish and blow out the candles ~",
    after: "~ enjoy the memories ~",
    introSeconds: 14,
  }, window.BIRTHDAY_CONFIG || {});

  const canvas = document.getElementById("birthday");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const skipBtn = document.getElementById("skip");
  const soundBtn = document.getElementById("sound");

  const FONT = "'Courier New', ui-monospace, Menlo, monospace";
  const DISPLAY = "Impact, 'Arial Black', 'Helvetica Neue', Arial, sans-serif";
  const RAMP = "  .:-~=+*?!7%8@0";   // light -> dense (same idea as the portrait)
  const CHAR_ASPECT = 0.6;
  const SS = 4;                       // scene pixels per character (per side)
  const GROUND = 90;                  // y of the table top, in scene units (screen height = 100)
  const T_END = Math.max(8, cfg.introSeconds);
  const T_BLOW = T_END - 4.2;         // candles are blown out here
  const FADE_MS = 1300;

  // ---------- Helpers ----------
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const easeOutBack = (x) => { x = clamp(x, 0, 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const bounce = (x) => {
    x = clamp(x, 0, 1); const n = 7.5625, d = 2.75;
    if (x < 1 / d) return n * x * x;
    if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
    if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
    return n * (x -= 2.625 / d) * x + 0.984375;
  };
  const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const rand = Math.random;

  // ---------- Buffers: scene (4x) -> mid (2x) -> low (1 pixel per character) ----------
  const hi = document.createElement("canvas"), c = hi.getContext("2d");
  const mid = document.createElement("canvas"), mctx = mid.getContext("2d");
  const low = document.createElement("canvas"), lctx = low.getContext("2d", { willReadFrequently: true });
  const bloom = document.createElement("canvas"), bctx = bloom.getContext("2d");
  mctx.imageSmoothingQuality = lctx.imageSmoothingQuality = "high";

  let W = 0, H = 0, cols = 0, rows = 0, cellW = 0, cellH = 0, aw = 178, S = 1, narrow = false;
  let layout = [], stars = [], balloons = [], gifts = [];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cellH = clamp(Math.min(W, H) / 68, 8, 12.5); cellW = cellH * CHAR_ASPECT;
    cols = Math.ceil(W / cellW); rows = Math.ceil(H / cellH);
    hi.width = cols * SS; hi.height = rows * SS;
    mid.width = cols * 2; mid.height = rows * 2;
    low.width = cols; low.height = rows;
    bloom.width = Math.ceil(W / 4); bloom.height = Math.ceil(H / 4);
    aw = (100 * cols * cellW) / (rows * cellH);   // scene width in units (height is always 100)
    narrow = aw < 95;
    S = Math.min(1, (aw * (narrow ? 0.74 : 0.6)) / 50);   // cake scale
    buildLayout();
  }

  // Positions that depend on the window shape.
  function buildLayout() {
    // Banner text, fitted to the width.
    c.setTransform(1, 0, 0, 1, 0, 0);
    const lines = narrow ? [["HAPPY", 23, 0], ["BIRTHDAY", 35, 1]] : [["HAPPY BIRTHDAY", 24, 0]];
    if (cfg.name) lines.push([cfg.name.toUpperCase(), narrow ? 45 : 36, lines.length, true]);
    layout = lines.map(([text, y, order, isName]) => {
      c.font = `900 10px ${DISPLAY}`;
      const w10 = c.measureText(text).width || 1;
      const maxW = aw * (narrow ? 0.92 : 0.86);
      const cap = isName ? 8.5 : narrow ? 13 : 15.5;
      const fs = Math.min(cap, (10 * maxW * (isName ? 0.8 : 1)) / w10);
      const font = `900 ${fs}px ${DISPLAY}`;
      c.font = font;
      const total = c.measureText(text).width;
      const letters = [...text].map((ch, i) => ({
        ch, x: -total / 2 + c.measureText(text.slice(0, i)).width,
      }));
      return { text, y, order, fs, font, letters, isName: !!isName };
    });

    stars = Array.from({ length: Math.round(aw * 0.55) }, () => ({
      x: (rand() - 0.5) * aw, y: rand() * 78, s: 0.8 + rand() * 1.9, ph: rand() * 6.28, sp: 1.5 + rand() * 3,
    }));

    const hue = (i) => (i * 53 + 8) % 360;
    balloons = (narrow
      ? [[-0.8, 50], [0.8, 54], [-0.95, 72], [0.95, 76]]
      : [[-0.9, 40], [-0.76, 58], [-0.93, 70], [0.9, 42], [0.77, 60], [0.94, 72]]
    ).map(([fx, y], i) => ({ x: fx * aw / 2, y, hue: hue(i), delay: 0.5 + i * 0.22, ph: rand() * 6.28 }));

    // [x, stacked-on height, w, h, [light, dark, ribbon], delay, skip when narrow]
    const k = narrow ? S * 0.7 : S;       // presents are a bit smaller than the cake on narrow screens
    const half = aw / 2 / k;
    const P = [
      [-37, 0, 17, 13, ["#ff6b6b", "#c1121f", "#ffd166"], 0.5],
      [-54, 0, 12, 9, ["#6ab8ff", "#1d4ed8", "#ffffff"], 0.85, true],
      [-37, 16.2, 10, 7, ["#ffe066", "#f59f00", "#ff4d8d"], 1.15],
      [38, 0, 15, 15, ["#b388ff", "#6a1fd0", "#ffd60a"], 0.65],
      [54, 0, 11, 10, ["#5eead4", "#0f9d8a", "#ff4d8d"], 0.95, true],
      [39, 18.2, 9, 6, ["#ffb067", "#e8590c", "#4dabf7"], 1.25],
    ];
    gifts = P.filter((p) => !(narrow && p[6])).map(([x, up, w, h, pal, delay]) => ({
      x: Math.sign(x) * Math.min(Math.abs(x), half - w / 2 - 1), up, w, h, pal, delay, k,
    }));
  }

  // ---------- Small drawing helpers (all in scene units) ----------
  function rr(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  function star4(x, y, r) {
    const k = r * 0.14;
    c.beginPath(); c.moveTo(x, y - r);
    c.quadraticCurveTo(x + k, y - k, x + r, y); c.quadraticCurveTo(x + k, y + k, x, y + r);
    c.quadraticCurveTo(x - k, y + k, x - r, y); c.quadraticCurveTo(x - k, y - k, x, y - r);
    c.fill();
  }
  // Round-shading overlay so tiers and boxes look rounded (this makes the ASCII shading pretty).
  function roundShade(x, y, w, h, r) {
    const g = c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, "rgba(0,0,0,0.30)"); g.addColorStop(0.22, "rgba(255,255,255,0.26)");
    g.addColorStop(0.55, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,0.38)");
    c.fillStyle = g; rr(x, y, w, h, r); c.fill();
  }
  function outline(w = 0.45) { c.strokeStyle = "#000"; c.lineWidth = w; c.lineJoin = "round"; c.stroke(); }

  // ---------- Moving things: confetti and fireworks ----------
  const COLORS = ["#ff4d6d", "#ffd166", "#06d6a0", "#4cc9f0", "#b388ff", "#ff9f1c", "#ffffff", "#ff70a6"];
  let parts = [], sparks = [], rainAcc = 0;

  function addConfetti(x, y, vx, vy) {
    if (parts.length > 520) return;
    parts.push({ x, y, vx, vy, rot: rand() * 6.28, vr: (rand() - 0.5) * 12, ph: rand() * 6.28,
      col: COLORS[(rand() * COLORS.length) | 0], w: 2.0 + rand() * 1.6, h: 1.1 + rand() * 0.8 });
  }
  function cannon(side) {   // shoots from a bottom corner toward the middle
    for (let i = 0; i < 70; i++) {
      const sp = 55 + rand() * 65, a = 0.05 + rand() * 0.75;
      addConfetti(side * (aw / 2 - 1), 99, -side * Math.sin(a) * sp, -Math.cos(a) * sp);
    }
  }
  function pop(x, y, n = 36) {
    for (let i = 0; i < n; i++) {
      const a = rand() * 6.28, sp = 15 + rand() * 40;
      addConfetti(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 12);
    }
  }
  function firework(x, y, hue = rand() * 360) {
    const n = 44;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rand() * 0.1, sp = 16 + rand() * 22;
      sparks.push({ x, y, px: x, py: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, age: 0, max: 1.1 + rand() * 0.7, hue: hue + rand() * 40 });
    }
  }
  const randFirework = () => firework((rand() - 0.5) * aw * 0.8, 14 + rand() * 34);

  function stepParticles(dt) {
    for (const p of parts) {
      p.vy += (30 - 2 * p.vy) * dt; p.vx += -1.4 * p.vx * dt;   // gravity with air drag: they float down
      p.x += (p.vx + Math.sin(p.ph * 2 + p.y * 0.1) * 3) * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt; p.ph += 6 * dt;
    }
    parts = parts.filter((p) => p.y < 106);
    for (const s of sparks) {
      s.px = s.x; s.py = s.y;
      s.vy += 16 * dt; s.vx *= Math.exp(-1.6 * dt); s.vy *= Math.exp(-1.1 * dt);
      s.x += s.vx * dt; s.y += s.vy * dt; s.age += dt;
    }
    sparks = sparks.filter((s) => s.age < s.max);
  }

  // ---------- The scene ----------
  function drawHaze(t, lit) {
    const f = smooth(0, 1.2, t);
    const blobs = [[-0.5, 0.0, "123,47,247", 0.30, 75], [0.5, 1.7, "255,45,149", 0.24, 70], [0, 3.1, "0,180,216", 0.17, 85]];
    for (const [bx, ph, rgb, a, r] of blobs) {
      const x = bx * aw * 0.5 + Math.sin(t * 0.13 + ph) * aw * 0.25, y = 50 + Math.cos(t * 0.11 + ph * 2) * 22;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rgb},${a * f})`); g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g; c.fillRect(-aw / 2, 0, aw, 100);
    }
    if (lit > 0.01) {   // warm candle light spilling over the scene
      const cy = GROUND - 42 * S, g = c.createRadialGradient(0, cy, 0, 0, cy, 62);
      g.addColorStop(0, `rgba(255,170,70,${0.42 * lit})`); g.addColorStop(1, "rgba(255,170,70,0)");
      c.fillStyle = g; c.fillRect(-aw / 2, 0, aw, 100);
    }
  }

  function drawStars(t) {
    const f = smooth(0, 1.5, t);
    c.fillStyle = "#fff4d0";
    for (const s of stars) {
      const tw = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);
      c.globalAlpha = f * (0.25 + 0.75 * tw);
      star4(s.x, s.y, s.s * (0.45 + 0.55 * tw));
    }
    c.globalAlpha = 1;
  }

  function drawBunting(t) {
    const a = smooth(0.2, 1.2, t); if (a <= 0) return;
    c.globalAlpha = a;
    const x0 = -aw / 2 - 2, x1 = aw / 2 + 2, y0 = -1, sag = 7;
    const at = (u) => [x0 + (x1 - x0) * u, y0 + 4 * sag * u * (1 - u)];
    c.strokeStyle = "rgba(255,255,255,0.75)"; c.lineWidth = 0.4; c.beginPath();
    for (let u = 0; u <= 1.001; u += 0.02) { const [x, y] = at(u); u ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.stroke();
    const n = Math.max(8, Math.round(aw / 9));
    for (let i = 0; i < n; i++) {
      const [x, y] = at((i + 0.5) / n), sway = Math.sin(t * 1.6 + i * 0.7) * 0.6;
      c.fillStyle = `hsl(${(i * 47 + 10) % 360},92%,62%)`;
      c.beginPath(); c.moveTo(x - 2.3, y); c.lineTo(x + 2.3, y); c.lineTo(x + sway, y + 5.4); c.closePath(); c.fill();
    }
    c.globalAlpha = 1;
  }

  function drawBalloons(t) {
    for (const b of balloons) {
      if (t < b.delay) continue;
      const e = easeOutCubic((t - b.delay) / 2.4);
      const x = b.x + Math.sin(t * 0.7 + b.ph) * 1.8, y = b.y + (1 - e) * (118 - b.y) + Math.sin(t * 0.9 + b.ph * 1.7) * 1.6;
      c.strokeStyle = "rgba(255,255,255,0.65)"; c.lineWidth = 0.4; c.beginPath(); c.moveTo(x, y + 6.8);
      for (let k = 1; k <= 12; k++) c.lineTo(x + Math.sin(k * 0.7 + t * 1.3 + b.ph) * 0.15 * k, y + 6.8 + k * 2);
      c.stroke();
      const g = c.createRadialGradient(x - 2.2, y - 2.6, 0.8, x, y, 7.4);
      g.addColorStop(0, `hsl(${b.hue},100%,90%)`); g.addColorStop(0.35, `hsl(${b.hue},95%,63%)`); g.addColorStop(1, `hsl(${b.hue},85%,36%)`);
      c.fillStyle = g; c.beginPath(); c.ellipse(x, y, 5.4, 6.8, 0, 0, 6.283); c.fill();
      c.fillStyle = `hsl(${b.hue},85%,38%)`;
      c.beginPath(); c.moveTo(x, y + 6.5); c.lineTo(x - 1, y + 8); c.lineTo(x + 1, y + 8); c.closePath(); c.fill();
    }
  }

  function drawFloor(t) {
    c.globalAlpha = smooth(0, 0.8, t);
    const g = c.createLinearGradient(0, GROUND, 0, 100);
    g.addColorStop(0, "#5a2b8f"); g.addColorStop(1, "#1f0e3a");
    c.fillStyle = g; c.fillRect(-aw / 2, GROUND, aw, 100 - GROUND);
    c.fillStyle = "#d2b3ff"; c.fillRect(-aw / 2, GROUND, aw, 0.5);
    c.globalAlpha = 1;
  }

  function drawFireworks() {
    c.globalCompositeOperation = "lighter"; c.lineCap = "round";
    for (const s of sparks) {
      const a = 1 - s.age / s.max;
      c.strokeStyle = `hsla(${s.hue},100%,${55 + 25 * a}%,${a})`; c.lineWidth = 1.3;
      c.beginPath(); c.moveTo(s.px - s.vx * 0.05, s.py - s.vy * 0.05); c.lineTo(s.x, s.y); c.stroke();
    }
    c.globalCompositeOperation = "source-over"; c.lineCap = "butt";
  }

  // One cake tier (drawn with its bottom-centre at 0,0; y goes up as negative).
  const TIERS = [
    { w: 50, h: 14, top: "#ff6f9f", bot: "#d02a69", ice: "#ffe3ee", dots: ["#fff", "#ffe066", "#7bdff2"], at: 1.3 },
    { w: 36, h: 12.5, top: "#ffe7a3", bot: "#e8a84a", ice: "#ff7fa8", dots: ["#d02a69", "#7a4222", "#06b58a"], at: 1.9 },
    { w: 23, h: 11, top: "#bf6a3a", bot: "#74381a", ice: "#ffe3ee", dots: ["#ff9ec0", "#ffe066", "#fff"], at: 2.5 },
  ];
  function drawTier(T, idx) {
    const { w, h } = T;
    const g = c.createLinearGradient(0, -h, 0, 0); g.addColorStop(0, T.top); g.addColorStop(1, T.bot);
    c.fillStyle = g; rr(-w / 2, -h, w, h, 2); c.fill();
    roundShade(-w / 2, -h, w, h, 2);
    rr(-w / 2, -h, w, h, 2); outline();
    // sprinkles
    const n = Math.round(w / 2.6);
    for (let k = 0; k < n; k++) {
      c.fillStyle = T.dots[k % T.dots.length];
      c.beginPath(); c.arc(-w / 2 + 2 + k * ((w - 4) / (n - 1)), -h * 0.55 + Math.sin(k * 1.7 + idx) * h * 0.13, 0.8, 0, 6.283); c.fill();
    }
    // piped border along the bottom
    c.fillStyle = T.ice;
    for (let x = -w / 2 + 1.6; x < w / 2 - 1; x += 2.7) { c.beginPath(); c.arc(x, -1.3, 1.25, 0, 6.283); c.fill(); }
    // dripping icing on top
    const cnt = Math.round(w / 4.6), step = w / cnt, top = -h + 2.2;
    c.beginPath(); c.moveTo(-w / 2, -h - 0.9); c.lineTo(w / 2, -h - 0.9); c.lineTo(w / 2, top);
    let x = w / 2;
    for (let i = 0; i < cnt; i++) {
      const d = top + 1.1 + hash(i, idx + 3) * 3.4;
      c.quadraticCurveTo(x - step * 0.05, d, x - step * 0.5, d);
      c.quadraticCurveTo(x - step * 0.95, d, x - step, top);
      x -= step;
    }
    c.closePath();
    const ig = c.createLinearGradient(0, -h - 1, 0, top + 4); ig.addColorStop(0, "#ffffff"); ig.addColorStop(1, T.ice);
    c.fillStyle = ig; c.fill(); outline(0.35);
  }

  function drawCake(t, lit, blowT) {
    c.save(); c.translate(0, GROUND); c.scale(S, S);
    // plate
    c.globalAlpha = smooth(0.8, 1.4, t);
    const pg = c.createLinearGradient(0, -1, 0, 3); pg.addColorStop(0, "#f4f4ff"); pg.addColorStop(1, "#8f95d6");
    c.fillStyle = pg; c.beginPath(); c.ellipse(0, 0.2, 31, 2.6, 0, 0, 6.283); c.fill();
    c.globalAlpha = 1;
    // tiers pop up one after another
    let yb = 0;
    TIERS.forEach((T, i) => {
      const x = (t - T.at) / 0.65;
      if (x > 0) {
        const p = easeOutBack(x);
        c.save(); c.translate(0, -yb); c.scale(0.88 + 0.12 * p, Math.max(p, 0.001)); drawTier(T, i); c.restore();
      }
      yb += T.h;
    });
    // candles + flames
    const base = -yb - 0.4, xs = [-9, -4.5, 0, 4.5, 9];
    xs.forEach((cx, i) => {
      const grow = smooth(2.9 + i * 0.1, 3.3 + i * 0.1, t);
      if (grow <= 0) return;
      const hh = 7.5 * grow;
      c.fillStyle = `hsl(${(i * 72 + 330) % 360},90%,68%)`; c.fillRect(cx - 0.95, base - hh, 1.9, hh);
      c.fillStyle = "rgba(255,255,255,0.9)";
      for (let k = 1; k < 4; k += 2) c.fillRect(cx - 0.95, base - hh * (k + 1) / 4, 1.9, hh / 4);
      c.strokeStyle = "#000"; c.lineWidth = 0.3; c.strokeRect(cx - 0.95, base - hh, 1.9, hh);
      c.fillStyle = "#222"; c.fillRect(cx - 0.15, base - hh - 0.8, 0.3, 0.8);   // wick

      const size = smooth(3.5 + i * 0.12, 3.9 + i * 0.12, t) * (1 - smooth(blowT + i * 0.08, blowT + i * 0.08 + 0.25, t));
      const wickY = base - hh - 0.8;
      if (size > 0.02) {
        const fl = 1 + 0.09 * Math.sin(t * 14 + i * 2.1) + 0.05 * Math.sin(t * 33 + i);
        const sway = Math.sin(t * 5 + i) * 0.35 + (t > blowT ? 1.5 : 0);
        const fh = 6.4 * fl * size, fw = 1.7 * size, fy = wickY - fh * 0.5 - 0.2;
        c.globalCompositeOperation = "lighter";
        const gl = c.createRadialGradient(cx, fy, 0, cx, fy, 11);
        gl.addColorStop(0, "rgba(255,190,80,0.65)"); gl.addColorStop(1, "rgba(255,190,80,0)");
        c.fillStyle = gl; c.beginPath(); c.arc(cx, fy, 11, 0, 6.283); c.fill();
        c.globalCompositeOperation = "source-over";
        const tipX = cx + sway * 0.6, tipY = fy - fh * 0.55;
        const fg = c.createLinearGradient(0, tipY, 0, fy + fh * 0.5);
        fg.addColorStop(0, "#ff7a00"); fg.addColorStop(0.5, "#ffc233"); fg.addColorStop(1, "#fff6c8");
        c.fillStyle = fg; c.beginPath(); c.moveTo(tipX, tipY);
        c.bezierCurveTo(cx + fw * 1.2, fy - fh * 0.1, cx + fw * 1.1, fy + fh * 0.5, cx, fy + fh * 0.5);
        c.bezierCurveTo(cx - fw * 1.1, fy + fh * 0.5, cx - fw * 1.2, fy - fh * 0.1, tipX, tipY); c.fill();
        c.fillStyle = "#fffbe0"; c.beginPath(); c.ellipse(cx, fy + fh * 0.22, fw * 0.45, fh * 0.28, 0, 0, 6.283); c.fill();
      }
      // a little smoke after the flame goes out
      const age = t - (blowT + 0.15 + i * 0.08);
      if (age > 0 && age < 2.6) {
        c.lineWidth = 0.7; c.lineCap = "round";
        for (let k = 0; k < 18; k++) {
          const a = (1 - age / 2.6) * (1 - k / 18) * 0.7;
          c.strokeStyle = `rgba(215,215,235,${a})`;
          const y0 = wickY - k * 0.9 - age * 3, y1 = wickY - (k + 1) * 0.9 - age * 3;
          c.beginPath();
          c.moveTo(cx + Math.sin(k * 0.6 + t * 3 + i) * (0.3 + k * 0.09), y0);
          c.lineTo(cx + Math.sin((k + 1) * 0.6 + t * 3 + i) * (0.3 + (k + 1) * 0.09), y1); c.stroke();
        }
        c.lineCap = "butt";
      }
    });
    c.restore();
  }

  function drawGift(g, t) {
    if (t < g.delay) return;
    const p = bounce((t - g.delay) / 0.95), { w, h } = g, [light, dark, rib] = g.pal;
    c.save(); c.translate(g.x * g.k, GROUND - g.up * g.k - (1 - p) * 85); c.scale(g.k, g.k);
    const body = c.createLinearGradient(0, -h, 0, 0); body.addColorStop(0, light); body.addColorStop(1, dark);
    c.fillStyle = body; rr(-w / 2, -h, w, h, 0.8); c.fill(); roundShade(-w / 2, -h, w, h, 0.8); rr(-w / 2, -h, w, h, 0.8); outline();
    c.fillStyle = body; rr(-w / 2 - 0.9, -h - 3.2, w + 1.8, 3.4, 0.8); c.fill(); roundShade(-w / 2 - 0.9, -h - 3.2, w + 1.8, 3.4, 0.8);
    rr(-w / 2 - 0.9, -h - 3.2, w + 1.8, 3.4, 0.8); outline();
    c.fillStyle = rib; c.fillRect(-w * 0.1, -h - 3.2, w * 0.2, h + 3.2);
    c.save(); c.translate(0, -h - 3.2); c.scale(w / 15 + 0.3, w / 15 + 0.3);
    for (const s of [-1, 1]) {
      c.save(); c.rotate(s * 0.55); c.fillStyle = rib; c.beginPath(); c.ellipse(s * 2.5, -1.3, 2.8, 1.7, 0, 0, 6.283); c.fill(); outline(0.3); c.restore();
    }
    c.fillStyle = rib; c.beginPath(); c.arc(0, -0.5, 1.2, 0, 6.283); c.fill(); outline(0.3);
    c.restore(); c.restore();
  }

  function drawBanner(t) {
    for (const li of layout) {
      c.font = li.font; c.textBaseline = "alphabetic"; c.lineJoin = "round";
      li.letters.forEach((L, i) => {
        if (L.ch === " ") return;
        const x = (t - (3.0 + li.order * 0.9 + i * 0.08)) / 0.75;
        if (x <= 0) return;
        const y = li.y - (1 - bounce(x)) * 42 + (x >= 1 ? Math.sin(t * 2.6 + i * 0.55) * 0.6 : 0);
        c.globalAlpha = clamp(x * 3, 0, 1);
        c.lineWidth = li.fs * 0.11; c.strokeStyle = "#000"; c.strokeText(L.ch, L.x, y);
        const hue = (i * 28 + t * 60 + li.order * 90) % 360, g = c.createLinearGradient(0, y - li.fs * 0.75, 0, y);
        if (li.isName) { g.addColorStop(0, "#fff7c4"); g.addColorStop(1, "#ffb703"); }
        else { g.addColorStop(0, `hsl(${hue},100%,82%)`); g.addColorStop(1, `hsl(${hue},95%,52%)`); }
        c.fillStyle = g; c.fillText(L.ch, L.x, y);
      });
    }
    c.globalAlpha = 1;
  }

  function drawWish(t, blowT) {
    const show = (text, a) => {
      if (a <= 0.01) return;
      c.font = `400 5.2px ${DISPLAY}`;
      const fs = Math.min(5.2, 5.2 * (aw * 0.9) / (c.measureText(text).width || 1));
      c.font = `400 ${fs}px ${DISPLAY}`; c.textAlign = "center"; c.textBaseline = "middle";
      c.globalAlpha = a * (0.85 + 0.15 * Math.sin(t * 3)); c.fillStyle = "#ffe6f7";
      c.fillText(text, 0, 95.3); c.globalAlpha = 1; c.textAlign = "left";
    };
    show(cfg.wish, smooth(6, 7, t) * (1 - smooth(blowT - 0.2, blowT + 0.2, t)));
    show(cfg.after, smooth(blowT + 0.9, blowT + 1.7, t));
  }

  function drawConfetti() {
    for (const p of parts) {
      c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.scale(1, Math.cos(p.ph));
      c.fillStyle = p.col; c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); c.restore();
    }
  }

  function drawScene(t, dt) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
    c.fillStyle = "#000"; c.fillRect(0, 0, hi.width, hi.height);
    c.setTransform(hi.width / aw, 0, 0, hi.height / 100, hi.width / 2, 0);   // 1 unit = 1/100 of the screen height
    const lit = smooth(3.5, 4.2, t) * (1 - smooth(T_BLOW, T_BLOW + 0.6, t));
    drawHaze(t, lit); drawStars(t); drawBunting(t); drawBalloons(t); drawFloor(t); drawFireworks();
    for (const g of gifts) drawGift(g, t);
    drawCake(t, lit, T_BLOW);
    drawBanner(t); drawConfetti(); drawWish(t, T_BLOW);
  }

  // ---------- Scene -> characters ----------
  const QCOL = Array.from({ length: 4096 }, (_, k) => `rgb(${(k >> 8) * 17},${((k >> 4) & 15) * 17},${(k & 15) * 17})`);

  function toAscii(t) {
    mctx.drawImage(hi, 0, 0, mid.width, mid.height);
    lctx.drawImage(mid, 0, 0, cols, rows);
    const px = lctx.getImageData(0, 0, cols, rows).data;

    ctx.fillStyle = "#030306"; ctx.fillRect(0, 0, W, H);
    ctx.font = `bold ${cellH * 1.1}px ${FONT}`; ctx.textBaseline = "top";
    let last = -1;
    for (let r = 0; r < rows; r++) {
      for (let q = 0; q < cols; q++) {
        const i = (r * cols + q) * 4;
        let R = px[i], G = px[i + 1], B = px[i + 2];
        if (Math.max(R, G, B) < 34) continue;
        const grey = (R + G + B) / 3;   // a little more colour, like the portrait
        R = clamp(grey + (R - grey) * 1.35, 0, 255); G = clamp(grey + (G - grey) * 1.35, 0, 255); B = clamp(grey + (B - grey) * 1.35, 0, 255);
        const mx = Math.max(R, G, B, 1);
        const ink = clamp(0.5 * ((0.299 * R + 0.587 * G + 0.114 * B) / 255) + 0.5 * (mx / 255), 0, 1);
        const idx = Math.round(Math.pow(ink, 0.9) * (RAMP.length - 1));
        if (idx < 2) continue;
        const k = (35 + 220 * ink) / mx;   // keep the hue, set the brightness from the tone
        const key = ((Math.min(255, R * k) >> 4) << 8) | ((Math.min(255, G * k) >> 4) << 4) | (Math.min(255, B * k) >> 4);
        if (key !== last) { ctx.fillStyle = QCOL[key]; last = key; }
        ctx.fillText(RAMP[idx], q * cellW, r * cellH);
      }
    }

    // glow, vignette, fade in from black
    if ("filter" in ctx) {
      bctx.drawImage(canvas, 0, 0, bloom.width, bloom.height);
      ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.55; ctx.filter = "blur(6px)";
      ctx.drawImage(bloom, 0, 0, W, H); ctx.restore();
    }
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.68);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    const fadeIn = 1 - smooth(0, 0.8, t);
    if (fadeIn > 0) { ctx.fillStyle = `rgba(0,0,0,${fadeIn})`; ctx.fillRect(0, 0, W, H); }
  }

  // ---------- Music (a tiny "Happy Birthday" on the Web Audio API; browsers need a click first) ----------
  const SONG = [[392, .75], [392, .25], [440, 1], [392, 1], [523.25, 1], [493.88, 2],
                [392, .75], [392, .25], [440, 1], [392, 1], [587.33, 1], [523.25, 2],
                [392, .75], [392, .25], [783.99, 1], [659.25, 1], [523.25, 1], [493.88, 1], [440, 1],
                [698.46, .75], [698.46, .25], [659.25, 1], [523.25, 1], [587.33, 1], [523.25, 2]];
  let audio = null, soundOn = false, voices = [];
  function stopMelody() { for (const o of voices) { try { o.stop(); } catch (e) {} } voices = []; }
  function playMelody() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    audio = audio || new AC(); audio.resume(); stopMelody();
    let at = audio.currentTime + 0.1; const beat = 0.42;
    for (const [f, b] of SONG) {
      const d = b * beat * 0.95;
      for (const [mult, vol, type] of [[1, 0.2, "triangle"], [2, 0.05, "sine"]]) {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = type; o.frequency.value = f * mult;
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.02); g.gain.exponentialRampToValueAtTime(0.001, at + d);
        o.connect(g).connect(audio.destination); o.start(at); o.stop(at + d + 0.05); voices.push(o);
      }
      at += b * beat;
    }
  }
  if (soundBtn) soundBtn.addEventListener("click", () => {
    soundOn = !soundOn;
    soundBtn.textContent = soundOn ? "♪ music: on" : "♪ music: off";
    soundBtn.setAttribute("aria-pressed", String(soundOn));
    soundOn ? playMelody() : stopMelody();
  });

  // ---------- Playing the intro ----------
  let running = false, fading = false, fadeStart = 0, t0 = 0, lastNow = 0, events = [], opts = {}, raf = 0;

  function play(o = {}) {
    cancelAnimationFrame(raf);
    opts = o; resize();
    parts = []; sparks = []; rainAcc = 0; fading = false;
    events = [
      [4.4, () => { cannon(-1); cannon(1); }],
      [5.3, randFirework], [6.2, randFirework], [7.1, randFirework], [8.0, randFirework],
      [T_BLOW, () => { cannon(-1); cannon(1); randFirework(); }],
      [T_BLOW + 0.5, randFirework], [T_BLOW + 0.9, randFirework], [T_BLOW + 1.4, randFirework], [T_BLOW + 2.0, randFirework],
    ].map(([at, fn]) => ({ at, fn, done: false }));
    canvas.hidden = false; canvas.style.opacity = "1"; canvas.style.pointerEvents = "auto";
    if (skipBtn) skipBtn.hidden = false;
    running = true; t0 = lastNow = performance.now();
    if (soundOn) playMelody();
    raf = requestAnimationFrame(loop);
  }

  function beginFade(ms) {
    if (fading) return;
    fading = true; fadeStart = performance.now(); fadeMs = ms;
    canvas.style.pointerEvents = "none";
    if (skipBtn) skipBtn.hidden = true;
    if (opts.onFadeStart) opts.onFadeStart();   // the first photo starts building underneath
  }
  let fadeMs = FADE_MS;

  function loop(now) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(Math.max((now - lastNow) / 1000, 0), 0.05); lastNow = now;
    const t = Math.max((now - t0) / 1000, 0);

    for (const e of events) if (!e.done && t >= e.at) { e.done = true; e.fn(); }
    if (t > 5 && !fading) {   // a gentle confetti rain
      rainAcc += dt * (t > T_BLOW ? 34 : 16);
      while (rainAcc >= 1) { rainAcc--; addConfetti((rand() - 0.5) * aw, -3, (rand() - 0.5) * 6, 8 + rand() * 8); }
    }
    stepParticles(dt);
    drawScene(t, dt);
    toAscii(t);

    if (t >= T_END) beginFade(FADE_MS);
    if (fading) {
      const k = clamp((performance.now() - fadeStart) / fadeMs, 0, 1);
      canvas.style.opacity = String(1 - smooth(0, 1, k));
      if (k >= 1) { running = false; canvas.hidden = true; if (opts.onFinish) opts.onFinish(); }
    }
  }

  // Click / tap = party popper.
  canvas.addEventListener("pointerdown", (e) => {
    if (!running || fading) return;
    pop((e.clientX / W - 0.5) * aw, (e.clientY / H) * 100);
  });
  if (skipBtn) skipBtn.addEventListener("click", () => { if (running) beginFade(700); });
  window.addEventListener("resize", () => { if (running) resize(); });

  window.BirthdayIntro = {
    play,
    skip: () => { if (running) beginFade(700); },
    get active() { return running; },
  };
})();
