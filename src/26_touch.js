// ===== touch controls: a second producer into IN (keys / hit / mouse / dx / dy / wheel) =====
// The game never reads finger positions: a touch presses the same virtual keys as the keyboard (WASD, Space,
// Shift, E, R, V, digits) and the same fire trigger as the mouse. Solo, co-op prediction and the authoritative
// server therefore keep one input path. The overlay is drawn on the pixel UI canvas, so it shares the CRT/VHS
// look and the uiCheck() layout report. Pointer events are tracked by pointerId: move + look + fire can run at once.
const TOUCH_LOOK_K = 2.0, TOUCH_MAX_STEP = 64, TOUCH_DEAD = 0.2, TOUCH_HOLD = 0.12;

// ---------- detection / lifecycle ----------
function touchWanted() {
  const q = String(location.search || "");
  if (/[?&]notouch(?:[=&]|$)/.test(q)) return false;
  if (/[?&]touch(?:[=&]|$)/.test(q)) return true;
  try { return matchMedia("(pointer: coarse)").matches && (navigator.maxTouchPoints || 0) > 0; } catch (e) { return false; }
}
function touchApplyMode() {
  const auto = TOUCH.mode === "auto";
  TOUCH.on = TOUCH.mode === "on" || (auto && touchWanted());
  IN.touch = TOUCH.on; if (TOUCH.on) IN.touchAt = performance.now();
  if (!TOUCH.on) touchClear();
}
function touchInit() {
  if (TOUCH.inited) return; TOUCH.inited = true;
  const q = String(location.search || "");
  TOUCH.mode = /[?&]notouch(?:[=&]|$)/.test(q) ? "off" : /[?&]touch(?:[=&]|$)/.test(q) ? "on" : "auto";
  touchApplyMode();
  addEventListener("pointerdown", touchAudio, { passive: true });
  canvas.addEventListener("pointerdown", touchDown, { passive: false });
  addEventListener("pointermove", touchMove, { passive: false });
  addEventListener("pointerup", touchUp);
  addEventListener("pointercancel", touchUp);
  addEventListener("blur", touchClear);
  document.addEventListener("visibilitychange", () => { if (document.hidden) touchClear(); });
  addEventListener("resize", touchUpdateSafe);
  addEventListener("orientationchange", touchUpdateSafe);
  touchUpdateSafe();
}
function touchSetMode(mode) {
  TOUCH.mode = mode === "on" ? "on" : mode === "off" ? "off" : "auto";
  touchApplyMode();
  if (UI.ctx) uiResize();
  touchUpdateSafe();
  return TOUCH.on;
}
function touchAudio() {
  if (!AUDIO.ctx) { AUDIO.init(); applyVolumes(); }
}
function touchUpdateSafe() {
  let cs; try { cs = getComputedStyle(document.documentElement); } catch (e) { return; }
  const px = (n) => { const v = parseFloat(cs.getPropertyValue(n)) || 0; return v / Math.max(1, UI.k); };
  TOUCH.safe = { t: px("--safe-t"), r: px("--safe-r"), b: px("--safe-b"), l: px("--safe-l") };
}
function touchClear() {
  for (const code of TOUCH.keys) IN.keys.delete(code);
  TOUCH.keys.clear(); TOUCH.ptr.clear();
  TOUCH.stick.active = false; TOUCH.stick.dirs = ""; TOUCH.stick.dx = TOUCH.stick.dy = 0;
  IN.mouse = false;
}
// a compatibility mouse event produced by a tap must not fire, click or move the desktop cursor
function touchMouse(e) { return !!(IN.touch && (performance.now() - IN.touchAt < 900 || (e && e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents))); }

// ---------- virtual key presses ----------
function touchPressCode(code, hold) {
  if (!code) return;
  if (!IN.keys.has(code)) IN.hit.add(code);
  IN.keys.add(code); TOUCH.keys.add(code);
  if (!hold) TOUCH.keys.delete(code);
}
function touchReleaseCode(code) {
  if (!code) return;
  TOUCH.keys.delete(code); IN.keys.delete(code);
}
function touchSetStickKeys(next) {
  const want = { KeyW: next.includes("U"), KeyS: next.includes("D"), KeyA: next.includes("L"), KeyD: next.includes("R") };
  for (const code in want) { if (want[code]) { if (!TOUCH.keys.has(code)) touchPressCode(code, true); } else if (TOUCH.keys.has(code)) touchReleaseCode(code); }
}
// deadzone + direction cosines; a direction already held uses a lower threshold to stop flicker at the edge
function touchStickDirs(dx, dy, r, prev) {
  const d = Math.hypot(dx, dy); if (d < r * TOUCH_DEAD) return "";
  const ax = Math.abs(dx) / d, ay = Math.abs(dy) / d, p = prev || "";
  const tx = p.includes(dx < 0 ? "L" : "R") ? TOUCH_HOLD : 0.38, ty = p.includes(dy < 0 ? "U" : "D") ? TOUCH_HOLD : 0.38;
  let s = ""; if (ay > ty) s += dy < 0 ? "U" : "D"; if (ax > tx) s += dx < 0 ? "L" : "R"; return s;
}
function touchLookStep(dx, dy) {
  const k = TOUCH_LOOK_K * (SETTINGS.touchSens || 1);
  return [clamp(dx * k, -TOUCH_MAX_STEP, TOUCH_MAX_STEP), clamp(dy * k, -TOUCH_MAX_STEP, TOUCH_MAX_STEP)];
}

// ---------- layout (virtual UI px) ----------
function touchZones(W, H) {
  const s = TOUCH.safe || { l: 0, r: 0, t: 0, b: 0 }, m = U_M + 2, baseY = H - s.b - m, baseX = W - s.r - m;
  const mn = Math.max(120, Math.min(W, H));
  const stickR = Math.round(clamp(mn * 0.16, 24, 34)), fireR = Math.round(clamp(mn * 0.115, 18, 24));
  const jumpR = Math.round(clamp(mn * 0.085, 14, 18)), smallR = Math.round(clamp(mn * 0.07, 12, 15));
  const stick = { x: Math.round(s.l + m + stickR), y: Math.round(baseY - stickR), r: stickR };
  const fire = { id: "fire", x: Math.round(baseX - fireR), y: Math.round(baseY - fireR), r: fireR, label: "ОГОНЬ", kind: "fire" };
  const jump = { id: "jump", x: Math.round(fire.x - fireR - jumpR - 10), y: fire.y, r: jumpR, label: "ПРЫЖ", code: "Space", kind: "hold" };
  const slide = { id: "slide", x: Math.round(jump.x - jumpR - smallR - 8), y: Math.round(fire.y - smallR * 2 - 8), r: smallR, label: "СКАТ", code: "ShiftLeft", kind: "hold" };
  const use = { id: "use", x: Math.round(jump.x - jumpR - jumpR - 8), y: fire.y, r: jumpR, label: "E", code: "KeyE", kind: "hold" };
  const reload = { id: "reload", x: Math.round(use.x - jumpR - smallR - 8), y: fire.y, r: smallR, label: "R", code: "KeyR", kind: "tap" };
  const swap = { id: "swap", x: reload.x, y: Math.round(fire.y - smallR * 2 - 8), r: smallR, label: "ОРУЖ", kind: "swap" };
  const pause = { id: "pause", x: Math.round(W / 2 - 44), y: Math.round(baseY - 6), w: 34, h: 12, label: "II", kind: "pause", rect: true };
  return { W, H, stick, fire, jump, slide, use, reload, swap, pause, buttons: [fire, jump, slide, use, reload, swap, pause] };
}
function touchButtonAt(x, y) {
  const z = touchZones(UI.W, UI.H);
  for (const b of z.buttons) {
    if (b.rect) { if (x >= b.x - b.w / 2 - 4 && x <= b.x + b.w / 2 + 4 && y >= b.y - b.h / 2 - 4 && y <= b.y + b.h / 2 + 4) return b; }
    else if (Math.hypot(x - b.x, y - b.y) <= b.r + 6) return b;
  }
  return null;
}
function touchZoneAt(x, y) {
  if (touchButtonAt(x, y)) return "button";
  if (x >= UI.W * 0.42) return "look";
  if (y >= UI.H * 0.3) return "stick";
  return "";
}

// ---------- pointer routing ----------
function touchDown(e) {
  if (!TOUCH.on || e.pointerType !== "touch") return;
  IN.touchAt = performance.now();
  if (S.mode !== "play" || UI.scr) return;
  e.preventDefault(); e.stopPropagation();
  const [x, y] = uiPoint(e), btn = touchButtonAt(x, y);
  if (btn) {
    if (btn.kind === "pause") { touchClear(); pauseGame(); return; }
    if (btn.kind === "fire") { TOUCH.ptr.set(e.pointerId, { kind: "fire", x, y }); IN.mouse = true; return; }
    if (btn.kind === "swap") { IN.wheel += 1; TOUCH.ptr.set(e.pointerId, { kind: "swap" }); return; }
    touchPressCode(btn.code, true); TOUCH.ptr.set(e.pointerId, { kind: "btn", code: btn.code }); return;
  }
  const zone = touchZoneAt(x, y);
  if (zone === "look") { TOUCH.ptr.set(e.pointerId, { kind: "look", x, y }); return; }
  if (zone === "stick") {
    const z = touchZones(UI.W, UI.H), st = z.stick, r = st.r, m = U_M + 2;
    TOUCH.stick.active = true;
    TOUCH.stick.ox = clamp(x, Math.max(m + r, st.x - 30), Math.min(UI.W * 0.42, UI.W - m - r));
    TOUCH.stick.oy = clamp(y, Math.max(m + r, UI.H * 0.35), UI.H - m - r);
    TOUCH.stick.dx = 0; TOUCH.stick.dy = 0; TOUCH.stick.dirs = "";
    TOUCH.ptr.set(e.pointerId, { kind: "stick", ox: TOUCH.stick.ox, oy: TOUCH.stick.oy, r });
  }
}
function touchMove(e) {
  if (!TOUCH.on || e.pointerType !== "touch") return;
  const role = TOUCH.ptr.get(e.pointerId); if (!role) return;
  IN.touchAt = performance.now(); e.preventDefault();
  const [x, y] = uiPoint(e);
  if (role.kind === "stick") {
    const dx = clamp(x - role.ox, -role.r, role.r), dy = clamp(y - role.oy, -role.r, role.r);
    TOUCH.stick.dx = dx; TOUCH.stick.dy = dy;
    const dirs = touchStickDirs(dx, dy, role.r, TOUCH.stick.dirs);
    if (dirs !== TOUCH.stick.dirs) { TOUCH.stick.dirs = dirs; touchSetStickKeys(dirs); }
  } else {
    const [lx, ly] = touchLookStep(x - role.x, y - role.y); role.x = x; role.y = y;
    if (lx || ly) { IN.dx += lx; IN.dy += ly; }
  }
}
function touchUp(e) {
  if (!TOUCH.on || e.pointerType !== "touch") return;
  const role = TOUCH.ptr.get(e.pointerId); if (!role) return;
  IN.touchAt = performance.now(); TOUCH.ptr.delete(e.pointerId);
  if (role.kind === "stick") { touchSetStickKeys(""); TOUCH.stick.active = false; TOUCH.stick.dirs = ""; TOUCH.stick.dx = TOUCH.stick.dy = 0; }
  else if (role.kind === "fire") IN.mouse = false;
  else if (role.kind === "btn") touchReleaseCode(role.code);
}

// ---------- drawing / HUD reserve ----------
function touchInset() { return TOUCH.on && S.mode === "play" ? Math.max(48, Math.round(touchZones(UI.W, UI.H).stick.r * 1.7)) : 0; }
function touchReserve() {
  if (!TOUCH.on || UI.scr || S.mode !== "play") return;
  const z = touchZones(UI.W, UI.H), pad = 4, add = (x, y, r) => UI.res.push({ x: x - r - pad, y: y - r - pad, w: 2 * (r + pad), h: 2 * (r + pad) });
  add(z.stick.x, z.stick.y, z.stick.r);
  for (const b of z.buttons) { if (b.rect) UI.res.push({ x: b.x - b.w / 2 - pad, y: b.y - b.h / 2 - pad, w: b.w + 2 * pad, h: b.h + 2 * pad }); else add(b.x, b.y, b.r); }
}
function touchRing(c, x, y, r, fill, edge) {
  c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = fill; c.fill(); c.lineWidth = 1; c.strokeStyle = edge; c.stroke();
}
function touchDraw(c) {
  if (!TOUCH.on || UI.scr || (S.mode !== "play" && S.mode !== "pause")) return;
  const z = touchZones(UI.W, UI.H), st = z.stick, on = PAL.yel, ink = PAL.ink, off = "rgba(16,17,9,0.5)", edge = PAL.edgeHi;
  const sx = TOUCH.stick.active ? TOUCH.stick.ox : st.x, sy = TOUCH.stick.active ? TOUCH.stick.oy : st.y;
  c.save(); c.globalAlpha = 0.88;
  touchRing(c, sx, sy, st.r, "rgba(10,10,5,0.28)", edge);
  touchRing(c, sx + clamp(TOUCH.stick.dx, -st.r, st.r), sy + clamp(TOUCH.stick.dy, -st.r, st.r), 10, "rgba(242,212,58,0.22)", PAL.yel);
  for (const b of z.buttons) {
    const down = b.rect ? false : b.id === "fire" ? IN.mouse : !!b.code && IN.keys.has(b.code);
    if (b.rect) {
      c.fillStyle = off; c.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
      c.strokeStyle = edge; c.lineWidth = 1; c.strokeRect(b.x - b.w / 2 + 0.5, b.y - b.h / 2 + 0.5, b.w - 1, b.h - 1);
      txt(c, b.label, b.x, b.y - 3, PAL.wht, { al: 0.5, sh: false });
    } else {
      touchRing(c, b.x, b.y, b.r, down ? on : off, down ? PAL.wht : edge);
      txt(c, b.label, b.x, b.y - 3, down ? ink : PAL.wht, { al: 0.5, maxW: b.r * 1.8, sh: false });
    }
  }
  c.restore();
}

// ---------- test / debug API ----------
function touchInfo() {
  const z = touchZones(UI.W, UI.H);
  return { on: TOUCH.on, mode: TOUCH.mode, k: UI.k, W: UI.W, H: UI.H, safe: Object.assign({}, TOUCH.safe),
    keys: Array.from(TOUCH.keys), ptr: TOUCH.ptr.size, mouse: IN.mouse, stick: { active: TOUCH.stick.active, dx: TOUCH.stick.dx, dy: TOUCH.stick.dy, dirs: TOUCH.stick.dirs },
    zones: z, lock: !!document.pointerLockElement };
}
