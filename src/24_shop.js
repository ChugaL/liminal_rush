// ===== LEVEL SHOP (v1.4): in-run shop zone, run-only coins, aim + [E] interaction (goods, LOST TAPE) =====
// The shop only exists inside a run, as its own zone (THEMES[SHOP_TI]) that replaces a zone change roughly every 5
// changes (BALANCE.shop). Solo: scheduled in 12_game (doShift). Co-op: the server schedules it, owns the 30 s timer
// (snapshot "sp" = [startStep, endStep]), validates every purchase ({t:"buy", s}) and the cassette ({t:"use", k:"tape"}).
// Coins are a run-only balance (S.coins; co-op: personal snapshot field). Only ЖЕТОНЫ УЛУЧШЕНИЯ persist (lr_prog, 12_game).
const SHOP = { aim: null, introAt: -9, line: 0, lastSec: -1, closingSaid: false, pend: 0, wasIn: false, flashK: 0, hl: 0, offerN: -1 };
// АВТОМАТ ГАЗВОДЫ syrup colours (BALANCE.items.soda.syrups order): ТАРХУН, ДЮШЕС, ВИШНЯ, КРЕМ-СОДА
const SODA_COL = [[0.35, 1, 0.45], [1, 0.85, 0.3], [1, 0.22, 0.28], [1, 0.93, 0.78]], SODA_CSS = SODA_COL.map((c) => "rgb(" + c.map((v) => Math.round(v * 255)).join(",") + ")");
function coinsGet() { return S.coins | 0; }
function coinsReset() { S.coins = 0; S.runCoins = 0; S.coinT = 0; SHOP.offerN = -1; }
// active shop window in music steps ({at, end}) or null; only while the shop zone is actually installed
function shopActive() {
  const sp = NET.run ? CR.sp : S.shop; if (!sp || !S.L || S.L.ti !== SHOP_TI) return null;
  return NET.run ? { at: sp[0], end: sp[1] } : sp;
}
// (clamped to the shop length: in co-op the zone arrives a few ms before the interpolated client clock reaches its start step)
function shopLeft() { const a = shopActive(); return a ? clamp((a.end - S.steps) * STEP_DUR, 0, (a.end - a.at) * STEP_DUR) : 0; }
// this visit's offers: {sy: soda syrup index, ds: УЦЕНКА counter} (co-op: from the server's "zs" / snapshot; -1 = unknown)
function shopOffer() { const o = NET.run ? CR : S.shop; return { sy: o && Number.isInteger(o.sy) ? o.sy : -1, ds: o && Number.isInteger(o.ds) ? o.ds : -1 }; }
// the card of one item at this visit's price (УЦЕНКА included); the soda card is built from the syrup of this visit
function shopItem(k) { const I = BALANCE.items[k], L = LOC.items[k]; if (!I || !L) return null; const of = shopOffer(), price = shopPrice(k, of.ds);
  if (k !== "soda") return { k, price, name: L.name, desc: k === "token" ? L.desc + " · " + LOC.buy.have + " ◆ " + PROG.tok : L.desc, short: L.short, sale: price < I.price };
  const y = I.syrups[of.sy], Y = LOC.soda.syrups[of.sy]; if (!y || !Y) return null; const res = y[0] === "resist", pc = Math.round((res ? 1 - 1 / y[1] : y[1] - 1) * 100);
  return { k, price, name: L.name + " · " + Y.name, short: Y.name, desc: Y.stat + " " + (res ? "-" : "+") + pc + "% " + LOC.soda.zones(I.zones), sale: false, sy: of.sy };
}
// where a purchase sparkles: the machine front or the counter (by slot when known)
function shopSpot(k, slot) { if (!S.L) return null; if (k === "soda") return S.L.vend ? { x: S.L.vend.x + 0.45, z: S.L.vend.z } : null;
  return S.L.shop ? (slot !== undefined ? S.L.shop[slot] : S.L.shop.find((q) => q.k === k)) || null : null; }
// once per visit: what the machine pours today and which counter is marked down (side feed)
function shopOfferFx() {
  const n = NET.run ? CR.shopN | 0 : S.shop ? S.shop.n : -1; if (n === SHOP.offerN || !shopActive()) return; const of = shopOffer(); if (of.sy < 0 && of.ds < 0) return; SHOP.offerN = n;
  const Y = LOC.soda.syrups[of.sy]; if (Y) hudFeed(LOC.soda.machine + ": " + Y.name, SODA_CSS[of.sy]);
  const k = BALANCE.shopSlots[of.ds], it = k && shopItem(k); if (it) hudFeed(LOC.buy.sale + " -" + Math.round(BALANCE.shop.sale * 100) + "%: " + it.short, PAL.red);
}
// nothing more of k can be bought now (tokens: one per visit, TOKEN_MAX per profile)
function shopFull(k) { return wFull(WP, k) || (k === "token" && PROG.tok >= TOKEN_MAX); }
function shopCanAct() { return NET.run ? !CR.downed && !CR.dead && !CR.spec && !CR.results && !CR.defeat : !P.dead && S.mode === "play"; }
// ---------- aim: ray from the camera vs counters (+ goods) and the cassette; walls in between block it ----------
function rayBox(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
  let t0 = 0, t1 = 1e9; const o = [ox, oy, oz], d = [dx, dy, dz], lo = [x0, y0, z0], hi = [x1, y1, z1];
  for (let a = 0; a < 3; a++) { if (Math.abs(d[a]) < 1e-9) { if (o[a] < lo[a] || o[a] > hi[a]) return Infinity; continue; }
    let ta = (lo[a] - o[a]) / d[a], tb = (hi[a] - o[a]) / d[a]; if (ta > tb) { const q = ta; ta = tb; tb = q; } t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return Infinity; }
  return t0;
}
function useEye(out) {
  const c = R.camW; if (c && S.L) { out[0] = c[12]; out[1] = c[13]; out[2] = c[14]; } else { out[0] = P.x; out[1] = (P.cy || P.y) + (P.eyeCur || 1.62); out[2] = P.z; }
  camBasis(CB); out[3] = CB.fx; out[4] = CB.fy; out[5] = CB.fz; return out;
}
const _ue = [0, 0, 0, 0, 0, 0];
function useScan() {
  shopOfferFx(); SHOP.aim = null; if (!S.L || !shopCanAct() || S.hideVM || reviveNear()) return null;
  const e = useEye(_ue), ox = e[0], oy = e[1], oz = e[2], dx = e[3], dy = e[4], dz = e[5], R0 = BALANCE.shop.useDist; let best = null, bt = R0;
  const sh = shopActive();
  if (sh && S.L.shop) { const B = SHOP_BOX; for (const s of S.L.shop) { const t = rayBox(ox, oy, oz, dx, dy, dz, s.x - B.hx, 0, s.z - B.hz, s.x + B.hx, B.h, s.z + B.hz); if (t < bt) { bt = t; best = { kind: "item", slot: s.i, k: s.k, x: s.x, z: s.z }; } } }
  if (sh && S.L.vend) { const v = S.L.vend, B = SODA_BOX, t = rayBox(ox, oy, oz, dx, dy, dz, v.x - B.hx, 0, v.z - B.hz, v.x + B.hx, B.h, v.z + B.hz); if (t < bt) { bt = t; best = { kind: "item", slot: SODA_SLOT, k: "soda", x: v.x, z: v.z }; } }
  if (TAPE.on) { const t = raySphere(ox, oy, oz, dx, dy, dz, TAPE.x, TAPE.y + 0.42, TAPE.z, 0.55); if (t < bt + 0.4 && t < R0 + 0.4) { bt = t; best = { kind: "tape", id: TAPE.id, x: TAPE.x, z: TAPE.z }; } }
  const secret = shopSecretScan(e, Math.min(bt, R0)); if (secret) { best = secret; bt = secret.distance; }
  if (best && rayLevel(S.L, ox, oy, oz, dx, dy, dz, bt) < bt - 0.06) best = null; // a wall / shelf is in between
  SHOP.aim = best; return best;
}
// ---------- E pressed ----------
function usePress() {
  const a = SHOP.aim; if (!a || !shopCanAct()) return false;
  if (a.kind === "secret") return shopSecretUse(a);
  if (a.kind === "item") return shopBuy(a.slot);
  if (a.kind === "tape") { if (NET.run) netSend({ t: "use", k: "tape", i: a.id }); else tapeGrabSP(); return true; }
  return false;
}
// ---------- buying ----------
function shopDeny(why) { const t = LOC.buy[why] || LOC.buy.item; hudFeed(t, PAL.red); AUDIO.ui("deny"); SHOP.flashK = -1; return false; }
function shopBought(k, mine) {
  const it = shopItem(k); hudFeed(LOC.buy.ok + ": " + (it ? it.name : k), PAL.grnL); AUDIO.register(1); AUDIO.ui("buy"); AUDIO.item(k);
  if (it && it.k === "soda") hudFeed(it.desc, SODA_CSS[it.sy] || PAL.grnL);
  if (k === "token") hudFeed("◆ " + LOC.upg.tokN(PROG.tok) + " · " + LOC.upg.spend, PAL.amb);
  S.coinT = 0.5; SHOP.flashK = 1; SHOP.hl = S.real; const s = shopSpot(k);
  if (s) { for (let i = 0; i < 18; i++) spawnSpark(s.x + rand(-0.4, 0.4), 1.1, s.z + rand(-0.3, 0.3), rand(-1.5, 1.5), rand(1, 3.5), rand(-1.5, 1.5), i % 2 ? [1, 0.85, 0.3] : [1, 1, 0.8], 0.5, 0.028);
    addLight(s.x, 1.4, s.z, 1, 0.8, 0.35, 2.2, 4, 0.35); }
  if (k === "shotgun" && WP.cur !== 1 && !NET.run) wSwitch(WP, 1);
  if (k === "rail" && WP.cur !== 2 && !NET.run) wSwitch(WP, 2);
  if (k === "bazooka" && WP.cur !== 3 && !NET.run) wSwitch(WP, 3);
  if (k === "ak" && WP.cur !== 4 && !NET.run) wSwitch(WP, 4);
}
function shopBuy(slot) {
  const k = shopSlotKey(slot), it = k && shopItem(k); if (!it) return shopDeny("item");
  if (!shopActive() || shopLeft() <= 0) return shopDeny("closed");
  if (!shopCanAct()) return shopDeny("dead");
  if (k === "token" && PROG.tok >= TOKEN_MAX) return shopDeny("cap");
  if (NET.run) { if (performance.now() - SHOP.pend < 120) return false; SHOP.pend = performance.now(); netSend({ t: "buy", s: slot }); return true; } // server answers with {e:"buy"}
  if (wFull(WP, k)) return shopDeny(k === "soda" ? "drunk" : k === "token" ? "once" : "cap");
  if (coinsGet() < it.price) return shopDeny("coins");
  if (!wGive(WP, k, shopOffer().sy)) return shopDeny("cap");
  S.coins = coinsGet() - it.price; if (k === "token") progAddToken(); shopBought(k, true); return true;
}
// co-op: personal purchase reply / somebody else bought something
function shopReply(e) { SHOP.pend = 0; if (e.c !== undefined) S.coins = coinClean(e.c); // personal events are sent once: no double credit
  if (e.ok) { if (e.k === "token") { WP.tokV = 1; progAddToken(); } shopBought(e.k, true); } else shopDeny(e.why); }
function shopOther(e) {
  const k = shopSlotKey(e.s), it = shopItem(k); if (!it) return; hudFeed(pname(e.p) + " " + LOC.buy.other + ": " + it.short, PAL.gryL);
  const s = shopSpot(k, e.s); AUDIO.register(0.45, s ? s.x : undefined, s ? s.z : undefined);
  if (s) { for (let i = 0; i < 8; i++) spawnSpark(s.x + rand(-0.4, 0.4), 1.1, s.z + rand(-0.3, 0.3), rand(-1, 1), rand(1, 3), rand(-1, 1), [1, 0.85, 0.3], 0.4, 0.025); }
}
// item used automatically (water / take / vest) - solo from damagePlayer, co-op from the {e:"it"} event
function itemFx(kind, amount) {
  if (kind === "vh") { if (S.real - (SHOP.vhT || -9) > 0.35) { SHOP.vhT = S.real; AUDIO.item("vh"); } S.armT = 0.3; return; }
  if (kind === "vx") { AUDIO.item("vx"); hudFeed(LOC.used.vest, PAL.amb); S.armT = 0.6; return; }
  if (kind === "sx") { AUDIO.item("sx"); hudFeed(LOC.soda.worn, PAL.amb); return; } // the glass of soda wore off
  if (kind === "water") { AUDIO.item("water"); hudFeed(LOC.used.water, PAL.grnL); S.healT = 0.8; S.flash = Math.max(S.flash, 0.25); S.flashCol = [0.85, 0.75, 0.5]; return; }
  if (kind === "take") { AUDIO.item("take"); hudFeed(LOC.used.take, PAL.yel); S.flash = Math.max(S.flash, 0.6); S.flashCol = [1, 1, 1]; S.gPulse = 1; S.healT = 0.8; S.takeT = 1.2; addTrauma(0.3); }
}
// ---------- entering / leaving (solo + co-op) ----------
function shopEnterFx(n) {
  shopSecretsReset();
  SHOP.introAt = S.real; SHOP.line = ((n | 0) + (S.loop | 0)) % LOC.shop.lines.length; SHOP.lastSec = -1; SHOP.closingSaid = false; SHOP.wasIn = true; SHOP.aim = null;
  AUDIO.shopEnter(); setTimeout(() => AUDIO.register(0.8), 380); S.flash = Math.max(S.flash, 0.5); S.flashCol = [1, 0.85, 0.45]; S.gPulse = 1; addTrauma(0.12);
  railChargeSnd(false); WP.chg = 0; hudFeed(LOC.shop.entered, PAL.yel);
}
function shopExitFx() { SHOP.offerN = -1; SHOP.wasIn = false; SHOP.aim = null; shopSecretsReset(); hudFeed(LOC.shop.closed, PAL.amb); }
// per-frame: aim scan, timer ticks in the last 5 s, "closing" notice
function shopFrame() {
  useScan();
  const a = shopActive(); if (!a) { if (SHOP.wasIn && !NET.run) SHOP.wasIn = false; return; }
  const left = shopLeft(), sec = Math.ceil(left - 1e-3);
  if (sec !== SHOP.lastSec) { if (SHOP.lastSec >= 0 && sec <= 5 && sec >= 1) AUDIO.shopTick(false); if (SHOP.lastSec > 0 && sec === 0) AUDIO.shopTick(true); SHOP.lastSec = sec; }
  if (!SHOP.closingSaid && left <= 10 && left > 0) { SHOP.closingSaid = true; hudFeed(LOC.shop.closing + " · 10 С", PAL.amb); }
}
// ---------- HUD pieces ----------
// 11x9 pixel shop icon: a cash register with a coin slot (used on the timer, the intro card and the SHIFT label)
function shopIcon(c, x, y, col, s = 1) {
  const R0 = (a, b, w, h, cc) => { c.fillStyle = cc; c.fillRect(x + a * s, y + b * s, w * s, h * s); };
  R0(1, 0, 5, 3, col); R0(2, 1, 3, 1, PAL.ink); R0(0, 3, 11, 6, col); R0(1, 4, 2, 1, PAL.ink); R0(4, 4, 2, 1, PAL.ink); R0(7, 4, 3, 1, PAL.ink); R0(1, 6, 9, 1, PAL.ink); R0(7, 1, 3, 2, col);
}
function hudShopTimer(c) {
  const a = shopActive(); if (!a) return; const W = UI.W, m = U_M, left = shopLeft(), sec = Math.ceil(left - 1e-3), hot = left <= 5 && left > 0, bl = blinkOn();
  // fits between the TL (score, 98 px) and TR (time / team score, 101 px) blocks: full label at x2 -> time only at x2 -> x1 variants
  // centred between what the corners actually show: TL score (x2), TR time (+ net bars) / kills or team score / coins
  const tm = Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"), col = hot ? (bl ? PAL.red : PAL.wht) : PAL.yel;
  const lx = m + Math.max(tw("▮▮ PAUSE 0.0"), tw(String(S.score | 0).padStart(7, "0"), 2)) + 6;
  const rw = Math.max(tw("▶ " + tc(S.time)) + (NET.run ? 30 : 0), tw(NET.run ? "КОМАНДА " + String(CR.ts | 0).padStart(7, "0") : "УБИЙСТВ " + S.kills), tw(LOC.coin + " " + coinsGet()));
  const half = Math.min(W / 2 - lx, W - m - rw - 6 - W / 2), opts = [[LOC.shop.timer + " · " + tm, 2], [tm, 2], [LOC.shop.timer + " · " + tm, 1], [tm, 1]];
  let t = opts[3][0], s = 1; for (const o of opts) if ((tw(o[0], o[1]) + (o[1] === 2 ? 20 : 17)) / 2 <= half) { t = o[0]; s = o[1]; break; }
  const w = tw(t, s), bw = w + (s === 2 ? 20 : 17), x = Math.round(W / 2 - bw / 2), bh = s === 2 ? 19 : 12;
  c.fillStyle = "rgba(10,10,5,0.72)"; chamfer(c, x, m - 1, bw, bh, 2); c.fillStyle = hot ? PAL.red : PAL.yelD; c.fillRect(x + 2, m + bh - 3, bw - 4, 1);
  shopIcon(c, x + 4, m + (s === 2 ? 3 : 0), col); txt(c, t, x + (s === 2 ? 18 : 16), m + (s === 2 ? 2 : 1), col, { s });
  const k = clamp(left / (BALANCE.shop.steps * STEP_DUR), 0, 1); c.fillStyle = "#2a2b1e"; c.fillRect(x + 4, m + bh, bw - 8, 2); c.fillStyle = hot ? PAL.red : PAL.yel; c.fillRect(x + 4, m + bh, Math.round((bw - 8) * k), 2);
  reserve(x - 1, m - 2, bw + 2, bh + 6);
}
// intro card (≈2.8 s, VHS style): drawn in the centre message slot, so it never overlaps the other centre messages
function shopIntroMsg() {
  const a = S.real - SHOP.introAt, D = BALANCE.shop.intro; if (!shopActive() || a < 0 || a > D) return null;
  return { p: 50, card: true, a: a < 0.2 ? a / 0.2 : a > D - 0.5 ? Math.max(0, (D - a) / 0.5) : 1, age: a };
}
function hudShopCard(c, M, cx, y, maxW) {
  const s = fitScale(LOC.shop.level, maxW - 20, UI.H >= 260 ? 3 : 2), jit = M.age < 0.35 && SETTINGS.vhs ? Math.round((hash2(Math.floor(S.real * 30), 7, 1) - 0.5) * 8) : 0;
  const tW = tw(LOC.shop.level, s), cw = Math.min(maxW, Math.max(tW + 24, tw(LOC.shop.lines[SHOP.line]) + 16, 200)), x0 = Math.round(cx - cw / 2);
  const ln = wrapSep(LOC.shop.lines[SHOP.line], cw - 8, 2).concat(wrapSep(LOC.shop.sub, cw - 8, 2)), h = 7 * s + 22 + 10 * ln.length; // narrow: wrap, never cut
  c.fillStyle = "rgba(8,7,4,0.78)"; c.fillRect(x0, y - 4, cw, h); c.fillStyle = PAL.yelD; c.fillRect(x0, y - 4, cw, 1); c.fillRect(x0, y - 5 + h, cw, 1);
  for (let yy = y - 3; yy < y - 4 + h; yy += 2) { c.fillStyle = "rgba(255,240,200,0.03)"; c.fillRect(x0, yy, cw, 1); }
  txt(c, "▶ " + LOC.shop.card.split(" · ")[0], x0 + 4, y - 1, PAL.red); txt(c, "◉ " + coinsGet(), x0 + cw - 4, y - 1, PAL.yel, { al: 1 });
  shopIcon(c, Math.round(cx - tW / 2 - 6 * s / 2 - 12 * Math.ceil(s / 2)) + jit, y + 9, PAL.yel, Math.ceil(s / 2));
  txt(c, LOC.shop.level, cx + jit + 6, y + 9, PAL.yel, { al: 0.5, s }); let yy = y + 9 + 7 * s + 5;
  const nl = wrapSep(LOC.shop.lines[SHOP.line], cw - 8, 2).length; ln.forEach((l, i) => { txt(c, l, cx, yy, i < nl ? PAL.gryL : PAL.wht, { al: 0.5, maxW: cw - 8 }); yy += 10; });
  return h + 2;
}
// "[E] NAME — PRICE" + the description (wrapped, never cut), in the prompt slot under the crosshair. Returns the reserved height or 0.
function hudUseHint(c, cx, y, maxW) {
  const a = SHOP.aim; if (!a) return 0; let name, short, price = "", plain = "", pcol = PAL.yel, desc = "", st = "";
  if (a.kind === "item") { const it = shopItem(a.k); if (!it) return 0; name = it.name; short = it.short; price = locPrice(it.price) + (it.sale ? " " + LOC.buy.sale : ""); if (it.sale) plain = locPrice(it.price); desc = it.desc;
    if (shopFull(a.k)) { st = a.k === "soda" ? LOC.buy.drunk : a.k === "token" && wFull(WP, a.k) ? LOC.buy.tokDone : LOC.buy.max; pcol = PAL.grn; } else if (coinsGet() < it.price) pcol = PAL.red; }
  else if (a.kind === "secret") { const secret = SHOP_SECRETS[a.key]; name = secret.name; short = secret.short; price = secret.action; desc = secret.desc; pcol = PAL.amb; }
  else { name = LOC.items.tape.name; short = LOC.items.tape.short; price = LOC.items.tape.act; desc = LOC.items.tape.desc; pcol = PAL.amb; }
  const kw = 11, sep = " — "; let pr = st || price, tail = sep + pr; const hw = (n) => kw + 4 + tw(n + tail);
  if (hw(name) > maxW && short) name = short; // narrow screens: the short name (РЕЛЬСОТРОН, КАССЕТА) instead of a cut one
  if (hw(name) > maxW && plain && !st) { pr = plain; tail = sep + pr; } // 320 px: drop the УЦЕНКА word (the price is already lowered, the counter strips pulse red, the feed said it)
  const lines = wrapSep(desc, maxW, 3), dw = Math.max(0, ...lines.map((l) => tw(l))), hW = Math.min(maxW, hw(name));
  const w = Math.min(maxW, Math.max(hW, dw)), x = Math.round(cx - w / 2), hx = Math.round(cx - hW / 2), h = 12 + 9 * lines.length; // one plate under every line
  c.fillStyle = "rgba(10,10,5,0.66)"; c.fillRect(x - 3, y - 2, w + 6, h); c.fillStyle = a.kind === "item" ? PAL.yelD : PAL.ambD; c.fillRect(x - 3, y - 2, 1, h);
  // key cap
  c.fillStyle = PAL.wht; c.fillRect(hx, y - 1, kw, 9); c.fillStyle = PAL.ink; c.fillRect(hx + 1, y, kw - 2, 7); txt(c, LOC.key.use, hx + 3, y, PAL.yel, { sh: false });
  let xx = hx + kw + 4; const nw = txt(c, name, xx, y, PAL.wht, { maxW: Math.max(20, hW - kw - 4 - tw(tail)) }); xx += nw;
  xx += txt(c, sep, xx, y, PAL.gry); txt(c, pr, xx, y, st ? PAL.grn : pcol);
  lines.forEach((l, i) => txt(c, l, cx, y + 10 + i * 9, PAL.gryL, { al: 0.5, maxW }));
  reserve(x - 3, y - 2, w + 6, h); return h;
}
// this visit's offers in 3D: the syrup window of the machine glows in the syrup colour (+ a level light), the УЦЕНКА counter gets pulsing red strips
function drawShopOffers() {
  const v = S.L && S.L.vend; if (!v) return; if (!shopActive()) { if (v.dl) v.dl.i = 0; return; } const of = shopOffer(), c = SODA_COL[of.sy], t = S.real;
  if (!v.dl) { v.dl = { x: v.x + 0.95, y: 1.45, z: v.z, r: 1, g: 1, b: 1, i: 0, range: 2.6, flick: 0 }; S.L.dynLights.push(v.dl); } // one light per shop level, recoloured
  if (c) { const x = v.x + 0.415; v.dl.r = c[0]; v.dl.g = c[1]; v.dl.b = c[2]; v.dl.i = 0.5;
    beamMatrix(_pm, x, 1.47, v.z - 0.3, x, 1.47, v.z + 0.3, 0.01, 0.1); R.add.push(_pm, c[0], c[1], c[2], 1.6 + 0.3 * Math.sin(t * 2.3), 0, 0, 0, T.white); } else v.dl.i = 0;
  const s = of.ds >= 0 && S.L.shop ? S.L.shop[of.ds] : null; if (!s) return; const k = 0.6 + 0.4 * Math.sin(t * 5);
  for (const z of [s.z + 0.495, s.z - 0.495]) { beamMatrix(_pm, s.x - 0.9, 0.9, z, s.x + 0.9, 0.9, z, 0.012, 0.06); R.add.push(_pm, 1, 0.18, 0.12, 2.4 * k, 0, 0, 0, T.white); }
}
// 3D highlight of the aimed counter: a thin pulsing frame on the counter top (goods stay unobstructed); the machine: a frame on its front
function drawShopAim() {
  drawShopOffers(); const a = SHOP.aim; if (!a || a.kind !== "item" || !shopActive()) return; const it = shopItem(a.k); if (!it) return;
  const B = SHOP_BOX, y = 0.965, p = 0.55 + 0.45 * Math.sin(S.real * 7), poor = coinsGet() < it.price && !shopFull(a.k), col = poor ? [1, 0.3, 0.2] : [1, 0.82, 0.3], w = 0.012;
  if (a.k === "soda") { const x = a.x + 0.415, z0 = a.z - 0.4, z1 = a.z + 0.4, y0 = 0.14, y1 = 1.56;
    for (const [ay, az, by, bz] of [[y0, z0, y0, z1], [y0, z1, y1, z1], [y1, z1, y1, z0], [y1, z0, y0, z0]]) { beamMatrix(_pm, x, ay, az, x, by, bz, w, w); R.add.push(_pm, col[0], col[1], col[2], 2.2 * p, 0, 0, 0, T.white); } return; }
  const x0 = a.x - B.hx + 0.02, x1 = a.x + B.hx - 0.02, z0 = a.z - B.hz + 0.03, z1 = a.z + B.hz - 0.03;
  for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) { beamMatrix(_pm, ax, y, az, bx, y, bz, w, w); R.add.push(_pm, col[0], col[1], col[2], 2.2 * p, 0, 0, 0, T.white); }
}
