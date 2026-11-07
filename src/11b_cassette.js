// ===== КАССЕТНИК: second boss kind (shared: solo, authoritative server, co-op display) =====
// The boss object is the same shape as BONE ARCHON's (x/y/z/yaw/hp/state/sph/eyes/mouth/hands) plus `kind: "cassette"`.
// `state` keeps the common lifecycle (descend -> fight -> dying) that hitBoss / bossSolid / HUD already understand;
// the cassette FSM lives in `phase`. Pose, cassette slot and screen are derived from (phase, pt) only, so every
// co-op client draws the same thing from the snapshot. All gameplay randomness uses the boss's own seeded RNG.
const CASS_PH = ["hold_normal", "insert", "rage_play", "eject_dark", "pull_tape", "rewind_active", "return_tape"];
// rage attacks (VHS controls, nothing in common with BONE ARCHON's laser / volley / slam ring):
// pause_frame = STOP FRAME (moving players take damage), fast_forward = ▶▶ dash and ◀◀ back, tape_lash = low tape ribbon sweeping 360° (jump it)
const CASS_ATK = ["", "pause_frame", "fast_forward", "tape_lash"];
// cassette worlds: every insert loads a random existing zone (0..5); the boss orbit stays clear through these keep points
const CASS_WORLDS = [0, 1, 2, 3, 4, 5], CASS_KEEPS = [{ x: 28, z: 28 }, { x: 30.6, z: 28 }, { x: 25.4, z: 28 }, { x: 28, z: 30.6 }, { x: 28, z: 25.4 }];
const CASS_NEXT = { hold_normal: "insert", insert: "rage_play", rage_play: "eject_dark", eject_dark: "pull_tape", pull_tape: "rewind_active", rewind_active: "return_tape", return_tape: "insert" };
function cassSm(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
function cassDur(b, ph) {
  const C = BALANCE.cassette;
  return ph === "hold_normal" ? C.hold : ph === "insert" ? C.insert : ph === "rage_play" ? (b.enraged ? C.rageEnr : C.rage) : ph === "eject_dark" ? C.eject : ph === "pull_tape" ? C.pull : ph === "rewind_active" ? C.rewind.dur : C.ret;
}
function cassRnd(b) { let t = (b.rs = (b.rs + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
function cassNew(hp, seed, yaw) {
  return { kind: "cassette", x: 28, z: 28, y: 34, yaw: yaw || 0, hp, max: hp, state: "descend", st: 0, t: 0, flash: 0, enraged: false, headYaw: 0, headPitch: 0, jaw: 0, armL: 0, armR: 0, charge: 0,
    sph: [], eyes: [[0, 0, 0], [0, 0, 0]], mouth: [0, 0, 0], handL: [0, 0, 0], handR: [0, 0, 0], laser: null, dyingT: 0, gone: false, tgt: 0, ang: 0,
    phase: "hold_normal", pt: 0, cassetteSlot: "hand", handsFree: false, screenMode: "eye", rewindT: 0, rwSpan: 0, attack: "", ast: 0, attackTarget: 0, historyCursor: 0,
    cd: 1, lastA: "", rs: seed | 0, pull: 0, cass: [0, 0, 0], hits: [], prevA: 0, world: -1, wseed: 0, wIn: false,
    aim: { on: false, tx: 0, ty: 0, tz: 0, sx: 0, sz: 0 } }; // aim: attack point (dash end / lash start; ty = lash direction), on = damaging part running
}
const cassIs = (b) => !!(b && b.kind === "cassette");
function cassRewinding(b) { return !!(cassIs(b) && !b.gone && b.state === "fight" && b.phase === "rewind_active"); }
const cassInvuln = cassRewinding; // no boss damage while time runs backwards (deterministic rewind)
// cassette slot / screen / tape pull from (phase, pt): explicit, never guessed from where the hands are
function cassDerive(b) {
  const ph = b.state === "fight" ? b.phase : "hold_normal", k = b.state === "fight" ? b.pt / Math.max(0.01, cassDur(b, ph)) : 0;
  b.cassetteSlot = ph === "rage_play" ? "deck" : ph === "insert" ? (k < 0.7 ? "hand" : "deck") : ph === "eject_dark" ? (k < 0.18 ? "deck" : "hand")
    : ph === "pull_tape" || ph === "rewind_active" ? "film" : ph === "return_tape" ? (k < 0.75 ? "film" : "hand") : "hand";
  b.handsFree = b.cassetteSlot === "deck" && !(ph === "insert" && k < 0.85);
  b.screenMode = b.state !== "fight" ? "eye" : ph === "hold_normal" ? "eye" : ph === "insert" ? (k < 0.45 ? "eye" : "sceneA") : ph === "rage_play" ? "rage" : ph === "eject_dark" ? "sceneB" : ph === "return_tape" ? (k < 0.6 ? "rewind" : "eye") : "rewind";
  b.pull = ph === "pull_tape" ? cassSm(k) : ph === "rewind_active" ? 1 : ph === "return_tape" ? 1 - cassSm(k / 0.75) : 0;
}
// ---------- model ----------
const CS_SUIT = [0.46, 0.22, 0.24], CS_SUITD = [0.28, 0.12, 0.14], CS_SHIRT = [0.86, 0.82, 0.78], CS_TIE = [0.62, 0.05, 0.1], CS_SKIN = [0.84, 0.76, 0.78], CS_CLAW = [0.22, 0.02, 0.06],
  CS_CASE = [0.56, 0.36, 0.22], CS_CASED = [0.2, 0.12, 0.08], CS_SCR = [0.03, 0.02, 0.05], CS_VHS = [0.11, 0.1, 0.12], CS_LABEL = [0.78, 0.7, 0.52], CS_REEL = [0.66, 0.64, 0.74],
  CS_TAPE = [0.24, 0.12, 0.28], CS_SHOE = [0.05, 0.04, 0.05], CS_GOLD = [0.95, 0.72, 0.25], CS_ANT = [0.78, 0.56, 0.62];
const CASS_HEAD_Y = 5.45, CASS_SH = 5.05, CASS_L1 = 1.6, CASS_L2 = 1.55;
// screen bitmaps 16 x 11 (second reference: white sclera, magenta rim, teal accents, purple iris, black pupil + highlight)
const CASS_BMP = {
  eye: ["................", "..t.mmmmmmmm.t..", "..mmwwwwwwwwmm..", ".mwwwwppppwwwwm.", "mwwwwppkkppwwwwm", "mwwwppkhkppwwwwm", "mwwwwppkkppwwwwm", ".mwwwwppppwwwwm.", "..mmwwwwwwwwmm..", "..t.mmmmmmmm.t..", "................"],
  sceneB: ["................", "................", "................", ".mmmmmmmmmmmmmm.", "mwwwwppkkppwwwwm", "mwwwppkhkppwwwwm", ".mwwwppppppwwwm.", "..mmwwwwwwwwmm..", "....mmmmmmmm....", "..........t.....", ".........t......"],
  pause: ["................", "....www..www....", "....www..www....", "....www..www....", "....www..www....", "....www..www....", "....www..www....", "....www..www....", "....www..www....", "....www..www....", "................"],
  rage: ["................", "..ww...ww...ww..", "..ww...ww...ww..", "..ww...ww...ww..", "..ww...ww...ww..", "..ww...ww...ww..", "..ww...ww...ww..", "................", "..ww...ww...ww..", "..ww...ww...ww..", "................"],
  rewind: ["................", "................", "......c.....c...", ".....cc....cc...", "....ccc...ccc...", "...cccc..cccc...", "....ccc...ccc...", ".....cc....cc...", "......c.....c...", "................", "................"],
  sceneA: ["ccccmmmmwwwwpppp", "ccccmmmmwwwwpppp", "ccccmmmmwwwwpppp", "ccccmmmmwwwwpppp", "ccccmmmmwwwwpppp", "ccccmmmmwwwwpppp", "ccccmmmmwwwwpppp", "wwwwkkkkccccmmmm", "wwwwkkkkccccmmmm", "pppppppppppppppp", "pppppppppppppppp"],
};
CASS_BMP.ff = CASS_BMP.rewind.map((r) => r.split("").reverse().join("")); // ▶▶
const CASS_PIX = { m: [1, 0.16, 0.62], t: [0.15, 0.85, 0.8], w: [1, 0.96, 0.94], p: [0.45, 0.12, 0.55], k: [0.02, 0.01, 0.03], h: [1, 1, 1], c: [0.4, 1, 1] };
const CASS_SPANS = {};
function cassSpans(mode) { // row runs of one colour -> one box each (~40 boxes instead of 176)
  let s = CASS_SPANS[mode]; if (s) return s; s = CASS_SPANS[mode] = []; const B = CASS_BMP[mode];
  for (let r = 0; r < B.length; r++) { const row = B[r]; let c = 0; while (c < row.length) { const ch = row[c]; let e = c + 1; while (e < row.length && row[e] === ch) e++; if (ch !== ".") s.push(r, c, e - c, ch); c = e; } }
  return s;
}
const _cE = [0, 0, 0], _cW = [0, 0, 0], _cHL = [0, 0, 0], _cHR = [0, 0, 0], _cT = [0, 0, 0];
const CASS_P = { rest: [1.05, 2.5, -0.3], hold: [0.42, 4.15, -0.95], mouth: [0.05, 5.2, -1.15], assist: [-0.55, 4.7, -1.0], up: [1.0, 7.5, -0.6], stop: [0.75, 5.7, -1.6], back: [1.1, 3.3, 1.0], lash: [1.0, 0.8, -1.9], lpull: [-0.45, 4.45, -1.0], rpull: [1.75, 4.95, -1.45] };
function cassLerp(o, a, b, k, sa, sb) { o[0] = lerp(a[0] * sa, b[0] * sb, k); o[1] = lerp(a[1], b[1], k); o[2] = lerp(a[2], b[2], k); return o; }
// hand targets (body space) from phase / attack time — deterministic
function cassHands(b, L, R) {
  const P0 = CASS_P, ph = b.state === "fight" ? b.phase : "hold_normal", k = b.state === "fight" ? b.pt / Math.max(0.01, cassDur(b, ph)) : 0, C = BALANCE.cassette;
  cassLerp(L, P0.rest, P0.rest, 0, -1, -1); cassLerp(R, P0.hold, P0.hold, 0, 1, 1);
  if (b.state === "dying") { cassLerp(L, P0.up, P0.up, 0, -1, -1); cassLerp(R, P0.up, P0.up, 0, 1, 1); return; }
  if (ph === "insert") { if (k < 0.7) { cassLerp(R, P0.hold, P0.mouth, cassSm(k / 0.7), 1, 1); cassLerp(L, P0.rest, P0.assist, cassSm(k / 0.5), -1, -1); } else { cassLerp(R, P0.mouth, P0.rest, cassSm((k - 0.7) / 0.3), 1, 1); cassLerp(L, P0.assist, P0.rest, cassSm((k - 0.7) / 0.3), -1, -1); } }
  else if (ph === "rage_play") {
    cassLerp(R, P0.rest, P0.rest, 0, 1, 1); const a = b.attack, q = cassSm(b.ast / 0.4);
    if (a === "pause_frame") { cassLerp(L, P0.rest, P0.stop, q, -1, -1); cassLerp(R, P0.rest, P0.stop, q, 1, 1); } // palms out: STOP
    else if (a === "fast_forward") { cassLerp(L, P0.rest, P0.back, q, -1, -1); cassLerp(R, P0.rest, P0.back, q, 1, 1); }
    else if (a === "tape_lash") { cassLerp(R, P0.rest, P0.lash, q, 1, 1); if (b.enraged) cassLerp(L, P0.rest, P0.lash, q, -1, -1); } // claw on the floor holding the ribbon
  } else if (ph === "eject_dark") { if (k < 0.18) cassLerp(R, P0.rest, P0.mouth, cassSm(k / 0.18), 1, 1); else cassLerp(R, P0.mouth, P0.hold, cassSm((k - 0.18) / 0.25), 1, 1); }
  else if (ph === "pull_tape" || ph === "rewind_active") {
    const q = ph === "pull_tape" ? cassSm(k / 0.3) : 1; cassLerp(L, P0.rest, P0.lpull, q, -1, 1);
    const pk = b.pull, sx = P0.lpull[0] + 0.3; R[0] = lerp(sx, P0.rpull[0], pk); R[1] = lerp(P0.lpull[1] + 0.15, P0.rpull[1], pk) + (ph === "rewind_active" ? Math.sin(b.t * 17) * 0.06 : 0); R[2] = lerp(P0.lpull[2], P0.rpull[2], pk);
    if (ph === "pull_tape" && k < 0.3) cassLerp(R, P0.hold, R, cassSm(k / 0.3), 1, 1);
  } else if (ph === "return_tape") {
    cassLerp(L, P0.lpull, P0.lpull, 0, 1, 1); const pk = b.pull; R[0] = lerp(P0.lpull[0] + 0.3, P0.rpull[0], pk); R[1] = lerp(P0.lpull[1] + 0.15, P0.rpull[1], pk); R[2] = lerp(P0.lpull[2], P0.rpull[2], pk);
    if (k >= 0.75) { const q = cassSm((k - 0.75) / 0.25); cassLerp(R, R, P0.hold, q, 1, 1); cassLerp(L, P0.lpull, P0.rest, q, 1, -1); }
  }
}
// 2-bone IK in body space: shoulder s, wrist target h -> elbow _cE, reachable wrist _cW
function cassIK(sx, sy, sz, h, side) {
  let dx = h[0] - sx, dy = h[1] - sy, dz = h[2] - sz; const d = Math.hypot(dx, dy, dz) || 1e-3, l1 = CASS_L1, l2 = CASS_L2, dm = Math.min(d, l1 + l2 - 1e-3); dx /= d; dy /= d; dz /= d;
  const a = (l1 * l1 - l2 * l2 + dm * dm) / (2 * dm), hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  let px = side * 0.75, py = -0.45, pz = 0.6; const pd = px * dx + py * dy + pz * dz; px -= dx * pd; py -= dy * pd; pz -= dz * pd; const pl = Math.hypot(px, py, pz) || 1;
  _cE[0] = sx + dx * a + (px / pl) * hh; _cE[1] = sy + dy * a + (py / pl) * hh; _cE[2] = sz + dz * a + (pz / pl) * hh;
  _cW[0] = sx + dx * dm; _cW[1] = sy + dy * dm; _cW[2] = sz + dz * dm;
}
function csph(M, x, y, z, r, head, part) { if (BMODE !== 0) return; xfp(M, x, y, z, _bv); S.boss.sph.push({ x: _bv[0], y: _bv[1], z: _bv[2], r, head, part }); }
// arm + hand + long claws; returns the palm point (body space) in o
function cassArm(M, side, h, o) {
  const sx = side * 0.88, sy = CASS_SH, sz = 0; cassIK(sx, sy, sz, h, side);
  const ex = _cE[0], ey = _cE[1], ez = _cE[2], wx = _cW[0], wy = _cW[1], wz = _cW[2];
  bbeam(M, sx, sy, sz, ex, ey, ez, 0.3, CS_SUIT, 0, T.vestfab); bbeam(M, ex, ey, ez, wx, wy, wz, 0.27, CS_SUIT, 0, T.vestfab);
  let dx = wx - ex, dy = wy - ey, dz = wz - ez; const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
  bbeam(M, wx - dx * 0.16, wy - dy * 0.16, wz - dz * 0.16, wx, wy, wz, 0.3, CS_SHIRT, 0.1, T.white); // cuff
  const hx = wx + dx * 0.3, hy = wy + dy * 0.3, hz = wz + dz * 0.3; bbeam(M, wx, wy, wz, hx, hy, hz, 0.2, CS_SKIN, 0, T.bone);
  let qx = -dz, qz = dx; const ql = Math.hypot(qx, qz) || 1; qx /= ql; qz /= ql; // spread across the palm
  for (let c = 0; c < 4; c++) { const s = (c - 1.5) * 0.065, bx = hx + qx * s, bz = hz + qz * s; bbeam(M, bx, hy, bz, bx + dx * 0.22 + qx * s * 0.6, hy + dy * 0.22, bz + dz * 0.22 + qz * s * 0.6, 0.06, CS_SKIN, 0, T.bone);
    bbeam(M, bx + dx * 0.22 + qx * s * 0.6, hy + dy * 0.22, bz + dz * 0.22 + qz * s * 0.6, bx + dx * 0.5 + qx * s * 1.4, hy + dy * 0.5 - 0.05, bz + dz * 0.5 + qz * s * 1.4, 0.045, CS_CLAW, 0.15, T.white); }
  o[0] = hx; o[1] = hy; o[2] = hz;
}
function cassBox(M, x, y, z, flat) { // VHS cassette with two reels and a label (flat = lying in the deck slot)
  if (flat) { bpart(M, x, y, z, 0.52, 0.1, 0.3, CS_VHS, 0, T.gunmetal); bpart(M, x, y + 0.055, z - 0.05, 0.26, 0.01, 0.12, CS_LABEL, 0, T.white); return; }
  bpart(M, x, y, z, 0.52, 0.3, 0.1, CS_VHS, 0, T.gunmetal); bpart(M, x, y + 0.07, z - 0.055, 0.24, 0.09, 0.01, CS_LABEL, 0.05, T.white);
  for (const s of [-1, 1]) { bpart(M, x + s * 0.14, y - 0.04, z - 0.055, 0.11, 0.11, 0.01, CS_REEL, 0.25, T.white); bpart(M, x + s * 0.14, y - 0.04, z - 0.06, 0.04, 0.04, 0.01, CS_VHS, 0, T.white); }
}
function poseCassette(mode) {
  const b = S.boss, t = b.t; cassDerive(b);
  BL = [0.78 + S.ltK * 0.7, 0.62 + S.ltK * 0.7, 0.72 + S.ltK * 0.8]; // fill light: the suit must stay readable in the dark storm zone
  const M = MS.push(m4.fromTY(_bM, b.x, b.y + Math.sin(t * 1.1) * 0.04, b.z, b.yaw));
  // legs + shoes
  for (const s of [-1, 1]) { bpart(M, s * 0.32, 2.35, 0, 0.42, 1.6, 0.46, CS_SUIT, 0, T.vestfab); bpart(M, s * 0.34, 0.95, 0.02, 0.38, 1.3, 0.42, CS_SUIT, 0, T.vestfab); bpart(M, s * 0.34, 0.14, -0.14, 0.42, 0.28, 0.78, CS_SHOE, 0.05, T.gunmetal); }
  csph(M, 0, 1.9, 0, 0.75, false, "body");
  // jacket, vest, shirt, tie
  bpart(M, 0, 3.3, 0, 1.0, 0.5, 0.56, CS_SUIT, 0, T.vestfab); bpart(M, 0, 3.6, 0, 1.22, 0.7, 0.66, CS_SUIT, 0, T.vestfab); bpart(M, 0, 4.45, 0, 1.16, 1.4, 0.6, CS_SUIT, 0, T.vestfab); bpart(M, 0, 5.07, 0, 1.62, 0.32, 0.66, CS_SUIT, 0, T.vestfab);
  bpart(M, 0, 4.3, -0.305, 0.52, 0.85, 0.02, CS_SUITD, 0, T.vestfab); for (let i = 0; i < 4; i++) bpart(M, 0.13, 4.6 - i * 0.18, -0.32, 0.05, 0.05, 0.02, CS_GOLD, 0.2, T.white);
  bpart(M, 0, 4.92, -0.31, 0.36, 0.42, 0.03, CS_SHIRT, 0.12, T.white); bpart(M, 0, 4.98, -0.335, 0.16, 0.12, 0.03, CS_TIE, 0.25, T.white); bpart(M, 0, 4.55, -0.33, 0.12, 0.72, 0.03, CS_TIE, 0.25, T.white);
  for (const s of [-1, 1]) bbeam(M, s * 0.2, 5.15, -0.32, s * 0.42, 4.2, -0.33, 0.1, CS_SUITD, 0, T.vestfab); // lapels
  bpart(M, -0.4, 4.95, -0.33, 0.17, 0.08, 0.02, CS_SHIRT, 0.25, T.white); bbeam(M, 0.12, 4.05, -0.33, 0.44, 3.9, -0.33, 0.025, CS_GOLD, 0.6, T.white); // pocket square, watch chain
  bpart(M, 0, 5.28, -0.02, 0.46, 0.16, 0.46, CS_SHIRT, 0.1, T.white);
  csph(M, 0, 4.4, 0, 0.95, false, "body");
  // TV head (CRT + VHS deck): screen eye, knobs, grille, LED, slot = mouth, play button, two antennas
  const Hd = MS.push(M); m4.translate(Hd, 0, CASS_HEAD_Y, 0); m4.rotY(Hd, b.headYaw); m4.rotX(Hd, b.headPitch * 0.6);
  bpart(Hd, 0, 0.75, 0, 1.9, 1.5, 1.3, CS_CASE, 0, T.wood); bpart(Hd, -0.18, 0.92, -0.63, 1.4, 1.0, 0.06, CS_CASED, 0, T.wood);
  for (const k of [1.2, 0.86]) { bpart(Hd, 0.66, k, -0.69, 0.2, 0.2, 0.1, [0.62, 0.5, 0.36], 0.05, T.gunmetal); bpart(Hd, 0.66, k, -0.745, 0.05, 0.16, 0.02, CS_CASED, 0, T.white); }
  for (let i = 0; i < 3; i++) bpart(Hd, 0.66, 0.62 - i * 0.07, -0.66, 0.3, 0.025, 0.02, CS_CASED, 0, T.white);
  bpart(Hd, 0, 0.27, -0.655, 1.82, 0.32, 0.04, CS_CASED, 0, T.wood);
  const ph = b.phase, fight = b.state === "fight", rageOn = fight && ph === "rage_play", deck = b.cassetteSlot === "deck";
  bpart(Hd, -0.05, 0.28, -0.69, 0.78, 0.1, 0.03, rageOn ? [1, 0.08, 0.06] : [0.01, 0.005, 0.01], rageOn ? 2.5 + Math.sin(t * 20) : 0, T.white);
  bpart(Hd, -0.7, 0.28, -0.69, 0.1, 0.08, 0.03, [1, 0.1, 0.06], (deck || Math.sin(t * 4) > 0) ? 3.5 : 0.6, T.white);
  bpart(Hd, 0.62, 0.28, -0.69, 0.1, 0.1, 0.03, [0.85, 0.82, 0.75], 0.3, T.white);
  for (const s of [-1, 1]) { bbeam(Hd, s * 0.25, 1.5, 0.1, s * 0.72, 2.6, 0.25, 0.05, CS_ANT, 0.15, T.white); bpart(Hd, s * 0.72, 2.62, 0.25, 0.09, 0.09, 0.09, CS_ANT, 0.4, T.white); }
  // screen: dark glass + pixel spans (client draw only)
  if (BMODE === 1) cassScreen(Hd, b);
  csph(Hd, 0, 0.75, 0, 0.85, true, "head"); csph(Hd, -0.18, 0.92, -0.6, 0.45, true, "eye"); csph(Hd, -0.05, 0.28, -0.62, 0.3, true, "slot");
  if (mode === 0) { xfp(Hd, -0.18, 0.92, -0.72, b.eyes[0]); xfp(Hd, -0.18, 0.92, -0.72, b.eyes[1]); xfp(Hd, -0.05, 0.28, -0.85, b.mouth); }
  // deck cassette (inserted flat, sliding in / out)
  const k = fight ? b.pt / Math.max(0.01, cassDur(b, ph)) : 0;
  if (deck) { const z = ph === "insert" ? lerp(-0.85, -0.62, cassSm((k - 0.7) / 0.15)) : ph === "eject_dark" ? lerp(-0.62, -0.9, cassSm(k / 0.18)) : -0.62; cassBox(Hd, -0.05, 0.28, z, true); }
  MS.pop();
  // arms (IK) + the cassette in a hand + pulled film
  cassHands(b, _cHL, _cHR); cassArm(M, -1, _cHL, _cT); const lx = _cT[0], ly = _cT[1], lz = _cT[2]; cassArm(M, 1, _cHR, _cT);
  if (mode === 0) { xfp(M, lx, ly, lz, b.handL); xfp(M, _cT[0], _cT[1], _cT[2], b.handR); }
  if (b.cassetteSlot === "hand") { cassBox(M, _cT[0], _cT[1] + 0.05, _cT[2] - 0.12, false); if (mode === 0) xfp(M, _cT[0], _cT[1] + 0.05, _cT[2] - 0.12, b.cass); }
  else if (b.cassetteSlot === "film") {
    const cx = lx, cy = ly + 0.05, cz = lz - 0.12; cassBox(M, cx, cy, cz, false); if (mode === 0) xfp(M, cx, cy, cz, b.cass);
    if (b.pull > 0.02) { // the film: thin ribbon from the left reel to the right claw, sagging until it is pulled taut
      const ax = cx + 0.14, ay = cy - 0.04, az = cz - 0.06, bx = _cT[0], by = _cT[1], bz = _cT[2], sag = (1 - b.pull) * 0.55 + 0.04, n = 10; let px = ax, py = ay, pz = az;
      for (let i = 1; i <= n; i++) { const s = i / n, fl = Math.sin(s * Math.PI * 3 + t * (ph === "rewind_active" ? 24 : 8)) * 0.05 * Math.sin(s * Math.PI);
        const x = lerp(ax, bx, s), y = lerp(ay, by, s) - Math.sin(s * Math.PI) * sag + fl, z = lerp(az, bz, s) + fl * 0.5; bbeam(M, px, py, pz, x, y, z, 0.045, CS_TAPE, 0.2, T.white); px = x; py = y; pz = z; }
    }
  }
  MS.pop();
}
function cassScreen(Hd, b) {
  const t = b.t, mode = b.screenMode, fight = b.state === "fight", rage = mode === "rage", en = b.enraged ? 1 : 0;
  // insert: the screen flickers between the eye and the first VHS scene
  let m = mode; if (fight && b.phase === "insert" && hash2(Math.floor(t * 14), 7, 3) > 0.55) m = m === "eye" ? "sceneA" : "eye";
  const bgK = rage ? 0.55 + 0.45 * (Math.sin(t * (en ? 31 : 19)) > 0 ? 1 : 0.35) : 0;
  bpart(Hd, -0.18, 0.92, -0.655, 1.26, 0.88, 0.02, rage ? [1, 0.05, 0.04] : CS_SCR, rage ? 0.75 * bgK + 0.2 : 0.05, T.white);
  const icon = rage && b.attack === "pause_frame" ? "pause" : rage && b.attack === "fast_forward" ? "ff" : m; // the attack shows on the screen
  const sp = cassSpans(icon), pw = 1.26 / 16, phh = 0.88 / 11, x0 = -0.18 - 0.63, y0 = 0.92 + 0.44, dim = m === "sceneB" ? 0.45 : 1;
  const tearRow = rage || m === "rewind" ? Math.floor(hash2(Math.floor(t * 12), 3, 9) * 11) : -1, tear = tearRow >= 0 ? (hash2(Math.floor(t * 12), 5, 1) - 0.5) * 0.3 : 0;
  for (let i = 0; i < sp.length; i += 4) {
    const r = sp[i], c = sp[i + 1], n = sp[i + 2], col = rage ? (bgK > 0.8 ? CASS_PIX.w : [1, 0.85, 0.8]) : CASS_PIX[sp[i + 3]];
    const dx = Math.abs(r - tearRow) <= 1 ? tear : 0;
    bpart(Hd, x0 + (16 - c - n / 2) * pw + dx, // mirrored: the head faces -z
      y0 - (r + 0.5) * phh, -0.67, n * pw, phh, 0.012, col, (sp[i + 3] === "k" ? 0.1 : 1.05) * dim, T.white);
  }
}
// ---------- FSM (shared by solo and the authoritative server) ----------
// X: { targets: [{id,x,y,z,vx,vz}] sorted by id, L, damage(id, a, sx, sz, cont), ev(name, arg),
//      rwBegin() -> seconds of history available, rwApply(backSeconds), rwEnd(backSeconds) }
// events: phase, attack, attackEnd, land, enrage, world (new cassette picked: b.world / b.wseed), tapeIn (the tape is in the deck: swap now)
function cassEnter(b, ph, X) {
  if (ph === "rage_play") { cassDerive(b); if (b.cassetteSlot !== "deck") return false; b.handsFree = true; } // rage only with the tape in the deck and free hands
  if (b.phase === "rewind_active" && ph !== "rewind_active") X.rwEnd(b.historyCursor);
  b.phase = ph; b.pt = 0; b.attack = ""; b.ast = 0; b.aim.on = false; b.charge = 0; b.hits.length = 0; b.wIn = false;
  if (ph === "rage_play") b.cd = 0.7;
  if (ph === "insert") { const W = CASS_WORLDS.filter((t) => t !== b.world); b.world = W[Math.floor(cassRnd(b) * W.length)]; b.wseed = ((cassRnd(b) * 1e9) | 0) || 7; X.ev("world", b.world); }
  if (ph === "rewind_active") { b.rwSpan = X.rwBegin(); b.historyCursor = 0; b.rewindT = 0; }
  cassDerive(b); X.ev("phase", ph); return true;
}
function cassJump(b, ph, X) { if (!cassIs(b) || b.gone || b.state === "dying") return false; if (b.state === "descend") { b.state = "fight"; b.y = 0; } return cassEnter(b, ph, X); }
function cassTarget(b, ts) { if (!ts.length) return null; for (const p of ts) if (p.id === b.tgt) return p; let best = ts[0], bd = 1e9; for (const p of ts) { const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < bd) { bd = d; best = p; } } return best; }
function cassStep(b, dt, X) {
  b.t += dt; b.st += dt; b.flash = Math.max(0, b.flash - dt);
  const wasEn = b.enraged; b.enraged = b.hp < b.max * 0.5; if (b.enraged && !wasEn && b.state === "fight") X.ev("enrage");
  const tg = cassTarget(b, X.targets); b.tgt = tg ? tg.id : 0; const T = tg || { x: 28, y: 0, z: 40 };
  const dx = T.x - b.x, dz = T.z - b.z, d = Math.hypot(dx, dz) || 1;
  if (b.state === "descend") { const k = clamp(b.st / 3.2, 0, 1); b.y = lerp(34, 0, 1 - Math.pow(1 - k, 3)); if (k >= 1) { b.state = "fight"; b.st = 0; b.y = 0; X.ev("land"); cassEnter(b, "hold_normal", X); } }
  else if (b.state === "fight" && !b.attack) { b.ang += dt * (b.enraged ? 0.35 : 0.22); const tx = 28 + Math.cos(b.ang) * 2.5, tz = 28 + Math.sin(b.ang) * 2.5; b.x += (tx - b.x) * Math.min(1, dt * 0.8); b.z += (tz - b.z) * Math.min(1, dt * 0.8); b.y = 0; }
  else if (b.state === "dying") b.dyingT += dt;
  const ins = b.phase === "insert" || b.phase === "eject_dark";
  const tyaw = Math.atan2(-dx, -dz); let dy = tyaw - b.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); b.yaw += dy * Math.min(1, dt * 1.5);
  const hY = b.y + CASS_HEAD_Y + 0.9; b.headPitch += (clamp(Math.atan2((T.y || 0) + 1.4 - hY, d), -0.7, 0.3) - b.headPitch) * Math.min(1, dt * 4);
  let hy = tyaw - b.yaw; hy = Math.atan2(Math.sin(hy), Math.cos(hy)); b.headYaw += ((ins ? 0 : clamp(hy, -0.6, 0.6)) - b.headYaw) * Math.min(1, dt * 5);
  if (b.state === "fight") b.pt += dt;
  poseBoss(0); // hands / eye / slot / hit spheres for this tick
  if (b.state !== "fight") return;
  const ph = b.phase;
  if (ph === "insert" && !b.wIn && b.pt >= cassDur(b, ph) * 0.7) { b.wIn = true; X.ev("tapeIn", b.world); }
  if (ph === "rage_play") { cassAttack(b, dt, X, tg); if (b.pt >= cassDur(b, ph) && !b.attack) cassEnter(b, "eject_dark", X); }
  else if (ph === "rewind_active") {
    b.rewindT = b.pt; b.historyCursor = Math.min(b.rwSpan, b.pt * BALANCE.cassette.rewind.speed); X.rwApply(b.historyCursor);
    if (b.pt >= cassDur(b, ph)) cassEnter(b, "return_tape", X);
  } else if (b.pt >= cassDur(b, ph)) { if (!cassEnter(b, CASS_NEXT[ph], X)) b.pt = cassDur(b, ph); }
}
function cassAttackEnd(b, X) { const C = BALANCE.cassette, r = b.enraged ? C.cdEnr : C.cd; b.attack = ""; b.ast = 0; b.aim.on = false; b.charge = 0; b.cd = lerp(r[0], r[1], cassRnd(b)); X.ev("attackEnd"); }
function cassAttack(b, dt, X, tg) {
  const C = BALANCE.cassette, en = b.enraged, ts = X.targets, m = b.aim;
  if (!b.attack) {
    b.cd -= dt; if (b.cd > 0 || !tg || b.pt > cassDur(b, "rage_play") - 2.6) return;
    let a = CASS_ATK[1 + Math.floor(cassRnd(b) * 3)]; if (a === b.lastA) a = CASS_ATK[1 + Math.floor(cassRnd(b) * 3)];
    b.lastA = a; b.attack = a; b.ast = 0; b.hits.length = 0; m.on = false;
    const at = ts[Math.floor(cassRnd(b) * ts.length)] || tg; b.attackTarget = at.id;
    if (a === "fast_forward") { // dash line through the target, stopped before the first wall (the boss comes back the same way)
      let dx = at.x - b.x, dz = at.z - b.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl; let d = 0;
      while (d < C.ff.len && cellH(X.L, Math.floor(b.x + dx * (d + 1.8)), Math.floor(b.z + dz * (d + 1.8))) <= 0) d += 0.25;
      m.sx = b.x; m.sz = b.z; m.tx = b.x + dx * d; m.ty = 0; m.tz = b.z + dz * d;
    } else if (a === "tape_lash") { // the ribbon starts ~110° before the target, so it is visible before it arrives
      const dir = cassRnd(b) < 0.5 ? 1 : -1, a0 = Math.atan2(at.z - b.z, at.x - b.x) - dir * 1.9;
      m.tx = b.x + Math.cos(a0) * C.lash.r; m.ty = dir; m.tz = b.z + Math.sin(a0) * C.lash.r; b.prevA = a0;
    }
    X.ev("attack", a); return;
  }
  b.ast += dt; const t = b.ast;
  if (b.attack === "pause_frame") { // STOP FRAME: after the telegraph, anybody still moving takes damage
    const Z = C.pause, dur = en ? Z.durEnr : Z.dur; b.charge = Math.min(1, t / Z.tele);
    if (t >= Z.tele + dur) { cassAttackEnd(b, X); return; }
    if (t >= Z.tele) { m.on = true; for (const p of ts) if (Math.hypot(p.vx, p.vz) > Z.spd) X.damage(p.id, Z.dps * dt, b.x, b.z, true); }
  } else if (b.attack === "fast_forward") { // ▶▶ out along the line, a beat, ◀◀ back; each pass hits once
    const F = C.ff, t1 = F.tele, t2 = t1 + (en ? F.outEnr : F.out), t3 = t2 + F.hold, t4 = t3 + F.back;
    if (t >= t4) { b.x = m.sx; b.z = m.sz; cassAttackEnd(b, X); return; }
    if (t >= t1) { m.on = true; const k = t < t2 ? cassSm((t - t1) / (t2 - t1)) : t < t3 ? 1 : 1 - cassSm((t - t3) / F.back); b.x = lerp(m.sx, m.tx, k); b.z = lerp(m.sz, m.tz, k);
      if (t < t2 || t >= t3) { const pass = t < t2 ? 1 : 2; for (const p of ts) { const key = p.id * 4 + pass; if (Math.hypot(p.x - b.x, p.z - b.z) < F.r && !b.hits.includes(key)) { b.hits.push(key); X.damage(p.id, F.dmg, b.x, b.z, false); } } } }
  } else if (b.attack === "tape_lash") { // low ribbon sweeping a full circle around the boss; jumping over it is the dodge
    const Lh = C.lash, dur = en ? Lh.durEnr : Lh.dur, dir = m.ty < 0 ? -1 : 1, a0 = Math.atan2(m.tz - b.z, m.tx - b.x), n = en ? 2 : 1;
    if (t >= Lh.tele + dur) { cassAttackEnd(b, X); return; }
    if (t >= Lh.tele) { m.on = true; const a1 = a0 + dir * TAU * (t - Lh.tele) / dur, sw = (a1 - b.prevA) * dir;
      for (const p of ts) { const d = Math.hypot(p.x - b.x, p.z - b.z); if (d > Lh.r + 0.4 || d < 0.8 || p.y > Lh.h) continue; const th = Math.atan2(p.z - b.z, p.x - b.x);
        for (let r = 0; r < n; r++) { let q = ((th - b.prevA - r * Math.PI) * dir) % TAU; if (q < 0) q += TAU; const key = p.id * 4 + r; if (q <= sw && !b.hits.includes(key)) { b.hits.push(key); X.damage(p.id, Lh.dmg, b.x, b.z, false); } } }
      b.prevA = a1; b.yaw = Math.atan2(-Math.cos(a1), -Math.sin(a1)); } // the boss turns with the ribbon in its claw
  }
}
// current lash angle (client display; the server uses b.prevA)
function cassLashA(b) { const m = b.aim, Lh = BALANCE.cassette.lash, dur = b.enraged ? Lh.durEnr : Lh.dur; return Math.atan2(m.tz - b.z, m.tx - b.x) + (m.ty < 0 ? -1 : 1) * TAU * clamp((b.ast - Lh.tele) / dur, 0, 1); }
// ---------- rewind history: fixed ring buffer of flat frames (bounded memory, nothing allocated per frame) ----------
// The boss is never recorded: its HP / position / FSM keep running forward while everything else plays backwards.
// shortcut: particles are visual-only and are not rewound; rewind gameplay state when visual replay becomes necessary
const RW_PK = ["id", "x", "y", "z", "vx", "vy", "vz", "hp"], RW_EK = ["rid", "kind", "x", "y", "z", "vx", "vz", "yaw", "hp", "maxHp", "state", "t", "atkCd", "slowT"],
  RW_FK = ["id", "x", "y", "z", "vx", "vy", "vz", "t"], RW_RK = ["x", "z", "r", "spd", "max", "dmg"], RW_GK = ["id", "p", "g", "x", "y", "z", "vx", "vy", "vz", "t", "b"], RW_KK = ["id", "p", "s", "x", "y", "z", "vx", "vy", "vz", "t"];
const RW_CAP = { f: 40, r: 10, g: 16, k: 16 };
let RW_ID = 0;
function rwNew() {
  const C = BALANCE.cassette.rewind, n = Math.ceil(C.window * C.hz) + 1, fr = [];
  for (let i = 0; i < n; i++) fr.push({ np: 0, ne: 0, nf: 0, nr: 0, ng: 0, nk: 0, P: new Float32Array(NETCFG.maxPlayers * RW_PK.length), E: new Float32Array(ENEMY_CAP * RW_EK.length),
    F: new Float32Array(RW_CAP.f * RW_FK.length), Rg: new Float32Array(RW_CAP.r * RW_RK.length), Gr: new Float32Array(RW_CAP.g * RW_GK.length), Rk: new Float32Array(RW_CAP.k * RW_KK.length) });
  return { fr, n, head: 0, count: 0, acc: 0 };
}
function rwReset(H) { if (H) { H.head = 0; H.count = 0; H.acc = 0; } }
function rwAt(H, i) { return H.fr[(H.head - 1 - i + H.n * 2) % H.n]; }
function rwSpan(H) { return H ? Math.max(0, H.count - 1) / BALANCE.cassette.rewind.hz : 0; }
function rwPack(F, cap, keys, list, idk) { const w = keys.length, n = Math.min(cap, list.length); for (let i = 0; i < n; i++) { const o = list[i]; if (idk && !o[idk]) o[idk] = ++RW_ID; for (let j = 0; j < w; j++) F[i * w + j] = +o[keys[j]] || 0; } return n; }
// pls: [{id, b: body (x..vz), h: holder of hp}]
function rwRecord(H, dt, pls, en, fbs, rings, grens, rockets) {
  H.acc += dt; if (H.count && H.acc < 1 / BALANCE.cassette.rewind.hz) return; H.acc = 0;
  const f = H.fr[H.head]; H.head = (H.head + 1) % H.n; H.count = Math.min(H.count + 1, H.n);
  const w = RW_PK.length; f.np = 0; for (const q of pls) { if (f.np >= NETCFG.maxPlayers) break; const o = f.np++ * w, b = q.b; f.P[o] = q.id; f.P[o + 1] = b.x; f.P[o + 2] = b.y; f.P[o + 3] = b.z; f.P[o + 4] = b.vx; f.P[o + 5] = b.vy; f.P[o + 6] = b.vz; f.P[o + 7] = q.h.hp; }
  for (const e of en) if (e.maxHp === undefined) e.maxHp = e.hp;
  f.ne = rwPack(f.E, ENEMY_CAP, RW_EK, en, "rid"); f.nf = rwPack(f.F, RW_CAP.f, RW_FK, fbs, "id"); f.nr = rwPack(f.Rg, RW_CAP.r, RW_RK, rings); f.ng = rwPack(f.Gr, RW_CAP.g, RW_GK, grens, "id"); f.nk = rwPack(f.Rk, RW_CAP.k, RW_KK, rockets, "id");
}
function rwFind(F, n, w, id) { for (let i = 0; i < n; i++) if (F[i * w] === id) return i * w; return -1; }
function rwList(F, n, keys, list, mk, fix) { const w = keys.length; for (let i = 0; i < n; i++) { const o = list[i] || (list[i] = mk()); for (let j = 0; j < w; j++) o[keys[j]] = F[i * w + j]; if (fix) fix(o); } list.length = n; }
// restore the world `back` seconds ago (A = frame at/after, B = the older neighbour for smooth positions)
// hk: { pl(id) -> {b, h} | null, spawnE(kind, x, z) -> e, killE(e), mkFb(), mkRing(), fixRing(r), mkGr(), mkRk() }; lists: { en, fbs, rings, grens, rockets }
function rwApply(H, back, hk, ls) {
  if (!H || H.count < 1) return; const fi = Math.min(back * BALANCE.cassette.rewind.hz, H.count - 1), i0 = Math.floor(fi), fk = fi - i0, A = rwAt(H, i0), B = rwAt(H, Math.min(H.count - 1, i0 + 1));
  const pw = RW_PK.length;
  for (let i = 0; i < A.np; i++) { const o = i * pw, q = hk.pl(A.P[o]); if (!q) continue; const ob = rwFind(B.P, B.np, pw, A.P[o]), S2 = ob >= 0 ? B.P : A.P, o2 = ob >= 0 ? ob : o, b = q.b;
    b.x = lerp(A.P[o + 1], S2[o2 + 1], fk); b.y = lerp(A.P[o + 2], S2[o2 + 2], fk); b.z = lerp(A.P[o + 3], S2[o2 + 3], fk); b.vx = A.P[o + 4]; b.vy = A.P[o + 5]; b.vz = A.P[o + 6]; q.h.hp = A.P[o + 7]; }
  const ew = RW_EK.length, en = ls.en;
  for (let i = en.length - 1; i >= 0; i--) { const e = en[i]; if (rwFind(A.E, A.ne, ew, e.rid || -1) < 0) hk.killE(e); } // spawned later than this frame
  for (let i = 0; i < A.ne; i++) {
    const o = i * ew, rid = A.E[o]; let e = null; for (const q of en) if (q.rid === rid) { e = q; break; }
    if (!e) { e = hk.spawnE(A.E[o + 1] | 0, A.E[o + 2], A.E[o + 4]); if (!e) continue; e.rid = rid; } // killed inside the window: it comes back
    const ob = rwFind(B.E, B.ne, ew, rid), S2 = ob >= 0 ? B.E : A.E, o2 = ob >= 0 ? ob : o;
    e.x = lerp(A.E[o + 2], S2[o2 + 2], fk); e.y = lerp(A.E[o + 3], S2[o2 + 3], fk); e.z = lerp(A.E[o + 4], S2[o2 + 4], fk); e.vx = A.E[o + 5]; e.vz = A.E[o + 6]; e.yaw = A.E[o + 7];
    e.hp = A.E[o + 8]; e.maxHp = A.E[o + 9]; e.state = A.E[o + 10]; e.t = A.E[o + 11]; e.atkCd = A.E[o + 12]; e.slowT = A.E[o + 13];
  }
  rwList(A.F, A.nf, RW_FK, ls.fbs, hk.mkFb); rwList(A.Rg, A.nr, RW_RK, ls.rings, hk.mkRing, hk.fixRing); rwList(A.Gr, A.ng, RW_GK, ls.grens, hk.mkGr); rwList(A.Rk, A.nk, RW_KK, ls.rockets, hk.mkRk);
}
// the timeline continues from the restored frame: newer frames are dropped
function rwTruncate(H, back) { if (!H || !H.count) return; const i0 = Math.min(H.count - 1, Math.floor(back * BALANCE.cassette.rewind.hz)); H.head = (H.head - i0 + H.n) % H.n; H.count -= i0; H.acc = 0; }

// ===================== client only (solo game + co-op display); never called on the server =====================
const CASS_SND = { rw: null };
function cassSndOff() { for (const k of ["rw"]) { const s = CASS_SND[k]; if (s) { try { s.stop(); } catch (e) {} CASS_SND[k] = null; } } }
// one-shot phase / attack FX (solo: from the FSM; co-op: from the server's cp / ca events — never from snapshots)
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
function drawCassFX(b) {
  if (b.state !== "fight" || !b.attack) return; const m = b.aim, C = BALANCE.cassette, t = b.ast;
  if (b.attack === "fast_forward" && !m.on) { // telegraph: ▶▶ chevrons racing along the dash line on the floor
    const dx = m.tx - b.x, dz = m.tz - b.z, dl = Math.hypot(dx, dz) || 1, yaw = Math.atan2(-dx, -dz), n = Math.floor(dl / 1.2), k = clamp(t / C.ff.tele, 0, 1);
    for (let i = 1; i <= n; i++) { const f = i / n, on = ((f - t * 1.6) % 0.25 + 0.25) % 0.25 < 0.12; m4.fromTY(_pm, b.x + dx * f, 0.05, b.z + dz * f, yaw); m4.scale(_pm, C.ff.r * 1.6, 0.03, 0.35);
      R.add.push(_pm, 1, 0.08, 0.1, (on ? 1.6 : 0.5) * k, 0, 0, 0, T.white); }
  } else if (b.attack === "tape_lash") { // the ribbon lies still during the telegraph, then sweeps
    const a1 = m.on ? cassLashA(b) : Math.atan2(m.tz - b.z, m.tx - b.x), R0 = C.lash.r, em = m.on ? 2.2 : 0.6 + 0.6 * (Math.sin(t * 18) > 0 ? 1 : 0);
    for (let r = 0; r < (b.enraged ? 2 : 1); r++) { const a = a1 + r * Math.PI, cx = Math.cos(a), cz = Math.sin(a); let px = b.x + cx * 0.9, py = 0.35, pz = b.z + cz * 0.9;
      for (let i = 1; i <= 10; i++) { const d = 0.9 + (R0 - 0.9) * i / 10, fl = Math.sin(i * 1.7 + S.time * 26) * 0.08, x = b.x + cx * d - cz * fl, y = 0.35 + fl, z = b.z + cz * d + cx * fl;
        beamMatrix(_pm, px, py, pz, x, y, z, 0.09, 0.09); R.add.push(_pm, 0.9, 0.12, 0.65, em, 0, 0, 0, T.white); beamMatrix(_pm, px, py, pz, x, y, z, 0.4, 0.4); R.add.push(_pm, 0.5, 0.05, 0.4, em * 0.25, 0, 0, 0, T.white); px = x; py = y; pz = z; } }
  }
}
// ---------- solo glue ----------
const _cassPL = [{ id: 0, b: null, h: null }], _cassNone = [], _cassTg = [{ id: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0 }];
const _cassLs = { en: null, fbs: null, rings: null, grens: null, rockets: null };
let CASS_H = null;
const CASS_HK = { pl: () => (P.dead ? null : _cassPL[0]), spawnE: (k, x, z) => spawnEnemy(k, x, z, false), killE: (e) => { const i = EN.indexOf(e); if (i >= 0) EN.splice(i, 1); for (let j = 0; j < 4; j++) addVoxel(e.x, 1, e.z, rand(-2, 2), rand(1, 3), rand(-2, 2), 0.08, 0.4, 1, 1, 2, 0.6, T.white); },
  mkFb: () => ({}), mkRing: () => ({ hit: false }), fixRing: (r) => { r.hit = false; }, mkGr: () => ({}), mkRk: () => ({}) };
// solo: the tape is in the deck -> load its world (boss music keeps playing; history of the old map is dropped)
function cassWorldSP(ti, seed) {
  applyLevel(buildLevel(ti, { seed, keeps: [{ x: P.x, z: P.z }].concat(CASS_KEEPS), open: true }), { tape: true });
  S.fbs.length = 0; S.rings.length = 0; rwReset(CASS_H); cassWorldFx();
}
function cassLists() { const l = _cassLs; l.en = EN; l.fbs = S.fbs; l.rings = S.rings; l.grens = S.grens; l.rockets = S.rockets; return l; }
const CASS_X = { targets: _cassNone, L: null,
  damage: (id, a, sx, sz, cont) => damagePlayer(a, sx, sz, cont),
  ev: (n, a) => { const b = S.boss; if (n === "phase") cassPhaseFx(a); else if (n === "attack") cassAttackFx(a, true); else if (n === "tapeIn") cassWorldSP(a, b.wseed); else if (n === "land") { cassLandFx(b); S.rings.push({ x: b.x, z: b.z, r: 2, spd: 16, max: 26, hit: false, dmg: 0 }); }
    else if (n === "enrage") { S.banner = { t: 0, a: LOC.cass.name, b: LOC.cass.enr, pri: 55, col: PAL.red }; AUDIO.rageAlarm(); } },
  rwBegin: () => rwSpan(CASS_H), rwApply: (back) => { _cassPL[0].b = P; _cassPL[0].h = P; rwApply(CASS_H, back, CASS_HK, cassLists()); P.cy = P.y; },
  rwEnd: (back) => rwTruncate(CASS_H, back) };
function cassSpawnSP(hp) {
  S.boss = cassNew(hp, (Math.random() * 1e9) | 0, Math.atan2(-(P.x - 28), -(P.z - 28)));
  if (!CASS_H) CASS_H = rwNew(); rwReset(CASS_H); cassSndOff();
}
function cassUpdateSP(dt) {
  const b = S.boss; if (b.slowT > 0) { b.slowT -= dt; dt *= BALANCE.grenade.bossSlowMul; }
  const t0 = _cassTg[0]; t0.x = P.x; t0.y = P.y; t0.z = P.z; t0.vx = P.vx; t0.vz = P.vz; CASS_X.targets = P.dead ? _cassNone : _cassTg; CASS_X.L = S.L;
  if (b.state === "fight" && !cassRewinding(b)) { _cassPL[0].b = P; _cassPL[0].h = P; rwRecord(CASS_H, dt, P.dead ? _cassNone : _cassPL, EN, S.fbs, S.rings, S.grens, S.rockets); }
  cassStep(b, dt, CASS_X); cassFrame(b, dt);
  if (b.state === "dying" && b.dyingT > 1.9) bossShatter();
}
function cassInfo() {
  const b = S.boss; if (!cassIs(b)) return null; const H = NET.run ? null : CASS_H;
  return { kind: b.kind, state: b.state, phase: b.phase, pt: +b.pt.toFixed(3), cassetteSlot: b.cassetteSlot, handsFree: b.handsFree, screenMode: b.screenMode, attack: b.attack, ast: +b.ast.toFixed(3), attackTarget: b.attackTarget,
    historyCursor: +b.historyCursor.toFixed(3), rewindT: +b.rewindT.toFixed(3), hp: Math.round(b.hp), max: b.max, enraged: b.enraged, x: +b.x.toFixed(2), y: +b.y.toFixed(2), z: +b.z.toFixed(2), yaw: +b.yaw.toFixed(3),
    pull: +b.pull.toFixed(2), on: b.aim.on, world: b.world, ti: S.L ? S.L.ti : -1, sph: b.sph.map((s) => s.part), envA: +(b.envA || 0).toFixed(2), envB: +(b.envB || 0).toFixed(2), rw: H ? { count: H.count, n: H.n, span: +rwSpan(H).toFixed(2) } : null,
    cass: b.cass.map((v) => +v.toFixed(2)), handR: b.handR.map((v) => +v.toFixed(2)), handL: b.handL.map((v) => +v.toFixed(2)), mouth: b.mouth.map((v) => +v.toFixed(2)), eye: b.eyes[0].map((v) => +v.toFixed(2)) };
}
