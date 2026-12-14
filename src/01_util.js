"use strict";
// ===== utils & math =====
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const rand = (a = 0, b = 1) => a + (b - a) * Math.random();
const randi = (a, b) => Math.floor(a + (b - a + 1) * Math.random());
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function hex(h) { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash2(x, y, s) { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, s, per) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const w = (i) => (per ? ((i % per) + per) % per : i);
  const a = hash2(w(xi), w(yi), s), b = hash2(w(xi + 1), w(yi), s), c = hash2(w(xi), w(yi + 1), s), d = hash2(w(xi + 1), w(yi + 1), s);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, y, s, per, oct = 4) { let v = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { v += a * vnoise(x * f, y * f, s + i * 17, per ? per * f : 0); n += a; a *= 0.5; f *= 2; } return v / n; }
const noise1 = (t, s) => vnoise(t, 0.5, s, 0) * 2 - 1;

// column-major mat4
const m4 = {
  create() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  identity(o) { o.fill(0); o[0] = o[5] = o[10] = o[15] = 1; return o; },
  mul(o, a, b) {
    const r = m4._t;
    for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++) {
      r[c * 4 + rr] = a[rr] * b[c * 4] + a[4 + rr] * b[c * 4 + 1] + a[8 + rr] * b[c * 4 + 2] + a[12 + rr] * b[c * 4 + 3];
    }
    o.set(r); return o;
  },
  _t: new Float32Array(16),
  perspective(o, fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2); o.fill(0); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = (2 * f * n) / (n - f); return o; },
  translate(m, x, y, z) { m[12] += m[0] * x + m[4] * y + m[8] * z; m[13] += m[1] * x + m[5] * y + m[9] * z; m[14] += m[2] * x + m[6] * y + m[10] * z; m[15] += m[3] * x + m[7] * y + m[11] * z; return m; },
  rotX(m, a) { const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 4; i++) { const y = m[4 + i], z = m[8 + i]; m[4 + i] = y * c + z * s; m[8 + i] = z * c - y * s; } return m; },
  rotY(m, a) { const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 4; i++) { const x = m[i], z = m[8 + i]; m[i] = x * c - z * s; m[8 + i] = x * s + z * c; } return m; },
  rotZ(m, a) { const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 4; i++) { const x = m[i], y = m[4 + i]; m[i] = x * c + y * s; m[4 + i] = y * c - x * s; } return m; },
  scale(m, x, y, z) { for (let i = 0; i < 4; i++) { m[i] *= x; m[4 + i] *= y; m[8 + i] *= z; } return m; },
  fromTY(o, x, y, z, yaw) { m4.identity(o); o[12] = x; o[13] = y; o[14] = z; if (yaw) m4.rotY(o, yaw); return o; },
  invRigid(o, m) {
    const x = m[12], y = m[13], z = m[14];
    o[0] = m[0]; o[1] = m[4]; o[2] = m[8]; o[3] = 0;
    o[4] = m[1]; o[5] = m[5]; o[6] = m[9]; o[7] = 0;
    o[8] = m[2]; o[9] = m[6]; o[10] = m[10]; o[11] = 0;
    o[12] = -(o[0] * x + o[4] * y + o[8] * z); o[13] = -(o[1] * x + o[5] * y + o[9] * z); o[14] = -(o[2] * x + o[6] * y + o[10] * z); o[15] = 1;
    return o;
  },
  // columns a,b,c (axes, already scaled) and translation p
  basis(o, ax, ay, az, bx, by, bz, cx, cy, cz, px, py, pz) {
    o[0] = ax; o[1] = ay; o[2] = az; o[3] = 0; o[4] = bx; o[5] = by; o[6] = bz; o[7] = 0;
    o[8] = cx; o[9] = cy; o[10] = cz; o[11] = 0; o[12] = px; o[13] = py; o[14] = pz; o[15] = 1; return o;
  },
  // euler (Y * X * Z) + scale
  euler(o, x, y, z, rx, ry, rz, sx, sy, sz) { m4.fromTY(o, x, y, z, ry); m4.rotX(o, rx); m4.rotZ(o, rz); m4.scale(o, sx, sy, sz); return o; },
};
// matrix stack (pre-allocated)
const MS = { st: [], sp: 0, init() { for (let i = 0; i < 32; i++) this.st.push(m4.create()); },
  push(m) { const t = this.st[this.sp++]; t.set(m); return t; }, pop() { this.sp--; } };
MS.init();

// beam / oriented box between points (thickness w)
const _bm = new Float32Array(16);
function beamMatrix(o, ax, ay, az, bx, by, bz, w, h) {
  let dx = bx - ax, dy = by - ay, dz = bz - az; const len = Math.hypot(dx, dy, dz) || 1e-4;
  dx /= len; dy /= len; dz /= len;
  // pick perpendicular
  let ux = 0, uy = 1, uz = 0; if (Math.abs(dy) > 0.9) { ux = 1; uy = 0; }
  let sx = dy * uz - dz * uy, sy = dz * ux - dx * uz, sz = dx * uy - dy * ux; const sl = Math.hypot(sx, sy, sz); sx /= sl; sy /= sl; sz /= sl;
  const tx = sy * dz - sz * dy, ty = sz * dx - sx * dz, tz = sx * dy - sy * dx;
  h = h || w;
  return m4.basis(o, sx * w, sy * w, sz * w, tx * h, ty * h, tz * h, dx * len, dy * len, dz * len, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
}

// ===== 5x7 bitmap font =====
const FONT = {};
(function () {
  const g = {
    A: "01110 10001 10001 11111 10001 10001 10001", B: "11110 10001 10001 11110 10001 10001 11110", C: "01110 10001 10000 10000 10000 10001 01110",
    D: "11110 10001 10001 10001 10001 10001 11110", E: "11111 10000 10000 11110 10000 10000 11111", F: "11111 10000 10000 11110 10000 10000 10000",
    G: "01110 10001 10000 10111 10001 10001 01111", H: "10001 10001 10001 11111 10001 10001 10001", I: "01110 00100 00100 00100 00100 00100 01110",
    J: "00111 00010 00010 00010 00010 10010 01100", K: "10001 10010 10100 11000 10100 10010 10001", L: "10000 10000 10000 10000 10000 10000 11111",
    M: "10001 11011 10101 10101 10001 10001 10001", N: "10001 10001 11001 10101 10011 10001 10001", O: "01110 10001 10001 10001 10001 10001 01110",
    P: "11110 10001 10001 11110 10000 10000 10000", Q: "01110 10001 10001 10001 10101 10010 01101", R: "11110 10001 10001 11110 10100 10010 10001",
    S: "01111 10000 10000 01110 00001 00001 11110", T: "11111 00100 00100 00100 00100 00100 00100", U: "10001 10001 10001 10001 10001 10001 01110",
    V: "10001 10001 10001 10001 10001 01010 00100", W: "10001 10001 10001 10101 10101 10101 01010", X: "10001 10001 01010 00100 01010 10001 10001",
    Y: "10001 10001 01010 00100 00100 00100 00100", Z: "11111 00001 00010 00100 01000 10000 11111",
    0: "01110 10001 10011 10101 11001 10001 01110", 1: "00100 01100 00100 00100 00100 00100 01110", 2: "01110 10001 00001 00010 00100 01000 11111",
    3: "11111 00010 00100 00010 00001 10001 01110", 4: "00010 00110 01010 10010 11111 00010 00010", 5: "11111 10000 11110 00001 00001 10001 01110",
    6: "00110 01000 10000 11110 10001 10001 01110", 7: "11111 00001 00010 00100 01000 01000 01000", 8: "01110 10001 10001 01110 10001 10001 01110",
    9: "01110 10001 10001 01111 00001 00010 01100", ".": "00000 00000 00000 00000 00000 01100 01100", ",": "00000 00000 00000 00000 01100 00100 01000",
    ":": "00000 01100 01100 00000 01100 01100 00000", "!": "00100 00100 00100 00100 00100 00000 00100", "?": "01110 10001 00001 00010 00100 00000 00100",
    "-": "00000 00000 00000 11111 00000 00000 00000", "+": "00000 00100 00100 11111 00100 00100 00000", "/": "00001 00010 00010 00100 01000 01000 10000",
    "%": "11001 11001 00010 00100 01000 10011 10011", "(": "00010 00100 01000 01000 01000 00100 00010", ")": "01000 00100 00010 00010 00010 00100 01000",
    "'": "00100 00100 01000 00000 00000 00000 00000", ">": "01000 00100 00010 00001 00010 00100 01000", "<": "00010 00100 01000 10000 01000 00100 00010",
    "#": "01010 01010 11111 01010 11111 01010 01010", "=": "00000 00000 11111 00000 11111 00000 00000", "_": "00000 00000 00000 00000 00000 00000 11111",
    "[": "01110 01000 01000 01000 01000 01000 01110", "]": "01110 00010 00010 00010 00010 00010 01110", "*": "00000 10101 01110 11111 01110 10101 00000",
    " ": "00000 00000 00000 00000 00000 00000 00000",
    // Cyrillic (shapes identical to Latin are aliased below)
    "Б": "11111 10000 10000 11110 10001 10001 11110", "Г": "11111 10000 10000 10000 10000 10000 10000", "Д": "00110 01010 01010 01010 01010 11111 10001",
    "Ё": "01010 00000 11111 10000 11110 10000 11111", "Ж": "10101 10101 10101 01110 10101 10101 10101", "З": "01110 10001 00001 00110 00001 10001 01110",
    "И": "10001 10001 10011 10101 11001 10001 10001", "Й": "01010 00100 10001 10011 10101 11001 10001", "Л": "00111 01001 01001 01001 01001 01001 10001",
    "П": "11111 10001 10001 10001 10001 10001 10001", "У": "10001 10001 10001 01111 00001 10001 01110", "Ф": "00100 01110 10101 10101 10101 01110 00100",
    "Ц": "10010 10010 10010 10010 10010 11111 00001", "Ч": "10001 10001 10001 01111 00001 00001 00001", "Ш": "10101 10101 10101 10101 10101 10101 11111",
    "Щ": "10101 10101 10101 10101 10101 11111 00001", "Ъ": "11000 01000 01000 01110 01001 01001 01110", "Ы": "10001 10001 10001 11101 10011 10011 11101",
    "Ь": "10000 10000 10000 11110 10001 10001 11110", "Э": "01110 10001 00001 00111 00001 10001 01110", "Ю": "10010 10101 10101 11101 10101 10101 10010",
    "Я": "01111 10001 10001 01111 00101 01001 10001",
    // punctuation + VHS/OSD symbols
    ";": "00000 01100 01100 00000 01100 00100 01000", '"': "01010 01010 00000 00000 00000 00000 00000", "|": "00100 00100 00100 00100 00100 00100 00100",
    "^": "00100 01010 10001 00000 00000 00000 00000", "~": "00000 00000 01000 10101 00010 00000 00000", "&": "01100 10010 10100 01000 10101 10010 01101",
    "@": "01110 10001 10111 10101 10111 10000 01110", "$": "00100 01111 10100 01110 00101 11110 00100",
    "•": "00000 00000 00100 01110 00100 00000 00000", "…": "00000 00000 00000 00000 00000 00000 10101", "°": "01100 10010 10010 01100 00000 00000 00000",
    "×": "00000 10001 01010 00100 01010 10001 00000", "→": "00000 00100 00010 11111 00010 00100 00000", "←": "00000 00100 01000 11111 01000 00100 00000",
    "↑": "00100 01110 10101 00100 00100 00100 00000", "↓": "00000 00100 00100 00100 10101 01110 00100", "▶": "10000 11000 11100 11110 11100 11000 10000",
    "◀": "00001 00011 00111 01111 00111 00011 00001", "■": "00000 11111 11111 11111 11111 11111 00000", "●": "00000 01110 11111 11111 11111 01110 00000",
    "★": "00100 00100 11111 01110 01110 11011 10001", "▮": "00000 01110 01110 01110 01110 01110 00000", "·": "00000 00000 00000 00100 00000 00000 00000", "✓": "00000 00001 00001 00010 10100 01000 00000",
    "⏸": "00000 11011 11011 11011 11011 11011 00000",
    "✚": "00000 00100 00100 11111 00100 00100 00000", "☠": "01110 11111 10101 11111 01110 01010 00000", "⚠": "00100 00100 01010 01010 10101 10001 11111",
    "◆": "00100 01110 11111 11111 11111 01110 00100", "◉": "00000 01110 11011 11011 11011 01110 00000", "▼": "00000 11111 11111 01110 01110 00100 00000", "▲": "00000 00100 01110 01110 11111 11111 00000",
  };
  const alias = { А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", Х: "X", "—": "-", "–": "-", "«": '"', "»": '"', "’": "'", "№": "#" };
  for (const k in alias) g[k] = g[alias[k]];
  for (const k in g) FONT[k] = g[k].split(" ").map((r) => parseInt(r, 2));
})();
const NARROW_SPACE = "\u2009";
function textWidth(str, s = 1) {
  str = String(str); if (!str.length) return -s; let w = 0;
  for (const ch of str) w += (ch === NARROW_SPACE ? 2 : 6) * s;
  return w - (str[str.length - 1] === NARROW_SPACE ? 0 : s);
}
// Draw cached pixel-font bitmaps. align: 0 left, 0.5 center, 1 right
// TXT.on: every drawn string records its box (used by the layout/overlap checker)
const TXT = { on: false, boxes: [], tag: "" };
// HUD text is mostly unchanged between frames. Keep each colour pass separate so
// fading labels blend their shadow and foreground exactly as before.
const TEXT_BITMAPS = new Map(), TEXT_BITMAP_LIMIT = 256;
function textBitmap(str, s, color) {
  const key = JSON.stringify([str, s, color]);
  let cv = TEXT_BITMAPS.get(key);
  if (cv) return cv;
  cv = document.createElement("canvas");
  cv.width = textWidth(str, s); cv.height = 7 * s;
  const c = cv.getContext("2d"); c.fillStyle = color;
  let gx = 0;
  for (let i = 0; i < str.length; i++) {
    if (str[i] === NARROW_SPACE) { gx += 2 * s; continue; }
    const gl = FONT[str[i]] || FONT["?"];
    for (let r = 0; r < 7; r++) {
      const row = gl[r]; if (!row) continue;
      for (let k = 0; k < 5; k++) if (row & (16 >> k)) c.fillRect(gx + k * s, r * s, s, s);
    }
    gx += 6 * s;
  }
  if (TEXT_BITMAPS.size >= TEXT_BITMAP_LIMIT) TEXT_BITMAPS.delete(TEXT_BITMAPS.keys().next().value);
  TEXT_BITMAPS.set(key, cv);
  return cv;
}
function drawText(ctx, str, x, y, s, color, align = 0, shadow = true) {
  str = String(str).toUpperCase();
  const w = textWidth(str, s);
  x = Math.round(x - w * align); y = Math.round(y);
  if (TXT.on && str.trim()) TXT.boxes.push({ x, y, w, h: 7 * s, t: str, g: TXT.tag });
  if (/[^ ]/.test(str)) {
    if (shadow) ctx.drawImage(textBitmap(str, s, "rgba(0,0,0,0.85)"), x + s, y + s);
    ctx.drawImage(textBitmap(str, s, color), x, y);
  }
  ctx.fillStyle = color;
  return w;
}
