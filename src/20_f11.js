// ===== F11 fullscreen hint: a one-shot VHS/CRT overlay drawn on the pixel UI canvas =====
// Shown once per browser session (sessionStorage) to the local player only, when they enter a game session:
// solo start, co-op lobby (create/join) or a mid-run join. Never shown while already fullscreen, never forces
// fullscreen and never pauses anything. It picks a free band that avoids every reserved HUD/menu rect, panel,
// widget, text box and the crosshair, and its text boxes are registered, so uiCheck() validates it too.
// Dismiss: F11 / Enter / Escape / click (the key or click is consumed), auto-hides after ~9 s.
const F11 = { st: "off", t: 0, armT: 0, waitT: 0, why: "", x: 0, y: 0, w: 0, h: 0, compact: false, shown: 0, how: "", closedAt: 0, moves: 0 };
const F11_KEY = "lr_f11", F11_L1 = "PRESS F11", F11_L2 = "ВКЛЮЧИТЕ ПОЛНОЭКРАННЫЙ РЕЖИМ", F11_L3 = "ENTER · ESC · КЛИК — СКРЫТЬ", F11_C = "PRESS F11 · ВКЛЮЧИТЕ ПОЛНОЭКРАННЫЙ РЕЖИМ";
const F11_IN = 0.2, F11_OUT = 0.42, F11_LIFE = 9.5, _f11offs = [0, 0, 0, 0, 0, 0, 0];
function isFullscreen() {
  try { if (document.fullscreenElement || document.webkitFullscreenElement) return true; if (matchMedia("(display-mode: fullscreen)").matches) return true; } catch (e) {}
  const sw = screen.width, sh = screen.height; return sw > 0 && Math.abs(innerWidth - sw) <= 2 && Math.abs(innerHeight - sh) <= 2;
}
function f11Seen() { try { return sessionStorage.getItem(F11_KEY) === "1"; } catch (e) { return F11.shown > 0; } }
function f11Mark() { try { sessionStorage.setItem(F11_KEY, "1"); } catch (e) {} }
// the local player enters a session -> show shortly after (once the new screen/HUD has laid itself out)
function f11Arm(why) { if (TOUCH.on || F11.st !== "off" || f11Seen() || isFullscreen()) return; const t = performance.now(); F11.st = "armed"; F11.armT = t + 650; F11.waitT = t + 20000; F11.why = why; }
const f11Active = () => F11.st === "in" || F11.st === "on";
function f11Close(how) { if (!f11Active()) return; F11.st = "out"; F11.t = performance.now(); F11.how = how; F11.closedAt = F11.t; f11Mark(); }
// Esc while the pointer is locked only reaches us as an unlock: close the hint instead of opening the pause menu
function f11EatUnlock() { if (f11Active()) { f11Close("esc"); return true; } return performance.now() - F11.closedAt < 350 && F11.how !== "auto" && F11.how !== "fs"; }
function f11Bind() {
  const KEYS = { F11: 1, Enter: 1, NumpadEnter: 1, Escape: 1 };
  addEventListener("keydown", (e) => { if (!f11Active() || !KEYS[e.code]) return; f11Close(e.code === "F11" ? "f11" : "key"); if (e.code !== "F11") e.preventDefault(); e.stopImmediatePropagation(); }, true);
  addEventListener("mousedown", (e) => { if (!f11Active()) return; f11Close("click"); e.preventDefault(); e.stopImmediatePropagation(); F11.eatUp = true; }, true);
  addEventListener("mouseup", (e) => { if (!F11.eatUp) return; F11.eatUp = false; e.stopImmediatePropagation(); }, true);
}
// ---------- placement: first free band nearest to the preferred height ----------
function f11Obstacles() {
  const o = [], pad = 3, add = (r) => o.push(r.x - pad, r.y - pad, r.x + r.w + pad, r.y + r.h + pad);
  for (const r of UI.res) add(r); for (const r of UI.rects) add(r); for (const b of TXT.boxes) add(b); for (const i of UI.items) if (!i.hid) add(i);
  if (!UI.scr && (S.mode === "play" || S.mode === "pause")) { const cx = uiCX(), cy = uiCY(); o.push(cx - 26, cy - 22, cx + 26, cy + 22); } // crosshair + hit marks
  return o;
}
function f11Free(o, x, y, w, h) { for (let i = 0; i < o.length; i += 4) if (x < o[i + 2] && o[i] < x + w && y < o[i + 3] && o[i + 1] < y + h) return false; return true; }
function f11Place() {
  const o = f11Obstacles(), W = UI.W, H = UI.H, m = U_M, play = !UI.scr && S.mode !== "menu" && S.mode !== "lobby";
  for (const compact of [false, true]) {
    const w = compact ? Math.min(W - 2 * m, tw(F11_C) + 30) : Math.min(W - 2 * m, 232), h = compact ? 15 : 46, pref = play ? Math.round(H * 0.64) : Math.round(H * 0.8);
    const xs = [(W - w) >> 1, m, W - m - w - 3];
    for (let d = 0; d < H; d += 2) for (const sg of [1, -1]) { const y = pref + sg * d - (h >> 1); if (y < m || y + h + 3 > H - m) continue;
      for (const x of xs) if (f11Free(o, x, y, w + 3, h + 3)) { F11.x = x; F11.y = y; F11.w = w; F11.h = h; F11.compact = compact; return true; } if (!d) break; }
  }
  return false;
}
// ---------- drawing ----------
function f11Sfx() { if (!AUDIO.ok()) return; AUDIO.ui("open"); AUDIO.blip(1320, 0.045); setTimeout(() => AUDIO.blip(1760, 0.035), 90); }
function f11Text(c, str, x, y, s, col, n, glitch, fr) {
  const t = str.slice(0, n); if (!t) return; for (let r = 0; r < 7; r++) _f11offs[r] = glitch > 0 && hash2(r, fr, 31) < glitch ? Math.round((hash2(r, fr, 7) - 0.5) * 6 * glitch) * s : 0;
  if (SETTINGS.vhs && glitch > 0.05) { drawTextRows(c, t, x - s, y, s, "rgba(218,66,40,0.7)", _f11offs); drawTextRows(c, t, x + s, y, s, "rgba(154,174,76,0.55)", _f11offs); }
  drawTextRows(c, t, x + s, y + s, s, "rgba(0,0,0,0.85)", _f11offs); drawTextRows(c, t, x, y, s, col, _f11offs);
  if (TXT.on) TXT.boxes.push({ x: Math.round(x), y: Math.round(y), w: tw(t, s), h: 7 * s, t: t.toUpperCase(), g: "f11" });
}
function f11Key(c, x, y, down) { // pixel keycap, pressed when blinking
  const d = down ? 2 : 0; c.fillStyle = "#000"; c.fillRect(x + 1, y + 3, 30, 19);
  c.fillStyle = down ? PAL.ambD : PAL.yelD; c.fillRect(x, y + 2 + d, 30, 18 - d);
  c.fillStyle = down ? PAL.amb : PAL.yel; c.fillRect(x + 1, y + d, 28, 15);
  c.fillStyle = "rgba(255,255,255,0.35)"; c.fillRect(x + 2, y + d + 1, 26, 1);
  const was = TXT.on; TXT.on = false; drawText(c, "F11", x + 15, y + d + 4, 1, PAL.ink, 0.5, false); TXT.on = was;
}
function f11Draw(c) {
  if (F11.st === "off" || F11.st === "done") return; const now = performance.now();
  if (F11.st === "armed") {
    if (now < F11.armT) return; if (isFullscreen()) { F11.st = "off"; return; }
    if (!f11Place()) { if (now > F11.waitT) F11.st = "off"; return; }
    F11.st = "in"; F11.t = now; F11.shown++; f11Mark(); f11Sfx();
  }
  let e = (now - F11.t) / 1000;
  if (F11.st === "in" && e >= F11_IN) F11.st = "on";
  if (f11Active() && (isFullscreen() || e > F11_LIFE)) { f11Close(isFullscreen() ? "fs" : "auto"); e = 0; }
  // the layout below changed (new banner, screen switch): jump to another free band like a tracking error
  if (f11Active() && !f11Free(f11Obstacles(), F11.x, F11.y, F11.w + 3, F11.h + 3)) { if (f11Place()) F11.moves++; else { f11Close("space"); e = 0; } }
  let k = 1, alpha = 1, glitch = 0; const out = F11.st === "out", fr = Math.floor(now / 33);
  if (F11.st === "in") { k = clamp(e / F11_IN, 0.06, 1); glitch = 1 - e / F11_IN; }
  else if (out) { if (e >= F11_OUT) { F11.st = "done"; return; } if (e < 0.2) { alpha = Math.floor(e / 0.04) % 2 ? 0.25 : 0.95; glitch = 0.6; } else { k = Math.max(0.04, 1 - (e - 0.2) / 0.18); alpha = 1 - (e - 0.2) / 0.22; } }
  else { alpha = hash2(fr, 3, 9) < 0.06 ? 0.78 : 0.96; glitch = hash2(Math.floor(now / 1300), 5, 2) > 0.75 && now % 1300 < 140 ? 0.35 : 0; } // idle flicker + rare tracking hiccup
  const x = F11.x, w = F11.w, h = F11.h, hv = Math.max(1, Math.round(h * k)), y = F11.y + ((h - hv) >> 1), ins = (yy) => (yy < 4 ? 4 - yy : yy > h - 5 ? yy - (h - 5) : 0);
  reserve(x, F11.y, w + 3, h + 3); UI.rects.push({ x, y: F11.y, w: w + 3, h: h + 3, t: "f11" });
  c.save(); c.globalAlpha = clamp(alpha, 0, 1); c.beginPath(); c.rect(x - 16, y, w + 35, hv + 3); c.clip();
  // slab: dark body in 2 px strips (per-strip VHS offsets), angular cuts on two corners, amber frame, red REC strip
  for (let yy = 0; yy < h; yy += 2) {
    const sy = F11.y + yy, ox = glitch > 0 && hash2(yy, fr, 13) < glitch * 0.8 ? Math.round((hash2(yy, fr, 5) - 0.5) * 22 * glitch) : 0, cut = Math.max(ins(yy), yy < 9 ? 0 : 0);
    const cl = cut + (yy > h - 10 ? 10 - (h - yy) : 0), cr = cut + (yy < 9 ? 9 - yy : 0);
    c.fillStyle = "rgba(0,0,0,0.6)"; c.fillRect(x + 3 + cl + ox, sy + 3, w - cl - cr, 2);
    c.fillStyle = yy % 4 ? "rgba(14,13,6,0.94)" : "rgba(22,20,9,0.94)"; c.fillRect(x + cl + ox, sy, w - cl - cr, 2);
    c.fillStyle = PAL.amb; c.fillRect(x + cl + ox, sy, 1, 2); c.fillRect(x + w - cr - 1 + ox, sy, 1, 2);
    if (yy >= 4 && yy < h - 4) { c.fillStyle = PAL.red; c.fillRect(x + cl + 2 + ox, sy, 2, 2); }
  }
  c.fillStyle = PAL.yel; c.fillRect(x + 4, F11.y, w - 13, 1); c.fillStyle = PAL.ambD; c.fillRect(x + 10, F11.y + h - 1, w - 14, 1);
  c.fillStyle = PAL.grnD; for (let i = 0; i < 6; i++) c.fillRect(x + w - 34 + i * 4, F11.y + 3, 2, 2); // olive hatch tag
  // content
  const bl = Math.floor(now / 450) % 2 === 0, te = out ? 99 : Math.max(0, e - 0.15);
  if (F11.compact) {
    f11Key(c, x + 6, F11.y - 2, bl); const n = Math.floor(te * 55);
    f11Text(c, F11_C, x + 42, F11.y + 4, 1, PAL.yel, n, glitch, fr);
  } else {
    f11Key(c, x + 9, F11.y + 13, bl);
    const n1 = Math.floor(te * 40), n2 = Math.floor(Math.max(0, te - F11_L1.length / 40) * 70), n3 = Math.floor(Math.max(0, te - F11_L1.length / 40 - F11_L2.length / 70) * 80), tx = x + 48;
    f11Text(c, F11_L1, tx, F11.y + 6, 2, PAL.yel, n1, glitch, fr);
    f11Text(c, F11_L2, tx, F11.y + 24, 1, PAL.wht, n2, glitch * 0.6, fr);
    f11Text(c, F11_L3, tx, F11.y + 34, 1, PAL.gry, n3, 0, fr);
    const cur = n1 < F11_L1.length ? [tx + tw(F11_L1.slice(0, n1), 2) + 2, F11.y + 6, 10, 14] : n2 < F11_L2.length ? [tx + tw(F11_L2.slice(0, n2)) + 1, F11.y + 24, 5, 7] : null;
    if (cur && bl) { c.fillStyle = PAL.amb; c.fillRect(cur[0], cur[1], cur[2], cur[3]); }
  }
  // scanlines, a rolling tracking bar and grain inside the slab
  if (SETTINGS.scan) { c.fillStyle = "rgba(0,0,0,0.22)"; for (let yy = F11.y + 1; yy < F11.y + h; yy += 2) c.fillRect(x + 1, yy, w - 2, 1); }
  const ty = F11.y + Math.floor((now / 22) % (h + 30)) - 15; if (ty > F11.y && ty < F11.y + h - 2) { c.fillStyle = "rgba(242,212,58,0.07)"; c.fillRect(x + 1, ty, w - 2, 3); }
  for (let i = 0; i < 14; i++) { const gx = x + 2 + Math.floor(hash2(i, fr, 41) * (w - 4)), gy = F11.y + 1 + Math.floor(hash2(i, fr, 43) * (h - 2)); c.fillStyle = i & 1 ? "rgba(236,230,198,0.35)" : "rgba(232,138,30,0.3)"; c.fillRect(gx, gy, 1, 1); }
  if (F11.st === "in" || (out && e >= 0.2)) { c.fillStyle = "rgba(242,212,58," + (0.8 * (1 - k)) + ")"; c.fillRect(x - 8, y + (hv >> 1), w + 16, 1); } // CRT open/close line
  c.restore();
}
