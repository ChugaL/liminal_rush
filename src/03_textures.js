// ===== procedural 64x64 textures (texture array) =====
const TS = 64;
const T = {}; // name -> layer index
const TEX_LIST = [];
function defTex(name, fn) { T[name] = TEX_LIST.length; TEX_LIST.push({ name, fn }); }
function buildTextures() {
  const n = TEX_LIST.length, data = new Uint8Array(TS * TS * 4 * n);
  TEX_LIST.forEach((t, li) => {
    const px = new Float32Array(TS * TS * 4);
    const api = {
      set(x, y, r, g, b, a = 255) { x = ((x % TS) + TS) % TS; y = ((y % TS) + TS) % TS; const o = (y * TS + x) * 4; px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = a; },
      get(x, y) { x = ((x % TS) + TS) % TS; y = ((y % TS) + TS) % TS; const o = (y * TS + x) * 4; return [px[o], px[o + 1], px[o + 2], px[o + 3]]; },
      mul(x, y, k) { x = ((x % TS) + TS) % TS; y = ((y % TS) + TS) % TS; const o = (y * TS + x) * 4; px[o] *= k; px[o + 1] *= k; px[o + 2] *= k; },
      fill(fnp) { for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) { const c = fnp(x, y); api.set(x, y, c[0], c[1], c[2], c[3] === undefined ? 255 : c[3]); } },
      rect(x0, y0, w, h, c) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) api.set(x, y, c[0], c[1], c[2], c[3] === undefined ? 255 : c[3]); },
      text(str, x, y, c, s = 1) { str = str.toUpperCase(); for (let i = 0; i < str.length; i++) { const g = FONT[str[i]]; if (!g) continue; for (let r = 0; r < 7; r++) for (let k = 0; k < 5; k++) if (g[r] & (16 >> k)) api.rect(x + (i * 6 + k) * s, y + r * s, s, s, c); } },
      rng: mulberry32(li * 7919 + 13),
    };
    t.fn(api, li);
    const off = li * TS * TS * 4;
    for (let i = 0; i < TS * TS * 4; i++) data[off + i] = clamp(Math.round(px[i]), 0, 255);
  });
  uploadTextures(TS, n, data);
}
const N = (x, y, s, f, per) => fbm(x * f, y * f, s, per ? per : 64 * f > 1 ? Math.round(64 * f) : 0, 4);
function grain(api, amt, seed = 1) { for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) api.mul(x, y, 1 - amt + amt * 2 * hash2(x, y, seed)); }

defTex("white", (a) => a.fill(() => [255, 255, 255]));
defTex("grain", (a) => a.fill((x, y) => { const v = 225 + 30 * hash2(x, y, 3); return [v, v, v]; }));
defTex("wallpaper", (a) => {
  a.fill((x, y) => {
    const stripe = x % 16 < 8 ? 1 : 0.9; const n = 0.85 + 0.25 * fbm(x / 16, y / 16, 5, 4);
    let r = 205 * stripe * n, g = 185 * stripe * n, b = 95 * stripe * n;
    const dx = (x % 16) - 8, dy = (y % 16) - 8; if (Math.abs(dx) + Math.abs(dy) === 4) { r *= 0.82; g *= 0.8; b *= 0.75; }
    const stain = fbm(x / 22, y / 22, 9, 3); if (stain > 0.62) { const k = 1 - (stain - 0.62) * 1.5; r *= k; g *= k; b *= k * 0.9; }
    return [r, g, b];
  }); grain(a, 0.06);
});
defTex("carpet", (a) => { a.fill((x, y) => { const n = 0.8 + 0.3 * fbm(x / 8, y / 8, 11, 8); const s = fbm(x / 30, y / 30, 4, 2) > 0.6 ? 0.78 : 1; const v = n * s; return [176 * v, 152 * v, 98 * v]; }); grain(a, 0.12, 4); });
defTex("ceiltile", (a) => { a.fill((x, y) => { let v = 200 + 18 * fbm(x / 6, y / 6, 2, 10); if (x % 32 === 0 || y % 32 === 0) v = 120; if (hash2(x, y, 7) > 0.93) v -= 40; return [v, v * 0.97, v * 0.86]; }); });
defTex("panel", (a) => { a.fill((x, y) => { let v = 255; if (x % 8 === 0 || y % 21 === 0) v = 205; if (x < 2 || y < 2 || x > 61 || y > 61) v = 150; return [v, v * 0.99, v * 0.92]; }); });
defTex("panel_off", (a) => { a.fill((x, y) => { let v = 120 + 20 * hash2(x, y, 3); if (x % 8 === 0 || y % 21 === 0) v = 90; if (x < 2 || y < 2 || x > 61 || y > 61) v = 70; return [v, v, v * 0.9]; }); });
defTex("concrete", (a) => {
  a.fill((x, y) => { const v = 115 * (0.75 + 0.45 * fbm(x / 10, y / 10, 21, 6)); return [v, v, v * 1.02]; }); grain(a, 0.1, 5);
  const r = a.rng; for (let k = 0; k < 4; k++) { let x = r() * 64, y = r() * 64, d = r() * TAU; for (let i = 0; i < 40; i++) { a.mul(x | 0, y | 0, 0.55); d += (r() - 0.5) * 0.9; x += Math.cos(d); y += Math.sin(d); } }
});
defTex("hazard", (a) => { a.fill((x, y) => { const s = ((x + y) >> 3) & 1; const w = 0.8 + 0.25 * fbm(x / 8, y / 8, 3, 8); return s ? [235 * w, 190 * w, 25 * w] : [25 * w, 25 * w, 25 * w]; }); grain(a, 0.12); });
defTex("asphalt", (a) => { a.fill((x, y) => { const v = 62 * (0.7 + 0.5 * fbm(x / 7, y / 7, 31, 9)); const oil = fbm(x / 20, y / 20, 6, 3) > 0.64 ? 0.6 : 1; return [v * oil, v * oil, v * oil * 1.05]; }); grain(a, 0.18, 8); });
defTex("officecarpet", (a) => { a.fill((x, y) => { const ch = ((x >> 1) + (y >> 1)) & 1 ? 1 : 0.88; const n = 0.85 + 0.25 * fbm(x / 9, y / 9, 41, 7); const v = ch * n; return [64 * v, 74 * v, 92 * v]; }); grain(a, 0.08); });
defTex("officewall", (a) => { a.fill((x, y) => { const v = 0.88 + 0.12 * fbm(x / 12, y / 3, 8, 5); return [178 * v, 176 * v, 164 * v]; }); grain(a, 0.05); });
defTex("laminate", (a) => { a.fill((x, y) => { const g = 0.9 + 0.1 * Math.sin(y * 0.7 + fbm(x / 16, y / 4, 5, 4) * 6); return [182 * g, 172 * g, 150 * g]; }); });
defTex("crt", (a) => {
  const r = a.rng; a.fill((x, y) => { const vig = 1 - Math.hypot(x - 32, y - 32) / 50; const sl = y % 2 ? 0.75 : 1; return [8 * vig, 40 * vig * sl, 22 * vig * sl]; });
  for (let row = 6; row < 56; row += 6) { let x = 6; while (x < 56) { const w = 2 + Math.floor(r() * 9); if (r() > 0.25) a.rect(x, row, Math.min(w, 58 - x), 2, [90, 255, 140]); x += w + 2; } }
  a.rect(8, 50, 5, 3, [200, 255, 200]);
});
defTex("crtcase", (a) => { a.fill((x, y) => { let v = 0.92 + 0.08 * hash2(x, y, 5); if (y > 50 && x % 6 < 3 && x > 8 && x < 56) v = 0.6; return [205 * v, 195 * v, 168 * v]; }); });
defTex("arcadecarpet", (a) => {
  a.fill((x, y) => { const n = 0.8 + 0.4 * hash2(x, y, 2); return [18 * n, 8 * n, 38 * n]; });
  const r = a.rng; const cols = [[255, 40, 200], [40, 230, 255], [255, 230, 40], [120, 255, 60], [255, 120, 30]];
  for (let k = 0; k < 26; k++) {
    const cx = r() * 64, cy = r() * 64, c = cols[k % cols.length], type = k % 3, s = 3 + r() * 5;
    if (type === 0) for (let i = 0; i < 24; i++) { const t = i / 24 * TAU; a.set(Math.round(cx + Math.cos(t) * s), Math.round(cy + Math.sin(t) * s), ...c); }
    else if (type === 1) for (let i = 0; i < 14; i++) a.set(Math.round(cx + i), Math.round(cy + Math.sin(i * 0.9) * 2), ...c);
    else for (let i = 0; i < 8; i++) { a.set(Math.round(cx + i), Math.round(cy), ...c); a.set(Math.round(cx + i / 2), Math.round(cy - i), ...c); a.set(Math.round(cx + 4 + i / 2), Math.round(cy - 8 + i), ...c); }
  }
});
defTex("cabinet", (a) => { a.fill((x, y) => { const s = ((x + y * 2) >> 3) % 4; const c = [[30, 10, 50], [140, 20, 160], [30, 10, 50], [20, 160, 200]][s]; const k = 0.85 + 0.15 * hash2(x, y, 9); return [c[0] * k, c[1] * k, c[2] * k]; }); });
defTex("arcadescreen", (a) => {
  a.fill((x, y) => [4, 2, 14]); const r = a.rng;
  const inv = [0b00100100, 0b01111110, 0b11011011, 0b11111111, 0b10111101, 0b10100101];
  for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 4; gx++) { const c = [[255, 60, 220], [60, 255, 120], [255, 240, 60]][gy]; for (let r2 = 0; r2 < 6; r2++) for (let b = 0; b < 8; b++) if (inv[r2] & (128 >> b)) a.set(6 + gx * 14 + b, 10 + gy * 11 + r2, ...c); }
  a.rect(26, 52, 10, 4, [60, 220, 255]); a.text("0420", 4, 2, [255, 255, 255]);
  for (let i = 0; i < 20; i++) a.set(Math.floor(r() * 64), Math.floor(r() * 64), 255, 255, 255);
});
defTex("lane", (a) => { a.fill((x, y) => { const board = x >> 3; const tone = 0.85 + 0.18 * hash2(board, 1, 4); const g = 0.94 + 0.06 * Math.sin(y * 0.4 + board * 3 + fbm(x / 8, y / 16, 3, 8) * 4); const v = tone * g; return [215 * v, 160 * v, 98 * v]; }); for (let y = 0; y < 64; y++) { a.mul(0, y, 0.7); } });
defTex("pooltile", (a) => { const r = a.rng; a.fill((x, y) => { if (x % 8 === 0 || y % 8 === 0) return [150, 160, 162]; const k = 0.94 + 0.06 * hash2(x >> 3, y >> 3, 5); return [238 * k, 244 * k, 246 * k]; }); for (let i = 0; i < 6; i++) { const tx = Math.floor(r() * 8) * 8, ty = Math.floor(r() * 8) * 8; for (let y = 1; y < 8; y++) for (let x = 1; x < 8; x++) a.set(tx + x, ty + y, 70, 160, 220); } });
defTex("pooltileblue", (a) => { a.fill((x, y) => { if (x % 8 === 0 || y % 8 === 0) return [180, 220, 235]; const k = 0.9 + 0.1 * hash2(x >> 3, y >> 3, 6); return [40 * k, 125 * k, 205 * k]; }); });
defTex("water", (a) => { a.fill((x, y) => { const k = Math.abs(Math.sin(fbm(x / 16, y / 16, 7, 4) * 9)); const l = Math.pow(1 - k, 6); return [90 + 165 * l, 170 + 85 * l, 210 + 45 * l]; }); });
defTex("lounger", (a) => { a.fill((x, y) => { const s = y % 8 < 5 ? 1 : 0.72; return [240 * s, 240 * s, 236 * s]; }); });
defTex("slide", (a) => { a.fill((x, y) => { const h = Math.abs(y - 20) < 4 ? 1.35 : 1; const seam = x % 32 === 0 ? 0.6 : 1; const v = h * seam * (0.92 + 0.08 * hash2(x, y, 3)); return [40 * v, 175 * v, 70 * v]; }); });
defTex("marketfloor", (a) => { a.fill((x, y) => { const ch = ((x >> 4) + (y >> 4)) & 1; if (x % 16 === 0 || y % 16 === 0) return [120, 120, 115]; const v = ch ? 228 : 196; const k = 0.95 + 0.05 * hash2(x, y, 2); return [v * k, v * k, v * 0.97 * k]; }); });
function productTex(a, kind) {
  const r = a.rng; a.fill(() => [30, 30, 34]);
  const pal = [[220, 40, 40], [250, 200, 30], [40, 90, 220], [60, 180, 70], [240, 120, 30], [200, 60, 180], [240, 240, 230], [120, 60, 30]];
  for (let lvl = 0; lvl < 3; lvl++) {
    const y0 = lvl * 21 + 2, h = 17; let x = 0;
    while (x < 64) {
      const w = kind === 2 ? 4 + Math.floor(r() * 3) : 6 + Math.floor(r() * 6); const c = pick.call(null, pal); const hh = h - Math.floor(r() * (kind === 2 ? 6 : 3));
      for (let yy = 0; yy < hh; yy++) for (let xx = 0; xx < w - 1; xx++) {
        let k = 1; if (yy < 3) k = 1.25; if (xx === 0) k *= 0.7;
        if (kind === 2 && yy < 4 && (xx === 0 || xx === w - 2)) continue;
        if (kind !== 2 && Math.abs(yy - hh / 2) < 2 && xx > 1 && xx < w - 3) k = 1.7;
        a.set(x + xx, y0 + h - hh + yy, c[0] * k, c[1] * k, c[2] * k);
      }
      x += w;
    }
    a.rect(0, y0 + h, 64, 2, [150, 152, 160]);
  }
}
defTex("products1", (a) => productTex(a, 0));
defTex("products2", (a) => productTex(a, 1));
defTex("products3", (a) => productTex(a, 2));
defTex("metal", (a) => { a.fill((x, y) => { const v = 0.85 + 0.15 * vnoise(x / 1.5, y / 12, 3, 0); return [150 * v, 154 * v, 160 * v]; }); });
defTex("milk", (a) => {
  a.fill(() => [150, 200, 225]);
  for (let gy = 0; gy < 2; gy++) for (let gx = 0; gx < 4; gx++) { const x0 = gx * 16 + 2, y0 = gy * 32 + 6; a.rect(x0 + 4, y0 - 4, 5, 4, [40, 80, 220]); a.rect(x0, y0, 13, 24, [248, 248, 244]); a.rect(x0, y0 + 9, 13, 6, gx % 2 ? [220, 40, 40] : [40, 90, 220]); a.rect(x0 + 1, y0 + 2, 2, 18, [255, 255, 255]); }
});
defTex("skin", (a) => { a.fill((x, y) => { const v = 34 * (0.7 + 0.6 * fbm(x / 6, y / 6, 13, 10)); return [v, v * 0.95, v * 1.1]; }); grain(a, 0.2, 2); });
defTex("bone", (a) => {
  a.fill((x, y) => { const v = 0.8 + 0.25 * fbm(x / 8, y / 8, 17, 8); return [225 * v, 212 * v, 182 * v]; });
  const r = a.rng; for (let k = 0; k < 6; k++) { let x = r() * 64, y = r() * 64, d = r() * TAU; for (let i = 0; i < 18; i++) { a.mul(x | 0, y | 0, 0.45); d += (r() - 0.5); x += Math.cos(d); y += Math.sin(d); } }
  for (let i = 0; i < 40; i++) a.mul(Math.floor(r() * 64), Math.floor(r() * 64), 0.5);
});
defTex("storm", (a) => { a.fill((x, y) => { const n = fbm(x / 20, y / 20, 51, 3.2, 5); const e = Math.pow(n, 2.2); return [30 + 70 * e, 28 + 60 * e, 40 + 80 * e]; }); });
defTex("sand", (a) => { a.fill((x, y) => { const rip = 0.9 + 0.1 * Math.sin((y + fbm(x / 16, y / 16, 4, 4) * 10) * 0.8); const v = rip * (0.85 + 0.2 * hash2(x, y, 9)); return [190 * v, 172 * v, 122 * v]; }); });
defTex("rock", (a) => { a.fill((x, y) => { const v = 0.6 + 0.6 * fbm(x / 9, y / 9, 61, 7); const moss = fbm(x / 14, y / 14, 3, 4.5) > 0.6; return moss ? [50 * v, 95 * v, 60 * v] : [78 * v, 82 * v, 86 * v]; }); grain(a, 0.15); });
defTex("kelp", (a) => {
  a.fill(() => [0, 0, 0, 0]);
  for (let b = 0; b < 3; b++) { const cx = 12 + b * 20; for (let y = 0; y < 64; y++) { const w = 3 + 2 * Math.sin(y * 0.35 + b); const xo = Math.sin(y * 0.15 + b * 2) * 3; for (let x = -w; x <= w; x++) { const g = 0.7 + 0.3 * hash2(x, y, b); a.set(Math.round(cx + xo + x), y, 60 * g, 170 * g, 70 * g, 255); } } }
});
defTex("fish", (a) => { a.fill((x, y) => { const s = Math.sin(x * 0.5) > 0.3 ? 0.55 : 1; const belly = y > 40 ? 1.15 : 1; const v = s * belly * (0.9 + 0.1 * hash2(x, y, 1)); return [230 * v, 230 * v, 230 * v]; }); });
defTex("shark", (a) => { a.fill((x, y) => { const t = y < 38 ? 1 : 0; const v = 0.9 + 0.1 * hash2(x, y, 4); return t ? [100 * v, 115 * v, 128 * v] : [225 * v, 228 * v, 230 * v]; }); });
defTex("flash", (a) => { a.fill((x, y) => { const dx = x - 31.5, dy = y - 31.5, r = Math.hypot(dx, dy) / 32, ang = Math.atan2(dy, dx); const spikes = Math.pow(Math.abs(Math.cos(ang * 3)), 18) * (1 - r) * 1.4; const core = Math.exp(-r * r * 12); const v = clamp(core + spikes, 0, 1) * 255; return [v, v, v, 255]; }); });
defTex("spark", (a) => { a.fill((x, y) => { const r = Math.hypot(x - 31.5, y - 31.5) / 32; const v = clamp(1 - r, 0, 1); return [255 * v, 255 * v, 255 * v, 255]; }); });
defTex("ray", (a) => { a.fill((x, y) => { const h = Math.pow(1 - y / 64, 1.6) * Math.pow(Math.sin(x / 64 * Math.PI), 2); return [255 * h, 255 * h, 255 * h, 255]; }); });
defTex("foam", (a) => { a.fill((x, y) => { const n = fbm(x / 8, y / 8, 5, 8); const v = n > 0.45 ? 245 : 120; return [v, v + 5, v + 10]; }); });
defTex("glass", (a) => { a.fill((x, y) => { const hl = Math.abs(x - y - 10) < 4 || Math.abs(x - y + 20) < 2 ? 1.8 : 1; return [40 * hl, 55 * hl, 70 * hl]; }); });
defTex("gunmetal", (a) => { a.fill((x, y) => { let v = 0.85 + 0.15 * hash2(x, y, 2); if (x < 2 || y < 2 || x > 61 || y > 61) v *= 1.6; return [58 * v, 60 * v, 68 * v]; }); });
// worn PS1 medkit: olive case, cream service label and a chunky red cross
defTex("medkit", (a) => {
  a.fill((x, y) => {
    const edge = x < 3 || y < 3 || x > 60 || y > 60;
    const seam = x === 8 || x === 55 || y === 8 || y === 55;
    const n = 0.88 + 0.18 * hash2(x, y, 74);
    if (edge) return [58 * n, 76 * n, 38 * n];
    if (seam) return [104 * n, 132 * n, 58 * n];
    return [142 * n, 168 * n, 72 * n];
  });
  // recessed cream label with a dark pixel border
  a.rect(13, 13, 38, 38, [38, 42, 30]);
  a.rect(15, 15, 34, 34, [218, 208, 174]);
  a.rect(17, 17, 30, 30, [238, 230, 196]);
  // red cross, intentionally blocky and slightly weathered
  a.rect(28, 19, 8, 26, [142, 38, 34]);
  a.rect(20, 28, 24, 8, [142, 38, 34]);
  a.rect(30, 19, 4, 26, [196, 54, 45]);
  a.rect(20, 30, 24, 4, [196, 54, 45]);
  a.rect(18, 18, 2, 28, [188, 178, 148]); a.rect(44, 18, 2, 28, [188, 178, 148]);
  a.rect(18, 18, 28, 2, [188, 178, 148]); a.rect(18, 44, 28, 2, [188, 178, 148]);
  a.text("MED", 20, 49, [36, 44, 31], 1);
  // tiny lime signal marks make it feel faintly bioluminescent rather than sterile
  for (const [x, y] of [[5, 18], [7, 22], [52, 38], [55, 42], [10, 52], [50, 12]]) a.rect(x, y, 3, 2, [185, 238, 92]);
  grain(a, 0.08, 75);
});
defTex("glove", (a) => { a.fill((x, y) => { const v = 0.8 + 0.3 * fbm(x / 5, y / 5, 7, 12.8); return [46 * v, 40 * v, 38 * v]; }); grain(a, 0.1); });
defTex("exit", (a) => { a.fill(() => [20, 200, 60]); a.text("EXIT", 9, 25, [235, 255, 235], 2); });
defTex("tire", (a) => { a.fill((x, y) => { const v = 22 + 14 * hash2(x, y, 4) + (x % 6 < 2 ? 10 : 0); return [v, v, v]; }); });
defTex("wood", (a) => { a.fill((x, y) => { const g = 0.85 + 0.15 * Math.sin(x * 0.6 + fbm(x / 8, y / 8, 9, 8) * 5); return [150 * g, 105 * g, 60 * g]; }); });
defTex("sign", (a) => { a.fill(() => [30, 70, 200]); a.text("AISLE", 3, 10, [255, 255, 255], 2); a.text("7", 26, 36, [255, 230, 60], 3); });
defTex("vent", (a) => { a.fill((x, y) => { const v = y % 6 < 3 ? 70 : 140; return [v, v, v + 5]; }); });
// ---- LEVEL SHOP (v1.4). Text comes from LOC / BALANCE (client only: the server never builds textures) ----
const _shopTxt = (k, d) => (typeof LOC !== "undefined" ? k(LOC) : d);
function texTextC(a, str, cx, y, c, s = 1) { str = String(str).toUpperCase(); a.text(str, Math.round(cx - (str.length * 6 * s - s) / 2), y, c, s); }
// soft glow behind bright pixel text (neon): text drawn in a dim colour around every lit pixel, then the core on top
function texGlowText(a, str, cx, y, core, glow, s = 1) { for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) texTextC(a, str, cx + dx, y + dy, glow, s); texTextC(a, str, cx, y, core, s); }
defTex("shopfloor", (a) => { a.fill((x, y) => { const ch = ((x >> 3) + (y >> 3)) & 1, n = 0.86 + 0.2 * fbm(x / 10, y / 10, 61, 6.4), sc = hash2(x, y, 62) > 0.985 ? 0.7 : 1;
  const c = ch ? [178, 160, 120] : [92, 70, 50]; if (x % 8 === 0 || y % 8 === 0) return [c[0] * 0.8 * n, c[1] * 0.8 * n, c[2] * 0.8 * n]; return [c[0] * n * sc, c[1] * n * sc, c[2] * n * sc]; }); grain(a, 0.07, 63); });
defTex("shopwall", (a) => { a.fill((x, y) => { const n = 0.9 + 0.12 * fbm(x / 14, y / 14, 64, 4.57); if (y >= 40) { const t = (x % 8 === 0 || y % 8 === 0) ? 0.72 : 1; return [118 * n * t, 140 * n * t, 112 * n * t]; }
  if (y >= 37) return [70, 48, 40]; const st = fbm(x / 20, y / 9, 65, 3.2) > 0.63 ? 0.8 : 1; return [196 * n * st, 180 * n * st, 142 * n * st]; }); grain(a, 0.05, 66); });
defTex("shopsign", (a) => { a.fill((x, y) => { const v = 10 + 6 * hash2(x, y, 67); return [v, v * 0.8, v]; });
  a.rect(2, 25, 60, 1, [120, 20, 40]); a.rect(2, 38, 60, 1, [120, 20, 40]); texGlowText(a, _shopTxt((L) => L.shop.signs.shop, "SHOP"), 32, 28, [255, 120, 140], [150, 18, 40]); });
function shopBoardTex(a, rows) { a.fill(() => [18, 16, 30]);
  rows.forEach((r, i) => { const y0 = i * 16; a.rect(0, y0, 64, 16, r.bg || [36, 28, 60]); a.rect(0, y0, 64, 1, [10, 8, 16]); a.rect(0, y0 + 15, 64, 1, [10, 8, 16]); a.rect(1, y0 + 1, 62, 1, r.edge || [255, 200, 60]);
    if (r.p) { texTextC(a, r.t, 32, y0 + 2, [245, 240, 225]); texTextC(a, r.p, 32, y0 + 9 - 1, [255, 214, 58]); } else texTextC(a, r.t, 32, y0 + 5, r.c || [245, 240, 225]); }); }
const _slotRow = (i) => { const k = BALANCE.shopSlots[i]; return { t: _shopTxt((L) => L.items[k].tag, k), p: BALANCE.items[k].price + " ◎" }; };
defTex("shopboard1", (a) => shopBoardTex(a, [0, 1, 2, 3].map(_slotRow)));
defTex("shopboard2", (a) => shopBoardTex(a, [_slotRow(4), { t: _shopTxt((L) => L.shop.signs.till, "TILL"), bg: [90, 20, 24] }, { t: _shopTxt((L) => L.shop.signs.exit, "EXIT"), bg: [16, 120, 50], edge: [200, 255, 210] },
  { t: _shopTxt((L) => L.shop.signs.open, "OPEN"), bg: [24, 60, 120] }]));
defTex("shopboard3", (a) => shopBoardTex(a, [_slotRow(5)]));
function shopTagTex(a, list) { a.fill(() => [40, 34, 20]);
  list.forEach((i, r) => { const y0 = r * 16, k = BALANCE.shopSlots[i]; if (!k) return; a.rect(1, y0 + 1, 62, 14, [246, 214, 70]); a.rect(1, y0 + 1, 62, 1, [255, 240, 150]); a.rect(1, y0 + 14, 62, 1, [170, 130, 30]);
    a.rect(2, y0 + 2, 3, 12, [210, 40, 30]); const pr = String(BALANCE.items[k].price), pw = pr.length * 12 - 2, x0 = Math.round(35 - (pw + 9) / 2);
    a.text(pr, x0, y0 + 1, [24, 18, 10], 2); // big price + a small copper coin (a plain "◎" at x2 read like a third zero)
    const cx = x0 + pw + 6, cy = y0 + 8; for (let yy = -3; yy <= 3; yy++) for (let xx = -3; xx <= 3; xx++) { const d = xx * xx + yy * yy; if (d <= 10) a.set(cx + xx, cy + yy, ...(d >= 7 ? [120, 50, 14] : xx === 0 && Math.abs(yy) <= 1 ? [250, 220, 120] : [196, 96, 30])); } }); }
defTex("tags1", (a) => shopTagTex(a, [0, 1, 2, 3]));
defTex("tags2", (a) => shopTagTex(a, [4]));
defTex("tags3", (a) => shopTagTex(a, [5]));
defTex("counterfront", (a) => { a.fill((x, y) => { const g = 0.85 + 0.15 * Math.sin(x * 0.5 + fbm(x / 8, y / 8, 68, 8) * 4); if (y < 6) return [70 * g, 22 * g, 18 * g]; if (y < 8) return [230, 180, 60];
  const pn = (x % 32 < 2 || y > 60) ? 0.6 : 1; return [120 * g * pn, 78 * g * pn, 50 * g * pn]; }); grain(a, 0.06, 69); });
defTex("vestfab", (a) => { a.fill((x, y) => { const v = 0.78 + 0.3 * fbm(x / 4, y / 4, 70, 16); const st = y % 16 < 2 ? 0.7 : 1; return [86 * v * st, 92 * v * st, 54 * v * st]; }); });
defTex("clapper", (a) => { a.fill(() => [16, 16, 18]); for (let y = 0; y < 64; y += 21) a.rect(0, y + 20, 64, 1, [200, 200, 190]);
  texTextC(a, _shopTxt((L) => L.items.take.tag, "TAKE"), 32, 8, [240, 240, 230]); texTextC(a, "2", 32, 30, [255, 60, 50], 3); texTextC(a, "1996", 32, 54, [180, 180, 170]); });
defTex("stripes", (a) => { a.fill((x, y) => (((x + y) >> 3) & 1 ? [235, 235, 228] : [18, 18, 20])); });
defTex("almond", (a) => { a.fill((x, y) => { if (y < 10 || y > 54) return [120, 170, 190]; const v = 0.92 + 0.08 * hash2(x, y, 71); return [226 * v, 206 * v, 160 * v]; });
  a.rect(0, 26, 64, 12, [150, 96, 50]); texTextC(a, "◎", 32, 14, [140, 90, 40]); texTextC(a, _shopTxt((L) => L.items.water.tag, "H2O"), 32, 29, [250, 238, 210]); });
defTex("cardboard", (a) => { a.fill((x, y) => { const v = 0.85 + 0.2 * fbm(x / 6, y / 6, 72, 10.7); if (Math.abs(y - 31) < 4) return [170 * v, 150 * v, 110 * v]; return [150 * v, 110 * v, 64 * v]; });
  a.rect(10, 44, 14, 2, [60, 40, 20]); a.rect(10, 48, 9, 2, [60, 40, 20]); });
defTex("poster", (a) => { // two posters side by side: left = coin sale, right = "open"
  a.fill((x, y) => { const n = 0.9 + 0.1 * hash2(x, y, 73); return x < 32 ? [196 * n, 40 * n, 36 * n] : [30 * n, 60 * n, 130 * n]; });
  a.rect(0, 0, 64, 2, [230, 220, 190]); a.rect(0, 62, 64, 2, [230, 220, 190]); a.rect(31, 0, 2, 64, [230, 220, 190]);
  const pa = _shopTxt((L) => L.shop.signs.posterA, ["", ""]), pb = _shopTxt((L) => L.shop.signs.posterB, ["", ""]);
  texTextC(a, "◎", 16, 8, [255, 220, 60], 2); texTextC(a, pa[0], 16, 30, [255, 240, 220]); texTextC(a, pa[1], 16, 42, [255, 220, 60]);
  texTextC(a, pb[0], 48, 8, [255, 255, 255], 2); texTextC(a, pb[1], 48, 30, [255, 220, 60]); a.rect(38, 44, 20, 10, [255, 220, 60]); a.rect(40, 46, 16, 6, [30, 60, 130]); });
