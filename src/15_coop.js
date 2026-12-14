// ===== co-op client: prediction + reconciliation, interpolation, server events -> FX (HUD lives in 18_hud.js) =====
// The server is authoritative for everything. This module only predicts the local body/weapon with the
// exact shared netStep() and renders everyone else slightly in the past (interpolation buffers).
const CMD_DT = 1 / NETCFG.cmdHz, STEP_MS = STEP_DUR * 1000, CAM = { ox: 0, oy: 0, oz: 0, ix: 0, iy: 0, iz: 0 };
const SNAP_MS = 1000 / NETCFG.snapHz, SNAP_TICKS = Math.max(1, Math.round(NETCFG.tickHz / NETCFG.snapHz));
const _ages = new Float32Array(32), _seen = new Set();
// zone-kind labels for the SHIFT pips (shop = LOC.shop.next, so the icon check keeps working)
const zLbl = () => ["", LOC.hud.kind.shift, LOC.hud.kind.flood, LOC.hud.kind.surface, LOC.hud.kind.breach, LOC.hud.kind.impact, LOC.shop.next, ""];
const BST = ["descend", "idle", "laser", "volley", "summon", "slam", "dying", "fight"];
const DIRS_C = new Float32Array(64), _cq = [0, 0, 0, 0], IP = { a: null, b: null, f: 0 };
const CR = { seq: 0 };
function crReset() {
  Object.assign(CR, { t0: 0, loop: 0, salt: 0, cmdQ: [], outQ: [], outS: 0, outVt: 0, acc: 0, lastSend: 0, hb: 0, curCmd: null, kick: 0, err: 0,
    downed: false, dead: false, spec: false, bleed: 0, tp: -1, ms: [0, 0, 0, 0, 0, 0, 0, 0, 0], rv: 0, ru: [0, 0], sf: [0, 0], ts: 0, ne: 0, tb: null, myPl: null,
    rp: new Map(), em: new Map(), fb: new Map(), rings: [], pend: null, nextL: null, bseq: null, results: null, defeat: null, votes: new Set(), kills: new Map(),
    pings: [], bbuf: [], age: 60, snapN: 0, specId: 0, pingCd: 0, laserSnd: null, laserLt: null, whooshAt: -1, beepN: 0, mPrev: false, ltBar: -1, ltAt: -1, gridT: 0, why: "", swaps: 0, frz: 0, sp: 0, shopN: 0, upPicked: false,
    // smooth playout: monotonic render clock for server entities (rt), adaptive delay (dly), per-snapshot age ring, link stats
    rt: 0, rtOk: false, rtv: 0, dly: NETCFG.interpDelay * 1000, ages: new Float32Array(32), ageN: 0, jit: 0, lastK: -1, gaps: 0, dups: 0, corr: 0, recon: 0,
    // local render interpolation between the last two fixed 60 Hz command steps
    ipx: 0, ipy: 0, ipz: 0 });
}
crReset();
const lerpAng = (a, b, f) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f;
function pinfo(id) { const r = NET.room; return r ? r.pl.find((p) => p.id === id) : null; }
function pcol(id) { const p = pinfo(id); return PCOLORS[p ? p.c : 0] || PCOLORS[0]; }
function pname(id) { const p = pinfo(id); return p ? p.n : "P" + id; }
function rushOn() { return sNow() < CR.ru[1]; }
// a DOWNED teammate within revive range: E means "revive" there (no shop / cassette action)
function reviveNear() { if (!NET.run) return false; for (const r of CR.rp.values()) if ((r.fl & 4) && !(r.fl & 32) && Math.hypot(r.x - P.x, r.z - P.z) < BALANCE.reviveRadius) return true; return false; }
// interpolation: keep one sample at/before rt; returns IP {a,b,f}; f may exceed 1 by up to maxExtra ms (extrapolation)
function interp(buf, rt, maxExtra) {
  if (!buf.length) return null;
  while (buf.length > 2 && buf[1].t <= rt) buf.shift();
  const a = buf[0], b = buf[1];
  if (!b || rt <= a.t) { IP.a = a; IP.b = a; IP.f = 0; return IP; }
  const span = b.t - a.t || 1; let f = (rt - a.t) / span;
  f = Math.min(f, 1 + (maxExtra || 0) / span); if (b.snap) f = f >= 1 ? 1 : 0;
  IP.a = a; IP.b = b; IP.f = f; return IP;
}
// remote players: interpolate on the server's applied-command counter (uniform 1/60 s of motion per command),
// so bursty command delivery (network jitter, server budget) never shows up as speed changes
function interpC(buf, pc) {
  if (!buf.length) return null;
  while (buf.length > 2 && buf[1].c <= pc) buf.shift();
  const a = buf[0], b = buf[1];
  if (!b || pc <= a.c) { IP.a = a; IP.b = a; IP.f = 0; return IP; }
  let f = (pc - a.c) / (b.c - a.c || 1); f = Math.min(1, f); if (b.snap) f = f >= 1 ? 1 : 0;
  IP.a = a; IP.b = b; IP.f = f; return IP;
}
function ipReset() { CR.ipx = P.x; CR.ipy = P.y; CR.ipz = P.z; CAM.ix = CAM.iy = CAM.iz = 0; }
// ---------- zones ----------
function zkey(z) { return z.ti + ":" + z.seed + ":" + JSON.stringify(z.keeps); }
function coopBuildLevel(z) {
  const L = buildLevel(z.ti, { seed: z.seed, keeps: z.keeps.map((k) => ({ x: k[0], z: k[1] })), storm: z.ti === 7, open: !!z.o });
  L.netKey = zkey(z); L.expectH = z.h; L.hashOk = gridHash(L) === z.h; return L;
}
function coopUseLevel(L, quiet, o) {
  applyLevel(L, Object.assign({ quiet }, o)); if (L.ti === 6) S.sharks = [];
  if (!L.hashOk) { console.warn("[coop] zone grid hash mismatch -> requesting authoritative grid"); CR.gridT = 0; }
}
function coopGrid(m) {
  const L = S.L; if (!L || m.ti !== L.ti || m.h !== L.expectH) return;
  const d = m.d, a = L.topH; let i = 0; for (let k = 0; k < d.length; k += 2) { const v = d[k] / 50; for (let j = 0; j < d[k + 1] && i < a.length; j++) a[i++] = v; }
  L.hashOk = true;
}
function coopSwap() {
  const pz = CR.pend, L = CR.nextL; CR.pend = null; CR.nextL = null; CR.swaps++; const k = pz.k; TAPE.on = false;
  if (k === "storm") { S.lightsOut = 0; CR.bseq = null; }
  if (k === "shop") { // LEVEL SHOP: the server removes every enemy / projectile / pickup and lines the team up at the entrance
    for (const e of EN) e.dead = true; EN.length = 0; CR.em.clear(); S.picks = []; S.grens = []; CR.fb.clear(); CR.frz = 0; S.banner = null; S.warn = null;
    CR.sp = [pz.at, pz.at + BALANCE.shop.steps]; }
  coopUseLevel(L, k === "storm" || k === "flood" || k === "shop", { at: pz.at, tape: k === "tape" });
  if (k === "tape") { CR.fb.clear(); CR.rings.length = 0; cassWorldFx(); } // КАССЕТНИК tape world (the server cleared them too) // music: crossfade starts on the swap step (same on every client)
  if (k === "shop") { const pl = NET.room ? NET.room.pl : [], i = Math.max(0, pl.findIndex((q) => q.id === NET.id)), sp = shopSpawnPos(i, Math.max(1, pl.length));
    if (!CR.dead && !CR.spec) Object.assign(P, { x: sp.x, z: sp.z, y: 0, vx: 0, vy: 0, vz: 0, slideT: 0 }); P.yaw = 0; P.pitch = 0; CR.cmdQ.length = 0; CR.shopN++; shopEnterFx(CR.shopN); }
  if (k === "shopx") { CR.sp = 0; shopExitFx(); }
  relocateBody(S.L, P); P.cy = P.y; CAM.ox = CAM.oy = CAM.oz = 0; ipReset();
  for (const r of CR.rp.values()) { const l = r.buf[r.buf.length - 1]; if (l) l.snap = true; r.pc = -1; }
  CR.fb.clear(); CR.rings.length = 0; S.fbs.length = 0; S.rings.length = 0;
  S.picks = S.picks.filter((p) => cellH(S.L, Math.floor(p.x), Math.floor(p.z)) < 0.5);
  if (k === "flood") { S.floodY = 0; if (S.wave) S.wave.phase = 1; S.flash = 0.6; S.flashCol = [0.7, 1, 1]; S.banner = { t: 0, a: themeName(S.L.th), b: LOC.game.tideSub, pri: 45 }; }
  else if (k === "surface") { S.wave = null; S.flood = 0; S.flashCol = [0.85, 1, 1]; AUDIO.whoosh(); }
  if (k === "shift" || k === "surface" || k === "shopx") AUDIO.sting("shift");
  else if (k === "storm") { spawnDebris(130, 12, 3, 10); S.flash = 1; S.flashCol = [1, 0.9, 0.75]; addTrauma(1); AUDIO.crash(1.3); AUDIO.thunder(); S.banner = { t: 0, a: LOC.game.levelZero, b: LOC.game.breachSub, pri: 45 }; S.gPulse = 1; }
}
// ---------- keyframe (run start / restart / join / resume) ----------
function coopKeyframe(m) {
  coopLaserOff(S.boss);
  if (CR.nextL) freeLevel(CR.nextL);
  const prevYaw = P.yaw, resume = m.why === "resume" && NET.run;
  crReset(); tapeReset(); NET.run = true; CR.why = m.why; CR.cassRw = false; cassSndOff();
  EN.length = 0; clearFX();
  Object.assign(S, { score: 0, kills: 0, combo: 0, comboT: 0, maxCombo: 0, time: m.time || 0, loop: m.loop, picks: [], fbs: [], rings: [], pops: [], hurtDirs: [], boss: null, bossSeq: null, wave: null, bossLight: null,
    trauma: 0, flash: 0, hurt: 0, flood: 0, floodY: 0, slowT: 0, timeScale: 1, deadT: 0, banner: null, warn: null, lightsOut: 0, gPulse: 0, glitch: 0, god: false, noSpawn: false, hideVM: false, sharks: [] });
  S.trans.length = 0; S.trans.push(S.muzzle);
  CR.t0 = m.t0; CR.loop = m.loop; CR.salt = m.salt; CAM.ox = CAM.oy = CAM.oz = 0; f11Arm("run");
  const z = m.zone, L = S.L && S.L.netKey === zkey(z) ? S.L : coopBuildLevel(z);
  const mine = (m.pl || []).find((a) => a[0] === NET.id);
  resetPlayer(28, 28, resume ? prevYaw : mine ? mine[4] / 1000 : 0); WP.flashes.length = 0; WP.recoil = 0;
  coopApplyMe(m.me, m.w); P.cy = P.y; CR.tp = m.me ? m.me[17] : -1; ipReset();
  coopUseLevel(L, true, { instant: true }); S.pal = S.palT.map((c) => c.slice());
  if (m.ms) CR.ms = m.ms; if (m.ru) CR.ru = m.ru; if (m.sf) CR.sf = m.sf;
  for (const a of m.pl || []) coopPl(a, m.st);
  for (const a of m.en || []) coopEnemyNew(a[0], a[6] | 0, a[1] / 100, a[2] / 100, a[3] / 100, a[4] / 100, a[5], m.st, false);
  if (m.b) { coopBossSpawn(m.b[11], true, m.b[20] === 1 ? "cassette" : "archon"); S.boss.max = m.bmax || m.b[12]; coopBossSnap(m.b, m.st); }
  for (const k of m.picks || []) S.picks.push({ id: k[0], x: k[1] / 100, y: k[2] / 100, z: k[3] / 100, t: 1, vy: 0 });
  for (const f of m.fbs || []) CR.fb.set(f[0], { x: f[1] / 100, y: f[2] / 100, z: f[3] / 100, vx: f[4] / 100, vy: f[5] / 100, vz: f[6] / 100, t0: m.st, o: { x: 0, y: 0, z: 0, t: 0 } });
  for (const r of m.rings || []) CR.rings.push({ x: r[0] / 100, z: r[1] / 100, r0: r[2] / 100, s: r[3] / 100, mx: r[4], t0: m.st, o: { x: 0, z: 0, r: 0, max: 1 } });
  const pz = m.pend; if (pz) { CR.pend = { ti: pz.ti, at: pz.at, k: pz.k }; if (pz.sent) CR.nextL = coopBuildLevel({ ti: pz.ti, seed: pz.seed, keeps: pz.keeps, h: pz.h, o: pz.k === "tape" }); }
  if (m.wave && m.wave.phase >= 0) S.wave = { phase: m.wave.phase, start: m.wave.start, yaw: waveYawFor(m.wave.start), floodT: -1, end: m.wave.end, p: 0 };
  if (m.bseq && m.bseq.phase === 0) CR.bseq = { warnAt: m.bseq.warnAt, at: m.bseq.at, warned: false };
  if (m.results) { CR.results = Object.assign({ loop: m.loop }, m.results); AUDIO.setZone("victory", 0, true); }
  if (m.defeat) CR.defeat = Object.assign({ loop: m.loop }, m.defeat);
  TAPE.on = false; if (m.tape) tapeSet(m.tape[0], m.tape[1] / 100, m.tape[2] / 100, m.tape[3] / 100); CR.frz = m.frz || 0;
  for (const g of m.gr || []) S.grens.push({ id: g[0], p: g[1], g: g[2], x: g[3] / 100, y: g[4] / 100, z: g[5] / 100, vx: g[6] / 100, vy: g[7] / 100, vz: g[8] / 100, t: g[9] / 1000, b: 0 });
  for (const g of m.rk || []) S.rockets.push({ id: g[0], p: g[1], s: g[2], x: g[3] / 100, y: g[4] / 100, z: g[5] / 100, vx: g[6] / 100, vy: g[7] / 100, vz: g[8] / 100, t: g[9] / 1000 });
  CR.sp = m.sp ? [m.sp[0], m.sp[1]] : 0; CR.shopN = m.sp ? m.sp[2] | 0 : 0; CR.sy = m.sp && m.sp.length > 4 ? m.sp[3] : -1; CR.ds = m.sp && m.sp.length > 4 ? m.sp[4] : -1; S.coins = coinClean(m.cn || 0); railChargeSnd(false); SHOP.aim = null;
  if (CR.sp && !resume) shopEnterFx(CR.shopN); // joined / restarted straight into LEVEL SHOP
  const sub = UI.scr === "settings" || UI.scr === "controls" || UI.scr === "net";
  if (sub) { S.mode = "pause"; if (UI.scr !== "net") UI.back[UI.scr] = "pause"; } else if (S.mode !== "pause") { S.mode = "play"; uiGo(null); }
  if (!IN.locked && S.mode === "play") lockPointer();
  AUDIO.init(); applyVolumes(); AUDIO.stopMusic(); AUDIO.rush = false;
  const n = NET.room ? NET.room.pl.filter((p) => !p.sp).length : 1;
  if (!resume && !CR.sp) S.banner = { t: 0, a: m.why === "restart" ? LOC.game.replay : CR.spec ? LOC.game.spectate : LOC.hud.cycle(m.loop + 1), b: CR.spec ? LOC.game.enterNext : LOC.game.coopPlayers(n), pri: 45 };
  if (m.defeat && !CR.upPicked) { CR.upPicked = true; upOpen(); } // reconnect / join during the defeat screen: offer the progression pick
}
function coopEndRun() {
  coopLaserOff(S.boss); CR.cassRw = false;
  NET.run = false; tapeReset(); CR.frz = 0; CR.sp = 0; railChargeSnd(false); clearItemsFX(); coinsReset(); wClearItems(WP); SHOP.aim = null; SHOP.wasIn = false; // run-only coins / items
  if (CR.nextL) { freeLevel(CR.nextL); CR.nextL = null; }
  EN.length = 0; CR.rp.clear(); CR.em.clear(); CR.fb.clear(); CR.pings.length = 0;
  Object.assign(S, { boss: null, bossSeq: null, wave: null, flood: 0, floodY: 0, lightsOut: 0, picks: [], fbs: [], rings: [], pops: [], banner: null, warn: null, hideVM: false, hurt: 0, glitch: 0 });
  CAM.ox = CAM.oy = CAM.oz = 0; CAM.ix = CAM.iy = CAM.iz = 0; AUDIO.rush = false; if (AUDIO.ctx) { AUDIO.stopMusic(); AUDIO.setUnderwater(false); }
  resetPlayer(28, 28, 0); S.mode = "menu";
}
// ---------- snapshots / reconciliation ----------
function coopApplyMe(me, w) {
  if (w) { WP.cur = w[0]; WP.next = w[1]; WP.sw = w[2]; WP.cd = w[3]; WP.mags[0] = w[4]; WP.mags[1] = w[5]; WP.rel = w[6]; WP.relDur = w[7]; WP.heat = w[8];
    if (w.length > 9) { WP.mags[2] = w[9]; WP.own[2] = w[10]; WP.chg = w[11]; WP.gren = w[12]; WP.gcd = w[13]; WP.prev = w[14]; WP.gn = w[15]; }
    if (w.length > 16) { WP.rres = w[16]; WP.water = w[17]; WP.armor = w[18]; WP.take = w[19]; }
    if (w.length > 20) { WP.mags[3] = w[20]; WP.own[3] = w[21]; if (w.length > 22) WP.rres3 = w[22]; }
    if (w.length > 24) { WP.own[1] = w[23]; WP.sres = w[24]; } if (w.length > 26) { WP.soda = w[25]; WP.sodaZ = w[26]; } if (w.length > 29) { WP.own[4] = w[27]; WP.mags[4] = w[28]; WP.ares = w[29]; } } // BAZOOKA ammo / owned / reserve (server-owned shop item)
  if (!me) { CR.spec = true; CR.downed = false; CR.dead = false; return false; }
  const fl = me[15]; CR.downed = !!(fl & 1); CR.dead = !!(fl & 2); CR.spec = !!(fl & 4); CR.bleed = me[16]; P.hp = me[13]; P.inv = me[14]; P.dead = false;
  if (CR.dead || CR.spec) return false;
  P.x = me[0]; P.y = me[1]; P.z = me[2]; P.vx = me[3]; P.vy = me[4]; P.vz = me[5]; P.ground = !!me[6]; P.coyote = me[7]; P.jbuf = me[8]; P.slideT = me[9]; P.slideCd = me[10]; P.sbuf = me[11]; P.airT = me[12];
  return true;
}
function coopReconcile(m) {
  const wasOut = CR.dead || CR.spec, tp = m.me ? m.me[17] : CR.tp, tpCh = tp !== CR.tp; CR.tp = tp;
  while (CR.cmdQ.length && CR.cmdQ[0].s <= m.ack) CR.cmdQ.shift();
  const ox = P.x, oy = P.y, oz = P.z;
  if (!coopApplyMe(m.me, m.w)) { CR.cmdQ.length = 0; return; }
  if (CR.defeat || CR.cassRw) CR.cmdQ.length = 0; // КАССЕТНИК rewind: the server moves the body, nothing to replay
  const yaw = P.yaw, pitch = P.pitch;
  for (const c of CR.cmdQ) { P.yaw = c.yaw; P.pitch = c.pitch; netStep(P, WP, c.b, CMD_DT, S.L, c.mods, null); }
  P.yaw = yaw; P.pitch = pitch;
  const ex = ox - P.x, ey = oy - P.y, ez = oz - P.z, e2 = ex * ex + ey * ey + ez * ez; CR.err = Math.sqrt(e2); CR.recon++; if (CR.err > 0.02) CR.corr++;
  // the visual error is absorbed by a decaying camera offset; the interpolation segment moves with the corrected body
  if (tpCh || wasOut || e2 > 9) { CAM.ox = CAM.oy = CAM.oz = 0; P.cy = P.y; ipReset(); } else { CAM.ox += ex; CAM.oy += ey; CAM.oz += ez; CR.ipx -= ex; CR.ipy -= ey; CR.ipz -= ez; }
}
function coopPl(a, st) {
  const id = a[0]; if (id === NET.id) { CR.myPl = a; return; }
  let r = CR.rp.get(id); if (!r) { r = { id, buf: [], x: a[1] / 100, y: a[2] / 100, z: a[3] / 100, yaw: a[4] / 1000, pitch: a[5] / 1000, ph: 0, spd: 0, fl: 0, hp: 100, w: 1, bleed: 0, rvBy: 0, dist: 0, flashT: 0, los: true, losT: 0,
    pc: -1, lag: 8, dcs: new Uint8Array(16), dci: 0 }; CR.rp.set(id, r); }
  r.fl = a[6]; r.hp = a[7]; r.w = a[8]; r.bleed = a[9]; r.rvBy = a[10];
  const c = a[11] | 0, x = a[1] / 100, y = a[2] / 100, z = a[3] / 100, l = r.buf[r.buf.length - 1];
  if (l) {
    if (st <= l.t) return; const jump = Math.hypot(x - l.x, z - l.z) > 4;
    // no new commands applied: the server moved the body itself (respawn, teleport) or the player is idle -> update in place
    if (c <= l.c) { l.x = x; l.y = y; l.z = z; l.yaw = a[4] / 1000; l.pitch = a[5] / 1000; l.t = st; if (jump) { l.snap = true; r.pc = -1; } return; }
    // adaptive playout lag (in commands): worst recent per-snapshot advance + arrival jitter + margin
    r.dcs[r.dci++ & 15] = Math.min(255, c - l.c); let mx = 0; for (let i = 0; i < 16; i++) if (r.dcs[i] > mx) mx = r.dcs[i];
    const tgt = clamp(mx + 1.5 + CR.jit * 0.12, 5, 45); r.lag += (tgt - r.lag) * (tgt > r.lag ? 0.35 : 0.03);
    r.buf.push({ t: st, c, x, y, z, yaw: a[4] / 1000, pitch: a[5] / 1000, snap: jump }); if (r.buf.length > 40) r.buf.shift();
  } else r.buf.push({ t: st, c, x, y, z, yaw: a[4] / 1000, pitch: a[5] / 1000, snap: false });
}
function coopEnemySample(e, st, x, y, z, yaw, state) {
  const l = e.buf[e.buf.length - 1];
  if (l && st <= l.t) { l.x = x; l.y = y; l.z = z; l.yaw = yaw; l.st = state; return; }
  e.buf.push({ t: st, x, y, z, yaw, st: state, snap: l ? Math.hypot(x - l.x, z - l.z) > 3 : false }); if (e.buf.length > 16) e.buf.shift();
}
function coopSnap(m) {
  CR.snapN++; const age = Math.max(0, sNow() - m.st); CR.age += (age - CR.age) * 0.1;
  // link quality: gaps / duplicates from the server tick number, playout delay from recent snapshot ages (p90)
  if (m.k !== undefined) { if (CR.lastK >= 0) { const d = m.k - CR.lastK; if (d <= 0) CR.dups++; else if (d > SNAP_TICKS) CR.gaps += Math.round(d / SNAP_TICKS) - 1; } CR.lastK = Math.max(CR.lastK, m.k); NST.k = m.k; }
  CR.ages[CR.ageN++ & 31] = age; const n = Math.min(CR.ageN, 32), ag = _ages.subarray(0, n); ag.set(CR.ages.subarray(0, n)); ag.sort();
  const p90 = ag[Math.min(n - 1, Math.floor(n * 0.9))], p10 = ag[Math.floor(n * 0.1)]; CR.jit = p90 - p10;
  const dt = clamp(p90 + SNAP_MS + 12, 60, 450); CR.dly += (dt - CR.dly) * (dt > CR.dly ? 0.3 : 0.05);
  _seen.clear();
  for (const a of m.pl) { _seen.add(a[0]); coopPl(a, m.st); }
  for (const id of CR.rp.keys()) if (!_seen.has(id)) CR.rp.delete(id);
  const got = _seen; got.clear();
  for (const a of m.en) { got.add(a[0]); let e = CR.em.get(a[0]); if (!e) e = coopEnemyNew(a[0], a[6] | 0, a[1] / 100, a[2] / 100, a[3] / 100, a[4] / 100, a[5], m.st, false); else coopEnemySample(e, m.st, a[1] / 100, a[2] / 100, a[3] / 100, a[4] / 100, a[5]); }
  for (const e of EN) if (!got.has(e.id)) { const l = e.buf[e.buf.length - 1]; if (l && l.t < m.st) coopEnemySample(e, m.st, l.x, l.y, l.z, l.yaw, l.st); }
  coopBossSnap(m.b, m.st);
  if (m.rw) coopRwLists(m.rw, m.st, true); // rewind: projectiles shown where the server restored them
  CR.ru = m.ru; CR.sf = m.sf; CR.ts = m.ts; CR.ne = m.ne; if (m.tb) CR.tb = m.tb; if (m.ms) CR.ms = m.ms; CR.rv = m.rv;
  if (m.cn !== undefined) S.coins = coinClean(m.cn); if (m.sp !== undefined) { CR.sp = m.sp ? [m.sp[0], m.sp[1]] : 0; if (m.sp && m.sp.length > 4) { CR.shopN = m.sp[2] | 0; CR.sy = m.sp[3]; CR.ds = m.sp[4]; } } // run coins (personal) + LEVEL SHOP window
  coopReconcile(m);
}
function coopPacket(m) {
  if (!NET.run) return;
  if (m.ev) for (const e of m.ev) { try { coopEvent(e, m.st); } catch (er) { console.error("[coop] event", e && e.e, er); } }
  if (m.t === "s") coopSnap(m);
}
// ---------- local commands (fixed 60 Hz step, same physics as the server) ----------
const CR_FX = { slide: MOVEFX.slide, jump: MOVEFX.jump, land: MOVEFX.land,
  reload(cur, dur) { AUDIO.reload(cur, dur); }, swap() { AUDIO.swap(); }, empty() { AUDIO.empty(); }, fire(w, wi) { coopFireFx(wi, w.shotHeat); },
  charge(on) { railChargeSnd(on); }, gren(w) { coopGrenPred(w); }, weaponOut(i) { weaponShatter(i); } };
function coopCmd(held) {
  const b = held | CR.hb; CR.hb = 0;
  const yaw = Math.round(P.yaw * 1e4) / 1e4, pitch = Math.round(clamp(P.pitch, -1.53, 1.53) * 1e4) / 1e4, ru = rushOn();
  const mods = { spd: (ru ? BALANCE.rush.moveSpeed : 1) * upMul(UPG, "spd") * sodaMul(WP, "spd"), rate: (ru ? BALANCE.rush.fireRate : 1) * upMul(UPG, "rate") * sodaMul(WP, "rate"), jump: upMul(UPG, "jump"), crawl: CR.downed, canFire: S.steps >= 0 && !CR.cassRw };
  if (bossSolid(S.boss)) { mods.bx = S.boss.x; mods.bz = S.boss.z; } // solid boss body (the server does the same)
  const c = { s: CR.seq++, b, yaw, pitch, mods };
  if (!CR.dead && !CR.spec && !CR.defeat && !CR.cassRw && S.L) { // КАССЕТНИК rewind: no movement prediction (the server rewinds the body)
    const ly = P.yaw, lp = P.pitch; P.yaw = yaw; P.pitch = pitch; CR.curCmd = c;
    netStep(P, WP, b, CMD_DT, S.L, mods, CR_FX);
    P.yaw = ly; P.pitch = clamp(lp + CR.kick, -1.53, 1.53); CR.kick = 0;
    CR.cmdQ.push(c); if (CR.cmdQ.length > 240) CR.cmdQ.shift();
  }
  if (!CR.outQ.length) { CR.outS = c.s; CR.outVt = CR.rt; } // lag compensation: the server rewinds to what this client renders
  CR.outQ.push([b, yaw, pitch]);
}
function coopFlushCmds() {
  if (!CR.outQ.length) return; const t = performance.now();
  if (t - CR.lastSend < 1000 / NETCFG.sendHz - 2 && CR.outQ.length < NETCFG.maxCmdsPerMsg) return;
  while (CR.outQ.length) { const n = Math.min(NETCFG.maxCmdsPerMsg, CR.outQ.length), c = CR.outQ.splice(0, n); netSend({ t: "c", s: CR.outS, c, vt: Math.round(CR.outVt) }); CR.outS += n; CR.outVt += n * 1000 * CMD_DT; }
  CR.lastSend = t;
}
// ---------- shots (local prediction FX + remote tracers) ----------
function coopFireFx(wi, heat) {
  const w = WEAPONS[wi], c = CR.curCmd; if (w.rail) { railFxCoop(w, c); return; } if (w.rocket) { rocketLaunch(c); return; } WP.lastShot = S.time; WP.shots++;
  const n = pelletDirs(c.yaw, c.pitch, wi, heat, shotSeed(NET.id, c.s, CR.salt), DIRS_C);
  muzzleWorld(_mw); const ex = P.x, ey = P.y + (P.slideT > 0 ? 0.86 : 1.62), ez = P.z, pal = S.pal[0];
  for (let k = 0; k < n; k++) {
    const dx = DIRS_C[k * 3], dy = DIRS_C[k * 3 + 1], dz = DIRS_C[k * 3 + 2], h = traceShot(ex, ey, ez, dx, dy, dz, 90);
    const hx = ex + dx * h.t, hy = ey + dy * h.t, hz = ez + dz * h.t; addTracer(_mw[0], _mw[1], _mw[2], hx, hy, hz, w.tw, k === 0 ? 1 : 0.7);
    if (h.kind === 1 || h.kind === 2) spawnSpark(hx, hy, hz, -dx * 3 + rand(-2, 2), rand(0, 3), -dz * 3 + rand(-2, 2), [1, 1, 1], 0.15, 0.02);
    else if (h.t < 89) impactFX(hx, hy, hz, RAYHIT_SAVE.nx, RAYHIT_SAVE.ny, RAYHIT_SAVE.nz, k === 0 || Math.random() < 0.4);
  }
  WP.recoil = Math.min(1.6, WP.recoil + w.recoil); CR.kick += w.kick || (wi === 1 ? 0.018 : 0.006); addTrauma(w.shake);
  camBasis(CB); addLight(_mw[0] + CB.fx * 0.4, _mw[1] + CB.fy * 0.4, _mw[2] + CB.fz * 0.4, pal[0], pal[1], pal[2], w.light * rand(0.85, 1.15), w.range, 0.065, true);
  WP.flashes.push({ t: 0.05, max: 0.05, rot: Math.random() * TAU, s: (wi === 1 ? 0.3 : wi === 4 ? 0.21 : 0.17) * rand(0.85, 1.2) });
  if (wi === 1) AUDIO.shotgun(); else if (wi === 4) AUDIO.rifle(); else AUDIO.pistol();
  for (let i = 0; i < (wi === 1 ? 6 : 2); i++) spawnSpark(_mw[0], _mw[1], _mw[2], CB.fx * rand(3, 9) + rand(-1, 1), CB.fy * rand(3, 9) + rand(-0.5, 1.5), CB.fz * rand(3, 9) + rand(-1, 1), pal, 0.12, 0.02);
  S.shotsFired++;
}
function coopMuzzle(r, out) { return lookMuzzle(r.x, r.y, r.z, r.yaw, r.pitch, r.w, r.fl & 2, out); }
function coopRemoteShot(e) {
  if (e.p === NET.id) return; const r = CR.rp.get(e.p), col = pcol(e.p), w = WEAPONS[e.w] || WEAPONS[0];
  if (r) { coopMuzzle(r, _cq); r.flashT = 0.06; } else { _cq[0] = e.o[0] / 100; _cq[1] = e.o[1] / 100; _cq[2] = e.o[2] / 100; }
  const d = e.d, n = d.length / 3;
  if (e.w === 2) { // NEON RAIL: one straight beam to where the server stopped it
    if (n) { const hx = d[0] / 100, hy = d[1] / 100, hz = d[2] / 100; addBeam(_cq[0], _cq[1], _cq[2], hx, hy, hz, RAIL_COL, 0.85);
      for (let i = 0; i < 6; i++) spawnSpark(hx, hy, hz, rand(-3, 3), rand(0, 3), rand(-3, 3), i % 2 ? RAIL_COL : col, 0.3, 0.025); }
    addLight(_cq[0], _cq[1], _cq[2], RAIL_COL[0], RAIL_COL[1], RAIL_COL[2], w.light * 0.7, w.range * 0.8, 0.1); AUDIO.remoteShot(2, _cq[0], _cq[2]); return;
  }
  for (let k = 0; k < n; k++) {
    const hx = d[k * 3] / 100, hy = d[k * 3 + 1] / 100, hz = d[k * 3 + 2] / 100, dx = hx - _cq[0], dy = hy - _cq[1], dz = hz - _cq[2], len = Math.hypot(dx, dy, dz); if (len < 0.3) continue;
    TR.push({ ax: _cq[0], ay: _cq[1], az: _cq[2], dx: dx / len, dy: dy / len, dz: dz / len, len, t: 0, w: w.tw, k: k === 0 ? 0.9 : 0.6, c: col, c2: col });
    if (!(e.m & (1 << k)) && len < 85 && (k === 0 || Math.random() < 0.35)) spawnSpark(hx, hy, hz, -dx / len * 3 + rand(-2, 2), rand(0, 3), -dz / len * 3 + rand(-2, 2), col, 0.25, 0.022);
  }
  addLight(_cq[0], _cq[1], _cq[2], col[0], col[1], col[2], w.light * 0.7, w.range * 0.8, 0.06); AUDIO.remoteShot(e.w, _cq[0], _cq[2]);
}
// ---------- enemies ----------
function coopEnemyNew(id, kind, x, y, z, yaw, state, st, fx) {
  let e = CR.em.get(id); if (e) return e;
  e = { id, kind, x, y, z, vx: 0, vz: 0, yaw, hp: 1, state, t: 0, ph: Math.random() * TAU, flash: 0, tw: 0, twA: 0, hx: x, hy: 2, hz: z, dead: false, sw: 0, strike: 0, bob: Math.random() * TAU, scr: rand(2, 6),
    buf: [{ t: st, x, y, z, yaw, st: state, snap: false }] };
  EN.push(e); CR.em.set(id, e); coopEnemyHead(e);
  if (fx && state === 0) for (let i = 0; i < 10; i++) addVoxel(x + rand(-0.4, 0.4), 0.1, z + rand(-0.4, 0.4), rand(-1, 1), rand(3, 7), rand(-1, 1), rand(0.05, 0.12), 0.03, 0.03, 0.04, 0, rand(0.5, 1.2));
  return e;
}
function coopEnemyGone(id) { const e = CR.em.get(id); if (!e) return null; CR.em.delete(id); const i = EN.indexOf(e); if (i >= 0) EN.splice(i, 1); e.dead = true; return e; }
function coopEnemyHead(e) { const k = KINDS[e.kind], s = k.h / 2.15, lean = 0.2 + Math.min(0.35, e.sw * 0.04), fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw); e.hx = e.x + fx * Math.sin(lean) * 0.95 * s; e.hz = e.z + fz * Math.sin(lean) * 0.95 * s; e.hy = e.y + (1.0 + Math.cos(lean) * 0.95) * s; }
function coopEnemies(dt, rt) {
  for (const e of EN) {
    const k = KINDS[e.kind], ip = interp(e.buf, rt, 0); if (!ip) continue; const a = ip.a, b = ip.b, f = ip.f;
    const nx = a.x + (b.x - a.x) * f, ny = a.y + (b.y - a.y) * f, nz = a.z + (b.z - a.z) * f, mv = Math.hypot(nx - e.x, nz - e.z) / Math.max(dt, 1e-3);
    e.sw += (Math.min(mv, 12) - e.sw) * Math.min(1, dt * 10); e.x = nx; e.y = ny; e.z = nz; e.yaw = lerpAng(a.yaw, b.yaw, f);
    const st = f >= 1 ? b.st : a.st;
    if (st !== e.state) { if (st === 5) AUDIO.glitch(e.x, e.z, 0.6); else if (e.state === 5) glitchFx(e.x, e.y, e.z, false); if (st === 2 && e.state !== 4) AUDIO.screech(e.x, e.z, 0.13, e.kind); if (st === 3) { e.strike = 0.15; enemyStrikeFx(e); } e.state = st; e.t = 0; }
    e.t += dt; e.flash = Math.max(0, e.flash - dt); e.strike = Math.max(0, e.strike - dt); e.ph += (e.sw * dt * 2.3) / (k.h / 2.15);
    e.tw -= dt; if (e.tw <= 0) { e.tw = rand(0.4, 2.5); e.twA = Math.random() < 0.4 ? rand(-0.6, 0.6) : 0; }
    e.scr -= dt; if (e.scr <= 0) { e.scr = rand(4, 9); if (Math.random() < 0.5 && Math.hypot(e.x - P.x, e.z - P.z) < 18) AUDIO.growl(e.x, e.z); }
    if (e.kind === 3 && e.state === 1 && e.sw > 0.6) { e.crk = (e.crk || 0) - dt; if (e.crk <= 0) { const dd = Math.hypot(e.x - P.x, e.z - P.z); e.crk = rand(0.45, 0.8); if (dd < 14) AUDIO.creak(e.x, e.z, 1 - dd / 14); } }
    coopEnemyHead(e);
  }
}
function coopKillFx(e, dx, dz) {
  const k = KINDS[e.kind], s = k.h / 2.15, eye = S.L.th.eyes; AUDIO.shatter(e.x, e.z);
  const cnt = Math.round(38 * k.w * s), sy = Math.sin(e.yaw), cy = Math.cos(e.yaw);
  for (let i = 0; i < cnt; i++) {
    const h = Math.random() * k.h, lx = rand(-0.2, 0.2) * k.w * (h > 1 ? 1 : 0.8), lz = rand(-0.1, 0.1), sp = rand(2, 8);
    addVoxel(e.x + lx * cy + lz * sy, e.y + h, e.z - lx * sy + lz * cy, dx * sp + rand(-2.5, 2.5), rand(1, 5.5) + (h > 1.6 ? 1 : 0), dz * sp + rand(-2.5, 2.5), rand(0.06, 0.15) * s, rand(0.015, 0.05), rand(0.015, 0.05), rand(0.02, 0.06), 0, rand(2.5, 4.5));
  }
  for (let i = 0; i < 3; i++) addVoxel(e.hx, e.hy, e.hz, dx * 4 + rand(-2, 2), rand(2, 5), dz * 4 + rand(-2, 2), 0.05, eye[0], eye[1], eye[2], 4, rand(1.5, 2.5), T.white);
  for (let i = 0; i < 8; i++) spawnSpark(e.hx, e.hy - 0.4, e.hz, rand(-4, 4), rand(0, 5), rand(-4, 4), eye, 0.4, 0.025);
  addLight(e.hx, e.hy, e.hz, eye[0], eye[1], eye[2], 2.2, 5, 0.18);
}
function coopShooter(id) { if (id === NET.id) return P; return CR.rp.get(id) || P; }
// ---------- boss ----------
function coopBossSpawn(hp, quiet, kind) {
  coopLaserOff(S.boss); // never orphan a running laser hum
  S.bossKind = kind || "archon";
  if (kind === "cassette") { S.boss = cassNew(hp, 0, 0); CR.bbuf.length = 0; if (!quiet) AUDIO.cassInsert(28, 28);
    if (S.bossLight) { const i = S.trans.indexOf(S.bossLight); if (i >= 0) S.trans.splice(i, 1); }
    S.bossLight = { x: 28, y: 7, z: 28, r: 1, g: 0.3, b: 0.75, i: 2.2, range: 16, life: 1, max: 1, sticky: true }; S.trans.push(S.bossLight); return; }
  S.boss = { x: 28, z: 28, y: 34, yaw: 0, hp, max: hp, state: "descend", st: 0, t: 0, flash: 0, enraged: false, headYaw: 0, headPitch: 0, jaw: 0.5, armL: 0, armR: 0, charge: 0,
    sph: [], eyes: [[0, 0, 0], [0, 0, 0]], mouth: [0, 0, 0], handL: [0, 0, 0], handR: [0, 0, 0], laser: null, dyingT: 0, gone: false, tgt: 0 };
  CR.bbuf.length = 0; if (!quiet) AUDIO.roar(28, 28, 3.2);
  if (S.bossLight) { const i = S.trans.indexOf(S.bossLight); if (i >= 0) S.trans.splice(i, 1); }
  S.bossLight = { x: 28, y: 7, z: 28, r: 1, g: 0.3, b: 0.05, i: 2.5, range: 20, life: 1, max: 1, sticky: true }; S.trans.push(S.bossLight);
}
function coopLaserOff(b) { cassSndOff(); if (CR.laserSnd) try { CR.laserSnd.stop(); } catch (e) {} CR.laserSnd = null; if (CR.laserLt) CR.laserLt.life = 0; CR.laserLt = null; if (b) b.laser = null; }
function coopBossGone() { coopLaserOff(S.boss); if (S.bossLight) { S.bossLight.sticky = false; S.bossLight.life = 0.4; S.bossLight.max = 0.4; } S.bossLight = null; S.boss = null; CR.bbuf.length = 0; CR.cassRw = false; }
function coopBossSnap(b, st) {
  if (!b) { coopBossGone(); return; }
  const kind = b[20] === 1 ? "cassette" : "archon"; if (!S.boss || S.boss.gone || (S.boss.kind || "archon") !== kind) coopBossSpawn(b[11], true, kind);
  CR.cassRw = kind === "cassette" && b[10] === 7 && b[21] === 5; // latest server state (not the delayed display): gates prediction / firing
  const l = CR.bbuf[CR.bbuf.length - 1]; if (l && st <= l.t) l.a = b; else CR.bbuf.push({ t: st, a: b, snap: false }); if (CR.bbuf.length > 20) CR.bbuf.shift();
  S.boss.hp = b[11]; S.boss.max = b[12];
}
function coopBoss(dt, rt) {
  const b = S.boss; if (!b || b.gone) return;
  const ip = interp(CR.bbuf, rt, 0);
  if (b.kind === "cassette") { coopCass(b, dt, ip); return; }
  if (ip) {
    const A = ip.a.a, B = ip.b.a, f = ip.f, L = (i, s) => (A[i] + (B[i] - A[i]) * f) / s, C = f >= 1 ? B : A;
    b.x = L(0, 100); b.y = L(1, 100); b.z = L(2, 100); b.yaw = lerpAng(A[3] / 1000, B[3] / 1000, f); b.headYaw = L(4, 1000); b.headPitch = L(5, 1000); b.jaw = L(6, 1000); b.armL = L(7, 1000); b.armR = L(8, 1000); b.charge = L(9, 1000); b.t = L(18, 1000);
    const ns = BST[C[10]] || "idle"; if (ns !== b.state && !(b.dead && ns !== "dying")) { b.state = ns; b.st = 0; if (ns === "dying") b.dyingT = 0; }
    b.enraged = !!C[13]; b.tgt = C[19];
    // the "bd" event arrives before the delayed interpolation reaches the death: older laser samples must not restart the beam / hum
    if (C[14] && !b.dead && !CR.defeat) {
      const la = A[14] ? A : B, lb = B[14] ? B : A; if (!b.laser) b.laser = { on: false, tx: 0, ty: 0, tz: 0, ends: [[0, 0, 0], [0, 0, 0]] }; const lz = b.laser;
      lz.tx = (la[15] + (lb[15] - la[15]) * f) / 100; lz.ty = (la[16] + (lb[16] - la[16]) * f) / 100; lz.tz = (la[17] + (lb[17] - la[17]) * f) / 100;
      if (C[14] === 2 && !lz.on) { lz.on = true; if (CR.laserSnd) try { CR.laserSnd.stop(); } catch (e) {} CR.laserSnd = AUDIO.laserStart(); addTrauma(0.3); }
    } else if (b.laser) coopLaserOff(b);
  }
  b.st += dt; b.flash = Math.max(0, b.flash - dt); const en = b.enraged;
  poseBoss(0);
  if (b.state === "descend") for (let i = 0; i < 4; i++) addPart(b.x + rand(-2.5, 2.5), b.y + rand(2, 9), b.z + rand(-2, 2), rand(-1, 1), rand(4, 9), rand(-1, 1), rand(0.4, 0.9), rand(0.2, 0.45), 1, rand(0.25, 0.55), 0.05, 2.5, 8 | 16 | 32);
  const nA = (en ? 7 : 4) * (S.L.ti === 7 ? 1 : 0.5);
  for (let i = 0; i < nA * dt * 60; i++) { const a = Math.random() * TAU, rr = rand(0.5, 2.2), y = b.y + rand(3.5, 10); addPart(b.x + Math.cos(a) * rr, y, b.z + Math.sin(a) * rr, rand(-0.5, 0.5), rand(2.5, 6), rand(-0.5, 0.5), rand(0.35, 0.8), rand(0.12, 0.4), 1, rand(0.15, 0.55), 0.03, 2.4, 8 | 16 | 32, T.flash); }
  if (S.bossLight) Object.assign(S.bossLight, { x: b.x, y: b.y + 6.8, z: b.z, i: 2.4 + Math.sin(b.t * 13) * 0.4 + (en ? 1 : 0) });
  const lz = b.laser;
  if (lz && lz.on) {
    addTrauma(0.012);
    for (let i = 0; i < 2; i++) {
      const e = b.eyes[i]; let ddx = lz.tx + (i ? 0.25 : -0.25) - e[0], ddy = lz.ty - e[1], ddz = lz.tz - e[2]; const dl = Math.hypot(ddx, ddy, ddz) || 1; ddx /= dl; ddy /= dl; ddz /= dl;
      const tt = rayLevel(S.L, e[0], e[1], e[2], ddx, ddy, ddz, 90), ex = e[0] + ddx * tt, ey = e[1] + ddy * tt, ez = e[2] + ddz * tt; lz.ends[i][0] = ex; lz.ends[i][1] = ey; lz.ends[i][2] = ez;
      if (Math.random() < 0.7) spawnSpark(ex, ey + 0.05, ez, rand(-4, 4), rand(1, 6), rand(-4, 4), [1, rand(0.2, 0.6), 0.1], 0.45, 0.04);
      if (Math.random() < 0.25) addVoxel(ex, ey + 0.1, ez, rand(-3, 3), rand(2, 5), rand(-3, 3), rand(0.05, 0.1), 0.1, 0.03, 0.02, 1.5, rand(0.6, 1.2), T.white);
    }
    if (!CR.laserLt) CR.laserLt = addLight(0, 0, 0, 1, 0.15, 0.05, 3.2, 7, 99);
    Object.assign(CR.laserLt, { x: lz.ends[0][0], y: lz.ends[0][1] + 0.4, z: lz.ends[0][2], life: 99 });
  }
  if (b.state === "dying") {
    b.dyingT += dt; b.flash = Math.random() < 0.3 ? 0.05 : 0; addTrauma(dt * 0.8);
    if (Math.random() < dt * 14) { const s = pick(b.sph); if (s) { addLight(s.x, s.y, s.z, 1, 0.5, 0.2, 4, 10, 0.2); AUDIO.explode(s.x, s.z, 0.5); for (let i = 0; i < 10; i++) spawnSpark(s.x, s.y, s.z, rand(-8, 8), rand(-2, 9), rand(-8, 8), [1, 0.5, 0.1], 0.6, 0.06); } }
  }
}
// КАССЕТНИК display: everything from the server sample (phase, phase time, attack, aim point); the pose is derived from it
function coopCass(b, dt, ip) {
  if (ip) {
    const A = ip.a.a, B = ip.b.a, f = ip.f, L = (i, s) => (A[i] + (B[i] - A[i]) * f) / s, C = f >= 1 ? B : A;
    b.x = L(0, 100); b.y = L(1, 100); b.z = L(2, 100); b.yaw = lerpAng(A[3] / 1000, B[3] / 1000, f); b.headYaw = L(4, 1000); b.headPitch = L(5, 1000); b.charge = L(9, 1000); b.t = L(18, 1000);
    const ns = BST[C[10]] || "fight"; if (ns !== b.state && !(b.dead && ns !== "dying")) { b.state = ns; b.st = 0; if (ns === "dying") b.dyingT = 0; }
    b.enraged = !!C[13]; b.tgt = C[19]; b.phase = CASS_PH[C[21]] || "hold_normal"; b.pt = A[21] === B[21] ? L(22, 1000) : C[22] / 1000; b.pms = C[23]; b.pend = C[24];
    b.attack = CASS_ATK[C[25]] || ""; b.ast = A[25] === B[25] ? L(26, 1000) : C[26] / 1000; b.attackTarget = C[27];
    const m = b.aim; m.tx = C[28] / 100; m.ty = C[29] / 100; m.tz = C[30] / 100; m.on = !!C[31] && !b.dead && !CR.defeat; b.historyCursor = C[32] / 1000;
  }
  b.st += dt; b.flash = Math.max(0, b.flash - dt); if (b.state === "dying") b.dyingT += dt;
  poseBoss(0);
  cassFrame(b, dt);
}
// rewind lists from the server: frozen while rewinding (snapshot "rw"), live again from the "rwx" event
function coopRwLists(o, t0, frozen) {
  const k = frozen ? 0 : 0.01; CR.fb.clear();
  for (const f of o.fb || []) CR.fb.set(f[0], { x: f[1] / 100, y: f[2] / 100, z: f[3] / 100, vx: f[4] * k, vy: f[5] * k, vz: f[6] * k, t0, o: { x: 0, y: 0, z: 0, t: 0 } });
  CR.rings.length = 0; for (const r of o.rg || []) CR.rings.push({ x: r[0] / 100, z: r[1] / 100, r0: r[2] / 100, s: r[3] * k, mx: r[4], t0, o: { x: 0, z: 0, r: 0, max: 1 } });
  S.grens.length = 0; for (const g of o.gr || []) S.grens.push({ id: g[0], p: g[1], g: g[2], x: g[3] / 100, y: g[4] / 100, z: g[5] / 100, vx: g[6] * k, vy: g[7] * k, vz: g[8] * k, t: g[9] / 1000, b: 0 });
  S.rockets.length = 0; for (const g of o.rk || []) S.rockets.push({ id: g[0], p: g[1], s: g[2], x: g[3] / 100, y: g[4] / 100, z: g[5] / 100, vx: g[6] * k, vy: g[7] * k, vz: g[8] * k, t: g[9] / 1000 });
}
function coopShatter(pts) {
  const b = S.boss; if (!b || b.gone) return; coopLaserOff(b); poseBoss(2); b.gone = true; S.flash = 1; S.flashCol = [1, 0.95, 0.9]; addTrauma(1); AUDIO.crash(1.2); AUDIO.explode(b.x, b.z, 1.2);
  for (let i = 0; i < 120; i++) addPart(b.x + rand(-2, 2), b.y + rand(2, 10), b.z + rand(-2, 2), rand(-10, 10), rand(-3, 12), rand(-10, 10), rand(0.5, 1.4), rand(0.2, 0.6), 1, rand(0.2, 0.6), 0.05, 3, 16 | 32 | 4, T.flash);
  S.pops.push({ x: b.x, y: b.y + 8, z: b.z, txt: "BOSS +" + pts, t: 2.5, big: true });
  if (S.bossLight) { S.bossLight.sticky = false; S.bossLight.life = 0.5; S.bossLight.max = 0.5; S.bossLight.i = 8; } S.bossLight = null;
  CR.fb.clear(); S.fbs.length = 0; S.bossKills++;
}
function coopExplodeFx(x, y, z) {
  AUDIO.explode(x, z, 0.8); addLight(x, y + 0.3, z, 1, 0.45, 0.1, 5, 10, 0.3); addTrauma(clamp(0.6 - Math.hypot(x - P.x, z - P.z) * 0.03, 0.1, 0.6));
  for (let i = 0; i < 22; i++) spawnSpark(x, y, z, rand(-7, 7), rand(0, 9), rand(-7, 7), [1, rand(0.3, 0.7), 0.1], 0.6, 0.05);
  for (let i = 0; i < 10; i++) addPart(x + rand(-0.5, 0.5), y + rand(0, 0.6), z + rand(-0.5, 0.5), rand(-1.5, 1.5), rand(1, 3), rand(-1.5, 1.5), rand(0.3, 0.6), rand(0.4, 0.9), 1, rand(0.25, 0.5), 0.05, 2.5, 16 | 32 | 4, T.flash);
  for (let i = 0; i < 12; i++) addVoxel(x, y + 0.2, z, rand(-6, 6), rand(2, 8), rand(-6, 6), rand(0.06, 0.16), 0.05, 0.03, 0.02, 0, rand(1.5, 3));
}
// projectiles are drawn "ahead" (server time + one-way latency) so dodging matches the predicted local body
function coopProjectiles(dt, ft) {
  S.fbs.length = 0; const L = S.L;
  for (const [id, f] of CR.fb) {
    const tt = Math.max(0, (ft - f.t0) / 1000); if (tt > 6.5) { CR.fb.delete(id); continue; }
    const o = f.o; o.x = f.x + f.vx * tt; o.y = f.y + f.vy * tt; o.z = f.z + f.vz * tt; o.t = tt;
    if (o.y < 0.15 || cellH(L, Math.floor(o.x), Math.floor(o.z)) > o.y || (L.hasCeil && o.y > L.ceilH)) continue;
    S.fbs.push(o); if (Math.random() < 0.9) addPart(o.x, o.y, o.z, rand(-0.6, 0.6), rand(-0.2, 1.2), rand(-0.6, 0.6), rand(0.2, 0.4), rand(0.18, 0.35), 1, rand(0.2, 0.5), 0.03, 2.4, 16 | 32, T.flash);
  }
  S.rings.length = 0;
  for (let i = CR.rings.length - 1; i >= 0; i--) { const r = CR.rings[i], rr = r.r0 + r.s * Math.max(0, (ft - r.t0) / 1000); if (rr > r.mx) { CR.rings.splice(i, 1); continue; } const o = r.o; o.x = r.x; o.z = r.z; o.r = rr; o.max = r.mx; S.rings.push(o); }
}
function coopPicks(dt) {
  for (const p of S.picks) pickMotionStep(p, dt);
}
function coopReviveFx(x, y, z, col) {
  for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU; spawnSpark(x + Math.cos(a) * 0.6, y + 0.3, z + Math.sin(a) * 0.6, Math.cos(a) * 2, rand(3, 7), Math.sin(a) * 2, i % 2 ? [0.4, 1, 0.6] : col, 0.7, 0.03); }
  for (let i = 0; i < 14; i++) addPart(x + rand(-0.4, 0.4), y + rand(0, 1.6), z + rand(-0.4, 0.4), 0, rand(1, 3), 0, rand(0.5, 0.9), rand(0.1, 0.25), 0.4, 1, 0.6, 2.5, 16 | 32, T.flash);
  addLight(x, y + 1, z, 0.4, 1, 0.6, 4, 8, 0.6);
}
// ---------- reliable server events ----------
function coopEvent(e, st) {
  const me = e.p === NET.id;
  switch (e.e) {
    case "zh": if (CR.nextL) freeLevel(CR.nextL); CR.pend = null; CR.nextL = null; break;
    case "es": coopEnemyNew(e.i, e.k, e.x / 100, e.y / 100, e.z / 100, e.yw / 1000, e.em ? 0 : 1, st, true); break;
    case "ed": { const en = CR.em.get(e.i), x = e.x / 100, y = e.y / 100, z = e.z / 100, sh = coopShooter(e.p), dl = Math.hypot(x - sh.x, z - sh.z) || 1, dx = (x - sh.x) / dl, dz = (z - sh.z) / dl, c = S.L.th.eyes;
      if (en) en.flash = 0.09;
      for (let i = 0; i < 2; i++) addVoxel(x, y, z, dx * rand(1, 4) + rand(-1, 1), rand(0.5, 3), dz * rand(1, 4) + rand(-1, 1), rand(0.04, 0.08), 0.03, 0.03, 0.035, 0, rand(1, 2));
      spawnSpark(x, y, z, dx * 3 + rand(-2, 2), rand(0, 3), dz * 3 + rand(-2, 2), c, 0.25, 0.02); break; }
    case "ek": { const en = coopEnemyGone(e.i); if (en) { coopKillFx(en, e.dx / 100, e.dz / 100); CR.kills.set(e.i, [en.hx, en.hy, en.hz]); if (CR.kills.size > 40) CR.kills.delete(CR.kills.keys().next().value); }
      if (me) { S.killT = 0.18; S.kills++; if (en) { const coins = BALANCE.coins.kill[en.kind] || 0; S.pops.push({ x: en.hx, y: en.hy + 0.3, z: en.hz, txt: "+" + coins + NARROW_SPACE + LOC.coin, t: 0.9 }); } } break; }
    case "eb": glitchFx(e.x / 100, e.y / 100, e.z / 100, true); break; // ГЛЮК left this spot
    case "er": coopEnemyGone(e.i); break;
    case "et": { const en = CR.em.get(e.i); if (en) { en.buf.length = 0; en.buf.push({ t: st, x: e.x / 100, y: 0, z: e.z / 100, yaw: en.yaw, st: en.state, snap: true }); } break; }
    case "sh": coopRemoteShot(e); break;
    case "hc": S.hitT = 0.12; if (e.k) { S.killT = 0.18; AUDIO.hit(true); } else AUDIO.hit(false); if (e.b) S.bossHitT = 0.1; break;
    case "as": { const k = CR.kills.get(e.i); AUDIO.blip(1760, 0.04); S.pops.push({ x: k ? k[0] : P.x - Math.sin(P.yaw) * 3, y: (k ? k[1] : P.y + 1.6) + 0.6, z: k ? k[2] : P.z - Math.cos(P.yaw) * 3, txt: LOC.coop.assist, t: 0.9 }); break; }
    case "dm": { if (e.k === "pause_frame") cassPauseHit(); const a = e.a, cont = e.c; S.hurt = Math.min(1, S.hurt + a / 28); const fresh = !cont || S.real - (S.lastHurtFx || -9) > 0.22;
      if (fresh) { S.lastHurtFx = S.real; addTrauma(cont ? 0.1 : Math.min(0.45, 0.12 + a / 60)); AUDIO.hurt(); S.hurtDirs.push({ x: e.x / 100, z: e.z / 100, t: 0.9 }); } break; }
    case "dn": { const q = me ? P : CR.rp.get(e.p);
      if (me) { CR.downed = true; S.flash = 0.5; S.flashCol = [0.7, 0, 0]; addTrauma(0.5); }
      else hudFeed("☠ " + pname(e.p) + " DOWNED", PAL.red);
      if (q) AUDIO.downed(q.x, q.z); break; }
    case "rv": { const q = me ? P : CR.rp.get(e.p); if (q) coopReviveFx(q.x, q.y, q.z, pcol(e.by)); AUDIO.revive();
      if (me) { CR.downed = false; S.healT = 0.6; S.flash = 0.45; S.flashCol = [0.4, 1, 0.6]; hudFeed(LOC.coop.backUp(pname(e.by)), PAL.grn); }
      else hudFeed(pname(e.by) + " ✚ " + pname(e.p), PAL.grn); break; }
    case "bo": { S.rockets = S.rockets.filter((g) => g.p !== e.p); const q = me ? P : CR.rp.get(e.p); if (me) { coinsReset(); wClearItems(WP); hudFeed(LOC.coins.lost, PAL.red); } // death: this player's coins + items are gone
      if (q) for (let i = 0; i < 30; i++) addVoxel(q.x + rand(-0.3, 0.3), q.y + rand(0, 0.5), q.z + rand(-0.3, 0.3), rand(-2, 2), rand(1, 4), rand(-2, 2), rand(0.05, 0.12), 0.2, 0.2, 0.22, 0, rand(2, 4));
      if (!me) hudFeed(LOC.coop.deadFeed(pname(e.p)), PAL.red); AUDIO.crash(0.35); break; }
    case "rsp": if (me) { S.flash = 0.4; S.flashCol = [0.6, 1, 0.8]; hudFeed(LOC.coop.backIn, PAL.grn); } else hudFeed(LOC.coop.backInOther(pname(e.p)), PAL.grn); break;
    case "zc": if (CR.nextL) { freeLevel(CR.nextL); CR.nextL = null; } CR.pend = { ti: e.ti, at: e.at, k: e.k }; CR.beepN = 0; break;
    case "zn": if (CR.nextL) freeLevel(CR.nextL); CR.pend = { ti: e.ti, at: e.at, k: e.k }; CR.nextL = coopBuildLevel(e); break;
    case "zs": if (e.sp) { CR.sy = Number.isInteger(e.sy) ? e.sy : -1; CR.ds = Number.isInteger(e.ds) ? e.ds : -1; } if (CR.pend && CR.nextL && CR.pend.at === e.at) coopSwap(); if (e.sp) { if ((e.n | 0) !== (CR.shopN | 0)) WP.tokV = 0; CR.sp = e.sp; CR.shopN = e.n | 0; } break;
    case "wv": S.wave = { phase: 0, start: e.st, yaw: waveYawFor(e.st), floodT: -1, end: 0, p: 0 }; S.warn = { txt: LOC.game.tideWarn, t: 3.6 }; AUDIO.rumble(3.5, 0.9); AUDIO.sting("danger"); S.flash = 0.3; S.flashCol = [0.6, 0.9, 1]; break;
    case "bq": CR.bseq = { warnAt: e.warnAt, at: e.at, warned: false }; break;
    case "bs": coopBossSpawn(e.hp, false, e.kd === 1 ? "cassette" : "archon"); break;
    case "cp": { const ph = CASS_PH[e.ph]; if (ph) cassPhaseFx(ph); CR.rwWin = e.rw || CR.rwWin; break; } // КАССЕТНИК phase (sounds / warnings once, from the server)
    case "ca": { const a = CASS_ATK[e.a]; if (a) cassAttackFx(a, e.tg === NET.id); break; }
    case "rwx": coopRwLists(e, e.t, false); break; // rewind finished: projectiles move again from the restored state
    case "bl": if (cassIs(S.boss)) { cassLandFx(S.boss); break; } { const b = S.boss; addTrauma(0.9); AUDIO.crash(1); S.flash = 0.7; S.flashCol = [1, 0.4, 0.2]; if (b) for (let i = 0; i < 60; i++) { const a = Math.random() * TAU; addVoxel(b.x + Math.cos(a) * 3, 0.3, b.z + Math.sin(a) * 3, Math.cos(a) * rand(4, 10), rand(2, 7), Math.sin(a) * rand(4, 10), rand(0.15, 0.35), 0.35, 0.3, 0.2, 0, rand(2, 4), T.carpet); } break; }
    case "ba": { const b = S.boss || { x: 28, z: 28 };
      if (e.a === "laser") AUDIO.charge(); else if (e.a === "summon") { AUDIO.roar(b.x, b.z, 2.2); S.flash = 0.25; S.flashCol = [1, 0.2, 0.1]; } else if (e.a === "volley") AUDIO.growl(b.x, b.z);
      if (e.tg === NET.id && (e.a === "laser" || e.a === "volley")) S.warn = { txt: e.a === "laser" ? LOC.game.laserWarn : LOC.game.volleyWarn, t: 1.3 }; break; }
    case "be": { const b = S.boss; if (cassIs(b)) { S.banner = { t: 0, a: LOC.cass.name, b: LOC.cass.enr, pri: 55, col: PAL.red }; AUDIO.rageAlarm(); break; } S.banner = { t: 0, a: LOC.boss.archon, b: LOC.game.enraged, pri: 55, col: PAL.red }; if (b) AUDIO.roar(b.x, b.z, 2.4); S.flash = 0.45; S.flashCol = [1, 0.1, 0.05]; addTrauma(0.5); break; }
    case "bd": { const b = S.boss; if (b) { coopLaserOff(b); b.dead = true; AUDIO.roar(b.x, b.z, 2.6); b.state = "dying"; b.dyingT = 0; } S.flash = 0.5; S.flashCol = [1, 1, 1]; CR.fb.clear(); break; }
    case "bx": coopShatter(e.pts); break;
    case "bh": if (S.boss) S.boss.flash = 0.05; break;
    case "fb": CR.fb.set(e.i, { x: e.x / 100, y: e.y / 100, z: e.z / 100, vx: e.vx / 100, vy: e.vy / 100, vz: e.vz / 100, t0: e.t, o: { x: 0, y: 0, z: 0, t: 0 } }); AUDIO.blip(220, 0.12, e.x / 100, e.z / 100); addLight(e.x / 100, e.y / 100, e.z / 100, 1, 0.35, 0.05, 3, 9, 0.12); break;
    case "fx": CR.fb.delete(e.i); coopExplodeFx(e.x / 100, e.y / 100, e.z / 100); break;
    case "rg": { const x = e.x / 100, z = e.z / 100; CR.rings.push({ x, z, r0: e.r / 100, s: e.s / 100, mx: e.mx, t0: e.t, o: { x: 0, z: 0, r: 0, max: 1 } });
      if (e.d) { addTrauma(0.75); AUDIO.explode(x, z, 1); AUDIO.crash(0.7); addLight(x, 1, z, 1, 0.4, 0.1, 5, 12, 0.4); for (let i = 0; i < 40; i++) { const a = Math.random() * TAU; addVoxel(x + Math.cos(a) * rand(0.5, 2), 0.2, z + Math.sin(a) * rand(0.5, 2), Math.cos(a) * rand(3, 9), rand(3, 9), Math.sin(a) * rand(3, 9), rand(0.1, 0.3), 0.3, 0.27, 0.18, 0, rand(2, 4), T.carpet); } } break; }
    case "pk": if (!S.picks.some((p) => p.id === e.i)) S.picks.push({ id: e.i, x: e.x / 100, y: e.y / 100, z: e.z / 100, t: 0, vy: 3 }); break;
    case "pkt": { const i = S.picks.findIndex((p) => p.id === e.i); if (i >= 0) { const p = S.picks[i]; for (let k = 0; k < 10; k++) spawnSpark(p.x, p.y, p.z, rand(-3, 3), rand(0, 4), rand(-3, 3), [0.4, 1, 0.6], 0.4); S.picks.splice(i, 1); } AUDIO.pickup(); S.healT = 0.4; break; }
    case "pkx": { const i = S.picks.findIndex((p) => p.id === e.i); if (i >= 0) S.picks.splice(i, 1); break; }
    case "ru": CR.ru = [0, e.u]; AUDIO.rushOn(); S.banner = { t: 0, a: "RUSH!", b: LOC.game.rushStart(pname(e.by)), pri: 50, col: PAL.amb }; S.flash = 0.6; S.flashCol = pcol(e.by).slice(); S.gPulse = 1; addTrauma(0.3); break;
    case "pi": CR.pings = CR.pings.filter((q) => q.p !== e.p); CR.pings.push({ p: e.p, x: e.x / 100, y: e.y / 100, z: e.z / 100, k: e.k, t: performance.now() }); AUDIO.ping(e.x / 100, e.z / 100, me); break;
    case "res": S.rockets.length = 0; CR.results = { loop: e.loop, u: e.u, st: e.st, ts: e.ts }; CR.votes.clear(); AUDIO.setZone("victory", coopNextBar()); S.banner = null; break;
    case "nx": CR.results = null; CR.votes.clear(); CR.upPicked = false; if (UI.scr === "upgrade") { S.upOffer = null; uiGo(null); } CR.loop = e.loop; S.loop = e.loop; if (S.boss) coopBossGone(); AUDIO.setZone(ZONE_KEYS[S.L.ti], coopNextBar()); S.banner = { t: 0, a: LOC.hud.cycle(e.loop + 1), b: LOC.game.loopSub, pri: 45 }; tapeReset(); S.gPulse = 1; break;
    case "def": S.rockets.length = 0; CR.defeat = { loop: e.loop, u: e.u, st: e.st, ts: e.ts }; CR.votes.clear(); coopLaserOff(S.boss); S.flash = 0.6; S.flashCol = [0.6, 0, 0]; AUDIO.crash(0.6); S.banner = null;
      if (!CR.upPicked) { CR.upPicked = true; upOpen(); } break;
    case "vt": CR.votes.add(e.p); break;
    case "pl-": S.rockets = S.rockets.filter((g) => g.p !== e.p); CR.rp.delete(e.p); break;
    case "tp": case "tg": case "tx": tapeEvent(e); break;
    case "msg": if (!aboutMe(e.k, e.n)) hudFeed(localizeMsg(e.k, e.n, e.txt)); break;
    case "rn": { const own = me ? S.rockets.find((g) => !g.id && g.s === e.s && g.p === e.p) : null;
      if (own) own.id = e.i; else if (!S.rockets.some((g) => g.id === e.i)) S.rockets.push({ id: e.i, p: e.p, s: e.s, x: e.x / 100, y: e.y / 100, z: e.z / 100, vx: e.vx / 100, vy: e.vy / 100, vz: e.vz / 100, t: 0 });
      if (!me) { AUDIO.rocketFire(e.x / 100, e.z / 100); const r = CR.rp.get(e.p); if (r) r.flashT = 0.08; } break; }
    case "rx": { const i = S.rockets.findIndex((g) => g.id === e.i || (!g.id && g.p === e.p && g.s === e.s)); if (i >= 0) S.rockets.splice(i, 1);
      coopExplodeFx(e.x / 100, e.y / 100, e.z / 100); break; }
    case "gn": { // STATIC GRENADE thrown (own throws were predicted: attach the server id by throw counter)
      const own = me ? S.grens.find((g) => !g.id && g.p === e.p && g.g === e.g) : null;
      if (own) own.id = e.i; else if (!me || !S.grens.some((g) => g.id === e.i)) { S.grens.push({ id: e.i, p: e.p, g: e.g, x: e.x / 100, y: e.y / 100, z: e.z / 100, vx: e.vx / 100, vy: e.vy / 100, vz: e.vz / 100, t: 0, b: 0 }); if (!me) AUDIO.grenThrow(e.x / 100, e.z / 100); }
      break; }
    case "gx": { let i = S.grens.findIndex((g) => g.id === e.i); if (i < 0) i = S.grens.findIndex((g) => !g.id && g.p === e.p); if (i >= 0) S.grens.splice(i, 1);
      const tg = [], G = BALANCE.grenade;
      for (const id of e.n || []) { const en = CR.em.get(id); if (en) { en.slowT = G.slow; en.flash = 0.09; tg.push([en.hx, en.hy - 0.4, en.hz]); } }
      if (e.b && S.boss && !S.boss.gone) { S.boss.slowT = G.bossSlow; S.boss.flash = 0.05; const sp = S.boss.sph[0]; if (sp) tg.push([e.b[0] / 100, e.b[1] / 100, e.b[2] / 100]); }
      staticBlastFX(e.x / 100, e.y / 100, e.z / 100, tg); break; }
    case "cn": { if (COIN_TXT[e.r]) { hudFeed("+" + e.n + " " + LOC.coin + " " + COIN_TXT[e.r], PAL.yel); AUDIO.ui("coin"); } S.coins = coinClean(coinsGet() + e.n); S.coinT = 0.4; } break; // personal event (only sent to its owner)
    case "buy": shopReply(e); break; // personal: result of my purchase
    case "bt": if (!me) shopOther(e); break; // somebody else bought something (same counters for everybody)
    case "it": if (me) itemFx(e.k); else { const q = CR.rp.get(e.p); if (q) { for (let i = 0; i < 12; i++) spawnSpark(q.x + rand(-0.3, 0.3), q.y + rand(0.5, 1.6), q.z + rand(-0.3, 0.3), rand(-1, 1), rand(1, 3), rand(-1, 1), e.k === "take" ? [1, 1, 0.8] : [0.6, 1, 0.6], 0.5, 0.025);
      if (e.k === "take") { hudFeed(pname(e.p) + ": " + LOC.items.take.name, PAL.yel); AUDIO.item("take"); } } } break; // auto-used item
  }
}
// ---------- music locked to the server clock (all players hear the same beat) ----------
function coopMusic() {
  if (!AUDIO.ok()) return; const sd = AUDIO.stepDur, ct = AUDIO.ctx.currentTime, lat = AUDIO.ctx.outputLatency || AUDIO.ctx.baseLatency || 0;
  const t0d = ct + (CR.t0 - sNow()) / 1000 - lat;
  if (!AUDIO.playing) {
    if (S.steps < -3) return; const st = Math.max(0, Math.ceil((ct - t0d) / sd) + 1);
    AUDIO.t0 = t0d; AUDIO.step = st; AUDIO.nextStep = t0d + st * sd; AUDIO.playing = true; AUDIO.timer = setInterval(() => AUDIO.tick(), 25); AUDIO.tick(); return;
  }
  const d = t0d - AUDIO.t0; if (Math.abs(d) > 0.2) { AUDIO.stopMusic(); return; }
  if (Math.abs(d) > 0.002) { const k = d * 0.05; AUDIO.t0 += k; AUDIO.nextStep += k; }
}
// music events without a server step (results / next loop) start on the next bar line of the shared step clock
function coopNextBar() { return (Math.floor(Math.max(AUDIO.step || 0, S.steps) / 16) + 1) * 16; }
function coopRushK() {
  const t = sNow(), u = CR.ru[1]; if (t >= u) return 0; const st = u - BALANCE.rush.duration * 1000;
  return clamp((t - st) / 250, 0, 1) * clamp((u - t) / 600, 0, 1);
}
// ---------- link / frame statistics (debug overlay + tests) ----------
const NST = { t0: 0, f: 0, fs: 0, fm: 0, sn0: 0, k: 0, k0: 0, fAvg: 0, fMax: 0, sps: 0, hz: 0 };
function netStats(pt, wdt) {
  NST.f++; NST.fs += wdt; if (wdt > NST.fm) NST.fm = wdt;
  if (!NST.t0) { NST.t0 = pt; NST.sn0 = CR.snapN; NST.k0 = NST.k; return; }
  const el = pt - NST.t0; if (el < 1000) return;
  NST.fAvg = (NST.fs / NST.f) * 1000; NST.fMax = NST.fm * 1000; NST.sps = ((CR.snapN - NST.sn0) * 1000) / el; NST.hz = NST.k0 && NST.k > NST.k0 ? ((NST.k - NST.k0) * 1000) / el : 0;
  NST.t0 = pt; NST.f = 0; NST.fs = 0; NST.fm = 0; NST.sn0 = CR.snapN; NST.k0 = NST.k;
}
// ---------- per-frame client update ----------
function netTick(rdt) {
  const L = S.L; if (!L) return; const play = S.mode === "play", now = sNow();
  S.steps = (now - CR.t0) / STEP_MS; if (S.steps >= 0 && !CR.defeat) S.time += Math.max(rdt, S.rawDt || 0);
  coopMusic();
  if (play && (IN.locked || IN.touch || window.__TEST)) { const k = 0.0022 * SETTINGS.sens; P.yaw -= IN.dx * k; P.pitch = clamp(P.pitch - IN.dy * k * (SETTINGS.invert ? -1 : 1), -1.53, 1.53); }
  if (play && typeof autoAimStep === "function") autoAimStep(rdt);
  const ctl = play && !CR.dead && !CR.spec && !CR.defeat; let held = 0;
  if (ctl) {
    if (kh("Space")) CR.hb |= IB.JHIT; if (kh("ShiftLeft") || kh("ShiftRight") || kh("KeyC") || kh("ControlLeft")) CR.hb |= IB.SHIT;
    CR.hb |= weaponKeys();
    if (kd("KeyW") || kd("ArrowUp")) held |= IB.F; if (kd("KeyS") || kd("ArrowDown")) held |= IB.B; if (kd("KeyA") || kd("ArrowLeft")) held |= IB.L; if (kd("KeyD") || kd("ArrowRight")) held |= IB.R;
    if (kd("Space")) held |= IB.JUMP; if ((IN.mouse || IN.autoFire) && (IN.locked || IN.touch || window.__TEST)) held |= IB.FIRE; if (kd("KeyE")) held |= IB.USE;
  }
  coopActions(rdt);
  if (play) {
    if ((kh("Enter") || kh("NumpadEnter")) && (CR.results || CR.defeat)) netSend({ t: "nx", force: NET.host && !!CR.results });
    shopFrame(); if (kh("KeyE") && !CR.downed && !reviveNear()) usePress(); // [E]: LEVEL SHOP goods, LOST TAPE (reviving keeps priority; holding E still revives)
  }
  // render clock for server entities: advances with real time, rate-corrected (±8%) toward sNow()-dly, never jumps back
  const wdt = Math.max(rdt, S.rawDt || 0), tgt = now - CR.dly;
  if (!CR.rtOk || Math.abs(tgt - CR.rt) > 250) { CR.rt = tgt; CR.rtOk = true; } else CR.rt += wdt * 1000 * (1 + clamp((tgt - CR.rt) * 0.003, -0.08, 0.08));
  // commands follow real wall-clock time (not the capped frame dt), so low-FPS clients don't move in slow motion
  CR.acc += wdt; let n = 0; while (CR.acc >= CMD_DT) { CR.acc -= CMD_DT; CR.ipx = P.x; CR.ipy = P.y; CR.ipz = P.z; coopCmd(held); if (++n >= 15) { CR.acc = 0; break; } }
  // the body moves in fixed 1/60 s steps; render between the previous and current step (no judder at any FPS)
  { const k = 1 - CR.acc / CMD_DT, dx = CR.ipx - P.x, dy = CR.ipy - P.y, dz = CR.ipz - P.z;
    if (CR.dead || CR.spec || dx * dx + dy * dy + dz * dz > 4) ipReset(); else { CAM.ix = dx * k; CAM.iy = dy * k; CAM.iz = dz * k; } }
  coopFlushCmds();
  if (!L.hashOk && performance.now() > CR.gridT) { CR.gridT = performance.now() + 1200; netSend({ t: "gridreq" }); }
  // first-person visuals
  const si = (held & IB.R ? 1 : 0) - (held & IB.L ? 1 : 0);
  if (CR.dead || CR.spec) coopSpecCam();
  else { playerVisuals(P, rdt, si, P.slideT > 0, L, CR.downed ? 0.55 : undefined); if (CR.downed) P.roll += (0.2 - P.roll) * Math.min(1, rdt * 3); }
  CR.mPrev = IN.mouse;
  WP.recoil *= Math.exp(-rdt * 11); weaponVisuals(rdt);
  const kk = Math.exp(-rdt * 10); CAM.ox *= kk; CAM.oy *= kk; CAM.oz *= kk;
  S.hideVM = CR.downed || CR.dead || CR.spec;
  // world (remote entities in the past, projectiles ahead)
  const rt = CR.rt, ft = now + CR.age; CR.rtv = rt;
  coopRemotes(rdt, wdt); coopEnemies(rdt, rt); coopBoss(rdt, rt); coopProjectiles(rdt, ft); coopPicks(rdt); coopZone(rdt);
  updateGrens(rdt); updateRockets(rdt); updateVoxels(rdt); updateParts(rdt); updateTracers(rdt); itemsFrame(rdt); updateLights(rdt);
  if (L.ti === 6) updateFauna(rdt);
  if (L.ti === 7) { updateRain(rdt); const bi = Math.floor(S.steps / 16); if (bi !== CR.ltBar) { CR.ltBar = bi; const h = hash2(bi, CR.loop, 917); CR.ltAt = h < 0.7 ? bi * 16 + 2 + Math.floor(h * 17) : -1; }
    if (CR.ltAt > 0 && S.steps >= CR.ltAt) { CR.ltAt = -1; S.lt = 1; S.flash = Math.max(S.flash, 0.45); S.flashCol = [0.85, 0.9, 1]; AUDIO.thunder(); if (hash2(bi, 3, 5) < 0.5) S.lt2 = 0.14; } }
  if (S.lt2 > 0) { S.lt2 -= rdt; if (S.lt2 <= 0) S.lt = 0.8; }
  S.lt = Math.max(0, S.lt - rdt * 3.2); S.ltK = S.lt * (0.6 + 0.4 * Math.random());
  S.combo = CR.ms[4] | 0; S.comboT = CR.ms[6] || 0; S.score = CR.ms[5] | 0;
  S.hitT -= rdt; S.killT -= rdt; S.healT -= rdt; S.bossHitT -= rdt; S.hurt = Math.max(CR.downed ? 0.35 + 0.1 * Math.sin(S.real * 5) : 0, S.hurt - rdt * 1.1); S.flash = Math.max(0, S.flash - rdt * 2.6); S.gPulse = Math.max(0, S.gPulse - rdt * 2.2); S.trauma = Math.max(0, S.trauma - rdt * 1.5);
  if (S.banner) { S.banner.t += rdt; if (S.banner.t > 2.6) S.banner = null; } if (S.warn) { S.warn.t -= rdt; if (S.warn.t <= 0) S.warn = null; }
  for (let i = S.pops.length - 1; i >= 0; i--) { S.pops[i].t -= rdt; S.pops[i].y += rdt * 0.8; if (S.pops[i].t <= 0) S.pops.splice(i, 1); }
  for (let i = S.hurtDirs.length - 1; i >= 0; i--) { S.hurtDirs[i].t -= rdt; if (S.hurtDirs[i].t <= 0) S.hurtDirs.splice(i, 1); }
  if (S.palT) for (let k = 0; k < 2; k++) for (let j = 0; j < 3; j++) S.pal[k][j] += (S.palT[k][j] - S.pal[k][j]) * Math.min(1, rdt * 5);
  const pt = performance.now(); for (let i = CR.pings.length - 1; i >= 0; i--) if (pt - CR.pings[i].t >= BALANCE.pingLife * 1000) CR.pings.splice(i, 1);
  netStats(pt, wdt);
  tapeUpdate(rdt);
  AUDIO.intensity = clamp(EN.length / 30 + S.combo / 20, 0, 1); AUDIO.rush = rushOn(); AUDIO.rage = bossRage(); if (CR.pend && CR.pend.k !== "tape") AUDIO.prepZone(CR.pend.at);
  AUDIO.listener(P.x, P.z, Math.cos(P.yaw), -Math.sin(P.yaw));
}
function coopZone(dt) {
  const st = S.steps, pz = CR.pend;
  if (pz && CR.nextL && st >= pz.at) coopSwap();
  let g = 0; const tgt = CR.sf[0];
  if (tgt > 0 && CR.sf[1]) { const rem = tgt - st; if (rem < 8 && rem > 0) g = (1 - rem / 8) * 0.5; if (rem < 3 && rem > 0 && CR.whooshAt !== tgt) { CR.whooshAt = tgt; AUDIO.whoosh(); } }
  S.glitch = Math.max(g, S.gPulse, CR.bseq && CR.bseq.warned ? 0.15 : 0);
  if (CR.pend && CR.pend.k !== "tape") { const rem = (CR.pend.at - st) * STEP_DUR, n = Math.ceil(rem); if (rem > 0 && n <= 3 && n !== CR.beepN) { CR.beepN = n; AUDIO.blip(n === 1 ? 990 : 660, 0.07); } }
  const w = S.wave;
  if (w) {
    if (w.phase === 0) {
      const p = clamp((st - w.start) / 32, 0, 1); w.p = p; addTrauma(dt * (0.12 + p * 0.7));
      if (p >= 1 && w.floodT < 0) { w.floodT = 0; AUDIO.crash(1.2); AUDIO.explode(P.x, P.z, 0.7); addTrauma(1); }
      if (w.floodT >= 0) { w.floodT += dt; S.flood = Math.min(1, w.floodT / 0.32); }
      waveUpdate(dt);
    } else S.flood = Math.max(0, S.flood - dt * 1.4);
  }
  const q = CR.bseq;
  if (q) {
    if (st >= q.warnAt && !q.warned) { q.warned = true; S.warn = { txt: LOC.game.breachWarn, t: 3.2 }; AUDIO.rumble(1.8, 1); AUDIO.sting("danger"); AUDIO.roar(P.x + 10, P.z, 1.6); }
    if (q.warned && st < q.at + 2) { S.lightsOut = 1; addTrauma(dt * 0.7); if (Math.random() < dt * 22) spawnDebris(1, 9, 2.4, 2.9); }
  }
}
function coopRemotes(dt, wdt) {
  for (const r of CR.rp.values()) {
    const nb = r.buf.length; if (!nb) continue; const nw = r.buf[nb - 1].c, tg = nw - r.lag;
    // per-remote playout clock in command units: 60 cmd/s, ±12% rate correction, snap on big desync, never past the newest sample
    if (r.pc < 0 || Math.abs(tg - r.pc) > 30) r.pc = tg; else r.pc += wdt * NETCFG.cmdHz * (1 + clamp((tg - r.pc) * 0.04, -0.12, 0.12));
    if (r.pc > nw) r.pc = nw;
    const ip = interpC(r.buf, r.pc); if (!ip) continue; const a = ip.a, b = ip.b, f = ip.f;
    const nx = a.x + (b.x - a.x) * f, ny = a.y + (b.y - a.y) * Math.min(1, f), nz = a.z + (b.z - a.z) * f, mv = Math.hypot(nx - r.x, nz - r.z) / Math.max(dt, 1e-3);
    r.spd += (Math.min(mv, 20) - r.spd) * Math.min(1, dt * 10); r.x = nx; r.y = ny; r.z = nz; r.yaw = lerpAng(a.yaw, b.yaw, Math.min(1, f)); r.pitch = a.pitch + (b.pitch - a.pitch) * Math.min(1, f);
    r.ph += r.spd * dt * 1.6; r.dist = Math.hypot(r.x - P.x, r.z - P.z); r.flashT -= dt;
    r.losT -= dt; if (r.losT <= 0) { r.losT = 0.2; r.los = losCells(S.L, P.x, P.z, r.x, r.z, 0.3); }
  }
}
function coopSpecCam() {
  const ok = (q) => q && !(q.fl & (8 | 16 | 32)); let r = CR.rp.get(CR.specId);
  if (!ok(r) || (IN.mouse && !CR.mPrev && S.mode === "play")) { const list = [...CR.rp.values()].filter(ok); if (list.length) { r = list[(list.indexOf(r) + 1) % list.length]; CR.specId = r.id; } else { r = null; CR.specId = 0; } }
  if (!r) return;
  P.x = r.x; P.y = r.y; P.z = r.z; P.cy = r.y; P.eyeCur = r.fl & 4 ? 0.55 : r.fl & 2 ? 0.86 : 1.62; P.yaw = r.yaw; P.pitch = r.pitch; P.vx = P.vz = 0; P.bobAmp = 0; P.roll = 0; P.speed = 0;
}
// ---------- 3D: remote players (light procedural models), pings, downed beacons ----------
const RM_O = { ph: 0, spd: 0, pitch: 0, w: 1, slide: 0, downed: 0, swim: 0, hit: 0, em: 2.2, dc: 0, lr: 0, lg: 0, lb: 0, t: 0, fire: 0, pump: 0, under: false };
function drawRemote(r) {
  const p = pinfo(r.id), col = pcol(r.id), downed = r.fl & 4, dc = r.fl & 32, slide = r.fl & 2, inv = r.fl & 256, o = RM_O;
  if (r.lhp === undefined) { r.lhp = r.hp; r.hitT = 0; } if (r.hp < r.lhp - 0.5) r.hitT = 0.12; r.lhp = r.hp; r.hitT -= S.rawDt || 0.016;
  probeAt(S.L, r.x, r.z, _probe); o.lr = _probe[0] * 0.75 + 0.2; o.lg = _probe[1] * 0.75 + 0.2; o.lb = _probe[2] * 0.75 + 0.22;
  let em = dc ? 0.25 : 1.05; if (inv && S.real % 0.2 < 0.1) em *= 0.3; if (downed) em *= 0.6 + 0.4 * Math.sin(S.real * 8);
  const under = S.L.ti === 6, wet = !under && WV.on && wvH(r.x, r.z) > r.y + 1.1;
  o.em = em; o.t = S.real + r.id * 1.7; o.ph = r.ph; o.spd = r.spd; o.pitch = r.pitch; o.w = r.w; o.slide = slide ? 1 : 0; o.downed = downed ? 1 : 0; o.swim = (under || wet) && !downed && !slide ? 1 : 0;
  o.hit = r.hitT > 0 ? 1 : 0; o.dc = dc ? 1 : 0; o.under = under; o.fire = r.flashT > 0 ? 1 : 0; o.pump = 0; o.chg = r.fl & 512 ? 1 : 0;
  drawPlayerModel(R.cube, r.x, r.y, r.z, r.yaw, p ? p.b | 0 : 0, p ? p.c | 0 : 0, p ? p.v | 0 : 0, o);
  if (r.flashT > 0) { coopMuzzle(r, _cq); m4.fromTY(_pm, _cq[0], _cq[1], _cq[2], Math.random() * TAU); m4.scale(_pm, 0.28, 0.28, 0.28); R.add.push(_pm, col[0], col[1], col[2], 3, 0, 0, 0, T.flash); }
  else if (o.chg && r.w === 2) { coopMuzzle(r, _cq); const s = 0.1 + 0.05 * Math.sin(S.real * 40); m4.fromTY(_pm, _cq[0], _cq[1], _cq[2], S.real * 7); m4.scale(_pm, s, s, s); R.add.push(_pm, RAIL_COL[0], RAIL_COL[1], RAIL_COL[2], 2.6, 0, 0, 0, T.flash); }
  m4.fromTY(_pm, r.x, r.y + (downed ? 0.35 : 2.15), r.z, S.real * 2); m4.scale(_pm, 0.09, 0.09, 0.09); R.add.push(_pm, col[0], col[1], col[2], dc ? 0.3 : 1.6, 0, 0, 0, T.white);
}
function drawCoop() {
  const out = CR.dead || CR.spec;
  for (const r of CR.rp.values()) { if ((out && r.id === CR.specId) || (r.fl & (8 | 16))) continue; drawRemote(r); }
  const t = performance.now();
  for (const p of CR.pings) {
    const k = 1 - (t - p.t) / (BALANCE.pingLife * 1000); if (k <= 0) continue; const c = pcol(p.p), pulse = 0.6 + 0.4 * Math.sin(S.real * 10);
    beamMatrix(_pm, p.x, p.y, p.z, p.x, p.y + 2.6, p.z, 0.05, 0.05); R.add.push(_pm, c[0], c[1], c[2], 2.5 * k * pulse, 0, 0, 0, T.white);
    m4.fromTY(_pm, p.x, p.y + 0.05, p.z, S.real * 3); m4.scale(_pm, 0.7, 0.04, 0.7); R.add.push(_pm, c[0], c[1], c[2], 1.6 * k, 0, 0, 0, T.flash);
  }
  for (const r of CR.rp.values()) if (r.fl & 4) { const pulse = 0.5 + 0.5 * Math.sin(S.real * 8); beamMatrix(_pm, r.x, r.y + 0.3, r.z, r.x, r.y + 3.2, r.z, 0.07, 0.07); R.add.push(_pm, 1, 0.15, 0.1, 1.2 + pulse * 2, 0, 0, 0, T.white); }
}
