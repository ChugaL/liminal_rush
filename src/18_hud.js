// ===== in-game HUD (solo + co-op) on the UI canvas =====
// Layout (virtual px, U_M safe margin): TL record/score/combo · TR timecode/net/kills/tape signal · top-centre boss bar
// (+ HP under it) · left teammate cards · centre message slot (one message, highest priority wins) · prompt slot under
// the crosshair · BL RUSH/tokens/upgrades · BC SHIFT · BR ammo · feed above the ammo. Every block reserves its rect;
// world labels avoid them.
const FEED = [];
const tInset = () => (typeof touchInset === "function" ? touchInset() : 0);
function hudFeed(txt, col) {
  txt = String(txt).toUpperCase(); const t = performance.now(), d = FEED.find((f) => f.txt === txt && t - f.t < 3500);
  if (d) { d.t = t; return; } FEED.push({ txt, col: col || PAL.wht, t }); if (FEED.length > 6) FEED.shift();
}
const _hq = [0, 0, 0, 0];
const uiCX = () => Math.floor(R.outW / (2 * UI.k)), uiCY = () => Math.floor(R.outH / (2 * UI.k));
function projUI(x, y, z, out) { if (!project(x, y, z, out)) return false; out[0] *= R.outW / (R.W * UI.k); out[1] *= R.outH / (R.H * UI.k); return true; }
// screen position in UI px; off-screen points are clamped to the border (returns false then)
function uiEdge(x, y, z, m, out) {
  const W = UI.W, H = UI.H; if (projUI(x, y, z, out) && out[0] > m && out[0] < W - m && out[1] > m && out[1] < H - m) return true;
  const dx = x - P.x, dz = z - P.z, sy = Math.sin(P.yaw), cy = Math.cos(P.yaw), rr = dx * cy - dz * sy, ff = -dx * sy - dz * cy, l = Math.hypot(rr, ff) || 1, ux = rr / l, uy = -ff / l;
  const k = Math.min((W / 2 - m) / Math.max(1e-3, Math.abs(ux)), (H / 2 - m) / Math.max(1e-3, Math.abs(uy))); out[0] = W / 2 + ux * k; out[1] = H / 2 + uy * k; return false;
}
function rectFree(x, y, w, h) {
  if (x < U_M || y < U_M || x + w > UI.W - U_M || y + h > UI.H - U_M) return false;
  for (const r of UI.res) if (x < r.x + r.w && r.x < x + w && y < r.y + r.h && r.y < y + h) return false; return true;
}
// world label: lines [{t, col, s}], centred on x, top at y; tries a few vertical offsets, never overlaps reserved rects
function placeLbl(c, lines, x, y, tries = [0, -10, 10, -20]) {
  let w = 0, h = 0; for (const l of lines) { w = Math.max(w, tw(l.t, l.s || 1)); h += 7 * (l.s || 1) + 2; }
  for (const dy of tries) { const rx = Math.round(x - w / 2), ry = Math.round(y + dy); if (!rectFree(rx - 1, ry - 1, w + 2, h + 1)) continue;
    let yy = ry; for (const l of lines) { txt(c, l.t, x, yy, l.col, { al: 0.5, s: l.s || 1 }); yy += 7 * (l.s || 1) + 2; } reserve(rx - 1, ry - 1, w + 2, h + 1); return [rx, ry, w, h]; }
  return null;
}
const segBar = (c, x, y, n, sw, sh, k, on, off) => { const f = clamp(k, 0, 1) * n;
  for (let i = 0; i < n; i++) { const xx = x + i * (sw + 1), fr = clamp(f - i, 0, 1); c.fillStyle = "#000"; c.fillRect(xx + 1, y + 1, sw, sh); c.fillStyle = off; c.fillRect(xx, y, sw, sh);
    if (fr > 0) { const hh = fr >= 1 ? sh : Math.max(1, Math.round(sh * fr)); c.fillStyle = on; c.fillRect(xx, y + sh - hh, sw, hh); } }
  return n * (sw + 1) - 1; };
function wIcon(c, x, y, wi, col) { // 13x5 pixel weapon icons
  c.fillStyle = col;
  if (wi === 1) { c.fillRect(x, y + 1, 13, 2); c.fillRect(x + 8, y + 3, 3, 2); c.fillRect(x + 1, y + 3, 2, 2); c.fillRect(x + 4, y + 3, 3, 1); }
  else if (wi === 2) { c.fillRect(x, y + 2, 13, 1); c.fillRect(x + 5, y + 1, 6, 3); c.fillRect(x + 9, y + 3, 2, 2); for (const xx of [1, 3, 5]) c.fillRect(x + xx, y, 1, 5); }
  else if (wi === 3) { c.fillRect(x, y + 1, 13, 3); c.fillRect(x + 10, y + 4, 3, 1); c.fillRect(x + 2, y + 4, 2, 1); c.fillRect(x + 5, y + 4, 2, 1); }
  else if (wi === 4) { c.fillRect(x, y + 1, 10, 2); c.fillRect(x + 10, y + 1, 3, 1); c.fillRect(x + 11, y, 1, 1); c.fillRect(x, y + 3, 2, 1); c.fillRect(x + 3, y + 3, 1, 1); c.fillRect(x + 6, y + 3, 2, 1); c.fillRect(x + 7, y + 4, 2, 1); }
  else { c.fillRect(x + 4, y, 8, 2); c.fillRect(x + 4, y + 2, 3, 3); c.fillRect(x + 7, y + 2, 1, 1); }
}
function grenIcon(c, x, y, col) { c.fillStyle = col; c.fillRect(x + 1, y + 1, 5, 5); c.fillRect(x, y + 2, 7, 3); c.fillRect(x + 2, y, 3, 1); c.fillStyle = PAL.ink; c.fillRect(x + 2, y + 3, 3, 1); }
function tapeIcon(c, x, y, col) { c.fillStyle = col; c.fillRect(x, y, 11, 7); c.fillStyle = PAL.ink; c.fillRect(x + 1, y + 1, 9, 3); c.fillStyle = col; c.fillRect(x + 2, y + 2, 2, 1); c.fillRect(x + 7, y + 2, 2, 1); c.fillStyle = PAL.ink; c.fillRect(x + 3, y + 5, 5, 1); }
// ---------- main entry ----------
function hudDraw(c) {
  const mp = NET.run, fin = mp && (CR.results || CR.defeat), tab = !fin && S.mode === "play" && kd("Tab");
  hudFrame(c);
  if (fin) { hudResults(c, fin); return; }
  if (tab) { if (mp) hudTable(c); else hudSoloTable(c); return; }
  hudCross(c);
  hudTL(c); hudTR(c); hudBoss(c); drawCassPauseHud(c); hudHP(c); hudBL(c); hudBR(c); hudShift(c); hudShopTimer(c); if (mp) hudCards(c);
  hudDebug(c);
  const vic = hudVictory(c);
  if (!vic) hudCenter(c);
  hudPrompt(c); hudFeedDraw(c); hudWorld(c);
}
// ---------- full-screen tints / RUSH frame ----------
function hudFrame(c) {
  const W = UI.W, H = UI.H, rk = NET.run ? coopRushK() : 0;
  if (NET.run && CR.downed && !CR.results && !CR.defeat) { c.fillStyle = "rgba(110,26,16," + (0.16 + 0.06 * Math.sin(S.real * 5)) + ")"; c.fillRect(0, 0, W, H); }
  if (rk > 0) { const pu = 0.55 + 0.45 * Math.sin(S.real * 18), t = Math.round(2 + pu * 2);
    c.fillStyle = "rgba(232,138,30," + 0.7 * rk * pu + ")"; c.fillRect(0, 0, W, t); c.fillRect(0, H - t, W, t); c.fillRect(0, 0, t, H); c.fillRect(W - t, 0, t, H);
    c.fillStyle = "rgba(242,212,58," + 0.55 * rk + ")"; c.fillRect(t + 1, t + 1, W - 2 * t - 2, 1); c.fillRect(t + 1, H - t - 2, W - 2 * t - 2, 1); c.fillRect(t + 1, t + 1, 1, H - 2 * t - 2); c.fillRect(W - t - 2, t + 1, 1, H - 2 * t - 2);
    for (let i = 0; i < 4; i++) { const yy = (Math.floor(S.real * 90) + i * 61) % H; c.fillStyle = "rgba(242,212,58," + 0.12 * rk + ")"; c.fillRect(0, yy, W, 1); } }
  const fz = tapeK(); if (fz > 0) { c.fillStyle = "rgba(205,201,174," + 0.06 * fz + ")"; for (let y = (Math.floor(S.real * 40) % 3); y < H; y += 3) c.fillRect(0, y, W, 1); }
}
function hudCross(c) {
  const cx = uiCX(), cy = uiCY();
  for (const h of S.hurtDirs) { const a = P.yaw - Math.atan2(h.x - P.x, h.z - P.z) - Math.PI, r = Math.min(40, UI.H * 0.16); c.fillStyle = "rgba(218,66,40," + Math.min(1, h.t) + ")";
    for (let k = -3; k <= 3; k++) { const aa = a + k * 0.08; c.fillRect(Math.round(cx + Math.sin(aa) * r) - 1, Math.round(cy - Math.cos(aa) * r) - 1, 2, 2); } }
  if (P.dead || S.hideVM) return;
  const gap = Math.round(2 + WP.recoil * 3 + (WP.cur === 1 ? 2 : WP.cur === 2 ? 1 - WP.chg : 0) + WP.heat * 90), len = 3, col = css(S.pal[0]);
  c.fillStyle = "rgba(0,0,0,0.7)"; c.fillRect(cx - gap - len, cy, len, 2); c.fillRect(cx + gap + 1, cy, len + 1, 2); c.fillRect(cx, cy - gap - len, 2, len); c.fillRect(cx, cy + gap + 1, 2, len + 1);
  c.fillStyle = col; c.fillRect(cx - gap - len, cy, len, 1); c.fillRect(cx + gap + 1, cy, len, 1); c.fillRect(cx, cy - gap - len, 1, len); c.fillRect(cx, cy + gap + 1, 1, len); c.fillRect(cx, cy, 1, 1);
  if (S.hitT > 0 || S.killT > 0) { c.fillStyle = S.killT > 0 ? PAL.red : PAL.wht; for (let i = 3; i < 6; i++) { c.fillRect(cx - i, cy - i, 1, 1); c.fillRect(cx + i, cy - i, 1, 1); c.fillRect(cx - i, cy + i, 1, 1); c.fillRect(cx + i, cy + i, 1, 1); } }
}
// ---------- corners ----------
function hudTL(c) {
  const m = U_M, fr = tapeFreezeLeft();
  if (fr > 0) txt(c, "▮▮ PAUSE " + fr.toFixed(1), m, m, blinkOn() ? PAL.yel : PAL.wht);
  else { if (blinkOn()) { c.fillStyle = PAL.red; c.fillRect(m, m + 1, 5, 5); } txt(c, "REC", m + 8, m, PAL.wht); }
  txt(c, String(S.score | 0).padStart(7, "0"), m, m + 10, PAL.yel, { s: 2 });
  if (S.combo > 1) { const mul = 1 + Math.min(S.combo - 1, 40) * 0.1, k = clamp(S.comboT / 2.6, 0, 1);
    txt(c, LOC.hud.combo(mul.toFixed(1), S.combo), m, m + 27, S.real % 0.2 < 0.1 && S.comboT > 2.3 ? PAL.wht : PAL.amb); c.fillStyle = PAL.ambD; c.fillRect(m, m + 36, 60, 1); c.fillStyle = PAL.amb; c.fillRect(m, m + 36, Math.round(60 * k), 1); }
  reserve(m - 1, m - 1, 98, 40);
}
function hudTR(c) {
  const W = UI.W, m = U_M, mp = NET.run, x = W - m;
  const w = txt(c, "▶ " + tc(S.time), x, m, PAL.wht, { al: 1 });
  if (mp) qbars(c, x - w - 15, m, netQuality());
  txt(c, mp ? LOC.hud.team(String(CR.ts | 0).padStart(7, "0")) : LOC.hud.kills(S.kills), x, m + 10, PAL.gryL, { al: 1 });
  txt(c, LOC.coin + " " + coinsGet(), x, m + 20, S.coinT > 0 && S.real % 0.12 < 0.06 ? PAL.wht : PAL.yel, { al: 1 }); // run coins (personal, never saved)
  let h = 29;
  if (TAPE.on) { const n = Math.ceil(TAPE.sig * 5 - 1e-6), hot = n >= 4 && blinkOn(); tapeIcon(c, x - 41, m + 30, hot ? PAL.yel : PAL.amb);
    for (let i = 0; i < 5; i++) { c.fillStyle = i < n ? (n >= 4 ? PAL.yel : PAL.amb) : "#33342a"; c.fillRect(x - 28 + i * 6, m + 37 - (2 + i), 4, 2 + i); } h = 40; }
  reserve(W - m - 100, m - 1, 101, h);
}
function hudBoss(c) {
  const b = S.boss; if (!b || b.gone) return; const W = UI.W, m = U_M, bw = Math.round(clamp(W - 2 * 112, 80, 260)), bx = (W - bw) >> 1, en = !!b.enraged;
  const rage = cassIs(b) && b.state === "fight" && b.phase === "rage_play", rw = cassRewinding(b); // КАССЕТНИК: rage = red blinking name (readable without the VHS effect)
  txt(c, bossName() + (en ? " !!" : "") + (rw ? " ◀◀" : ""), W / 2, m, en || rage ? (blinkOn() ? PAL.red : PAL.amb) : rw ? "#7fe8e8" : PAL.gryL, { al: 0.5, maxW: bw });
  const k = clamp(b.hp / b.max, 0, 1); c.fillStyle = "#000"; c.fillRect(bx - 1, m + 9, bw + 2, 6); c.fillStyle = PAL.redD; c.fillRect(bx, m + 10, bw, 4);
  c.fillStyle = S.bossHitT > 0 ? PAL.wht : en || rage ? PAL.red : PAL.amb; c.fillRect(bx, m + 10, Math.round(bw * k), 4);
  c.fillStyle = "rgba(0,0,0,0.5)"; for (let x = bx + 8; x < bx + bw; x += 8) c.fillRect(x, m + 10, 1, 4);
  reserve(bx - 2, m - 1, bw + 4, 17);
}
// Bottom-left progression block, only what matters: the token balance (amber when it buys a level after the next
// death, grey with the price otherwise) and the upgrades that have levels, two per row: short name + a 10-pip bar,
// yellow at MAX. A fresh profile shows nothing.
function hudUpRows() { if (S.hideVM) return 0; const n = UPGRADE_KEYS.reduce((a, k) => a + ((UPG[k] | 0) > 0 ? 1 : 0), 0); return Math.ceil(n / 2) + (PROG.tok > 0 ? 1 : 0); }
function hudUpgrades(c, x, y) {
  let yy = y;
  if (PROG.tok > 0) { const can = UPGRADE_KEYS.some(upCan), lo = UPGRADE_KEYS.reduce((a, k) => ((UPG[k] | 0) < UPGRADE_MAX ? Math.min(a, upCost(UPG[k] | 0)) : a), 99);
    txt(c, "◆ " + LOC.upg.tokN(PROG.tok) + (can || lo > 98 ? "" : " · " + LOC.upg.need + " " + lo), x, yy, can ? PAL.amb : PAL.gry, { maxW: 146 }); yy += 9; }
  UPGRADE_KEYS.filter((k) => (UPG[k] | 0) > 0).forEach((k, i) => { const n = UPG[k] | 0, col = n >= UPGRADE_MAX ? PAL.yel : PAL.grnL, cx = x + (i % 2) * 72, cy = yy + Math.floor(i / 2) * 9;
    txt(c, LOC.upg[k].s, cx, cy, col, { maxW: 30 });
    for (let j = 0; j < UPGRADE_MAX; j++) { c.fillStyle = j < n ? col : "#3a4346"; c.fillRect(cx + 32 + j * 3, cy + 2, 2, 3); } });
}
// HP: top-centre, out of both thumbs' way and off the left stack of tokens/upgrades. Drops under whatever else owns
// the top-centre row right now (boss bar / shop timer / perf text) so those blocks never collide.
function hudTopY() {
  let y = U_M + (TOUCH.on ? 12 : 0); // touch browsers draw their floating address pill over the first ~10 px
  if (S.boss && !S.boss.gone) y += 19;
  if (typeof shopActive === "function" && shopActive()) y += 25;
  if (SETTINGS.netDebug || SETTINGS.touchPerf || (typeof DEBUG_MENU !== "undefined" && DEBUG_MENU.hud)) y += 18;
  return y;
}
function hudHP(c) {
  const W = UI.W, hp = clamp(P.hp, 0, 100), low = hp < 30, bl = S.real % 0.5 < 0.25;
  const col = low ? (bl ? PAL.red : "#ff8a6a") : S.healT > 0 ? PAL.grnL : PAL.yel;
  const bw = 69, w = 14 + bw + 3 + 17, x = Math.round(W / 2 - w / 2), y = hudTopY(); // 10 pips + 3-digit number
  txt(c, "HP", x, y, low ? col : PAL.gryL); segBar(c, x + 14, y, 10, 6, 7, hp / 100, col, "#2a2b1e"); txt(c, String(Math.ceil(hp)), x + 14 + bw + 3, y, col);
  reserve(x - 2, y - 2, w + 4, 11);
}
function hudBL(c) {
  const m = U_M, H = UI.H;
  let top = H - m - 8 - tInset() - (TOUCH.on ? 10 : 0); // clear the stick ring, whose top edge is at H - m - 2r
  if (NET.run) {
    const ry = top, now = sNow(), on = rushOn(), full = CR.ru[0] >= BALANCE.rush.max, k = on ? (CR.ru[1] - now) / (BALANCE.rush.duration * 1000) : CR.ru[0] / BALANCE.rush.max;
    const rc = on ? (blinkOn() ? PAL.yel : PAL.amb) : full ? (blinkOn() ? PAL.yel : PAL.wht) : PAL.gry;
    txt(c, "RUSH", m, ry, rc); segBar(c, m + 28, ry + 1, 12, 4, 5, k, on || full ? PAL.amb : PAL.ambD, "#2a2b1e");
    txt(c, on ? Math.max(0, (CR.ru[1] - now) / 1000).toFixed(1) : full ? "[V]" : "", m + 90, ry, rc);
    top = ry;
  }
  const iy = top - 11; if (hudItems(c, m, iy)) top = iy;
  const ur = hudUpRows(), hasUp = ur > 0; if (hasUp) { const uy = top - ur * 9 - 2; hudUpgrades(c, m, uy); top = uy - 1; }
  reserve(m - 1, top - 1, hasUp ? 148 : 112, H - m - top + 1);
}
// LEVEL SHOP items carried this run: vest points, almond water bottles, second take (bottom-left, above RUSH)
function waterIcon(c, x, y, col) { c.fillStyle = col; c.fillRect(x + 1, y, 3, 1); c.fillRect(x, y + 2, 5, 5); c.fillRect(x + 1, y + 1, 3, 1); c.fillStyle = PAL.ink; c.fillRect(x + 1, y + 4, 3, 1); }
function sodaIcon(c, x, y, col) { c.fillStyle = "#cfd8dc"; c.fillRect(x, y, 5, 1); c.fillRect(x, y + 1, 1, 6); c.fillRect(x + 4, y + 1, 1, 6); c.fillRect(x + 1, y + 6, 3, 1); c.fillStyle = col; c.fillRect(x + 1, y + 3, 3, 3); c.fillStyle = PAL.wht; c.fillRect(x + 2, y + 2, 1, 1); }
function takeIcon(c, x, y, col) { c.fillStyle = col; c.fillRect(x, y + 2, 9, 5); c.fillRect(x, y, 9, 1); for (let i = 0; i < 4; i++) c.fillRect(x + 1 + i * 2, y + 1, 1, 1); c.fillStyle = PAL.ink; c.fillRect(x + 3, y + 3, 3, 1); c.fillRect(x + 5, y + 4, 1, 1); c.fillRect(x + 3, y + 5, 3, 1); }
function vestIcon(c, x, y, col) { c.fillStyle = col; c.fillRect(x, y, 2, 2); c.fillRect(x + 5, y, 2, 2); c.fillRect(x, y + 2, 7, 5); c.fillStyle = PAL.ink; c.fillRect(x + 3, y + 1, 1, 3); }
function hudItems(c, x, y) {
  if (S.hideVM || (NET.run && (CR.dead || CR.spec))) return false; const ar = WP.armor || 0, wa = WP.water | 0, tk = WP.take | 0, sd = (WP.soda | 0) > 0 && (WP.sodaZ | 0) > 0; if (!(ar > 0) && !wa && !tk && !sd) return false;
  let xx = x;
  if (ar > 0) { const hit = S.armT > 0 && S.real % 0.1 < 0.05, col = hit ? PAL.wht : "#8fb4d8"; vestIcon(c, xx, y, col); segBar(c, xx + 10, y + 1, 5, 5, 5, ar / BALANCE.items.vest.cap, col, "#2a2b1e"); xx += 10 + 30 + 2;
    xx += txt(c, String(Math.ceil(ar)), xx, y, col) + 6; }
  for (let i = 0; i < wa; i++) { waterIcon(c, xx, y, PAL.grnL); xx += 7; } if (wa) xx += 4;
  if (tk) { takeIcon(c, xx, y, S.takeT > 0 && blinkOn() ? PAL.wht : PAL.yel); xx += 13; }
  if (sd) { const col = SODA_CSS[WP.soda - 1] || PAL.wht; sodaIcon(c, xx, y, col); xx += 7; xx += txt(c, String(WP.sodaZ | 0), xx, y, col) + 4; } // glass of soda: zones left
  return true;
}
let _brTop = 0;
function hudBR(c) {
  const W = UI.W, H = UI.H, m = U_M, Hb = H - tInset(); _brTop = Hb - m - 25; if (S.hideVM) return; const w = WEAPONS[WP.cur], mag = WP.mags[WP.cur], x = W - m, rail = !!w.rail;
  txt(c, mag + "/" + w.mag, x, Hb - m - 24, mag === 0 ? (blinkOn() ? PAL.red : PAL.redD) : rail ? "#5af2ff" : PAL.yel, { al: 1, s: 2 });
  const wn = (i) => LOC.wpn[i] || WEAPONS[i].name, nm = WP.next >= 0 ? "→ " + wn(WP.next) : wn(WP.cur), nw = txt(c, nm, x, Hb - m - 7, PAL.gryL, { al: 1, maxW: 70 });
  wIcon(c, x - nw - 17, Hb - m - 6, WP.next >= 0 ? WP.next : WP.cur, rail && WP.next < 0 ? "#5af2ff" : PAL.amb);
  let top = Hb - m - 25;
  if (rail && WP.next < 0) { // NEON RAIL: charge bar above the ammo
    const k = clamp(WP.chg, 0, 1), y = Hb - m - 30, bw = 60; c.fillStyle = "#000"; c.fillRect(x - bw - 1, y - 1, bw + 2, 5); c.fillStyle = "#1d3436"; c.fillRect(x - bw, y, bw, 3);
    c.fillStyle = k >= 0.98 || (k > 0 && S.real % 0.1 < 0.05) ? "#ffffff" : "#5af2ff"; c.fillRect(x - Math.round(bw * k), y, Math.round(bw * k), 3); top = y - 2;
    const rr = WP.rres | 0, ry = top - 9; txt(c, LOC.items.rail.res + " " + rr, x, ry, rr > 0 ? "#5af2ff" : mag === 0 || blinkOn() ? PAL.red : PAL.redD, { al: 1 }); top = ry - 1; } // reserve charges
  if (w.reserve && WP.next < 0) {
    const rr = WP[w.reserve], ry = top - 9; txt(c, LOC.items.shotgun.res + " " + rr, x, ry, rr > 0 ? PAL.yel : PAL.red, { al: 1 }); top = ry - 1; }
  if (w.rocket && WP.next < 0) { // BAZOOKA: rockets in reserve above the loaded one
    const rr = WP.rres3 | 0, ry = top - 9; txt(c, LOC.items.bazooka.res + " " + rr, x, ry, rr > 0 ? PAL.yel : mag === 0 || blinkOn() ? PAL.red : PAL.redD, { al: 1 }); top = ry - 1; }
  if (WP.gren > 0) { const y = top - 9, gw = txt(c, "G ×" + WP.gren, x, y, WP.gcd > 0 ? PAL.gry : "#5af2ff", { al: 1 }); grenIcon(c, x - gw - 10, y, WP.gcd > 0 ? PAL.gry : "#5af2ff"); top = y - 1; }
  reserve(W - m - 86, top, 87, H - m + 1 - top); _brTop = top;
}
// SHIFT pips: bars left until the next zone change; blink in the last bar
function hudShift(c) {
  let tgt = 0, lbl = "";
  if (shopActive()) return; // inside LEVEL SHOP the timer (top centre) replaces the SHIFT pips
  if (NET.run) { tgt = CR.sf[0]; lbl = zLbl()[CR.sf[1]] || ""; }
  else if (!S.boss && !(S.bossSeq && S.bossSeq.phase > 0) && S.cyc) { tgt = S.wave ? (S.wave.phase === 1 ? S.wave.end : S.wave.start + 32) : S.bossSeq ? S.bossSeq.at : S.cyc.next * 16; lbl = S.wave && S.wave.phase === 0 ? "IMPACT" : S.wave ? "SURFACE" : S.bossSeq ? "BREACH" : soloNextKind() === "shop" ? LOC.shop.next : "SHIFT"; }
  if (!(tgt > 0) || !lbl) return;
  const H = UI.H - tInset(), m = U_M, cx = uiCX(), rem = Math.max(0, tgt - S.steps), bars = Math.ceil(rem / 16), hot = rem < 16, pa = css(S.pal[0]), fl = S.real % 0.25 < 0.125;
  const lc = hot ? (fl ? pa : PAL.wht) : PAL.gryL; txt(c, lbl, cx, H - m - 18, lc, { al: 0.5 });
  if (lbl === LOC.shop.next) shopIcon(c, Math.round(cx - tw(lbl) / 2) - 14, H - m - 19, hot ? lc : PAL.yel); // next change = LEVEL SHOP
  const bx = cx - 27, by = H - m - 8;
  for (let i = 0; i < 8; i++) { c.fillStyle = "#000"; c.fillRect(bx + i * 7 + 1, by + 1, 5, 3); c.fillStyle = i < bars ? (hot ? (fl ? pa : PAL.wht) : PAL.gryL) : "#33342a"; c.fillRect(bx + i * 7, by, 5, 3); }
  const beat = Math.floor(S.steps / 4) % 4; for (let i = 0; i < 4; i++) { c.fillStyle = i === beat ? PAL.amb : "#45463a"; c.fillRect(cx - 7 + i * 4, by + 5, 2, 2); }
  reserve(cx - 30, H - m - 19, 60, 20);
}
// ---------- teammate cards (co-op) ----------
function hudCards(c) {
  const room = NET.room; if (!room) return; const m = U_M, cw = 98, ch = 19; let y = m + 44, n = 0;
  const maxN = Math.max(1, Math.floor((UI.H - m - 40 - y) / (ch + 2)));
  for (const q of room.pl) {
    if (q.id === NET.id) continue; if (n >= maxN || n >= 4) break; n++;
    const r = CR.rp.get(q.id), fl = r ? r.fl : 16, dc = !q.cn || (fl & 32), dn = !!(fl & 4), dead = !!(fl & 8), sp = !!(q.sp || (fl & 16)), col = dc ? PAL.gryD : css(PCOLORS[q.c] || PCOLORS[0]);
    c.fillStyle = "rgba(10,10,5,0.72)"; chamfer(c, m, y, cw, ch, 2); c.fillStyle = col; c.fillRect(m, y + 2, 2, ch - 4);
    if (dn) { c.fillStyle = blinkOn() ? "rgba(218,66,40,0.35)" : "rgba(110,26,16,0.3)"; chamfer(c, m, y, cw, ch, 2); }
    lookIcon(c, m + 4, y + 5, q.b | 0, q.c | 0, q.v | 0, dc); txt(c, q.n, m + 16, y + 2, col, { maxW: cw - 19 }); // 12 chars (NETCFG.nameMax) fit
    if (!dc && !dead && !sp && r) wIcon(c, m + cw - 16, y + 12, r.w, dn ? PAL.gryD : PAL.gryL);
    if (dc) txt(c, LOC.hud.noLink, m + 16, y + 11, PAL.gry, { maxW: cw - 19 });
    else if (dn) txt(c, "DOWNED ☠" + Math.max(0, r.bleed | 0), m + 16, y + 11, blinkOn() ? PAL.red : PAL.wht, { maxW: cw - 19 });
    else if (dead) txt(c, LOC.hud.outShort, m + 16, y + 11, PAL.red, { maxW: cw - 19 });
    else if (sp) txt(c, LOC.hud.spectateTag, m + 16, y + 11, PAL.gry, { maxW: cw - 19 });
    else { const hp = r ? r.hp : 100; segBar(c, m + 16, y + 12, 10, 5, 4, hp / 100, hp < 30 ? PAL.red : col, "#2a2b1e"); }
    reserve(m - 1, y - 1, cw + 2, ch + 2); y += ch + 2;
  }
}
// ---------- debug line (settings: ОТЛАДКА СЕТИ) ----------
function gpuShort() { const g = String(R.gpu || ""); const m = /ANGLE \([^,]+,\s*[^,]+,\s*([^,)]+)/.exec(g); return (m ? m[1] : g).replace(/SwiftShader Device.*/i, "SWIFTSHADER").trim().slice(0, 22) || "?"; }
function hudDebug(c) {
  if (!SETTINGS.netDebug && !SETTINGS.touchPerf && !DEBUG_MENU.hud) return; const W = UI.W, m = U_M, w = W - 2 * (m + 104); if (w < 60) return;
  const y = S.boss && !S.boss.gone ? m + 19 : shopActive() ? m + 26 : m;
  if (NET.run) { // link + frame metrics: RTT, playout delay, last correction, server tick rate, snapshots/s, corrections, gaps/dups
    const a = "RTT " + Math.round(NET.rtt) + " · " + LOC.hud.debugDelay + Math.round(CR.dly) + " · ERR " + CR.err.toFixed(2) + " · " + NET.kbIn.toFixed(1) + LOC.hud.kbs + " · EN " + CR.ne + " · " + S.fps + "FPS · " + R.H + "P";
    const b = LOC.hud.debugFrame + NST.fAvg.toFixed(1) + "/" + Math.round(NST.fMax) + " · " + LOC.hud.debugTick + Math.round(NST.hz) + " · " + LOC.hud.debugSnap + Math.round(NST.sps) + LOC.hud.perSec + " · " + LOC.hud.debugCorr + CR.corr + " · " + LOC.hud.debugGaps + CR.gaps + "/" + CR.dups;
    txt(c, a, W / 2, y, PAL.gry, { al: 0.5, maxW: w }); txt(c, b, W / 2, y + 9, PAL.gryD, { al: 0.5, maxW: w }); reserve((W - w) / 2, y - 1, w, 18); return;
  }
  const s = "FPS " + S.fps + " · " + R.H + "P" + (SETTINGS.touchPerf ? " · " + gpuShort() : "") + " · EN " + EN.length + LOC.hud.debugZone(S.ti) + (S.god ? " · GOD" : "");
  txt(c, s, W / 2, y, PAL.gry, { al: 0.5, maxW: w });
  const tm = LOC.hud.debugT + (+S.tickMs || 0).toFixed(1) + " · " + LOC.hud.debugR + (+S.renderMs || 0).toFixed(1) + (SETTINGS.touchPerf ? " · " + LOC.hud.debugG + (+S.gpuMs || 0).toFixed(1) : "") + LOC.hud.debugMs;
  txt(c, tm, W / 2, y + 9, PAL.gryD, { al: 0.5, maxW: w }); reserve((W - w) / 2, y - 1, w, 18);
}
// ---------- centre message slot ----------
const zKind = () => ({ shift: LOC.hud.kind.shift, flood: LOC.hud.kind.flood, surface: LOC.hud.kind.surface, storm: LOC.hud.kind.breach, boss: LOC.hud.kind.boss, shop: LOC.shop.next, shopx: LOC.shop.closing });
function hudMsgs() {
  const L = [], mp = NET.run, pt = performance.now(), bl = blinkOn();
  if (mp && CR.downed) { const by = CR.myPl ? CR.myPl[10] : 0;
    L.push({ p: 100, big: LOC.hud.downedTitle, bc: bl ? PAL.red : PAL.wht, lines: [[by ? LOC.hud.revivedBy(pname(by)) : LOC.hud.downHelp, by ? PAL.grnL : PAL.wht], [LOC.hud.timeLeft(Math.max(0, CR.bleed).toFixed(1)), PAL.red]], bar: [CR.bleed / BALANCE.bleedOut, PAL.red] }); }
  else if (mp && (CR.dead || CR.spec)) L.push({ p: 95, lines: [[CR.dead ? LOC.hud.outLong : LOC.hud.inLong, CR.dead ? PAL.red : PAL.amb]] });
  if (mp && NET.recon) L.push({ p: 90, big: LOC.hud.noSignal, bc: bl ? PAL.red : PAL.wht, lines: [[LOC.hud.reconnect(Math.max(0, Math.ceil((NET.recon.until - pt) / 1000))), PAL.gryL]] });
  else if (mp && pt - NET.lastMsg > NETCFG.lostWarnMs) L.push({ p: 88, lines: [[LOC.hud.weak, bl ? PAL.amb : PAL.wht]] });
  // countdowns
  if (mp && S.steps < 0) { const t = -S.steps * STEP_DUR; L.push({ p: 80, lines: [[LOC.hud.getReady, PAL.wht]], num: Math.ceil(t), f: Math.ceil(t) - t }); }
  else if (mp && CR.pend && CR.pend.k !== "tape") { const rem = (CR.pend.at - S.steps) * STEP_DUR; if (rem > 0 && rem <= 3.4) L.push({ p: 80, lines: [[zKind()[CR.pend.k] || LOC.hud.kind.shift, PAL.wht]], num: Math.ceil(rem), f: Math.ceil(rem) - rem }); }
  else if (!mp && S.cyc && !S.boss && !S.bossSeq && !(S.wave && S.wave.phase === 0)) { const tgt = S.wave ? S.wave.end : S.shop ? S.shop.end : S.cyc.next * 16, rem = (tgt - S.steps) * STEP_DUR;
    const lb = S.wave ? LOC.hud.kind.surface : S.shop ? LOC.shop.closing : soloNextKind() === "shop" ? LOC.shop.next : LOC.hud.kind.shift;
    if (rem > 0 && rem <= 3.2) L.push({ p: 80, lines: [[lb, PAL.wht]], num: Math.ceil(rem), f: Math.ceil(rem) - rem }); }
  if (S.warn && !(mp && (CR.results || CR.defeat))) L.push({ p: 70, big: S.warn.txt, bc: S.real % 0.4 < 0.28 ? PAL.red : PAL.amb });
  if (S.tapeMsg && S.real - S.tapeMsg.at < 1.8) { const a = S.real - S.tapeMsg.at; L.push({ p: 60, big: "▮▮ PAUSE", bc: PAL.yel, jit: a < 0.3, lines: [[LOC.hud.tapeFrozen(S.tapeMsg.by), PAL.wht]] }); }
  const sc = shopIntroMsg(); if (sc) L.push(sc);
  if (S.banner) { const b = S.banner, t = b.t; L.push({ p: b.pri || 40, big: b.a, bc: b.col || css(S.pal[0]), lines: b.b ? [[b.b, PAL.wht]] : [], a: t < 0.15 ? t / 0.15 : t > 2.1 ? Math.max(0, (2.6 - t) / 0.5) : 1, jit: t < 0.4 }); }
  return L;
}
function hudCenter(c) {
  const L = hudMsgs(); if (!L.length) return; L.sort((a, b) => b.p - a.p); const M = L[0];
  const W = UI.W, H = UI.H, m = U_M, cx = uiCX(), side = NET.run && NET.room && NET.room.pl.length > 1 ? 90 : 4, maxW = W - 2 * (m + side);
  let y = Math.round(Math.max(m + 44, H * 0.2));
  if (cassPauseStatus(S.boss, P, S.real)) y = Math.max(y, m + 88);
  const x0 = y;
  c.globalAlpha = clamp(M.a === undefined ? 1 : M.a, 0, 1);
  if (M.card) { y += hudShopCard(c, M, cx, y, maxW); c.globalAlpha = 1; reserve(m + side, x0 - 6, maxW, y - x0 + 6); return; }
  if (M.big) { const s = fitScale(M.big, maxW, H >= 260 ? 3 : 2), j = M.jit && SETTINGS.vhs ? Math.round((hash2(Math.floor(S.real * 30), 3, 1) - 0.5) * 6) : 0; txt(c, M.big, cx + j, y, M.bc, { al: 0.5, s, maxW }); y += 7 * s + 4; }
  for (const [t, col] of M.lines || []) for (const l of wrapStr(t, maxW).slice(0, 2)) { txt(c, l, cx, y, col, { al: 0.5, maxW }); y += 9; }
  if (M.num !== undefined) { const s = Math.max(2, Math.round((H >= 260 ? 5 : 4) - M.f)), pa = css(S.pal[0]); txt(c, String(M.num), cx, y + 1, pa, { al: 0.5, s }); y += 7 * s + 3; }
  if (M.bar) { const bw = Math.min(90, maxW); c.fillStyle = "#000"; c.fillRect(cx - bw / 2 - 1, y, bw + 2, 4); c.fillStyle = M.bar[1]; c.fillRect(cx - bw / 2, y + 1, Math.round(bw * clamp(M.bar[0], 0, 1)), 2); y += 6; }
  c.globalAlpha = 1; reserve(m + side, x0 - 2, maxW, y - x0 + 3);
}
// ---------- prompt slot (under the crosshair) ----------
function hudPrompt(c) {
  const cx = uiCX(), y = uiCY() + 16, W = UI.W, maxW = W - 2 * (U_M + 90); let t = "", col = PAL.wht, bar = -1;
  if (NET.run && !CR.downed && !CR.dead && !CR.spec) {
    let best = null, bd = BALANCE.reviveRadius; for (const r of CR.rp.values()) if ((r.fl & 4) && !(r.fl & 32)) { const d = Math.hypot(r.x - P.x, r.z - P.z); if (d < bd) { bd = d; best = r; } }
    if (best) { const act = CR.rv && CR.rv[0] === best.id; if (act) { t = LOC.hud.reviving(pname(best.id)); col = PAL.grnL; bar = CR.rv[1]; } else if (best.rvBy) { t = pname(best.rvBy) + " ✚ " + pname(best.id); col = PAL.gryL; } else { t = LOC.hud.revivePrompt(pname(best.id)); col = blinkOn() ? PAL.wht : PAL.grnL; } }
  }
  if (!t && NET.run && (CR.dead || CR.spec)) { const r = CR.rp.get(CR.specId); t = r ? LOC.hud.spectating(pname(r.id)) : LOC.hud.spectateNone; col = PAL.gryL; }
  let yo = 0; if (!t && S.mode === "play") { const h = hudUseHint(c, cx, y, maxW); if (h) yo = h + 2; } // [E] goods / cassette hint (revive keeps priority)
  if (!t && WP.rel > 0 && !S.hideVM) { t = LOC.hud.reloading; col = PAL.gryL; bar = 1 - WP.rel / WP.relDur; }
  if (!t && S.mode === "play" && !IN.locked && !IN.touch && !window.__TEST && blinkOn()) { t = LOC.hud.clickToPlay; col = PAL.yel; }
  if (!t) return; const y2 = y + yo, ls = wrapSep(t, maxW, 2), yb = y2 + 9 * (ls.length - 1); // long names: second line, not "…"
  const w = Math.min(maxW, Math.max(...ls.map((l) => tw(l)))); ls.forEach((l, i) => txt(c, l, cx, y2 + i * 9, col, { al: 0.5, maxW }));
  if (bar >= 0) { const bw = 50; c.fillStyle = "#000"; c.fillRect(cx - bw / 2 - 1, yb + 9, bw + 2, 4); c.fillStyle = col; c.fillRect(cx - bw / 2, yb + 10, Math.round(bw * clamp(bar, 0, 1)), 2); }
  reserve(cx - w / 2 - 1, y2 - 1, w + 2, yb - y2 + (bar >= 0 ? 15 : 9));
}
// ---------- feed (bottom-right column) ----------
function hudFeedDraw(c) {
  const t = performance.now(), W = UI.W, H = UI.H, m = U_M, list = FEED.filter((f) => t - f.t < 3500).slice(-3), maxW = Math.min(170, Math.floor(W * 0.42));
  let y = (_brTop || H - m - 25) - 12;
  for (let i = list.length - 1; i >= 0; i--) { // a long line wraps onto a second one instead of being cut
    const f = list[i], a = clamp((3500 - (t - f.t)) / 600, 0, 1), ls = wrapSep(f.txt, maxW, 2), w = Math.min(maxW, Math.max(...ls.map((l) => tw(l)))) + 6, hh = 9 * ls.length, y0 = y - 9 * (ls.length - 1);
    if (!rectFree(W - m - w, y0 - 1, w, hh)) { y = y0 - 9; continue; }
    c.globalAlpha = a; c.fillStyle = "rgba(10,10,5,0.6)"; c.fillRect(W - m - w, y0 - 1, w + 1, hh); c.fillStyle = f.col; c.fillRect(W - m - w, y0 - 1, 2, hh);
    ls.forEach((l, j) => txt(c, l, W - m, y0 + j * 9, f.col, { al: 1, maxW })); c.globalAlpha = 1; reserve(W - m - w, y0 - 1, w, hh); y = y0 - 10; }
}
// ---------- world labels: teammates, downed beacons, pings, score pops ----------
function hudWorld(c) {
  const mp = NET.run, pt = performance.now(), bl = blinkOn();
  if (mp) {
    for (const r of CR.rp.values()) {
      if (r.fl & (8 | 16)) continue; if ((CR.dead || CR.spec) && r.id === CR.specId) continue;
      const col = css(pcol(r.id));
      if (r.fl & 4) { const on = uiEdge(r.x, r.y + 1.0, r.z, 14, _hq), x = _hq[0], y = _hq[1];
        c.fillStyle = bl ? PAL.red : PAL.wht; c.fillRect(x - 3, y - 1, 7, 3); c.fillRect(x - 1, y - 3, 3, 7);
        placeLbl(c, [{ t: pname(r.id) + " ☠" + (r.bleed | 0), col: PAL.red }, { t: LOC.hud.km(Math.round(r.dist)) + (r.rvBy ? " ✚" : ""), col: r.rvBy ? PAL.grnL : PAL.wht }], x, on ? y - 22 : y + 6, on ? [0, -10, 18] : [0, -24, 10, -34]);
        continue; }
      if (r.dist < 60 && projUI(r.x, r.y + (r.fl & 2 ? 1.6 : 2.35), r.z, _hq)) {
        c.globalAlpha = r.los ? 1 : 0.5; const p = placeLbl(c, [{ t: pname(r.id), col }], _hq[0], _hq[1] - 10, [0, -9]);
        if (p) { const k = clamp(r.hp / 100, 0, 1); c.fillStyle = "#000"; c.fillRect(Math.round(_hq[0] - 9), p[1] + 9, 18, 2); c.fillStyle = r.hp < 30 ? PAL.red : col; c.fillRect(Math.round(_hq[0] - 9), p[1] + 9, Math.round(18 * k), 1); }
        c.globalAlpha = 1; }
    }
    for (const p of CR.pings) {
      const k = 1 - (pt - p.t) / (BALANCE.pingLife * 1000); if (k <= 0) continue; uiEdge(p.x, p.y + 0.4, p.z, 14, _hq);
      const x = Math.round(_hq[0]), y = Math.round(_hq[1]), col = css(pcol(p.p)), d = Math.round(Math.hypot(p.x - P.x, p.z - P.z));
      c.globalAlpha = Math.min(1, k * 3); c.fillStyle = col; c.fillRect(x - 1, y - 6, 2, 4); c.fillRect(x - 1, y, 2, 2);
      placeLbl(c, [{ t: (p.k ? "⚠ " : "") + LOC.hud.km(d) + (p.p !== NET.id ? " " + pname(p.p) : ""), col }], x, y + 4, [0, 9, -18]); c.globalAlpha = 1;
    }
  }
  if (TAPE.on && projUI(TAPE.x, TAPE.y + 0.75, TAPE.z, _hq) && Math.hypot(TAPE.x - P.x, TAPE.z - P.z) < 18) { const x = Math.round(_hq[0]), y = Math.round(_hq[1]) + Math.round(Math.sin(S.real * 5) * 1.5);
    if (rectFree(x - 6, y - 9, 12, 8)) { c.fillStyle = PAL.yel; c.fillRect(x - 3, y - 8, 7, 1); c.fillRect(x - 2, y - 7, 5, 1); c.fillRect(x - 1, y - 6, 3, 1); c.fillRect(x, y - 5, 1, 1); } }
  for (const p of S.pops) if (projUI(p.x, p.y, p.z, _hq)) { c.globalAlpha = Math.min(1, p.t * 2); placeLbl(c, [{ t: p.txt, col: p.big ? PAL.amb : p.col || PAL.yel, s: p.big ? 2 : 1 }], _hq[0], _hq[1], [0, -9, 9]); c.globalAlpha = 1; }
}
// ---------- overlays (exclusive) ----------
function statRows(tb) {
  const room = NET.room; if (!room) return [];
  return room.pl.map((p) => { let r = tb ? tb.find((a) => a[0] === p.id) : null; if (p.id === NET.id) { const m = CR.ms; r = [p.id, m[0], m[1], m[2], m[3], m[8], m[5], m[7]]; } return { p, r: r || [p.id, 0, 0, 0, 0, 0, 0, 0] }; }).sort((a, b) => b.r[6] - a.r[6]);
}
function scoreTable(c, x, y, w, tb, rh) {
  const C = LOC.hud.cols, widths = C.map((l, i) => Math.max(i === 5 ? 44 : 20, tw(l) + 6)); // EN "REVIVE"/"BOSS" need more than the RU short forms
  const cols = C.map((l, i) => [l, i + 1, widths[i]]), fixed = widths.reduce((s, x) => s + x, 0) + 14, nameW = w - fixed - 4;
  txt(c, LOC.hud.colName, x + 6, y, PAL.gry); let xx = x + w - 14; const xs = [];
  for (let i = cols.length - 1; i >= 0; i--) { xs[i] = xx; txt(c, cols[i][0], xx, y, PAL.gry, { al: 1 }); xx -= cols[i][2]; }
  let yy = y + 10;
  for (const { p, r } of statRows(tb)) {
    const col = p.cn ? css(PCOLORS[p.c] || PCOLORS[0]) : PAL.gryD, me = p.id === NET.id;
    if (me) { c.fillStyle = "rgba(242,212,58,0.09)"; c.fillRect(x, yy - 1, w, rh - 1); }
    lookIcon(c, x, yy - 2, p.b | 0, p.c | 0, p.v | 0, !p.cn);
    txt(c, p.n + (p.h ? " ★" : "") + (p.sp ? " ◆" : ""), x + 11, yy, col, { maxW: nameW - 5 });
    cols.forEach((cc, i) => txt(c, String(r[cc[1]] | 0), xs[i], yy, i === 5 ? PAL.yel : PAL.wht, { al: 1 }));
    qbars(c, x + w - 11, yy, pingQuality(p)); yy += rh;
  }
  return yy - y;
}
function hudTable(c) {
  const W = UI.W, H = UI.H, m = U_M, room = NET.room, n = room ? room.pl.length : 1, rh = H >= 240 ? 12 : 11, pw = Math.round(Math.min(W - 2 * m - 6, 380));
  c.fillStyle = "rgba(0,0,0,0.55)"; c.fillRect(0, 0, W, H);
  const ph = 22 + 12 + 10 + n * rh + 6, y = Math.round((H - ph) / 2), p = panel(c, (W - pw) / 2, y, pw, ph, LOC.hud.tableTitle(CR.loop + 1));
  txt(c, LOC.hud.summary(tc(S.time), CR.ts | 0, CR.ne | 0), p.x, p.y, PAL.gryL, { maxW: p.w });
  scoreTable(c, p.x, p.y + 12, p.w, CR.tb, rh);
}
function hudSoloTable(c) {
  const W = UI.W, H = UI.H, m = U_M, pw = Math.round(Math.min(W - 2 * m - 6, 260)), R = LOC.hud.soloRows,
    rows = [[R[0], S.score], [R[1], S.kills], [R[2], "×" + S.maxCombo], [R[3], tc(S.time)], [R[4], S.loop + 1], [R[5], S.L ? themeName(S.L.th) : "—"], [R[6], bestScore()]];
  c.fillStyle = "rgba(0,0,0,0.55)"; c.fillRect(0, 0, W, H);
  const ph = 22 + rows.length * 10 + 6, p = panel(c, (W - pw) / 2, Math.round((H - ph) / 2), pw, ph, LOC.hud.soloTitle);
  rows.forEach(([k, v], i) => { txt(c, k, p.x, p.y + i * 10, PAL.gry); txt(c, String(v), p.r, p.y + i * 10, PAL.wht, { al: 1, maxW: p.w - 90 }); });
}
function hudResults(c, fin) {
  const W = UI.W, H = UI.H, m = U_M, vic = !!CR.results, room = NET.room, n = room ? room.pl.length : 1, rh = H >= 240 ? 12 : 11, pw = Math.round(Math.min(W - 2 * m - 6, 380)), now = sNow(), bl = blinkOn();
  c.fillStyle = "rgba(0,0,0,0.7)"; c.fillRect(0, 0, W, H); osdCorners(c, vic ? "play" : "stop");
  const ph = Math.min(H - 2 * m - 24, 22 + 12 + 10 + n * rh + 6 + 22), y = Math.round((H - ph) / 2);
  const p = panel(c, (W - pw) / 2, y, pw, ph, vic ? LOC.hud.resultsTitle(fin.loop + 1) : LOC.hud.wipeTitle, { accent: vic ? PAL.yel : PAL.red });
  txt(c, (vic ? LOC.hud.bossDestroyed(bossName()) : LOC.hud.allDowned(fin.loop + 1)) + " · " + LOC.hud.team(fin.ts | 0), p.x, p.y, vic ? PAL.grnL : PAL.amb, { maxW: p.w });
  scoreTable(c, p.x, p.y + 12, p.w, fin.st || CR.tb, rh);
  const left = Math.max(0, Math.ceil((fin.u - now) / 1000)), act = (room ? room.pl.filter((q) => q.cn && !q.sp) : []).length || 1, voted = CR.votes.has(NET.id);
  txt(c, vic ? LOC.hud.nextCycle(left) : LOC.hud.restart(left), p.x, p.b - 17, PAL.wht, { maxW: p.w });
  txt(c, LOC.hud.ready(CR.votes.size, act) + (voted ? LOC.hud.waitTeam : vic && NET.host ? LOC.hud.continueNow : LOC.hud.enterReady), p.x, p.b - 7, voted ? PAL.grnL : bl ? PAL.yel : PAL.wht, { maxW: p.w });
}
// OSD corners for HUD overlays (no hint line)
function osdCorners(c, mode) { const m = U_M; if (mode === "stop") txt(c, "■ STOP", m, m, PAL.red); else txt(c, "▶ PLAY", m, m, PAL.wht); txt(c, "SP " + tc(S.real), UI.W - m, m, PAL.wht, { al: 1 }); reserve(m, m - 1, 60, 9); reserve(UI.W - m - 70, m - 1, 70, 9); }
// SP: short victory card after BONE ARCHON (the run continues)
function hudVictory(c) {
  const v = S.victory; if (!v || NET.run) return false; const a = S.real - v.at; if (a > 6.5) { S.victory = null; return false; }
  const W = UI.W, m = U_M, pw = Math.round(Math.min(W - 2 * (m + 4), 280)), ph = 22 + 4 * 9 + 6, y = Math.round(Math.max(m + 44, UI.H * 0.18));
  const p = panel(c, (W - pw) / 2, y, pw, ph, LOC.hud.victoryTitle(v.loop), { accent: PAL.yel });
  txt(c, LOC.hud.bossDestroyed(bossName()), W / 2, p.y, PAL.grnL, { al: 0.5, maxW: p.w });
  txt(c, LOC.hud.victoryStats(S.score, S.kills, tc(S.time)), W / 2, p.y + 9, PAL.wht, { al: 0.5, maxW: p.w });
  txt(c, LOC.hud.victoryNext(v.loop + 1), W / 2, p.y + 18, blinkOn() ? PAL.yel : PAL.amb, { al: 0.5, maxW: p.w });
  txt(c, LOC.hud.victoryCoins(coinsGet(), BALANCE.coins.boss, bossName()), W / 2, p.y + 27, PAL.yel, { al: 0.5, maxW: p.w });
  return true;
}
