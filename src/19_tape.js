// ===== LOST TAPE (ПОТЕРЯННАЯ КАССЕТА) — the new mechanic, solo + co-op =====
// Sometimes a VHS cassette appears in a normal zone. It "tracks": beeps faster and the HUD signal meter fills
// as you get closer. Whoever looks at it and presses E (v1.4: no auto pickup) pauses the tape: every regular enemy freezes for BALANCE.tape.freeze s
// (REC → ▮▮ PAUSE OSD, VHS pause distortion, tape-stop sound, muffled music, then ▶ PLAY).
// Solo: simulated here. Co-op: the server owns spawn/pickup/freeze and sends tp / tg / tx events.
const TAPE = { on: false, id: 0, x: 0, y: 0, z: 0, t: 0, sig: 0, beepT: 0, at: -1, was: false, force: false };
function tapeReset() { TAPE.on = false; TAPE.at = -1; TAPE.sig = 0; S.freezeT = 0; S.tapeMsg = null; AUDIO.tapeTrack(false); if (TAPE.was) { TAPE.was = false; AUDIO.tapeFx(false); } }
// co-op: the freeze is judged on the render (playout) clock CR.rt — enemies are drawn at CR.rt, so the
// tape-stop sound, the PAUSE look and the visibly frozen enemies all start/end on the same frame
function tapeFreezeLeft() {
  if (!NET.run) return Math.max(0, S.freezeT || 0);
  if (!CR.frz) return 0; const t = CR.rt || sNow(); if (t < CR.frz - BALANCE.tape.freeze * 1000) return 0; return Math.max(0, (CR.frz - t) / 1000);
}
// 0..1 strength of the "paused tape" look (fast attack, short release)
function tapeK() { const f = tapeFreezeLeft(); if (f <= 0) return 0; return clamp((BALANCE.tape.freeze - f) / 0.15, 0, 1) * clamp(f / 0.35, 0, 1); }
// solo: maybe schedule a cassette for the zone that was just installed
function tapeZoneSP(L) {
  TAPE.on = false; TAPE.at = -1; const B = BALANCE.tape;
  if (L.ti > 5 || S.wave || S.bossSeq || S.boss) return;
  if (TAPE.force || Math.random() < B.chance) TAPE.at = S.time + rand(B.delay[0], B.delay[1]);
}
function tapeSpawnSP() {
  const L = S.L, n = L.N, B = BALANCE.tape; if (!FF || FF.length !== n * n) { TAPE.at = S.time + 0.3; return; }
  for (let k = 0; k < 400; k++) {
    const x = randi(1, n - 2), z = randi(1, n - 2), i = z * n + x, d = FF[i] / 2;
    if (FF[i] < 0 || d < B.minDist || d > B.maxDist || L.topH[i] > 0.45) continue;
    tapeSet(0, x + 0.5, L.topH[i], z + 0.5); return;
  }
  TAPE.at = S.time + 0.5; // try again shortly
}
function tapeSet(id, x, y, z) { Object.assign(TAPE, { on: true, id, x, y, z, t: 0, beepT: 0.4, at: -1 }); }
function tapeUpdate(dt) {
  const B = BALANCE.tape, mp = NET.run;
  if (!mp) { if (S.freezeT > 0) S.freezeT = Math.max(0, S.freezeT - dt); if (!TAPE.on && TAPE.at >= 0 && S.time >= TAPE.at) tapeSpawnSP(); }
  if (TAPE.on) {
    TAPE.t += dt; const d = Math.hypot(TAPE.x - P.x, TAPE.z - P.z);
    TAPE.sig = clamp(1 - (d - 1.5) / (B.maxDist + 4), 0.04, 1);
    TAPE.beepT -= dt; if (TAPE.beepT <= 0) { TAPE.beepT = lerp(1.3, 0.12, TAPE.sig * TAPE.sig); AUDIO.tapeBeep(TAPE.sig, TAPE.x, TAPE.z); }
    // v1.4: no auto pickup - look at the cassette and press E (24_shop.js usePress; co-op {t:"use", k:"tape"})
  }
  AUDIO.tapeTrack(TAPE.on, TAPE.sig, TAPE.x, TAPE.z); // continuous tracking hum while a cassette is out
  const fr = tapeFreezeLeft() > 0;
  if (fr !== TAPE.was) { TAPE.was = fr; AUDIO.tapeFx(fr); if (fr) AUDIO.tapeStop(S.real - (TAPE.grabAt || -9) < 0.12 ? 0.12 : 0.02); else AUDIO.tapePlay(); }
}
function tapeGrabFx(by) {
  const x = TAPE.x, y = TAPE.y + 0.4, z = TAPE.z; TAPE.on = false;
  for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU; spawnSpark(x, y, z, Math.cos(a) * rand(1.5, 4), rand(1, 4), Math.sin(a) * rand(1.5, 4), i % 2 ? [0.95, 0.83, 0.23] : [0.93, 0.55, 0.13], 0.6, 0.03); }
  addLight(x, y + 0.5, z, 1, 0.85, 0.3, 4, 9, 0.5);
  AUDIO.tapeGrab(x, z); TAPE.grabAt = S.real; S.tapeMsg = { at: S.real, by: by || "" }; S.flash = Math.max(S.flash, 0.22); S.flashCol = [0.95, 0.85, 0.4]; S.gPulse = Math.max(S.gPulse, 0.5);
}
function tapeGrabSP() { const B = BALANCE.tape; S.pops.push({ x: TAPE.x, y: TAPE.y + 1.1, z: TAPE.z, txt: "+" + B.score, t: 1.1 }); S.score += B.score; S.freezeT = B.freeze; tapeGrabFx(""); coinAdd(BALANCE.coins.tape, "t"); }
// co-op events from the server
function tapeEvent(e) {
  if (e.e === "tp") { tapeSet(e.i, e.x / 100, e.y / 100, e.z / 100); }
  else if (e.e === "tg") { if (!(TAPE.on && TAPE.id === e.i)) { TAPE.x = P.x; TAPE.y = P.y; TAPE.z = P.z; }
    if (e.p === NET.id) S.pops.push({ x: TAPE.x, y: TAPE.y + 1.1, z: TAPE.z, txt: "+" + BALANCE.tape.score, t: 1.1 });
    CR.frz = e.u; tapeGrabFx(pname(e.p)); }
  else if (e.e === "tx") { if (TAPE.id === e.i) TAPE.on = false; }
}
// 3D: a small VHS cassette with a faint tracking beam
function drawTape() {
  if (!TAPE.on || !S.L) return; const t = TAPE.t, x = TAPE.x, z = TAPE.z, y = TAPE.y + 0.42 + Math.sin(t * 2.6) * 0.07, yaw = t * 1.1, pulse = 0.6 + 0.4 * Math.sin(S.real * (4 + TAPE.sig * 10));
  probeAt(S.L, x, z, _probe); const lr = _probe[0] * 0.8 + 0.15, lg = _probe[1] * 0.8 + 0.15, lb = _probe[2] * 0.8 + 0.15;
  m4.fromTY(_pm, x, y, z, yaw); m4.rotX(_pm, 0.35); m4.scale(_pm, 0.42, 0.07, 0.26); R.cube.push(_pm, 0.08, 0.08, 0.07, 0, lr, lg, lb, T.white);
  m4.fromTY(_pm, x, y, z, yaw); m4.rotX(_pm, 0.35); m4.translate(_pm, 0, 0.037, -0.02); m4.scale(_pm, 0.3, 0.01, 0.12); R.cube.push(_pm, 0.95, 0.83, 0.23, 1.6 * pulse, 0, 0, 0, T.white);
  for (const sx of [-0.09, 0.09]) { m4.fromTY(_pm, x, y, z, yaw); m4.rotX(_pm, 0.35); m4.translate(_pm, sx, 0.038, 0.06); m4.scale(_pm, 0.055, 0.012, 0.055); R.cube.push(_pm, 0.85, 0.82, 0.7, 0.8, 0, 0, 0, T.white); }
  beamMatrix(_pm, x, TAPE.y + 0.05, z, x, TAPE.y + 2.2, z, 0.03, 0.03); R.add.push(_pm, 0.95, 0.75, 0.2, 0.7 * pulse, 0, 0, 0, T.white);
  m4.fromTY(_pm, x, TAPE.y + 0.03, z, -t); m4.scale(_pm, 0.8, 0.02, 0.8); R.add.push(_pm, 0.93, 0.55, 0.13, 0.5 * pulse, 0, 0, 0, T.flash);
  if (SHOP.aim && SHOP.aim.kind === "tape") { const k = 0.6 + 0.4 * Math.sin(S.real * 9); // aimed: E-hint highlight ring
    for (let j = 0; j < 2; j++) { m4.fromTY(_pm, x, y, z, S.real * (j ? -2 : 3)); m4.scale(_pm, 0.62 + j * 0.12, 0.012, 0.62 + j * 0.12); R.add.push(_pm, 1, 0.86, 0.35, (1.4 - j * 0.5) * k, 0, 0, 0, T.flash); } }
}
// per-frame audio state (SP + co-op): tracking hum off outside play, low-HP alarm with hysteresis (on < 25 HP, off > 30 HP)
const SND = { hp: false };
function sndFrame() {
  const mp = NET.run, live = S.mode === "play" || (mp && S.mode === "pause");
  if (!live || !TAPE.on) AUDIO.tapeTrack(false);
  const act = live && (mp ? !CR.dead && !CR.downed && !CR.spec && !CR.defeat && !CR.results : !P.dead && S.mode === "play"), hp = P.hp;
  if (!act || hp <= 0) SND.hp = false; else if (SND.hp) { if (hp > 30) SND.hp = false; } else if (hp < 25) SND.hp = true;
  AUDIO.lowHp(SND.hp ? clamp((30 - hp) / 26, 0.15, 1) : 0);
}
