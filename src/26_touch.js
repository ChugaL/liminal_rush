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
  addEventListener("resize", touchOrient);
  addEventListener("orientationchange", touchOrient);
  document.addEventListener("fullscreenchange", touchFsChange);
  document.addEventListener("webkitfullscreenchange", touchFsChange);
  touchUpdateSafe();
  if (TOUCH.on) {
    SETTINGS.touchFull = touchIsFullscreen();
    try { if (!localStorage.getItem("lr_settings")) { SETTINGS.res = 180; saveSettings(); } } catch (e) {}
  }
}
function touchSetMode(mode) {
  TOUCH.mode = mode === "on" ? "on" : mode === "off" ? "off" : "auto";
  touchApplyMode();
  if (!TOUCH.on && TOUCH.fsPseudo) touchIOSFullscreen(false);
  if (UI.ctx) uiResize();
  if (typeof touchLiteMode === "function") touchLiteMode();
  if (typeof resize === "function") resize(true);
  touchUpdateSafe();
  if (TOUCH.on) touchOrient();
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
function touchPortrait() { return TOUCH.on && innerHeight > innerWidth + 2; }
// iPhone/iPad Safari: the element Fullscreen API exists only on iPad (16.4+); iPhones get a CSS pseudo-fullscreen
// plus the Add to Home Screen path, which is the only way Safari runs a web app without browser chrome.
function touchIOS() {
  try {
    const ua = navigator.userAgent || "";
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    return /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1; // iPadOS desktop UA
  } catch (e) { return false; }
}
function touchStandalone() {
  try { return !!navigator.standalone || matchMedia("(display-mode: standalone)").matches; } catch (e) { return false; }
}
function touchFullscreenMode() {
  const el = document.documentElement;
  if (el.requestFullscreen || el.webkitRequestFullscreen) return "native";
  return touchIOS() ? "ios" : "none";
}
function touchCanFullscreen() { return touchFullscreenMode() !== "none" || touchStandalone(); }
function touchIsFullscreen() {
  try {
    return !!(document.fullscreenElement || document.webkitFullscreenElement) || matchMedia("(display-mode: fullscreen)").matches || touchStandalone() || !!TOUCH.fsPseudo;
  } catch (e) { return !!TOUCH.fsPseudo; }
}
function touchLockOrientation() {
  try { const o = screen.orientation; if (!o || !o.lock) return; const p = o.lock("landscape"); if (p && p.catch) p.catch(() => {}); } catch (e) {}
}
function touchIOSFullscreen(on) {
  const de = document.documentElement;
  TOUCH.fsPseudo = !!on;
  if (on) { de.classList.add("fs-ios"); document.body.style.height = "calc(100dvh + 1px)"; try { scrollTo(0, 1); } catch (e) {} }
  else { de.classList.remove("fs-ios"); document.body.style.height = ""; try { scrollTo(0, 0); } catch (e) {} }
  SETTINGS.touchFull = touchIsFullscreen();
  if (typeof saveSettings === "function") saveSettings();
  if (typeof resize === "function") resize(true);
  if (typeof hudFeed === "function" && typeof PAL !== "undefined") hudFeed(on ? "ПОЛНЫЙ ЭКРАН: IPHONE — «НА ЭКРАН ДОМОЙ»" : "ПОЛНЫЙ ЭКРАН ВЫКЛ", on ? PAL.amb : PAL.gryD);
}
function touchFullscreen(on) {
  try {
    if (touchStandalone()) { SETTINGS.touchFull = true; if (typeof saveSettings === "function") saveSettings(); return true; }
    if (touchFullscreenMode() === "ios") { touchIOSFullscreen(!!on); return touchIsFullscreen(); }
    if (on === false) {
      const ex = document.exitFullscreen || document.webkitExitFullscreen;
      if (ex) { const p = ex.call(document); if (p && p.catch) p.catch(() => {}); }
    } else {
      const el = document.documentElement, fs = document.fullscreenElement || document.webkitFullscreenElement;
      if (!fs) { const req = el.requestFullscreen || el.webkitRequestFullscreen; if (req) { const p = req.call(el, { navigationUI: "hide" }); if (p && p.catch) p.catch(() => {}); } }
      touchLockOrientation();
    }
  } catch (e) {}
  return touchIsFullscreen();
}
function touchFsChange() {
  if (!TOUCH.on) return;
  SETTINGS.touchFull = touchIsFullscreen();
  if (SETTINGS.touchFull) touchLockOrientation();
  if (typeof saveSettings === "function") saveSettings();
}
function touchOrient() {
  touchUpdateSafe();
  if (TOUCH.fsPseudo) { try { scrollTo(0, 1); } catch (e) {} }
  if (!TOUCH.on || !touchPortrait()) return;
  if (typeof uiClearInput === "function") uiClearInput(); else touchClear();
  if (S.mode === "play" && !UI.scr && !NET.run) pauseGame();
}
function touchClear() {
  for (const code of TOUCH.keys) IN.keys.delete(code);
  TOUCH.keys.clear(); TOUCH.ptr.clear();
  TOUCH.stick.active = false; TOUCH.stick.dirs = ""; TOUCH.stick.dx = TOUCH.stick.dy = 0;
  IN.mouse = false; IN.autoFire = false; IN.lookAt = 0;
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

// ---------- context: only controls that can do something right now ----------
function touchCanReload() {
  if (typeof WP === "undefined" || typeof WEAPONS === "undefined") return true;
  const d = WEAPONS[WP.cur]; if (!d) return false;
  if (WP.rel > 0 || WP.next >= 0 || (WP.mags[WP.cur] | 0) >= d.mag) return false;
  if (d.reserve) return (WP[d.reserve] | 0) > 0;
  if (d.rail) return (WP.rres | 0) > 0;
  if (d.rocket) return (WP.rres3 | 0) > 0;
  return true;
}
function touchAvail() {
  // Layout tests call touchZones without a running world: keep every control so they can test the geometry.
  if (typeof WP === "undefined" || typeof S === "undefined") return { use: true, reload: true, swap: true, gren: true, rush: true };
  const mp = typeof NET !== "undefined" && !!NET.run;
  const canAct = mp ? !!(typeof CR !== "undefined" && CR && !CR.downed && !CR.dead && !CR.spec) : !(typeof P !== "undefined" && P.dead);
  const own = WP.own ? WP.own.reduce((n, v) => n + (v ? 1 : 0), 0) : 1;
  const use = canAct && ((typeof reviveNear === "function" && reviveNear()) || (typeof SHOP !== "undefined" && !!SHOP.aim));
  const rush = mp && canAct && typeof CR !== "undefined" && !!CR.ru && CR.ru[0] >= BALANCE.rush.max && !rushOn();
  return { use, reload: canAct && touchCanReload(), swap: canAct && own > 1, gren: canAct && (WP.gren | 0) > 0, rush: !!rush };
}

// ---------- layout (virtual UI px) ----------
function touchZones(W, H) {
  const s = TOUCH.safe || { l: 0, r: 0, t: 0, b: 0 }, m = U_M + 2, baseY = H - s.b - m, baseX = W - s.r - m;
  const mn = Math.max(120, Math.min(W, H)), sc = clamp(+SETTINGS.touchScale || 1, 0.85, 1.15);
  const stickR = Math.round(clamp(mn * 0.16, 24, 34) * sc), fireR = Math.round(clamp(mn * 0.115, 18, 24) * sc);
  const jumpR = Math.round(clamp(mn * 0.085, 14, 18) * sc), smallR = Math.round(clamp(mn * 0.07, 12, 15) * sc);
  const stick = { x: Math.round(s.l + m + stickR), y: Math.round(baseY - stickR), r: stickR };
  const fire = { id: "fire", x: Math.round(baseX - fireR), y: Math.round(baseY - fireR), r: fireR, label: "ОГОНЬ", kind: "fire" };
  const jump = { id: "jump", x: Math.round(fire.x - fireR - jumpR - 10), y: fire.y, r: jumpR, label: "ПРЫЖ", code: "Space", kind: "hold" };
  const slide = { id: "slide", x: Math.round(jump.x - jumpR - smallR - 8), y: Math.round(fire.y - smallR * 2 - 8), r: smallR, label: "СКАТ", code: "ShiftLeft", kind: "hold" };
  const use = { id: "use", x: Math.round(jump.x - jumpR - jumpR - 8), y: fire.y, r: jumpR, label: "E", code: "KeyE", kind: "hold" };
  const reload = { id: "reload", x: Math.round(use.x - jumpR - smallR - 8), y: fire.y, r: smallR, label: "R", code: "KeyR", kind: "tap" };
  const swap = { id: "swap", x: reload.x, y: Math.round(fire.y - smallR * 2 - 8), r: smallR, label: "ОРУЖ", kind: "swap" };
  const gren = { id: "gren", x: reload.x, y: Math.round(fire.y - smallR * 4 - 16), r: smallR, label: "ГРАН", code: "KeyG", kind: "tap" };
  const rush = { id: "rush", x: slide.x, y: gren.y, r: smallR, label: "RUSH", code: "KeyV", kind: "tap" };
  const auto = { id: "auto", x: Math.round(gren.x - smallR * 2 - 8), y: gren.y, r: smallR, label: "АВТО", kind: "assist" };
  const pauseX = clamp(Math.round(W / 2 - 44), Math.round(stick.x + stickR + 24), Math.round(reload.x - smallR - 24));
  const pause = { id: "pause", x: pauseX, y: Math.round(baseY - 6), w: 34, h: 12, label: "II", kind: "pause", rect: true };
  const all = [fire, jump, slide, use, reload, swap, gren, rush, auto, pause], av = touchAvail();
  const buttons = all.filter((b) => b.id === "use" ? av.use : b.id === "reload" ? av.reload : b.id === "swap" ? av.swap : b.id === "gren" ? av.gren : b.id === "rush" ? av.rush : true);
  return { W, H, stick, fire, jump, slide, use, reload, swap, gren, rush, auto, pause, buttons, avail: av };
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
  if (touchPortrait() || S.mode !== "play" || UI.scr) return;
  e.preventDefault(); e.stopPropagation();
  const [x, y] = uiPoint(e), btn = touchButtonAt(x, y);
  if (btn) {
    if (btn.kind === "pause") { touchClear(); pauseGame(); return; }
    if (btn.kind === "assist") { if (typeof autoAimToggle === "function") autoAimToggle(); if (typeof uiSfx === "function") uiSfx("tog"); TOUCH.ptr.set(e.pointerId, { kind: "assist" }); return; }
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
    if (lx || ly) { IN.dx += lx; IN.dy += ly; IN.lookAt = performance.now(); }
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
function touchInset() { return TOUCH.on && S.mode === "play" ? Math.max(56, Math.round(touchZones(UI.W, UI.H).stick.r * 1.7)) : 0; }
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
    const down = b.rect ? false : b.id === "fire" ? IN.mouse : b.id === "auto" ? !!SETTINGS.touchAssist : !!b.code && IN.keys.has(b.code);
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

// ---------- mobile text input (nickname / room code / server) ----------
function uiKbdInit() {
  const el = document.getElementById("kbd"); if (!el) return;
  UI.kbd = el;
  el.addEventListener("input", uiKbdInput);
  el.addEventListener("keydown", uiKbdKey);
  el.addEventListener("focus", () => { if (UI.kbdItem) UI.kbdOpen = true; });
  el.addEventListener("blur", () => { UI.kbdOpen = false; UI.kbdItem = null; });
}
function uiKbdPlace() {
  const el = UI.kbd, it = UI.kbdItem; if (!el || !it) return;
  const k = UI.k, sh = UI.kbdOpen ? UI.kbdShift : 0;
  el.style.left = Math.max(0, it.x * k) + "px";
  el.style.top = Math.max(0, (it.y - sh) * k) + "px";
  el.style.width = Math.max(20, it.w * k) + "px";
  el.style.height = Math.max(20, it.h * k) + "px";
}
function uiKbdOpen(it) {
  if (!TOUCH.on || !UI.kbd || !it || it.kind !== "field") return;
  UI.kbdItem = it; UI.focus = it.id;
  const el = UI.kbd;
  el.value = UI.f[it.key] || ""; el.maxLength = it.max || 12;
  el.setAttribute("inputmode", it.key === "server" ? "url" : "text");
  el.setAttribute("enterkeyhint", "go");
  uiKbdPlace();
  try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} }
  try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {}
}
function uiKbdBlur() {
  UI.kbdOpen = false; UI.kbdItem = null;
  const el = UI.kbd; if (!el) return;
  try { el.blur(); } catch (e) {}
  el.style.left = el.style.top = "-10px"; el.style.width = el.style.height = "1px";
}
function uiKbdInput() {
  const it = UI.kbdItem, el = UI.kbd; if (!it || !el) return;
  let v = String(el.value || "");
  if (it.key !== "server") v = v.toUpperCase();
  const re = FIELD_OK[it.key];
  if (re) v = Array.from(v).filter((ch) => re.test(ch)).join("");
  if (it.max && v.length > it.max) v = v.slice(0, it.max);
  if (el.value !== v) el.value = v;
  if (UI.f[it.key] !== v) { UI.f[it.key] = v; uiSfx("type"); }
}
function uiKbdKey(e) {
  e.stopPropagation();
  if (e.code === "Enter" || e.code === "NumpadEnter") { e.preventDefault(); const it = UI.kbdItem; if (it && it.enter) it.enter(); uiKbdBlur(); }
  else if (e.code === "Escape" || e.code === "Tab") { e.preventDefault(); uiKbdBlur(); }
}

function touchRotateDraw(c) {
  if (!TOUCH.on || !touchPortrait()) return;
  TOUCH.rotDraw = (TOUCH.rotDraw | 0) + 1;
  const W = UI.W, H = UI.H, cx = Math.round(W / 2), cy = Math.round(H * 0.34), s = H >= 600 ? 3 : 2;
  c.save(); c.fillStyle = "rgba(5,5,3,0.9)"; c.fillRect(0, 0, W, H);
  c.strokeStyle = PAL.yel; c.lineWidth = 2; c.strokeRect(cx - 15, cy - 25, 30, 50);
  c.fillStyle = PAL.yel; c.fillRect(cx - 11, cy - 21, 22, 42);
  c.fillStyle = PAL.ink; c.fillRect(cx - 8, cy - 17, 16, 34);
  c.fillStyle = PAL.yel; c.beginPath(); c.moveTo(cx + 34, cy); c.lineTo(cx + 20, cy - 7); c.lineTo(cx + 20, cy + 7); c.closePath(); c.fill();
  c.restore();
  const t1 = "ПОВЕРНИТЕ ТЕЛЕФОН", t2 = "ИГРА ИДЁТ В ЛАНДШАФТЕ";
  const was = TXT.on; TXT.on = false;
  txt(c, t1, cx, Math.round(H * 0.55), PAL.yel, { al: 0.5, s, maxW: W - 16 });
  txt(c, t2, cx, Math.round(H * 0.55) + 7 * s + 8, PAL.gryL, { al: 0.5, maxW: W - 16 });
  TXT.on = was;
  reserve(0, 0, W, H);
}

// ---------- test / debug API ----------
function touchInfo() {
  const z = touchZones(UI.W, UI.H);
  return { on: TOUCH.on, mode: TOUCH.mode, k: UI.k, W: UI.W, H: UI.H, safe: Object.assign({}, TOUCH.safe), portrait: touchPortrait(), full: touchIsFullscreen(), canFull: touchCanFullscreen(), ios: touchIOS(), fullMode: touchFullscreenMode(), standalone: touchStandalone(), rotDraw: TOUCH.rotDraw | 0, inkeys: Array.from(IN.keys), avail: z.avail, fps: typeof S !== "undefined" ? S.fps : 0, res: typeof R !== "undefined" ? R.H : 0, gpu: typeof R !== "undefined" ? R.gpu || "" : "", lite: !!SETTINGS.touchLite,
    kbd: UI.kbd ? { open: !!UI.kbdOpen, id: UI.kbdItem && UI.kbdItem.id, active: document.activeElement === UI.kbd, value: UI.kbd.value } : null,
    assist: SETTINGS.touchAssist | 0, autoFire: !!IN.autoFire, aim: typeof autoAimInfo === "function" ? autoAimInfo() : null,
    keys: Array.from(TOUCH.keys), ptr: TOUCH.ptr.size, mouse: IN.mouse, stick: { active: TOUCH.stick.active, dx: TOUCH.stick.dx, dy: TOUCH.stick.dy, dirs: TOUCH.stick.dirs },
    zones: z, lock: !!document.pointerLockElement };
}
