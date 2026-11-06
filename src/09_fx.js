// ===== particles (additive), voxels (solid), tracers, lights =====
const PCAP = 3000;
const PT = { n: 0, x: new Float32Array(PCAP), y: new Float32Array(PCAP), z: new Float32Array(PCAP), vx: new Float32Array(PCAP), vy: new Float32Array(PCAP), vz: new Float32Array(PCAP),
  life: new Float32Array(PCAP), max: new Float32Array(PCAP), size: new Float32Array(PCAP), r: new Float32Array(PCAP), g: new Float32Array(PCAP), b: new Float32Array(PCAP), em: new Float32Array(PCAP),
  fl: new Uint8Array(PCAP), layer: new Uint8Array(PCAP) };
// flags: 1 gravity, 2 stretch, 4 drag, 8 rise, 16 shrink, 32 fade
function addPart(x, y, z, vx, vy, vz, life, size, r, g, b, em, fl, layer) {
  let i = PT.n; if (i >= PCAP) i = (Math.random() * PCAP) | 0; else PT.n++;
  PT.x[i] = x; PT.y[i] = y; PT.z[i] = z; PT.vx[i] = vx; PT.vy[i] = vy; PT.vz[i] = vz; PT.life[i] = PT.max[i] = life; PT.size[i] = size;
  PT.r[i] = r; PT.g[i] = g; PT.b[i] = b; PT.em[i] = em; PT.fl[i] = fl; PT.layer[i] = layer === undefined ? T.white : layer;
}
function killPart(i) { const j = --PT.n; if (i === j) return; for (const k of ["x", "y", "z", "vx", "vy", "vz", "life", "max", "size", "r", "g", "b", "em", "fl", "layer"]) PT[k][i] = PT[k][j]; }
function updateParts(dt) {
  const g = S.L ? S.L.gravity : 22;
  for (let i = PT.n - 1; i >= 0; i--) {
    PT.life[i] -= dt; if (PT.life[i] <= 0) { killPart(i); continue; }
    const f = PT.fl[i];
    if (f & 1) PT.vy[i] -= g * 0.7 * dt;
    if (f & 8) PT.vy[i] += 3.5 * dt;
    if (f & 4) { const k = Math.exp(-dt * 3); PT.vx[i] *= k; PT.vy[i] *= k; PT.vz[i] *= k; }
    PT.x[i] += PT.vx[i] * dt; PT.y[i] += PT.vy[i] * dt; PT.z[i] += PT.vz[i] * dt;
    if (PT.y[i] < 0.02 && PT.vy[i] < 0) { PT.y[i] = 0.02; PT.vy[i] *= -0.3; PT.vx[i] *= 0.6; PT.vz[i] *= 0.6; }
  }
}
const _pm = m4.create();
function drawParts() {
  const B = R.add;
  for (let i = 0; i < PT.n; i++) {
    const k = PT.life[i] / PT.max[i], f = PT.fl[i]; const s = PT.size[i] * (f & 16 ? k : 1), em = PT.em[i] * (f & 32 ? k : 1);
    if (f & 2) { const x = PT.x[i], y = PT.y[i], z = PT.z[i]; beamMatrix(_pm, x, y, z, x - PT.vx[i] * 0.03, y - PT.vy[i] * 0.03, z - PT.vz[i] * 0.03, s, s); }
    else { m4.identity(_pm); _pm[0] = _pm[5] = _pm[10] = s; _pm[12] = PT.x[i]; _pm[13] = PT.y[i]; _pm[14] = PT.z[i]; }
    B.push(_pm, PT.r[i], PT.g[i], PT.b[i], em, 0, 0, 0, PT.layer[i]);
  }
}
function spawnSpark(x, y, z, vx, vy, vz, col, life, size) { addPart(x, y, z, vx, vy, vz, life * rand(0.6, 1.3), size || 0.025, col[0], col[1], col[2], 3.2, 1 | 2 | 32); }
function spawnDust(x, y, z, n) { const c = S.L ? S.L.th.fogRGB : [0.6, 0.6, 0.6]; for (let i = 0; i < n; i++) addPart(x + rand(-0.3, 0.3), y, z + rand(-0.3, 0.3), rand(-1.5, 1.5), rand(0.2, 1.2), rand(-1.5, 1.5), rand(0.4, 0.8), rand(0.08, 0.16), c[0], c[1], c[2], 0.22, 4 | 32 | 16); }
function spawnBubbles(x, y, z, n) { for (let i = 0; i < n; i++) addPart(x + rand(-0.2, 0.2), y + rand(-0.1, 0.2), z + rand(-0.2, 0.2), rand(-0.3, 0.3), rand(0.5, 1.5), rand(-0.3, 0.3), rand(1.2, 2.6), rand(0.035, 0.08), 0.7, 0.95, 1, 0.9, 8 | 4 | 32); }

// voxels (solid instanced cubes with physics)
const VCAP = 4000;
const VX = { n: 0, x: new Float32Array(VCAP), y: new Float32Array(VCAP), z: new Float32Array(VCAP), vx: new Float32Array(VCAP), vy: new Float32Array(VCAP), vz: new Float32Array(VCAP),
  ax: new Float32Array(VCAP), ay: new Float32Array(VCAP), wx: new Float32Array(VCAP), wy: new Float32Array(VCAP), s: new Float32Array(VCAP), life: new Float32Array(VCAP),
  r: new Float32Array(VCAP), g: new Float32Array(VCAP), b: new Float32Array(VCAP), em: new Float32Array(VCAP), layer: new Uint8Array(VCAP), sleep: new Uint8Array(VCAP) };
const VKEYS = ["x", "y", "z", "vx", "vy", "vz", "ax", "ay", "wx", "wy", "s", "life", "r", "g", "b", "em", "layer", "sleep"];
function addVoxel(x, y, z, vx, vy, vz, s, r, g, b, em, life, layer) {
  let i = VX.n; if (i >= VCAP) { i = (Math.random() * VCAP) | 0; } else VX.n++;
  VX.x[i] = x; VX.y[i] = y; VX.z[i] = z; VX.vx[i] = vx; VX.vy[i] = vy; VX.vz[i] = vz; VX.ax[i] = Math.random() * TAU; VX.ay[i] = Math.random() * TAU;
  VX.wx[i] = rand(-12, 12); VX.wy[i] = rand(-12, 12); VX.s[i] = s; VX.life[i] = life || rand(2.5, 4.5); VX.r[i] = r; VX.g[i] = g; VX.b[i] = b; VX.em[i] = em || 0; VX.layer[i] = layer === undefined ? T.skin : layer; VX.sleep[i] = 0;
}
function killVoxel(i) { const j = --VX.n; if (i === j) return; for (const k of VKEYS) VX[k][i] = VX[k][j]; }
function updateVoxels(dt) {
  const L = S.L, g = L.gravity, under = L.ti === 6, n = L.N;
  for (let i = VX.n - 1; i >= 0; i--) {
    VX.life[i] -= dt; if (VX.life[i] <= 0) { killVoxel(i); continue; }
    if (VX.sleep[i]) continue;
    const hs = VX.s[i] * 0.5;
    VX.vy[i] -= g * dt; if (under) { const k = Math.exp(-dt * 1.6); VX.vx[i] *= k; VX.vy[i] *= k; VX.vz[i] *= k; }
    let x = VX.x[i], y = VX.y[i], z = VX.z[i];
    const nx = x + VX.vx[i] * dt; if (cellH(L, Math.floor(nx), Math.floor(z)) > y - hs + 0.02) VX.vx[i] *= -0.35; else x = nx;
    const nz = z + VX.vz[i] * dt; if (cellH(L, Math.floor(x), Math.floor(nz)) > y - hs + 0.02) VX.vz[i] *= -0.35; else z = nz;
    y += VX.vy[i] * dt;
    const gh = Math.min(cellH(L, Math.floor(x), Math.floor(z)), 50);
    if (y - hs < gh) { y = gh + hs; if (VX.vy[i] < 0) VX.vy[i] *= -0.32; VX.vx[i] *= 0.62; VX.vz[i] *= 0.62; VX.wx[i] *= 0.5; VX.wy[i] *= 0.5; if (Math.abs(VX.vy[i]) < 0.6 && Math.abs(VX.vx[i]) + Math.abs(VX.vz[i]) < 0.15) { VX.vy[i] = 0; VX.sleep[i] = 1; VX.ax[i] = 0; } }
    if (L.hasCeil && y + hs > L.ceilH) { y = L.ceilH - hs; VX.vy[i] = -Math.abs(VX.vy[i]) * 0.3; }
    VX.x[i] = x; VX.y[i] = y; VX.z[i] = z; VX.ax[i] += VX.wx[i] * dt; VX.ay[i] += VX.wy[i] * dt;
  }
}
const _vmx = m4.create(), _probe = [0, 0, 0];
function drawVoxels() {
  const B = R.cube, L = S.L, cw = R.camW, ex = cw[12], ey = cw[13], ez = cw[14];
  for (let i = 0; i < VX.n; i++) {
    const life = VX.life[i]; let s = VX.s[i] * Math.min(1, life / 0.6);
    // a chunk passing through the camera (falling ceiling tiles of the boss storm) used to fill the screen with a giant slab:
    // shrink it away inside ~its own size around the eye
    const d = Math.hypot(VX.x[i] - ex, VX.y[i] - ey, VX.z[i] - ez), near = s * 0.9 + 0.3; if (d < near) { s *= clamp((d - 0.22) / (near - 0.22), 0, 1); if (s < 0.02) continue; }
    m4.fromTY(_vmx, VX.x[i], VX.y[i], VX.z[i], VX.ay[i]); if (VX.ax[i]) m4.rotX(_vmx, VX.ax[i]); m4.scale(_vmx, s, s, s);
    probeAt(L, VX.x[i], VX.z[i], _probe);
    B.push(_vmx, VX.r[i], VX.g[i], VX.b[i], VX.em[i], _probe[0], _probe[1], _probe[2], VX.layer[i]);
  }
}
function clearFX() { PT.n = 0; VX.n = 0; TR.length = 0; S.trans.length = 0; clearItemsFX(); }

// tracers
const TR = [];
function addTracer(ax, ay, az, bx, by, bz, w, k) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz); if (len < 0.3) return;
  TR.push({ ax, ay, az, dx: dx / len, dy: dy / len, dz: dz / len, len, t: 0, w, k, c: S.pal[0].slice(), c2: S.pal[1].slice() });
}
function updateTracers(dt) { for (let i = TR.length - 1; i >= 0; i--) { const t = TR[i]; t.t += dt; if (t.t * 340 - 9 > t.len) TR.splice(i, 1); } }
function drawTracers() {
  const B = R.add;
  for (const t of TR) {
    const head = Math.min(t.len, t.t * 340 + 2), tail = Math.max(0, head - 9);
    beamMatrix(_pm, t.ax + t.dx * tail, t.ay + t.dy * tail, t.az + t.dz * tail, t.ax + t.dx * head, t.ay + t.dy * head, t.az + t.dz * head, t.w, t.w);
    B.push(_pm, t.c[0], t.c[1], t.c[2], 3.5 * t.k, 0, 0, 0, T.white);
    if (t.t < 0.05) { const a = 1 - t.t / 0.05; beamMatrix(_pm, t.ax, t.ay, t.az, t.ax + t.dx * head, t.ay + t.dy * head, t.az + t.dz * head, t.w * 0.45, t.w * 0.45); B.push(_pm, t.c2[0], t.c2[1], t.c2[2], 1.3 * a * t.k, 0, 0, 0, T.white); }
  }
}
// transient lights
function addLight(x, y, z, r, g, b, i, range, life, muzzle) {
  if (muzzle) { const m = S.muzzle; Object.assign(m, { x, y, z, r, g, b, i, range, life, max: life }); if (S.trans[0] !== m) S.trans.unshift(m); return m; }
  const l = { x, y, z, r, g, b, i, range, life, max: life }; S.trans.push(l); if (S.trans.length > 24) S.trans.splice(1, 1); return l;
}
function updateLights(dt) { for (let i = S.trans.length - 1; i >= 0; i--) { const l = S.trans[i]; if (l.sticky) continue; l.life -= dt; if (l.life <= 0 && l !== S.muzzle) S.trans.splice(i, 1); } }

function impactFX(x, y, z, nx, ny, nz, big) {
  const pal = S.pal[0], p2 = S.pal[1];
  for (let i = 0; i < (big ? 6 : 3); i++) spawnSpark(x + nx * 0.03, y + ny * 0.03, z + nz * 0.03, nx * rand(2, 6) + rand(-2.5, 2.5), ny * rand(2, 6) + rand(-1, 3), nz * rand(2, 6) + rand(-2.5, 2.5), i % 2 ? pal : p2, 0.28, 0.022);
  if (big) { const c = S.L.th.fogRGB; addVoxel(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, nx * 3 + rand(-1, 1), ny * 3 + rand(0, 2), nz * 3 + rand(-1, 1), rand(0.03, 0.06), c[0] * 0.4, c[1] * 0.4, c[2] * 0.4, 0, rand(0.8, 1.6), T.concrete); }
  addPart(x + nx * 0.04, y + ny * 0.04, z + nz * 0.04, 0, 0, 0, 0.06, 0.09, pal[0], pal[1], pal[2], 3, 32);
}
