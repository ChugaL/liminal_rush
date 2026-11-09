// ===== themes & level generation =====
// lighting: ambSky/ambGnd = hemisphere ambient, fog = [start, end] m, contrast pivots around `pivot` in the post pass (default 0.42;
// a lower pivot keeps the CRT contrast but crushes fewer shadows to pure black - used by the dark zones), `shade` = how much the
// shadow-bodied enemies pick up a faint cold glow so their silhouettes separate from the dark (parking, arcade)
const THEMES = [
  { id: "backrooms", name: "LEVEL 0", sub: "THE BACKROOMS", ceil: 3.0, fogCol: "#a08c44", fog: [2, 27], ambSky: "#6a5e36", ambGnd: "#40381f",
    pal: ["#ffe23d", "#ff7a1a"], eyes: [1, 0.95, 0.7], contrast: 1.32, sat: 0.8, tint: "#fff0cc", bloom: 0.65,
    floor: { layer: "carpet", su: 2 }, wall: { layer: "wallpaper", su: 1.5 }, ceilO: { layer: "ceiltile", su: 1 }, mix: { kick: "calm", hats: 8, pad: 1, cow: 1, arp: 0, lead: 0 }, amb: "hum" },
  { id: "parking", name: "LEVEL 2", sub: "UNDERGROUND PARKING", ceil: 3.2, fogCol: "#121419", fog: [2.5, 29], ambSky: "#30333f", ambGnd: "#1f2127",
    pal: ["#f6ff00", "#00e5ff"], eyes: [1, 1, 1], contrast: 1.44, pivot: 0.22, shade: 1, sat: 0.85, tint: "#e8f0ff", bloom: 0.9,
    floor: { layer: "asphalt", su: 2, gloss: 0.35 }, wall: { layer: "concrete", su: 2 }, ceilO: { layer: "concrete", su: 2, col: [0.55, 0.55, 0.58] }, mix: { kick: "drive", hats: 16, pad: 0, cow: 1, arp: 0, lead: 0 }, amb: "drip" },
  { id: "office", name: "LEVEL 5", sub: "RETRO OFFICE FLOOR", ceil: 2.8, fogCol: "#3b4236", fog: [2, 28], ambSky: "#545a51", ambGnd: "#31352e",
    pal: ["#39ff14", "#00ffd5"], eyes: [0.85, 1, 0.8], contrast: 1.38, sat: 0.75, tint: "#e9ffe6", bloom: 0.7,
    floor: { layer: "officecarpet", su: 2 }, wall: { layer: "officewall", su: 2 }, ceilO: { layer: "ceiltile", su: 1, col: [0.85, 0.9, 0.9] }, mix: { kick: "drive", hats: 8, pad: 1, cow: 0, arp: 1, lead: 0 }, amb: "buzz" },
  { id: "arcade", name: "LEVEL 9", sub: "ARCADE AND BOWLING", ceil: 3.6, fogCol: "#180b25", fog: [2.5, 31], ambSky: "#44245f", ambGnd: "#281535",
    pal: ["#ff2bd6", "#22e3ff"], eyes: [1, 1, 1], contrast: 1.4, pivot: 0.28, shade: 0.95, sat: 1.15, tint: "#ffe6ff", bloom: 1.1,
    floor: { layer: "arcadecarpet", su: 2 }, wall: { layer: "cabinet", su: 3, col: [0.45, 0.4, 0.5] }, ceilO: { layer: "ceiltile", su: 1, col: [0.25, 0.18, 0.35] }, mix: { kick: "drive", hats: 16, pad: 0, cow: 1, arp: 1, lead: 1 }, amb: "arcade" },
  { id: "pool", name: "LEVEL 37", sub: "THE POOLROOMS", ceil: 4.2, fogCol: "#9cc4c8", fog: [4, 34], ambSky: "#5a7478", ambGnd: "#3a5458",
    pal: ["#39ff88", "#ff4fd8"], eyes: [1, 0.3, 0.9], contrast: 1.18, sat: 1.0, tint: "#e4f4f4", bloom: 0.5, caustic: 0.25,
    floor: { layer: "pooltile", su: 1, gloss: 0.5 }, wall: { layer: "pooltile", su: 1 }, ceilO: { layer: "pooltile", su: 1 }, mix: { kick: "calm", hats: 8, pad: 1, cow: 0, arp: 1, lead: 0 }, amb: "drip" },
  { id: "market", name: "LEVEL 11", sub: "ENDLESS SUPERMARKET", ceil: 4.0, fogCol: "#a49c7a", fog: [3, 32], ambSky: "#6e6a56", ambGnd: "#4a4638",
    pal: ["#ff3b3b", "#3b8bff"], eyes: [1, 1, 1], contrast: 1.25, sat: 1.05, tint: "#ece4d0", bloom: 0.42,
    floor: { layer: "marketfloor", su: 1, gloss: 0.25 }, wall: { layer: "officewall", su: 2, col: [0.95, 0.93, 0.86] }, ceilO: { layer: "ceiltile", su: 1 }, mix: { kick: "drive", hats: 8, pad: 0, cow: 1, arp: 1, lead: 0 }, amb: "market" },
  { id: "under", name: "LEVEL ???", sub: "THE DEEP", ceil: 0, fogCol: "#083848", fog: [1.5, 25], ambSky: "#347a8a", ambGnd: "#14404c",
    pal: ["#00fff0", "#7d5cff"], eyes: [0.5, 1, 1], contrast: 1.27, pivot: 0.38, sat: 0.9, tint: "#d8ffff", bloom: 0.9, caustic: 1.0, gravity: 6,
    floor: { layer: "sand", su: 3 }, wall: { layer: "rock", su: 3 }, ceilO: null, mix: { kick: "calm", hats: 0, pad: 1, cow: 0, arp: 0, lead: 0 }, amb: "under" },
  { id: "storm", name: "LEVEL 0", sub: "CEILING BREACH", ceil: 3.0, fogCol: "#2b2416", fog: [6, 58], ambSky: "#524a38", ambGnd: "#30291c",
    pal: ["#ff2020", "#ffae00"], eyes: [1, 0.95, 0.7], contrast: 1.5, pivot: 0.38, sat: 0.8, tint: "#ffe0c8", bloom: 1.0,
    floor: { layer: "carpet", su: 2 }, wall: { layer: "wallpaper", su: 1.5 }, ceilO: null, mix: { kick: "drive", hats: 16, pad: 1, cow: 1, arp: 1, lead: 1, boss: 1 }, amb: "storm" },
  // 8: LEVEL SHOP (v1.4) - a fixed small store between zones: dim warm light, flickering panels, neon sign, no enemies
  { id: "shop", name: "МАГАЗИН", sub: "30 СЕКУНД НА ПОКУПКИ", ceil: 3.2, fogCol: "#241e14", fog: [3.5, 26], ambSky: "#5c4c36", ambGnd: "#382c1e",
    pal: ["#ffd23d", "#ff4a3a"], eyes: [1, 1, 1], contrast: 1.3, pivot: 0.3, sat: 0.92, tint: "#ffe6c4", bloom: 0.85,
    floor: { layer: "shopfloor", su: 2, gloss: 0.3 }, wall: { layer: "shopwall", su: 2 }, ceilO: { layer: "ceiltile", su: 1, col: [0.62, 0.56, 0.46] }, mix: { kick: "calm", hats: 0, pad: 1, cow: 0, arp: 0, lead: 0 }, amb: "shop" },
];
const SHOP_TI = 8;
// LEVEL SHOP layout (client + server): room interior cells x 19..36, z 22..35; goods on counters in BALANCE.shopSlots order;
// everybody spawns in one row near the entrance, facing the counters (yaw 0 = north)
const SHOP_ROOM = { x0: 19, x1: 37, z0: 22, z1: 36, sx: 28, sz: 33.2 };
// Weapons share the back row; upgrades and consumables stay on the front row.
// Keep the item indices stable for the network protocol and existing save/test data.
const SHOP_SLOTS = [{ x: 22, z: 29.5 }, { x: 22, z: 26.5 }, { x: 25, z: 26.5 }, { x: 28, z: 26.5 }, { x: 31, z: 26.5 }, { x: 28, z: 29.5 }, { x: 34, z: 29.5 }, { x: 31, z: 29.5 }, { x: 34, z: 26.5 }];
const SHOP_BOX = { hx: 0.95, hz: 0.5, h: 1.5 }; // aim box of one counter + its goods
// АВТОМАТ ГАЗВОДЫ (v2.1): the free cell of the west wall between the two shelf units (x 19, z 28), panel facing east;
// the aim box is the whole cell (its east face x = 20 is the solid face the aim ray stops at)
const SODA_POS = { x: 19.5, z: 28.5 }, SODA_BOX = { hx: 0.5, hz: 0.5, h: 1.95 };
function shopSpawnPos(i, n) { n = Math.max(1, n | 0); return { x: SHOP_ROOM.sx + (i - (n - 1) / 2) * 1.3, z: SHOP_ROOM.sz }; }
THEMES.forEach((t) => { t.fogRGB = hex(t.fogCol); t.ambSkyRGB = hex(t.ambSky); t.ambGndRGB = hex(t.ambGnd); t.tintRGB = hex(t.tint); t.palRGB = t.pal.map(hex); });

class Level {
  constructor(ti, opts) {
    this.ti = ti; this.th = THEMES[ti]; const n = LEVEL_N; this.N = n;
    this.topH = new Float32Array(n * n); this.wall = new Uint8Array(n * n); this.band = new Int16Array(n * n).fill(-1);
    this.panel = new Map(); this.props = []; this.bakeLights = []; this.dynLights = []; this.trans = []; this.decals = [];
    this.hasCeil = this.th.ceil > 0 && !opts.storm && ti !== 6; this.open = !!opts.open; this.ceilH = this.th.ceil || 12; this.wallH = this.th.ceil || 9;
    this.keeps = opts.keeps && opts.keeps.length ? opts.keeps : [opts.keep || { x: n / 2, z: n / 2 }]; this.keep = this.keeps[0]; this.storm = !!opts.storm; this.probe = new Float32Array(n * n * 3);
    this.gravity = this.th.gravity || 22; this.spawnCells = [];
  }
  idx(x, z) { return z * this.N + x; }
  inb(x, z) { return x >= 0 && z >= 0 && x < this.N && z < this.N; }
  inner(x, z) { return x >= 1 && z >= 1 && x < this.N - 1 && z < this.N - 1; }
  isKeep(x, z) { for (const k of this.keeps) if (Math.hypot(x + 0.5 - k.x, z + 0.5 - k.z) < 3.2) return true; return false; }
  keepDist(x, z) { let d = 1e9; for (const k of this.keeps) d = Math.min(d, Math.hypot(x - k.x, z - k.z)); return d; }
  free(x, z) { return this.inb(x, z) && this.topH[z * this.N + x] === 0; }
  h(x, z) { if (!this.inb(x, z)) return 99; return this.topH[z * this.N + x]; }
  setWall(x, z, h) { if (!this.inb(x, z)) return; const i = this.idx(x, z); this.wall[i] = 1; this.topH[i] = h || this.wallH; }
  clearCell(x, z) { if (!this.inner(x, z)) return; const i = this.idx(x, z); this.wall[i] = 0; this.topH[i] = 0; this.band[i] = -1; }
  reserve(x, z) { (this.resv || (this.resv = new Set())).add(this.idx(x, z)); } // free floor kept for a prop part that does not block (office chairs)
  // props bolted to the lid (lamp rows, hanging signs): the open КАССЕТНИК world has no ceiling to hold them
  ceilProp(fn) { if (!this.open && this.hasCeil) this.props.push(fn); }
  canPlace(x0, z0, w, d, m = 0) {
    for (let z = z0 - m; z < z0 + d + m; z++) for (let x = x0 - m; x < x0 + w + m; x++) { if (!this.inner(x, z) || this.topH[this.idx(x, z)] > 0 || this.isKeep(x, z) || (this.resv && this.resv.has(this.idx(x, z)))) return false; }
    return true;
  }
  occupy(x0, z0, w, d, h) { for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) if (this.inb(x, z)) this.topH[this.idx(x, z)] = Math.max(this.topH[this.idx(x, z)], h); }
  border() { const n = this.N; for (let i = 0; i < n; i++) { this.setWall(i, 0); this.setWall(i, n - 1); this.setWall(0, i); this.setWall(n - 1, i); } }
  seg(x, z, hor, len, h) { for (let i = 0; i < len; i++) { const wx = x + (hor ? i : 0), wz = z + (hor ? 0 : i); if (this.inner(wx, wz) && !this.isKeep(wx, wz)) this.setWall(wx, wz, h); } }
  bake(x, y, z, col, intensity, range) { this.bakeLights.push({ x, y, z, r: col[0] * intensity, g: col[1] * intensity, b: col[2] * intensity, range }); }
  dyn(x, y, z, col, intensity, range, flick = 0) { this.dynLights.push({ x, y, z, r: col[0], g: col[1], b: col[2], i: intensity, range, flick }); }
}

// ---------- prop builders ----------
const O = (layer, extra) => Object.assign({ layer: T[layer], uv: "local" }, extra || {});
function buildCar(mb, cx, cz, yaw, color) {
  const m = m4.fromTY(m4.create(), cx, 0, cz, yaw);
  mb.withXf(m, () => {
    const paint = O("grain", { col: color, gloss: 0.7 });
    mb.box(-0.9, 0.3, -2.1, 0.9, 0.95, 2.1, paint);
    const g = O("glass", { gloss: 1 });
    mb.box(-0.8, 0.95, -1.1, 0.8, 1.42, 0.9, Object.assign({}, paint, { faces: { px: g, nx: g, pz: g, nz: g } }));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb.box(sx * 0.95 - 0.13, 0, sz * 1.35 - 0.32, sx * 0.95 + 0.13, 0.62, sz * 1.35 + 0.32, O("tire"));
    for (const sx of [-1, 1]) { mb.box(sx * 0.6 - 0.18, 0.68, -2.14, sx * 0.6 + 0.18, 0.82, -2.1, O("white", { col: [1, 0.1, 0.1], em: 2.2 })); mb.box(sx * 0.6 - 0.18, 0.68, 2.1, sx * 0.6 + 0.18, 0.82, 2.14, O("white", { col: [1, 1, 0.85], em: 1.2 })); }
  });
}
function buildDesk(mb, x, z, yaw, L) {
  const m = m4.fromTY(m4.create(), x + 0.5, 0, z + 0.5, yaw);
  mb.withXf(m, () => {
    mb.box(-0.48, 0.72, -0.45, 0.48, 0.78, 0.45, O("laminate"));
    for (const sx of [-1, 1]) mb.box(sx * 0.43 - 0.03, 0, -0.4, sx * 0.43 + 0.03, 0.72, 0.4, O("metal", { col: [0.5, 0.5, 0.5] }), "px nx pz nz");
    mb.box(-0.45, 0.25, -0.45, 0.45, 0.72, -0.41, O("laminate", { col: [0.7, 0.7, 0.7] }));
    mb.box(-0.24, 0.78, -0.35, 0.24, 1.2, 0.1, O("crtcase"));
    mb.box(-0.17, 0.82, -0.44, 0.17, 1.13, -0.35, O("crtcase", { col: [0.85, 0.85, 0.85] }));
    mb.quad([-0.19, 0.83, 0.105], [0.38, 0, 0], [0, 0.33, 0], [0, 0, 1], O("crt", { em: 1.3, sp: 2 }));
    mb.box(-0.2, 0.78, 0.15, 0.2, 0.81, 0.33, O("crtcase", { col: [0.75, 0.75, 0.72] }));
    const ch = O("grain", { col: [0.14, 0.15, 0.2] }), qx = Math.floor(x + 0.5 + Math.sin(yaw) * 0.82), qz = Math.floor(z + 0.5 + Math.cos(yaw) * 0.82);
    if (!L || !L.inb(qx, qz) || !L.wall[L.idx(qx, qz)]) { // no chair half inside a wall (its cell can be walled up by the connectivity pass)
      mb.box(-0.22, 0.42, 0.62, 0.22, 0.48, 1.02, ch); mb.box(-0.22, 0.48, 0.98, 0.22, 1.0, 1.03, ch); mb.box(-0.03, 0, 0.79, 0.03, 0.42, 0.85, O("metal")); }
  });
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  if (hash2(x, z, 77) < 0.5) L.bake(x + 0.5 + fx * 0.45, 1.0, z + 0.5 + fz * 0.45, [0.4, 1, 0.6], 0.7, 2.8);
}
function buildCabinet(mb, x, z, yaw, neon, L) {
  const m = m4.fromTY(m4.create(), x + 0.5, 0, z + 0.5, yaw);
  mb.withXf(m, () => {
    const cab = O("cabinet");
    mb.box(-0.4, 0, -0.35, 0.4, 1.6, 0.3, cab);
    mb.box(-0.4, 0.85, 0.3, 0.4, 0.98, 0.55, O("grain", { col: [0.1, 0.1, 0.12] }));
    for (let i = 0; i < 3; i++) mb.cbox(-0.2 + i * 0.2, 1.0, 0.45, 0.07, 0.05, 0.07, O("white", { col: neon, em: 1.5 }));
    mb.quad([-0.32, 1.0, 0.305], [0.64, 0, 0], [0, 0.52, 0], [0, 0, 1], O("arcadescreen", { em: 1.5, sp: 2, col: [0.8 + hash2(x, z, 5) * 0.2, 0.8 + hash2(z, x, 6) * 0.2, 1] }));
    mb.box(-0.4, 1.6, -0.35, 0.4, 1.95, 0.35, Object.assign(O("cabinet"), { faces: { pz: O("white", { col: neon, em: 2.2 }) } }));
    for (const sx of [-1, 1]) mb.box(sx * 0.4 - 0.025, 0, 0.27, sx * 0.4 + 0.025, 1.95, 0.33, O("white", { col: neon, em: 1.8 }));
  });
  L.bake(x + 0.5 + Math.sin(yaw) * 0.9, 1.2, z + 0.5 + Math.cos(yaw) * 0.9, neon, 0.7, 3.2);
}
function buildShelf(mb, x, z0, z1, ptex) {
  mb.box(x + 0.05, 0, z0, x + 0.95, 0.12, z1, O("metal", { col: [0.35, 0.35, 0.38] }), "px nx pz nz");
  const side = { layer: T[ptex], uv: "wu_lv", su: 2, sub: 1 };
  mb.box(x + 0.08, 0.12, z0, x + 0.92, 2.2, z1, Object.assign(O("metal", { col: [0.8, 0.82, 0.85] }), { faces: { px: side, nx: side } }), "px nx pz nz py");
  for (const y of [0.82, 1.52, 2.2]) { mb.box(x + 0.02, y - 0.03, z0, x + 0.08, y + 0.04, z1, O("metal")); mb.box(x + 0.92, y - 0.03, z0, x + 0.98, y + 0.04, z1, O("metal")); }
}
function buildLounger(mb, x, z, alongX) {
  const m = m4.fromTY(m4.create(), x, 0, z, alongX ? 0 : -Math.PI / 2);
  mb.withXf(m, () => {
    const w = O("lounger", { gloss: 0.4 });
    mb.box(0.15, 0.25, 0.2, 1.6, 0.36, 0.8, w);
    const back = m4.fromTY(m4.create(), 1.6, 0.33, 0.5, 0); m4.rotZ(back, 0.85);
    mb.withXf(back, () => mb.box(0, -0.05, -0.3, 0.55, 0.05, 0.3, w));
    for (const lx of [0.25, 1.5]) for (const lz of [0.25, 0.75]) mb.box(lx - 0.04, 0, lz - 0.04, lx + 0.04, 0.25, lz + 0.04, O("white", { col: [0.85, 0.85, 0.85] }));
  });
}
function slidePts(cx, cz, a0) {
  const pts = [];
  for (let i = 0; i <= 26; i++) { const t = i / 26, a = a0 + t * 1.55 * TAU; pts.push([cx + 0.5 + Math.cos(a) * 2.3, 3.7 - t * 3.15, cz + 0.5 + Math.sin(a) * 2.3]); }
  const last = pts[pts.length - 1], prev = pts[pts.length - 2]; const dx = last[0] - prev[0], dz = last[2] - prev[2], dl = Math.hypot(dx, dz);
  for (let i = 1; i <= 4; i++) pts.push([last[0] + dx / dl * i * 0.6, Math.max(0.35, last[1] - i * 0.05), last[2] + dz / dl * i * 0.6]);
  return pts;
}
// cells swept by the slide chute (radius 0.5): Map cell -> { lo: lowest chute bottom, hi: highest chute top }
function slideCells(cx, cz, a0) {
  const pts = slidePts(cx, cz, a0), m = new Map(), n = LEVEL_N;
  for (let k = 0; k < pts.length - 1; k++) for (let s = 0; s < 4; s++) { const t = s / 4, p = pts[k], q = pts[k + 1], x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t, z = p[2] + (q[2] - p[2]) * t;
    for (const [ox, oz] of [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]]) { const gx = Math.floor(x + ox), gz = Math.floor(z + oz); if (gx < 0 || gz < 0 || gx >= n || gz >= n) continue; const i = gz * n + gx, c = m.get(i);
      if (c) { c.lo = Math.min(c.lo, y - 0.5); c.hi = Math.max(c.hi, y + 0.5); } else m.set(i, { lo: y - 0.5, hi: y + 0.5 }); } }
  return m;
}
function buildSlide(mb, cx, cz, a0, L) {
  const pts = slidePts(cx, cz, a0);
  mb.tube(pts, 0.5, 9, O("slide", { gloss: 0.9 }));
  mb.box(cx - 0.3, 3.6, cz - 0.3, cx + 1.3, 3.75, cz + 1.3, O("pooltileblue"));
}
function buildPins(mb, cxLane, zFront) {
  let k = 0;
  for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) {
    const px = cxLane + (i - row / 2) * 0.3, pz = zFront - row * 0.26;
    mb.box(px - 0.055, 0, pz - 0.055, px + 0.055, 0.38, pz + 0.055, O("white", { col: [0.95, 0.95, 0.92] }));
    mb.box(px - 0.06, 0.25, pz - 0.06, px + 0.06, 0.29, pz + 0.06, O("white", { col: [0.9, 0.1, 0.1] })); k++;
  }
}
function buildRock(mb, x, z, h, rng) {
  const j = () => (rng() - 0.5) * 0.25;
  mb.box(x + j() * 0.4, 0, z + j() * 0.4, x + 1 + j() * 0.4, h, z + 1 + j() * 0.4, { layer: T.rock, su: 2, sub: 1, col: [0.8 + rng() * 0.3, 0.85 + rng() * 0.2, 0.85 + rng() * 0.2] });
}
function buildKelp(mb, x, z, h, tint) {
  const o = { layer: T.kelp, uv: "local", rv: Math.max(1, Math.round(h / 1.5)), sub: 0.9, sp: 9, col: tint };
  mb.quad([x - 0.45, 0, z], [0.9, 0, 0], [0, h, 0], [0, 0, 1], o); mb.quad([x + 0.45, 0, z], [-0.9, 0, 0], [0, h, 0], [0, 0, -1], o);
  mb.quad([x, 0, z + 0.45], [0, 0, -0.9], [0, h, 0], [1, 0, 0], o); mb.quad([x, 0, z - 0.45], [0, 0, 0.9], [0, h, 0], [-1, 0, 0], o);
}
function buildCart(mb, x, z, yaw) {
  const m = m4.fromTY(m4.create(), x, 0, z, yaw); const mt = O("metal", { col: [0.7, 0.72, 0.75] });
  mb.withXf(m, () => {
    for (const sx of [-0.3, 0.3]) { mb.box(sx - 0.02, 0.35, -0.45, sx + 0.02, 0.95, -0.41, mt); mb.box(sx - 0.02, 0.35, 0.41, sx + 0.02, 0.95, 0.45, mt); mb.box(sx - 0.02, 0.93, -0.45, sx + 0.02, 0.97, 0.45, mt); mb.box(sx - 0.02, 0.35, -0.45, sx + 0.02, 0.39, 0.45, mt); }
    mb.box(-0.32, 0.93, -0.45, 0.32, 0.97, -0.41, mt); mb.box(-0.32, 0.93, 0.41, 0.32, 0.97, 0.45, mt); mb.box(-0.3, 1.05, 0.5, 0.3, 1.09, 0.56, O("white", { col: [0.9, 0.1, 0.1] }));
    for (const sx of [-0.25, 0.25]) for (const sz of [-0.38, 0.38]) { mb.box(sx - 0.02, 0.05, sz - 0.02, sx + 0.02, 0.35, sz + 0.02, mt); mb.box(sx - 0.03, 0, sz - 0.05, sx + 0.03, 0.08, sz + 0.05, O("tire")); }
  });
}

// ---------- generators ----------
const GEN = {};
function backClearRect(L, x0, z0, x1, z1) {
  for (let z = Math.max(1, Math.floor(z0)); z <= Math.min(L.N - 2, Math.floor(z1)); z++) for (let x = Math.max(1, Math.floor(x0)); x <= Math.min(L.N - 2, Math.floor(x1)); x++) L.clearCell(x, z);
}
function backClearSegment(L, x0, z0, x1, z1, width) {
  const w = Math.max(1, Math.floor(width || 3)), h = Math.floor(w / 2);
  if (Math.abs(x1 - x0) >= Math.abs(z1 - z0)) backClearRect(L, Math.min(x0, x1) - h, z0 - h, Math.max(x0, x1) + h, z0 + h);
  else backClearRect(L, x0 - h, Math.min(z0, z1) - h, x0 + h, Math.max(z0, z1) + h);
}
function backClearPath(L, pts, width) { for (let i = 1; i < pts.length; i++) backClearSegment(L, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], width); }
function backFill(L) { for (let z = 1; z < L.N - 1; z++) for (let x = 1; x < L.N - 1; x++) L.setWall(x, z); }
function stormBand(L, c, lo, hi) { for (let z = 1; z < L.N - 1; z++) for (let x = 1; x < L.N - 1; x++) { const d = Math.hypot(x + 0.5 - c, z + 0.5 - c); if (d >= lo && d <= hi) L.clearCell(x, z); } }
function backCurtain(L, x, z, hor, len, gap0, gap1) {
  for (let i = 0; i < len; i++) { if (i >= gap0 - 1 && i <= gap0 + 1 || i >= gap1 - 1 && i <= gap1 + 1) continue; const xx = x + (hor ? i : 0), zz = z + (hor ? 0 : i); if (L.inner(xx, zz) && !L.isKeep(xx, zz)) L.setWall(xx, zz); }
}
function buildStormArena(L, r) {
  const n = L.N, c = n / 2; L.border(); backFill(L);

  // The boss arena is a combat space, not a maze of disconnected rings.  The
  // centre stays open for dodging; the four wide lanes lead to one continuous
  // outer loop, so a player can always break line of sight and keep moving.
  backClearRect(L, 17, 17, 39, 39);                 // central court
  backClearPath(L, [[6, 6], [50, 6], [50, 50], [6, 50], [6, 6]], 4); // outer loop
  backClearPath(L, [[c, 6], [c, 17]], 5);
  backClearPath(L, [[c, 39], [c, 50]], 5);
  backClearPath(L, [[6, c], [17, c]], 5);
  backClearPath(L, [[39, c], [50, c]], 5);

  // Four solid, low cover pieces give the laser a meaningful counterplay.  They
  // are deliberately long and connected (never isolated one-cell blocks) and
  // sit outside the boss's central movement radius.
  L.seg(12, 23, false, 6, 1.55);
  L.seg(12, 23, true, 4, 1.55);
  L.seg(40, 29, false, 6, 1.55);
  L.seg(37, 34, true, 4, 1.55);
  L.seg(23, 12, true, 6, 1.45);
  L.seg(23, 12, false, 4, 1.45);
  L.seg(29, 40, true, 6, 1.45);
  L.seg(34, 37, false, 4, 1.45);

  // Lighting is now atmospheric and invisible: no glowing floor boxes or
  // floating tiles.  The storm flashes and point lights make the route readable
  // while keeping the floor clear for movement and aiming.
  L.dyn(c, 2.4, c, [1, 0.16, 0.04], 1.5, 16, 2);
  const glow = [[1, 0.22, 0.08], [0.05, 0.65, 1], [0.72, 0.16, 1], [1, 0.72, 0.08]];
  for (let i = 0; i < 4; i++) {
    const col = glow[i], a = i * Math.PI / 2 + Math.PI / 4;
    const x = c + Math.cos(a) * 24, z = c + Math.sin(a) * 24;
    L.dyn(x, 2.2, z, col, 1.15, 10, i % 2);
    L.bake(x, 1.8, z, col, 0.45, 8);
  }
}
GEN.backrooms = (L, r) => {
  const n = L.N; if (L.storm) { buildStormArena(L, r); return; }
  // A deliberately authored navigation graph: two broad loops, four bridges,
  // and a central hub.  Every route is 4-5 cells wide, so enemies cannot turn
  // the level into a chain of one-cell choke points and the player has several
  // genuine retreat options instead of random dead ends.
  L.border(); backFill(L);
  const mx = 26 + Math.floor(r() * 5), mz = 26 + Math.floor(r() * 5);
  const ox = 5 + Math.floor(r() * 2), oz = 5 + Math.floor(r() * 2);
  const ix = 14 + Math.floor(r() * 3), iz = 14 + Math.floor(r() * 3);
  const x1 = 41 - Math.floor(r() * 3), z1 = 41 - Math.floor(r() * 3);
  backClearPath(L, [[ox, oz], [x1 + 10, oz], [x1 + 10, z1 + 10], [ox, z1 + 10], [ox, oz]], 5);
  backClearPath(L, [[ix, iz], [x1, iz], [x1, z1], [ix, z1], [ix, iz]], 4);
  backClearRect(L, mx - 5, mz - 5, mx + 5, mz + 5);
  backClearPath(L, [[mx, oz], [mx, iz]], 5);
  backClearPath(L, [[mx, iz], [mx, mz]], 5);
  backClearPath(L, [[x1 + 10, mz], [x1, mz]], 5);
  backClearPath(L, [[x1, mz], [mx, mz]], 5);
  backClearPath(L, [[mx, z1 + 10], [mx, z1]], 5);
  backClearPath(L, [[mx, z1], [mx, mz]], 5);
  backClearPath(L, [[ox, mz], [ix, mz]], 5);
  backClearPath(L, [[ix, mz], [mx, mz]], 5);
  // Short branches make the space feel irregular without compromising the
  // primary loop.  They terminate in rooms, not isolated decorative blocks.
  backClearRect(L, ox + 4, oz + 4, ox + 12, oz + 10);
  backClearPath(L, [[ox + 8, oz + 10], [ox + 8, oz + 14]], 4);
  backClearRect(L, x1 - 10, z1 + 2, x1 - 3, z1 + 10);
  backClearPath(L, [[x1 - 6, z1 + 2], [x1 - 6, z1 - 2]], 4);
  for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) {
    if (x % 4 !== 1 || z % 4 !== 1) continue; const i = L.idx(x, z); if (L.wall[i]) continue; const roll = r();
    if (L.hasCeil) {
      if (roll < 0.06) L.panel.set(i, { layer: T.panel_off, uv: "local" });
      else if (roll < 0.15) { L.panel.set(i, { layer: T.panel, uv: "local", em: 1.7, sp: 1 }); L.dyn(x + 0.5, L.ceilH - 0.2, z + 0.5, [1, 0.94, 0.75], 1.1, 8, 1); }
      else { L.panel.set(i, { layer: T.panel, uv: "local", em: 1.7 }); L.bake(x + 0.5, L.ceilH - 0.15, z + 0.5, [1, 0.94, 0.75], 1.05, 7.5); }
    } else if (roll < 0.1) {
      L.props.push((mb) => { const m = m4.fromTY(m4.create(), x + 0.5, 0.05, z + 0.5, r() * TAU); m4.rotX(m, 0.25); mb.withXf(m, () => mb.box(-0.5, 0, -0.5, 0.5, 0.06, 0.5, Object.assign(O("ceiltile"), { faces: { py: O("panel", { em: 1.6, sp: 4 }) } }))); });
      L.dyn(x + 0.5, 0.6, z + 0.5, [1, 0.94, 0.75], 0.9, 6, 4);
    }
  }
};
GEN.parking = (L, r) => {
  L.border(); const n = L.N;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const x = 3 + i * 9, z = 3 + j * 9; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) if (L.inner(x + a, z + b) && !L.isKeep(x + a, z + b)) { L.setWall(x + a, z + b); L.band[L.idx(x + a, z + b)] = T.hazard; } }
  for (let k = 0; k < 7; k++) L.seg(2 + Math.floor(r() * (n - 4)), 2 + Math.floor(r() * (n - 4)), r() < 0.5, 4 + Math.floor(r() * 8));
  for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) { const i = L.idx(x, z); if (L.wall[i] && (z === 1 || x === 1 || z === n - 2 || x === n - 2)) L.band[i] = T.hazard; }
  for (let i = 0; i < n; i++) { L.band[L.idx(i, 0)] = T.hazard; L.band[L.idx(i, n - 1)] = T.hazard; L.band[L.idx(0, i)] = T.hazard; L.band[L.idx(n - 1, i)] = T.hazard; }
  const carCols = [[0.7, 0.08, 0.08], [0.85, 0.85, 0.82], [0.1, 0.2, 0.55], [0.3, 0.3, 0.32], [0.05, 0.05, 0.06], [0.8, 0.65, 0.1], [0.15, 0.4, 0.2]];
  for (let k = 0; k < 40; k++) {
    const alongZ = r() < 0.5, w = alongZ ? 2 : 4, d = alongZ ? 4 : 2, x = 2 + Math.floor(r() * (n - 4 - w)), z = 2 + Math.floor(r() * (n - 4 - d));
    if (!L.canPlace(x, z, w, d, 1)) continue; L.occupy(x, z, w, d, 1.45); const col = pick(carCols);
    L.props.push((mb) => { mb.sp = 7 + ((x + w / 2) * 64 + z + d / 2 + 1) / 10000; buildCar(mb, x + w / 2, z + d / 2, alongZ ? (r() < 0.5 ? 0 : Math.PI) : Math.PI / 2, col); mb.sp = 0; // sp 7.xxxx: car centre for the wave shader (swept away + sinks)
      const lo = O("white", { col: [0.75, 0.75, 0.65] });
      if (alongZ) { mb.quad([x - 0.15, 0.015, z + d + 0.3], [0.1, 0, 0], [0, 0, -(d + 0.6)], [0, 1, 0], lo); mb.quad([x + w + 0.05, 0.015, z + d + 0.3], [0.1, 0, 0], [0, 0, -(d + 0.6)], [0, 1, 0], lo); }
      else { mb.quad([x - 0.3, 0.015, z + 0.05], [w + 0.6, 0, 0], [0, 0, -0.1], [0, 1, 0], lo); mb.quad([x - 0.3, 0.015, z + d + 0.05], [w + 0.6, 0, 0], [0, 0, -0.1], [0, 1, 0], lo); }
    });
  }
  for (let k = 0; k < 34; k++) { const x = 2 + r() * (n - 6), z = 2 + r() * (n - 6), w = 1 + r() * 2.5, d = 1 + r() * 2.5;
    L.props.push((mb) => mb.quad([x, 0.012, z + d], [w, 0, 0], [0, 0, -d], [0, 1, 0], { layer: T.water, su: 3, col: [0.06, 0.07, 0.08], gloss: 1.4, sub: 1 })); }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const x = 7.5 + i * 9, z = 7.5 + j * 9; const roll = r(); if (roll < 0.12) continue;
    const sodium = roll > 0.82, col = sodium ? [1, 0.62, 0.25] : [0.8, 0.88, 1], fl = roll < 0.35 ? 1 : 0;
    L.dyn(x, L.ceilH - 0.3, z, col, sodium ? 1.6 : 1.5, 10.5, fl);
    L.ceilProp((mb) => mb.box(x - 0.6, L.ceilH - 0.1, z - 0.08, x + 0.6, L.ceilH, z + 0.08, O("white", { col, em: 2.6, sp: fl })));
  }
  let ex = 0; for (let t = 0; t < 200 && ex < 8; t++) { const x = 2 + Math.floor(r() * (n - 4)), z = 2 + Math.floor(r() * (n - 4)); const i = L.idx(x, z);
    if (!L.wall[i] || L.free(x, z + 1) === false) continue; ex++; L.props.push((mb) => mb.box(x + 0.25, 2.3, z + 1, x + 0.75, 2.55, z + 1.06, Object.assign(O("white", { col: [0.1, 0.6, 0.2] }), { faces: { pz: O("exit", { em: 1.8 }) } }))); L.bake(x + 0.5, 2.4, z + 1.3, [0.2, 1, 0.4], 0.5, 3.5); }
};
GEN.office = (L, r) => {
  L.border(); const n = L.N;
  for (let k = 0; k < 4; k++) { const w = 6 + Math.floor(r() * 5), d = 6 + Math.floor(r() * 5), x0 = 2 + Math.floor(r() * (n - w - 4)), z0 = 2 + Math.floor(r() * (n - d - 4));
    for (let i = 0; i < w; i++) { if (i !== 2 && i !== 3) { L.seg(x0 + i, z0, true, 1); L.seg(x0 + i, z0 + d - 1, true, 1); } }
    for (let j = 0; j < d; j++) { if (j !== Math.floor(d / 2)) { L.seg(x0, z0 + j, false, 1); L.seg(x0 + w - 1, z0 + j, false, 1); } } }
  for (let x = 6; x < n - 2; x += 12) for (let z = 6; z < n - 2; z += 12) if (!L.isKeep(x, z)) L.setWall(x, z);
  for (let bz = 3; bz < n - 5; bz += 6) for (let bx = 3; bx < n - 8; bx += 9) {
    if (r() < 0.3) continue;
    // the chair stands in the next cell (row 0: -z, row 1: +z): it must be free floor, then it is reserved (no cabinet / plant
    // in it, no chair stuck half in a wall)
    for (let row = 0; row < 2; row++) for (let i = 0; i < 3; i++) { const x = bx + i, z = bz + row, cz = z + (row === 0 ? -1 : 1); if (!L.canPlace(x, z, 1, 1) || !L.canPlace(x, cz, 1, 1)) continue; L.occupy(x, z, 1, 1, 0.78); L.reserve(x, cz); const yaw = row === 0 ? Math.PI : 0; L.props.push((mb) => buildDesk(mb, x, z, yaw, L)); }
  }
  for (let t = 0; t < 40; t++) { const x = 1 + Math.floor(r() * (n - 2)), z = r() < 0.5 ? 1 : n - 2; if (!L.canPlace(x, z, 1, 1)) continue; L.occupy(x, z, 1, 1, 1.35);
    L.props.push((mb) => { mb.box(x + 0.1, 0, z + 0.15, x + 0.9, 1.35, z + 0.85, O("metal", { col: [0.55, 0.57, 0.52] })); for (let k = 0; k < 3; k++) mb.box(x + 0.35, 0.3 + k * 0.42, z + (z === 1 ? 0.85 : 0.12), x + 0.65, 0.34 + k * 0.42, z + (z === 1 ? 0.89 : 0.15), O("metal")); }); }
  for (let t = 0; t < 12; t++) { const x = 2 + Math.floor(r() * (n - 4)), z = 2 + Math.floor(r() * (n - 4)); if (!L.canPlace(x, z, 1, 1)) continue; L.occupy(x, z, 1, 1, 0.5);
    L.props.push((mb) => { mb.box(x + 0.3, 0, z + 0.3, x + 0.7, 0.45, z + 0.7, O("grain", { col: [0.45, 0.3, 0.2] })); buildKelp(mb, x + 0.5, z + 0.5, 1.2, [0.5, 0.9, 0.4]); }); }
  for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) {
    if (x % 3 !== 1 || z % 3 !== 1) continue; const i = L.idx(x, z); if (L.wall[i]) continue; const roll = r();
    if (roll < 0.08) L.panel.set(i, { layer: T.panel_off, uv: "local" });
    else if (roll < 0.24) { L.panel.set(i, { layer: T.panel, uv: "local", em: 1.6, sp: roll < 0.16 ? 1 : 4, col: [0.9, 1, 1] }); L.dyn(x + 0.5, L.ceilH - 0.2, z + 0.5, [0.85, 0.95, 1], 1.0, 7, roll < 0.16 ? 1 : 4); }
    else { L.panel.set(i, { layer: T.panel, uv: "local", em: 1.6, col: [0.9, 1, 1] }); L.bake(x + 0.5, L.ceilH - 0.15, z + 0.5, [0.85, 0.95, 1], 0.85, 6.5); }
  }
};
GEN.arcade = (L, r) => {
  L.border(); const n = L.N; const neons = [[1, 0.17, 0.84], [0.13, 0.9, 1], [0.6, 0.3, 1], [1, 0.85, 0.2]];
  const lanes = 8;
  L.props.push((mb) => {
    for (let i = 0; i < lanes; i++) {
      const x0 = 5 + i * 2.6;
      mb.quad([x0, 0.02, 22], [1.8, 0, 0], [0, 0, -19.5], [0, 1, 0], { layer: T.lane, su: 1.8, sv: 4, gloss: 0.8, sub: 1 });
      for (const gx of [x0 - 0.35, x0 + 1.8]) mb.quad([gx, 0.015, 22], [0.35, 0, 0], [0, 0, -19.5], [0, 1, 0], { layer: T.metal, su: 1, col: [0.2, 0.2, 0.22], sub: 2 });
      buildPins(mb, x0 + 0.9, 3.9);
      for (let k = 0; k < 5; k++) mb.box(x0 + 0.85, 0.02, 10 + k * 2.2, x0 + 0.95, 0.03, 10.6 + k * 2.2, O("white", { col: neons[i % 4], em: 1.2 }));
    }
    mb.box(4.2, 1.9, 1, 4.2 + lanes * 2.6, 2.7, 2.6, Object.assign(O("cabinet"), { faces: { pz: O("white", { col: [1, 0.2, 0.8], em: 1.6 }) } }));
  });
  for (let i = 0; i <= lanes; i++) { const x = Math.floor(5 + i * 2.6 - 0.4); if (L.canPlace(x, 21, 1, 1)) { L.occupy(x, 21, 1, 1, 0.85); L.props.push((mb) => { mb.box(x + 0.25, 0, 20.6, x + 0.75, 0.8, 21.9, O("cabinet")); for (let b = 0; b < 3; b++) mb.cbox(x + 0.5, 0.92, 20.9 + b * 0.33, 0.24, 0.24, 0.24, O("grain", { col: pick(neons), gloss: 1 })); }); } }
  for (let x = 4; x < 4 + lanes * 2.6; x += 6) L.bake(x + 1, 3.3, 8, [1, 0.85, 0.6], 0.8, 7), L.bake(x + 1, 3.3, 16, [1, 0.85, 0.6], 0.8, 7);
  for (let x = 3; x < n - 3; x++) if (L.canPlace(x, 24, 1, 1) && x % 5 !== 0) { L.occupy(x, 24, 1, 1, 0.45); L.props.push((mb) => mb.box(x + 0.05, 0, 24.2, x + 0.95, 0.45, 24.8, O("grain", { col: [0.5, 0.1, 0.4] }))); }
  let rowI = 0;
  for (let z = 28; z < n - 4; z += 4, rowI++) for (let x = 4; x < n - 4; x++) {
    if (x % 8 === 0) continue; if (!L.canPlace(x, z, 1, 1)) continue; L.occupy(x, z, 1, 1, 1.95);
    const yaw = rowI % 2 ? 0 : Math.PI, neon = neons[(x + rowI) % 4]; L.props.push((mb) => buildCabinet(mb, x, z, yaw, neon, L));
  }
  L.props.push((mb) => { const h = 2.5;
    mb.box(1, h, 1, n - 1, h + 0.1, 1.06, O("white", { col: neons[0], em: 2 })); mb.box(1, h, n - 1.06, n - 1, h + 0.1, n - 1, O("white", { col: neons[1], em: 2 }));
    mb.box(1, h, 1, 1.06, h + 0.1, n - 1, O("white", { col: neons[2], em: 2 })); mb.box(n - 1.06, h, 1, n - 1, h + 0.1, n - 1, O("white", { col: neons[1], em: 2 })); });
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) L.dyn(6 + i * 11, L.ceilH - 0.4, 6 + j * 11, neons[(i + j) % 3], 1.4, 11, 3);
  for (let z = 2; z < n - 2; z += 6) for (let x = 2; x < n - 2; x += 6) { const i = L.idx(x, z); if (!L.wall[i]) L.panel.set(i, { layer: T.panel, uv: "local", em: 1.2, col: neons[(x + z) % 4] }); }
};
GEN.pool = (L, r) => {
  L.border(); const n = L.N;
  for (let x = 4; x < n - 3; x += 6) for (let z = 4; z < n - 3; z += 6) if (r() < 0.7 && !L.isKeep(x, z)) { L.setWall(x, z); L.band[L.idx(x, z)] = T.pooltileblue; }
  for (let k = 0; k < 26; k++) L.seg(2 + Math.floor(r() * (n - 4)), 2 + Math.floor(r() * (n - 4)), r() < 0.5, 2 + Math.floor(r() * 5));
  for (let k = 0, placed = 0; k < 40 && placed < 3; k++) { const x = 6 + Math.floor(r() * (n - 12)), z = 6 + Math.floor(r() * (n - 12)); if (L.keepDist(x, z) < 6) continue; const a0 = r() * TAU;
    // the chute used to cut through pillars / partition walls and could be walked through: skip spots where it hits a wall
    // or a keep, make the cells under its low part (bottom < 1.9 m) solid up to the chute top
    const cells = slideCells(x, z, a0); let ok = true; for (const [i, c] of cells) { const cx = i % n, cz = (i / n) | 0; if (i === L.idx(x, z)) continue; if (!L.inner(cx, cz) || L.wall[i] || L.isKeep(cx, cz)) { ok = false; break; } }
    if (!ok) continue; placed++; L.clearCell(x, z); L.props.push((mb) => buildSlide(mb, x, z, a0, L)); L.setWall(x, z, L.ceilH); L.band[L.idx(x, z)] = T.pooltileblue;
    for (const [i, c] of cells) if (i !== L.idx(x, z) && c.lo < 1.9) L.occupy(i % n, (i / n) | 0, 1, 1, Math.min(L.ceilH - 0.2, c.hi));
    // the pocket between the column and the chute may end up closed: mark it as (flat) floor so the connectivity pass does not
    // grow plain wall blocks inside the spiral
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const i = L.idx(x + dx, z + dz); if ((dx || dz) && !cells.has(i) && L.topH[i] === 0) L.occupy(x + dx, z + dz, 1, 1, 0.02); } }
  for (let k = 0; k < 30; k++) { const ax = r() < 0.5, w = ax ? 2 : 1, d = ax ? 1 : 2, x = 2 + Math.floor(r() * (n - 5)), z = 2 + Math.floor(r() * (n - 5)); if (!L.canPlace(x, z, w, d)) continue; L.occupy(x, z, w, d, 0.4); L.props.push((mb) => buildLounger(mb, x, ax ? z : z + 0, ax)); }
  for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) { if (x % 4 !== 2 || z % 4 !== 2) continue; const i = L.idx(x, z); if (L.wall[i]) continue; L.panel.set(i, { layer: T.panel, uv: "local", em: 1.5, col: [0.9, 1, 1] }); L.bake(x + 0.5, L.ceilH - 0.2, z + 0.5, [0.9, 1, 1], 0.55, 8.5); }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) L.dyn(5 + i * 9, 2.5, 5 + j * 9, [0.9, 1, 1], 0.3, 10, 0);
  L.water = { y: 0.13, col: [0.6, 0.88, 0.95], alpha: 0.42, em: 0.15, top: true };
};
GEN.market = (L, r) => {
  L.border(); const n = L.N; const ptx = ["products1", "products2", "products3"];
  for (let x = 5; x < n - 5; x += 3) for (const [z0, z1] of [[7, 25], [29, 47]]) {
    let ok = true; for (let z = z0; z < z1; z++) if (L.isKeep(x, z)) ok = false; if (!ok) continue;
    for (let z = z0; z < z1; z++) L.occupy(x, z, 1, 1, 2.25); const tex = ptx[Math.floor(r() * 3)]; L.props.push((mb) => buildShelf(mb, x, z0, z1, tex));
    L.ceilProp((mb) => { mb.box(x - 0.4, 3.1, z0 - 0.06, x + 1.4, 3.6, z0 - 0.02, Object.assign(O("white", { col: [0.2, 0.4, 1] }), { faces: { nz: O("sign", { em: 0.9 }) } }));
      for (const hx of [x - 0.25, x + 1.25]) mb.box(hx - 0.01, 3.6, z0 - 0.05, hx + 0.01, L.ceilH, z0 - 0.03, O("metal", { col: [0.35, 0.35, 0.35] })); }); // aisle sign hangs on two wires (used to float)
  }
  for (let x = 2; x < n - 2; x++) if (L.canPlace(x, n - 2, 1, 1)) { L.occupy(x, n - 2, 1, 1, 2.0); L.props.push((mb) => mb.box(x, 0, n - 2 + 0.1, x + 1, 2.0, n - 1, Object.assign(O("white", { col: [0.85, 0.87, 0.9] }), { faces: { nz: O("milk", { em: 0.55, gloss: 1, col: [0.85, 0.95, 1] }) } }))); if (x % 4 === 0) L.bake(x + 0.5, 1.3, n - 2.6, [0.7, 0.9, 1], 0.6, 4); }
  for (let x = 5; x < n - 5; x += 5) { if (!L.canPlace(x, 2, 1, 2)) continue; L.occupy(x, 2, 1, 2, 1.0); L.props.push((mb) => { mb.box(x + 0.1, 0, 2.1, x + 0.9, 0.95, 3.9, Object.assign(O("metal", { col: [0.55, 0.55, 0.6] }), { faces: { py: O("tire") } })); mb.box(x + 0.25, 0.95, 3.3, x + 0.75, 1.3, 3.8, O("crtcase")); }); L.bake(x + 0.5, 2.0, 3, [1, 0.3, 0.3], 0.4, 3); }
  for (let k = 0; k < 6; k++) { const x = 3 + Math.floor(r() * (n - 6)), z = r() < 0.5 ? 26 : 50; if (!L.canPlace(x, z, 2, 2, 0)) continue; if (z === 26) continue; L.occupy(x, z, 2, 2, 0.9);
    L.props.push((mb) => { mb.box(x + 0.05, 0, z + 0.05, x + 1.95, 0.14, z + 1.95, O("wood")); for (let ly = 0; ly < 2; ly++) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { const jx = x + 0.28 + a * 0.47, jz = z + 0.28 + b * 0.47, jy = 0.14 + ly * 0.37; mb.box(jx - 0.17, jy, jz - 0.17, jx + 0.17, jy + 0.33, jz + 0.17, O("grain", { col: [0.97, 0.97, 0.95] })); mb.box(jx - 0.05, jy + 0.33, jz - 0.05, jx + 0.05, jy + 0.37, jz + 0.05, O("white", { col: [0.15, 0.3, 0.9] })); } }); }
  for (let x = 6.5; x < n - 4; x += 3) for (let z = 6; z < n - 4; z += 5) L.bake(x + 0.5, L.ceilH - 0.2, z, [0.96, 1, 0.94], 0.85, 7);
  L.ceilProp((mb) => { for (let x = 6.5; x < n - 4; x += 3) mb.box(x + 0.4, L.ceilH - 0.08, 4, x + 0.6, L.ceilH, n - 4, O("white", { col: [1, 1, 0.95], em: 2.4 })); });
};
GEN.under = (L, r) => {
  L.border(); const n = L.N;
  for (let k = 0; k < 24; k++) { const cx = 3 + r() * (n - 6), cz = 3 + r() * (n - 6), rad = 1 + r() * 2.4;
    for (let z = Math.floor(cz - rad); z <= cz + rad; z++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) { if (!L.inner(x, z) || L.isKeep(x, z) || Math.hypot(x + 0.5 - cx, z + 0.5 - cz) > rad) continue; const hh = 1.2 + r() * 4.5 * (1 - Math.hypot(x + 0.5 - cx, z + 0.5 - cz) / (rad + 0.5)); L.occupy(x, z, 1, 1, hh); L.props.push((mb) => buildRock(mb, x, z, hh, r)); } }
  for (let k = 0; k < 140; k++) { const x = 1.5 + r() * (n - 3), z = 1.5 + r() * (n - 3); if (!L.free(Math.floor(x), Math.floor(z))) continue; const h = 1.5 + r() * 5; const tint = [0.6 + r() * 0.4, 0.8 + r() * 0.3, 0.6]; L.props.push((mb) => buildKelp(mb, x, z, h, tint)); }
  // sunk car: tilted about its own centre (the tilt used to pivot on the world origin, so cars floated up to 4 m off the floor)
  const sunk = [(x, z) => { L.occupy(x, z, 2, 4, 1.45); L.props.push((mb) => { const m = m4.fromTY(m4.create(), x + 1, 0, z + 2, 0); m4.rotZ(m, 0.08); mb.withXf(m, () => buildCar(mb, 0, 0, 0.3, [0.5, 0.2, 0.15])); }); },
    (x, z) => { L.occupy(x, z, 1, 1, 1.95); L.props.push((mb) => buildCabinet(mb, x, z, r() * TAU, [0.2, 1, 0.9], L)); },
    (x, z) => { L.occupy(x, z, 1, 1, 1.0); L.props.push((mb) => buildCart(mb, x + 0.5, z + 0.5, r() * TAU)); },
    (x, z) => { L.occupy(x, z, 1, 1, 0.78); L.props.push((mb) => buildDesk(mb, x, z, r() * TAU, L)); }];
  for (let k = 0; k < 14; k++) { const x = 3 + Math.floor(r() * (n - 8)), z = 3 + Math.floor(r() * (n - 8)); if (!L.canPlace(x, z, 2, 4, 1)) continue; sunk[k % sunk.length](x, z); }
  L.water = { y: 11, col: [0.5, 0.9, 1], alpha: 0.75, em: 0.9, top: false };
};

// ---------- LEVEL SHOP (v1.4): fixed layout, only the decoration randomness comes from the seed ----------
function buildShelfX(mb, z, x0, x1, ptex) { // wall shelf along x in cell row z, goods on both long sides
  mb.box(x0, 0, z + 0.05, x1, 0.12, z + 0.95, O("metal", { col: [0.3, 0.3, 0.33] }), "px nx pz nz");
  const side = { layer: T[ptex], uv: "wu_lv", su: 2, sub: 1 };
  mb.box(x0, 0.12, z + 0.08, x1, 2.2, z + 0.92, Object.assign(O("metal", { col: [0.72, 0.74, 0.76] }), { faces: { pz: side, nz: side } }), "px nx pz nz py");
  for (const y of [0.82, 1.52, 2.2]) mb.box(x0, y - 0.03, z + 0.92, x1, y + 0.04, z + 0.98, O("metal"));
}
const SHOP_RAILC = [0.35, 0.95, 1];
// АВТОМАТ handguard + stock: slate-grey polymer (was brown wood) - shared by the shop goods, the view-model (07_render)
// and the player model (22_look, AK_FURN_TP), so the rifle looks the same everywhere
const AK_FURN = [0.3, 0.31, 0.36];
// Weapon-only geometry copied from the hand model; the shop only applies a transform.
function buildShotgunHandModel(mb, x, y, z, scale, yaw) {
  const gm = O("gunmetal", { col: [0.7, 0.72, 0.8], gloss: 0.6 }), cy = O("white", { col: SHOP_RAILC, em: 2.2 });
  const m = m4.fromTY(m4.create(), x, y + 0.11 * scale, z, yaw); m4.scale(m, scale, scale, scale);
  mb.withXf(m, () => {
    mb.box(-0.045, -0.04, -0.15, 0.045, 0.065, 0.14, gm); mb.box(-0.03, 0.0, -0.62, 0.03, 0.058, -0.15, gm); mb.box(-0.025, -0.045, -0.55, 0.025, -0.005, -0.15, O("gunmetal", { col: [0.45, 0.45, 0.5] }));
    const s = m4.fromTY(m4.create(), 0, 0.0, 0.14, 0); m4.rotX(s, -0.18); mb.withXf(s, () => mb.box(-0.035, -0.08, 0, 0.035, 0.03, 0.26, O("gunmetal", { col: [0.35, 0.33, 0.35] })));
    mb.box(-0.025, -0.12, 0.07, 0.025, -0.04, 0.13, gm);
    mb.box(-0.042, -0.065, -0.46, 0.042, 0.002, -0.27, O("grain", { col: [0.18, 0.18, 0.2] }));
    for (const zz of [-0.6, -0.52, -0.44]) mb.box(-0.037, -0.007, zz, 0.037, 0.065, zz + 0.022, cy);
    for (const sx of [-1, 1]) mb.box(sx * 0.0465 - 0.002, 0.005, -0.13, sx * 0.0465 + 0.002, 0.03, 0.12, cy); mb.box(-0.006, 0.066, -0.6, 0.006, 0.07, -0.16, cy);
  });
}
// low-poly goods lying on a counter top (y = top surface)
function buildShopItem(mb, k, x, y, z) {
  const gm = O("gunmetal"), cy = O("white", { col: SHOP_RAILC, em: 2.2 }), dark = O("grain", { col: [0.12, 0.12, 0.14] });
  if (k === "rail") {
    mb.box(x - 0.6, y, z - 0.2, x + 0.6, y + 0.03, z + 0.2, O("grain", { col: [0.1, 0.1, 0.12] })); // felt mat
    mb.box(x - 0.3, y + 0.03, z - 0.07, x + 0.12, y + 0.15, z + 0.07, gm);
    mb.box(x + 0.12, y + 0.05, z - 0.07, x + 0.52, y + 0.08, z - 0.035, gm); mb.box(x + 0.12, y + 0.1, z + 0.035, x + 0.52, y + 0.13, z + 0.07, gm);
    mb.box(x + 0.1, y + 0.075, z - 0.022, x + 0.48, y + 0.105, z + 0.022, cy);
    for (const xx of [0.2, 0.3, 0.4]) mb.box(x + xx - 0.016, y + 0.03, z - 0.085, x + xx + 0.016, y + 0.16, z + 0.085, cy);
    mb.box(x - 0.55, y + 0.04, z - 0.05, x - 0.3, y + 0.13, z + 0.05, dark); mb.box(x - 0.12, y + 0.03, z + 0.02, x - 0.05, y + 0.03 + 0.02, z + 0.12, dark);
    // magazine = energy cell: one slotted into the receiver side facing the buyer, two spares on the mat (same casing as the АВТОМАТ mags)
    const cell = O("gunmetal", { col: [0.26, 0.25, 0.25] }), core = O("white", { col: SHOP_RAILC, em: 1.2 });
    mb.box(x - 0.27, y + 0.045, z + 0.07, x - 0.14, y + 0.135, z + 0.1, cell); for (let j = 0; j < 3; j++) mb.box(x - 0.25 + j * 0.032, y + 0.075, z + 0.1, x - 0.226 + j * 0.032, y + 0.1, z + 0.104, core);
    for (let i = 0; i < 2; i++) { const cx = x - 0.24 + i * 0.18; mb.box(cx, y + 0.03, z + 0.125, cx + 0.13, y + 0.075, z + 0.175, cell); for (let j = 0; j < 3; j++) mb.box(cx + 0.02 + j * 0.032, y + 0.075, z + 0.145, cx + 0.044 + j * 0.032, y + 0.079, z + 0.155, core); }
  } else if (k === "shotgun") {
    // Same weapon geometry as the view-model, centred on the black display mat.
    mb.box(x - 0.72, y, z - 0.22, x + 0.72, y + 0.035, z + 0.22, dark);
    buildShotgunHandModel(mb, x - 0.05, y, z, 1.15, Math.PI * 1.5);
    // magazine: a side-saddle of four shells on the receiver side facing the buyer (same transform as the gun), two loose shells on the mat
    const hull = O("grain", { col: [0.46, 0.13, 0.11] }), brass = O("metal", { col: [0.95, 0.68, 0.25] });
    const sm = m4.fromTY(m4.create(), x - 0.05, y + 0.11 * 1.15, z, Math.PI * 1.5); m4.scale(sm, 1.15, 1.15, 1.15);
    mb.withXf(sm, () => {
      mb.box(0.045, -0.03, -0.147, 0.056, 0.05, -0.031, O("grain", { col: [0.18, 0.18, 0.2] }));
      for (let i = 0; i < 4; i++) { const zz = -0.145 + i * 0.03; mb.box(0.056, -0.025, zz, 0.078, 0.03, zz + 0.022, hull); mb.box(0.056, 0.03, zz, 0.078, 0.045, zz + 0.022, brass); }
    });
    for (let i = 0; i < 2; i++) { const sx = x + 0.22 + i * 0.11; mb.box(sx, y + 0.035, z + 0.14, sx + 0.055, y + 0.06, z + 0.165, hull); mb.box(sx + 0.055, y + 0.035, z + 0.14, sx + 0.07, y + 0.06, z + 0.165, brass); }
  } else if (k === "bazooka") {
    const tube = O("gunmetal", { col: [0.32, 0.4, 0.19], gloss: 0.35 });
    mb.box(x - 0.7, y, z - 0.25, x + 0.7, y + 0.025, z + 0.25, dark);
    mb.box(x - 0.56, y + 0.07, z - 0.08, x + 0.52, y + 0.23, z + 0.08, tube);
    for (const xx of [-0.64, 0.5]) mb.box(x + xx, y + 0.04, z - 0.11, x + xx + 0.08, y + 0.26, z + 0.11, gm);
    mb.box(x + 0.581, y + 0.07, z - 0.08, x + 0.586, y + 0.23, z + 0.08, dark);
    mb.box(x - 0.16, y + 0.025, z - 0.04, x - 0.08, y + 0.07, z + 0.04, dark);
    mb.box(x + 0.04, y + 0.23, z - 0.12, x + 0.18, y + 0.32, z - 0.07, gm);
    mb.box(x + 0.06, y + 0.32, z - 0.115, x + 0.16, y + 0.327, z - 0.075, cy);
    for (const xx of [0.32, 0.42]) mb.box(x + xx, y + 0.065, z - 0.085, x + xx + 0.025, y + 0.235, z + 0.085, cy);
    mb.box(x - 0.46, y + 0.13, z + 0.081, x + 0.2, y + 0.155, z + 0.087, cy);
    mb.box(x - 0.38, y + 0.231, z - 0.015, x + 0.05, y + 0.237, z + 0.015, cy);
    mb.box(x - 0.61, y + 0.035, z - 0.115, x - 0.585, y + 0.265, z + 0.115, cy);
    // magazine: the loaded rocket - its warhead sits in the muzzle (+x) - and one spare rocket on the mat
    const wh = O("gunmetal", { col: [0.26, 0.31, 0.16], gloss: 0.35 });
    mb.box(x + 0.586, y + 0.12, z - 0.03, x + 0.63, y + 0.18, z + 0.03, gm); mb.box(x + 0.63, y + 0.08, z - 0.07, x + 0.72, y + 0.22, z + 0.07, wh);
    mb.box(x + 0.72, y + 0.11, z - 0.04, x + 0.77, y + 0.19, z + 0.04, wh); mb.box(x + 0.77, y + 0.135, z - 0.015, x + 0.8, y + 0.165, z + 0.015, gm);
    mb.box(x + 0.66, y + 0.078, z - 0.072, x + 0.672, y + 0.222, z + 0.072, cy);
    mb.box(x - 0.32, y + 0.025, z + 0.14, x - 0.28, y + 0.095, z + 0.21, dark); mb.box(x - 0.28, y + 0.04, z + 0.155, x + 0.06, y + 0.08, z + 0.195, gm);
    mb.box(x + 0.06, y + 0.025, z + 0.14, x + 0.18, y + 0.095, z + 0.21, wh); mb.box(x + 0.18, y + 0.04, z + 0.155, x + 0.22, y + 0.08, z + 0.195, wh);
    mb.box(x + 0.09, y + 0.024, z + 0.139, x + 0.1, y + 0.096, z + 0.211, cy);
  } else if (k === "ak") { // the rifle lies on its side, barrel to +x, two spare magazines
    const furn = O("grain", { col: AK_FURN }), mag = O("gunmetal", { col: [0.26, 0.25, 0.25] });
    mb.box(x - 0.66, y, z - 0.2, x + 0.66, y + 0.025, z + 0.2, dark);
    mb.box(x - 0.18, y + 0.025, z - 0.05, x + 0.16, y + 0.1, z + 0.04, gm); mb.box(x + 0.16, y + 0.045, z - 0.016, x + 0.6, y + 0.075, z + 0.016, gm);
    mb.box(x + 0.16, y + 0.025, z - 0.04, x + 0.38, y + 0.095, z + 0.036, furn); mb.box(x - 0.52, y + 0.025, z - 0.035, x - 0.18, y + 0.09, z + 0.03, furn);
    mb.box(x + 0.02, y + 0.025, z - 0.2, x + 0.1, y + 0.075, z - 0.05, mag); mb.box(x - 0.1, y + 0.025, z + 0.04, x - 0.04, y + 0.07, z + 0.12, gm);
    mb.box(x - 0.16, y + 0.1, z - 0.006, x + 0.14, y + 0.104, z + 0.006, cy); mb.box(x + 0.56, y + 0.075, z - 0.008, x + 0.58, y + 0.1, z + 0.008, cy);
    for (let i = 0; i < 2; i++) { mb.box(x - 0.44 + i * 0.14, y + 0.025, z + 0.08, x - 0.34 + i * 0.14, y + 0.06, z + 0.18, mag); mb.box(x - 0.44 + i * 0.14, y + 0.06, z + 0.125, x - 0.34 + i * 0.14, y + 0.064, z + 0.135, cy); }
  } else if (k === "vest") {
    const ol = O("vestfab"); mb.box(x - 0.27, y, z - 0.3, x + 0.27, y + 0.08, z + 0.3, ol);
    mb.box(x - 0.2, y + 0.08, z - 0.22, x + 0.2, y + 0.11, z + 0.05, O("grain", { col: [0.3, 0.33, 0.2] }));
    for (const sx of [-0.16, 0.16]) mb.box(x + sx - 0.05, y + 0.08, z - 0.34, x + sx + 0.05, y + 0.1, z - 0.24, O("grain", { col: [0.22, 0.2, 0.14] }));
    for (let i = 0; i < 3; i++) mb.box(x - 0.2 + i * 0.14, y + 0.08, z + 0.1, x - 0.1 + i * 0.14, y + 0.12, z + 0.22, O("grain", { col: [0.34, 0.36, 0.22] }));
    mb.box(x - 0.08, y + 0.11, z - 0.12, x + 0.08, y + 0.115, z - 0.04, O("white", { col: [1, 0.85, 0.2], em: 0.8 })); // reflective tag
  } else if (k === "take") {
    const m = m4.fromTY(m4.create(), x, y, z, 0.25); m4.rotX(m, -0.42);
    mb.withXf(m, () => { mb.box(-0.2, 0, -0.02, 0.2, 0.28, 0.02, Object.assign(O("grain", { col: [0.08, 0.08, 0.09] }), { faces: { pz: O("clapper", { col: [1, 1, 1] }) } }));
      const arm = m4.fromTY(m4.create(), -0.2, 0.3, 0, 0); m4.rotZ(arm, 0.22); mb.withXf(arm, () => mb.box(0, 0, -0.025, 0.42, 0.06, 0.025, O("stripes"))); mb.box(-0.2, 0.28, -0.025, 0.2, 0.3, 0.025, O("stripes")); });
    mb.box(x - 0.08, y, z + 0.12, x + 0.1, y + 0.02, z + 0.22, O("white", { col: [1, 0.15, 0.1], em: 1.6 })); // REC lamp
  } else if (k === "token") { // ЖЕТОН УЛУЧШЕНИЯ: a red velvet tray, a stack of brass tokens and one on edge with a lit inlay
    const br = O("metal", { col: [0.95, 0.68, 0.25] }), gl = O("white", { col: [1, 0.72, 0.18], em: 1.5 });
    mb.box(x - 0.32, y, z - 0.2, x + 0.32, y + 0.03, z + 0.2, O("grain", { col: [0.42, 0.05, 0.08] }));
    for (let i = 0; i < 4; i++) { const h = y + 0.03 + i * 0.027, o = i % 2 ? 0.006 : 0; mb.box(x - 0.27 + o, h, z - 0.07, x - 0.13 + o, h + 0.022, z + 0.07, br); }
    mb.box(x - 0.225, y + 0.139, z - 0.025, x - 0.175, y + 0.141, z + 0.025, gl);
    mb.box(x + 0.02, y + 0.03, z - 0.016, x + 0.22, y + 0.23, z + 0.016, br);
    mb.box(x + 0.09, y + 0.1, z + 0.016, x + 0.15, y + 0.16, z + 0.02, gl); mb.box(x + 0.09, y + 0.1, z - 0.02, x + 0.15, y + 0.16, z - 0.016, gl);
  } else if (k === "gren") {
    mb.box(x - 0.3, y, z - 0.16, x + 0.3, y + 0.04, z + 0.16, O("wood"));
    for (let i = 0; i < 3; i++) { const gx = x - 0.18 + i * 0.18;
      mb.box(gx - 0.055, y + 0.04, z - 0.055, gx + 0.055, y + 0.19, z + 0.055, gm); mb.box(gx - 0.058, y + 0.1, z - 0.058, gx + 0.058, y + 0.13, z + 0.058, cy);
      mb.box(gx - 0.025, y + 0.19, z - 0.025, gx + 0.025, y + 0.23, z + 0.025, dark); }
  } else if (k === "water") {
    for (let i = 0; i < 3; i++) { const bx = x - 0.2 + i * 0.2, lay = i === 2;
      if (lay) { mb.box(bx - 0.13, y, z - 0.05, bx + 0.13, y + 0.09, z + 0.04, O("glass", { col: [0.85, 0.92, 0.95], gloss: 1 })); mb.box(bx - 0.05, y, z - 0.055, bx + 0.06, y + 0.095, z + 0.045, O("almond")); continue; }
      mb.box(bx - 0.05, y, z - 0.05, bx + 0.05, y + 0.26, z + 0.05, O("glass", { col: [0.85, 0.92, 0.95], gloss: 1 }));
      mb.box(bx - 0.052, y + 0.06, z - 0.052, bx + 0.052, y + 0.16, z + 0.052, O("almond"));
      mb.box(bx - 0.025, y + 0.26, z - 0.025, bx + 0.025, y + 0.31, z + 0.025, O("white", { col: [0.9, 0.85, 0.7] })); }
  }
}
GEN.shop = (L, r) => {
  const n = L.N, R0 = SHOP_ROOM, X0 = R0.x0, X1 = R0.x1, Z0 = R0.z0, Z1 = R0.z1, ch = L.ceilH; L.fixed = true;
  // fixed layout: everybody is teleported to the shop spawn, so connectivity must be flooded from the room itself.
  // (co-op passes the players' CURRENT positions as keeps — mostly outside the room — which used to wall up the whole shop)
  L.keeps = [{ x: R0.sx, z: R0.sz }]; L.keep = L.keeps[0];
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) if (x < X0 || x >= X1 || z < Z0 || z >= Z1) L.setWall(x, z, L.wallH);
  const warm = [1, 0.8, 0.52], cold = [0.62, 0.86, 1], neon = [1, 0.22, 0.3], ptx = ["products1", "products2", "products3"];
  const board = (row) => ({ layer: T[row < 4 ? "shopboard1" : row < 8 ? "shopboard2" : "shopboard3"], uv: "local", rv: 0.25, vo: row < 4 ? row * 0.25 : row < 8 ? (row - 4) * 0.25 : (row - 8) * 0.25, em: 0.9 });
  // hanging double-sided sign: board text row `row`, centre x, z, bottom y
  const hang = (mb, row, x, z, y, w) => { const o = board(row), h = w / 3.3;
    mb.quad([x - w / 2, y, z + 0.021], [w, 0, 0], [0, h, 0], [0, 0, 1], o); mb.quad([x + w / 2, y, z - 0.021], [-w, 0, 0], [0, h, 0], [0, 0, -1], o);
    mb.box(x - w / 2 - 0.02, y - 0.02, z - 0.02, x + w / 2 + 0.02, y + h + 0.02, z + 0.02, O("grain", { col: [0.15, 0.12, 0.1] }), "px nx py ny");
    for (const sx of [-1, 1]) mb.box(x + sx * w * 0.4 - 0.008, y + h, z - 0.008, x + sx * w * 0.4 + 0.008, ch, z + 0.008, O("metal", { col: [0.3, 0.3, 0.3] })); };
  // ---- north: back shelves, till desk under the neon sign
  L.occupy(X0, Z0, 26 - X0, 1, 2.25); L.occupy(31, Z0, X1 - 31, 1, 2.25); L.occupy(26, Z0, 5, 1, 1.3);
  const t1 = ptx[Math.floor(r() * 3)], t2 = ptx[Math.floor(r() * 3)];
  L.props.push((mb) => { buildShelfX(mb, Z0, X0, 26, t1); buildShelfX(mb, Z0, 31, X1, t2);
    mb.box(26, 0, Z0 + 0.1, 31, 1.3, Z0 + 0.95, Object.assign(O("wood", { col: [0.6, 0.45, 0.35] }), { faces: { pz: { layer: T.products3, uv: "wu_lv", su: 2, sub: 1, col: [0.85, 0.8, 0.75] } } }));
    // big neon sign on the back wall
    mb.box(25.9, 2.05, Z0 - 0.06, 31.1, 3.0, Z0 + 0.02, O("grain", { col: [0.06, 0.05, 0.06] }));
    mb.quad([26.0, 2.12, Z0 + 0.03], [5.0, 0, 0], [0, 0.8, 0], [0, 0, 1], { layer: T.shopsign, uv: "local", rv: 0.16, vo: 0.41, em: 2.4, sp: 2 }); });
  L.dyn(28.5, 2.4, Z0 + 0.8, neon, 1.25, 7.5, 2); L.bake(28.5, 2.5, Z0 + 0.7, neon, 0.45, 5);
  // till desk with cash register, CRT and bell
  L.occupy(26, Z0 + 1, 5, 1, 1.0);
  L.props.push((mb) => { const z = Z0 + 1;
    mb.box(26.05, 0, z + 0.05, 30.95, 0.92, z + 0.95, Object.assign(O("laminate", { col: [0.55, 0.2, 0.18] }), { faces: { pz: O("laminate", { col: [0.5, 0.16, 0.14] }) } }));
    mb.box(26.0, 0.92, z, 31.0, 1.0, z + 1.0, O("laminate", { col: [0.85, 0.82, 0.74] }));
    mb.box(26.05, 0.55, z + 0.95, 30.95, 0.6, z + 1.0, O("white", { col: [1, 0.75, 0.25], em: 1.1 }));
    // cash register: base, keys, drawer, display
    mb.box(27.0, 1.0, z + 0.25, 27.7, 1.14, z + 0.85, O("crtcase", { col: [0.6, 0.6, 0.58] })); mb.box(27.05, 1.14, z + 0.3, 27.65, 1.28, z + 0.62, O("crtcase", { col: [0.5, 0.5, 0.5] }));
    for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) mb.box(27.1 + a * 0.14, 1.14, z + 0.66 + b * 0.06, 27.2 + a * 0.14, 1.17, z + 0.7 + b * 0.06, O("white", { col: a === 3 ? [0.9, 0.3, 0.2] : [0.9, 0.88, 0.8] }));
    mb.box(27.12, 1.28, z + 0.32, 27.58, 1.42, z + 0.38, O("crtcase", { col: [0.3, 0.3, 0.3] })); mb.quad([27.15, 1.3, z + 0.381], [0.4, 0, 0], [0, 0.1, 0], [0, 0, 1], O("white", { col: [0.3, 1, 0.45], em: 2.2, sp: 2 }));
    buildDeskCRT(mb, 29.6, 1.0, z + 0.45);
    mb.box(28.35, 1.0, z + 0.55, 28.5, 1.03, z + 0.7, O("metal")); mb.box(28.38, 1.03, z + 0.58, 28.47, 1.09, z + 0.67, O("metal", { col: [0.95, 0.8, 0.35], gloss: 1 })); // bell
    // "КАССА" plate on the desk front (a hanging board here used to hide the neon sign from the room)
    mb.box(27.9, 0.6, z + 1.0, 29.1, 0.92, z + 1.02, O("grain", { col: [0.15, 0.12, 0.1] }));
    mb.quad([27.94, 0.62, z + 1.025], [1.12, 0, 0], [0, 0.28, 0], [0, 0, 1], board(5)); });
  L.bake(27.4, 1.6, Z0 + 2.2, [0.4, 1, 0.5], 0.3, 2.5); L.bake(29.6, 1.5, Z0 + 2.1, [0.5, 0.8, 1], 0.4, 3);
  // ---- west: two shelf units, east: fridges + boxes
  for (const [z0, z1] of [[Z0 + 1, 28], [29, Z1]]) { L.occupy(X0, z0, 1, z1 - z0, 2.25); const tx = ptx[Math.floor(r() * 3)]; L.props.push((mb) => buildShelf(mb, X0, z0, z1, tx)); }
  // ---- АВТОМАТ ГАЗВОДЫ between the shelves (this visit's syrup flask glow is drawn live in 24_shop drawShopOffers)
  L.occupy(Math.floor(SODA_POS.x), Math.floor(SODA_POS.z), 1, 1, SODA_BOX.h); L.props.push((mb) => buildSodaMachine(mb, SODA_POS.x, SODA_POS.z));
  L.bake(SODA_POS.x + 0.9, 1.75, SODA_POS.z, [1, 0.45, 0.35], 0.35, 2.4); L.vend = { x: SODA_POS.x, z: SODA_POS.z };
  L.occupy(X1 - 1, Z0 + 1, 1, 9, 2.0);
  L.props.push((mb) => { for (let z = Z0 + 1; z < Z0 + 10; z++) { mb.box(X1 - 0.9, 0, z, X1, 2.0, z + 1, Object.assign(O("white", { col: [0.82, 0.84, 0.86] }), { faces: { nx: O("milk", { em: 0.5, gloss: 1, col: [0.8, 0.92, 1] }) } })); mb.box(X1 - 0.95, 0, z + 0.96, X1 - 0.9, 2.0, z + 1, O("metal", { col: [0.4, 0.4, 0.42] })); } });
  for (let z = Z0 + 2; z < Z0 + 10; z += 3) L.bake(X1 - 1.6, 1.3, z + 0.5, cold, 0.55, 3.6);
  L.dyn(X1 - 1.5, 1.6, Z0 + 5.5, cold, 0.5, 5, 1);
  L.occupy(X1 - 1, Z0 + 10, 1, Z1 - Z0 - 10, 1.25);
  L.props.push((mb) => { for (let z = Z0 + 10; z < Z1; z++) { const hh = 0.5 + Math.floor(r() * 2) * 0.38; for (let y = 0; y < hh + 0.4; y += 0.42) { const j = (r() - 0.5) * 0.1;
    mb.box(X1 - 0.95 + j, y, z + 0.06, X1 - 0.08 + j, y + 0.4, z + 0.94, O("cardboard")); } } });
  // ---- freezer chest + carts near the entrance
  L.occupy(X0 + 1, Z1 - 3, 2, 2, 0.9);
  L.props.push((mb) => { const x = X0 + 1, z = Z1 - 3;
    mb.box(x + 0.05, 0, z + 0.05, x + 1.95, 0.82, z + 1.95, O("white", { col: [0.86, 0.86, 0.84] }));
    mb.box(x + 0.1, 0.82, z + 0.1, x + 1.9, 0.9, z + 1.9, Object.assign(O("white", { col: [0.8, 0.8, 0.8] }), { faces: { py: O("milk", { em: 0.6, gloss: 1.2, col: [0.7, 0.9, 1] }) } }));
    mb.box(x + 0.05, 0.5, z + 1.95, x + 1.95, 0.56, z + 1.99, O("white", { col: [0.2, 0.5, 1], em: 0.9 })); });
  L.bake(X0 + 2, 1.2, Z1 - 2, cold, 0.45, 3);
  L.occupy(X1 - 3, Z1 - 2, 1, 1, 1.0); L.occupy(X0 + 1, Z1 - 5, 1, 1, 1.0);
  L.props.push((mb) => { buildCart(mb, X1 - 2.5, Z1 - 1.5, 0.4); buildCart(mb, X0 + 1.5, Z1 - 4.5, -0.3); });
  // ---- entrance door + exit sign + posters on the south wall
  L.props.push((mb) => { const z = Z1 - 0.01;
    mb.box(26.8, 0, z - 0.04, 29.2, 2.35, z, O("metal", { col: [0.25, 0.25, 0.27] }));
    mb.quad([29.05, 0.08, z - 0.05], [-2.1, 0, 0], [0, 2.15, 0], [0, 0, -1], O("glass", { col: [0.35, 0.42, 0.45], gloss: 1.2, em: 0.12 }));
    mb.box(27.98, 0.08, z - 0.07, 28.02, 2.25, z - 0.04, O("metal", { col: [0.3, 0.3, 0.32] }));
    mb.quad([28.6, 2.48, z - 0.03], [-1.2, 0, 0], [0, 0.3, 0], [0, 0, -1], Object.assign(board(6), { em: 1.6 }));
    mb.quad([24.4, 0.9, z - 0.02], [-0.7, 0, 0], [0, 1.3, 0], [0, 0, -1], O("poster", { em: 0.15, ru: 0.5 }));
    mb.quad([32.4, 0.9, z - 0.02], [-0.7, 0, 0], [0, 1.3, 0], [0, 0, -1], O("poster", { em: 0.15, ru: 0.5, uo: 0.5 }));
    mb.quad([26.4, 0.012, Z1 - 0.1], [3.2, 0, 0], [0, 0, -1.2], [0, 1, 0], O("grain", { col: [0.25, 0.12, 0.1] })); }); // door mat
  L.bake(28, 2.5, Z1 - 0.7, [0.25, 1, 0.45], 0.5, 3.2);
  // ---- counters with goods, hanging name boards and a spot light each
  BALANCE.shopSlots.forEach((k, i) => { const s = SHOP_SLOTS[i]; if (!s) return; const cx = s.x, cz = s.z, row = i >= 5 ? i + 3 : i;
    L.occupy(Math.floor(cx - 1), Math.floor(cz), 2, 1, 0.95);
    L.props.push((mb) => {
      mb.box(cx - 0.95, 0, cz - 0.45, cx + 0.95, 0.86, cz + 0.45, Object.assign(O("laminate", { col: [0.5, 0.34, 0.24] }), { faces: { pz: O("counterfront"), nz: O("counterfront") } }));
      mb.box(cx - 0.98, 0.86, cz - 0.48, cx + 0.98, 0.95, cz + 0.48, O("laminate", { col: [0.88, 0.84, 0.76], gloss: 0.4 }));
      mb.box(cx - 0.98, 0, cz - 0.48, cx + 0.98, 0.08, cz + 0.48, O("grain", { col: [0.12, 0.1, 0.08] }), "px nx pz nz");
      buildShopItem(mb, k, cx, 0.95, cz);
      hang(mb, row, cx, cz, 2.22, 1.3);
    });
    L.bake(cx, 2.6, cz + 0.2, warm, k === "rail" ? 0.8 : 0.95, 3.8);
    if (k === "rail" || k === "shotgun") L.dyn(cx + 0.1, 1.15, cz, SHOP_RAILC, 0.55, 2.6, 2);
  });
  L.shop = BALANCE.shopSlots.map((k, i) => ({ k, i, x: SHOP_SLOTS[i].x, y: 0.95, z: SHOP_SLOTS[i].z }));
  // ---- ceiling: few warm panels, some dead, two flickering
  let fl = 0;
  for (let z = Z0 + 1; z < Z1; z += 3) for (let x = X0 + 2; x < X1 - 1; x += 3) { const i = L.idx(x, z); if (L.wall[i]) continue; const roll = r();
    if (roll < 0.22) L.panel.set(i, { layer: T.panel_off, uv: "local" });
    else if (roll < 0.36 && fl < 2) { fl++; L.panel.set(i, { layer: T.panel, uv: "local", em: 1.25, sp: fl === 1 ? 1 : 4, col: [1, 0.9, 0.7] }); L.dyn(x + 0.5, ch - 0.25, z + 0.5, warm, 0.75, 6, fl === 1 ? 1 : 4); }
    else { L.panel.set(i, { layer: T.panel, uv: "local", em: 1.1, col: [1, 0.88, 0.66] }); L.bake(x + 0.5, ch - 0.2, z + 0.5, warm, 0.5, 5.5); } }
};
// АВТОМАТ ГАЗВОДЫ (street soda machine): red cabinet, lit sign box, dark niche with a faceted glass, coin plate; front faces +x
function buildSodaMachine(mb, cx, cz) {
  const x0 = cx - 0.44, x1 = cx + 0.4, z0 = cz - 0.42, z1 = cz + 0.42, red = O("laminate", { col: [0.62, 0.09, 0.07], gloss: 0.5 }), cream = O("white", { col: [0.88, 0.85, 0.76] });
  mb.box(x0, 0, z0, x1, 0.1, z1, O("grain", { col: [0.1, 0.08, 0.07] })); mb.box(x0, 0.1, z0, x1, 1.6, z1, red);
  mb.box(x0 - 0.005, 0.74, z0 - 0.005, x1 + 0.005, 0.79, z1 + 0.005, cream); mb.box(x0 + 0.02, 1.6, z0 + 0.02, x1 - 0.02, 1.93, z1 - 0.02, cream);
  mb.quad([x1 - 0.015, 1.67, z1 - 0.06], [0, 0, -(z1 - z0 - 0.12)], [0, 0.2, 0], [1, 0, 0], { layer: T.sodasign, uv: "local", rv: 0.22, vo: 0.39, em: 2.0, sp: 2 });
  mb.quad([x1 + 0.003, 0.86, cz + 0.2], [0, 0, -0.4], [0, 0.52, 0], [1, 0, 0], O("grain", { col: [0.03, 0.03, 0.035] })); // niche
  mb.box(x1, 0.86, cz - 0.19, x1 + 0.07, 0.885, cz + 0.19, O("metal")); // drip grate
  mb.box(x1 + 0.01, 0.885, cz - 0.035, x1 + 0.06, 1.0, cz + 0.035, O("glass", { col: [0.55, 0.66, 0.7], gloss: 1.2, em: 0.15 })); // the glass
  mb.box(x1, 1.16, cz + 0.27, x1 + 0.02, 1.36, cz + 0.37, O("metal", { col: [0.78, 0.72, 0.55], gloss: 1 }));
  mb.quad([x1 + 0.021, 1.3, cz + 0.34], [0, 0, -0.04], [0, 0.012, 0], [1, 0, 0], O("grain", { col: [0.02, 0.02, 0.02] })); // coin slot
  for (let i = 0; i < 2; i++) mb.box(x1, 1.18 + i * 0.1, cz - 0.36, x1 + 0.025, 1.24 + i * 0.1, cz - 0.27, cream); // buttons
  mb.box(x1, 0.42, cz - 0.2, x1 + 0.01, 0.66, cz + 0.2, cream); // price plate
}
// small CRT on the till (shared with the desk look)
function buildDeskCRT(mb, x, y, z) {
  mb.box(x - 0.24, y, z - 0.2, x + 0.24, y + 0.4, z + 0.22, O("crtcase"));
  mb.quad([x - 0.19, y + 0.05, z + 0.221], [0.38, 0, 0], [0, 0.3, 0], [0, 0, 1], O("crt", { em: 1.3, sp: 2 }));
}

// ---------- shell emission ----------
function emitShell(L, mb) {
  const th = L.th, n = L.N;
  const fo = Object.assign({ sub: 1 }, th.floor, { layer: T[th.floor.layer] });
  const wo = Object.assign({ sub: 1 }, th.wall, { layer: T[th.wall.layer] });
  const co = th.ceilO ? Object.assign({ sub: 1 }, th.ceilO, { layer: T[th.ceilO.layer] }) : null;
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const i = z * n + x; if (L.wall[i]) continue;
    mb.quad([x, 0, z + 1], [1, 0, 0], [0, 0, -1], [0, 1, 0], fo);
    if (L.hasCeil && co) mb.quad([x, L.ceilH, z], [1, 0, 0], [0, 0, 1], [0, -1, 0], L.panel.get(i) || co);
  }
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const i = z * n + x; if (!L.wall[i]) continue; const H = L.topH[i];
    const band = L.band[i];
    // a face is drawn from the neighbour's top (0 for an open cell, topH for a lower wall) up to this wall's top: walls of
    // different heights side by side (the boss storm zone breaks them to 0.5..2.8 m) used to leave the step faces out (holes)
    const face = (P, U, nrm, h0) => {
      if (band >= 0) { const bh = Math.min(1.1, H); if (h0 < bh) mb.quad([P[0], h0, P[2]], U, [0, bh - h0, 0], nrm, { layer: band, su: 1, sub: 1 }); const b0 = Math.max(bh, h0); if (H > b0 + 1e-3) mb.quad([P[0], b0, P[2]], U, [0, H - b0, 0], nrm, wo); }
      else mb.quad([P[0], h0, P[2]], U, [0, H - h0, 0], nrm, wo);
    };
    const nb = (xx, zz) => { if (!L.inb(xx, zz)) return -1; const j = zz * n + xx; return !L.wall[j] ? 0 : L.topH[j] < H - 1e-3 ? L.topH[j] : -1; }; // face base or -1 (hidden)
    let h0;
    if ((h0 = nb(x + 1, z)) >= 0) face([x + 1, 0, z + 1], [0, 0, -1], [1, 0, 0], h0);
    if ((h0 = nb(x - 1, z)) >= 0) face([x, 0, z], [0, 0, 1], [-1, 0, 0], h0);
    if ((h0 = nb(x, z + 1)) >= 0) face([x, 0, z + 1], [1, 0, 0], [0, 0, 1], h0);
    if ((h0 = nb(x, z - 1)) >= 0) face([x + 1, 0, z], [-1, 0, 0], [0, 0, -1], h0);
    if (!L.hasCeil) mb.quad([x, H, z + 1], [1, 0, 0], [0, 0, -1], [0, 1, 0], Object.assign({}, wo, { layer: L.ti === 6 ? T.rock : T.ceiltile, col: L.ti === 6 ? [0.7, 0.8, 0.8] : [0.6, 0.55, 0.45] }));
  }
}
function fixConnectivity(L) {
  const n = L.N, seen = new Uint8Array(n * n), q = [];
  const kc = (k) => L.idx(clamp(Math.floor(k.x), 1, n - 2), clamp(Math.floor(k.z), 1, n - 2));
  const flood = (s) => { L.topH[s] = 0; L.wall[s] = 0; if (seen[s]) return; seen[s] = 1; q.push(s);
    while (q.length) { const c = q.pop(), x = c % n, z = (c / n) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, zz = z + dz; if (!L.inb(xx, zz)) continue; const j = zz * n + xx; if (seen[j] || L.topH[j] > 0) continue; seen[j] = 1; q.push(j); } } };
  flood(kc(L.keeps[0]));
  // extra keeps (co-op: one per player) — carve a proper three-cell corridor to
  // the main region if a player was placed on the other side of a partition.
  for (let k = 1; k < L.keeps.length; k++) {
    let c = kc(L.keeps[k]); if (seen[c]) continue; let x = c % n, z = (c / n) | 0; const t = kc(L.keeps[0]), tx = t % n, tz = (t / n) | 0;
    for (let g = 0; g < 2 * n && !seen[z * n + x]; g++) {
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, zz = z + dz; if (!L.inner(xx, zz)) continue;
        const i = zz * n + xx; L.wall[i] = 0; L.topH[i] = 0; L.band[i] = -1;
      }
      if (x !== tx) x += Math.sign(tx - x); else if (z !== tz) z += Math.sign(tz - z); else break;
    }
    flood(c);
  }
  for (let i = 0; i < n * n; i++) if (!seen[i] && L.topH[i] === 0) { L.wall[i] = 1; L.topH[i] = L.wallH; }
}
// 2D line of sight between points through cells; blocked if wall (or topH>=minH)
function losCells(L, ax, az, bx, bz, minH) {
  const n = L.N; let x = Math.floor(ax), z = Math.floor(az); const ex = Math.floor(bx), ez = Math.floor(bz);
  const dx = bx - ax, dz = bz - az; const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(1 / dx) : 1e9, tdz = dz !== 0 ? Math.abs(1 / dz) : 1e9;
  let tmx = dx !== 0 ? (dx > 0 ? x + 1 - ax : ax - x) * tdx : 1e9, tmz = dz !== 0 ? (dz > 0 ? z + 1 - az : az - z) * tdz : 1e9;
  for (let k = 0; k < 200; k++) {
    if (x === ex && z === ez) return true;
    if (tmx < tmz) { x += sx; tmx += tdx; } else { z += sz; tmz += tdz; }
    if (x === ex && z === ez) return true;
    if (x < 0 || z < 0 || x >= n || z >= n) return false;
    const h = L.topH[z * n + x]; if (minH === undefined ? L.wall[z * n + x] : h >= minH) return false;
  }
  return true;
}
function bakeLevel(L, data, cells) {
  const n = L.N, lights = L.bakeLights;
  for (const l of lights) {
    l.cx = Math.floor(l.x); l.cz = Math.floor(l.z); l.R = Math.ceil(l.range); const D = 2 * l.R + 1; l.D = D; l.vis = new Float32Array(D * D);
    for (let dz = -l.R; dz <= l.R; dz++) for (let dx = -l.R; dx <= l.R; dx++) { const x = l.cx + dx, z = l.cz + dz; if (!L.inb(x, z)) continue; l.vis[(dz + l.R) * D + dx + l.R] = losCells(L, l.x, l.z, x + 0.5, z + 0.5) ? 1 : 0.08; }
  }
  const B = 8, nb = Math.ceil(n / B), buckets = []; for (let i = 0; i < nb * nb; i++) buckets.push([]);
  for (const l of lights) { const x0 = clamp(Math.floor((l.x - l.range) / B), 0, nb - 1), x1 = clamp(Math.floor((l.x + l.range) / B), 0, nb - 1), z0 = clamp(Math.floor((l.z - l.range) / B), 0, nb - 1), z1 = clamp(Math.floor((l.z + l.range) / B), 0, nb - 1); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) buckets[z * nb + x].push(l); }
  const contrib = (px, py, pz, nx, ny, nz, ci, out, flat) => {
    const cx = ci % n, cz = (ci / n) | 0; const bl = buckets[Math.floor(cz / B) * nb + Math.floor(cx / B)]; let r = 0, g = 0, b = 0;
    for (let k = 0; k < bl.length; k++) {
      // cheap integer window + visibility skips before the sqrt (the skips are independent, so their order does not change the result)
      const l = bl[k], D = l.D, lx = cx - l.cx + l.R, lz = cz - l.cz + l.R; if (lx < 0 || lz < 0 || lx >= D || lz >= D) continue;
      const vis = l.vis[lz * D + lx]; if (!vis) continue;
      const dx = l.x - px, dy = l.y - py, dz = l.z - pz; const d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d >= l.range) continue;
      let att = 1 - d / l.range; att *= att; const ndl = flat ? 0.75 : Math.max(0, (nx * dx + ny * dy + nz * dz) / (d + 1e-4)) * 0.8 + 0.2; const k2 = att * ndl * vis;
      r += l.r * k2; g += l.g * k2; b += l.b * k2;
    }
    out[0] = r; out[1] = g; out[2] = b;
  };
  const tmp = [0, 0, 0]; const cnt = data.length / STRIDE;
  for (let v = 0; v < cnt; v++) { const o = v * STRIDE; contrib(data[o], data[o + 1], data[o + 2], data[o + 3], data[o + 4], data[o + 5], cells[v], tmp, false); data[o + 12] = tmp[0]; data[o + 13] = tmp[1]; data[o + 14] = tmp[2]; }
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const i = z * n + x; contrib(x + 0.5, 1.2, z + 0.5, 0, 1, 0, i, tmp, true); L.probe[i * 3] = tmp[0]; L.probe[i * 3 + 1] = tmp[1]; L.probe[i * 3 + 2] = tmp[2]; }
}
function waterMesh(L, w) {
  const mb = new MB(), n = L.N; const o = { layer: T.water, su: 3, sub: 1, col: w.col, em: w.em, gloss: w.top ? 1.2 : 0 };
  if (w.top) { for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) if (!L.wall[z * n + x]) mb.quad([x, w.y, z + 1], [1, 0, 0], [0, 0, -1], [0, 1, 0], o); }
  else { o.sub = 4; mb.quad([0, w.y, 0], [n, 0, 0], [0, 0, n], [0, -1, 0], o); }
  return makeMesh(mb.data());
}
// grid only (no GPU): used by the client before meshing and by the authoritative server
function buildGrid(ti, opts = {}) {
  const L = new Level(ti, opts); const seed = opts.seed || Math.floor(Math.random() * 1e9); const r = mulberry32(seed); L.seed = seed; L.rng = r;
  const g = ti === 7 ? "backrooms" : THEMES[ti].id; GEN[g](L, r);
  if (!L.fixed) for (let z = 0; z < L.N; z++) for (let x = 0; x < L.N; x++) if (L.isKeep(x, z) && L.inner(x, z) && L.topH[L.idx(x, z)] > 0 && L.wall[L.idx(x, z)]) L.clearCell(x, z);
  fixConnectivity(L);
  if (L.open) L.hasCeil = false; // КАССЕТНИК tape world: generated with its ceiling lamps (they light the floor), shown without the lid (8 m boss, open sky)
  const n = L.N;
  for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) {
    const i = z * n + x; if (L.topH[i] > 0) continue; let walls = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (L.topH[(z + dz) * n + x + dx] > 0) walls++;
    L.spawnCells.push({ x, z, w: walls >= 2 ? 1.5 : 0.6 });
  }
  return L;
}
function gridHash(L) { let h = 2166136261; for (let i = 0; i < L.topH.length; i++) { h ^= Math.round(L.topH[i] * 20); h = Math.imul(h, 16777619); } return h >>> 0; }
function buildLevel(ti, opts = {}) {
  const t0 = performance.now();
  const L = buildGrid(ti, opts);
  const mb = new MB(); emitShell(L, mb); for (const p of L.props) p(mb);
  const data = mb.data(); bakeLevel(L, data, mb.cell);
  L.mesh = makeMesh(data); L.vcount = data.length / STRIDE;
  if (L.water) L.waterMesh = waterMesh(L, L.water);
  // spawn candidates: free cells, darker/cornered preferred
  for (const c of L.spawnCells) { const i = c.z * L.N + c.x, lum = L.probe[i * 3] + L.probe[i * 3 + 1] + L.probe[i * 3 + 2]; if (lum < 0.6) c.w += 1.2; }
  L.buildMs = performance.now() - t0;
  return L;
}
function freeLevel(L) { if (!L) return; freeMesh(L.mesh); if (L.waterMesh) freeMesh(L.waterMesh); }

// ---------- queries ----------
function probeAt(L, x, z, out) { const n = L.N; const cx = clamp(Math.floor(x), 0, n - 1), cz = clamp(Math.floor(z), 0, n - 1); const i = (cz * n + cx) * 3; out[0] = L.probe[i]; out[1] = L.probe[i + 1]; out[2] = L.probe[i + 2]; return out; }
// 3D ray vs level. returns distance (or maxD) and normal into hit object
const RAYHIT = { t: 0, nx: 0, ny: 0, nz: 0, what: 0 };
function rayLevel(L, ox, oy, oz, dx, dy, dz, maxD) {
  const n = L.N; let tMax = maxD; RAYHIT.nx = 0; RAYHIT.ny = 0; RAYHIT.nz = 0; RAYHIT.what = 0;
  if (dy < 0) { const t = (0 - oy) / dy; if (t < tMax) { tMax = t; RAYHIT.ny = 1; RAYHIT.what = 1; } }
  if (L.hasCeil && dy > 0) { const t = (L.ceilH - oy) / dy; if (t < tMax) { tMax = t; RAYHIT.ny = -1; RAYHIT.what = 2; } }
  let x = Math.floor(ox), z = Math.floor(oz); const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(1 / dx) : 1e9, tdz = dz !== 0 ? Math.abs(1 / dz) : 1e9;
  let tmx = dx !== 0 ? (dx > 0 ? x + 1 - ox : ox - x) * tdx : 1e9, tmz = dz !== 0 ? (dz > 0 ? z + 1 - oz : oz - z) * tdz : 1e9;
  let tEnter = 0, axis = -1;
  for (let k = 0; k < 400; k++) {
    if (x < 0 || z < 0 || x >= n || z >= n) break;
    const h = L.topH[z * n + x]; const tExit = Math.min(tmx, tmz);
    if (h > 0) {
      const yEnter = oy + dy * tEnter;
      if (yEnter < h && tEnter > 0) { if (tEnter < tMax) { tMax = tEnter; RAYHIT.ny = 0; RAYHIT.nx = axis === 0 ? -sx : 0; RAYHIT.nz = axis === 1 ? -sz : 0; RAYHIT.what = 3; } break; }
      if (dy < 0) { const tt = (h - oy) / dy; if (tt >= tEnter && tt <= tExit && tt < tMax) { tMax = tt; RAYHIT.nx = 0; RAYHIT.nz = 0; RAYHIT.ny = 1; RAYHIT.what = 4; break; } }
    }
    if (tExit > tMax) break;
    tEnter = tExit;
    if (tmx < tmz) { x += sx; tmx += tdx; axis = 0; } else { z += sz; tmz += tdz; axis = 1; }
  }
  RAYHIT.t = tMax; return tMax;
}
