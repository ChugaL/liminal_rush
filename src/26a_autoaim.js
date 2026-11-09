// ===== touch aim assist, auto-fire and adaptive quality =====
// The player still owns movement and look; the modes only help acquire a target and/or pull the trigger. They write
// P.yaw/P.pitch and IN.autoFire, so solo and co-op keep the normal input path and the server stays authoritative.
// modes: 0 off / 1 aim assist / 2 auto (snap + fire) / 3 auto-fire only (no aim pull)
const AUTO_SEARCH = [0, 0.42, 1.15, 0.28], AUTO_SNAP = [0, 7, 18, 0], AUTO_ERR = 0.1, AUTO_FIRE = [0, 0, AUTO_ERR, 0.12];
let _autoTarget = null, _qNext = 0;
let _autoLast = clamp(SETTINGS.touchAssist | 0, 0, 3) || 2; // the AUTO button returns to the last chosen non-zero mode

function angNorm(a) { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; }
function autoAimPick() {
  const mode = clamp(SETTINGS.touchAssist | 0, 0, 3); if (!mode) return null;
  const ex = P.x, ez = P.z, ey = P.cy + P.eyeCur, search = AUTO_SEARCH[mode], cand = [];
  const consider = (x, y, z, ent, kind) => {
    const dx = x - ex, dz = z - ez, d = Math.hypot(dx, dz); if (d < 0.8 || d > 30) return;
    const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(y - ey, d), dy = Math.abs(angNorm(yaw - P.yaw)), dp = Math.abs(pitch - P.pitch);
    if (dy > search || dp > 0.8) return;
    cand.push({ x, y, z, ent, kind, d, yaw, pitch, score: dy * 2.2 + dp + d * 0.012 });
  };
  for (const e of EN) { if (e.dead) continue; consider(e.x, e.hy !== undefined ? e.hy : e.y + 1.35, e.z, e, 1); }
  const b = S.boss;
  if (b && !b.gone && b.state !== "dying" && b.sph && b.sph.length) {
    let sp = b.sph[0]; for (const q of b.sph) if (Math.hypot(q.x - ex, q.z - ez) < Math.hypot(sp.x - ex, sp.z - ez)) sp = q;
    consider(sp.x, sp.y, sp.z, b, 2);
  }
  if (!cand.length) return null;
  cand.sort((a, b2) => a.score - b2.score);
  for (let i = 0; i < Math.min(4, cand.length); i++) {
    const c = cand[i], cp = Math.cos(c.pitch);
    const h = traceShot(ex, ey, ez, -Math.sin(c.yaw) * cp, Math.sin(c.pitch), -Math.cos(c.yaw) * cp, c.d + 2);
    if ((c.kind === 1 && h.kind === 1 && h.ent === c.ent) || (c.kind === 2 && h.kind === 2)) return c;
  }
  return null;
}
function autoAimStep(dt) {
  IN.autoFire = false; _autoTarget = null;
  const mode = clamp(SETTINGS.touchAssist | 0, 0, 3);
  if (!TOUCH.on || !mode || S.mode !== "play" || UI.scr || P.dead) return;
  if (NET.run && (CR.downed || CR.dead || CR.spec || CR.defeat)) return;
  const t = autoAimPick(); if (!t) return;
  _autoTarget = t;
  const manual = performance.now() - (IN.lookAt || 0) < 420;
  if (!manual) {
    const k = 1 - Math.exp(-Math.max(0.001, dt) * AUTO_SNAP[mode]);
    P.yaw += angNorm(t.yaw - P.yaw) * k;
    P.pitch = clamp(P.pitch + (t.pitch - P.pitch) * k, -1.53, 1.53);
  }
  const err = Math.abs(angNorm(t.yaw - P.yaw)) + Math.abs(t.pitch - P.pitch);
  if (mode >= 2 && err < AUTO_FIRE[mode]) IN.autoFire = true;
}
function autoAimSet(mode) { const m = clamp(mode | 0, 0, 3); SETTINGS.touchAssist = m; if (m) _autoLast = m; saveSettings(); return m; }
function autoAimToggle() { return autoAimSet(SETTINGS.touchAssist ? 0 : _autoLast); }
function autoAimInfo() {
  return { mode: SETTINGS.touchAssist | 0, autoFire: !!IN.autoFire, target: _autoTarget ? { kind: _autoTarget.kind, d: +_autoTarget.d.toFixed(2), yaw: +_autoTarget.yaw.toFixed(3), pitch: +_autoTarget.pitch.toFixed(3) } : null };
}
function autoQuality() {
  if (!TOUCH.on || !SETTINGS.autoQ || S.mode !== "play") return;
  if (S.real < _qNext) return; _qNext = S.real + 2;
  if (S.fps > 0 && S.fps < 24 && SETTINGS.res > 60) {
    SETTINGS.res = SETTINGS.res > 120 ? 120 : 60; SETTINGS.mobileBloom = false; saveSettings(); resize(true);
    if (typeof hudFeed === "function") hudFeed("АВТОКАЧЕСТВО: " + SETTINGS.res + "P", PAL.amb);
  }
}
