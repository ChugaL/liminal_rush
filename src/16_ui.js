// ===== retro UI core: one low-res pixel canvas for menus, lobby and HUD =====
// Everything is drawn with the 5x7 bitmap font into UI.cv (virtual resolution ~270 px tall, integer
// scaled) and composited by the CRT/VHS post-process, so menus and HUD share scanlines, grain and jitter.
const PAL = {
  ink: "#0a0a05", ink2: "#121209", body: "rgba(16,17,9,0.94)", bodyHi: "#1f2114", btn: "#25271a", btnD: "#070804", edge: "#46472f", edgeHi: "#7a7b5c",
  yel: "#f2d43a", yelD: "#9c8418", amb: "#e88a1e", ambD: "#7c470f", grn: "#9aae4c", grnD: "#4d5a27", grnL: "#c5d47e", red: "#da4228", redD: "#6e1a10",
  gry: "#8e8c78", gryD: "#5a5942", gryL: "#cdc9ae", wht: "#ece6c6",
};
const UI = { cv: null, ctx: null, k: 1, W: 320, H: 240, scr: null, back: {}, t: 0, openT: 0, mx: -99, my: -99, mIn: false, q: [], items: [], focus: "", press: "", drag: "",
  kbd: null, kbdItem: null, kbdOpen: false, kbdShift: 0,
  f: { name: "", server: "", code: "" }, status: { txt: "", bad: false, t: 0 }, res: [], rects: [], last: { boxes: [], rects: [] }, showCode: false, lockLost: 0, needFocus: true, toast: null,
  capture: { id: 0, pending: false, promised: false, raw: null, failT: -1e9 } };
const U_M = 6; // safe margin (virtual px) on every edge
// ---------- sizing ----------
function uiResize() {
  if (!UI.cv) return; const ow = R.outW, oh = R.outH, tgt = [270, 220, 330][SETTINGS.uiSize | 0] || 270;
  const minW = TOUCH.on ? 300 : 320, minH = TOUCH.on ? 180 : 200;
  let best = 1, bd = 1e9; for (let k = 1; k <= 8; k++) { const w = ow / k, h = oh / k; if (k > 1 && (w < minW || h < minH)) break; const d = Math.abs(Math.log(h / tgt)); if (d < bd) { bd = d; best = k; } }
  if (TOUCH.on && best < 2 && ow >= 640) best = 2;
  UI.k = best; UI.W = Math.max(minW, Math.floor(ow / best)); UI.H = Math.max(minH, Math.floor(oh / best)); UI.cv.width = UI.W; UI.cv.height = UI.H; UI.ctx.imageSmoothingEnabled = false;
  if (typeof touchUpdateSafe === "function") touchUpdateSafe();
}
// ---------- text helpers ----------
const tw = (str, s = 1) => { str = String(str); if (!str.length) return 0; let w = 0; for (const ch of str) w += (ch === "\u2009" ? 2 : 6) * s; return w - (str[str.length - 1] === "\u2009" ? 0 : s); };
function fitStr(str, maxW, s = 1) { str = String(str); if (tw(str, s) <= maxW) return str; const n = Math.max(1, Math.floor((maxW + s) / (6 * s)) - 1); return str.slice(0, n) + "…"; }
function wrapStr(str, maxW, s = 1) {
  const out = []; for (const para of String(str).split("\n")) { let line = ""; for (const w of para.split(" ")) { const t = line ? line + " " + w : w; if (tw(t, s) <= maxW) line = t; else { if (line) out.push(line); line = tw(w, s) > maxW ? fitStr(w, maxW, s) : w; } } out.push(line); }
  return out;
}
// no one-word orphan on the last line ("…ЗАМИРАЮТ НА" / "3 С" -> "ПАУЗА: ВРАГИ" / "ЗАМИРАЮТ НА 3 С")
function balance2(ls, maxW, s = 1) {
  const n = ls.length; if (n < 2) return ls;
  for (let k = 0; k < 8; k++) { const a = ls[n - 2], b = ls[n - 1], i = a.lastIndexOf(" "); if (i < 0 || b.length >= a.length - 4) break;
    const nb = a.slice(i + 1) + " " + b; if (tw(nb, s) > maxW || nb.length > a.length) break; ls[n - 2] = a.slice(0, i); ls[n - 1] = nb; }
  return ls;
}
// wrap at " · " separators first, then at spaces (hints, feed, cards); n > 0 caps the line count (last line fitted)
function wrapSep(str, maxW, n = 0, s = 1) {
  const out = []; let line = "";
  for (const seg of String(str).split(" · ")) { const t = line ? line + " · " + seg : seg; if (tw(t, s) <= maxW) { line = t; continue; } if (line) out.push(line);
    if (tw(seg, s) <= maxW) line = seg; else { const ws = wrapStr(seg, maxW, s); balance2(ws, maxW, s); out.push(...ws.slice(0, -1)); line = ws[ws.length - 1]; } }
  if (line) out.push(line);
  return n > 0 && out.length > n ? out.slice(0, n - 1).concat([fitStr(out.slice(n - 1).join(" "), maxW, s)]) : out;
}
// draw fitted text; returns drawn width. o: { s, al, maxW, sh }
function txt(c, str, x, y, col, o = {}) { const s = o.s || 1; let t = String(str); if (o.maxW) t = fitStr(t, o.maxW, s); drawText(c, t, x, y, s, col, o.al || 0, o.sh !== false); return tw(t, s); }
// best scale (<= pref) that fits maxW
function fitScale(str, maxW, pref) { for (let s = pref; s > 1; s--) if (tw(str, s) <= maxW) return s; return 1; }
// pixel text with per-glyph-row horizontal offsets (VHS tracking jitter); not tracked as extra boxes
function drawTextRows(c, str, x, y, s, col, offs) {
  str = String(str).toUpperCase(); const w = tw(str, s); x = Math.round(x); y = Math.round(y); c.fillStyle = col;
  for (let i = 0; i < str.length; i++) { const gl = FONT[str[i]] || FONT["?"], gx = x + i * 6 * s; for (let r = 0; r < 7; r++) { const row = gl[r]; if (!row) continue; const ox = offs ? offs[r] | 0 : 0; for (let k = 0; k < 5; k++) if (row & (16 >> k)) c.fillRect(gx + k * s + ox, y + r * s, s, s); } }
  return w;
}
// big title: chroma ghosts + occasional row tear
function titleFX(c, str, x, y, s, col = PAL.yel) {
  const w = tw(str, s), x0 = Math.round(x - w / 2), t = UI.t, burst = SETTINGS.vhs && hash2(Math.floor(t * 3), 17, 3) > 0.82, offs = [0, 0, 0, 0, 0, 0, 0];
  if (burst) { const r = Math.floor(hash2(Math.floor(t * 12), 5, 9) * 7); offs[r] = (hash2(Math.floor(t * 24), 2, 1) > 0.5 ? 1 : -1) * s; if (r < 6) offs[r + 1] = offs[r] >> 1; }
  const was = TXT.on; TXT.on = false;
  drawTextRows(c, str, x0 + s, y + s, s, "rgba(0,0,0,0.9)", offs); drawTextRows(c, str, x0 - 1, y, s, "rgba(218,66,40,0.75)", offs); drawTextRows(c, str, x0 + 1, y, s, "rgba(154,174,76,0.6)", offs);
  TXT.on = was; if (TXT.on) TXT.boxes.push({ x: x0, y, w, h: 7 * s, t: str, g: "" }); drawTextRows(c, str, x0, y, s, col, offs);
  return w;
}
// ---------- shapes ----------
function chamfer(c, x, y, w, h, ch) { x = Math.round(x); y = Math.round(y); for (let i = 0; i < ch; i++) { const d = ch - i; c.fillRect(x + d, y + i, w - 2 * d, 1); c.fillRect(x + d, y + h - 1 - i, w - 2 * d, 1); } c.fillRect(x, y + ch, w, h - 2 * ch); }
function hline(c, x, y, w, col) { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), 1); }
function brackets(c, x, y, w, h, col, len = 5) { c.fillStyle = col; for (const [px, py, sx, sy] of [[x, y, 1, 1], [x + w - 1, y, -1, 1], [x, y + h - 1, 1, -1], [x + w - 1, y + h - 1, -1, -1]]) { c.fillRect(sx > 0 ? px : px - len + 1, py, len, 1); c.fillRect(px, sy > 0 ? py : py - len + 1, 1, len); } }
function reserve(x, y, w, h) { UI.res.push({ x, y, w, h }); }
// angular panel with a pseudo-3D slab, bevel, viewfinder brackets and a VHS-label title strip; returns inner content rect
function panel(c, x, y, w, h, title, o = {}) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h); UI.rects.push({ x, y, w: w + 3, h: h + 3, t: title || "panel" }); reserve(x, y, w + 3, h + 3);
  const op = clamp((UI.t - UI.openT) / 0.16, 0, 1), sl = op < 1 && SETTINGS.vhs ? Math.round((1 - op) * 10) : 0; // glitch-in
  c.fillStyle = "rgba(0,0,0,0.75)"; chamfer(c, x + 3, y + 3, w, h, 4);
  c.fillStyle = "#2b2c1d"; chamfer(c, x + 1, y + 1, w, h, 4);
  c.fillStyle = o.bg || PAL.body; chamfer(c, x - sl, y, w, h, 4);
  c.fillStyle = "rgba(255,240,180,0.025)"; for (let yy = y + 3; yy < y + h - 3; yy += 2) c.fillRect(x + 3, yy, w - 6, 1); // fine scan texture
  c.fillStyle = PAL.edgeHi; c.fillRect(x + 4, y, w - 8, 1); c.fillRect(x, y + 4, 1, h - 8);
  c.fillStyle = "#000"; c.fillRect(x + 4, y + h - 1, w - 8, 1); c.fillRect(x + w - 1, y + 4, 1, h - 8);
  brackets(c, x + 2, y + 2, w - 4, h - 4, o.accent || PAL.yelD, 5);
  let cy = y + 6;
  if (title) {
    c.fillStyle = PAL.ink; c.fillRect(x + 5, y + 5, w - 10, 13); c.fillStyle = o.accent || PAL.yel; c.fillRect(x + 5, y + 5, 3, 13);
    for (let i = 0; i < 3; i++) { c.fillStyle = [PAL.amb, PAL.red, PAL.yel][i]; for (let r = 0; r < 9; r++) c.fillRect(x + w - 34 + i * 8 + (8 - r) * 0.5, y + 7 + r, 4, 1); }
    txt(c, title, x + 12, y + 8, o.accent || PAL.yel, { maxW: w - 56 }); cy = y + 22;
  }
  return { x: x + 8, y: cy, w: w - 16, h: y + h - 6 - cy, r: x + w - 8, b: y + h - 6 };
}
// ---------- widgets (immediate mode) ----------
function item(o) { UI.items.push(o); return !o.dis && UI.focus === o.id; }
const blinkOn = () => UI.t % 0.6 < 0.38;
function btn(c, id, x, y, w, label, act, o = {}) {
  const h = o.h || 14, foc = item({ id, x, y, w, h, kind: "btn", act, dis: o.dis, label, quiet: o.quiet }), pr = foc && UI.press === id, d = pr ? 1 : 0;
  c.fillStyle = PAL.btnD; chamfer(c, x + 2, y + 2, w, h, 2);
  c.fillStyle = foc ? (o.danger ? PAL.red : PAL.yel) : o.dis ? "#17180f" : o.hot ? "#3a3418" : PAL.btn; chamfer(c, x + d, y + d, w, h, 2);
  if (!foc) { c.fillStyle = o.dis ? "#222318" : PAL.edgeHi; c.fillRect(x + 2 + d, y + d, w - 4, 1); c.fillStyle = "#000"; c.fillRect(x + 2 + d, y + h - 1 + d, w - 4, 1); }
  const tc = foc ? PAL.ink : o.dis ? PAL.gryD : o.col || PAL.gryL, ty = y + d + ((h - 7) >> 1);
  if (o.al === 0) txt(c, label, x + 12 + d, ty, tc, { maxW: w - 16, sh: !foc }); else txt(c, label, x + d + w / 2 + 3, ty, tc, { al: 0.5, maxW: w - 22, sh: !foc });
  if (foc && blinkOn()) { const was = TXT.on; TXT.on = false; drawText(c, "▶", x + 4 + d, ty, 1, PAL.ink, 0, false); TXT.on = was; }
  return h;
}
function field(c, id, x, y, w, label, key, o = {}) {
  const h = 13, foc = item({ id, x, y: y + 9, w, h, kind: "field", key, max: o.max || 12, allow: o.allow, enter: o.enter, label });
  txt(c, label, x, y, foc ? PAL.yel : PAL.gry, { maxW: w });
  c.fillStyle = foc ? PAL.yelD : PAL.edge; chamfer(c, x - 1, y + 8, w + 2, h + 2, 2); c.fillStyle = PAL.ink; chamfer(c, x, y + 9, w, h, 2);
  const v = UI.f[key] || "", ty = y + 12, room = w - 12; let shown = v;
  if (tw(shown) > room) { const n = Math.max(1, Math.floor((room + 1) / 6) - 1); shown = "…" + v.slice(-n); }
  if (v) txt(c, shown, x + 4, ty, o.col || PAL.wht); else if (!foc && o.ph) txt(c, o.ph, x + 4, ty, PAL.gryD, { maxW: room });
  if (foc && blinkOn()) { c.fillStyle = PAL.yel; c.fillRect(x + 4 + (v ? tw(shown) + 2 : 0), ty, 5, 7); }
  return h + 9;
}
function slider(c, id, x, y, w, v, min, max, step, fmt, set) {
  const h = 11, foc = item({ id, x, y, w, h, kind: "slider", adj: (d) => set(clamp(Math.round((v + d * step) / step) * step, min, max)), setX: (px) => set(clamp(Math.round((min + (max - min) * clamp((px - x) / (w - 34), 0, 1)) / step) * step, min, max)) });
  const n = 12, sw = Math.floor((w - 34) / n), k = (v - min) / (max - min || 1), on = Math.round(k * n);
  for (let i = 0; i < n; i++) { c.fillStyle = i < on ? (foc ? PAL.yel : PAL.amb) : "#2a2b1e"; c.fillRect(x + i * sw, y + 2 + (i < on ? 0 : 2), sw - 1, i < on ? 7 : 3); }
  if (foc) { c.fillStyle = PAL.yel; c.fillRect(x - 3, y + 2, 1, 7); c.fillRect(x + n * sw + 1, y + 2, 1, 7); }
  txt(c, fmt(v), x + w, y + 2, foc ? PAL.yel : PAL.gryL, { al: 1, maxW: 30 });
  return h;
}
function tog(c, id, x, y, w, on, set) {
  const foc = item({ id, x, y, w, h: 11, kind: "tog", act: () => set(!on) });
  c.fillStyle = foc ? PAL.yelD : PAL.edge; c.fillRect(x + w - 44, y, 44, 11); c.fillStyle = PAL.ink; c.fillRect(x + w - 43, y + 1, 42, 9);
  c.fillStyle = on ? PAL.grn : PAL.redD; c.fillRect(x + w - 40, y + 3, 5, 5);
  txt(c, on ? LOC.ui.on : LOC.ui.off, x + w - 4, y + 2, foc ? PAL.yel : on ? PAL.grnL : PAL.gry, { al: 1 });
  return 11;
}
function choice(c, id, x, y, w, idx, labels, set) {
  const n = labels.length, foc = item({ id, x, y, w, h: 11, kind: "choice", adj: (d) => set((idx + d + n) % n), act: () => set((idx + 1) % n) });
  const col = foc ? PAL.yel : PAL.gryL; txt(c, "◀", x + 2, y + 2, foc ? PAL.yel : PAL.gryD); txt(c, "▶", x + w - 7, y + 2, foc ? PAL.yel : PAL.gryD); // arrows on the edges: a narrow widget never spills over its label
  txt(c, labels[idx] || "?", x + w / 2 + 1, y + 2, col, { al: 0.5, maxW: w - 18 });
  return 11;
}
// a line of status text inside a panel (wrapped, max n lines)
function statusLines(c, x, y, w, n) {
  const st = UI.status; if (!st.txt) return 0; const lines = wrapStr(st.txt, w).slice(0, n), col = st.bad ? PAL.red : PAL.grnL;
  lines.forEach((l, i) => txt(c, l, x, y + i * 9, col, { maxW: w })); return lines.length * 9;
}
function setStatus(txt, bad) { UI.status = { txt: txt || "", bad: !!bad, t: performance.now() }; if (bad && txt) uiSfx("err"); }
// ---------- navigation ----------
function uiGo(scr, o = {}) {
  if (typeof uiKbdBlur === "function") uiKbdBlur();
  if (scr && o.ret !== undefined) UI.back[scr] = o.ret;
  if (scr !== UI.scr) { UI.openT = UI.t; UI.needFocus = true; UI.focus = o.focus || ""; UI.press = ""; UI.drag = ""; if (scr && UI.scr) uiSfx("open"); }
  UI.scr = scr; if (!scr) UI.items.length = 0;
}
// compatibility with the old DOM panel ids
function showUI(id) { uiGo(id === "menu" ? "main" : id); }
function uiBack() { const s = UI.scr, f = SCREENS[s]; if (f && f.back) { uiSfx("back"); f.back(); } }
function uiFocusables() { return UI.items.filter((i) => !i.dis); }
function uiMove(d) { const l = uiFocusables(); if (!l.length) return; let i = l.findIndex((x) => x.id === UI.focus); i = i < 0 ? 0 : (i + d + l.length) % l.length; UI.focus = l[i].id; uiSfx("move"); }
function uiItemAt(x, y) { for (let i = UI.items.length - 1; i >= 0; i--) { const it = UI.items[i]; if (!it.dis && !it.hid && x >= it.x - 1 && x < it.x + it.w + 1 && y >= it.y - 1 && y < it.y + it.h + 1) return it; } return null; }
function uiActivate(it, ev) {
  if (!it || it.dis) return;
  if (it.kind === "btn") { if (!it.quiet) uiSfx("ok"); it.act(); }
  else if (it.kind === "tog") { uiSfx("tog"); it.act(); }
  else if (it.kind === "choice") { uiSfx("tog"); if (ev && ev.x !== undefined) it.adj(ev.x < it.x + it.w - 52 ? -1 : 1); else it.act(); }
  else if (it.kind === "pick") { uiSfx("tog"); it.pick(ev && ev.x !== undefined ? ev.x : null); }
  else if (it.kind === "field" && it.enter && !(ev && ev.touch)) it.enter();
}
const FIELD_OK = { name: /^[A-Z0-9_\-А-ЯЁ]$/, code: /^[A-Z0-9]$/, server: /^[A-Za-z0-9.:\-_/\[\]]$/ };
function uiType(it, s) {
  let v = UI.f[it.key] || ""; const re = FIELD_OK[it.key];
  for (let ch of String(s)) { if (it.key !== "server") ch = ch.toUpperCase(); if (re && !re.test(ch)) continue; if (v.length >= it.max) break; v += ch; }
  if (v !== UI.f[it.key]) { UI.f[it.key] = v; uiSfx("type"); }
}
function uiKey(ev) {
  const it = UI.items.find((i) => i.id === UI.focus), fld = it && it.kind === "field", code = ev.code;
  if (code === "Escape") { uiBack(); return; }
  const sc = SCREENS[UI.scr]; if (!fld && sc && sc.key && sc.key(code)) return;
  if (fld) {
    if (code === "Backspace") { const v = UI.f[it.key] || ""; if (v) { UI.f[it.key] = ev.ctrl ? "" : v.slice(0, -1); uiSfx("type"); } return; }
    if (code === "Enter" || code === "NumpadEnter") { if (it.enter) it.enter(); else uiMove(1); return; }
    if (code === "ArrowUp" || (code === "Tab" && ev.shift)) { uiMove(-1); return; } if (code === "ArrowDown" || code === "Tab") { uiMove(1); return; }
    if (ev.key && ev.key.length === 1 && !ev.ctrl) uiType(it, ev.key);
    return;
  }
  switch (code) {
    case "ArrowUp": case "KeyW": uiMove(-1); break; case "ArrowDown": case "KeyS": uiMove(1); break; case "Tab": uiMove(ev.shift ? -1 : 1); break;
    case "ArrowLeft": case "KeyA": if (it && it.adj) { it.adj(-1); uiSfx("tick"); } else uiMove(-1); break;
    case "ArrowRight": case "KeyD": if (it && it.adj) { it.adj(1); uiSfx("tick"); } else uiMove(1); break;
    case "Enter": case "NumpadEnter": case "Space": if (it) uiActivate(it); break;
    case "Backspace": uiBack(); break;
  }
}
// processes queued input against the widgets registered during this frame
function uiInput() {
  if (UI.needFocus || !UI.items.some((i) => i.id === UI.focus && !i.dis)) { const l = uiFocusables(); if (l.length && (UI.needFocus || UI.focus)) UI.focus = l[0].id; else if (!l.length) UI.focus = ""; else UI.focus = l[0].id; UI.needFocus = false; }
  const q = UI.q; UI.q = [];
  if (!UI.scr) return;
  for (const ev of q) {
    if (ev.t === "mv") { const it = uiItemAt(ev.x, ev.y); if (it && it.id !== UI.focus) { UI.focus = it.id; uiSfx("move"); } const d = UI.drag && UI.items.find((i) => i.id === UI.drag); if (d && d.setX) d.setX(ev.x); }
    else if (ev.t === "dn") { const it = uiItemAt(ev.x, ev.y); UI.press = it ? it.id : ""; if (it) { UI.focus = it.id; if (it.setX) { UI.drag = it.id; it.setX(ev.x); uiSfx("tick"); } } }
    else if (ev.t === "up") { const it = uiItemAt(ev.x, ev.y); if (it && it.id === UI.press && !it.setX) uiActivate(it, ev); UI.press = ""; UI.drag = ""; }
    else if (ev.t === "wh") { const sc = SCREENS[UI.scr]; if (sc && sc.wheel && sc.wheel(ev.d)) continue; const it = UI.items.find((i) => i.id === UI.focus); if (it && it.adj) { it.adj(ev.d > 0 ? -1 : 1); uiSfx("tick"); } else uiMove(ev.d > 0 ? 1 : -1); }
    else if (ev.t === "key") uiKey(ev);
    else if (ev.t === "paste") { const it = UI.items.find((i) => i.id === UI.focus); if (it && it.kind === "field") uiType(it, ev.text); }
    else if (ev.t === "press") { const it = UI.items.find((i) => i.id === ev.id); if (it) { UI.focus = it.id; uiActivate(it); } }
  }
}
function uiSfx(k) { if (typeof AUDIO !== "undefined" && AUDIO.ui) AUDIO.ui(k); }
// ---------- per-frame driver ----------
function uiFrame() {
  const c = UI.ctx; if (!c) return; UI.t = S.real;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, UI.W, UI.H);
  UI.kbdShift = UI.kbdOpen && window.visualViewport ? Math.min(UI.H * 0.45, Math.max(0, (innerHeight - visualViewport.height) / Math.max(1, UI.k))) : 0;
  if (UI.kbdShift > 0) c.translate(0, -UI.kbdShift);
  if (UI.kbdOpen && typeof uiKbdPlace === "function") uiKbdPlace();
  TXT.on = true; TXT.boxes.length = 0; UI.res.length = 0; UI.rects.length = 0; UI.items.length = 0;
  const inGame = S.mode === "play" || S.mode === "pause" || S.mode === "over";
  if (inGame && !UI.scr) { if (typeof touchReserve === "function") touchReserve(); hudDraw(c); if (typeof touchDraw === "function") touchDraw(c); }
  if (UI.scr && SCREENS[UI.scr]) SCREENS[UI.scr].draw(c);
  if (typeof touchRotateDraw === "function") touchRotateDraw(c);
  uiToast(c); f11Draw(c);
  UI.last = { boxes: TXT.boxes.slice(), rects: UI.rects.slice(), res: UI.res.slice(), items: UI.items.map((i) => ({ id: i.id, kind: i.kind, label: i.label || "", x: i.x, y: i.y, w: i.w, h: i.h, dis: !!i.dis })) };
  TXT.on = false;
  uiCursor(c); uiInput();
}
// a short transient line at the very bottom of the screen in menus (e.g. "ссылка скопирована")
function uiToast(c) { const t = UI.toast; if (!t || !UI.scr) return; const a = 1 - (performance.now() - t.t) / 2600; if (a <= 0) { UI.toast = null; return; } const w = Math.min(UI.W - 2 * U_M - 150, tw(t.txt) + 12), x = (UI.W - w) >> 1, y = U_M - 3;
  c.globalAlpha = Math.min(1, a * 3); c.fillStyle = PAL.ink; chamfer(c, x, y, w, 13, 2); txt(c, t.txt, UI.W / 2, y + 3, t.col || PAL.grnL, { al: 0.5, maxW: w - 8 }); c.globalAlpha = 1; }
function toast(txt, col) { UI.toast = { txt, col, t: performance.now() }; }
const CURSOR = ["10000000", "11000000", "12100000", "12210000", "12221000", "12222100", "12222210", "12221111", "12121000", "11012100", "00001100"];
function touchLiteMode() { if (UI.cv && UI.cv.style) UI.cv.style.display = TOUCH.on && SETTINGS.touchLite ? "block" : "none"; }
function uiCursor(c) {
  if (IN.touch || IN.locked || !UI.mIn || UI.mx < 0 || window.__TEST && !UI.showCursor) return; const hot = !!uiItemAt(UI.mx, UI.my), x = Math.round(UI.mx), y = Math.round(UI.my);
  for (let r = 0; r < CURSOR.length; r++) for (let k = 0; k < 8; k++) { const v = CURSOR[r][k]; if (v === "0") continue; c.fillStyle = v === "1" ? PAL.ink : hot ? PAL.yel : PAL.wht; c.fillRect(x + k, y + r, 1, 1); }
}
// ---------- input binding ----------
function uiClearInput() {
  clearGameInput();
  UI.q.length = 0; UI.press = ""; UI.drag = "";
}
// Focus/unlock events may arrive in either order; the browser owns capture.
function uiRecoverFocus() {
  UI.capture.id++; UI.capture.pending = false;
  uiClearInput();
  IN.locked = document.pointerLockElement === canvas;
  if (window.__TEST) return;
  if (TOUCH.on) { if (S.mode === "play" && !UI.scr) pauseGame(); return; }
  if (S.mode === "play" && !UI.scr) pauseGame();
  if (UI.scr && document.pointerLockElement) document.exitPointerLock();
}
function uiSyncFocus() {
  IN.locked = document.pointerLockElement === canvas;
  if (window.__TEST || TOUCH.on) return;
  if (S.mode === "play" && !UI.scr && !IN.locked && !UI.capture.pending) uiRecoverFocus();
  else if (UI.scr && IN.locked) { uiClearInput(); document.exitPointerLock(); }
}
function uiPoint(e) { const sx = R.outW / Math.max(1, innerWidth), sy = R.outH / Math.max(1, innerHeight); return [(e.clientX * sx) / UI.k, (e.clientY * sy) / UI.k + (UI.kbdOpen ? UI.kbdShift : 0)]; }
function uiBind() {
  UI.cv = document.getElementById("hud"); UI.ctx = UI.cv.getContext("2d"); uiResize(); if (typeof touchLiteMode === "function") touchLiteMode(); if (typeof uiKbdInit === "function") uiKbdInit();
  const toUI = uiPoint;
  const gesture = () => { AUDIO.init(); if (AUDIO.ctx) applyVolumes(); };
  addEventListener("mousemove", (e) => { if (touchMouse(e) || IN.locked) return; const [x, y] = toUI(e); UI.mx = x; UI.my = y; UI.mIn = true; if (UI.scr) UI.q.push({ t: "mv", x, y }); });
  addEventListener("mousedown", (e) => { if (touchMouse(e) || IN.locked || e.button !== 0) return; gesture(); const [x, y] = toUI(e); UI.mx = x; UI.my = y; UI.mIn = true; if (UI.scr) UI.q.push({ t: "dn", x, y }); });
  addEventListener("mouseup", (e) => { if (touchMouse(e) || IN.locked || e.button !== 0) return; const [x, y] = toUI(e); if (UI.scr) UI.q.push({ t: "up", x, y }); });
  addEventListener("wheel", (e) => { if (touchMouse(e) || !UI.scr || IN.locked) return; UI.q.push({ t: "wh", d: Math.sign(e.deltaY) }); }, { passive: true });
  document.addEventListener("mouseleave", () => { UI.mIn = false; });
  let uiPtr = -1;
  const uiTouch = (e) => TOUCH.on && (typeof touchPortrait !== "function" || !touchPortrait()) && e.pointerType === "touch" && !IN.locked && !!UI.scr;
  addEventListener("pointerdown", (e) => { if (!uiTouch(e) || uiPtr !== -1) return; e.preventDefault(); IN.touchAt = performance.now(); gesture(); uiPtr = e.pointerId; const [x, y] = toUI(e); UI.mx = x; UI.my = y; UI.mIn = false; const it = uiItemAt(x, y); UI.q.push({ t: "dn", x, y, touch: true }); if (it && it.kind === "field" && typeof uiKbdOpen === "function") uiKbdOpen(it); }, { passive: false });
  addEventListener("pointermove", (e) => { if (uiPtr !== e.pointerId) return; IN.touchAt = performance.now(); const [x, y] = toUI(e); UI.mx = x; UI.my = y; UI.q.push({ t: "mv", x, y, touch: true }); }, { passive: true });
  const uiTouchUp = (e) => { if (uiPtr !== e.pointerId) return; IN.touchAt = performance.now(); uiPtr = -1; const [x, y] = toUI(e); if (UI.scr) UI.q.push({ t: "up", x, y, touch: true }); };
  addEventListener("pointerup", uiTouchUp); addEventListener("pointercancel", uiTouchUp);
  addEventListener("keydown", (e) => {
    if (e.target === UI.kbd) return;
    if (debugKey(e)) return;
    if (UI.scr) { gesture(); if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab", "Space", "Backspace", "Enter"].includes(e.code) || (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey)) e.preventDefault();
      if (!(e.ctrlKey && e.code === "KeyV")) UI.q.push({ t: "key", code: e.code, key: e.key, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }); return; }
    if ((e.code === "KeyP" || (e.code === "Escape" && !IN.locked)) && S.mode === "play") pauseGame();
  });
  addEventListener("paste", (e) => { if (!UI.scr || e.target === UI.kbd) return; const t = (e.clipboardData || window.clipboardData).getData("text"); if (t) UI.q.push({ t: "paste", text: t.trim() }); e.preventDefault(); });
  canvas.addEventListener("click", () => { if (TOUCH.on || S.mode !== "play" || IN.locked || UI.scr) return; lockPointer(); });
  addEventListener("blur", uiRecoverFocus);
  addEventListener("focus", uiSyncFocus);
  document.addEventListener("visibilitychange", () => { if (document.hidden) uiRecoverFocus(); else uiSyncFocus(); });
  document.addEventListener("pointerlockerror", () => { if (UI.capture.pending && UI.capture.promised) return; UI.capture.pending = false; uiSyncFocus(); });
  document.addEventListener("pointerlockchange", () => {
    IN.locked = document.pointerLockElement === canvas;
    if (IN.locked) { UI.capture.pending = false; uiSyncFocus(); return; }
    UI.lockLost = performance.now();
    if (!UI.capture.pending && S.mode === "play" && !window.__TEST && UI.scr !== "upgrade" && !f11EatUnlock()) pauseGame();
  });
}
// ---------- layout checks (used by tests and the in-game debug view) ----------
function uiCheck() {
  const B = UI.last.boxes, out = [], ov = [], W = UI.W, H = UI.H;
  for (const b of B) if (b.x < 0 || b.y < 0 || b.x + b.w > W || b.y + b.h > H) out.push(b.t);
  for (const r of UI.last.rects) if (r.x < 0 || r.y < 0 || r.x + r.w > W || r.y + r.h > H) out.push("panel:" + r.t);
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i], b = B[j]; if (a.g && a.g === b.g) continue;
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) ov.push(a.t + " | " + b.t); }
  const cut = B.filter((b) => /…$/.test(b.t)).map((b) => b.t); // strings shortened by fitStr (allowed only for long user names / addresses)
  return { W, H, k: UI.k, scr: UI.scr, mode: S.mode, n: B.length, out, ov, cut };
}
