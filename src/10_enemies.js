// ===== enemies: slender shadow humanoids =====
const EN = [], ENEMY_CAP = 42;
const KINDS = [
  { h: 2.15, hp: 34, spd: 4.7, score: 100, w: 1, dmg: 10 },
  { h: 1.95, hp: 22, spd: 7.1, score: 130, w: 0.8, dmg: 8 },
  { h: 2.95, hp: 120, spd: 3.5, score: 300, w: 1.35, dmg: 18 },
  // 3 МАНЕКЕН — pale shop dummy: a statue while ANY player looks at it, fast when unseen, creaks while it moves; long wind-up (turning around always saves you)
  { h: 2.05, hp: 62, spd: 6.2, score: 220, w: 0.95, dmg: 14, base: 0, gaze: 1, wind: 0.5, max: 3 },
  // 4 ГЛЮК — signal error: a 0.45 s static charge, then a 3–5.5 m blink towards its target; double damage while charging, STATIC GRENADE jams the blink
  { h: 1.9, hp: 26, spd: 4.3, score: 180, w: 0.85, dmg: 9, base: 0, blink: 1, max: 4 },
  // 5 РАСКОЛ — slow cracked hulk that bursts into 2 ОСКОЛКИ on death; an explosion shatters it whole
  { h: 2.55, hp: 90, spd: 3.7, score: 240, w: 1.2, dmg: 14, base: 2, split: 6, max: 3 },
  // 6 ОСКОЛОК — its shards: small, fast, fragile; never spawn on their own, rarely drop medkits
  { h: 1.3, hp: 14, spd: 7.4, score: 40, w: 0.62, dmg: 5, base: 1, drop: 0.35 },
];
// ----- kinds 3–6: behaviour helpers shared by solo and the co-op server (server/shared.js exports them) -----
const GAZE_COS = 0.8, GAZE_D = 34, _kc = new Int16Array(KINDS.length), _gp = [null];
function kindCounts(list, out) { out.fill(0); for (const e of list) if (!e.dead && e.kind < out.length) out[e.kind]++; return out; }
// spawn mix: the classic three stay the core; the new kinds are a seasoning with difficulty gates and per-kind caps
function pickEnemyKind(diff, r, r2, cnt) {
  if (r2 < 0.1 && diff > 1.35 && cnt[4] < KINDS[4].max) return 4;
  if (r2 >= 0.1 && r2 < 0.17 && diff > 1.55 && cnt[3] < KINDS[3].max) return 3;
  if (r2 >= 0.17 && r2 < 0.23 && diff > 2 && cnt[5] < KINDS[5].max) return 5;
  if (diff > 1.25 && r < 0.27) return 1; if (diff > 1.7 && r > 0.92) return 2; return 0;
}
// МАНЕКЕН: seen = inside the horizontal view cone (~37°) with line of sight
function gazeSeen(L, e, x, z, yaw) {
  const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz); if (d < 0.6) return true; if (d > GAZE_D) return false;
  return (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d > GAZE_COS && losCells(L, x, z, e.x, e.z, 0.46);
}
// ГЛЮК: blink target 3.2–5.5 m along the steering direction with a sideways jitter; open, reachable floor in line of
// sight from the start, never closer than 2.4 m to any player (pts: objects with x/z)
function glitchDest(L, ff, e, tx, tz, d, pts, out) {
  if (!pts.length) return false; let px = 0, pz = 0, de = 1e9;
  for (const p of pts) { const q = Math.hypot(p.x - e.x, p.z - e.z); if (q < de) { de = q; px = p.x; pz = p.z; } }
  const n = L.N, step = Math.min(5.5, d - 2.4, de - 2.4); if (step < 3.2) return false;
  const ux = (px - e.x) / de, uz = (pz - e.z) / de; // odd tries use the straight line to the nearest player
  for (let k = 0; k < 8; k++) {
    const ax = k & 1 ? ux : tx, az = k & 1 ? uz : tz, st = 3.2 + Math.random() * (step - 3.2), sd = (Math.random() * 2 - 1) * 1.5, x = e.x + ax * st - az * sd, z = e.z + az * st + ax * sd;
    const cx = Math.floor(x), cz = Math.floor(z); if (!L.inb(cx, cz) || L.topH[cz * n + cx] > 0.45 || (ff && ff[cz * n + cx] < 0)) continue;
    if (!losCells(L, e.x, e.z, x, z, 0.46) || Math.hypot(px - x, pz - z) > de - 1.5) continue; let ok = true; // a blink always closes in, never retreats
    for (const p of pts) if (Math.hypot(p.x - x, p.z - z) < 2.4) { ok = false; break; }
    if (ok) { out.x = x; out.z = z; return true; }
  }
  return false;
}
// ГЛЮК blink fx (client side): a burst of signal-coloured pixels and a cold flash
function glitchFx(x, y, z, snd) {
  const eye = S.L.th.eyes; for (let i = 0; i < 14; i++) { const c = i & 1; addVoxel(x + rand(-0.25, 0.25), y + Math.random() * 1.8, z + rand(-0.25, 0.25), rand(-0.8, 0.8), rand(-0.2, 0.8), rand(-0.8, 0.8), rand(0.04, 0.09), c ? 0.25 : eye[0], c ? 0.95 : eye[1], c ? 1 : eye[2], 2, rand(0.25, 0.5), T.white); }
  addLight(x, y + 1, z, eye[0], eye[1], eye[2], 1.6, 4, 0.12); if (snd) AUDIO.glitch(x, z, 1);
}
let FF = null, FFQ = null;
// 8 neighbours (4 straight, then 4 diagonal): constant tables, the field is rebuilt every 0.15 s (no per-cell array literals)
const FF_DX = new Int8Array([1, -1, 0, 0, 1, 1, -1, -1]), FF_DZ = new Int8Array([0, 0, 1, -1, 1, -1, 1, -1]);
function buildFlowField() {
  const L = S.L, n = L.N; if (!FF || FF.length !== n * n) { FF = new Int16Array(n * n); FFQ = new Int32Array(n * n); }
  FF.fill(-1); const sx = clamp(Math.floor(P.x), 0, n - 1), sz = clamp(Math.floor(P.z), 0, n - 1); let h = 0, t = 0; const s = sz * n + sx; FF[s] = 0; FFQ[t++] = s;
  while (h < t) {
    const c = FFQ[h++], x = c % n, z = (c / n) | 0, d = FF[c];
    for (let k = 0; k < 8; k++) {
      const dx = FF_DX[k], dz = FF_DZ[k];
      const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= n || zz >= n) continue; const j = zz * n + xx;
      if (FF[j] >= 0 || L.topH[j] > 0.45) continue;
      if (k >= 4 && (L.topH[z * n + xx] > 0.45 || L.topH[zz * n + x] > 0.45)) continue;
      FF[j] = d + (k >= 4 ? 3 : 2); FFQ[t++] = j;
    }
  }
}
function spawnEnemy(kind, x, z, emerge = true) {
  if (EN.length >= ENEMY_CAP) return null; const k = KINDS[kind]; const hpM = 1 + (S.diff - 1) * 0.12;
  const e = { kind, x, z, y: 0, vx: 0, vz: 0, yaw: Math.atan2(-(P.x - x), -(P.z - z)), hp: k.hp * hpM, state: emerge ? 0 : 1, t: 0, ph: Math.random() * TAU, flash: 0, atkCd: 0.5, los: false, losCd: Math.random() * 0.2,
    spd: k.spd * rand(0.92, 1.1) * Math.min(1.35, 1 + (S.diff - 1) * 0.06), tw: 0, twA: 0, hx: x, hy: 2, hz: z, dead: false, sw: 0, strike: 0, bob: Math.random() * TAU, scr: rand(2, 6), frozen: false, gzCd: 0, bk: rand(0.9, 1.8), crk: 0 };
  EN.push(e); if (emerge) { for (let i = 0; i < 10; i++) addVoxel(x + rand(-0.4, 0.4), 0.1, z + rand(-0.4, 0.4), rand(-1, 1), rand(3, 7), rand(-1, 1), rand(0.05, 0.12), 0.03, 0.03, 0.04, 0, rand(0.5, 1.2)); }
  return e;
}
function pickSpawnCell(minD, maxD) {
  const L = S.L, n = L.N; let best = null, bw = -1;
  for (let k = 0; k < 24; k++) {
    const c = L.spawnCells[(Math.random() * L.spawnCells.length) | 0]; if (!c) break; const d = Math.hypot(c.x + 0.5 - P.x, c.z + 0.5 - P.z);
    if (d < minD || d > maxD) continue; if (FF && FF[c.z * n + c.x] < 0) continue;
    const w = c.w * Math.random(); if (w > bw) { bw = w; best = c; }
  }
  return best;
}
function spawnRandomEnemy() {
  const c = pickSpawnCell(11, 30); if (!c) return;
  spawnEnemy(pickEnemyKind(S.diff, Math.random(), Math.random(), kindCounts(EN, _kc)), c.x + 0.5, c.z + 0.5, true);
}
function relocateEnemies() {
  const L = S.L, n = L.N;
  for (const e of EN) {
    if (cellH(L, Math.floor(e.x), Math.floor(e.z)) <= 0.45) { e.y = Math.min(e.y, L.ti === 6 ? 9 : 0.5); continue; }
    let done = false;
    for (let r = 1; r <= 4 && !done; r++) for (let dz = -r; dz <= r && !done; dz++) for (let dx = -r; dx <= r && !done; dx++) {
      const x = Math.floor(e.x) + dx, z = Math.floor(e.z) + dz; if (L.inb(x, z) && L.topH[z * n + x] === 0) { e.x = x + 0.5; e.z = z + 0.5; done = true; }
    }
    if (!done) { const c = pickSpawnCell(8, 40); if (c) { e.x = c.x + 0.5; e.z = c.z + 0.5; e.state = 0; e.t = 0; } }
    e.y = 0;
  }
}
const _eo = { x: 0, z: 0 };
function updateEnemies(dt) {
  const L = S.L, n = L.N, under = L.ti === 6;
  for (let i = 0; i < EN.length; i++) {
    const e = EN[i], k = KINDS[e.kind]; e.t += dt; e.flash = Math.max(0, e.flash - dt); e.atkCd -= dt; e.strike = Math.max(0, e.strike - dt);
    const dx = P.x - e.x, dz = P.z - e.z, d = Math.hypot(dx, dz) || 1e-3;
    if (e.state === 0) { if (e.t >= 0.8) { e.state = 1; e.t = 0; } else continue; }
    e.losCd -= dt; if (e.losCd <= 0) { e.losCd = 0.22; e.los = d < 16 && losCells(L, e.x, e.z, P.x, P.z, 0.46); }
    // steering
    let tx = dx / d, tz = dz / d;
    if (!e.los && FF) {
      const cx = Math.floor(e.x), cz = Math.floor(e.z); let bd = FF[cz * n + cx], bx = -1, bz = -1; if (bd < 0) bd = 32767;
      for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) { if (!ox && !oz) continue; const x = cx + ox, z = cz + oz; if (!L.inb(x, z)) continue; const v = FF[z * n + x]; if (v >= 0 && v < bd) { bd = v; bx = x; bz = z; } }
      if (bx >= 0) { const ex = bx + 0.5 - e.x, ez = bz + 0.5 - e.z, el = Math.hypot(ex, ez) || 1; tx = ex / el; tz = ez / el; }
    }
    if (k.gaze) { // МАНЕКЕН: a statue while looked at
      e.gzCd -= dt; if (e.gzCd <= 0) { e.gzCd = 0.1; e.frozen = gazeSeen(L, e, P.x, P.z, P.yaw); }
      if (e.frozen) { e.vx = 0; e.vz = 0; e.sw = 0; if (e.slowT > 0) e.slowT -= dt; if (e.state === 2) e.t -= dt; e.atkCd = Math.max(e.atkCd, 0.15); continue; }
      e.crk -= dt; if (e.crk <= 0 && d < 14) { e.crk = rand(0.45, 0.8); AUDIO.creak(e.x, e.z, 1 - d / 14); }
    } else if (k.blink) { // ГЛЮК: static charge, then a blink towards the player
      if (e.state === 5) { e.vx = 0; e.vz = 0;
        if (e.slowT > 0) { e.state = 1; e.t = 0; e.bk = 1.2; }
        else if (e.t < 0.45) { e.sw = 0; continue; }
        else { _gp[0] = P; if (glitchDest(L, FF, e, tx, tz, d, _gp, _eo)) { glitchFx(e.x, e.y, e.z, true); e.x = _eo.x; e.z = _eo.z; glitchFx(e.x, e.y, e.z, false); } e.state = 1; e.t = 0; e.bk = rand(2.2, 3.4); e.atkCd = Math.max(e.atkCd, 0.4); }
      } else if (e.state === 1 && !(e.slowT > 0)) { e.bk -= dt; if (e.bk <= 0) { if (d > 5 && d < 24) { e.state = 5; e.t = 0; AUDIO.glitch(e.x, e.z, 0.6); } else e.bk = 0.5; } }
    }
    let spd = e.spd * (under ? 0.75 : 1); if (e.slowT > 0) { e.slowT -= dt; spd *= BALANCE.grenade.slowMul; } if (e.state === 2) spd *= 0.25; if (e.state === 3) spd *= 0.5; if (d < 1.0) spd *= 0.2;
    let sx = 0, sz = 0;
    for (let j = 0; j < EN.length; j++) { if (j === i) continue; const o = EN[j]; const ox = e.x - o.x, oz = e.z - o.z, od = ox * ox + oz * oz; if (od < 0.64 && od > 1e-6) { const q = Math.sqrt(od); sx += (ox / q) * (0.8 - q); sz += (oz / q) * (0.8 - q); } }
    const wvx = tx * spd + sx * 4, wvz = tz * spd + sz * 4; const a = Math.min(1, dt * 7);
    e.vx += (wvx - e.vx) * a; e.vz += (wvz - e.vz) * a;
    _eo.x = e.x + e.vx * dt; _eo.z = e.z + e.vz * dt;
    { const px = _eo.x - P.x, pz = _eo.z - P.z, pd = Math.hypot(px, pz); if (pd < 0.78 && Math.abs(P.y - e.y) < 1.6) { const k = pd > 1e-3 ? 0.78 / pd : 0; _eo.x = P.x + (pd > 1e-3 ? px * k : 0.78); _eo.z = P.z + pz * k; } }
    pushOut(L, _eo, e.y, 0.28, 0.45); e.x = _eo.x; e.z = _eo.z;
    const gh = groundH(L, e.x, e.z, 0.22, e.y, 0.5);
    if (under) { const ty = clamp(P.y + Math.sin(e.t * 1.3 + e.bob) * 0.3, gh, 8.5); e.y += clamp(ty - e.y, -2.5 * dt, 2.5 * dt); }
    else e.y += (gh - e.y) * Math.min(1, dt * 12);
    const tyaw = Math.atan2(-dx, -dz); let dyaw = tyaw - e.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); e.yaw += dyaw * Math.min(1, dt * 8);
    const sp = Math.hypot(e.vx, e.vz); e.ph += sp * dt * 2.3 / (k.h / 2.15); e.sw = sp;
    e.tw -= dt; if (e.tw <= 0) { e.tw = rand(0.4, 2.5); e.twA = Math.random() < 0.4 ? rand(-0.6, 0.6) : 0; }
    e.scr -= dt; if (e.scr <= 0 && d < 18) { e.scr = rand(4, 9); if (Math.random() < 0.5) AUDIO.growl(e.x, e.z); }
    // attack
    const dy = Math.abs(P.y - e.y);
    if (e.state === 1 && d < 1.55 && dy < 1.6 && e.atkCd <= 0) { e.state = 2; e.t = 0; AUDIO.screech(e.x, e.z, 0.13, e.kind); }
    else if (e.state === 2 && e.t > (k.wind || 0.3)) { e.state = 3; e.t = 0; e.strike = 0.15; enemyStrikeFx(e); if (d < 2.1 && dy < 1.8) damagePlayer(k.dmg * Math.min(1.8, 1 + (S.diff - 1) * 0.1), e.x, e.z); }
    else if (e.state === 3 && e.t > 0.45) { e.state = 1; e.t = 0; e.atkCd = 0.6; }
    // head position for hit tests
    const s = k.h / 2.15, lean = 0.2 + Math.min(0.35, sp * 0.04), fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw);
    e.hx = e.x + fx * Math.sin(lean) * 0.95 * s; e.hz = e.z + fz * Math.sin(lean) * 0.95 * s; e.hy = e.y + (1.0 + Math.cos(lean) * 0.95) * s;
  }
}
function hitEnemy(e, dmg, dx, dz, kb, head, hx, hy, hz, splash) {
  if (e.dead) return false;
  e.hp -= e.state === 5 ? dmg * 2 : dmg; e.flash = 0.09; e.vx += dx * kb * 2.2; e.vz += dz * kb * 2.2; // x2 while ГЛЮК is charging a blink (unstable)
  const c = S.L.th.eyes;
  for (let i = 0; i < 2; i++) addVoxel(hx, hy, hz, dx * rand(1, 4) + rand(-1, 1), rand(0.5, 3), dz * rand(1, 4) + rand(-1, 1), rand(0.04, 0.08), 0.03, 0.03, 0.035, 0, rand(1, 2));
  spawnSpark(hx, hy, hz, dx * 3 + rand(-2, 2), rand(0, 3), dz * 3 + rand(-2, 2), c, 0.25, 0.02);
  if (e.state === 0) { e.state = 1; e.t = 0; }
  if (e.hp <= 0) { killEnemy(e, dx, dz, head, splash); return true; }
  return false;
}
function killEnemy(e, dx, dz, head, splash) {
  e.dead = true; const k = KINDS[e.kind], s = k.h / 2.15;
  S.combo++; S.comboT = 2.6; S.maxCombo = Math.max(S.maxCombo, S.combo); S.kills++; const coins = BALANCE.coins.kill[e.kind] || 0; coinAdd(coins, "k");
  const mult = 1 + Math.min(S.combo - 1, 40) * 0.1, pts = Math.round((k.score + (head ? 50 : 0)) * mult); S.score += pts;
  S.pops.push({ x: e.hx, y: e.hy + 0.3, z: e.hz, txt: "+" + coins + NARROW_SPACE + LOC.coin, t: 0.9 });
  AUDIO.shatter(e.x, e.z); AUDIO.hit(true);
  const cnt = Math.round(38 * k.w * s), sy = Math.sin(e.yaw), cy = Math.cos(e.yaw), eye = S.L.th.eyes;
  for (let i = 0; i < cnt; i++) {
    const h = Math.random() * k.h, lx = rand(-0.2, 0.2) * k.w * (h > 1 ? 1 : 0.8), lz = rand(-0.1, 0.1);
    const x = e.x + lx * cy + lz * sy, z = e.z - lx * sy + lz * cy, y = e.y + h;
    const sp = rand(2, 8);
    addVoxel(x, y, z, dx * sp + rand(-2.5, 2.5), rand(1, 5.5) + (h > 1.6 ? 1 : 0), dz * sp + rand(-2.5, 2.5), rand(0.06, 0.15) * s, rand(0.015, 0.05), rand(0.015, 0.05), rand(0.02, 0.06), 0, rand(2.5, 4.5));
  }
  for (let i = 0; i < 3; i++) addVoxel(e.hx, e.hy, e.hz, dx * 4 + rand(-2, 2), rand(2, 5), dz * 4 + rand(-2, 2), 0.05, eye[0], eye[1], eye[2], 4, rand(1.5, 2.5), T.white);
  for (let i = 0; i < 8; i++) spawnSpark(e.hx, e.hy - 0.4, e.hz, rand(-4, 4), rand(0, 5), rand(-4, 4), eye, 0.4, 0.025);
  addLight(e.hx, e.hy, e.hz, eye[0], eye[1], eye[2], 2.2, 5, 0.18);
  const lk = upMul(UPG, "luck") * (k.drop || 1); if (Math.random() < BALANCE.medkit.chance * lk || (P.hp < 35 && Math.random() < BALANCE.medkit.lowHpChance * lk)) S.picks.push({ x: e.x, y: e.y + 0.9, z: e.z, t: 0, vy: 3 });
  if (k.split && !splash) for (let j = 0; j < 2; j++) { // РАСКОЛ bursts into shards (an explosion shatters it whole)
    const a = e.yaw + (j ? 1.57 : -1.57), x = e.x - Math.sin(a) * 0.45, z = e.z - Math.cos(a) * 0.45, cx = Math.floor(x), cz = Math.floor(z), ok = S.L.inb(cx, cz) && S.L.topH[cz * S.L.N + cx] <= 0.45;
    const c = spawnEnemy(k.split, ok ? x : e.x, ok ? z : e.z, false); if (c) { c.y = e.y; c.vx = -Math.sin(a) * 4 + dx * 2; c.vz = -Math.cos(a) * 4 + dz * 2; c.atkCd = 0.7; c.flash = 0.2; }
  }
  const i = EN.indexOf(e); if (i >= 0) EN.splice(i, 1);
}
// ----- enemy rendering -----
const _eM = m4.create(), _eT = m4.create();
function pbox(M, ox, oy, oz, sx, sy, sz, r, g, b, em, lr, lg, lb, layer, B) { _eT.set(M); m4.translate(_eT, ox, oy, oz); m4.scale(_eT, sx, sy, sz); (B || R.cube).push(_eT, r, g, b, em, lr, lg, lb, layer); }
// Three readable silhouettes on the same skeleton (hitbox/head formulas unchanged):
//  0 STALKER — tall and thin, long pale claws, twitchy head, 2 eyes; telegraph: raises ONE clawed arm overhead
//  1 RUNNER  — spine spikes with faint glowing tips, long snout head with a single eye slit, digitigrade legs, arms trail; telegraph: crouch + both arms forward (lunge)
//  2 BRUTE   — huge hunched shoulders with pale bone plates, bone mask with 4 eyes, big fists; telegraph: both arms overhead, slam = dust + shake
const EBONE = [0.6, 0.56, 0.48], _eh = new Float32Array(3);
function drawEnemy(e) {
  const k = KINDS[e.kind], ek = e.kind, kd = k.base !== undefined ? k.base : ek, pale = ek === 3, s = k.h / 2.15, w = k.w; const L = S.L; probeAt(L, e.x, e.z, _probe);
  const fl = e.flash > 0 ? 1.8 : 0, sl = e.slowT > 0 ? 0.45 + 0.3 * Math.sin(S.real * 47 + (Number.isFinite(e.id) ? e.id : e.bob || 0)) : 0; // STATIC GRENADE slow: flickering cold-blue light
  const lr = _probe[0] * 0.8 + fl + sl * 0.25, lg = _probe[1] * 0.8 + fl + sl * 0.7, lb = _probe[2] * 0.8 + fl + sl;
  // dark zones (parking, arcade, unlit corners): the shadow body picks up a faint cold glow tinted by the zone's eye colour,
  // so the silhouette still separates from a black background; in lit zones they stay pitch-black figures
  const eye = L.th.eyes, dk = clamp(1.15 - (_probe[0] + _probe[1] + _probe[2]) * 0.75, 0, 1) * (L.th.shade || 0), sem = dk * 2.2 + (ek === 4 ? (e.state === 5 ? 0.9 + Math.random() : 0.12) : 0);
  const br = pale ? 0.5 : 0.055 + dk * (0.3 + eye[0] * 0.1), bg = pale ? 0.47 : 0.05 + dk * (0.3 + eye[1] * 0.1), bb = pale ? 0.43 : 0.065 + dk * (0.4 + eye[2] * 0.1), lay = pale ? T.bone : T.skin, blr = lr * 0.9 + 0.08, blg = lg * 0.9 + 0.08, blb = lb * 0.9 + 0.08, bem = 0.04 + dk * 0.3;
  const em = e.state === 0 ? smoothstep(0, 0.8, e.t) : 1, tele = e.state === 2 ? Math.min(1, e.t / 0.2) : 0, strk = e.strike > 0 ? e.strike / 0.15 : 0, eyeEm = 5 + tele * 4, eyeOn = em > 0.5 && !(pale && (e.frozen || e.state === 4)); // МАНЕКЕН: eyes shut while it is watched
  const baseY = e.y - (1 - em) * k.h * 1.02 + (L.ti === 6 ? Math.sin(S.time * 2 + e.bob) * 0.08 : 0) - (kd === 1 ? tele * 0.08 : 0);
  const amp = Math.min(1, e.sw / 3), ph = e.ph; const lean = 0.2 + Math.min(0.35, e.sw * 0.04);
  // arm angles per side (0 = left, 1 = right): + raises forward/up
  let aL = 0, aR = 0, elb = 0.35;
  if (kd === 1) { aL = aR = -1.0 * amp; elb = 0.2; }
  if (e.state === 2) {
    if (kd === 0) { aR = 2.9 * tele; aL = -0.5 * tele; elb = 0.6; } else if (kd === 1) { aL = aR = lerp(-1.0 * amp, 1.25, tele); elb = 0.12; } else { aL = aR = 3.0 * tele; elb = 0.25; }
  } else if (strk > 0) {
    if (kd === 0) { aR = lerp(-0.2, 2.9, strk); aL = -0.3; elb = 0.25; } else if (kd === 1) { aL = aR = 1.5; elb = 0.1; } else { aL = aR = lerp(0.35, 3.0, strk); elb = 0.2; }
  }
  const gj = ek === 4 ? (e.state === 5 ? 0.12 : Math.random() < 0.05 ? 0.06 : 0) : 0; // ГЛЮК: positional jitter, violent while charging
  const M = MS.push(m4.fromTY(_eM, e.x + (gj ? rand(-gj, gj) : 0), baseY, e.z + (gj ? rand(-gj, gj) : 0), e.yaw)); m4.scale(M, s, s, s);
  const H = MS.push(M); m4.translate(H, 0, 1.0, 0); m4.rotY(H, Math.sin(ph) * 0.12 * amp);
  pbox(H, 0, 0, 0, 0.3 * w, 0.16, 0.17, br, bg, bb, sem, lr, lg, lb, lay);
  const J = MS.push(H); m4.rotX(J, -lean); m4.rotZ(J, Math.sin(ph) * (kd === 2 ? 0.1 : 0.05) * amp);
  pbox(J, 0, 0.4, 0, (kd === 1 ? 0.24 : 0.27) * w, 0.74, 0.15, br, bg, bb, sem, lr, lg, lb, lay);
  if (ek === 4) { for (let i = 0; i < 3; i++) if (Math.random() < (e.state === 5 ? 0.85 : 0.22)) { const c = i === 1; pbox(J, rand(-0.05, 0.05), 0.08 + Math.random() * 0.72, 0, 0.3 * w, 0.022, 0.17, c ? 0.25 : eye[0], c ? 0.95 : eye[1], c ? 1 : eye[2], 3, 0, 0, 0, T.white); } } // ГЛЮК: flickering scanlines
  else if (ek === 5 || ek === 6) { const cg = (2 + Math.sin(S.time * 5 + e.bob) * 0.8) * em, cz = ek === 5 ? -0.105 : -0.078; // РАСКОЛ / ОСКОЛОК: glowing cracks
    pbox(J, -0.05, 0.46, cz, 0.018, 0.42, 0.01, eye[0], eye[1], eye[2], cg, 0, 0, 0, T.white); pbox(J, 0.035, 0.6, cz, 0.12, 0.018, 0.01, eye[0], eye[1], eye[2], cg, 0, 0, 0, T.white); pbox(J, 0.09, 0.4, cz, 0.018, 0.22, 0.01, eye[0], eye[1], eye[2], cg, 0, 0, 0, T.white); }
  if (kd === 2) { // hunched shoulder masses + bone plates
    for (const sx of [-1, 1]) { pbox(J, sx * 0.27, 0.74, 0.02, 0.27, 0.24, 0.26, br, bg, bb, sem, lr, lg, lb, lay); pbox(J, sx * 0.28, 0.875, 0.02, 0.24, 0.05, 0.22, EBONE[0], EBONE[1], EBONE[2], bem, blr, blg, blb, T.bone); }
    pbox(J, 0, 0.5, -0.085, 0.3, 0.26, 0.035, EBONE[0] * 0.85, EBONE[1] * 0.85, EBONE[2] * 0.85, bem, blr, blg, blb, T.bone);
  } else if (kd === 1) { // spine spikes, faint glowing tips
    for (let i = 0; i < 4; i++) { const S2 = MS.push(J); m4.translate(S2, 0, 0.18 + i * 0.17, 0.07); m4.rotX(S2, 0.75 + i * 0.08); const l = 0.16 + (i === 1 || i === 2 ? 0.07 : 0);
      pbox(S2, 0, l / 2, 0, 0.032, l, 0.032, br, bg, bb, sem, lr, lg, lb, lay); pbox(S2, 0, l + 0.01, 0, 0.026, 0.03, 0.026, eye[0], eye[1], eye[2], 1.4 * em, 0, 0, 0, T.white); MS.pop(); }
  }
  const N = MS.push(J); m4.translate(N, 0, 0.8, 0); m4.rotX(N, lean * 0.7 - 0.1); m4.rotZ(N, e.twA + (kd === 0 && !pale && e.twA ? Math.sin(S.time * 41 + e.bob) * 0.06 : 0)); m4.rotY(N, e.twA * 0.5);
  if (kd === 1) { // long snout + single slit
    pbox(N, 0, 0.16, -0.05, 0.17, 0.2, 0.33, br, bg, bb, sem, lr, lg, lb, lay); pbox(N, 0, 0.06, -0.1, 0.13, 0.06, 0.24, br, bg, bb, sem, lr, lg, lb, lay);
    if (em > 0.5) pbox(N, 0, 0.2, -0.218, 0.15, 0.024, 0.02, eye[0], eye[1], eye[2], eyeEm, 0, 0, 0, T.white);
  } else {
    pbox(N, 0, 0.17, -0.01, kd === 2 ? 0.22 : 0.19, 0.31, 0.21, br, bg, bb, sem, lr, lg, lb, lay);
    if (kd === 2) { pbox(N, 0, 0.2, -0.118, 0.19, 0.22, 0.02, EBONE[0], EBONE[1], EBONE[2], bem, blr, blg, blb, T.bone); if (em > 0.5) for (const sx of [-1, 1]) for (const ey of [0.25, 0.17]) pbox(N, sx * (ey > 0.2 ? 0.042 : 0.062), ey, -0.132, 0.034, 0.028, 0.016, eye[0], eye[1], eye[2], eyeEm, 0, 0, 0, T.white); }
    else if (eyeOn) for (const sx of [-1, 1]) pbox(N, sx * 0.052, 0.2, -0.118, 0.05, 0.03, 0.02, eye[0], eye[1], eye[2], eyeEm, 0, 0, 0, T.white);
  }
  // eye shine: a soft additive halo in front of the face (stronger in the dark and while telegraphing) — enemies read as
  // glowing eyes in unlit zones without changing their silhouettes
  if (eyeOn) { xpt(N, 0, 0.2, kd === 1 ? -0.25 : -0.15, _eh, 0); m4.fromTY(_pm, _eh[0], _eh[1], _eh[2], e.yaw); const hs = (kd === 2 ? 0.5 : kd === 1 ? 0.36 : 0.32) * s; m4.scale(_pm, hs, hs * 0.55, 0.02);
    R.add.push(_pm, eye[0], eye[1], eye[2], (0.12 + dk * 0.6) * (1 + tele * 1.5), 0, 0, 0, T.flash); }
  MS.pop();
  const aw = kd === 2 ? 1.45 : 1;
  for (const side of [-1, 1]) {
    const A = MS.push(J); m4.translate(A, side * (kd === 2 ? 0.3 : 0.19) * w, 0.74, 0); m4.rotX(A, (side > 0 ? aR : aL) - Math.sin(ph) * 0.75 * amp * side * (e.state === 2 ? 0.2 : 1)); m4.rotZ(A, side * (kd === 2 ? 0.16 : 0.07));
    pbox(A, 0, -0.3, 0, 0.075 * aw, 0.62, 0.075 * aw, br, bg, bb, sem, lr, lg, lb, lay);
    m4.translate(A, 0, -0.6, 0); m4.rotX(A, elb + (kd === 1 ? 0 : Math.max(0, Math.sin(ph * side)) * 0.4 * amp));
    pbox(A, 0, -0.33, 0, 0.065 * aw, 0.66, 0.065 * aw, br, bg, bb, sem, lr, lg, lb, lay);
    if (kd === 2) pbox(A, 0, -0.74, -0.01, 0.2, 0.2, 0.19, br, bg, bb, sem, lr, lg, lb, lay); // fist
    else pbox(A, 0, -0.72, -0.02, 0.11, 0.16, 0.045, br, bg, bb, sem, lr, lg, lb, lay);
    if (kd === 0 && !pale) for (let c = -1; c <= 1; c++) pbox(A, c * 0.036, -0.89 - (c ? 0 : 0.03), -0.03, 0.014, 0.24, 0.016, EBONE[0] * 0.7, EBONE[1] * 0.7, EBONE[2] * 0.7, bem, blr, blg, blb, T.bone); // claws
    MS.pop();
  }
  MS.pop();
  const lw = kd === 2 ? 1.3 : 1;
  for (const side of [-1, 1]) {
    const G = MS.push(H); m4.translate(G, side * 0.1 * w, -0.03, 0); m4.rotX(G, Math.sin(ph) * 0.75 * amp * side + (kd === 1 ? -0.35 : 0));
    pbox(G, 0, -0.25, 0, 0.095 * lw, 0.52, 0.095 * lw, br, bg, bb, sem, lr, lg, lb, lay);
    m4.translate(G, 0, -0.5, 0); m4.rotX(G, -amp * (0.25 + 0.6 * Math.max(0, Math.sin(ph * side + 1.3))) + (kd === 1 ? 0.75 : 0));
    pbox(G, 0, -0.24, 0, 0.085 * lw, 0.48, 0.085 * lw, br, bg, bb, sem, lr, lg, lb, lay);
    if (kd === 1) { m4.translate(G, 0, -0.47, 0); m4.rotX(G, -0.55); pbox(G, 0, -0.07, 0, 0.07, 0.15, 0.07, br, bg, bb, sem, lr, lg, lb, lay); pbox(G, 0, -0.15, -0.07, 0.08, 0.04, 0.17, br, bg, bb, sem, lr, lg, lb, lay); }
    else pbox(G, 0, -0.48, -0.06, 0.09 * lw, 0.05, 0.2, br, bg, bb, sem, lr, lg, lb, lay);
    MS.pop();
  }
  MS.pop(); MS.pop();
}
// brute slam: dust ring + camera shake (client only)
function enemyStrikeFx(e) {
  if (e.kind !== 2) return; const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw), x = e.x + fx * 1.0, z = e.z + fz * 1.0, y = e.y + 0.06;
  for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, v = rand(2, 4); spawnSpark(x, y, z, Math.cos(a) * v, rand(0.3, 1.6), Math.sin(a) * v, EBONE, 0.45, 0.045); }
  const d = Math.hypot(P.x - e.x, P.z - e.z); if (d < 7) addTrauma(0.2 * (1 - d / 7));
}
// ----- pickups -----
function pickEase(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
function pickMotionInit(p) {
  if (p._motion) return;
  p._motion = 1; p.age = p.t || 0; p.rot = hash2(p.x, p.z, 91) * TAU; p.spinV = p.vy ? 3.2 : 0.85;
  p.phase = hash2(p.z, p.x, 93) * TAU; p.landT = p.vy ? -1 : 0; p.settled = !p.vy;
  if (p.vy === undefined) p.vy = 0;
}
function pickMotionStep(p, dt) {
  pickMotionInit(p); p.age += dt; p.t = p.age;
  const g = cellH(S.L, Math.floor(p.x), Math.floor(p.z)), gy = (g < 3 ? g : 0) + 0.6;
  if (!p.settled) {
    p.vy -= 9 * dt; p.y += p.vy * dt;
    if (p.y <= gy) {
      p.y = gy; const impact = -p.vy;
      if (impact > 1.35) { p.vy = impact * 0.22; p.landT = 0; }
      else { p.vy = 0; p.settled = true; p.landT = 0; }
    }
  } else p.y = gy;
  if (p.landT >= 0) p.landT += dt;
  const targetSpin = p.settled ? 0.85 : 3.2; p.spinV += (targetSpin - p.spinV) * (1 - Math.exp(-dt * 5)); p.rot += p.spinV * dt;
}
function updatePicks(dt) {
  for (let i = S.picks.length - 1; i >= 0; i--) {
    const p = S.picks[i]; pickMotionStep(p, dt);
    const d = Math.hypot(p.x - P.x, p.z - P.z, (p.y - (P.y + 0.9)) * 0.6);
    if (d < 1.3 && P.hp < 100) { P.hp = Math.min(100, P.hp + BALANCE.medkit.heal * upMul(UPG, "med")); AUDIO.pickup(); S.healT = 0.4; for (let k = 0; k < 10; k++) spawnSpark(p.x, p.y, p.z, rand(-3, 3), rand(0, 4), rand(-3, 3), [0.4, 1, 0.6], 0.4); S.picks.splice(i, 1); continue; }
    if (p.t > 16) S.picks.splice(i, 1);
  }
}
function drawPicks() {
  for (const p of S.picks) {
    pickMotionInit(p);
    const age = p.age || 0, land = p.landT >= 0 ? p.landT : -1;
    const settle = land < 0 ? 0 : pickEase(land / 0.34), drop = pickEase(age / 0.52);
    const bob = Math.sin(age * 1.65 + p.phase) * 0.025 * settle;
    const impact = land >= 0 && land < 0.24 ? Math.sin((land / 0.24) * Math.PI) : 0;
    const scaleIn = 0.94 + 0.06 * drop, squash = 1 - impact * 0.045, s = 0.28;
    const y = p.y + bob, spin = p.rot, tilt = 0.34 + Math.sin(age * 0.9 + p.phase) * 0.035 + (1 - settle) * 0.08, roll = Math.sin(age * 0.75 + p.phase) * 0.035;
    // Keep the case readable, then let the light do the finding.
    const sx = s * 1.3 * scaleIn, sy = s * 0.78 * scaleIn * squash, sz = s * scaleIn;
    m4.fromTY(_pm, p.x, y, p.z, spin); m4.rotX(_pm, tilt); m4.rotZ(_pm, roll); m4.scale(_pm, sx, sy, sz); R.cube.push(_pm, 1, 1, 1, 0.62, 0, 0, 0, T.medkit);
    const pulse = 0.27 + 0.1 * (0.5 + 0.5 * Math.sin(age * 2.1 + p.phase));
    m4.fromTY(_pm, p.x, y, p.z, -spin * 0.7); m4.scale(_pm, s * 1.8, s * 1.35, s * 1.8); R.add.push(_pm, 0.22, 1, 0.3, 0.62 * pulse, 0, 0, 0, T.spark);
    // A quiet, feathered locator beam in the same spirit as the cassette beacon.
    m4.fromTY(_pm, p.x, y, p.z, 0); m4.scale(_pm, s * 2.35, s * 1.7, s * 2.35); R.add.push(_pm, 0.2, 1, 0.28, 0.38 * pulse, 0, 0, 0, T.spark);
    const beacon = 0.56 + 0.18 * Math.sin(age * 2.4 + p.phase);
    beamMatrix(_pm, p.x, y + 0.05, p.z, p.x, y + 1.25, p.z, 0.03, 0.03); R.add.push(_pm, 0.2, 1, 0.3, 0.36 * beacon, 0, 0, 0, T.ray);
    m4.fromTY(_pm, p.x, y + 1.25, p.z, 0); m4.scale(_pm, 0.04, 0.04, 0.04); R.add.push(_pm, 0.32, 1, 0.38, 0.17 * beacon, 0, 0, 0, T.spark);
    // A quiet contact mark keeps the floating pickup grounded in the scene.
    m4.fromTY(_pm, p.x, y - 0.59, p.z, -spin * 0.35); m4.scale(_pm, s * 1.45, 0.008, s * 1.45); R.add.push(_pm, 0.1, 0.22, 0.16, 0.34, 0, 0, 0, T.spark);
    const crossEm = 0.78 + 0.06 * (1 - settle);
    m4.fromTY(_pm, p.x, y + s * 0.9, p.z, spin * 0.3); m4.rotX(_pm, tilt); m4.scale(_pm, s * 0.07 * scaleIn, s * 0.42 * scaleIn, s * 0.07 * scaleIn); R.add.push(_pm, 0.55, 1, 0.65, crossEm, 0, 0, 0, T.white);
    m4.scale(_pm, 4.5, 0.18, 1); R.add.push(_pm, 0.55, 1, 0.65, crossEm, 0, 0, 0, T.white);
  }
}
// ----- hitscan -----
const SHOT = { t: 0, kind: 0, ent: null, head: false }, RAYHIT_SAVE = { nx: 0, ny: 0, nz: 0 };
function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const lx = ox - cx, ly = oy - cy, lz = oz - cz, b = lx * dx + ly * dy + lz * dz, c = lx * lx + ly * ly + lz * lz - r * r, disc = b * b - c;
  if (disc < 0) return Infinity; const sq = Math.sqrt(disc); let t = -b - sq; if (t < 0) t = -b + sq; return t < 0 ? Infinity : t;
}
function rayCylY(ox, oy, oz, dx, dy, dz, cx, cz, r, y0, y1) {
  const lx = ox - cx, lz = oz - cz, a = dx * dx + dz * dz; if (a < 1e-8) return Infinity;
  const b = lx * dx + lz * dz, c = lx * lx + lz * lz - r * r, disc = b * b - a * c; if (disc < 0) return Infinity;
  const t = (-b - Math.sqrt(disc)) / a; if (t < 0) return Infinity; const y = oy + dy * t; return y >= y0 && y <= y1 ? t : Infinity;
}
// ray vs one enemy body (head sphere + body cylinder, sunk by the emerge factor em) - same shapes as traceShot / server trace;
// returns the hit distance (Infinity = miss), RHEAD.v = the head was hit. Used by the piercing NEON RAIL (solo + server).
const RHEAD = { v: false };
// fat: extra radius (NEON RAIL beam width) - the body cylinder grows by fat, the head sphere by fat / 3
function enemyRayT(kind, x, y, z, hx, hy, hz, em, ox, oy, oz, dx, dy, dz, fat) {
  const k = KINDS[kind], s = k.h / 2.15, by = y - (1 - em) * k.h, f = fat || 0;
  const th = raySphere(ox, oy, oz, dx, dy, dz, hx, hy - (1 - em) * k.h, hz, 0.2 * s + 0.07 + f / 3), tc = rayCylY(ox, oy, oz, dx, dy, dz, x, z, 0.27 * k.w * s + 0.05 + f, Math.max(0, by - f * 0.5), by + 1.8 * s + f * 0.3);
  RHEAD.v = th <= tc && th < Infinity; return Math.min(th, tc);
}
function traceShot(ox, oy, oz, dx, dy, dz, maxD) {
  const t0 = rayLevel(S.L, ox, oy, oz, dx, dy, dz, maxD); RAYHIT_SAVE.nx = RAYHIT.nx; RAYHIT_SAVE.ny = RAYHIT.ny; RAYHIT_SAVE.nz = RAYHIT.nz;
  SHOT.t = t0; SHOT.kind = 0; SHOT.ent = null; SHOT.head = false;
  for (const e of EN) {
    if (e.dead) continue; const k = KINDS[e.kind], s = k.h / 2.15; const em = e.state === 0 ? smoothstep(0, 0.8, e.t) : 1, by = e.y - (1 - em) * k.h;
    const th = raySphere(ox, oy, oz, dx, dy, dz, e.hx, e.hy - (1 - em) * k.h, e.hz, 0.2 * s + 0.07); if (th < SHOT.t) { SHOT.t = th; SHOT.kind = 1; SHOT.ent = e; SHOT.head = true; }
    const tc = rayCylY(ox, oy, oz, dx, dy, dz, e.x, e.z, 0.27 * k.w * s + 0.05, Math.max(0, by), by + 1.8 * s); if (tc < SHOT.t) { SHOT.t = tc; SHOT.kind = 1; SHOT.ent = e; SHOT.head = false; }
  }
  const b = S.boss; if (b && !b.gone) for (const sp of b.sph) { const t = raySphere(ox, oy, oz, dx, dy, dz, sp.x, sp.y, sp.z, sp.r); if (t < SHOT.t) { SHOT.t = t; SHOT.kind = 2; SHOT.ent = b; SHOT.head = sp.head; } }
  if (S.L.ti === 6) for (const sh of S.sharks) { if (sh.dead) continue; const t = Math.min(raySphere(ox, oy, oz, dx, dy, dz, sh.x, sh.y, sh.z, 0.8), raySphere(ox, oy, oz, dx, dy, dz, sh.x - Math.sin(sh.yaw) * 1.6, sh.y, sh.z - Math.cos(sh.yaw) * 1.6, 0.5)); if (t < SHOT.t) { SHOT.t = t; SHOT.kind = 3; SHOT.ent = sh; SHOT.head = false; } }
  return SHOT;
}
