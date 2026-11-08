// ===== Cassette client visuals (the shared FSM stays in 11b) =====
// Damage confirmation is separate from the local speed preview: co-op HP is authoritative.
function cassPauseHit() {
  const b = S.boss; if (!cassIs(b) || b.gone) return;
  b.pauseHitUntil = S.real + 0.35;
}
function cassPauseStatus(b, p, now) {
  if (!cassIs(b) || b.gone || b.state !== "fight" || b.attack !== "pause_frame" || p.dead) return null;
  const C = BALANCE.cassette.pause, dur = b.enraged ? C.durEnr : C.dur;
  const active = b.aim.on, left = Math.max(0, (active ? C.tele + dur : C.tele) - b.ast);
  return { active, left, progress: clamp(left / (active ? dur : C.tele), 0, 1),
    moving: Math.hypot(p.vx, p.vz) > C.spd, hit: now < b.pauseHitUntil };
}
function drawCassPauseHud(c) {
  if (S.mode !== "play" || (NET.run && (CR.dead || CR.spec || CR.downed))) return;
  const f = cassPauseStatus(S.boss, P, S.real); if (!f) return;
  const w = Math.min(220, UI.W - 2 * U_M), x = (UI.W - w) / 2, y = U_M + 44;
  let col = PAL.yel;
  if (f.active) col = f.moving ? PAL.red : PAL.grnL;
  if (f.hit) col = PAL.red;
  c.fillStyle = "rgba(0,0,0,0.85)"; c.fillRect(x - 3, y - 3, w + 6, 38);
  c.fillStyle = col; c.fillRect(x - 3, y - 3, 2, 38);
  const title = f.active ? "НЕ ДВИГАТЬСЯ · " + f.left.toFixed(1) + " С" : "ЗАМРИ ЧЕРЕЗ " + f.left.toFixed(1) + " С";
  let state = "ОСТАНОВИСЬ ДО ПРОВЕРКИ";
  if (f.active) state = f.moving ? "ДВИЖЕНИЕ - ОПАСНО" : "СТОИШЬ - БЕЗОПАСНО";
  if (f.hit) state = "УРОН ЗА ДВИЖЕНИЕ";
  txt(c, title, UI.W / 2, y, col, { al: 0.5, maxW: w });
  txt(c, state, UI.W / 2, y + 11, col, { al: 0.5, maxW: w });
  c.fillStyle = PAL.gryD; c.fillRect(x, y + 26, w, 3);
  c.fillStyle = col; c.fillRect(x, y + 26, Math.round(w * f.progress), 3);
  if (f.active) { c.fillStyle = f.moving ? "rgba(255,70,35,0.45)" : "rgba(110,230,185,0.35)";
    if (f.hit) c.fillStyle = "rgba(255,45,25,0.8)";
    c.fillRect(0, 0, UI.W, 2); c.fillRect(0, UI.H - 2, UI.W, 2); c.fillRect(0, 0, 2, UI.H); c.fillRect(UI.W - 2, 0, 2, UI.H); }
  reserve(x - 3, y - 3, w + 6, 38);
}
const CASS_SND = { rw: null };
function cassSndOff() { for (const k of ["rw"]) { const s = CASS_SND[k]; if (s) { try { s.stop(); } catch (e) {} CASS_SND[k] = null; } } }
// one-shot phase / attack FX (solo: from the FSM; co-op: from the server's cp / ca events - never from snapshots)
function cassPhaseFx(ph) {
  const b = S.boss, x = b ? b.x : 28, z = b ? b.z : 28, L = LOC.cass;
  if (ph === "insert") { AUDIO.cassInsert(x, z); S.warn = { txt: L.insert, t: 1.4 }; S.gPulse = Math.max(S.gPulse, 0.5); }
  else if (ph === "rage_play") { AUDIO.rageAlarm(); S.warn = { txt: L.rage, t: 1.6 }; S.flash = 0.35; S.flashCol = [1, 0.08, 0.06]; S.gPulse = 1; addTrauma(0.3); }
  else if (ph === "eject_dark") { AUDIO.cassEject(x, z); S.flash = 0.25; S.flashCol = [0.3, 0.3, 0.6]; }
  else if (ph === "pull_tape") { AUDIO.capstan(x, z); AUDIO.tapeSqueal(x, z); S.warn = { txt: L.rewind, t: 1.4 }; }
  else if (ph === "rewind_active") { S.gPulse = 1; S.flash = 0.3; S.flashCol = [0.4, 1, 1]; }
  else if (ph === "return_tape") { AUDIO.tapeSqueal(x, z); S.warn = { txt: L.ret, t: 1.3 }; }
}
function cassAttackFx(a, mine) { // telegraph start (everybody is warned: all three attacks hit an area)
  const b = S.boss, x = b ? b.x : 28, z = b ? b.z : 28, L = LOC.cass;
  if (a === "pause_frame") { AUDIO.charge(); S.warn = { txt: L.pause, t: 1.6 }; }
  else if (a === "fast_forward") { AUDIO.capstan(x, z); S.warn = { txt: mine ? L.ffMe : L.ff, t: 1.0 }; }
  else if (a === "tape_lash") { AUDIO.tapeSqueal(x, z); S.warn = { txt: L.lash, t: 1.2 }; }
}
function cassActFx(b) { // the damaging part starts (rising edge of aim.on, same in solo and co-op)
  const a = b.attack;
  if (a === "pause_frame") { AUDIO.tapeStop(); S.flash = Math.max(S.flash, 0.3); S.flashCol = [0.8, 0.8, 0.85]; }
  else if (a === "fast_forward") { AUDIO.ffWhir(b.x, b.z); addTrauma(0.45); }
  else if (a === "tape_lash") { AUDIO.tapeLash(b.x, b.z); addTrauma(0.3); }
}
function cassWorldFx() { S.flash = Math.max(S.flash, 0.7); S.flashCol = [1, 0.2, 0.8]; S.gPulse = 1; addTrauma(0.35); AUDIO.cassEject(28, 28); }
function cassLandFx(b) { addTrauma(0.9); AUDIO.crash(1); S.flash = 0.6; S.flashCol = [1, 0.2, 0.6]; for (let i = 0; i < 50; i++) { const a = Math.random() * TAU; addVoxel(b.x + Math.cos(a) * 2.5, 0.3, b.z + Math.sin(a) * 2.5, Math.cos(a) * rand(4, 10), rand(2, 7), Math.sin(a) * rand(4, 10), rand(0.15, 0.35), 0.35, 0.3, 0.2, 0, rand(2, 4), T.carpet); } }
// per-frame visuals: light, looping sounds by state (no restart per snapshot), rewind shake, dying sparks
function cassFrame(b, dt) {
  if (!b || b.gone) { cassSndOff(); return; }
  const rw = cassRewinding(b), on = b.state === "fight" && !!b.attack && b.aim.on;
  if (rw && !CASS_SND.rw) CASS_SND.rw = AUDIO.vhsRewind(); else if (!rw && CASS_SND.rw) { try { CASS_SND.rw.stop(); } catch (e) {} CASS_SND.rw = null; }
  if (on && !b._on) cassActFx(b); b._on = on;
  if (rw) addTrauma(dt * 0.25);
  const m = b.screenMode, e = b.eyes[0];
  if (S.bossLight) { const c = m === "rage" ? [1, 0.08, 0.06] : m === "rewind" ? [0.3, 1, 1] : m === "sceneB" ? [0.35, 0.3, 0.7] : m === "sceneA" ? [1, 0.2, 0.8] : [1, 0.3, 0.75];
    Object.assign(S.bossLight, { x: e[0], y: e[1], z: e[2], r: c[0], g: c[1], b: c[2], i: (m === "rage" ? 3.2 + Math.sin(b.t * 25) : 2.2) + (b.enraged ? 0.6 : 0), range: 16 }); }
  if (on && b.attack === "fast_forward") { addTrauma(0.02); for (let i = 0; i < 2; i++) addPart(b.x + rand(-1, 1), rand(0.1, 0.5), b.z + rand(-1, 1), rand(-2, 2), rand(1, 3), rand(-2, 2), rand(0.3, 0.6), rand(0.15, 0.3), 1, 0.2, 0.6, 2, 16 | 32); }
  if (b.state === "descend") for (let i = 0; i < 3; i++) addPart(b.x + rand(-2, 2), b.y + rand(1, 7), b.z + rand(-2, 2), rand(-1, 1), rand(4, 9), rand(-1, 1), rand(0.4, 0.9), rand(0.2, 0.45), 1, 0.2, 0.6, 2.5, 8 | 16 | 32);
  if (m === "rage" && Math.random() < dt * 10) spawnSpark(e[0] + rand(-0.6, 0.6), e[1] + rand(-0.4, 0.4), e[2], rand(-2, 2), rand(0, 3), rand(-2, 2), [1, 0.1, 0.1], 0.3, 0.03);
  if (b.state === "dying") { b.flash = Math.random() < 0.3 ? 0.05 : 0; addTrauma(dt * 0.8);
    if (Math.random() < dt * 14) { const s = pick(b.sph); if (s) { addLight(s.x, s.y, s.z, 1, 0.3, 0.7, 4, 10, 0.2); AUDIO.staticShot(s.x, s.z); for (let i = 0; i < 10; i++) spawnSpark(s.x, s.y, s.z, rand(-8, 8), rand(-2, 9), rand(-8, 8), [1, 0.3, 0.8], 0.6, 0.06); } } }
  // environment blend (visual only, stored on the boss: gone boss = nothing to reset)
  const ph = b.state === "fight" ? b.phase : "", k = ph ? b.pt / Math.max(0.01, cassDur(b, ph)) : 0;
  const tA = (ph === "insert" && k > 0.3) || ph === "rage_play" ? 1 : 0, tB = ph === "eject_dark" || ph === "pull_tape" ? 1 : 0; // no darkening while the tape rewinds
  b.envA = (b.envA || 0) + (tA - (b.envA || 0)) * Math.min(1, dt * (tA ? 2.5 : 4)); b.envB = tB && ph === "eject_dark" ? 1 : ph === "rewind_active" || ph === "return_tape" ? 0 : (b.envB || 0) + (tB - (b.envB || 0)) * Math.min(1, dt * 2); // eject: the gloom is instant
}
const _cTint = [0, 0, 0];
function cassEnvApply() {
  const b = S.boss; if (!cassIs(b) || b.gone) return; const A = b.envA || 0, B = b.envB || 0; if (A < 0.01 && B < 0.01) return;
  const mix = (v, r, g, bb, k) => { v[0] = lerp(v[0], r, k); v[1] = lerp(v[1], g, k); v[2] = lerp(v[2], bb, k); };
  mix(ENV.ambSky, 0.55, 0.1, 0.5, A * 0.55); mix(ENV.ambGnd, 0.05, 0.4, 0.45, A * 0.5); mix(ENV.fogCol, 0.2, 0.02, 0.22, A * 0.6);
  mix(ENV.ambSky, 0.1, 0.09, 0.2, B * 0.6); mix(ENV.ambGnd, 0.05, 0.05, 0.11, B * 0.6); mix(ENV.fogCol, 0.05, 0.04, 0.1, B * 0.75);
  ENV.fog0 *= 1 - 0.5 * B; ENV.fog1 *= 1 - 0.38 * B; ENV.bakeMul *= 1 - 0.3 * B;
}
// post-process extras (stateless): {g: glitch, v: vhs, s: saturation multiplier, ca: chromatic aberration}
const _cPost = { g: 0, v: 0, s: 1, ca: 0 };
function cassPost() {
  const b = S.boss, o = _cPost; o.g = 0; o.v = 0; o.s = 1; o.ca = 0; if (!cassIs(b) || b.gone) return o;
  const A = b.envA || 0, B = b.envB || 0, en = b.enraged ? 1 : 0;
  o.s = 1 + 0.5 * A - 0.45 * B;
  if (b.state === "fight" && b.phase === "rage_play") { o.g = 0.12 + (Math.sin(b.t * (en ? 29 : 17)) > 0.6 ? 0.25 + en * 0.15 : 0); o.v = 0.2; }
  if (b.state === "fight" && b.phase === "insert") o.g = A * 0.2;
  if (cassRewinding(b)) { o.g = 0.3 + 0.15 * Math.random(); o.v = 0.45; o.ca = 1.2; o.s = 1.15; } // VHS wobble, not darker
  if (b.state === "fight" && b.attack === "pause_frame") { const k = b.aim.on ? 1 : b.charge * 0.4; o.s = 1 - 0.9 * k; o.v = Math.max(o.v, 0.5 * k); o.g = Math.max(o.g, b.aim.on ? 0.08 : 0); } // frozen frame: grey
  if (b.state === "fight" && b.phase === "pull_tape") o.v = 0.35 * b.pull;
  return o;
}
