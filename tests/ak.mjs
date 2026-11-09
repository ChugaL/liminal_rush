// АВТОМАТ (weapon 4, LEVEL SHOP item): acquisition, key 5 / Q / wheel, full-auto fire + bloom, reload, running dry,
// rebuy + cap, damage falloff, real shop purchase, time-to-kill table vs the other weapons. Co-op: server-side switch,
// fire, reload, snapshot w[27..29], shot events for a second client. Needs the server (LR_DEBUG=1).
import { launch, mkPage } from "./uilib.mjs";
import { createBot, sleep } from "./botlib.mjs";
import { createRequire } from "module";
const G = createRequire(import.meta.url)("../server/shared.js");
const PORT = process.env.PORT || 8099, WS = "ws://localhost:" + PORT + "/ws", IB = G.IB, A = G.BALANCE.items.ak, W = G.WEAPONS[4];
const res = []; const ok = (c, m) => { res.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
// ---------------- pure logic ----------------
ok(W && W.name === "AUTOMAT" && W.reserve === "ares" && W.mag === A.mag, "weapon 4 = АВТОМАТ with a finite reserve");
ok(G.shotFall(W, 5) === 1 && G.shotFall(W, 16) === 1 && Math.abs(G.shotFall(W, 23) - 0.8) < 1e-9 && G.shotFall(W, 30) === 0.6 && G.shotFall(W, 80) === 0.6, "falloff: full to 16 m, x0.8 at 23 m, x0.6 from 30 m");
ok(G.shotFall(G.WEAPONS[0], 40) === 1 && G.shotFall(G.WEAPONS[1], 40) === 1, "other weapons keep full damage");
{ const w = G.newWeapons(); ok(w.own.length === G.WEAPONS.length && w.mags.length === G.WEAPONS.length && w.ares === 0, "newWeapons has a slot for every weapon");
  ok(!G.wFull(w, "ak") && G.wGive(w, "ak") && w.own[4] === 1 && w.mags[4] === A.mag && w.ares === A.add - A.mag, "first buy: " + w.mags[4] + " + " + w.ares);
  G.wGive(w, "ak"); ok(w.ares === Math.min(A.cap, A.add - A.mag + A.more), "rebuy adds " + A.more + " to the reserve");
  let n = 0; while (!G.wFull(w, "ak") && n < 20) { G.wGive(w, "ak"); n++; } ok(w.ares === A.cap && G.wFull(w, "ak"), "reserve caps at " + A.cap + ", the counter then refuses");
  G.wClearItems(w); ok(w.own[4] === 0 && w.mags[4] === 0 && w.ares === 0, "run end clears the rifle");
  ok(G.shopSlotKey(G.BALANCE.shopSlots.indexOf("ak")) === "ak" && G.SHOP_SLOTS.length >= G.BALANCE.shopSlots.length, "rifle has its own counter"); }
// ---------------- solo ----------------
const browser = await launch(); const errs = [];
const page = await mkPage(browser, "http://localhost:" + PORT + "/?test", { width: 800, height: 450 }, "sp", errs);
const ev = async (c) => { const r = await page.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
const I = () => ev("JSON.stringify(G.items())");
const sw = async (k) => { await ev("G.key('" + k + "', true); G.step(0.05); G.key('" + k + "', false); G.step(0.45)"); return (await I()).cur; };
const wh = async (d) => { await ev("G.wheel(" + d + "); G.step(0.05); G.step(0.45)"); return (await I()).cur; };
await ev("G.coins.set(1000); G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.2)");
await ev("G.__rc = 0; { const f = G.AUDIO.rifle.bind(G.AUDIO); G.AUDIO.rifle = (...a) => { G.__rc++; return f(...a); }; }");
let i = await I(); ok(i.own[4] === 0 && i.cur === 0 && i.ares === 0, "new run: no rifle");
ok((await sw("Digit5")) === 0, "5 without the rifle: pistol stays");
await ev("G.give('ak')"); i = await I(); ok(i.own[4] === 1 && i.mags[4] === A.mag && i.ares === A.add - A.mag, "given: " + i.mags[4] + " + " + i.ares);
ok((await sw("Digit5")) === 4, "5 -> АВТОМАТ");
ok((await sw("Digit1")) === 0 && (await sw("KeyQ")) === 4, "1 -> pistol, Q -> back to the rifle");
await ev("G.give('shotgun')");
{ const seq = []; for (let k = 0; k < 3; k++) seq.push(await wh(1)); ok(seq.includes(4) && seq.includes(0) && seq.includes(1), "wheel cycles pistol / shotgun / rifle: " + seq.join(",")); }
await sw("Digit5"); await ev("G.net.freeYaw()");
{ const a = await I(); await ev("G.fire(true); G.step(1.0)"); const h1 = await ev("G.WP.heat"); await ev("G.fire(false)"); const b = await I(); const shots = a.mags[4] - b.mags[4];
  ok(shots >= 12 && shots <= 14, "full auto: " + shots + " rounds in 1 s at 30 fps");
  const rc = await ev("G.__rc"); ok(rc === shots, "one rifle report per round (" + rc + ")");
  ok(h1 > 0.015, "sustained fire blooms the spread (heat " + h1.toFixed(4) + ")");
  await ev("G.step(1)"); const h2 = await ev("G.WP.heat"); ok(h2 < h1 * 0.3, "bloom recovers after release (" + h2.toFixed(4) + ")");
  await ev("G.key('KeyR', true); G.step(0.05); G.key('KeyR', false); G.step(" + (W.reload + 0.3) + ")"); const c = await I();
  ok(c.mags[4] === A.mag && c.ares === b.ares - (A.mag - b.mags[4]), "R reloads from the reserve: " + c.mags[4] + " + " + c.ares);
  await ev("G.key('KeyR', true); G.step(0.05); G.key('KeyR', false); G.step(0.3)"); const d = await I(); ok(d.rel === 0 && d.ares === c.ares, "R with a full magazine does nothing"); }
{ await ev("G.WP.mags[4] = 5; G.key('KeyR', true); G.step(0.05); G.key('KeyR', false); G.step(0.4)"); await sw("Digit1"); const a = await I(); await sw("Digit5"); const b = await I();
  ok(a.mags[4] === 5 && b.mags[4] === 5 && b.rel === 0, "switching away cancels the reload without losing rounds"); }
{ await ev("G.WP.ares = 4; G.WP.mags[4] = 3"); await ev("G.fire(true); G.step(4); G.fire(false); G.step(0.6)"); i = await I();
  ok(i.own[4] === 0 && i.cur !== 4 && i.mags[4] === 0 && i.ares === 0, "magazine + reserve spent: rifle gone, holding weapon " + i.cur);
  ok((await sw("Digit5")) !== 4, "5 after running dry: nothing to switch to"); }
// real purchase in the LEVEL SHOP (walk up, look at the counter, E)
{ await ev("G.shop.force(true); G.step(3.2)"); const inf = await ev("JSON.stringify(G.shop.info())"); const s = inf.slots.find((q) => q.k === "ak");
  ok(inf.active && s, "shop open, rifle counter at " + (s && s.x + "," + s.z));
  const buy = async () => ev("(() => { const s = G.shop.info().slots.find((q) => q.k === 'ak'); G.P.x = s.x; G.P.z = s.z + 1.35; G.shop.lookAt(s.x, 1.1, s.z); const r = G.shop.use(); G.step(0.5); return JSON.stringify({ r: !!r, c: G.coins.get() }); })()");
  await ev("G.coins.set(10)"); let r = await buy(); i = await I(); ok(i.own[4] === 0 && r.c === 10, "10 coins: purchase refused, nothing taken");
  await ev("G.coins.set(500)"); r = await buy(); i = await I(); const paid = 500 - r.c;
  ok(i.own[4] === 1 && i.cur === 4 && (paid === A.price || paid === Math.round(A.price * (1 - G.BALANCE.shop.sale))), "bought for " + paid + ", equipped");
  r = await buy(); i = await I(); ok(i.ares === A.add - A.mag + A.more && 500 - r.c >= paid * 2 - 1, "second purchase adds reserve (" + i.ares + ")");
  await ev("G.WP.ares = " + A.cap); const c0 = await ev("G.coins.get()"); r = await buy(); ok(r.c === c0, "full reserve: counter refuses, coins kept");
  await ev("G.shop.exit(); G.step(1.5)"); i = await I(); ok(i.own[4] === 1, "rifle stays after leaving the shop"); }
// time to kill (body shots, magazine topped up so reloads do not hide the rate): stalker / runner / brute
await ev("G.noSpawn(true); G.clear(); G.give('shotgun'); G.give('ak'); G.WP.sres = 90; G.WP.ares = 170");
// a straight lane of clear floor: freeYaw traces at chest height, so a low counter / crate in front still blocked spawnK and the close-range rows came back empty
await ev("window.__laneLen = (x, z, y) => { const L = G.S.L; let d = 0.5; while (d < 20 && L.free(Math.floor(x - Math.sin(y) * d), Math.floor(z - Math.cos(y) * d))) d += 0.25; return d; }; window.__lane = () => { const P = G.P; let best = -1, by = P.yaw; for (let i = 0; i < 32; i++) { const y = (i / 32) * Math.PI * 2, d = window.__laneLen(P.x, P.z, y); if (d > best) { best = d; by = y; } } P.yaw = by; return best; }; window.__placeLane = () => { const P = G.P, L = G.S.L, N = L.N; let d = window.__lane(), moved = false; if (d < 19) { let bx = P.x, bz = P.z, bd = d; for (let z = 1; z < N - 1 && bd < 20; z++) for (let x = 1; x < N - 1 && bd < 20; x++) { if (!L.free(x, z) || !L.free(x - 1, z) || !L.free(x + 1, z) || !L.free(x, z - 1) || !L.free(x, z + 1)) continue; for (let i = 0; i < 32; i++) { const dd = window.__laneLen(x + 0.5, z + 0.5, (i / 32) * Math.PI * 2); if (dd > bd) { bd = dd; bx = x + 0.5; bz = z + 0.5; } } } if (bx !== P.x || bz !== P.z) { P.x = bx; P.z = bz; moved = true; } d = window.__lane(); } return JSON.stringify({ d, moved, x: Math.floor(P.x), z: Math.floor(P.z) }); }");
await ev("window.__ttk = (wi, kind, d, stat) => { const WP = G.WP; G.clear(); window.__lane(); WP.mags[wi] = 999; WP.heat = 0; if (!G.spawnK(kind, d, 0)) return null; const e = G.EN[G.EN.length - 1], x0 = e.x, z0 = e.z, hp0 = e.hp; let t = 0; G.fire(true); for (let k = 0; k < 600 && G.EN.includes(e) && e.hp > 0; k++) { if (stat) { e.x = x0; e.z = z0; } G.net.aim(); G.ticks(1 / 30); t += 1 / 30; } G.fire(false); const left = G.EN.includes(e) && e.hp > 0; G.ticks(0.6); return JSON.stringify({ t: +t.toFixed(2), shots: 999 - WP.mags[wi], hp: Math.round(hp0), dead: !left }); }");
const KEY = { 0: "Digit1", 1: "Digit2", 4: "Digit5" }, NAME = { 0: "pistol", 1: "shotgun", 4: "rifle" }, KN = ["stalker", "runner", "brute"];
const table = {};
const lane = await ev("window.__placeLane()"); ok(lane && lane.d >= 19, "TTK lane: " + (lane && lane.d) + " m of clear floor ahead" + (lane && lane.moved ? " (player moved to " + lane.x + "," + lane.z + ")" : ""));
for (const wi of [0, 1, 4]) { await sw(KEY[wi]); for (const kind of [0, 1, 2]) for (const [d, st] of [[7, false], [18, true]]) {
  const r = await ev("window.__ttk(" + wi + "," + kind + "," + d + "," + st + ")"); table[NAME[wi] + " " + KN[kind] + " @" + d] = r; } }
for (const k in table) console.log("TTK " + k + ": " + JSON.stringify(table[k]));
ok(Object.keys(table).length === 18 && Object.values(table).every((r) => r && typeof r.dead === "boolean"), "every TTK target was placed (" + Object.values(table).filter((r) => !r).length + " missing)");
const T = (k) => table[k] && table[k].dead ? table[k].t : 99;
ok(T("rifle stalker @7") <= T("pistol stalker @7") + 0.05, "rifle kills a stalker at least as fast as the pistol up close");
// the TTK bot aims perfectly (head height), so the pistol's headshots can tie the rifle at 7 m; with body hits the rifle must win clearly
const wStat = G.WEAPONS.map((w) => [w.dmg, w.rate]), bruteHp = table["rifle brute @7"] ? table["rifle brute @7"].hp : 120, bodyT = (wi) => (Math.ceil(bruteHp / wStat[wi][0]) - 1) * wStat[wi][1];
ok(bodyT(4) < bodyT(0) && T("rifle brute @7") <= T("pistol brute @7") + 0.04, "rifle beats the pistol on a brute (body hits " + bodyT(4).toFixed(2) + " vs " + bodyT(0).toFixed(2) + " s; aimed " + T("rifle brute @7") + " vs " + T("pistol brute @7") + " s)");
ok(T("shotgun brute @7") <= T("rifle brute @7") + 0.15, "shotgun stays the close-range burst king on a brute");
ok(T("rifle stalker @18") < 0.5 && T("rifle runner @18") < 0.5 && T("rifle brute @18") < 1, "rifle stays effective at 18 m");
await sw("Digit5"); await ev("G.WP.mags[4] = 30; G.WP.ares = 60; G.clear(); G.step(0.3)");
// ---------------- co-op ----------------
const h = await createBot(WS, "ak0", { keepEvents: true, brain: "idle" }); h.send({ t: "create", name: "AK0" }); await h.wait((x) => x.room); const code = h.room.code;
const v = await createBot(WS, "ak1", { keepEvents: true, brain: "idle" }); v.send({ t: "join", code, name: "AK1" }); await v.wait((x) => x.room);
for (const b of [h, v]) b.send({ t: "ready", on: true }); await Promise.all([h, v].map((b) => b.wait((x) => x.kf, 8000)));
h.dbg("godall", { on: true }); h.dbg("nospawn", { on: true }); h.dbg("killall"); await sleep(700);
ok(h.w && h.w.length >= 30 && h.w[27] === 0, "snapshot carries the rifle slot (len " + (h.w && h.w.length) + ")");
h.extraBits = IB.W4; await sleep(300); h.extraBits = 0; await sleep(500); ok(h.w[0] === 0, "W4 without the rifle: server keeps the pistol");
h.dbg("items", { k: "ak" }); await sleep(600); ok(h.w[27] === 1 && h.w[28] === A.mag && h.w[29] === A.add - A.mag, "server gives the rifle: " + h.w.slice(27).join("/"));
h.extraBits = IB.W4; await sleep(300); h.extraBits = 0; await sleep(600); ok(h.w[0] === 4, "W4 switches on the server (cur " + h.w[0] + ")");
{ const m0 = h.w[28], e0 = v.events.length; h.extraBits = IB.FIRE; await sleep(1000); h.extraBits = 0; await sleep(500); const fired = m0 - h.w[28];
  ok(fired >= 9 && fired <= 14, "server full-auto: " + fired + " rounds in ~1 s");
  ok(v.events.slice(e0).some((e) => e.e === "sh" && e.w === 4), "second client sees rifle shots (sh w:4)");
  h.extraBits = IB.RL; await sleep(150); h.extraBits = 0; await sleep(2300);
  ok(h.w[28] === A.mag && h.w[29] === A.add - A.mag - fired, "server reload from the reserve: " + h.w[28] + " + " + h.w[29]); }
{ h.dbg("spawn", { n: 3, d: 5 }); await sleep(900); const e0 = h.events.length; const k0 = h.ms ? JSON.stringify(h.ms) : "";
  // the idle bot holds a fixed yaw: face the nearest enemy while firing (same formulas as the bot brain)
  const aimNear = () => { const me = h.pos(); let best = null, bd = 1e9; if (me) for (const e of h.en.values()) { const d = Math.hypot(e[1] / 100 - me.x, e[3] / 100 - me.z); if (d < bd) { bd = d; best = e; } }
    if (best) { h.yaw = Math.atan2(-(best[1] / 100 - me.x), -(best[3] / 100 - me.z)); h.pitch = Math.atan2(best[2] / 100 + 1.2 - (me.y + 1.62), Math.max(0.5, bd)); } };
  h.extraBits = IB.FIRE; for (let i = 0; i < 15; i++) { aimNear(); await sleep(100); } h.extraBits = 0; h.pitch = 0; await sleep(500);
  ok(h.w[28] < A.mag && (h.ms ? JSON.stringify(h.ms) !== k0 : true), "rifle fire registers on the server with enemies around"); }
h.close(); v.close();
ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
await browser.close();
const bad = res.filter((r) => !r[0]); console.log("\nak: " + (res.length - bad.length) + "/" + res.length + " passed"); process.exit(bad.length ? 1 : 0);
