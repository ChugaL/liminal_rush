// ===== game state & flow =====
const S = { mode: "menu", L: null, ti: 0, time: 0, real: 0, steps: 0, score: 0, kills: 0, combo: 0, comboT: 0, maxCombo: 0, trans: [], trauma: 0, flash: 0, flashCol: [1, 1, 1], glitch: 0, gPulse: 0,
  hurt: 0, flood: 0, floodY: 0, pal: [[1, 0.9, 0.2], [1, 0.5, 0.1]], palT: null, hitT: 0, killT: 0, healT: 0, hurtDirs: [], timeScale: 1, slowT: 0, god: false, loop: 0, shotsFired: 0, banner: null, warn: null,
  cyc: null, wave: null, bossSeq: null, boss: null, bossLight: null, spawnCd: 0, ffT: 0, diff: 1, picks: [], fbs: [], rings: [], pops: [], schools: [], sharks: [], rays: [], ltCd: 3, lt: 0, ltK: 0, deadT: 0,
  rockets: [],
  hist: [], bossKills: 0, fps: 60, best: 0, lightsOut: 0, bossHitT: 0, lastHurtFx: -9, grens: [], coins: 0, runCoins: 0, coinT: 0, shop: null, armT: 0, takeT: 0 };
S.muzzle = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, i: 0, range: 1, life: 0, max: 1 };
// Permanent progression (localStorage "lr_prog" = {v, tok, up}): ЖЕТОНЫ УЛУЧШЕНИЯ bought in the LEVEL SHOP and the
// upgrade levels they paid for. Every change is read-modify-write against storage, so two open tabs can never
// duplicate or lose tokens; without storage (private mode) the session keeps a memory copy. Old profiles have no
// "lr_prog" and simply start at 0 tokens / 0 levels; damaged or hand-edited values are clamped by progClean.
const PROG_KEY = "lr_prog", PROG = { tok: 0 }, UPG = upClean({});
let _progMem = null;
function progClean(p) { p = p && typeof p === "object" ? p : {}; const t = +p.tok;
  return { v: 1, tok: Number.isFinite(t) ? Math.max(0, Math.min(TOKEN_MAX, Math.floor(t))) : 0, up: upClean(p.up && typeof p.up === "object" ? p.up : {}) }; }
function progRead() {
  try { const s = localStorage.getItem(PROG_KEY); if (s) return progClean(JSON.parse(s)); if (!_progMem) return progClean(null); } catch (e) {}
  return progClean(_progMem);
}
function progWrite(p) { _progMem = p; try { localStorage.setItem(PROG_KEY, JSON.stringify(p)); } catch (e) {} }
function progLoad() { const p = progRead(); PROG.tok = p.tok; Object.assign(UPG, p.up); return p; }
// fn(p) edits a fresh copy from storage and returns true to commit it
function progMut(fn) { const p = progRead(), r = fn(p); if (r) { const q = progClean(p); progWrite(q); PROG.tok = q.tok; Object.assign(UPG, q.up); } else PROG.tok = p.tok; return r; } // a refused change still refreshes a stale balance
function progAddToken() { return progMut((p) => { if (p.tok >= TOKEN_MAX) return false; p.tok += 1; return true; }); }
progLoad();
if (typeof addEventListener === "function") addEventListener("storage", (e) => { if (e.key === PROG_KEY || e.key === null) PROG.tok = progRead().tok; }); // another tab bought / spent
// quitting no longer wipes anything: the levels are bought with tokens and live in lr_prog
function upReset() { S.upOffer = null; progLoad(); }
function upLeft() { return UPGRADE_KEYS.some((k) => (UPG[k] | 0) < UPGRADE_MAX); }
function upCan(k) { const lv = UPG[k] | 0; return lv < UPGRADE_MAX && PROG.tok >= upCost(lv); }
// spend tokens on one level of k; validated against storage, so rapid presses or a second tab can never overspend
function pickUpgrade(k) {
  if (!UPGRADE_KEYS.includes(k)) return false;
  const ok = progMut((p) => { const lv = p.up[k] | 0, c = upCost(lv); if (lv >= UPGRADE_MAX || p.tok < c) return false; p.up[k] = lv + 1; p.tok -= c; return true; });
  if (!ok) return false;
  if (NET.run) netSend({ t: "up", u: UPG });
  if (S.upOffer) S.upOffer.got = { k, t: UI.t };
  if (UI.scr === "upgrade" && !UPGRADE_KEYS.some(upCan)) UI.focus = "up_done"; // nothing more to buy: ДАЛЕЕ
  return true;
}
// the upgrade screen: after a death when there is something to spend, or on demand (force: the УЛУЧШЕНИЯ button)
function upOpen(force) {
  const p = progLoad();
  if (!force && !(p.tok > 0 && upLeft())) { finishUpgrade(); return; }
  S.upOffer = { got: null }; uiGo("upgrade", { focus: "up_" + (UPGRADE_KEYS.find(upCan) || "") }); if (!UPGRADE_KEYS.some(upCan)) UI.focus = "up_done";
  IN.mouse = false; if (document.pointerLockElement) document.exitPointerLock();
}
function finishUpgrade() {
  S.upOffer = null;
  if (NET.run) { if (document.pointerLockElement) document.exitPointerLock(); uiGo(null); } else uiGo("over");
}
function upDone() { finishUpgrade(); if (NET.run) lockPointer(); } // co-op: back to the defeat screen without a cursor (the next run keeps mouse-look)
function addTrauma(a) { S.trauma = Math.min(1, S.trauma + a); }
const bar = () => Math.floor(S.steps / 16);
function nextTheme() { const c = [0, 1, 2, 3, 4, 5].filter((t) => t !== S.ti && t !== S.hist[S.hist.length - 2]); return pick(c); }
function changeLevel(ti, o = {}) {
  const keep = o.keep || { x: P.x, z: P.z };
  applyLevel(buildLevel(ti, { keep, storm: ti === 7 }), o);
}
// install an already-built level (SP builds it locally; co-op builds it from the server's seed/keeps)
function applyLevel(L, o = {}) {
  const old = S.L, ti = L.ti; if (old && old !== L) freeLevel(old);
  S.L = L; S.ti = ti; S.hist.push(ti); if (S.hist.length > 6) S.hist.shift();
  if (!NET.run) {
    if (L.hasCeil && P.y + 1.8 > L.ceilH) P.y = Math.max(0, L.ceilH - 1.8);
    const gh = groundH(L, P.x, P.z, PR * 0.85, P.y + 1, 0); if (P.y < gh) P.y = gh; P.cy = P.y;
    relocateEnemies(); buildFlowField(); S.ffT = 0;
  }
  for (let i = VX.n - 1; i >= 0; i--) { if (cellH(L, Math.floor(VX.x[i]), Math.floor(VX.z[i])) > VX.y[i]) killVoxel(i); else VX.sleep[i] = 0; }
  S.picks = S.picks.filter((p) => cellH(L, Math.floor(p.x), Math.floor(p.z)) < 0.5);
  if (!o.tape) { AUDIO.setZone(ZONE_KEYS[ti], o.at, o.instant || !(S.mode === "play" || S.mode === "pause")); AUDIO.setAmbience(L.th.amb); } AUDIO.setUnderwater(ti === 6); // tape world: the boss music keeps playing
  S.palT = L.th.palRGB;
  TAPE.on = false; if (!NET.run && !o.tape && !o.fresh && (S.mode === "play" || S.mode === "pause")) tapeZoneSP(L);
  if (!NET.run && !o.tape && !o.fresh && S.mode === "play" && old && old !== L && old.ti !== SHOP_TI && L.ti !== 7) { coinAdd(BALANCE.coins.zone, "z"); if (sodaZone(WP)) itemFx("sx"); } // solo: every survived zone pays (leaving the shop does not; the storm swap is the same boss fight) - same kinds as the server; a glass of soda lasts N of them
  if (!o.quiet) { S.banner = { t: 0, a: themeName(L.th), b: themeSub(L.th) }; S.flash = Math.max(S.flash, 0.55); S.flashCol = L.th.palRGB[0].slice(); S.gPulse = 1; addTrauma(0.22); }
  if (ti === 6) initFauna(); if (ti === 7) initRain();
}
function startGame() {
  AUDIO.init(); applyVolumes(); IN.keys.clear(); IN.mouse = false; if (typeof touchClear === "function") touchClear(); tapeReset(); f11Arm("sp"); bossLaserOff(); // a laser of the previous run must not keep humming
  EN.length = 0; clearFX(); Object.assign(S, { score: 0, kills: 0, combo: 0, comboT: 0, maxCombo: 0, time: 0, steps: 0, loop: 0, shotsFired: 0, picks: [], fbs: [], rings: [], pops: [], hurtDirs: [], boss: null, bossSeq: null, wave: null, bossLight: null,
    trauma: 0, flash: 0, hurt: 0, flood: 0, floodY: 0, slowT: 0, timeScale: 1, deadT: 0, banner: null, warn: null, bossKills: 0, diff: 1, spawnCd: 1.5, hist: [], victory: null, over: null, freezeT: 0, tapeMsg: null });
  S.rockets.length = 0;
  S.cyc = { next: 6, count: 0, waveAt: randi(3, 4), bossAt: 8, whoosh: false, shopIn: BALANCE.shop.first, shops: 0, sy: -1, ds: -1 };
  S.trans.length = 0; S.trans.push(S.muzzle);
  resetPlayer(28, 28, Math.random() * TAU); resetWeapons(); S.ti = -1; railChargeSnd(false);
  S.grens = []; S.shop = null; coinsReset(); // a new run always starts with 0 coins and no shop items (fresh: its first level is not a survived zone, even when restarted mid-run)
  changeLevel(0, { keep: { x: 28, z: 28 }, fresh: true }); S.pal = S.palT.map((c) => c.slice());
  if (AUDIO.ok()) AUDIO.startMusic();
  for (let i = 0; i < 6; i++) spawnRandomEnemy();
  S.mode = "play"; uiGo(null); tapeZoneSP(S.L);
  if (typeof TOUCH !== "undefined" && TOUCH.on && typeof R !== "undefined" && typeof hudFeed === "function" && /swiftshader|llvmpipe|softpipe|software/i.test(R.gpu || "")) hudFeed("WEBGL: " + (typeof gpuShort === "function" ? gpuShort() : "SOFT") + " · " + LOC.game.softRender, PAL.red);
}
// what the next regular zone change will be (solo): "boss" / "flood" / "shop" / "shift"
function soloNextKind() { const c = S.cyc; if (!c) return "shift"; const n = c.count + 1; return n >= c.bossAt ? "boss" : n >= c.waveAt ? "flood" : c.shopIn <= 1 ? "shop" : "shift"; }
function doShift() {
  const c = S.cyc; c.count++; c.whoosh = false; c.shopIn--;
  if (c.count >= c.bossAt) { startBossSeq(); return; }
  if (c.count >= c.waveAt) { c.waveAt = c.count + randi(3, 4); startWave(); return; }
  if (c.shopIn <= 0) { shopEnterSP(c.next * 16); return; } // LEVEL SHOP instead of this change (never instead of a wave / the boss)
  changeLevel(nextTheme(), { at: c.next * 16 }); c.next = bar() + pick([6, 8]); AUDIO.sting("shift");
}
// LEVEL SHOP (solo): safe boundary - every enemy, projectile, pickup and the cassette are gone, the player stands at the entrance
function shopEnterSP(at) {
  const c = S.cyc; c.shopIn = randi(BALANCE.shop.every[0], BALANCE.shop.every[1]); c.shops++; WP.tokV = 0;
  EN.length = 0; S.picks = []; S.fbs = []; S.rings = []; S.grens = []; S.rockets = []; S.freezeT = 0; tapeReset(); bossLaserOff();
  const sp = shopSpawnPos(0, 1); Object.assign(P, { x: sp.x, z: sp.z, y: 0, cy: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, slideT: 0, inv: Math.max(P.inv, 1) });
  changeLevel(SHOP_TI, { at, keep: sp, quiet: true });
  c.sy = offerPick(c.sy, BALANCE.items.soda.syrups.length, Math.random()); c.ds = offerPick(c.ds, BALANCE.shopSlots.length, Math.random()); // never the same as last visit
  S.shop = { at, end: at + BALANCE.shop.steps, n: c.shops, sy: c.sy, ds: c.ds };
  shopEnterFx(c.shops);
}
function shopExitSP() {
  const a = S.shop; S.shop = null; changeLevel(nextTheme(), { at: a.end }); S.cyc.next = bar() + pick([6, 8]); S.cyc.whoosh = false; AUDIO.sting("shift"); shopExitFx();
}
function updateCycle(dt) {
  sceneHoldStep(S);
  let target = -1;
  if (S.wave) { updateWave(dt); if (S.wave && S.wave.phase === 1) target = S.wave.end; }
  else if (S.bossSeq) updateBossSeq(dt);
  else if (S.shop) { target = S.shop.end; if (S.steps >= target) shopExitSP(); }
  else { target = S.cyc.next * 16; if (S.steps >= target) doShift(); }
  // tell the music where the next zone change lands (fill + riser in the bar before it)
  const zc = S.wave ? (S.wave.phase === 0 ? S.wave.start + 32 : S.wave.end) : S.bossSeq ? (S.bossSeq.phase === 0 ? S.bossSeq.at : -1) : target;
  if (zc > 0 && zc - S.steps < 20 && zc - S.steps > 0) AUDIO.prepZone(zc);
  let g = 0; if (target > 0) { const rem = target - S.steps; if (rem < 8 && rem > 0) g = (1 - rem / 8) * 0.5; if (rem < 3 && !S.cyc.whoosh) { S.cyc.whoosh = true; AUDIO.whoosh(); } }
  S.glitch = Math.max(g, S.gPulse);
}
function startWave() {
  const st = bar() * 16; S.wave = { phase: 0, start: st, yaw: P.yaw, floodT: -1, end: 0, p: 0 };
  S.warn = { txt: LOC.game.tideWarn, t: 3.6 }; AUDIO.rumble(3.5, 0.9); AUDIO.sting("danger"); S.flash = 0.3; S.flashCol = [0.6, 0.9, 1];
}
function updateWave(dt) {
  const w = S.wave;
  if (w.phase === 0) {
    const p = clamp((S.steps - w.start) / 32, 0, 1); w.p = p; addTrauma(dt * (0.12 + p * 0.7));
    if (p >= 1 && w.floodT < 0) { w.floodT = 0; AUDIO.crash(1.2); AUDIO.explode(P.x, P.z, 0.7); addTrauma(1); }
    if (w.floodT >= 0) { w.floodT += dt; S.flood = Math.min(1, w.floodT / 0.32); }
    waveUpdate(dt);
    if (w.floodT >= 0) {
      if (w.floodT >= 0.32) { changeLevel(6, { at: w.start + 32 }); S.floodY = 0; w.phase = 1; w.end = (bar() + 6) * 16; P.vy = 1.5; S.flash = 0.6; S.flashCol = [0.7, 1, 1]; } }
  } else {
    S.flood = Math.max(0, S.flood - dt * 1.4);
    if (S.steps >= w.end) { S.wave = null; S.flood = 0; changeLevel(nextTheme(), { at: w.end }); S.flashCol = [0.85, 1, 1]; AUDIO.splash ? AUDIO.splash() : AUDIO.whoosh(); AUDIO.sting("shift"); S.cyc.next = bar() + pick([6, 8]); }
  }
}
function startBossSeq() {
  const st = bar() * 16; S.bossSeq = { phase: 0, warnAt: st + 16, at: st + 32, warned: false }; changeLevel(0, { at: st });
}
function updateBossSeq(dt) {
  const q = S.bossSeq;
  if (q.phase === 0) {
    if (S.steps >= q.warnAt && !q.warned) { q.warned = true; S.warn = { txt: LOC.game.breachWarn, t: 3.2 }; AUDIO.rumble(1.8, 1); AUDIO.sting("danger"); AUDIO.roar(P.x + 10, P.z, 1.6); }
    if (q.warned) { S.lightsOut = 1; addTrauma(dt * 0.7); if (Math.random() < dt * 22) spawnDebris(1, 9, 2.4, 2.9); }
    if (S.steps >= q.at) {
      S.lightsOut = 0; changeLevel(7, { quiet: true, at: q.at }); spawnDebris(130, 12, 3, 10); S.flash = 1; S.flashCol = [1, 0.9, 0.75]; addTrauma(1); AUDIO.crash(1.3); AUDIO.thunder();
      S.banner = { t: 0, a: LOC.game.levelZero, b: LOC.game.breachSub, pri: 45 }; S.gPulse = 1; spawnBoss(); q.phase = 1; S.ltCd = 1.2;
    }
  } else if (q.phase === 2 && S.steps >= q.endAt) {
    S.bossSeq = null; S.boss = null; S.loop++; const c = S.cyc; c.count = 0; c.waveAt = randi(2, 3); c.bossAt = 8; c.next = bar() + 1; c.whoosh = false;
  }
}
function onBossDead() {
  const q = S.bossSeq; if (q) { q.phase = 2; q.endAt = (bar() + 4) * 16; }
  for (const e of EN.slice()) killEnemy(e, 0, 0, false, true);
  S.rockets.length = 0;
  S.banner = null; S.victory = { at: S.real, loop: S.loop + 1 }; AUDIO.setZone("victory", (bar() + 1) * 16);
  coinAdd(BALANCE.coins.boss, "b"); // victory: the run goes on (next loop) - coins and LEVEL SHOP items are kept until the run ends
}
function bossName() { return (S.boss ? S.boss.kind : S.bossKind) === "cassette" ? LOC.cass.name : LOC.boss.archon; }
// BONE ARCHON below half HP: the music adds its rage layer (switches on bar lines)
function bossRage() { const b = S.boss; return !!(b && b.enraged && !b.gone && b.state !== "dying" && b.state !== "descend"); }
function playerDie() { bossLaserOff(); P.dead = true; S.rockets.length = 0; S.deadT = 0; S.slowT = 1.4; AUDIO.crash(0.6); S.flash = 0.5; S.flashCol = [0.6, 0, 0]; IN.mouse = false; }
function gameOver() {
  const runCoins = S.runCoins | 0; S.mode = "over"; S.rockets.length = 0; if (document.pointerLockElement) document.exitPointerLock(); tapeReset(); wClearItems(WP); railChargeSnd(false); S.grens = []; S.shop = null; bossLaserOff(); coinsReset(); // death ends the run: coins + items are gone
  let best = 0; try { best = +(localStorage.getItem("lr_best") || 0); } catch (e) {} const nb = S.score > best; if (nb) try { localStorage.setItem("lr_best", S.score); } catch (e) {}
  S.over = { score: S.score, kills: S.kills, time: S.time, maxCombo: S.maxCombo, bossKills: S.bossKills, best: Math.max(best, S.score), nb, loop: S.loop, coins: runCoins };
  AUDIO.intensity = 0; upOpen();
}
function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s; }
function updateSpawning(dt) {
  if (S.noSpawn || S.shop || (S.bossSeq && S.bossSeq.phase === 2)) return; // shops and the boss victory interlude stay clear
  S.diff = 1 + S.time / 80 + S.loop * 0.7;
  let target = Math.min(ENEMY_CAP, Math.floor(9 + S.diff * 4)); if (S.boss) target = Math.min(target, 8 + S.loop * 3); if (S.L.ti === 6) target = Math.floor(target * 0.6);
  S.spawnCd -= dt; if (EN.length < target && S.spawnCd <= 0) { spawnRandomEnemy(); S.spawnCd = Math.max(0.12, 0.6 / S.diff); }
}
// clock synced with the procedural music (a frame hitch < 1 bar: the game clock catches up instead of rewinding the song)
function syncMusic() {
  if (!AUDIO.ok()) return; AUDIO.stopMusic(); const sd = AUDIO.stepDur, st = Math.ceil(S.steps) + 1;
  AUDIO.t0 = AUDIO.ctx.currentTime + 0.08 - st * sd; AUDIO.step = st; AUDIO.nextStep = AUDIO.t0 + st * sd; AUDIO.playing = true; AUDIO.timer = setInterval(() => AUDIO.tick(), 25); AUDIO.tick();
}
function updateClock(rdt) {
  if (S.manual) { S.steps += rdt / STEP_DUR; return; }
  if (AUDIO.ok() && AUDIO.playing) { const sp = AUDIO.songPos(), d = sp - S.steps; if (d > 3 && d < 16 && S.steps > 0) S.steps = sp; else if (Math.abs(d) > 3) syncMusic(); else S.steps += Math.max(0, rdt / STEP_DUR + d * Math.min(1, rdt * 10)); }
  else { S.steps += rdt / STEP_DUR; if (AUDIO.ok() && !AUDIO.playing) syncMusic(); }
}
function tick(rdt) {
  S.real += rdt; tickGame(rdt); sndFrame();
}
function tickGame(rdt) {
  if (NET.run && (S.mode === "play" || S.mode === "pause")) netTick(rdt);
  else if (S.mode === "play") {
    if (S.slowT > 0) { S.slowT -= rdt; S.timeScale += (0.28 - S.timeScale) * Math.min(1, rdt * 10); } else S.timeScale += (1 - S.timeScale) * Math.min(1, rdt * 4);
    const dt = rdt * S.timeScale; S.time += dt;
    updateClock(rdt);
    if (!P.dead) { const k = 0.0022 * SETTINGS.sens; P.yaw -= IN.dx * k; P.pitch = clamp(P.pitch - IN.dy * k * (SETTINGS.invert ? -1 : 1), -1.53, 1.53); }
    if (!P.dead && typeof autoAimStep === "function") autoAimStep(dt);
    if (!P.dead) playerInputBuffers();
    // КАССЕТНИК rewind: bodies, enemies and projectiles are driven by the history buffer (only looking around stays live)
    const rw = cassRewinding(S.boss);
    const n = dt > 1 / 45 ? 2 : 1; if (!rw) for (let i = 0; i < n; i++) { if (!P.dead) updatePlayer(dt / n); else { P.vx *= 0.9; P.vz *= 0.9; } }
    if (P.dead) { S.deadT += rdt; if (S.deadT > 1.7) gameOver(); }
    if (!rw) { updateWeapons(dt); updateGrens(dt); updateRockets(dt); }
    shopFrame(); if (kh("KeyE")) usePress(); // aim + [E]: LEVEL SHOP goods, LOST TAPE
    S.ffT -= dt; if (S.ffT <= 0) { S.ffT = 0.15; buildFlowField(); }
    tapeUpdate(dt);
    if (S.freezeT > 0) { for (const e of EN) e.flash = Math.max(0, e.flash - dt); } // LOST TAPE: regular enemies are paused
    else if (!rw) { updateEnemies(dt); if (!P.dead) updateSpawning(dt); } // no new spawns while the tape rewinds
    if (S.boss) updateBoss(dt); if (!cassRewinding(S.boss)) updateBossProjectiles(dt);
    updateVoxels(dt); updateParts(dt); updateTracers(dt); itemsFrame(dt); updateLights(dt); updatePicks(dt);
    if (S.L.ti === 6) updateFauna(dt); if (S.L.ti === 7) { updateRain(dt); S.ltCd -= dt; if (S.ltCd <= 0) { S.ltCd = rand(2.5, 6.5); S.lt = 1; S.flash = Math.max(S.flash, 0.45); S.flashCol = [0.85, 0.9, 1]; AUDIO.thunder(); if (Math.random() < 0.5) S.lt2 = 0.14; } }
    if (S.lt2 > 0) { S.lt2 -= dt; if (S.lt2 <= 0) S.lt = 0.8; }
    S.lt = Math.max(0, S.lt - dt * 3.2); S.ltK = S.lt * (0.6 + 0.4 * Math.random());
    updateCycle(dt);
    S.comboT -= dt; if (S.comboT <= 0) S.combo = 0;
    S.hitT -= rdt; S.killT -= rdt; S.healT -= rdt; S.bossHitT -= rdt; S.armT -= rdt; S.takeT -= rdt; S.hurt = Math.max(0, S.hurt - rdt * 1.1); S.flash = Math.max(0, S.flash - rdt * 2.6); S.gPulse = Math.max(0, S.gPulse - rdt * 2.2);
    if (S.banner) { S.banner.t += rdt; if (S.banner.t > 2.6) S.banner = null; } if (S.warn) { S.warn.t -= rdt; if (S.warn.t <= 0) S.warn = null; }
    for (let i = S.pops.length - 1; i >= 0; i--) { S.pops[i].t -= rdt; S.pops[i].y += rdt * 0.8; if (S.pops[i].t <= 0) S.pops.splice(i, 1); }
    for (let i = S.hurtDirs.length - 1; i >= 0; i--) { S.hurtDirs[i].t -= rdt; if (S.hurtDirs[i].t <= 0) S.hurtDirs.splice(i, 1); }
    if (S.palT) for (let k = 0; k < 2; k++) for (let j = 0; j < 3; j++) S.pal[k][j] += (S.palT[k][j] - S.pal[k][j]) * Math.min(1, rdt * 5);
    AUDIO.intensity = clamp(EN.length / 30 + S.combo / 20, 0, 1); AUDIO.rage = bossRage();
    AUDIO.listener(P.x, P.z, Math.cos(P.yaw), -Math.sin(P.yaw));
  } else if (S.mode === "menu" || S.mode === "lobby") {
    S.time += rdt; S.steps += rdt / STEP_DUR; P.yaw += rdt * 0.12; P.pitch = Math.sin(S.real * 0.2) * 0.08; updateVoxels(rdt); updateParts(rdt);
    S.flash = Math.max(0, S.flash - rdt * 2); S.gPulse = Math.max(0, S.gPulse - rdt * 2); S.glitch = S.gPulse;
    if (S.real - (S.menuShift || 0) > 9) { S.menuShift = S.real; changeLevel(pick([0, 1, 2, 3, 4, 5].filter((t) => t !== S.ti)), { keep: { x: 28, z: 28 }, quiet: true }); S.palT = S.L.th.palRGB; S.gPulse = 1; }
    if (S.palT) for (let k = 0; k < 2; k++) for (let j = 0; j < 3; j++) S.pal[k][j] += (S.palT[k][j] - S.pal[k][j]) * Math.min(1, rdt * 5);
  }
  S.trauma = Math.max(0, S.trauma - rdt * 1.5); // shake fades in every mode: death/over/lobby/pause must not keep a boss hit's trauma
  IN.hit.clear(); IN.dx = 0; IN.dy = 0; IN.wheel = 0;
}
