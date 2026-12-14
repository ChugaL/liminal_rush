// ===== player look: suit colour, glow colour, head variant — low-poly player model, preview screen, icons =====
// The glow colour is the player's network colour `c` (unique per room, resolved by the server with lookAssign);
// suit `b` and head `v` are free. Saved in localStorage ("lr_look"), sent in create/join and with {t:"look"} in the lobby.
const LOOK = { b: 0, g: 0, v: 0, set: false, pose: 0, bg: 0, wpn: 0, rot: Math.PI, spin: true, pv: null, lastX: 0, dragT: 0, sentT: 0, note: null };
// pose / background / weapon names live in LOC.look (they change with the language)
function lookLoad() {
  let o = null; try { o = JSON.parse(localStorage.getItem("lr_look") || "null"); } catch (e) {}
  const l = lookClean(o); LOOK.set = !!o && l.g >= 0; LOOK.b = Math.max(0, l.b); LOOK.g = Math.max(0, l.g); LOOK.v = Math.max(0, l.v);
}
function lookSave() { LOOK.set = true; try { localStorage.setItem("lr_look", JSON.stringify({ b: LOOK.b, g: LOOK.g, v: LOOK.v })); } catch (e) {} }
// what we ask the server for (no saved choice -> let the server hand out distinct defaults)
function lookWant() { return LOOK.set ? { b: LOOK.b, g: LOOK.g, v: LOOK.v } : { b: -1, g: -1, v: -1 }; }
// my entry in the lobby (looks can only be changed while the room is in the lobby)
function lookMe() { const r = NET.room; return r && r.st === "lobby" && NET.on ? r.pl.find((p) => p.id === NET.id) || null : null; }
function lookCur() { const me = lookMe(); return me ? { b: me.b | 0, g: me.c | 0, v: me.v | 0 } : { b: LOOK.b, g: LOOK.g, v: LOOK.v }; }
// glow colours other players already use (lobby only)
function lookTaken() { const r = NET.room, s = new Set(); if (r && NET.on) for (const p of r.pl) if (p.id !== NET.id) s.add(p.c | 0); return s; }
function lookSetPart(k, val) {
  const me = lookMe(), cur = lookCur(); cur[k] = val; LOOK.b = cur.b; LOOK.g = cur.g; LOOK.v = cur.v; lookSave();
  if (me) { me.b = cur.b; me.c = cur.g; me.v = cur.v; netSend({ t: "look", b: cur.b, g: cur.g, v: cur.v }); LOOK.sentT = performance.now(); }
}
const _myL = { b: 0, g: 0, v: 0 };
// look of the local player (co-op: the server-confirmed one)
function myLook() {
  const r = NET.room, me = r && NET.on ? r.pl.find((p) => p.id === NET.id) : null;
  if (me) { _myL.b = me.b | 0; _myL.g = me.c | 0; _myL.v = me.v | 0; } else { _myL.b = LOOK.b; _myL.g = LOOK.g; _myL.v = LOOK.v; } return _myL;
}
// room update hook (14_net.js): the look screen reads the room directly; only drop a stale note
function lookOnRoom(m, first) { if (first) LOOK.note = null; }
// server: the wanted glow was taken -> nearest free one
function lookTakenMsg(m) {
  const t = LOC.look.note(LOC.look.glowNames[m.w] || "?", LOC.look.glowNames[m.g] || "?"); LOOK.note = { txt: t, t: performance.now() };
  if (UI.scr) toast(t, PAL.amb); hudFeed(t, PAL.amb);
}
// ---------- low-poly player model ----------
// Built from instanced boxes (same batch as enemies): ~45 boxes, IK arms/legs, three head variants. Feet at the origin, faces -z.
const _lj = new Float32Array(60), _pM = m4.create(), _pB = m4.create(), _pT = m4.create(), _pH = m4.create(), _pA = m4.create(), _pF = m4.create();
function xpt(M, x, y, z, o, i) { o[i] = M[0] * x + M[4] * y + M[8] * z + M[12]; o[i + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; o[i + 2] = M[2] * x + M[6] * y + M[10] * z + M[14]; }
// oriented box from point a to point b (w across `side`, d across the third axis)
function segBox(B, o, ia, ib, w, d, sx, sy, sz, r, g, b, em, lr, lg, lb, layer, ext) {
  const ax = o[ia], ay = o[ia + 1], az = o[ia + 2]; let yx = o[ib] - ax, yy = o[ib + 1] - ay, yz = o[ib + 2] - az; const len = Math.hypot(yx, yy, yz) || 1e-4; yx /= len; yy /= len; yz /= len;
  let k = sx * yx + sy * yy + sz * yz, xx = sx - k * yx, xy = sy - k * yy, xz = sz - k * yz, xl = Math.hypot(xx, xy, xz);
  if (xl < 1e-3) { const fx = Math.abs(yz) < 0.9 ? 0 : 1, fz = 1 - fx; k = fx * yx + fz * yz; xx = fx - k * yx; xy = -k * yy; xz = fz - k * yz; xl = Math.hypot(xx, xy, xz) || 1; }
  xx /= xl; xy /= xl; xz /= xl; const zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx, L = len + (ext || 0);
  m4.basis(_eT, xx * w, xy * w, xz * w, yx * L, yy * L, yz * L, zx * d, zy * d, zz * d, (ax + o[ib]) / 2, (ay + o[ib + 1]) / 2, (az + o[ib + 2]) / 2);
  B.push(_eT, r, g, b, em, lr, lg, lb, layer);
}
// two-bone IK: root o[si], target o[ti] (clamped to reach in place), pole direction p -> middle joint o[ji]
function ik2(o, si, ti, ji, l1, l2, px, py, pz) {
  const sx = o[si], sy = o[si + 1], sz = o[si + 2]; let dx = o[ti] - sx, dy = o[ti + 1] - sy, dz = o[ti + 2] - sz, d = Math.hypot(dx, dy, dz) || 1e-4; dx /= d; dy /= d; dz /= d;
  d = clamp(d, Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.004); o[ti] = sx + dx * d; o[ti + 1] = sy + dy * d; o[ti + 2] = sz + dz * d;
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const k = px * dx + py * dy + pz * dz; let qx = px - k * dx, qy = py - k * dy, qz = pz - k * dz; const ql = Math.hypot(qx, qy, qz) || 1; qx /= ql; qy /= ql; qz /= ql;
  o[ji] = sx + dx * a + qx * h; o[ji + 1] = sy + dy * a + qy * h; o[ji + 2] = sz + dz * a + qz * h;
}
// joint slots in _lj
const J_HL = 0, J_HR = 3, J_FL = 6, J_FR = 9, J_KL = 12, J_KR = 15, J_SL = 18, J_SR = 21, J_AL = 24, J_AR = 27, J_EL = 30, J_ER = 33, J_T = 36, J_U = 39;
const LK_DARK = [0.075, 0.075, 0.085];
// o: { ph, spd, pitch, w, slide, downed, swim, hit, em, dc, lr, lg, lb, t, fire, pump, under }
// player-model tint of the АВТОМАТ furniture (pbox colours run darker than the shop / view-model materials)
const AK_FURN_TP = AK_FURN.map((v) => v * 0.6);
function drawPlayerModel(B, x, y, z, yaw, bi, gi, vi, o) {
  const bc = BODY_COLORS[bi] || BODY_COLORS[0], gc = PCOLORS[gi] || PCOLORS[0], t = o.t, j = _lj;
  const hit = o.hit > 0 ? 1.6 : 0, lr = o.lr + hit, lg = o.lg + hit * 0.55, lb = o.lb + hit * 0.45;
  let em = o.em; if (o.under) em *= 1.3;
  const sr = bc[0] * 0.92, sg = bc[1] * 0.92, sb = bc[2] * 0.92, dr = bc[0] * 0.55, dg = bc[1] * 0.55, db = bc[2] * 0.55; // suit / suit shade
  const pr = bc[0] * 0.32 + 0.1, pg = bc[1] * 0.32 + 0.1, pb = bc[2] * 0.32 + 0.11; // armour plates (dark, tinted)
  const kr = LK_DARK[0], kg = LK_DARK[1], kb = LK_DARK[2], gr = gc[0], gg = gc[1], gb = gc[2];
  const M = m4.fromTY(_pM, x, y, z, yaw), down = !!o.downed, k = down ? 0 : clamp(o.spd / 6, 0, 1), ph = o.ph;
  // body frame: standing / swim tilt / prone
  const Mb = _pB; Mb.set(M);
  let hipY = 0.94 - 0.035 * k + Math.abs(Math.cos(ph)) * 0.035 * k, lean = 0.1 * k, twist = Math.sin(ph) * 0.1 * k;
  if (down) { m4.translate(Mb, 0, 0.17, 0.86); m4.rotX(Mb, -1.42); m4.rotZ(Mb, Math.sin(t * 3) * 0.05); hipY = 0.94; lean = 0; twist = Math.sin(t * 3) * 0.08; }
  else if (o.slide) { hipY = 0.5; lean = -0.45; twist = 0; }
  else if (o.swim > 0) { const a = o.swim * (0.35 + 0.45 * k); m4.translate(Mb, 0, 0.95, 0); m4.rotX(Mb, -a); m4.translate(Mb, 0, -0.95, 0); hipY = 0.95; lean = 0; twist = Math.sin(t * 2.2) * 0.05; }
  const rx = Mb[0], ry = Mb[1], rz = Mb[2], ux = Mb[4], uy = Mb[5], uz = Mb[6], fx = -Mb[8], fy = -Mb[9], fz = -Mb[10]; // right / up / forward
  const Tm = _pT; Tm.set(Mb); m4.translate(Tm, 0, hipY, 0); m4.rotX(Tm, -lean); m4.rotY(Tm, twist);
  // ---- legs (IK)
  xpt(Tm, -0.11, -0.02, 0, j, J_HL); xpt(Tm, 0.11, -0.02, 0, j, J_HR);
  for (let s = -1; s <= 1; s += 2) {
    const fi = s < 0 ? J_FL : J_FR, ki = s < 0 ? J_KL : J_KR, hi = s < 0 ? J_HL : J_HR; let lx = s * 0.12, ly = 0.08, lz = 0;
    if (down) { ly = 0.06 + (s > 0 ? 0.22 + Math.sin(t * 3) * 0.06 : 0); lx = s * (s > 0 ? 0.2 : 0.14); lz = s > 0 ? -0.05 : 0; }
    else if (o.slide) { if (s > 0) { lx = 0.13; ly = 0.09; lz = -0.74; } else { lx = -0.14; ly = 0.07; lz = 0.14; } }
    else if (o.swim > 0) { const q = Math.sin(t * 9 + (s > 0 ? 0 : Math.PI)); ly = 0.1 + q * 0.04; lz = 0.06 + q * 0.13; }
    else { const p2 = ph + (s > 0 ? 0 : Math.PI); lz = -Math.sin(p2) * 0.36 * k; ly = 0.08 + Math.max(0, Math.cos(p2)) * 0.17 * k; }
    xpt(Mb, lx, ly, lz, j, fi);
    const kp = down ? 1 : 0.15, kf = down ? 0.15 : 1; ik2(j, hi, fi, ki, 0.45, 0.45, fx * kf + rx * s * kp, fy * kf + ry * s * kp, fz * kf + rz * s * kp);
    segBox(B, j, hi, ki, 0.15, 0.16, rx, ry, rz, sr, sg, sb, 0, lr, lg, lb, T.grain, 0.06); // thigh
    for (let q = 0; q < 3; q++) { j[J_T + q] = j[hi + q] * 0.88 + j[ki + q] * 0.12 + (q ? q === 1 ? ry : rz : rx) * s * 0.079; j[J_U + q] = j[hi + q] * 0.25 + j[ki + q] * 0.75 + (q ? q === 1 ? ry : rz : rx) * s * 0.072; }
    segBox(B, j, J_T, J_U, 0.016, 0.05, rx, ry, rz, gr, gg, gb, em * 0.7, 0, 0, 0, T.white, 0); // thigh light strip
    segBox(B, j, ki, fi, 0.125, 0.135, rx, ry, rz, dr, dg, db, 0, lr, lg, lb, T.grain, 0.03); // shin
    j[J_T] = j[ki] + (j[fi] - j[ki]) * 0.24; j[J_T + 1] = j[ki + 1] + (j[fi + 1] - j[ki + 1]) * 0.24; j[J_T + 2] = j[ki + 2] + (j[fi + 2] - j[ki + 2]) * 0.24;
    segBox(B, j, ki, J_T, 0.135, 0.17, rx, ry, rz, pr, pg, pb, 0, lr, lg, lb, T.gunmetal, 0.04); // knee pad
    const F = _pF; F.set(Mb); F[12] = j[fi]; F[13] = j[fi + 1]; F[14] = j[fi + 2]; if (!down && !o.slide && !o.swim) m4.rotX(F, Math.max(0, Math.cos(ph + (s > 0 ? 0 : Math.PI))) * 0.35 * k);
    pbox(F, 0, -0.035, -0.05, 0.13, 0.1, 0.27, kr, kg, kb, 0, lr, lg, lb, T.glove, B); // boot
  }
  // ---- torso
  pbox(Tm, 0, 0, 0, 0.33, 0.17, 0.22, dr, dg, db, 0, lr, lg, lb, T.grain, B); // pelvis
  pbox(Tm, 0, 0.09, 0, 0.35, 0.05, 0.245, kr, kg, kb, 0, lr, lg, lb, T.glove, B); // belt
  pbox(Tm, 0, 0.09, -0.126, 0.07, 0.035, 0.012, gr, gg, gb, em * 0.8, 0, 0, 0, T.white, B); // buckle light
  pbox(Tm, 0, 0.21, 0, 0.29, 0.18, 0.2, sr, sg, sb, 0, lr, lg, lb, T.grain, B); // abdomen
  pbox(Tm, 0, 0.43, 0, 0.42, 0.28, 0.25, sr, sg, sb, 0, lr, lg, lb, T.grain, B); // chest
  pbox(Tm, 0, 0.42, -0.13, 0.34, 0.2, 0.035, pr, pg, pb, 0, lr, lg, lb, T.gunmetal, B); // chest plate
  pbox(Tm, 0, 0.475, -0.149, 0.24, 0.036, 0.012, gr, gg, gb, em, 0, 0, 0, T.white, B); // chest light bar
  pbox(Tm, 0, 0.585, 0, 0.27, 0.05, 0.22, pr, pg, pb, 0, lr, lg, lb, T.gunmetal, B); // collar
  pbox(Tm, 0, 0.39, 0.185, 0.3, 0.34, 0.13, pr * 0.8, pg * 0.8, pb * 0.8, 0, lr, lg, lb, T.gunmetal, B); // backpack
  for (let s = -1; s <= 1; s += 2) {
    pbox(Tm, s * 0.085, 0.38, 0.255, 0.036, 0.25, 0.02, gr, gg, gb, em * 0.9, 0, 0, 0, T.white, B); // pack tubes
    pbox(Tm, s * 0.27, 0.54, 0, 0.13, 0.085, 0.2, pr, pg, pb, 0, lr, lg, lb, T.gunmetal, B); // shoulder pad
    pbox(Tm, s * 0.338, 0.535, 0, 0.012, 0.03, 0.12, gr, gg, gb, em * 0.75, 0, 0, 0, T.white, B); // pad light
  }
  pbox(Tm, 0, 0.63, 0, 0.1, 0.07, 0.1, kr, kg, kb, 0, lr, lg, lb, T.glove, B); // neck
  // ---- head (cancels the torso lean/twist, follows the aim pitch)
  const Hm = _pH; Hm.set(Tm); m4.translate(Hm, 0, 0.75, 0); m4.rotY(Hm, -twist); m4.rotX(Hm, lean + (down ? 1.1 : clamp(o.pitch, -0.8, 0.8) * 0.7));
  if (vi === 1) { // hood
    pbox(Hm, 0, 0.02, 0.02, 0.3, 0.3, 0.31, dr, dg, db, 0, lr, lg, lb, T.grain, B);
    pbox(Hm, 0, -0.01, -0.136, 0.19, 0.17, 0.02, 0.02, 0.02, 0.025, 0, lr * 0.3, lg * 0.3, lb * 0.3, T.white, B);
    for (let s = -1; s <= 1; s += 2) pbox(Hm, s * 0.052, 0.025, -0.15, 0.052, 0.024, 0.012, gr, gg, gb, em * 1.25, 0, 0, 0, T.white, B);
    pbox(Hm, 0, 0.155, -0.12, 0.23, 0.05, 0.09, dr, dg, db, 0, lr, lg, lb, T.grain, B);
    pbox(Hm, 0, -0.13, 0.15, 0.2, 0.12, 0.07, dr, dg, db, 0, lr, lg, lb, T.grain, B);
  } else if (vi === 2) { // gas mask
    pbox(Hm, 0, 0.02, 0, 0.25, 0.27, 0.27, 0.13, 0.13, 0.12, 0, lr, lg, lb, T.glove, B);
    pbox(Hm, 0, 0.065, 0, 0.27, 0.035, 0.29, sr, sg, sb, 0, lr, lg, lb, T.grain, B);
    for (let s = -1; s <= 1; s += 2) pbox(Hm, s * 0.062, 0.035, -0.138, 0.078, 0.072, 0.016, gr, gg, gb, em * 1.1, 0, 0, 0, T.white, B);
    pbox(Hm, 0, -0.085, -0.17, 0.095, 0.095, 0.1, sr, sg, sb, 0, lr, lg, lb, T.gunmetal, B);
    pbox(Hm, 0, -0.085, -0.224, 0.06, 0.06, 0.012, gr, gg, gb, em * 0.45, 0, 0, 0, T.white, B);
  } else { // helmet
    pbox(Hm, 0, 0.05, 0.01, 0.285, 0.19, 0.3, sr, sg, sb, 0, lr, lg, lb, T.gunmetal, B);
    pbox(Hm, 0, -0.065, -0.02, 0.22, 0.1, 0.25, kr, kg, kb, 0, lr, lg, lb, T.glove, B);
    pbox(Hm, 0, 0.0, -0.152, 0.25, 0.058, 0.014, gr, gg, gb, em * 1.15, 0, 0, 0, T.white, B);
    for (let s = -1; s <= 1; s += 2) pbox(Hm, s * 0.148, 0.0, 0.0, 0.03, 0.085, 0.09, pr, pg, pb, 0, lr, lg, lb, T.gunmetal, B);
    pbox(Hm, -0.12, 0.23, 0.07, 0.014, 0.2, 0.014, kr, kg, kb, 0, lr, lg, lb, T.glove, B);
    pbox(Hm, -0.12, 0.335, 0.07, 0.032, 0.032, 0.032, gr, gg, gb, em * 1.6, 0, 0, 0, T.white, B);
  }
  // ---- arms: IK to the weapon (aim frame at the chest) or crawl / wave when DOWNED
  xpt(Tm, -0.235, 0.53, 0, j, J_SL); xpt(Tm, 0.235, 0.53, 0, j, J_SR);
  const A = _pA; let wp = 0;
  if (down) {
    xpt(Mb, -0.28, 1.88 + Math.sin(t * 3) * 0.1, -0.2, j, J_AL); xpt(Mb, 0.36 + Math.sin(t * 7) * 0.1, 1.62, 0.42, j, J_AR);
  } else {
    xpt(Tm, 0, 0.47, 0, j, J_U); m4.fromTY(A, j[J_U], j[J_U + 1], j[J_U + 2], yaw); m4.rotX(A, clamp(o.pitch, -1.2, 1.2) + (o.fire || 0) * 0.06); m4.translate(A, 0, 0, (o.fire || 0) * 0.05);
    wp = o.w >= 1 ? 1 : 0; const pk = o.w === 1 ? o.pump || 0 : 0;
    if (wp) { xpt(A, 0.12, -0.07, -0.19, j, J_AR); xpt(A, 0.115, -0.085, -0.47 + pk * 0.06, j, J_AL); } else { xpt(A, 0.07, -0.06, -0.37, j, J_AR); xpt(A, 0.035, -0.09, -0.34, j, J_AL); }
  }
  for (let s = -1; s <= 1; s += 2) {
    const si = s < 0 ? J_SL : J_SR, ai = s < 0 ? J_AL : J_AR, ei = s < 0 ? J_EL : J_ER;
    ik2(j, si, ai, ei, 0.31, 0.34, rx * s * 0.8 - ux * 0.6 + fx * 0.1, ry * s * 0.8 - uy * 0.6 + fy * 0.1, rz * s * 0.8 - uz * 0.6 + fz * 0.1);
    segBox(B, j, si, ei, 0.115, 0.12, fx, fy, fz, sr, sg, sb, 0, lr, lg, lb, T.grain, 0.05); // upper arm
    segBox(B, j, ei, ai, 0.1, 0.105, fx, fy, fz, dr, dg, db, 0, lr, lg, lb, T.grain, 0.03); // forearm
    j[J_T] = j[ai] + (j[ai] - j[ei]) * 0.28; j[J_T + 1] = j[ai + 1] + (j[ai + 1] - j[ei + 1]) * 0.28; j[J_T + 2] = j[ai + 2] + (j[ai + 2] - j[ei + 2]) * 0.28;
    segBox(B, j, ai, J_T, 0.095, 0.11, fx, fy, fz, kr, kg, kb, 0, lr, lg, lb, T.glove, 0.02); // glove
  }
  if (down) return;
  // ---- weapon (in the aim frame; the glow strip uses the player colour, the wrap the suit colour)
  if (o.w === 3) { // BAZOOKA: wide tube, flared ends, grips and offset sight
    pbox(A, 0.14, 0.025, -0.34, 0.14, 0.14, 0.9, 0.23, 0.29, 0.14, 0, lr, lg, lb, T.gunmetal, B);
    for (const zz of [-0.78, 0.1]) pbox(A, 0.14, 0.025, zz, 0.19, 0.19, 0.06, 0.13, 0.14, 0.12, 0, lr, lg, lb, T.gunmetal, B);
    pbox(A, 0.14, 0.025, -0.815, 0.135, 0.135, 0.012, 0.025, 0.025, 0.02, 0, lr, lg, lb, T.white, B);
    pbox(A, 0.14, -0.1, -0.2, 0.065, 0.13, 0.07, dr, dg, db, 0, lr, lg, lb, T.glove, B);
    pbox(A, 0.14, -0.08, -0.48, 0.08, 0.06, 0.15, dr, dg, db, 0, lr, lg, lb, T.grain, B);
    pbox(A, 0.045, 0.13, -0.38, 0.045, 0.09, 0.11, 0.15, 0.16, 0.14, 0, lr, lg, lb, T.gunmetal, B);
    pbox(A, 0.215, 0.04, -0.34, 0.012, 0.025, 0.5, gr, gg, gb, em, 0, 0, 0, T.white, B);
    pbox(A, 0.14, 0.099, -0.25, 0.028, 0.008, 0.34, gr, gg, gb, em, 0, 0, 0, T.white, B);
    pbox(A, 0.14, 0.025, 0.1, 0.198, 0.198, 0.018, gr, gg, gb, em * 0.9, 0, 0, 0, T.white, B);
  } else if (o.w === 2) { // NEON RAIL: receiver, twin prongs, cyan coils, stock, player glow strip
    pbox(A, 0.12, -0.0, -0.26, 0.085, 0.1, 0.3, 0.2, 0.21, 0.25, 0, lr, lg, lb, T.gunmetal, B);
    for (const sx of [-1, 1]) pbox(A, 0.12 + sx * 0.03, 0.01, -0.6, 0.022, 0.05, 0.42, 0.13, 0.13, 0.16, 0, lr, lg, lb, T.gunmetal, B);
    const ce = em * (1.2 + (o.chg || 0) * 1.6);
    for (let i = 0; i < 3; i++) pbox(A, 0.12, 0.01, -0.5 - i * 0.1, 0.09, 0.066, 0.026, RAIL_COL[0], RAIL_COL[1], RAIL_COL[2], ce, 0, 0, 0, T.white, B);
    pbox(A, 0.12, 0.012, -0.6, 0.01, 0.014, 0.4, RAIL_COL[0], RAIL_COL[1], RAIL_COL[2], ce * 1.2, 0, 0, 0, T.white, B);
    pbox(A, 0.12, 0.07, -0.22, 0.07, 0.04, 0.18, 0.12, 0.12, 0.15, 0, lr, lg, lb, T.gunmetal, B);
    pbox(A, 0.12, -0.055, -0.02, 0.06, 0.11, 0.24, dr, dg, db, 0, lr, lg, lb, T.grain, B);
    pbox(A, 0.163, 0.0, -0.26, 0.008, 0.02, 0.26, gr, gg, gb, em * 0.9, 0, 0, 0, T.white, B);
  } else if (o.w === 4) { // АВТОМАТ: receiver, polymer handguard and stock (AK_FURN), thin long barrel, curved magazine, player glow strip
    pbox(A, 0.12, 0.0, -0.3, 0.06, 0.09, 0.26, 0.24, 0.24, 0.27, 0, lr, lg, lb, T.gunmetal, B);
    pbox(A, 0.12, 0.012, -0.66, 0.026, 0.026, 0.34, 0.2, 0.2, 0.22, 0, lr, lg, lb, T.gunmetal, B);
    pbox(A, 0.12, -0.01, -0.52, 0.058, 0.07, 0.16, AK_FURN_TP[0], AK_FURN_TP[1], AK_FURN_TP[2], 0, lr, lg, lb, T.grain, B);
    pbox(A, 0.12, -0.11, -0.33, 0.04, 0.13, 0.07, 0.15, 0.14, 0.14, 0, lr, lg, lb, T.gunmetal, B);
    pbox(A, 0.12, -0.045, -0.03, 0.055, 0.09, 0.24, AK_FURN_TP[0], AK_FURN_TP[1], AK_FURN_TP[2], 0, lr, lg, lb, T.grain, B);
    pbox(A, 0.152, 0.01, -0.32, 0.008, 0.02, 0.24, gr, gg, gb, em * 0.9, 0, 0, 0, T.white, B);
    pbox(A, 0.12, 0.04, -0.8, 0.012, 0.03, 0.012, gr, gg, gb, em, 0, 0, 0, T.white, B);
  } else if (wp) {
    pbox(A, 0.12, -0.01, -0.28, 0.07, 0.1, 0.26, 0.24, 0.24, 0.27, 0, lr, lg, lb, T.gunmetal, B);
    pbox(A, 0.12, 0.016, -0.62, 0.046, 0.046, 0.44, 0.2, 0.2, 0.22, 0, lr, lg, lb, T.gunmetal, B);
    pbox(A, 0.12, -0.038, -0.56, 0.04, 0.034, 0.36, 0.15, 0.15, 0.16, 0, lr, lg, lb, T.gunmetal, B);
    pbox(A, 0.12, -0.045, -0.47 + (o.pump || 0) * 0.06, 0.068, 0.062, 0.15, dr, dg, db, 0, lr, lg, lb, T.grain, B);
    pbox(A, 0.12, -0.055, -0.03, 0.06, 0.11, 0.26, 0.13, 0.125, 0.135, 0, lr, lg, lb, T.gunmetal, B);
    pbox(A, 0.153, 0.016, -0.55, 0.008, 0.02, 0.38, gr, gg, gb, em * 0.9, 0, 0, 0, T.white, B);
    pbox(A, 0.12, 0.045, -0.2, 0.014, 0.012, 0.12, gr, gg, gb, em, 0, 0, 0, T.white, B);
  } else {
    pbox(A, 0.07, 0.0, -0.47, 0.05, 0.065, 0.25, 0.26, 0.26, 0.29, 0, lr, lg, lb, T.gunmetal, B);
    pbox(A, 0.07, -0.07, -0.385, 0.045, 0.12, 0.06, 0.12, 0.12, 0.13, 0, lr, lg, lb, T.glove, B);
    pbox(A, 0.07, -0.072, -0.385, 0.05, 0.05, 0.065, dr, dg, db, 0, lr, lg, lb, T.grain, B);
    pbox(A, 0.07, 0.037, -0.47, 0.02, 0.012, 0.21, gr, gg, gb, em * 0.9, 0, 0, 0, T.white, B);
  }
}
// muzzle of a model drawn with drawPlayerModel (approximation of the aim frame; used for remote tracers)
function lookMuzzle(x, y, z, yaw, pitch, w, slide, out) {
  const cp = Math.cos(pitch), fx = -Math.sin(yaw) * cp, fz = -Math.cos(yaw) * cp, rx = Math.cos(yaw), rz = -Math.sin(yaw), f = w === 2 ? 0.9 : w === 1 || w === 4 ? 0.84 : 0.6, s = w >= 1 ? 0.12 : 0.07;
  out[0] = x + fx * f + rx * s; out[1] = y + (slide ? 0.95 : 1.41) + Math.sin(pitch) * f; out[2] = z + fz * f + rz * s; return out;
}
// ---------- preview (character screen): rendered into the low-res scene target, so it gets the same PS1 look ----------
const PENV = { cx: 0, cy: 0, cz: 0, snapX: 0, snapY: 0, ambSky: new Float32Array(3), ambGnd: new Float32Array(3), dirDir: new Float32Array([0.32, -0.9, 0.28]), dirCol: new Float32Array(3), fog0: 8, fog1: 40,
  fogCol: new Float32Array(3), time: 0, bakeMul: 1, flick: new Float32Array([1, 1, 1, 1]), affine: 1, caustic: 0, emBoost: 1 };
const PV_LPOS = new Float32Array(48), PV_LCOL = new Float32Array(48), _pvC = m4.create(), _pvV = m4.create(), _pvP = m4.create(), _pvVP = m4.create(), _pvM = m4.create();
const PV_O = { ph: 0, spd: 0, pitch: 0, w: 1, slide: 0, downed: 0, swim: 0, hit: 0, em: 1.05, dc: 0, lr: 0.2, lg: 0.2, lb: 0.2, t: 0, fire: 0, pump: 0, under: false };
function lookPreviewRender() {
  const pv = LOOK.pv; if (!pv || UI.scr !== "look" || !R.rtS) return;
  if (!R.pv) { R.pv = new Batch(unitCubeData(), 220); R.pvA = new Batch(unitCubeData(), 24); }
  const sx = (UI.k * R.W) / R.outW, sy = (UI.k * R.H) / R.outH, x0 = Math.max(0, Math.floor(pv.x * sx)), x1 = Math.min(R.W, Math.ceil((pv.x + pv.w) * sx)), y0 = Math.max(0, Math.floor(R.H - (pv.y + pv.h) * sy)), y1 = Math.min(R.H, Math.ceil(R.H - pv.y * sy));
  const w = x1 - x0, h = y1 - y0; if (w < 8 || h < 8) return;
  const th = THEMES[LOOK.bg] || THEMES[0], t = S.real, L = lookCur(), pose = LOOK.pose, o = PV_O;
  if (LOOK.spin && !UI.drag) LOOK.rot += (S.rawDt || 0.016) * 0.6;
  // pose
  o.t = t; o.spd = pose === 1 ? 7 : pose === 4 ? 3 : 0; o.ph = t * 7 * 1.6; o.slide = pose === 3 ? 1 : 0; o.swim = pose === 4 ? 1 : 0; o.downed = pose === 5 ? 1 : 0; o.w = LOOK.wpn === 1 ? 0 : 1;
  const fp = t % 0.42; o.fire = pose === 2 ? Math.max(0, 1 - fp / 0.12) : 0; o.pitch = pose === 2 ? 0.04 : pose === 4 ? -0.1 : 0; o.pump = pose === 2 && o.w === 1 && fp > 0.16 && fp < 0.36 ? Math.sin(((fp - 0.16) / 0.2) * Math.PI) : 0;
  o.hit = pose === 2 && t % 1.5 < 0.1 ? 1 : 0; o.under = LOOK.bg === 6; o.em = 1.05 * (o.downed ? 0.6 + 0.4 * Math.sin(t * 8) : 1);
  const lit = [0.16, 0.15, 0.15, 0.15, 0.22, 0.2, 0.16, 0.14][LOOK.bg] || 0.15; o.lr = lit; o.lg = lit; o.lb = lit * 1.05;
  // env from the chosen zone
  const E = PENV; for (let i = 0; i < 3; i++) { E.ambSky[i] = th.ambSkyRGB[i] * 1.5; E.ambGnd[i] = th.ambGndRGB[i] * 1.3; E.fogCol[i] = th.fogRGB[i]; }
  E.caustic = th.caustic || 0; E.time = t; E.snapX = w * 0.5; E.snapY = h * 0.5; E.fog0 = LOOK.bg === 6 ? 3 : 7; E.fog1 = LOOK.bg === 6 ? 14 : 30;
  if (LOOK.bg === 7) E.dirCol.set([0.35, 0.36, 0.42]); else if (LOOK.bg === 6) E.dirCol.set([0.05, 0.16, 0.2]); else E.dirCol.set([0, 0, 0]);
  // camera orbit
  const ty = o.downed ? 0.4 : o.slide ? 0.8 : 1.0, d = o.downed ? 3.1 : 3.5, yaw = LOOK.rot, cx = Math.sin(yaw) * d, cz = Math.cos(yaw) * d, cy = ty + (o.downed ? 0.9 : 0.3);
  m4.fromTY(_pvC, cx, cy, cz, yaw); m4.rotX(_pvC, -Math.atan2(cy - ty, d)); m4.invRigid(_pvV, _pvC); m4.perspective(_pvP, Math.max(0.62, 0.72 / Math.max(0.75, Math.min(1.25, w / h))), w / h, 0.05, 60); m4.mul(_pvVP, _pvP, _pvV); E.cx = cx; E.cy = cy; E.cz = cz;
  // two lights that follow the camera: warm key from the zone palette, coloured rim behind
  const p0 = th.palRGB[0], p1 = th.palRGB[1], kx = Math.cos(yaw), kz = -Math.sin(yaw);
  PV_LPOS.set([cx * 0.7 - kx * 1.6, 2.8, cz * 0.7 - kz * 1.6, 12, -cx * 0.8 + kx * 1.2, 2.2, -cz * 0.8 + kz * 1.2, 8], 0);
  PV_LCOL.set([0.75 + p0[0] * 0.35, 0.72 + p0[1] * 0.35, 0.68 + p0[2] * 0.35, 0, p1[0] * 1.1, p1[1] * 1.1, p1[2] * 1.1, 0], 0);
  // fill
  const B = R.pv, BA = R.pvA; B.clear(); BA.clear();
  const fl = th.floor || { layer: "carpet" }, wl = th.wall || { layer: "wallpaper" }, fcol = fl.col || [1, 1, 1];
  m4.fromTY(_pvM, 0, -0.06, 0, 0); m4.scale(_pvM, 3.2, 0.12, 3.2); B.push(_pvM, fcol[0] * 0.9, fcol[1] * 0.9, fcol[2] * 0.9, 0, 0.12, 0.12, 0.12, T[fl.layer] || T.carpet);
  m4.fromTY(_pvM, -Math.sin(yaw) * 2.6, 1.6, -Math.cos(yaw) * 2.6, yaw); m4.scale(_pvM, 6, 3.4, 0.1); const wc = wl.col || [1, 1, 1]; B.push(_pvM, wc[0] * 0.7, wc[1] * 0.7, wc[2] * 0.7, 0, 0.05, 0.05, 0.05, T[wl.layer] || T.wallpaper);
  drawPlayerModel(B, 0, 0, 0, 0, L.b, L.g, L.v, o);
  const gc = PCOLORS[L.g] || PCOLORS[0];
  m4.fromTY(_pvM, 0, 0.012, 0, t * 0.8); m4.scale(_pvM, 1.15, 0.02, 1.15); BA.push(_pvM, gc[0], gc[1], gc[2], 0.55, 0, 0, 0, T.flash);
  if (!o.downed) { m4.fromTY(_pvM, 0, 2.15, 0, t * 2); m4.scale(_pvM, 0.09, 0.09, 0.09); BA.push(_pvM, gc[0], gc[1], gc[2], 1.6, 0, 0, 0, T.white); }
  else { beamMatrix(_pvM, 0, 0.3, 0, 0, 3.2, 0, 0.07, 0.07); BA.push(_pvM, 1, 0.15, 0.1, 1.2 + (0.5 + 0.5 * Math.sin(t * 8)) * 2, 0, 0, 0, T.white); }
  if (pose === 2 && fp < 0.06) { lookMuzzle(0, 0, 0, 0, o.pitch, o.w, 0, _cq); m4.fromTY(_pvM, _cq[0], _cq[1], _cq[2], t * 13); m4.scale(_pvM, 0.3, 0.3, 0.3); BA.push(_pvM, gc[0], gc[1], gc[2], 3, 0, 0, 0, T.flash); }
  // draw
  gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, y0, w, h); gl.viewport(x0, y0, w, h);
  gl.clearColor(E.fogCol[0], E.fogCol[1], E.fogCol[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
  setCommon(R.pI, _pvVP, E); R.pI.v4("u_lpos", PV_LPOS); R.pI.v4("u_lcol", PV_LCOL); R.pI.i1("u_nl", 2); B.draw();
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); setCommon(R.pA, _pvVP, E); R.pA.i1("u_nl", 0); BA.draw();
  gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, R.W, R.H);
}
// ---------- 9x10 pixel avatar (lobby rows, HUD cards, score table) ----------
function lookIcon(c, x, y, bi, gi, vi, dim) {
  const bc = BODY_COLORS[bi] || BODY_COLORS[0], gc = PCOLORS[gi] || PCOLORS[0], b = dim ? PAL.gryD : css(bc), bd = dim ? "#3a3a2c" : css([bc[0] * 0.6, bc[1] * 0.6, bc[2] * 0.6]), g = dim ? PAL.gry : css(gc), k = "#11120a";
  x = Math.round(x); y = Math.round(y); const R2 = (xx, yy, w, h, col) => { c.fillStyle = col; c.fillRect(x + xx, y + yy, w, h); };
  R2(1, 6, 7, 4, k); R2(0, 7, 9, 3, b); R2(3, 7, 3, 1, g); // shoulders + chest light
  if (vi === 1) { R2(2, 0, 5, 1, bd); R2(1, 1, 7, 5, bd); R2(3, 2, 3, 3, k); R2(3, 3, 1, 1, g); R2(5, 3, 1, 1, g); }
  else if (vi === 2) { R2(2, 0, 5, 5, "#2a2a22"); R2(2, 1, 2, 2, g); R2(5, 1, 2, 2, g); R2(4, 4, 1, 2, b); R2(1, 2, 1, 1, b); R2(7, 2, 1, 1, b); }
  else { R2(2, 0, 5, 2, b); R2(1, 1, 7, 3, b); R2(2, 2, 5, 1, g); R2(3, 4, 3, 1, k); R2(0, 0, 1, 1, g); }
  return 9;
}
// ---------- character screen ----------
// swatch strip widget: label + value on top, n colour cells below (click a cell, ←→ / wheel to step)
function swatchRow(c, id, x, y, w, label, idx, cols, names, set, skip) {
  const n = cols.length, h = 19, foc = item({ id, x, y, w, h, kind: "pick", label,
    adj: (d) => { let i = idx; for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (!skip || !skip.has(i)) break; } set(i); },
    pick: (px) => { if (px === null || px === undefined) { let i = idx; for (let k = 0; k < n; k++) { i = (i + 1) % n; if (!skip || !skip.has(i)) break; } set(i); return; }
      const i = clamp(Math.floor(((px - x) / w) * n), 0, n - 1); if (!skip || !skip.has(i)) set(i); else uiSfx("err"); } });
  txt(c, label, x, y, foc ? PAL.yel : PAL.gryL, { maxW: w - 62 }); txt(c, names[idx] || "?", x + w, y, foc ? PAL.yel : PAL.wht, { al: 1, maxW: 60 });
  const cw = Math.floor((w - (n - 1) * 2) / n), cy = y + 10;
  for (let i = 0; i < n; i++) {
    const cx = x + i * (cw + 2), col = cols[i], tk = skip && skip.has(i);
    c.fillStyle = "#000"; c.fillRect(cx + 1, cy + 1, cw, 8);
    c.globalAlpha = tk ? 0.28 : 1; c.fillStyle = css(col); c.fillRect(cx, cy, cw, 8); c.globalAlpha = 1;
    if (tk) { c.fillStyle = PAL.ink; for (let q = 0; q < Math.min(cw, 8); q++) { c.fillRect(cx + Math.round((q * (cw - 1)) / 7), cy + q, 1, 1); c.fillRect(cx + cw - 1 - Math.round((q * (cw - 1)) / 7), cy + q, 1, 1); } }
    if (i === idx) { c.fillStyle = foc ? PAL.yel : PAL.wht; c.fillRect(cx - 1, cy - 2, cw + 2, 1); c.fillRect(cx - 1, cy + 9, cw + 2, 1); c.fillRect(cx - 2, cy - 1, 1, 10); c.fillRect(cx + cw + 1, cy - 1, 1, 10); }
  }
  return h;
}
function lookRandom() {
  const cur = lookCur(), tk = lookTaken(), free = []; for (let i = 0; i < PCOLORS.length; i++) if (!tk.has(i)) free.push(i);
  let b = cur.b, v = cur.v, g = cur.g; for (let i = 0; i < 6 && b === cur.b && v === cur.v && g === cur.g; i++) { b = (Math.random() * BODY_COLORS.length) | 0; v = (Math.random() * HEAD_NAMES.length) | 0; g = free.length ? free[(Math.random() * free.length) | 0] : g; }
  LOOK.b = b; LOOK.g = g; LOOK.v = v; lookSave(); const me = lookMe();
  if (me) { me.b = b; me.c = g; me.v = v; netSend({ t: "look", b, g, v }); LOOK.sentT = performance.now(); }
}
SCREENS.look = {
  draw(c) {
    const W = UI.W, lob = !!lookMe(), A = osd(c, lob ? "rec" : "play", LOC.look.osd), avail = A.bot - A.top;
    const cur = lookCur(), tk = lob ? lookTaken() : null, pw = Math.round(Math.min(W - 2 * U_M - 6, 440)), big = avail >= 230, rh = big ? 15 : 13, sh = big ? 24 : 21;
    const need = 22 + 2 * sh + 4 * rh + 3 + 9 + 4 + 14 + 6, ph = Math.min(avail, Math.max(need, Math.min(avail, 230))), y = Math.round(A.top + (avail - ph) / 2);
    const p = panel(c, (W - pw) / 2, y, pw, ph, lob ? LOC.look.lobbyTitle : LOC.look.title);
    const lw = clamp(Math.round(p.w * 0.4), 100, 180), rx = p.x + lw + 10, rw = p.r - rx; let yy = p.y;
    // right column: options
    yy += swatchRow(c, "lkBody", rx, yy, rw, LOC.look.suit, cur.b, BODY_COLORS, LOC.look.bodyNames, (i) => lookSetPart("b", i)) + sh - 19;
    yy += swatchRow(c, "lkGlow", rx, yy, rw, LOC.look.glow, cur.g, PCOLORS, LOC.look.glowNames, (i) => lookSetPart("g", i), tk) + sh - 19;
    // the choice shrinks for long labels ("BACKGROUND") instead of cutting them with "…" on a 320-wide screen
    const crow = (id, label, idx, names, set) => { const cw2 = Math.max(64, Math.min(124, rw - 8 - tw(label))), foc = UI.focus === id; txt(c, label, rx, yy + 2, foc ? PAL.yel : PAL.gryL, { maxW: rw - cw2 - 4 }); choice(c, id, rx + rw - cw2, yy, cw2, idx, names, set); yy += rh; };
    crow("lkHead", LOC.look.head, cur.v, LOC.look.headNames, (i) => lookSetPart("v", i));
    crow("lkPose", LOC.look.pose, LOOK.pose, LOC.look.poses, (i) => { LOOK.pose = i; });
    crow("lkWpn", LOC.look.weapon, LOOK.wpn, LOC.look.wpns, (i) => { LOOK.wpn = i; });
    crow("lkBg", LOC.look.bg, LOOK.bg, LOC.look.bgs, (i) => { LOOK.bg = i; });
    const nt = LOOK.note && performance.now() - LOOK.note.t < 5000 ? LOOK.note : null;
    txt(c, nt ? nt.txt : lob ? LOC.look.taken : LOC.look.saved, rx, p.b - 14 - 12, nt ? PAL.amb : PAL.gryD, { maxW: rw });
    const bw = (rw - 6) >> 1; btn(c, "lkRand", rx, p.b - 14, bw, LOC.look.random, lookRandom, { h: 14 }); btn(c, "lkDone", rx + bw + 6, p.b - 14, rw - bw - 6, LOC.look.done, () => this.back(), { h: 14, hot: true });
    // left column: 3D preview window (punched through the UI layer) + the HUD player card
    const cardH = 19, vx = p.x, vy = p.y, vh = p.h - cardH - 4;
    c.clearRect(vx, vy, lw, vh); LOOK.pv = { x: vx, y: vy, w: lw, h: vh };
    const fv = UI.focus === "lkView"; brackets(c, vx, vy, lw, vh, fv ? PAL.yel : PAL.yelD, 6); hline(c, vx, vy + vh, lw, PAL.edge);
    if (fv) txt(c, LOC.look.rotate, vx + lw / 2, vy + vh - 10, PAL.yel, { al: 0.5, maxW: lw - 8 });
    UI.items.push({ id: "lkView", x: vx, y: vy, w: lw, h: vh, kind: "slider", label: LOC.look.view,
      adj: (d) => { LOOK.rot += d * 0.4; LOOK.spin = false; }, setX: (px) => { const n = performance.now(); if (n - LOOK.dragT > 160) LOOK.lastX = px; LOOK.rot += (px - LOOK.lastX) * 0.045; LOOK.lastX = px; LOOK.dragT = n; LOOK.spin = false; } });
    const cy = p.b - cardH + 1, me = NET.room && NET.on ? NET.room.pl.find((q) => q.id === NET.id) : null, nm = me ? me.n : netNamePreview(), col = css(PCOLORS[cur.g] || PCOLORS[0]);
    c.fillStyle = "rgba(10,10,5,0.72)"; chamfer(c, vx, cy, lw, cardH, 2); c.fillStyle = col; c.fillRect(vx, cy + 2, 2, cardH - 4);
    lookIcon(c, vx + 4, cy + 4, cur.b, cur.g, cur.v, false); txt(c, nm, vx + 16, cy + 2, col, { maxW: lw - 36 }); wIcon(c, vx + lw - 16, cy + 3, LOOK.wpn === 1 ? 0 : 1, PAL.gryL);
    segBar(c, vx + 16, cy + 12, 10, Math.max(3, Math.min(6, Math.floor((lw - 20) / 10))), 4, 1, col, "#2a2b1e");
  },
  back() { LOOK.pv = null; uiGo(UI.back.look || "main"); },
};
function netNamePreview() { return String(UI.f.name || "").toUpperCase().replace(/[^A-Z0-9_\-А-ЯЁ]/g, "").slice(0, NETCFG.nameMax) || "PLAYER"; }
