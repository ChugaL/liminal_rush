// ЖЕТОН УЛУЧШЕНИЯ end to end in a real browser. Solo: the counter (coins, once per visit, cap, sale price), lr_prog
// across page reloads, damaged and old saves, the death flow, the УЛУЧШЕНИЯ button opened and closed repeatedly, the HUD
// block at several sizes. Co-op: the server validates the purchase and the client is credited exactly once.
// Needs the server (LR_DEBUG=1).
import { launch, mkPage, uiCreate, pressWhen, waitScr, check } from "./uilib.mjs";
import { createBot, sleep } from "./botlib.mjs";
import { createRequire } from "module";
const G = createRequire(import.meta.url)("../server/shared.js");
process.env.LR_LANG = process.env.LR_LANG || "ru"; // RU labels: this suite reads the original Russian copy
const PORT = process.env.PORT || 8099, WS = "ws://localhost:" + PORT + "/ws", URL = "http://localhost:" + PORT + "/?test&lang=ru";
const T = G.BALANCE.items.token, SALE = Math.round(T.price * (1 - G.BALANCE.shop.sale)), TS = G.BALANCE.shopSlots.indexOf("token");
const res = []; const ok = (c, m) => { res.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
const until = async (f, ms = 8000, step = 60) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await f()) return true; } catch (e) {} await sleep(step); } return false; };
const E = async (p, c) => { const r = await p.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
const browser = await launch(); const errs = [];
const page = await mkPage(browser, URL, { width: 800, height: 450 }, "sp", errs);
const ev = (c) => E(page, c);
const PR = () => ev("JSON.stringify(G.prog())");
const reload = async () => { await page.reload(); await page.waitForFunction(() => window.G && window.G.ui && window.G.ui.scr === "main", null, { timeout: 15000 }); await sleep(300); };
const ids = () => ev("JSON.stringify((G.ui.items() || []).filter((i) => !i.hid).map((i) => i.id))");
const txt = async () => { await sleep(150); return (await ev("JSON.stringify(G.ui.texts())")).join(" | "); };
const hud = async () => { await ev("G.step(0.05)"); return txt(); };
const press = async (id) => { await ev("G.ui.press(" + JSON.stringify(id) + ")"); await sleep(160); };
const die = async () => { await ev("G.god(false); G.P.dead = true; G.S.deadT = 5; G.step(0.05)"); await ev("G.auto()"); };
const play = (coins) => ev("G.coins.set(" + coins + "); G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.2)");
const visit = async () => { await ev("G.shop.exit(); G.step(0.6); G.shop.force(true); G.step(3.2)"); return ev("JSON.stringify(Object.assign(G.shop.info(), { ds: G.shop.offer().ds }))"); };
const buyT = () => ev("(() => { const s = G.shop.info().slots.find((q) => q.k === 'token'); if (!s) return JSON.stringify({ none: 1 }); G.P.x = s.x; G.P.z = s.z + 1.35;" +
  " const a = G.shop.lookAt(s.x, 1.1, s.z); const r = G.shop.use(); G.step(0.5); return JSON.stringify({ r: !!r, c: G.coins.get(), slot: a ? a.slot : -1, tok: G.prog().tok }); })()");
const NOTOK = /◆ \d+ ЖЕТОН/;

// ---------------- old saves / fresh profile ----------------
await ev("localStorage.removeItem('lr_prog'); localStorage.setItem('lr_upgrades', JSON.stringify({ dmg: 9, med: 4 }))"); await reload();
let pr = await PR();
ok(pr.tok === 0 && Object.values(pr.up).every((v) => v === 0) && pr.raw === null, "fresh profile: 0 tokens, all levels 0, nothing written");
ok(await ev("localStorage.getItem('lr_upgrades') === JSON.stringify({ dmg: 9, med: 4 })"), "old lr_upgrades save is ignored and left untouched");
await play(0);
{ const t = await hud(); ok(!NOTOK.test(t) && !/УРОН|ЗДОРОВ/.test(t), "HUD: no upgrade block for an empty profile"); }
// ---------------- death with 0 tokens: straight to the results ----------------
await die();
ok(await waitScr(page, "over", 5000), "death with 0 tokens: the results screen, no free pick");
pr = await PR(); ok(pr.tok === 0 && Object.values(pr.up).every((v) => v === 0), "nothing was granted");
{ const i = await ids(), t = await txt(); ok(i.includes("bUp") && /· ◆ 0/.test(t), "results: УЛУЧШЕНИЯ · ◆ 0 button"); }
await press("bUp"); ok((await ev("G.ui.scr")) === "upgrade", "the button opens the upgrade screen");
await until(async () => (await ids()).includes("up_done"), 3000);
{ const i = await ids(), t = await txt(); const cards = i.filter((x) => /^up_/.test(x) && x !== "up_done");
  ok(cards.length === 8 && i.includes("up_done"), "8 cards + ДАЛЕЕ (" + cards.join(",") + ")");
  ok((t.match(/НУЖНО ◆ 1/g) || []).length === 8, "0 tokens: every card shows the requirement НУЖНО ◆ 1"); }
await press("up_dmg"); pr = await PR(); ok(pr.up.dmg === 0 && pr.tok === 0 && pr.raw === null, "a card without tokens does nothing");
await press("up_done"); ok((await ev("G.ui.scr")) === "over", "ДАЛЕЕ returns to the results");
let cyc = 0; for (let k = 0; k < 12; k++) { await ev("G.ui.press('bUp')"); await sleep(260); const a = await ev("G.ui.scr"); await ev("G.ui.key('Escape')"); await sleep(260); if (a === "upgrade" && (await ev("G.ui.scr")) === "over") cyc++; }
ok(cyc === 12 && (await PR()).tok === 0, "12x open + Escape: " + cyc + "/12 clean cycles, back on the results");

// ---------------- the counter ----------------
await play(0); let inf = await visit(); await ev("G.coins.set(10)"); // a run starts at 0 and the shop entry pays the zone: set the wallet inside
const slot = inf.slots.find((q) => q.k === "token");
ok(inf.active && slot && slot.i === TS, "shop open, token counter at " + (slot && slot.x + "," + slot.z));
let r = await buyT(); ok(r.slot === TS && r.c === 10 && r.tok === 0, "10 coins: refused, nothing taken (aim slot " + r.slot + ", coins " + r.c + ", tokens " + r.tok + ")");
await ev("G.coins.set(500)"); r = await buyT(); let paid = 500 - r.c, price = inf.ds === TS ? SALE : T.price;
ok(r.tok === 1 && paid === price, "bought for " + paid + " (expected " + price + (inf.ds === TS ? ", sale" : "") + ")");
pr = await PR(); ok(pr.raw && JSON.parse(pr.raw).tok === 1, "lr_prog saved at once: " + pr.raw);
{ const c0 = r.c; r = await buyT(); ok(r.tok === 1 && r.c === c0, "second token in the same visit: refused, coins kept");
  await ev("for (let i = 0; i < 6; i++) G.shop.use(); G.step(0.3)"); ok((await PR()).tok === 1 && (await ev("G.coins.get()")) === c0, "6 rapid presses: still 1 token, coins kept"); }
{ const t = await hud(); ok(/◆ 1 ЖЕТОН(?![А-Я])/.test(t), "HUD: ◆ 1 ЖЕТОН"); }
let sales = 0; for (let v = 0; v < 4; v++) {
  inf = await visit(); const c0 = await ev("G.coins.get()"), t0 = (await PR()).tok; r = await buyT(); price = inf.ds === TS ? SALE : T.price; if (inf.ds === TS) sales++;
  ok(r.tok === t0 + 1 && c0 - r.c === price, "visit " + (v + 2) + ": one more token for " + (c0 - r.c) + " (" + r.tok + " total)"); }
const tokNow = (await PR()).tok;
await ev("G.progSet({ tok: 99, up: {} })"); inf = await visit(); { const c0 = await ev("G.coins.get()"); r = await buyT(); ok(r.tok === 99 && r.c === c0, "99 tokens (TOKEN_MAX): the counter refuses, coins kept"); }
await ev("G.progSet({ tok: " + tokNow + ", up: {} })");
// ---------------- relaunch ----------------
await reload(); pr = await PR(); ok(pr.tok === tokNow, "page reload: " + pr.tok + " tokens kept");

// ---------------- death with tokens ----------------
await ev("G.progSet({ tok: 3, up: {} })"); await play(0); await die();
ok(await waitScr(page, "upgrade", 5000), "death with 3 tokens opens the upgrade screen");
ok((await PR()).tok === 3, "opening spends nothing");
{ const t = await txt(); ok((t.match(/УЛУЧШИТЬ ◆ 1/g) || []).length === 8 && /◆ 3/.test(t), "all 8 cards show УЛУЧШИТЬ ◆ 1 and the balance ◆ 3"); }
for (let k = 0; k < 3; k++) await press("up_dmg");
ok((await ev("G.ui.UI.focus")) === "up_done", "nothing left to buy: focus moves to ДАЛЕЕ");
await press("up_dmg");
pr = await PR(); ok(pr.up.dmg === 3 && pr.tok === 0, "4 presses with 3 tokens: exactly 3 levels (" + pr.up.dmg + ", " + pr.tok + " left)");
{ const t = await txt(); ok(/3\/10/.test(t) && (t.match(/НУЖНО ◆ 1/g) || []).length === 8, "card shows 3/10, all cards show the requirement now"); }
await press("up_done"); ok(await waitScr(page, "over", 3000), "ДАЛЕЕ -> results");
await reload(); pr = await PR(); ok(pr.up.dmg === 3 && pr.tok === 0, "reload: level 3 kept, 0 tokens");
// ---------------- HUD block in play at several sizes ----------------
await ev("G.progSet({ tok: 1, up: { dmg: 3, luck: 1, med: 10 } })");
for (const [w, h] of [[320, 200], [640, 360], [800, 450], [1280, 720], [400, 640]]) {
  await page.setViewportSize({ width: w, height: h }); await sleep(250); await play(0);
  const t = await hud(), c = await check(page);
  ok(/◆ 1 ЖЕТОН/.test(t) && !c.ov.length && !c.out.length, w + "x" + h + ": HUD block shown, no overlaps / clipping" + (c.ov.length || c.out.length ? " " + JSON.stringify(c).slice(0, 220) : ""));
  await ev("G.toMenu ? G.toMenu() : 0");
}
await page.setViewportSize({ width: 800, height: 450 });
// ---------------- damaged saves ----------------
for (const raw of ["{bad json", "null", JSON.stringify({ tok: 500, up: { dmg: 15, x: 3 } }), JSON.stringify({ tok: -3, up: "oops" })]) {
  await ev("localStorage.setItem('lr_prog', " + JSON.stringify(raw) + ")"); const e0 = errs.length; await reload(); pr = await PR();
  ok(Number.isInteger(pr.tok) && pr.tok >= 0 && pr.tok <= 99 && Object.keys(pr.up).length === 8 && Object.values(pr.up).every((v) => Number.isInteger(v) && v >= 0 && v <= 10) && errs.length === e0,
    "damaged save " + raw.slice(0, 30) + " -> " + pr.tok + " tokens, dmg " + pr.up.dmg);
}
await ev("G.progSet({ tok: 0, up: {} })");

// ---------------- co-op: server-validated purchase ----------------
const pa = await mkPage(browser, URL, { width: 640, height: 360 }, "pA", errs); const EA = (c) => E(pa, c);
await EA("G.progSet({ tok: 2, up: { spd: 1 } })");
const code = await uiCreate(pa, "pa"); ok(!!code, "co-op room " + code);
const bot = await createBot(WS, "t1", { keepEvents: true, brain: "idle" }); bot.send({ t: "join", code, name: "T1" }); await bot.wait((x) => x.room);
bot.send({ t: "ready", on: true }); await pressWhen(pa, "bReady");
ok(await until(async () => { const n = await EA("JSON.stringify(G.net.info())"); return n.run && n.mode === "play"; }, 12000), "run started");
await EA("G.net.dbg('godall', { on: true }); G.net.dbg('nospawn', { on: true }); G.net.dbg('killall')"); await sleep(600);
await EA("G.net.dbg('shop', { now: 1 })"); ok(await until(async () => (await EA("JSON.stringify(G.shop.info())")).active, 12000), "co-op shop open");
await sleep(3200); await EA("G.net.dbg('coins', { v: 100 })"); await sleep(400);
{ const s = (await EA("JSON.stringify(G.shop.info())")).slots.find((q) => q.k === "token"), ds = await EA("G.shop.offer().ds");
  await EA("G.net.dbg('tp', { x: " + s.x + ", z: " + (s.z + 1.35) + " })"); await sleep(900);
  const use = () => EA("(() => { G.shop.lookAt(" + s.x + ", 1.1, " + s.z + "); return !!G.shop.use(); })()");
  await use(); ok(await until(async () => (await EA("G.prog().tok")) === 3, 4000), "server confirmed: 2 -> 3 tokens");
  await sleep(300); const c1 = await EA("G.coins.get()"), exp = 100 - (ds === TS ? SALE : T.price);
  ok(c1 === exp, "server took " + (100 - c1) + " coins (expected " + (100 - exp) + ")");
  for (let k = 0; k < 5; k++) { await use(); await sleep(150); } await sleep(600);
  ok((await EA("G.prog().tok")) === 3 && (await EA("G.coins.get()")) === c1, "again (5 presses): refused by the server, still 3 tokens, coins kept");
  const pp = await EA("JSON.stringify(G.prog())"); ok(pp.up.spd === 1 && JSON.parse(pp.raw).tok === 3, "co-op purchase saved to lr_prog, levels intact"); }
await EA("G.net.dbg('shopend')"); await sleep(1500);
ok((await EA("G.prog().tok")) === 3, "leaving the shop keeps the token");
bot.close(); await pa.close();

ok(!errs.length, "no page errors" + (errs.length ? ": " + errs.slice(0, 4).join(" / ") : ""));
await browser.close();
const bad = res.filter((x) => !x[0]); console.log("# tokens " + (res.length - bad.length) + "/" + res.length + (sales ? " (sale visits " + sales + ")" : ""));
process.exit(bad.length ? 1 : 0);
