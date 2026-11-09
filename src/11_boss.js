// ===== boss: giant skeleton demon =====
const _bM = m4.create(), _bv = [0, 0, 0];
let BMODE = 0, BL = [0.3, 0.12, 0.06];
const BONE = [0.82, 0.76, 0.64], DARK = [0.13, 0.08, 0.07], BLACK = [0.01, 0.005, 0.005];
function xfp(M, x, y, z, o) { o[0] = M[0] * x + M[4] * y + M[8] * z + M[12]; o[1] = M[1] * x + M[5] * y + M[9] * z + M[13]; o[2] = M[2] * x + M[6] * y + M[10] * z + M[14]; return o; }
function bShatter(wx, wy, wz, s, c, em, layer) {
  const b = S.boss, dx = wx - b.x, dz = wz - b.z, dl = Math.hypot(dx, dz) || 1, sp = rand(3, 11);
  addVoxel(wx, wy, wz, (dx / dl) * sp + rand(-2, 2), rand(-1, 7), (dz / dl) * sp + rand(-2, 2), s, c[0], c[1], c[2], em, rand(3.5, 6), layer);
}
// distance from the camera to a boss part (M is rigid: rotation + translation; the part is a box of size sx,sy,sz at ox,oy,oz)
function bpartCamD(M, ox, oy, oz, sx, sy, sz) {
  const c = R.camW, ex = c[12] - M[12], ey = c[13] - M[13], ez = c[14] - M[14];
  const lx = Math.abs(ex * M[0] + ey * M[1] + ez * M[2] - ox) - sx / 2, ly = Math.abs(ex * M[4] + ey * M[5] + ez * M[6] - oy) - sy / 2, lz = Math.abs(ex * M[8] + ey * M[9] + ez * M[10] - oz) - sz / 2;
  return Math.hypot(Math.max(lx, 0), Math.max(ly, 0), Math.max(lz, 0));
}
function bpart(M, ox, oy, oz, sx, sy, sz, c, em, layer) {
  em = em || 0;
  // walking into the boss put the camera inside its bones: huge flat slabs across the screen. Parts touching the eye are skipped.
  if (BMODE === 1 && bpartCamD(M, ox, oy, oz, sx, sy, sz) < 0.3) return;
  if (BMODE === 1) { const f = S.boss.flash > 0 ? 2.2 : 0; pbox(M, ox, oy, oz, sx, sy, sz, c[0], c[1], c[2], em, BL[0] + f, BL[1] + f, BL[2] + f, layer === undefined ? T.bone : layer); }
  else if (BMODE === 2) { const n = clamp(Math.round(sx * sy * sz * 7), 1, 22); for (let i = 0; i < n; i++) { xfp(M, ox + rand(-0.5, 0.5) * sx, oy + rand(-0.5, 0.5) * sy, oz + rand(-0.5, 0.5) * sz, _bv); bShatter(_bv[0], _bv[1], _bv[2], rand(0.12, 0.32), Math.random() < 0.3 ? BLACK : c, em, layer === undefined ? T.bone : layer); } }
}
const _ba = [0, 0, 0], _bb = [0, 0, 0];
function bbeam(M, ax, ay, az, bx, by, bz, w, c, em, layer) {
  em = em || 0;
  xfp(M, ax, ay, az, _ba); xfp(M, bx, by, bz, _bb);
  if (BMODE === 1 && segDist(R.camW[12], R.camW[13], R.camW[14], _ba[0], _ba[1], _ba[2], _bb[0], _bb[1], _bb[2]) < w * 0.71 + 0.3) return; // bone through the camera
  if (BMODE === 1) { const f = S.boss.flash > 0 ? 2.2 : 0; beamMatrix(_pm, _ba[0], _ba[1], _ba[2], _bb[0], _bb[1], _bb[2], w, w); R.cube.push(_pm, c[0], c[1], c[2], em, BL[0] + f, BL[1] + f, BL[2] + f, layer === undefined ? T.bone : layer); }
  else if (BMODE === 2) { const len = Math.hypot(_bb[0] - _ba[0], _bb[1] - _ba[1], _bb[2] - _ba[2]), n = clamp(Math.round(len * 2.5), 1, 10); for (let i = 0; i < n; i++) { const t = Math.random(); bShatter(lerp(_ba[0], _bb[0], t), lerp(_ba[1], _bb[1], t), lerp(_ba[2], _bb[2], t), rand(0.1, 0.25), c, em, layer === undefined ? T.bone : layer); } }
}
function bsph(M, x, y, z, r, head) { if (BMODE !== 0) return; xfp(M, x, y, z, _bv); S.boss.sph.push({ x: _bv[0], y: _bv[1], z: _bv[2], r, head }); }
function poseBoss(mode) {
  const b = S.boss; BMODE = mode; if (mode === 0) b.sph.length = 0;
  if (b.kind === "cassette") { poseCassette(mode); return; } // КАССЕТНИК (11b_cassette.js)
  const t = b.t, en = b.enraged ? 1 : 0;
  const core = [1, 0.35 + 0.15 * Math.sin(t * 9), 0.05];
  BL = [0.56 + 0.1 * Math.sin(t * 7) + S.ltK * 0.7, 0.32 + S.ltK * 0.7, 0.24 + S.ltK * 0.8];
  const M = MS.push(m4.fromTY(_bM, b.x, b.y + Math.sin(t * 1.3) * 0.35, b.z, b.yaw));
  bpart(M, 0, 4.4, 0, 1.9, 0.6, 0.9, BONE); bpart(M, -0.78, 4.12, 0, 0.5, 0.55, 0.75, BONE); bpart(M, 0.78, 4.12, 0, 0.5, 0.55, 0.75, BONE); bsph(M, 0, 4.4, 0, 1.05, false);
  for (let i = 0; i < 7; i++) { const y = 4.85 + i * 0.42, z = 0.25 + Math.sin((i / 6) * Math.PI) * 0.18; bpart(M, 0, y, z, 0.42 - i * 0.02, 0.27, 0.42, BONE); }
  bsph(M, 0, 5.6, 0.2, 0.6, false);
  for (let r = 0; r < 5; r++) {
    const y = 7.4 - r * 0.37, Rx = 1.0 + Math.sin(((r + 1) / 6) * Math.PI) * 0.3 + Math.sin(t * 2) * 0.03;
    for (const side of [-1, 1]) { let px = 0, py = y, pz = 0.3;
      for (let k = 1; k <= 5; k++) { const th = (k * Math.PI) / 5, x = side * Rx * Math.sin(th), yy = y - 0.24 * Math.sin(th), z = lerp(0.3, -0.95, (1 - Math.cos(th)) / 2); bbeam(M, px, py, pz, x, yy, z, 0.13, BONE, 0); px = x; py = yy; pz = z; } }
  }
  bpart(M, 0, 6.75, -0.97, 0.22, 1.4, 0.12, BONE); bsph(M, 0, 6.8, -0.3, 1.35, false);
  { const C = MS.push(M); m4.translate(C, 0, 6.75, -0.3); m4.rotY(C, t * 2.1); m4.rotX(C, t * 1.3); const cs = 0.7 + 0.08 * Math.sin(t * 11) + en * 0.15; bpart(C, 0, 0, 0, cs, cs, cs, core, 4.5 + en * 2, T.white); MS.pop(); }
  bpart(M, 0, 7.95, 0.15, 0.36, 0.32, 0.36, BONE);
  for (const side of [-1, 1]) bbeam(M, side * 0.25, 7.65, 0.1, side * 1.95, 7.55, 0.15, 0.17, BONE, 0);
  // skull
  const Sk = MS.push(M); m4.translate(Sk, 0, 8.25, 0.05); m4.rotY(Sk, b.headYaw); m4.rotX(Sk, b.headPitch); m4.rotZ(Sk, Math.sin(t * 0.9) * 0.05);
  bpart(Sk, 0, 0.78, 0.05, 1.5, 1.25, 1.55, BONE); bpart(Sk, 0, 0.65, 0.65, 1.2, 0.9, 0.5, BONE); bpart(Sk, 0, 1.0, -0.72, 1.62, 0.26, 0.36, [0.6, 0.55, 0.45]);
  for (const sx of [-1, 1]) bpart(Sk, sx * 0.62, 0.45, -0.55, 0.3, 0.35, 0.6, BONE);
  bpart(Sk, 0, 0.3, -0.8, 1.0, 0.42, 0.7, BONE); bpart(Sk, 0, 0.47, -1.14, 0.22, 0.2, 0.06, BLACK, 0, T.skin);
  const eg = 7 + b.charge * 8 + en * 3;
  for (const sx of [-1, 1]) { bpart(Sk, sx * 0.37, 0.74, -0.79, 0.4, 0.3, 0.1, BLACK, 0, T.skin); bpart(Sk, sx * 0.37, 0.74, -0.85, 0.2, 0.13, 0.06, [1, 0.06, 0.04], eg, T.white); }
  for (const fx of [-0.36, -0.14, 0.14, 0.36]) { const L2 = Math.abs(fx) > 0.3 ? 0.48 : 0.26; bpart(Sk, fx, 0.1 - L2 / 2, -1.07, 0.08, L2, 0.08, [0.95, 0.93, 0.85]); }
  for (const side of [-1, 1]) { const H = [[0.55, 1.25, 0.1], [1.1, 1.65, 0.25], [1.55, 2.35, 0.45], [1.45, 3.15, 0.85], [1.15, 3.7, 1.25]];
    for (let i = 0; i < H.length - 1; i++) bbeam(Sk, side * H[i][0], H[i][1], H[i][2], side * H[i + 1][0], H[i + 1][1], H[i + 1][2], 0.36 - i * 0.07, DARK, 0, T.skin); }
  bsph(Sk, 0, 0.75, -0.15, 1.05, true);
  if (mode === 0) { for (let i = 0; i < 2; i++) xfp(Sk, (i ? 1 : -1) * 0.37, 0.74, -0.9, b.eyes[i]); xfp(Sk, 0, 0.05, -1.1, b.mouth); }
  const Jw = MS.push(Sk); m4.translate(Jw, 0, 0.2, -0.15); m4.rotX(Jw, b.jaw);
  bpart(Jw, 0, -0.17, -0.6, 1.0, 0.22, 1.0, BONE); for (const sx of [-1, 1]) bpart(Jw, sx * 0.33, 0.07, -1.0, 0.08, 0.3, 0.08, [0.95, 0.93, 0.85]);
  MS.pop(); MS.pop();
  // arms
  for (const side of [-1, 1]) {
    const raise = side > 0 ? b.armR : b.armL;
    const A = MS.push(M); m4.translate(A, side * 2.05, 7.5, 0.15); m4.rotZ(A, side * (0.32 + raise * 0.25 + Math.sin(t * 1.1 + side) * 0.05)); m4.rotX(A, 0.15 + raise * 2.3 + Math.sin(t * 0.8 + side) * 0.08);
    bpart(A, 0, 0, 0, 0.6, 0.6, 0.6, BONE); bpart(A, 0, -1.15, 0, 0.36, 2.3, 0.36, BONE); bsph(A, 0, -1.15, 0, 0.55, false);
    m4.translate(A, 0, -2.3, 0); m4.rotX(A, 0.55 + raise * 0.2);
    bpart(A, 0.1, -1.1, 0, 0.17, 2.2, 0.2, BONE); bpart(A, -0.1, -1.1, 0, 0.17, 2.2, 0.2, BONE); bsph(A, 0, -1.1, 0, 0.5, false);
    m4.translate(A, 0, -2.25, 0); m4.rotX(A, 0.25);
    bpart(A, 0, -0.2, -0.05, 0.6, 0.42, 0.24, BONE);
    for (let c = 0; c < 4; c++) { const cx = (c - 1.5) * 0.17; bbeam(A, cx, -0.38, 0, cx * 1.3, -1.25, -0.45, 0.09, DARK, 0, T.skin); }
    if (mode === 0) xfp(A, 0, -0.8, -0.2, side > 0 ? b.handR : b.handL);
    MS.pop();
  }
  // legs
  for (const side of [-1, 1]) {
    const G = MS.push(M); m4.translate(G, side * 0.72, 4.0, 0.05); m4.rotX(G, 0.35 + Math.sin(t * 1.1 + side) * 0.1); m4.rotZ(G, side * 0.06);
    bpart(G, 0, -1.0, 0, 0.32, 2.0, 0.32, BONE); m4.translate(G, 0, -2.0, 0); m4.rotX(G, -0.7);
    bpart(G, 0, -1.0, 0, 0.26, 2.0, 0.26, BONE); bpart(G, 0, -2.05, -0.3, 0.4, 0.18, 0.8, BONE); MS.pop();
  }
  MS.pop();
}
function spawnBoss() {
  bossLaserOff(); // release the old boss before replacing its sound owner
  const kind = S.bossForce || bossKindFor(S.loop); S.bossKind = kind;
  if (kind === "cassette") { const hp = BALANCE.cassette.hp * (1 + BALANCE.bossLoopHealth * S.loop); cassSpawnSP(hp); AUDIO.cassInsert(28, 28); S.bossLight = { x: 28, y: 7, z: 28, r: 1, g: 0.3, b: 0.75, i: 2.2, range: 16, life: 1, max: 1, sticky: true }; S.trans.push(S.bossLight); return; }
  const hp = BALANCE.baseBossHealth * (1 + BALANCE.bossLoopHealth * S.loop);
  S.boss = { x: 28, z: 28, y: 34, yaw: Math.atan2(-(P.x - 28), -(P.z - 28)), hp, max: hp, state: "descend", st: 0, t: 0, flash: 0, enraged: false, headYaw: 0, headPitch: 0, jaw: 0, armL: 0, armR: 0, charge: 0,
    sph: [], eyes: [[0, 0, 0], [0, 0, 0]], mouth: [0, 0, 0], handL: [0, 0, 0], handR: [0, 0, 0], next: 1.5, ang: Math.random() * TAU, laser: null, vol: 0, volT: 0, last: "", dyingT: 0, gone: false, roarT: 0 };
  AUDIO.roar(28, 28, 3.2); S.bossLight = { x: 28, y: 7, z: 28, r: 1, g: 0.3, b: 0.05, i: 2.5, range: 20, life: 1, max: 1, sticky: true }; S.trans.push(S.bossLight);
}
function segDist(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az, l2 = abx * abx + aby * aby + abz * abz || 1e-6;
  const t = clamp(((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / l2, 0, 1); return Math.hypot(px - ax - abx * t, py - ay - aby * t, pz - az - abz * t);
}
function updateBoss(dt) {
  const b = S.boss; if (!b || b.gone) return; if (b.kind === "cassette") { cassUpdateSP(dt); return; }
  if (b.slowT > 0) { b.slowT -= dt; dt *= BALANCE.grenade.bossSlowMul; } // STATIC GRENADE: brief, weak slow
  b.t += dt; b.st += dt; b.flash = Math.max(0, b.flash - dt);
  const dx = P.x - b.x, dz = P.z - b.z, d = Math.hypot(dx, dz) || 1;
  b.enraged = b.hp < b.max * 0.5; const en = b.enraged;
  if (b.state === "descend") {
    const k = clamp(b.st / 3.2, 0, 1); b.y = lerp(34, 1.2, 1 - Math.pow(1 - k, 3)); b.jaw = 0.5;
    for (let i = 0; i < 4; i++) addPart(b.x + rand(-2.5, 2.5), b.y + rand(2, 9), b.z + rand(-2, 2), rand(-1, 1), rand(4, 9), rand(-1, 1), rand(0.4, 0.9), rand(0.2, 0.45), 1, rand(0.25, 0.55), 0.05, 2.5, 8 | 16 | 32);
    if (k >= 1) { b.state = "idle"; b.st = 0; addTrauma(0.9); AUDIO.crash(1); S.flash = 0.7; S.flashCol = [1, 0.4, 0.2]; for (let i = 0; i < 60; i++) { const a = Math.random() * TAU; addVoxel(b.x + Math.cos(a) * 3, 0.3, b.z + Math.sin(a) * 3, Math.cos(a) * rand(4, 10), rand(2, 7), Math.sin(a) * rand(4, 10), rand(0.15, 0.35), 0.35, 0.3, 0.2, 0, rand(2, 4), T.carpet); } S.rings.push({ x: b.x, z: b.z, r: 2, spd: 16, max: 26, hit: false, dmg: 0 }); }
  } else if (b.state !== "dying") {
    b.ang += dt * (en ? 0.4 : 0.25); const tx = 28 + Math.cos(b.ang) * 2.8, tz = 28 + Math.sin(b.ang) * 2.8; b.x += (tx - b.x) * Math.min(1, dt * 0.8); b.z += (tz - b.z) * Math.min(1, dt * 0.8);
    let dip = 0; if (b.state === "slam") dip = b.st < 0.8 ? -0.3 * (b.st / 0.8) : b.st < 1.0 ? -2.2 * ((b.st - 0.8) / 0.2) : -2.2 * Math.max(0, 1 - (b.st - 1.0) / 0.6);
    b.y += (1.2 + dip - b.y) * Math.min(1, dt * 10);
  }
  const tyaw = Math.atan2(-dx, -dz); let dy = tyaw - b.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); b.yaw += dy * Math.min(1, dt * (b.state === "laser" ? 0.9 : 1.6));
  const skY = b.y + 9.0; b.headPitch += (clamp(Math.atan2(P.y + 1.4 - skY, d), -0.75, 0.25) - b.headPitch) * Math.min(1, dt * 4);
  let hy = tyaw - b.yaw; hy = Math.atan2(Math.sin(hy), Math.cos(hy)); b.headYaw += (clamp(hy, -0.6, 0.6) - b.headYaw) * Math.min(1, dt * 5);
  // fiery aura
  const nA = (en ? 7 : 4) * (S.L.ti === 7 ? 1 : 0.5);
  for (let i = 0; i < nA * dt * 60; i++) { const a = Math.random() * TAU, rr = rand(0.5, 2.2), y = b.y + rand(3.5, 10); addPart(b.x + Math.cos(a) * rr, y, b.z + Math.sin(a) * rr, rand(-0.5, 0.5), rand(2.5, 6), rand(-0.5, 0.5), rand(0.35, 0.8), rand(0.12, 0.4), 1, rand(0.15, 0.55), 0.03, 2.4, 8 | 16 | 32, T.flash); }
  if (S.bossLight) { Object.assign(S.bossLight, { x: b.x, y: b.y + 6.8, z: b.z, i: 2.4 + Math.sin(b.t * 13) * 0.4 + (en ? 1 : 0) }); }
  poseBoss(0);
  b.charge = Math.max(0, b.charge - dt * 2); b.jaw += ((b.state === "volley" || b.state === "summon" ? 0.55 : 0.08 + Math.sin(b.t * 3) * 0.04) - b.jaw) * Math.min(1, dt * 8);
  b.armL += ((b.state === "summon" ? 1 : 0) - b.armL) * Math.min(1, dt * 5);
  const armRT = b.state === "summon" ? 1 : b.state === "slam" ? (b.st < 0.8 ? 1.05 : b.st < 1.0 ? -0.15 : 0) : 0; b.armR += (armRT - b.armR) * Math.min(1, dt * (b.state === "slam" && b.st > 0.8 ? 22 : 5));
  if (b.state === "idle") {
    if (b.st > b.next && !P.dead) { // no new attacks at a dead player
      const opts = []; if (b.t >= (b.lzAt || 0)) opts.push("laser", "laser"); opts.push("volley", "volley"); if (EN.length < 26) opts.push("summon"); if (d < 15) opts.push("slam", "slam");
      let s = pick(opts); if (s === b.last && Math.random() < 0.6) s = pick(opts); b.last = s; if (b.laser) bossLaserOff(b); b.state = s; b.st = 0; b.vol = 0; b.volT = 0;
      if (s === "laser") { AUDIO.charge(); b.laser = { on: false, tx: P.x, ty: P.y + 1, tz: P.z, snd: null, ends: [[0, 0, 0], [0, 0, 0]] }; }
      if (s === "summon") { AUDIO.roar(b.x, b.z, 2.2); b.jaw = 0.7; }
      if (s === "volley") AUDIO.growl(b.x, b.z);
    }
  } else if (b.state === "laser") {
    const lz = b.laser, BL = BALANCE.bossLaser, tele = 0.9, dur = en ? BL.durEnr : BL.dur, sw = en ? 8.5 : 6.5;
    if (P.dead) { bossLaserOff(b); b.state = "idle"; b.st = 0; b.next = 2; b.lzAt = b.t + BL.cd; } // the player died: the beam stops (and its hum)
    else if (b.st < tele) { b.charge = Math.min(1, b.charge + dt * 3); lz.tx += (P.x - lz.tx) * Math.min(1, dt * 3); lz.ty += (P.y + 1 - lz.ty) * Math.min(1, dt * 3); lz.tz += (P.z - lz.tz) * Math.min(1, dt * 3); }
    else if (b.st < tele + dur) {
      if (!lz.on) { lz.on = true; lz.snd = AUDIO.laserStart(); addTrauma(0.3); }
      b.charge = 1; const ax = P.x - lz.tx, ay = P.y + 1 - lz.ty, az = P.z - lz.tz, al = Math.hypot(ax, ay, az); if (al > 1e-3) { const m = Math.min(al, sw * dt); lz.tx += (ax / al) * m; lz.ty += (ay / al) * m; lz.tz += (az / al) * m; }
      addTrauma(0.012);
      for (let i = 0; i < 2; i++) {
        const e = b.eyes[i]; let ddx = lz.tx + (i ? 0.25 : -0.25) - e[0], ddy = lz.ty - e[1], ddz = lz.tz - e[2]; const dl = Math.hypot(ddx, ddy, ddz) || 1; ddx /= dl; ddy /= dl; ddz /= dl;
        const tt = rayLevel(S.L, e[0], e[1], e[2], ddx, ddy, ddz, 90); const ex = e[0] + ddx * tt, ey = e[1] + ddy * tt, ez = e[2] + ddz * tt; lz.ends[i][0] = ex; lz.ends[i][1] = ey; lz.ends[i][2] = ez;
        if (Math.random() < 0.7) spawnSpark(ex, ey + 0.05, ez, rand(-4, 4), rand(1, 6), rand(-4, 4), [1, rand(0.2, 0.6), 0.1], 0.45, 0.04);
        if (Math.random() < 0.25) addVoxel(ex, ey + 0.1, ez, rand(-3, 3), rand(2, 5), rand(-3, 3), rand(0.05, 0.1), 0.1, 0.03, 0.02, 1.5, rand(0.6, 1.2), T.white);
        const dd = Math.min(segDist(P.x, P.y + 0.9, P.z, e[0], e[1], e[2], ex, ey, ez), segDist(P.x, P.y + 1.55, P.z, e[0], e[1], e[2], ex, ey, ez));
        if (dd < 0.6) damagePlayer(BL.dps * dt, b.x, b.z, true);
      }
      if (b.laser === lz) { // (the beam may just have killed the player -> laser already off)
        if (!lz.lt) { lz.lt = addLight(0, 0, 0, 1, 0.15, 0.05, 3.2, 7, 99); }
        Object.assign(lz.lt, { x: lz.ends[0][0], y: lz.ends[0][1] + 0.4, z: lz.ends[0][2], life: 99 }); }
    } else { bossLaserOff(b); b.state = "idle"; b.st = 0; b.next = en ? rand(0.6, 1.1) : rand(1.2, 2.0); b.lzAt = b.t + (en ? BL.cdEnr : BL.cd); }
  } else if (b.state === "volley") {
    const N = en ? 10 : 7, iv = en ? 0.12 : 0.17;
    if (P.dead) { b.state = "idle"; b.st = 0; b.next = 2; } // the player died: the volley stops like the laser (the server only aims at targetable players)
    else {
      b.volT -= dt; if (b.vol < N && b.volT <= 0 && b.st > 0.35) { b.vol++; b.volT = iv; fireball(b); }
      if (b.vol >= N && b.st > 0.35 + N * iv + 0.4) { b.state = "idle"; b.st = 0; b.next = en ? rand(0.6, 1.0) : rand(1.1, 1.8); }
    }
  } else if (b.state === "summon") {
    if (b.st > 0.7 && !b.summoned) { b.summoned = true; const n = en ? 7 : 5; for (let i = 0; i < n; i++) { const a = Math.random() * TAU, rr = rand(5, 9), x = Math.floor(28 + Math.cos(a) * rr), z = Math.floor(28 + Math.sin(a) * rr); if (!S.noSpawn && S.L.free(x, z)) spawnEnemy(Math.random() < 0.35 ? 1 : 0, x + 0.5, z + 0.5, true); } S.flash = 0.25; S.flashCol = [1, 0.2, 0.1]; }
    if (b.st > 1.6) { b.summoned = false; b.state = "idle"; b.st = 0; b.next = rand(0.8, 1.4); }
  } else if (b.state === "slam") {
    if (b.st > 1.0 && !b.slammed) { b.slammed = true; const hx = b.handR[0], hz = b.handR[2]; addTrauma(0.75); AUDIO.explode(hx, hz, 1); AUDIO.crash(0.7);
      S.rings.push({ x: hx, z: hz, r: 0.5, spd: en ? 17 : 13, max: 26, hit: false, dmg: 24 }); addLight(hx, 1, hz, 1, 0.4, 0.1, 5, 12, 0.4);
      for (let i = 0; i < 40; i++) { const a = Math.random() * TAU; addVoxel(hx + Math.cos(a) * rand(0.5, 2), 0.2, hz + Math.sin(a) * rand(0.5, 2), Math.cos(a) * rand(3, 9), rand(3, 9), Math.sin(a) * rand(3, 9), rand(0.1, 0.3), 0.3, 0.27, 0.18, 0, rand(2, 4), T.carpet); } }
    if (b.st > 1.7) { b.slammed = false; b.state = "idle"; b.st = 0; b.next = rand(0.9, 1.5); }
  } else if (b.state === "dying") {
    b.dyingT += dt; b.jaw = 0.8; b.flash = Math.random() < 0.3 ? 0.05 : 0;
    if (Math.random() < dt * 14) { const s = pick(b.sph); if (s) { addLight(s.x, s.y, s.z, 1, 0.5, 0.2, 4, 10, 0.2); AUDIO.explode(s.x, s.z, 0.5); for (let i = 0; i < 10; i++) spawnSpark(s.x, s.y, s.z, rand(-8, 8), rand(-2, 9), rand(-8, 8), [1, 0.5, 0.1], 0.6, 0.06); } }
    addTrauma(dt * 0.8);
    if (b.dyingT > 1.9) bossShatter();
  }
}
function fireball(b) {
  const m = b.mouth; const lead = 0.45; let tx = P.x + P.vx * lead + rand(-1.5, 1.5), ty = P.y + 0.9 + rand(-0.3, 0.8), tz = P.z + P.vz * lead + rand(-1.5, 1.5);
  let dx = tx - m[0], dy = ty - m[1], dz = tz - m[2]; const dl = Math.hypot(dx, dy, dz) || 1, sp = b.enraged ? 18 : 15; dx /= dl; dy /= dl; dz /= dl;
  S.fbs.push({ x: m[0], y: m[1], z: m[2], vx: dx * sp, vy: dy * sp, vz: dz * sp, t: 0 }); AUDIO.blip(220, 0.12, m[0], m[2]); b.jaw = 0.8;
  addLight(m[0], m[1], m[2], 1, 0.35, 0.05, 3, 9, 0.12);
}
function explodeAt(x, y, z, r, dmg) {
  AUDIO.explode(x, z, 0.8); addLight(x, y + 0.3, z, 1, 0.45, 0.1, 5, 10, 0.3); addTrauma(clamp(0.6 - Math.hypot(x - P.x, z - P.z) * 0.03, 0.1, 0.6));
  for (let i = 0; i < 22; i++) spawnSpark(x, y, z, rand(-7, 7), rand(0, 9), rand(-7, 7), [1, rand(0.3, 0.7), 0.1], 0.6, 0.05);
  for (let i = 0; i < 10; i++) addPart(x + rand(-0.5, 0.5), y + rand(0, 0.6), z + rand(-0.5, 0.5), rand(-1.5, 1.5), rand(1, 3), rand(-1.5, 1.5), rand(0.3, 0.6), rand(0.4, 0.9), 1, rand(0.25, 0.5), 0.05, 2.5, 16 | 32 | 4, T.flash);
  for (let i = 0; i < 12; i++) addVoxel(x, y + 0.2, z, rand(-6, 6), rand(2, 8), rand(-6, 6), rand(0.06, 0.16), 0.05, 0.03, 0.02, 0, rand(1.5, 3));
  const d = Math.hypot(x - P.x, y - (P.y + 0.9), z - P.z); if (d < r) { damagePlayer(dmg * (1 - (d / r) * 0.6), x, z); const k = (1 - d / r) * 7, dl = Math.hypot(P.x - x, P.z - z) || 1; P.vx += ((P.x - x) / dl) * k; P.vz += ((P.z - z) / dl) * k; P.vy += k * 0.5; P.ground = false; }
  for (const e of EN.slice()) { const de = Math.hypot(e.x - x, e.z - z); if (de < r * 0.8) hitEnemy(e, 60, (e.x - x) / (de || 1), (e.z - z) / (de || 1), 2, false, e.x, e.y + 1, e.z, true); }
}
function updateBossProjectiles(dt) {
  const L = S.L;
  for (let i = S.fbs.length - 1; i >= 0; i--) {
    const f = S.fbs[i]; f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
    if (Math.random() < 0.9) addPart(f.x, f.y, f.z, rand(-0.6, 0.6), rand(-0.2, 1.2), rand(-0.6, 0.6), rand(0.2, 0.4), rand(0.18, 0.35), 1, rand(0.2, 0.5), 0.03, 2.4, 16 | 32, T.flash);
    const h = cellH(L, Math.floor(f.x), Math.floor(f.z)); const dp = Math.hypot(f.x - P.x, f.y - (P.y + 0.9), f.z - P.z);
    if (f.y < 0.15 || (h > 0 && f.y < h) || dp < 0.9 || f.t > 6 || (L.hasCeil && f.y > L.ceilH)) { explodeAt(f.x, Math.max(0.2, f.y), f.z, 3.2, 26); S.fbs.splice(i, 1); }
  }
  for (let i = S.rings.length - 1; i >= 0; i--) {
    const r = S.rings[i]; r.r += r.spd * dt; if (r.r > r.max) { S.rings.splice(i, 1); continue; }
    if (r.dmg && !r.hit) { const d = Math.hypot(P.x - r.x, P.z - r.z); if (Math.abs(d - r.r) < 0.9 && P.y < 0.7) { r.hit = true; damagePlayer(r.dmg, r.x, r.z); P.vy = 6; P.ground = false; const k = 8 / (d || 1); P.vx += (P.x - r.x) * k; P.vz += (P.z - r.z) * k; } }
  }
}
function drawBossFX() {
  const b = S.boss;
  for (const f of S.fbs) { m4.fromTY(_pm, f.x, f.y, f.z, f.t * 9); m4.rotX(_pm, f.t * 7); m4.scale(_pm, 0.42, 0.42, 0.42); R.add.push(_pm, 1, 0.5, 0.1, 4, 0, 0, 0, T.white); m4.scale(_pm, 2.2, 2.2, 2.2); R.add.push(_pm, 1, 0.25, 0.05, 1.0, 0, 0, 0, T.flash); }
  for (const r of S.rings) { const n = 44, k = 1 - r.r / r.max; for (let i = 0; i < n; i++) { const a = (i / n) * TAU, x = r.x + Math.cos(a) * r.r, z = r.z + Math.sin(a) * r.r; if (cellH(S.L, Math.floor(x), Math.floor(z)) > 0.5) continue; m4.fromTY(_pm, x, 0.3, z, -a); m4.scale(_pm, 0.25, 0.6 * k + 0.1, (TAU * r.r) / n); R.add.push(_pm, 1, 0.45, 0.12, 3 * k, 0, 0, 0, T.white); } }
  if (!b || b.gone) return;
  if (b.kind === "cassette") { drawCassFX(b); return; }
  if (b.state === "laser" && b.laser) {
    const lz = b.laser;
    for (let i = 0; i < 2; i++) {
      const e = b.eyes[i];
      if (!lz.on) { if (Math.random() < 0.75) { beamMatrix(_pm, e[0], e[1], e[2], lz.tx + (i ? 0.25 : -0.25), lz.ty, lz.tz, 0.02, 0.02); R.add.push(_pm, 1, 0.1, 0.05, 2.5, 0, 0, 0, T.white); } }
      else { const en = lz.ends[i], w = 0.13 + Math.sin(S.time * 60 + i) * 0.03; beamMatrix(_pm, e[0], e[1], e[2], en[0], en[1], en[2], w, w); R.add.push(_pm, 1, 0.35, 0.25, 6, 0, 0, 0, T.white);
        beamMatrix(_pm, e[0], e[1], e[2], en[0], en[1], en[2], w * 4, w * 4); R.add.push(_pm, 1, 0.05, 0.02, 0.9, 0, 0, 0, T.white);
        m4.fromTY(_pm, en[0], en[1] + 0.05, en[2], S.time * 20); m4.scale(_pm, 1.0, 0.3, 1.0); R.add.push(_pm, 1, 0.3, 0.1, 2.5, 0, 0, 0, T.flash); }
    }
  }
  if (b.charge > 0) for (let i = 0; i < 2; i++) { const e = b.eyes[i], s = 0.4 + b.charge * 0.9; m4.fromTY(_pm, e[0], e[1], e[2], S.time * 7); m4.scale(_pm, s, s * 0.5, s); R.add.push(_pm, 1, 0.08, 0.04, 1.5 * b.charge, 0, 0, 0, T.flash); }
}
// solo: stop the eye laser (hum + light) - boss death, player death, game over, new run, menu
function bossLaserOff(b) {
  b = b || S.boss; if (!b || b.kind === "cassette") cassSndOff(); if (!b) return; if (b.kind === "cassette") return;
  if (!b.laser) return; const lz = b.laser;
  if (lz.snd) { try { lz.snd.stop(); } catch (e) {} lz.snd = null; } if (lz.lt) lz.lt.life = 0; b.laser = null; if (b.state === "laser") { b.state = "idle"; b.st = 0; }
}
function hitBoss(dmg, x, y, z, head) {
  const b = S.boss; if (!b || b.gone || b.state === "descend" || b.state === "dying") { spawnSpark(x, y, z, rand(-3, 3), rand(0, 3), rand(-3, 3), [1, 0.8, 0.5], 0.3); return; }
  if (cassInvuln(b)) { spawnSpark(x, y, z, rand(-3, 3), rand(0, 3), rand(-3, 3), [0.4, 1, 1], 0.3); return; } // rewind: the tape protects it
  b.hp -= dmg; b.flash = 0.05; S.bossHitT = 0.1; S.score += Math.round(dmg * (head ? 1.5 : 1));
  const bc = b.kind === "cassette" ? CS_SUIT : BONE; for (let i = 0; i < 2; i++) addVoxel(x, y, z, rand(-3, 3), rand(0, 4), rand(-3, 3), rand(0.06, 0.12), bc[0], bc[1], bc[2], 0, rand(1.5, 3), b.kind === "cassette" ? T.vestfab : T.bone);
  spawnSpark(x, y, z, rand(-4, 4), rand(0, 4), rand(-4, 4), [1, 0.6, 0.3], 0.3, 0.03);
  if (b.hp <= 0) { b.hp = 0; b.state = "dying"; b.st = 0; b.dyingT = 0; bossLaserOff(b); S.fbs.length = 0; S.slowT = 2.3; AUDIO.roar(b.x, b.z, 2.6); S.flash = 0.5; S.flashCol = [1, 1, 1]; }
}
function bossShatter() {
  const b = S.boss; poseBoss(2); b.gone = true; S.flash = 1; S.flashCol = [1, 0.95, 0.9]; addTrauma(1); AUDIO.crash(1.2); AUDIO.explode(b.x, b.z, 1.2);
  for (let i = 0; i < 120; i++) addPart(b.x + rand(-2, 2), b.y + rand(2, 10), b.z + rand(-2, 2), rand(-10, 10), rand(-3, 12), rand(-10, 10), rand(0.5, 1.4), rand(0.2, 0.6), 1, rand(0.2, 0.6), 0.05, 3, 16 | 32 | 4, T.flash);
  const pts = 10000 * (S.loop + 1); S.score += pts; S.pops.push({ x: b.x, y: b.y + 8, z: b.z, txt: "BOSS +" + pts, t: 2.5, big: true });
  if (S.bossLight) { S.bossLight.sticky = false; S.bossLight.life = 0.5; S.bossLight.max = 0.5; S.bossLight.i = 8; }
  S.bossKills++; onBossDead();
}
// ===== underwater fauna, storm FX =====
// ---- THE DEEP fauna vs the level: rock columns (1.2..5.7 m, swum over) and the 9 m border walls (never crossed) ----
// solid if any of the 4 corner columns of a (2r x 2r) footprint rises above the body bottom (y - r)
function faunaSolid(L, x, y, z, r) {
  for (let k = 0; k < 4; k++) if (cellH(L, Math.floor(x + (k & 1 ? r : -r)), Math.floor(z + (k & 2 ? r : -r))) > y - r) return true;
  return false;
}
function faunaTop(L, x, z, r) { let h = 0; for (let k = 0; k < 4; k++) h = Math.max(h, cellH(L, Math.floor(x + (k & 1 ? r : -r)), Math.floor(z + (k & 2 ? r : -r)))); return h; }
const FAUNA_TOP = 10.2; // below the water surface (11)
// integrate o (x,y,z,vx,vy,vz) with per-axis sliding: blocked horizontal moves bounce and lift the body (it swims over low rocks)
function faunaMove(L, o, dt, r, yMin) {
  if (faunaSolid(L, o.x, o.y, o.z, r)) { // stuck inside (spawned / pushed in): rise out of it, no horizontal blocking
    o.vy = Math.max(o.vy, 3); o.x += o.vx * dt; o.z += o.vz * dt; o.y = Math.min(FAUNA_TOP, o.y + o.vy * dt); return 4; }
  let blocked = 0;
  const nx = o.x + o.vx * dt; if (!faunaSolid(L, nx, o.y, o.z, r)) o.x = nx; else { blocked |= 1; o.vx *= -0.3; if (faunaTop(L, nx, o.z, r) < FAUNA_TOP - r - 0.3) o.vy = Math.max(o.vy, 2.2); }
  const nz = o.z + o.vz * dt; if (!faunaSolid(L, o.x, o.y, nz, r)) o.z = nz; else { blocked |= 2; o.vz *= -0.3; if (faunaTop(L, o.x, nz, r) < FAUNA_TOP - r - 0.3) o.vy = Math.max(o.vy, 2.2); }
  const ny = clamp(o.y + o.vy * dt, yMin, FAUNA_TOP), fl = Math.min(FAUNA_TOP, faunaTop(L, o.x, o.z, r) + r + 0.05);
  if (ny < fl) { o.y = Math.max(o.y, fl); o.vy = Math.max(0, o.vy); } else o.y = ny;
  return blocked;
}
// target point usable by fauna: inside the map, above the rock under it, never inside a border wall
function faunaTarget(L, x, z, y, r, fx, fz) {
  const n = L.N; x = clamp(x, 1.6, n - 1.6); z = clamp(z, 1.6, n - 1.6);
  let h = faunaTop(L, x, z, r + 0.4); if (h >= FAUNA_TOP - 1) { x = fx; z = fz; h = faunaTop(L, x, z, r + 0.4); } // into a wall: fall back (school centre / player)
  return { x, z, y: clamp(Math.max(y, h + r + 0.7), 0.4, FAUNA_TOP - r) };
}
function initFauna() {
  S.schools = []; S.sharks = []; const L = S.L;
  for (let i = 0; i < 3; i++) { const sc = { i, fish: [], col: [[1, 0.6, 0.2], [0.4, 0.9, 1], [1, 0.95, 0.4]][i] }, c0 = faunaSchoolC(L, i, S.time);
    for (let k = 0; k < 14; k++) sc.fish.push({ x: c0.x, y: c0.y, z: c0.z, vx: 0, vy: 0, vz: 0, ox: rand(-1.6, 1.6), oy: rand(-0.8, 0.8), oz: rand(-1.6, 1.6), w: Math.random() * TAU }); S.schools.push(sc); }
  for (let i = 0; i < 2; i++) { const st = sharkTarget(L, { ang: i * Math.PI, rad: 11, y: 4 }); S.sharks.push({ ang: i * Math.PI, rad: 11, dir: 1, x: st.x, y: st.y, z: st.z, vx: 0, vy: 0, vz: 0, yaw: 0, hp: 140, flash: 0, ph: 0, dead: false }); }
  S.rays = []; for (let i = 0; i < 12; i++) S.rays.push({ x: P.x + rand(-16, 16), z: P.z + rand(-16, 16), w: rand(0.5, 1.4), ph: Math.random() * TAU });
}
// school centre: slow Lissajous over the middle of the map, lifted over rocks
function faunaSchoolC(L, i, t) {
  const cx = 28 + 17 * Math.sin(t * 0.11 + i * 2.1), cz = 28 + 17 * Math.sin(t * 0.083 + i * 1.3 + 1), cy = 3.5 + 2 * Math.sin(t * 0.27 + i);
  return faunaTarget(L, cx, cz, cy, 0.6, 28, 28);
}
// shark orbit point: marched out from the player along the orbit angle, stopping in front of a wall and rising over rocks
function sharkTarget(L, s) {
  const ca = Math.cos(s.ang), sa = Math.sin(s.ang), r = 0.55; let ty = clamp(P.y + 1.5 + Math.sin(S.time * 0.3 + s.ang) * 1.5, 1.5, 8.5), d = 1.5;
  for (let k = 1.5; k <= s.rad; k += 0.5) { const h = faunaTop(L, P.x + ca * k, P.z + sa * k, r + 0.5); if (h >= FAUNA_TOP - 1.4) break; ty = Math.max(ty, h + r + 0.9); d = k; }
  return { x: P.x + ca * d, z: P.z + sa * d, y: Math.min(ty, FAUNA_TOP - r) };
}
// A shark can reach a valid orbit point with its long nose already against a wall.  A
// small bounce is not enough there: the target keeps pulling it back into the wall on
// the next frame.  Pick a free tangent/escape direction and hold it briefly so the
// shark gets around the obstacle before steering back to its orbit.
function sharkEscape(L, s) {
  const tx = -Math.sin(s.ang) * (s.dir || 1), tz = Math.cos(s.ang) * (s.dir || 1); let best = null, score = -1e9;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU, dx = Math.cos(a), dz = Math.sin(a), x = s.x + dx * 1.5, z = s.z + dz * 1.5;
    if (faunaSolid(L, x, s.y, z, 0.55) || faunaTop(L, x, z, 0.55) >= FAUNA_TOP - 1.4) continue;
    const sc = dx * tx + dz * tz; if (sc > score) { score = sc; best = [dx, dz]; }
  }
  if (best) { s.avoidX = best[0]; s.avoidZ = best[1]; s.avoidT = 0.9; }
}
function updateFauna(dt) {
  const t = S.time, L = S.L;
  for (const sc of S.schools) {
    const c = faunaSchoolC(L, sc.i, t);
    for (const f of sc.fish) {
      let tx = c.x + f.ox * 1.3, ty = c.y + f.oy, tz = c.z + f.oz * 1.3; const px = f.x - P.x, pz = f.z - P.z, py = f.y - (P.y + 1), pd = Math.hypot(px, py, pz);
      if (pd < 4) { tx += (px / pd) * 6; ty += (py / pd) * 3; tz += (pz / pd) * 6; }
      const g = faunaTarget(L, tx, tz, ty, 0.15, c.x, c.z);
      const a = Math.min(1, dt * 1.8); f.vx += ((g.x - f.x) * 1.2 - f.vx) * a; f.vy += ((g.y - f.y) * 1.2 - f.vy) * a; f.vz += ((g.z - f.z) * 1.2 - f.vz) * a;
      const sp = Math.hypot(f.vx, f.vy, f.vz); if (sp > 7) { f.vx *= 7 / sp; f.vy *= 7 / sp; f.vz *= 7 / sp; }
      faunaMove(L, f, dt, 0.15, 0.4); f.w += dt * (8 + sp * 2);
    }
  }
  for (const s of S.sharks) {
    if (s.dead) continue; s.flash = Math.max(0, s.flash - dt); s.ph += dt;
    s.rad = 10 + Math.sin(t * 0.21 + s.ang) * 4; s.ang += (5 / s.rad) * dt * (s.dir || 1);
    const g = sharkTarget(L, s);
    s.avoidT = Math.max(0, (s.avoidT || 0) - dt); const a = Math.min(1, dt * 1.2), gx = s.avoidT > 0 ? s.x + s.avoidX * 6 : g.x, gz = s.avoidT > 0 ? s.z + s.avoidZ * 6 : g.z;
    s.vx += ((gx - s.x) - s.vx) * a; s.vy += ((g.y - s.y) - s.vy) * a; s.vz += ((gz - s.z) - s.vz) * a;
    const sp = Math.hypot(s.vx, s.vz); if (sp > 7) { s.vx *= 7 / sp; s.vz *= 7 / sp; }
    // the body is ~4.5 m long: test the centre and the nose (2 m ahead); a nose against a wall turns the orbit around
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), nose = { x: s.x + fx * 2, y: s.y, z: s.z + fz * 2, vx: s.vx, vy: s.vy, vz: s.vz };
    if (faunaSolid(L, nose.x + s.vx * dt, s.y, nose.z + s.vz * dt, 0.4) && faunaTop(L, nose.x + s.vx * dt, nose.z + s.vz * dt, 0.4) >= FAUNA_TOP - 1.4) {
      if (!(s.turnT > 0)) { s.dir = -(s.dir || 1); s.turnT = 1.5; sharkEscape(L, s); } s.vx *= 0.5; s.vz *= 0.5; }
    s.turnT = Math.max(0, (s.turnT || 0) - dt);
    const blocked = faunaMove(L, s, dt, 0.55, 1.0);
    if (blocked && !(s.turnT > 0)) { s.dir = -(s.dir || 1); s.turnT = 1.5; sharkEscape(L, s); }
    const ty2 = Math.atan2(-s.vx, -s.vz); let dyw = ty2 - s.yaw; dyw = Math.atan2(Math.sin(dyw), Math.cos(dyw)); if (Math.hypot(s.vx, s.vz) > 0.2) s.yaw += dyw * Math.min(1, dt * 3);
  }
  for (const r of S.rays) { r.ph += dt * 0.5; if (Math.hypot(r.x - P.x, r.z - P.z) > 20) { r.x = P.x + rand(-16, 16); r.z = P.z + rand(-16, 16); } }
}
function hitFish(s, dmg, dx, dy, dz, x, y, z) {
  s.hp -= dmg; s.flash = 0.08; s.vx += dx * 3; s.vz += dz * 3; spawnSpark(x, y, z, rand(-2, 2), rand(0, 2), rand(-2, 2), [0.6, 0.9, 1], 0.3);
  if (s.hp <= 0 && !s.dead) { s.dead = true; S.score += 500; S.kills++; S.pops.push({ x: s.x, y: s.y + 1, z: s.z, txt: "+500", t: 1.2 }); AUDIO.shatter(s.x, s.z); AUDIO.hit(true);
    for (let i = 0; i < 70; i++) addVoxel(s.x + rand(-0.4, 0.4), s.y + rand(-0.3, 0.3), s.z + rand(-0.4, 0.4), dx * rand(1, 5) + rand(-2, 2), rand(-1, 3), dz * rand(1, 5) + rand(-2, 2), rand(0.08, 0.2), 0.35, 0.4, 0.45, 0, rand(3, 5), T.shark); }
}
function drawFauna() {
  const L = S.L, t = S.time;
  for (const sc of S.schools) for (const f of sc.fish) {
    const hs = Math.hypot(f.vx, f.vz); m4.fromTY(_eM, f.x, f.y, f.z, Math.atan2(-f.vx, -f.vz)); m4.rotX(_eM, clamp(Math.atan2(f.vy, hs), -0.6, 0.6));
    const c = sc.col; pbox(_eM, 0, 0, 0, 0.1, 0.17, 0.36, c[0], c[1], c[2], 0.25, 0.3, 0.45, 0.5, T.fish);
    m4.translate(_eM, 0, 0, 0.18); m4.rotY(_eM, Math.sin(f.w) * 0.5); pbox(_eM, 0, 0, 0.08, 0.02, 0.16, 0.16, c[0], c[1], c[2], 0.25, 0.3, 0.45, 0.5, T.fish);
  }
  for (const s of S.sharks) {
    if (s.dead) continue; const fl = s.flash > 0 ? 2 : 0, lr = 0.25 + fl, lg = 0.4 + fl, lb = 0.45 + fl, c = [0.55, 0.6, 0.66], wag = Math.sin(s.ph * 4) * 0.3;
    const M = MS.push(m4.fromTY(_eM, s.x, s.y, s.z, s.yaw)); m4.rotZ(M, wag * 0.2);
    pbox(M, 0, 0, 0, 0.75, 0.7, 2.4, c[0], c[1], c[2], 0, lr, lg, lb, T.shark); pbox(M, 0, -0.05, -1.55, 0.6, 0.52, 0.8, c[0], c[1], c[2], 0, lr, lg, lb, T.shark);
    pbox(M, 0, -0.1, -2.05, 0.38, 0.3, 0.45, c[0], c[1], c[2], 0, lr, lg, lb, T.shark); pbox(M, 0, -0.28, -1.75, 0.5, 0.04, 0.5, 0.05, 0.03, 0.03, 0, 0, 0, 0, T.skin);
    for (const sx of [-1, 1]) { pbox(M, sx * 0.3, 0.05, -1.8, 0.03, 0.06, 0.06, 0, 0, 0, 0, 0, 0, 0, T.skin); const F = MS.push(M); m4.translate(F, sx * 0.55, -0.25, -0.6); m4.rotZ(F, -sx * 0.35); pbox(F, sx * 0.3, 0, 0, 0.7, 0.05, 0.45, c[0], c[1], c[2], 0, lr, lg, lb, T.shark); MS.pop(); }
    { const F = MS.push(M); m4.translate(F, 0, 0.35, -0.1); m4.rotX(F, -0.6); pbox(F, 0, 0.3, 0, 0.06, 0.75, 0.55, c[0], c[1], c[2], 0, lr, lg, lb, T.shark); MS.pop(); }
    const Tl = MS.push(M); m4.translate(Tl, 0, 0, 1.15); m4.rotY(Tl, wag); pbox(Tl, 0, 0, 0.5, 0.38, 0.4, 1.0, c[0], c[1], c[2], 0, lr, lg, lb, T.shark);
    m4.translate(Tl, 0, 0, 1.0); m4.rotY(Tl, wag * 1.3); pbox(Tl, 0, 0.25, 0.1, 0.06, 1.1, 0.3, c[0], c[1], c[2], 0, lr, lg, lb, T.shark); MS.pop();
    MS.pop();
  }
  for (const r of S.rays) { const k = 0.6 + 0.4 * Math.sin(r.ph * 2); beamMatrix(_pm, r.x, 11, r.z, r.x + 2.2, 0, r.z + 1.2, r.w, r.w * 0.3); R.add.push(_pm, 0.55, 0.85, 1, 0.22 * k, 0, 0, 0, T.ray); }
}
const RAIN = { n: 300, x: new Float32Array(300), y: new Float32Array(300), z: new Float32Array(300) };
function initRain() { for (let i = 0; i < RAIN.n; i++) { RAIN.x[i] = P.x + rand(-17, 17); RAIN.z[i] = P.z + rand(-17, 17); RAIN.y[i] = rand(0, 16); } }
function updateRain(dt) {
  const L = S.L;
  for (let i = 0; i < RAIN.n; i++) {
    RAIN.y[i] -= 24 * dt; RAIN.x[i] += 3 * dt; const h = cellH(L, Math.floor(RAIN.x[i]), Math.floor(RAIN.z[i]));
    if (RAIN.y[i] < (h > 20 ? 0 : h)) { if (Math.random() < 0.15 && Math.hypot(RAIN.x[i] - P.x, RAIN.z[i] - P.z) < 10) addPart(RAIN.x[i], (h > 20 ? 0 : h) + 0.02, RAIN.z[i], rand(-0.5, 0.5), rand(0.8, 1.6), rand(-0.5, 0.5), 0.2, 0.025, 0.7, 0.75, 0.9, 1.0, 1 | 32); RAIN.x[i] = P.x + rand(-17, 17); RAIN.z[i] = P.z + rand(-17, 17); RAIN.y[i] = rand(11, 16); }
  }
}
function drawRain() { for (let i = 0; i < RAIN.n; i++) { beamMatrix(_pm, RAIN.x[i], RAIN.y[i], RAIN.z[i], RAIN.x[i] - 0.1, RAIN.y[i] + 0.75, RAIN.z[i], 0.012, 0.012); R.add.push(_pm, 0.7, 0.75, 0.95, 0.7, 0, 0, 0, T.white); } }
function spawnDebris(n, rad, y0, y1) {
  for (let i = 0; i < n; i++) { const a = Math.random() * TAU, r = Math.max(1.3, Math.sqrt(Math.random()) * rad); const panel = Math.random() < 0.15; // never right on top of the player
    addVoxel(P.x + Math.cos(a) * r, rand(y0, y1), P.z + Math.sin(a) * r, rand(-1.5, 1.5), rand(-4, 0), rand(-1.5, 1.5), rand(0.25, 0.75), panel ? 1 : 0.72, panel ? 0.95 : 0.68, panel ? 0.8 : 0.52, panel ? 0.9 : 0, rand(4, 7), panel ? T.panel : T.ceiltile); }
}
