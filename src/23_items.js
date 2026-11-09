// ===== LEVEL SHOP items (current run only): NEON RAIL beam + STATIC GRENADE, solo logic and co-op visuals; coins (solo) =====
// Shared rules (weapon state machine, grenade flight) live in 08_player.js; the co-op server runs the same rules in
// server/sim.js and only sends events ("sh" w:2, "gn", "gx", "cn"), the client below just draws them.
const RAIL_COL = [0.35, 0.95, 1], BEAMS = [], STATICS = [], RT = { hits: [], end: 0, boss: null, wall: false, nx: 0, ny: 0, nz: 0 };
function clearItemsFX() { BEAMS.length = 0; STATICS.length = 0; S.grens = []; S.rockets = []; }
// v1.4 NEON RAIL look: a thick cyan beam that lingers ~0.5 s, a double ion helix around it, lights along the line
const BEAM_LIFE = 0.5;
function addBeam(ax, ay, az, bx, by, bz, col, w, mine) {
  const c = col || RAIL_COL; w = w || 1; BEAMS.push({ ax, ay, az, bx, by, bz, col: c, w, t: 0, sd: Math.random() * TAU });
  const lx = bx - ax, ly = by - ay, lz = bz - az, len = Math.hypot(lx, ly, lz) || 1, fx = lx / len, fy = ly / len, fz = lz / len;
  // two unit vectors perpendicular to the beam (helix plane)
  let ux = -fz, uy = 0, uz = fx; const ul = Math.hypot(ux, uz); if (ul < 1e-3) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
  const vx = fy * uz - fz * uy, vy = fz * ux - fx * uz, vz = fx * uy - fy * ux;
  const n = Math.min(90, Math.floor(len / 0.22)), r = 0.13 * w, turns = 1.6;
  for (let i = 1; i <= n; i++) { const f = i / (n + 1), d = f * len, px = ax + lx * f, py = ay + ly * f, pz = az + lz * f;
    for (let s2 = 0; s2 < 2; s2++) { const a = d * turns + s2 * Math.PI, ca = Math.cos(a) * r, sa = Math.sin(a) * r, ox = ux * ca + vx * sa, oy = uy * ca + vy * sa, oz = uz * ca + vz * sa;
      addPart(px + ox, py + oy, pz + oz, ox * 1.6, oy * 1.6 + 0.15, oz * 1.6, rand(0.35, 0.6), rand(0.022, 0.04), s2 ? 1 : c[0], s2 ? 1 : c[1], s2 ? 1 : c[2], 2.8, 32 | 16 | 4); }
    if (i % 3 === 0) addPart(px + rand(-0.06, 0.06), py + rand(-0.06, 0.06), pz + rand(-0.06, 0.06), rand(-0.3, 0.3), rand(-0.1, 0.6), rand(-0.3, 0.3), rand(0.4, 0.75), rand(0.03, 0.06), c[0], c[1], c[2], 2.4, 32 | 16 | 4); }
  const nl = Math.max(1, Math.min(5, Math.round(len / 5))); // light the corridor along the beam
  for (let i = 0; i < nl; i++) { const f = (i + 0.5) / nl; addLight(ax + lx * f, ay + ly * f, az + lz * f, c[0], c[1], c[2], 2.4 * w, 4.5, 0.32); }
  if (mine) { S.flash = Math.max(S.flash, 0.32); S.flashCol = [0.3, 0.9, 1]; }
}
function updateBeams(dt) { for (let i = BEAMS.length - 1; i >= 0; i--) { BEAMS[i].t += dt; if (BEAMS[i].t >= BEAM_LIFE) BEAMS.splice(i, 1); } }
function drawBeams() {
  const B = R.add;
  for (const b of BEAMS) { const k = 1 - b.t / BEAM_LIFE, k2 = k * k, w = b.w, c = b.col, wob = 1 + 0.12 * Math.sin(S.real * 60 + b.sd);
    const ow = 0.15 * w * (0.35 + 0.65 * k) * wob, mw = 0.06 * w * (0.5 + 0.5 * k);
    beamMatrix(_pm, b.ax, b.ay, b.az, b.bx, b.by, b.bz, ow, ow); B.push(_pm, c[0] * 0.7, c[1] * 0.85, c[2], 1.5 * k2, 0, 0, 0, T.white);
    beamMatrix(_pm, b.ax, b.ay, b.az, b.bx, b.by, b.bz, mw, mw); B.push(_pm, c[0], c[1], c[2], 2.8 * k, 0, 0, 0, T.white);
    if (b.t < 0.28) { const kc = 1 - b.t / 0.28; beamMatrix(_pm, b.ax, b.ay, b.az, b.bx, b.by, b.bz, 0.026 * w, 0.026 * w); B.push(_pm, 1, 1, 1, 5.5 * kc * kc, 0, 0, 0, T.white); } }
}
// "slice" on every pierced enemy: a short bright cross cut + cyan sparks along the beam direction
function railSliceFX(x, y, z, dx, dy, dz, head) {
  addLight(x, y, z, RAIL_COL[0], RAIL_COL[1], RAIL_COL[2], head ? 3.2 : 2.2, 3, 0.2);
  for (let i = 0; i < 12; i++) { const s = rand(-0.35, 0.35); addPart(x - dz * s, y + rand(-0.4, 0.4), z + dx * s, dx * rand(2, 6) + rand(-1, 1), rand(-0.5, 2), dz * rand(2, 6) + rand(-1, 1), rand(0.2, 0.4), rand(0.025, 0.045), i % 3 ? RAIL_COL[0] : 1, i % 3 ? RAIL_COL[1] : 1, i % 3 ? RAIL_COL[2] : 1, 3.2, 32 | 16 | 4); }
}
// piercing trace (solo + co-op prediction FX): walls stop the beam, BONE ARCHON blocks it, up to `pierce` enemies on the line
function railTrace(ox, oy, oz, dx, dy, dz, pierce, maxD, fat) {
  const L = S.L, hits = RT.hits; maxD = maxD || 90; hits.length = 0; RT.boss = null;
  let end = rayLevel(L, ox, oy, oz, dx, dy, dz, maxD); RT.nx = RAYHIT.nx; RT.ny = RAYHIT.ny; RT.nz = RAYHIT.nz; RT.wall = end < maxD - 0.01;
  const b = S.boss;
  if (b && !b.gone) { let bt = Infinity, bh = false; for (const sp of b.sph) { const t = raySphere(ox, oy, oz, dx, dy, dz, sp.x, sp.y, sp.z, sp.r); if (t < bt) { bt = t; bh = sp.head; } }
    if (bt < end) { end = bt; RT.boss = { t: bt, head: bh }; RT.wall = false; } }
  for (const e of EN) { if (e.dead) continue; const em = e.state === 0 ? smoothstep(0, 0.8, e.t) : 1, t = enemyRayT(e.kind, e.x, e.y, e.z, e.hx, e.hy, e.hz, em, ox, oy, oz, dx, dy, dz, fat); if (t < end) hits.push({ k: 1, e, t, head: RHEAD.v }); }
  if (L.ti === 6 && S.sharks) for (const sh of S.sharks) { if (sh.dead) continue; const t = Math.min(raySphere(ox, oy, oz, dx, dy, dz, sh.x, sh.y, sh.z, 0.8 + (fat || 0)), raySphere(ox, oy, oz, dx, dy, dz, sh.x - Math.sin(sh.yaw) * 1.6, sh.y, sh.z - Math.cos(sh.yaw) * 1.6, 0.5)); if (t < end) hits.push({ k: 3, e: sh, t, head: false }); }
  hits.sort((a, c) => a.t - c.t);
  if (hits.length >= pierce) { hits.length = pierce; end = hits[pierce - 1].t; RT.boss = null; RT.wall = false; }
  RT.end = end; return RT;
}
// one rail shot from the local player. apply = solo (deal damage); in co-op the server resolves hits, this only draws
function railShot(w, ex, ey, ez, dx, dy, dz, apply) {
  WP.lastShot = S.time; WP.shots++; muzzleWorld(_mw); camBasis(CB);
  const r = railTrace(ex, ey, ez, dx, dy, dz, w.pierce, 90, w.fat); let anyHit = false, anyKill = false; const dm = upMul(UPG, "dmg") * sodaMul(WP, "dmg");
  for (const h of r.hits) { const hx = ex + dx * h.t, hy = ey + dy * h.t, hz = ez + dz * h.t; anyHit = true;
    railSliceFX(hx, hy, hz, dx, dy, dz, h.head);
    if (!apply) continue;
    if (h.k === 1) { if (hitEnemy(h.e, w.dmg * dm * (h.head ? w.headMul : 1), dx, dz, w.kb, h.head, hx, hy, hz)) anyKill = true; } else hitFish(h.e, w.dmg * dm, dx, dy, dz, hx, hy, hz); }
  const end = r.end, hx = ex + dx * end, hy = ey + dy * end, hz = ez + dz * end;
  if (r.boss) { anyHit = true; for (let i = 0; i < 6; i++) spawnSpark(hx, hy, hz, rand(-4, 4), rand(0, 4), rand(-4, 4), i % 2 ? RAIL_COL : [1, 0.7, 0.4], 0.35, 0.03);
    if (apply) hitBoss(w.dmg * dm * w.bossMul * (r.boss.head ? w.headMul : 1), hx, hy, hz, r.boss.head); }
  else if (r.wall) { impactFX(hx, hy, hz, r.nx, r.ny, r.nz, true); for (let i = 0; i < 8; i++) spawnSpark(hx + r.nx * 0.03, hy + r.ny * 0.03, hz + r.nz * 0.03, r.nx * rand(2, 5) + rand(-2, 2), r.ny * rand(2, 5) + rand(-1, 2), r.nz * rand(2, 5) + rand(-2, 2), RAIL_COL, 0.4, 0.025);
    addLight(hx + r.nx * 0.3, hy + r.ny * 0.3, hz + r.nz * 0.3, RAIL_COL[0], RAIL_COL[1], RAIL_COL[2], 2.5, 4, 0.25); }
  addBeam(_mw[0], _mw[1], _mw[2], hx, hy, hz, RAIL_COL, 1, true);
  if (apply) { if (anyHit) { S.hitT = 0.12; if (!anyKill) AUDIO.hit(false); } if (anyKill) S.killT = 0.18; }
  WP.recoil = Math.min(1.6, WP.recoil + w.recoil); addTrauma(w.shake);
  addLight(_mw[0] + CB.fx * 0.4, _mw[1] + CB.fy * 0.4, _mw[2] + CB.fz * 0.4, RAIL_COL[0], RAIL_COL[1], RAIL_COL[2], w.light * rand(0.9, 1.1), w.range, 0.12, true);
  WP.flashes.push({ t: 0.07, max: 0.07, rot: Math.random() * TAU, s: 0.34 * rand(0.9, 1.15) });
  for (let i = 0; i < 8; i++) spawnSpark(_mw[0], _mw[1], _mw[2], CB.fx * rand(2, 7) + rand(-1.5, 1.5), CB.fy * rand(2, 7) + rand(-0.5, 1.5), CB.fz * rand(2, 7) + rand(-1.5, 1.5), RAIL_COL, 0.18, 0.022);
  AUDIO.railFire(); S.shotsFired++;
}
function railFireSP(w) { camBasis(CB); railShot(w, P.x, P.cy + P.eyeCur, P.z, CB.fx, CB.fy, CB.fz, true); P.pitch = clamp(P.pitch + 0.012, -1.5, 1.5); }
// co-op: same direction as the server (deterministic pelletDirs with spread 0), visuals only
function railFxCoop(w, c) {
  pelletDirs(c.yaw, c.pitch, 2, 0, 0, DIRS_C); railShot(w, P.x, P.y + (P.slideT > 0 ? 0.86 : 1.62), P.z, DIRS_C[0], DIRS_C[1], DIRS_C[2], false); CR.kick += 0.012;
}
// ---------- BAZOOKA ----------
function rocketFireSP() { rocketLaunch(null); }
function rocketLaunch(c) {
  const w = WEAPONS[3], g = rocketNew(P.x, c ? P.y + (P.slideT > 0 ? 0.86 : 1.62) : P.cy + P.eyeCur, P.z, c ? c.yaw : P.yaw, c ? c.pitch : P.pitch);
  if (c) { g.id = 0; g.p = NET.id; g.s = c.s; } S.rockets.push(g);
  WP.lastShot = S.time; WP.shots++; S.shotsFired++; WP.recoil = Math.min(1.6, WP.recoil + w.recoil); addTrauma(w.shake);
  if (c) CR.kick += 0.02; else P.pitch = clamp(P.pitch + 0.02, -1.5, 1.5);
  muzzleWorld(_mw); addLight(_mw[0], _mw[1], _mw[2], 1, 0.5, 0.12, w.light, w.range, 0.12, true);
  WP.flashes.push({ t: 0.08, max: 0.08, rot: Math.random() * TAU, s: 0.32 }); AUDIO.rocketFire();
}
function updateRockets(dt) {
  if (!S.L || (NET.run && CR.cassRw)) return; // КАССЕТНИК rewind: positions come from the server
  for (let i = S.rockets.length - 1; i >= 0; i--) {
    const g = S.rockets[i];
    if (g.stopped) g.t += dt;
    else if (rocketStep(g, dt, S.L, EN, S.boss, S.L.ti === 6 ? S.sharks : null)) {
      if (!NET.run) { S.rockets.splice(i, 1); rocketBlastSP(g); continue; }
      g.stopped = true; // co-op damage and explosion FX wait for the authoritative rx event
    }
    if (NET.run && g.t > WEAPONS[3].life + 1.5) { S.rockets.splice(i, 1); continue; }
    if (!g.stopped) spawnSpark(g.x, g.y, g.z, -g.vx * 0.1, -g.vy * 0.1, -g.vz * 0.1, [1, 0.45, 0.08], 0.25, 0.06);
  }
}
function rocketBlastSP(g) {
  const w = WEAPONS[3], L = S.L, dm = upMul(UPG, "dmg") * sodaMul(WP, "dmg"); let hit = false, kill = false;
  for (const e of EN.slice()) { if (e.dead) continue; const y = e.y + KINDS[e.kind].h * 0.5, dmg = rocketDamage(L, g, e.x, y, e.z, 0.35, e) * dm; if (!dmg) continue;
    const d = Math.hypot(e.x - g.x, e.z - g.z) || 1; hit = true;
    if (hitEnemy(e, dmg, (e.x - g.x) / d, (e.z - g.z) / d, w.kb, false, e.x, y, e.z, true)) kill = true; }
  const b = S.boss; let best = null, dmg = 0;
  if (b && !b.gone && b.state !== "descend" && b.state !== "dying") { for (const sp of b.sph) { const n = rocketDamage(L, g, sp.x, sp.y, sp.z, sp.r, b); if (n > dmg) { dmg = n; best = sp; } }
    if (best) { hit = true; hitBoss(dmg * dm * w.bossMul, best.x, best.y, best.z, false); } }
  if (L.ti === 6) for (const s of S.sharks.slice()) { if (s.dead) continue; const n = rocketDamage(L, g, s.x, s.y, s.z, 0.8, s); if (!n) continue;
    const d = Math.hypot(s.x - g.x, s.y - g.y, s.z - g.z) || 1; hit = true; hitFish(s, n * dm, (s.x - g.x) / d, (s.y - g.y) / d, (s.z - g.z) / d, s.x, s.y, s.z); }
  if (hit) { S.hitT = 0.12; if (!kill) AUDIO.hit(false); } if (kill) S.killT = 0.18;
  coopExplodeFx(g.x, g.y, g.z);
}
// sol's rocket tracer: a short beam tail along the velocity + an orange spark
function drawRockets() {
  for (const g of S.rockets) { if (g.stopped) continue;
    beamMatrix(_pm, g.x, g.y, g.z, g.x - g.vx * 0.018, g.y - g.vy * 0.018, g.z - g.vz * 0.018, 0.12, 0.12);
    R.cube.push(_pm, 0.3, 0.38, 0.15, 0, 0.4, 0.4, 0.4, T.gunmetal);
  }
}
// ---------- STATIC GRENADE ----------
function grenThrowSP() { S.grens.push(grenNew(P.x, P.cy + P.eyeCur, P.z, P.yaw, P.pitch)); AUDIO.grenThrow(); WP.recoil = Math.min(1.6, WP.recoil + 0.2); }
// co-op prediction: the grenade leaves at once; the server's "gn" event attaches its id (matched by the throw counter g)
function coopGrenPred(w) {
  const c = CR.curCmd, g = grenNew(P.x, P.y + (P.slideT > 0 ? 0.86 : 1.62), P.z, c ? c.yaw : P.yaw, c ? c.pitch : P.pitch);
  g.p = NET.id; g.g = w.gn; g.id = 0; S.grens.push(g); AUDIO.grenThrow(); WP.recoil = Math.min(1.6, WP.recoil + 0.2);
}
function updateGrens(dt) {
  const G = BALANCE.grenade, list = S.grens; if (!list || !S.L || (NET.run && CR.cassRw)) return;
  for (let i = list.length - 1; i >= 0; i--) {
    const g = list[i], sp = Math.abs(g.vx) + Math.abs(g.vy) + Math.abs(g.vz);
    if (grenStep(g, dt, S.L) && sp > 2.5) AUDIO.grenBounce(g.x, g.z);
    if (Math.random() < dt * 18) spawnSpark(g.x, g.y + 0.05, g.z, rand(-1, 1), rand(0.5, 2), rand(-1, 1), RAIL_COL, 0.2, 0.015);
    if (!NET.run) { if (g.t >= G.fuse) { list.splice(i, 1); grenBlastSP(g); } }
    else if (g.t > G.fuse + 1.5) list.splice(i, 1); // co-op: the server's "gx" never came (lost / cancelled)
  }
}
// solo blast: small damage + slow for regular enemies in radius with line of sight; BONE ARCHON: much less of both
function grenBlastSP(g) {
  const G = BALANCE.grenade, L = S.L, tg = [], dm = upMul(UPG, "dmg") * sodaMul(WP, "dmg");
  for (const e of EN.slice()) {
    if (e.dead) continue; const ex = e.x - g.x, ey = e.y + 1 - g.y, ez = e.z - g.z, d = Math.hypot(ex, ey, ez); if (d > G.radius) continue;
    const dl = d || 1; if (d > 0.4 && rayLevel(L, g.x, g.y, g.z, ex / dl, ey / dl, ez / dl, d) < d - 0.3) continue;
    e.slowT = G.slow; tg.push([e.hx, e.hy - 0.4, e.hz]);
    hitEnemy(e, G.dmg * dm * (1 - (d / G.radius) * 0.5), ex / dl, ez / dl, 0.4, false, e.x, e.y + 1, e.z, true);
  }
  const b = S.boss;
  if (b && !b.gone && b.state !== "descend" && b.state !== "dying") { let md = 1e9, mp = null; for (const sp of b.sph) { const d = Math.hypot(sp.x - g.x, sp.y - g.y, sp.z - g.z) - sp.r; if (d < md) { md = d; mp = sp; } }
    if (mp && md < G.radius) { hitBoss(G.dmg * dm * G.bossMul, mp.x, mp.y, mp.z, false); b.slowT = G.bossSlow; tg.push([mp.x, mp.y, mp.z]); } }
  if (tg.length) { S.hitT = 0.12; AUDIO.hit(false); }
  staticBlastFX(g.x, g.y, g.z, tg);
}
function staticBlastFX(x, y, z, tg) {
  STATICS.push({ x, y, z, t: 0, arcs: tg || [] }); AUDIO.grenBlast(x, z); addLight(x, y + 0.4, z, 0.5, 0.85, 1, 5, 9, 0.4);
  for (let i = 0; i < 28; i++) spawnSpark(x, y + 0.1, z, rand(-7, 7), rand(0, 6), rand(-7, 7), i % 3 ? RAIL_COL : [1, 1, 1], 0.45, 0.025);
  for (let i = 0; i < 9; i++) addPart(x + rand(-0.3, 0.3), y + rand(0, 0.4), z + rand(-0.3, 0.3), rand(-1, 1), rand(0.5, 2), rand(-1, 1), rand(0.25, 0.5), rand(0.2, 0.45), RAIL_COL[0], RAIL_COL[1], RAIL_COL[2], 2.2, 16 | 32 | 4, T.flash);
  for (const p of tg || []) for (let i = 0; i < 4; i++) spawnSpark(p[0], p[1], p[2], rand(-2, 2), rand(0, 3), rand(-2, 2), RAIL_COL, 0.4, 0.02);
  addTrauma(clamp(0.35 - Math.hypot(x - P.x, z - P.z) * 0.03, 0.04, 0.35));
}
function drawStatics() {
  const B = R.add, rad = BALANCE.grenade.radius;
  for (const s of STATICS) {
    const k = s.t / 0.5, r0 = rad * Math.min(1, 0.15 + k * 1.7), a = 1 - k, n = 22, y = s.y + 0.08;
    for (let i = 0; i < n; i++) { const a0 = (i / n) * TAU + s.t * 2, a1 = ((i + 0.8) / n) * TAU + s.t * 2;
      beamMatrix(_pm, s.x + Math.cos(a0) * r0, y, s.z + Math.sin(a0) * r0, s.x + Math.cos(a1) * r0, y + (i % 2 ? 0.06 : -0.03), s.z + Math.sin(a1) * r0, 0.05, 0.05); B.push(_pm, RAIL_COL[0], RAIL_COL[1], RAIL_COL[2], 2.6 * a, 0, 0, 0, T.white); }
    if (s.t < 0.32) for (const p of s.arcs) { let ax = s.x, ay = s.y + 0.15, az = s.z; // jagged arcs, re-randomised every frame (flicker)
      for (let j = 1; j <= 4; j++) { const f = j / 4, jt = j < 4 ? 0.35 : 0, bx = s.x + (p[0] - s.x) * f + rand(-jt, jt), by = s.y + 0.15 + (p[1] - s.y - 0.15) * f + rand(-jt, jt), bz = s.z + (p[2] - s.z) * f + rand(-jt, jt);
        beamMatrix(_pm, ax, ay, az, bx, by, bz, 0.03, 0.03); B.push(_pm, 0.75, 0.97, 1, 3.6 * (1 - s.t / 0.32), 0, 0, 0, T.white); ax = bx; ay = by; az = bz; } }
  }
}
// thrown grenade: dark low-poly puck with a cyan core that blinks faster near the fuse
function drawGrens() {
  const list = S.grens; if (!list || !S.L) return; const fuse = BALANCE.grenade.fuse;
  for (const g of list) {
    probeAt(S.L, g.x, g.z, _probe); m4.fromTY(_pm, g.x, g.y, g.z, g.t * 9); m4.rotX(_pm, g.t * 6); m4.scale(_pm, 0.17, 0.11, 0.17);
    R.cube.push(_pm, 0.16, 0.18, 0.22, 0, _probe[0], _probe[1], _probe[2], T.white);
    const ph = (g.t * (3 + (g.t / fuse) * 12)) % 1, on = ph < 0.5 ? 1 : 0.25;
    m4.fromTY(_pm, g.x, g.y, g.z, g.t * 9); m4.rotX(_pm, g.t * 6); m4.scale(_pm, 0.2, 0.035, 0.2); R.add.push(_pm, RAIL_COL[0], RAIL_COL[1], RAIL_COL[2], 1.6 * on, 0, 0, 0, T.white);
    m4.fromTY(_pm, g.x, g.y + 0.06, g.z, 0); m4.scale(_pm, 0.06, 0.06, 0.06); R.add.push(_pm, 1, 1, 1, 3 * on, 0, 0, 0, T.white);
  }
}
// per-frame (solo + co-op): beams, static rings, rail charge glow, slowed-enemy sparks, coin flash
function itemsFrame(dt) {
  updateBeams(dt); for (let i = STATICS.length - 1; i >= 0; i--) { STATICS[i].t += dt; if (STATICS[i].t >= 0.5) STATICS.splice(i, 1); }
  if (S.coinT > 0) S.coinT -= dt;
  if (WP.cur === 2 && WP.chg > 0 && !P.dead && !S.hideVM && S.mode === "play") { muzzleWorld(_mw); const k = WP.chg;
    addLight(_mw[0], _mw[1], _mw[2], RAIL_COL[0], RAIL_COL[1], RAIL_COL[2], 0.8 + k * 3.2, 3 + k * 2, 0.05, true);
    if (Math.random() < dt * (10 + k * 40)) { const a = Math.random() * TAU, r = rand(0.12, 0.3); addPart(_mw[0] + Math.cos(a) * r, _mw[1] + Math.sin(a) * r, _mw[2], -Math.cos(a) * r * 4, -Math.sin(a) * r * 4, 0, 0.18, 0.018, RAIL_COL[0], RAIL_COL[1], RAIL_COL[2], 3, 32); } }
  for (const e of EN) if (e.slowT > 0) { if (NET.run) e.slowT -= dt; if (Math.random() < dt * 9) spawnSpark(e.x + rand(-0.3, 0.3), e.y + rand(0.3, KINDS[e.kind].h), e.z + rand(-0.3, 0.3), rand(-1, 1), rand(0, 1.5), rand(-1, 1), RAIL_COL, 0.25, 0.018); }
  const b = S.boss; if (NET.run && b && b.slowT > 0) b.slowT -= dt;
}
// ---------- coins (solo; co-op coins are counted by the server and arrive in snapshots) ----------
// run-only balance S.coins (never saved). Kill coins are silent (counter blink), the rest is announced in the feed.
const COIN_TXT = { t: LOC.coins.tape, z: LOC.coins.zone, b: LOC.coins.boss };
function coinAdd(n, r) {
  if (NET.run || !(n > 0)) return; S.coins = coinClean(coinsGet() + n); S.runCoins = (S.runCoins || 0) + n; S.coinT = 0.4;
  if (COIN_TXT[r]) { hudFeed("+" + n + " " + LOC.coin + " " + COIN_TXT[r], PAL.yel); AUDIO.ui("coin"); }
}
