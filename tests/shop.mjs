// v1.4 LEVEL SHOP + run-only coins + E interactions.
// Part A (server, 5 bot clients): cadence (~1 per 5 zone changes, never instead of a wave / boss), safe entry (no enemies,
//   everybody alive, one spawn row, same layout), 30 s server timer, independent coins, same item bought by everybody,
//   validation (far / coins / cap / item / closed), synchronous return, coins + items lost on bleed-out / wipe / lobby,
//   item effects on the server (vest / water / take), LOST TAPE only via {t:"use"} (no auto pickup), hold-E revive intact.
// Part B (2 browsers + 3 bots = 5 players): the same from the client side - shop zone at the same moment on both screens,
//   timer, intro card, aim hint + E purchase, feed of other purchases, exit, bleed-out reset, tape via E, revive via E.
// Part C (solo browser): cadence, economy, 30 s timer, every item via aim + E, deny cases, item effects, death / restart
//   reset, no shop in menus, no coins in localStorage, LOC strings, HUD overlaps, sounds, console errors.
import { launch, mkPage, uiCreate, uiJoin, pressWhen, texts, check, waitScr } from "./uilib.mjs";
import { createBot, sleep } from "./botlib.mjs";
import { createRequire } from "module";
const G = createRequire(import.meta.url)("../server/shared.js");
const PORT = process.env.PORT || 8099, WS = `ws://localhost:${PORT}/ws`, URL = `http://localhost:${PORT}/?test&lang=ru`, ONLY = process.env.ONLY || "ABC"; // RU copy: these suites read the original strings
const B = G.BALANCE, IT = B.items, SL = B.shopSlots, SHOP_TI = G.SHOP_TI, SLOTS = G.SHOP_SLOTS;
const res = []; const ok = (c, m) => { res.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
const T0 = Date.now(); const ts = () => ((Date.now() - T0) / 1000).toFixed(0) + "s";
const health = async () => (await fetch(`http://localhost:${PORT}/health`)).json();
const until = async (f, ms = 8000, step = 60) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await f()) return true; } catch (e) {} await sleep(step); } return false; };
const near = (a, b, e = 0.35) => Math.abs(a - b) <= e;
const front = (i) => ({ x: SLOTS[i].x, z: SLOTS[i].z + 1.35 }); // standing spot in front of counter i (south side)
const minPrice = Math.min(...SL.map((k) => IT[k].price));
// price at the current visit: the server marks one counter УЦЕНКА (-20%) per visit (zs.ds)
const PRb = (b, k) => { const z = b.zoneSwaps.filter((q) => q.k === "shop").pop(); return G.shopPrice(k, z && Number.isInteger(z.ds) ? z.ds : -1); };
const wI = { rres: 16, water: 17, armor: 18, take: 19, gren: 12, rail: 10, shotgun: 23, sres: 24 }; // indices in the personal "w" array

// ---- grid (no server): the shop layout must not depend on where the players stand when the zone is generated
// (v1.4.1 fix: co-op passes the players' current positions as keeps; outside the room they used to wall up the whole shop)
const shopFree = (L) => { const R = G.SHOP_ROOM, n = G.LEVEL_N; let f = 0; for (let z = R.z0; z < R.z1; z++) for (let x = R.x0; x < R.x1; x++) if (L.topH[z * n + x] === 0) f++; return f; };
{ const R = G.SHOP_ROOM, sp = { x: R.sx, z: R.sz }, ref = G.buildGrid(SHOP_TI, { seed: 7, keeps: [sp] }), h0 = G.gridHash(ref);
  const sets = [[{ x: 4, z: 4 }], [{ x: 50, z: 6 }, { x: 6, z: 50 }], [{ x: 28, z: 10 }, { x: 52, z: 52 }, { x: 3, z: 30 }, sp], [{ x: 30, z: 45 }, { x: 45, z: 30 }, { x: 10, z: 10 }, { x: 50, z: 50 }, { x: 28, z: 28 }]];
  const hs = sets.map((k) => G.buildGrid(SHOP_TI, { seed: 7 + k.length, keeps: k })), fr = hs.map(shopFree);
  ok(shopFree(ref) >= 150 && hs.every((L) => G.gridHash(L) === h0), "shop grid independent of player positions (hash " + h0 + ", free cells " + shopFree(ref) + " / " + fr.join(",") + ")"); }

// =====================================================================================================================
if (ONLY.includes("A")) {
  console.log("---- A: server / 5 bots " + ts());
  const h = await createBot(WS, "a0", { keepEvents: true, brain: "idle" }); h.send({ t: "create", name: "A0" }); await h.wait((x) => x.room); const code = h.room.code;
  const bots = [h];
  for (let i = 1; i < 5; i++) { const b = await createBot(WS, "a" + i, { keepEvents: true, brain: "idle" }); b.send({ t: "join", code, name: "A" + i }); await b.wait((x) => x.room); bots.push(b); }
  ok(bots.every((b) => b.room.coins === undefined && !(b.room.pl || []).some((p) => p.co !== undefined)), "room / lobby messages carry no wallet");
  for (const b of bots) b.send({ t: "ready", on: true }); await Promise.all(bots.map((b) => b.wait((x) => x.kf, 8000)));
  await sleep(500);
  ok(bots.every((b) => (b.coins | 0) === 0), "run starts with 0 coins for everybody (" + bots.map((b) => b.coins).join(",") + ")");
  h.dbg("godall", { on: true }); h.dbg("cycle"); h.dbg("nospawn", { on: true }); await sleep(300);
  { const H = await health(); const r = (H.rooms || []).find((x) => x.code === code); ok(r && r.run && r.run.shopIn === B.shop.first && r.run.shops === 0, "fresh run: shop after " + (r && r.run && r.run.shopIn) + " changes"); }
  // ---- cadence: skip zone changes; changes 1..4 are normal, the 5th is the shop
  const kinds = []; let n0 = h.zoneSwaps.length;
  const far = [{ x: 4, z: 4 }, { x: 51, z: 5 }, { x: 5, z: 51 }, { x: 51, z: 51 }, { x: 10, z: 28 }];
  for (let k = 0; k < 5; k++) {
    if (k === 4) { bots.forEach((b, i) => b.dbg("tp", far[i])); await sleep(400); } // stand far outside the future shop room
    h.dbg("skip"); const ok1 = await until(() => h.zoneSwaps.length > n0, 9000); if (!ok1) { kinds.push("timeout"); break; }
    kinds.push(h.zoneSwaps[h.zoneSwaps.length - 1].k); n0 = h.zoneSwaps.length; if (kinds[kinds.length - 1] === "shop") break; await sleep(1200);
  }
  ok(kinds.length === 5 && kinds.slice(0, 4).every((k) => k === "shift") && kinds[4] === "shop", "cadence: first shop on the 5th zone change (" + kinds.join(",") + ")");
  const zsShop = h.zoneSwaps[h.zoneSwaps.length - 1];
  { const zn = h.events.filter((e) => e.e === "zn" && e.ti === SHOP_TI).pop(), R = G.SHOP_ROOM, out = zn ? zn.keeps.filter((k) => k[0] < R.x0 || k[0] >= R.x1 || k[1] < R.z0 || k[1] >= R.z1).length : 0;
    const L = zn && G.buildGrid(SHOP_TI, { seed: zn.seed, keeps: zn.keeps.map((k) => ({ x: k[0], z: k[1] })) });
    ok(zn && out >= 3 && L && G.gridHash(L) === zn.h && shopFree(L) >= 150, "co-op shop generated with players outside the room (" + out + " keeps outside): room open, " + (L ? shopFree(L) : 0) + " free cells, hash " + (zn && zn.h)); }
  ok(zsShop.ti === SHOP_TI && zsShop.sp && (zsShop.sp[1] - zsShop.sp[0]) === B.shop.steps && near((zsShop.sp[1] - zsShop.sp[0]) * G.STEP_DUR, 30, 0.05), "shop zone " + SHOP_TI + ", server timer " + ((zsShop.sp[1] - zsShop.sp[0]) * G.STEP_DUR).toFixed(2) + " s");
  await until(() => bots.every((b) => { const z = b.zoneSwaps[b.zoneSwaps.length - 1]; return z && z.k === "shop"; }), 3000); /* the other 4 bots get the same broadcast a moment after the host */
  ok(bots.every((b) => { const z = b.zoneSwaps[b.zoneSwaps.length - 1]; return z && z.k === "shop" && z.at === zsShop.at && z.sp[1] === zsShop.sp[1]; }), "all 5 got the same shop start / end (" + zsShop.sp.join("-") + ")");
  // economy: zone coins alone (no kills: nospawn) already pay for at least one item in the first shop
  await until(() => bots.every((b) => b.inShop()), 6000); await sleep(700);
  ok(bots.every((b) => (b.coins | 0) >= minPrice), "first shop affordable without kills: coins " + bots.map((b) => b.coins).join(",") + " >= cheapest " + minPrice);
  const tShop = zsShop.t;
  ok(bots.every((b) => b.inShop() && b.ti === SHOP_TI), "everybody in the shop (snapshot sp)");
  { const exp = bots.map((_, i) => G.shopSpawnPos(i, 5)); const got = bots.map((b) => b.pos());
    const used = new Set(); let all = true; for (const g of got) { const j = exp.findIndex((e, k) => !used.has(k) && Math.hypot(e.x - g.x, e.z - g.z) < 0.4); if (j < 0) all = false; else used.add(j); }
    let md = 1e9; for (let i = 0; i < got.length; i++) for (let j = i + 1; j < got.length; j++) md = Math.min(md, Math.hypot(got[i].x - got[j].x, got[i].z - got[j].z));
    ok(all && md > 1.1, "spawn row at the entrance, nobody inside anybody (min gap " + md.toFixed(2) + " m): " + got.map((g) => g.x.toFixed(1) + "/" + g.z.toFixed(1)).join(" ")); }
  ok(bots.every((b) => b.en.size === 0) && bots.every((b) => !b.tape), "no enemies / no cassette in the shop");
  // ---- validation + purchases
  h.dbg("coins", { v: 10 }); await sleep(250); h.buy(0); await h.wait((x) => x.buys && x.buys.length, 3000).catch(() => {});
  let r = h.buys && h.buys[h.buys.length - 1]; ok(r && !r.ok && r.why === "far", "far from the counter -> far (" + (r && r.why) + ")");
  h.dbg("tp", front(0)); await sleep(350); h.buy(0); await h.wait((x) => x.buys.length >= 2, 3000).catch(() => {}); r = h.buys[h.buys.length - 1];
  ok(r && !r.ok && r.why === "coins" && h.coins === 10, "10 coins for the " + IT.rail.price + " rail -> coins (" + (r && r.why) + ")");
  h.buy(42); await h.wait((x) => x.buys.length >= 3, 3000).catch(() => {}); r = h.buys[h.buys.length - 1]; ok(r && !r.ok && r.why === "item", "unknown slot -> item");
  const cset = [300, 200, 150, 120, 100];
  bots.forEach((b, i) => b.dbg("coins", { v: cset[i] })); await sleep(300);
  // everybody buys the same vest (slot 1) at the same counter
  bots.forEach((b, i) => b.dbg("tp", { x: SLOTS[1].x - 0.8 + i * 0.4, z: SLOTS[1].z + 1.3 })); await sleep(400);
  const nb0 = bots.map((b) => (b.buys || []).length); bots.forEach((b) => b.buy(1));
  await until(() => bots.every((b, i) => (b.buys || []).length > nb0[i]), 3000); await sleep(250);
  ok(bots.every((b) => { const q = b.buys[b.buys.length - 1]; return q.ok && q.k === "vest"; }), "the same vest bought by all 5 players");
  ok(bots.every((b, i) => b.coins === cset[i] - PRb(b, "vest")), "each balance charged separately: " + bots.map((b) => b.coins).join(","));
  ok(bots.every((b) => b.w && b.w[wI.armor] === IT.vest.n), "each got +" + IT.vest.n + " armour");
  ok(bots.every((b) => (b.bts || []).length >= 5), "purchases broadcast to everyone (bt " + bots.map((b) => (b.bts || []).length).join(",") + ")");
  // a1 buys take twice -> cap
  { const b = bots[1]; b.dbg("tp", front(2)); await sleep(350); const n = b.buys.length; b.buy(2); await b.wait((x) => x.buys.length > n, 3000); b.buy(2); await b.wait((x) => x.buys.length > n + 1, 3000).catch(() => {});
    const a = b.buys[n], c2 = b.buys[n + 1]; ok(a && a.ok && c2 && !c2.ok && c2.why === "cap" && b.w[wI.take] === 1, "ВТОРОЙ ДУБЛЬ: first ok, second -> cap"); }
  // a0: rail + grenades + water
  { h.dbg("tp", front(0)); await sleep(350); const n = h.buys.length; h.buy(0); await h.wait((x) => x.buys.length > n, 3000);
    h.dbg("tp", front(3)); await sleep(350); h.buy(3); await h.wait((x) => x.buys.length > n + 1, 3000);
    h.dbg("tp", front(4)); await sleep(350); h.buy(4); await h.wait((x) => x.buys.length > n + 2, 3000); await sleep(200);
    ok(h.buys.slice(n).every((q) => q.ok), "rail + grenades + water bought (" + h.buys.slice(n).map((q) => q.k + ":" + q.ok).join(" ") + ")");
    ok(h.w[wI.rail] === 1 && h.w[9] === IT.rail.mag && h.w[wI.rres] === IT.rail.add && h.w[wI.gren] === IT.gren.n && h.w[wI.water] === 1, "inventory: rail " + h.w[9] + "+" + h.w[wI.rres] + ", gren " + h.w[wI.gren] + ", water " + h.w[wI.water]);
    ok(h.coins === 300 - ["vest", "rail", "gren", "water"].reduce((s, k) => s + PRb(h, k), 0), "a0 balance " + h.coins); }
  const coinsBefore = bots.map((b) => b.coins);
  ok(bots.every((b) => b.en.size === 0), "still no enemies in the shop");
  // ---- natural end: the server closes the shop after 30 s, everybody leaves together
  bots.forEach((b) => { b.zoneSwaps.length = 0; });
  await until(() => bots.every((b) => b.zoneSwaps.some((z) => z.k === "shopx")), 40000, 100);
  const dur = (Date.now() - tShop) / 1000;
  const xs = bots.map((b) => b.zoneSwaps.find((z) => z.k === "shopx"));
  ok(xs.every((z) => z && z.at === xs[0].at && z.ti === xs[0].ti && z.ti !== SHOP_TI), "shop closed for everybody at the same step " + (xs[0] && xs[0].at) + " -> zone " + (xs[0] && xs[0].ti));
  ok(xs[0] && Math.abs(xs[0].at - zsShop.sp[1]) <= 1, "return exactly at the timer end (" + (xs[0] && xs[0].at) + " vs " + zsShop.sp[1] + ")");
  ok(dur > 24 && dur < 34, "shop lasted ~30 s in real time (" + dur.toFixed(1) + " s since entering)");
  await until(() => bots.every((b) => !b.inShop()), 5000); await sleep(800);
  ok(bots.every((b, i) => b.coins === coinsBefore[i] + B.coins.zone || b.coins === coinsBefore[i]), "coins kept after the shop (" + bots.map((b) => b.coins).join(",") + ")");
  ok(h.w[wI.rres] === IT.rail.add && h.w[wI.armor] === IT.vest.n, "items kept after the shop");
  { r = null; const n = h.buys.length; h.buy(4); await h.wait((x) => x.buys.length > n, 3000).catch(() => {}); r = h.buys[n]; ok(r && !r.ok && r.why === "closed", "buying outside the shop -> closed"); }
  { const H = await health(); const run = (H.rooms || []).find((x) => x.code === code); const si = run && run.run ? run.run.shopIn : -1;
    ok(si >= B.shop.every[0] - 1 && si <= B.shop.every[1], "next shop scheduled in " + si + " changes (every " + B.shop.every.join("-") + ")"); }
  h.dbg("nospawn", { on: false });
  // ---- LOST TAPE: no auto pickup, E (use) only, distance checked
  { h.dbg("tape", { d: 0 }); await h.wait((x) => x.tape, 3000).catch(() => {}); const id = h.tape && h.tape[0]; await sleep(1500);
    ok(id !== undefined && h.tape && h.tape[0] === id && !h.tapeBy, "cassette under the player is NOT picked up automatically");
    bots[2].useTape(id); await sleep(500); ok(h.tape && !h.tapeBy, "far player cannot grab it (use rejected)");
    const c0 = h.coins; h.useTape(id); await until(() => bots.every((b) => !b.tape && b.frz > 0), 3000); await sleep(300);
    ok(bots.every((b) => !b.tape && b.frz > 0 && b.tapeBy === h.id), "use -> grabbed by a0, freeze synced to all 5");
    ok(h.coins === c0 + B.coins.tape, "tape coins +" + B.coins.tape + " (" + c0 + " -> " + h.coins + ")"); }
  // ---- server item effects: vest absorbs, water drinks itself, take saves from a lethal hit
  { const b = bots[2]; b.dbg("god", { on: false }); b.dbg("items", { k: "water", n: 1 }); await sleep(300);
    const a0 = b.w[wI.armor];
    b.dbg("hurt", { a: 20 }); await sleep(300);
    ok(b.w[wI.armor] === a0 - 10, "vest takes half of a 20 hit (armour " + a0 + " -> " + b.w[wI.armor] + ")");
    b.dbg("hurt", { a: 100 }); await sleep(400); const p = b.pl.get(b.id); // 40 absorbed by the rest of the vest, 60 to HP: 90 -> 30 < 35 -> +40
    ok(b.w[wI.water] === 0 && !(p[6] & 4) && p[7] >= 60, "water drunk automatically below " + IT.water.at + " HP (water " + b.w[wI.water] + ", hp " + p[7] + ")");
    const c = bots[1]; c.dbg("god", { on: false }); await sleep(100); c.dbg("hurt", { a: 999 }); await sleep(400); const q = c.pl.get(c.id);
    ok(c.w[wI.take] === 0 && !(q[6] & 4) && !(q[6] & 8), "ВТОРОЙ ДУБЛЬ saved a1 from a lethal hit (flags " + q[6] + ", hp " + q[7] + ")");
    ok((c.evCount.it || 0) > 0 && (b.evCount.it || 0) > 0, "item events sent (it " + (c.evCount.it || 0) + "/" + (b.evCount.it || 0) + ")");
    b.dbg("god", { on: true }); c.dbg("god", { on: true }); }
  // ---- hold-E revive still works (USE bit), E for the shop does not get in the way
  { const v = bots[3], m = bots[4]; v.dbg("down"); await until(() => v.pl.get(v.id) && v.pl.get(v.id)[6] & 4, 3000);
    const vp = v.pos(); m.dbg("tp", { x: vp.x + 0.8, z: vp.z }); await sleep(400); m.extraBits = G.IB.USE;
    const rv = await until(() => !(v.pl.get(v.id)[6] & 4), 6000); m.extraBits = 0;
    ok(rv, "holding E (USE) revives a DOWNED teammate"); v.dbg("god", { on: true }); }
  // ---- bleed-out: that player's coins + items are gone, the others keep theirs
  { const v = bots[2], others = bots.filter((b) => b !== v), oc = others.map((b) => b.coins); v.dbg("down"); await until(() => v.pl.get(v.id) && v.pl.get(v.id)[6] & 4, 3000);
    h.dbg("bleed", { p: v.id }); const died = await until(() => (v.evCount.bo || 0) > 0, 4000); await sleep(500);
    ok(died && v.coins === 0 && v.w[wI.armor] === 0 && v.w[wI.water] === 0, "bleed-out: coins 0 + items cleared (coins " + v.coins + ", armour " + v.w[wI.armor] + ")");
    ok(others.every((b, i) => b.coins >= oc[i]), "teammates keep their coins (" + others.map((b) => b.coins).join(",") + ")"); }
  // ---- second shop via the debug command: dead player comes back for it; then a co-op wipe resets everything
  { h.dbg("killall"); let got = false; // "shop now" is ignored while a regular change is already pending -> retry
    for (let k = 0; k < 6 && !got; k++) { h.dbg("shop", { now: 1 }); got = await until(() => bots.every((b) => b.inShop()), 4000); }
    await sleep(600);
    const v = bots[2], p = v.pl.get(v.id); ok(got && p && !(p[6] & 8) && !(p[6] & 4), "next shop: the dead player respawned for it (in shop " + got + ", flags " + (p && p[6]) + ")");
    h.dbg("shopend"); await until(() => bots.every((b) => !b.inShop()), 9000); }
  { h.dbg("downall"); const df = await until(() => bots.every((b) => b.defeat), 6000); ok(df, "co-op wipe -> defeat");
    for (const b of bots) b.send({ t: "nx" }); await until(() => bots.every((b) => !b.defeat && b.kf), 15000); await sleep(1500);
    ok(bots.every((b) => b.coins === 0 && b.w && b.w[wI.armor] === 0 && b.w[wI.rail] === 0 && b.w[wI.gren] === 0), "after the wipe restart: 0 coins, no items (" + bots.map((b) => b.coins).join(",") + ")");
    const H = await health(); const run = (H.rooms || []).find((x) => x.code === code); ok(run && run.run && run.run.shopIn === B.shop.first, "shop counter reset (" + (run && run.run && run.run.shopIn) + ")"); }
  // ---- lobby: coins never survive
  { h.dbg("coins", { v: 77 }); await sleep(300); h.send({ t: "lobby" }); await h.wait((x) => x.room && x.room.st === "lobby", 5000).catch(() => {});
    for (const b of bots) b.kf = null; for (const b of bots) b.send({ t: "ready", on: true }); await Promise.all(bots.map((b) => b.wait((x) => x.kf, 8000).catch(() => {}))); await sleep(600);
    ok(bots.every((b) => b.coins === 0), "lobby -> new run: coins 0 (" + bots.map((b) => b.coins).join(",") + ")"); }
  ok(bots.every((b) => !b.errors.length), "no bot errors " + bots.map((b) => b.errors.join("/")).join(" "));
  for (const b of bots) b.close();
  const H = await health(); ok(!H.stats.errors, "server: no tick errors (" + H.stats.errors + ") " + (H.stats.lastError || ""));
}
// =====================================================================================================================
if (ONLY.includes("B")) {
  console.log("---- B: 2 browsers + 3 bots " + ts());
  const browser = await launch(); const errs = [];
  const pa = await mkPage(browser, URL, { width: 640, height: 360 }, "pA", errs), pb = await mkPage(browser, URL, { width: 640, height: 360 }, "pB", errs);
  const E = async (p, c) => { const r = await p.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
  const NI = (p) => E(p, "JSON.stringify(G.net.info())"), SI = (p) => E(p, "JSON.stringify(G.shop.info())"), CO = (p) => E(p, "G.coins.get()"), IT2 = (p) => E(p, "JSON.stringify(G.items())");
  const key = async (p, k, ms = 90) => { await E(p, `G.key('${k}', true)`); await sleep(ms); await E(p, `G.key('${k}', false)`); };
  const code = await uiCreate(pa, "pa"); ok(!!code, "browser A created room " + code);
  ok(await uiJoin(pb, "pb", "", code), "browser B joined");
  const bots = []; for (let i = 0; i < 3; i++) { const b = await createBot(WS, "c" + i, { keepEvents: true, brain: "idle" }); b.send({ t: "join", code, name: "C" + i }); await b.wait((x) => x.room); bots.push(b); }
  await sleep(500);
  { const t = (await texts(pa)).join(" | "), ids = await E(pa, "JSON.stringify((G.ui.items() || []).map((i) => i.id))"); ok(!/МАГАЗИН/.test(t) && !ids.some((i) => /shop/i.test(i)), "lobby: no shop / wallet (" + ids.join(",") + ")"); }
  for (const b of bots) b.send({ t: "ready", on: true }); await pressWhen(pa, "bReady"); await pressWhen(pb, "bReady");
  ok(await until(async () => (await NI(pa)).run && (await NI(pb)).run && (await NI(pa)).mode === "play", 12000), "5 players in the run");
  await E(pa, "G.net.dbg('godall', { on: true }); G.net.dbg('cycle'); G.net.dbg('nospawn', { on: true }); G.net.dbg('killall')"); await sleep(800);
  ok((await CO(pa)) === 0 && (await CO(pb)) === 0, "co-op run starts at 0 coins");
  // next change = shop -> the SHIFT indicator says МАГАЗИН
  await E(pa, "G.net.dbg('shop')"); await sleep(700);
  { const a = await NI(pa); ok(a.sf && a.sf[1] === 6, "SHIFT indicator announces the shop (label " + (a.sf && a.sf[1]) + ")"); }
  await pa.screenshot({ path: "shots/shop/b0_next_shop.png" });
  await E(pa, "G.net.dbg('shop', { now: 1 })");
  const inA = await until(async () => (await SI(pa)).active, 12000), inB = await until(async () => (await SI(pb)).active, 3000);
  ok(inA && inB, "both browsers entered the shop");
  const sa = await SI(pa), sb = await SI(pb), na = await NI(pa), nb = await NI(pb);
  ok(sa.at === sb.at && sa.end === sb.end && bots.every((b) => b.sp && b.sp[0] === sa.at && b.sp[1] === sa.end), "same server timer on every client (" + sa.at + "-" + sa.end + ")");
  ok(Math.abs(sa.left - sb.left) < 0.6 && sa.left > 26 && sa.left <= 30.05, "timer on both screens " + sa.left + " / " + sb.left + " s");
  ok(na.ti === SHOP_TI && nb.ti === SHOP_TI && na.hashOk && nb.hashOk && JSON.stringify(sa.slots) === JSON.stringify(sb.slots) && sa.slots.length === SL.length, "same shop layout (" + sa.slots.map((q) => q.k).join(",") + ")");
  ok((await E(pa, "G.shop.intro()")) && (await E(pb, "G.shop.intro()")), "intro card on both screens");
  { await sleep(500); const ps = [(await NI(pa)).pos, (await NI(pb)).pos].map((q) => ({ x: q[0], z: q[2] })).concat(bots.map((b) => b.pos())); const exp = ps.map((_, i) => G.shopSpawnPos(i, 5));
    const used = new Set(); let all = true; for (const g of ps) { const j = exp.findIndex((e, k) => !used.has(k) && Math.hypot(e.x - g.x, e.z - g.z) < 0.45); if (j < 0) all = false; else used.add(j); }
    ok(all, "all 5 spawn in one row at the entrance: " + ps.map((g) => g.x.toFixed(1) + "/" + g.z.toFixed(1)).join(" ")); }
  { const a = await NI(pa); ok(a.en === 0 && a.ne === 0 && a.sf && a.sf[1] === 7, "no enemies; SHIFT indicator shows the shop timer (label " + (a.sf && a.sf[1]) + ")"); }
  await pa.screenshot({ path: "shots/shop/b1_entry_A.png" }); await pb.screenshot({ path: "shots/shop/b1_entry_B.png" });
  { const c = await check(pa); ok(!c.ov.length && !c.out.length, "co-op shop HUD clean at 640x360" + (c.ov.length ? " " + JSON.stringify(c.ov).slice(0, 200) : "")); }
  // purchases: A buys the rail with a real E key press, B buys the same rail, bots buy vests
  await E(pa, "G.net.dbg('coins', { v: 300 })"); await E(pb, "G.net.dbg('coins', { v: 150 })"); for (const b of bots) b.dbg("coins", { v: 60 });
  const f0 = front(0); await E(pa, `G.net.dbg('tp', { x: ${f0.x - 0.5}, z: ${f0.z} })`); await E(pb, `G.net.dbg('tp', { x: ${f0.x + 0.5}, z: ${f0.z} })`); await sleep(900);
  { const a = await E(pa, `JSON.stringify(G.shop.lookAt(${SLOTS[0].x}, 0.9, ${SLOTS[0].z}))`); await sleep(150); await pa.screenshot({ path: "shots/shop/b2_aim_A.png" });
    const c = await check(pa); ok(a && a.kind === "item" && a.slot === 0 && !c.ov.length, "A aims at the rail counter, hint clean");
    await key(pa, "KeyE"); const got = await until(async () => (await CO(pa)) === 300 - PRb(bots[0], "rail") && (await IT2(pa)).rres === IT.rail.add, 3000); const i = await IT2(pa); // coins (reply) and weapons (snapshot) may land a tick apart
    ok(got && i.own[2] === 1 && i.rres === IT.rail.add, "A: [E] -> rail bought (" + (await CO(pa)) + " left, reserve " + i.rres + ")"); }
  { await E(pb, `G.shop.lookAt(${SLOTS[0].x}, 0.9, ${SLOTS[0].z})`); await E(pb, "G.shop.use()"); const got = await until(async () => (await CO(pb)) === 150 - PRb(bots[0], "rail"), 3000);
    ok(got && (await CO(pa)) === 300 - PRb(bots[0], "rail"), "B bought the same rail with its own coins (" + (await CO(pb)) + "), A's balance untouched");
    const fa = (await NI(pa)).feed.join(" | "); ok(/КУПИЛ/.test(fa), "A sees B's purchase in the feed"); }
  { bots.forEach((b, i) => b.dbg("tp", { x: SLOTS[1].x - 0.6 + i * 0.6, z: SLOTS[1].z + 1.3 })); await sleep(500); bots.forEach((b) => b.buy(1)); await until(() => bots.every((b) => b.buys && b.buys.length), 3000);
    ok(bots.every((b) => b.buys[0].ok && b.coins === 60 - PRb(b, "vest")), "3 bots bought the same vest (" + bots.map((b) => b.coins).join(",") + ")"); }
  { await E(pb, "G.shop.buy(3)"); await sleep(600); const fb = (await NI(pb)).feed.join(" | "); ok(/ПОДОЙДИ БЛИЖЕ/.test(fb) && (await CO(pb)) === 150 - PRb(bots[0], "rail"), "B: far counter -> ПОДОЙДИ БЛИЖЕ (server check), coins unchanged"); }
  // leave together
  await E(pa, "G.net.dbg('shopend')");
  const outA = await until(async () => !(await SI(pa)).active, 9000), outB = await until(async () => !(await SI(pb)).active, 2000);
  { const a = await NI(pa), b = await NI(pb); ok(outA && outB && a.ti === b.ti && a.ti !== SHOP_TI && a.hashOk && b.hashOk, "both left the shop into the same zone " + a.ti); }
  ok((await CO(pa)) === 300 - PRb(bots[0], "rail") && (await IT2(pa)).rres === IT.rail.add, "coins + rail kept after the shop");
  await sleep(600); await pa.screenshot({ path: "shots/shop/b3_after_A.png" });
  // LOST TAPE in co-op: look + E
  { await E(pa, "G.net.dbg('tape', { d: 1.6 })"); const t = await until(async () => (await NI(pa)).tape, 4000); await sleep(1200);
    ok(t && (await NI(pa)).tape, "cassette near A is not auto-collected");
    const k = await E(pa, "G.tape.aim()"); await key(pa, "KeyE"); const g = await until(async () => !(await NI(pa)).tape && (await NI(pb)).frz > 0, 3000);
    ok(k === "tape" && g, "A: look + [E] grabs the cassette, freeze on B too (" + (await NI(pb)).frz + " s)"); }
  // hold-E revive of a DOWNED bot by browser A
  { await E(pa, "G.net.dbg('hold', { on: true })"); const v = bots[0]; v.dbg("down"); /* hold the zone: a regular zone change mid-hold moved A away (rv false, coins +8) */ await until(() => v.pl.get(v.id) && v.pl.get(v.id)[6] & 4, 3000); const vp = v.pos();
    await E(pa, `G.net.dbg('tp', { x: ${vp.x + 0.9}, z: ${vp.z} })`); await sleep(800); await E(pa, `G.shop.lookAt(${vp.x}, 0.4, ${vp.z})`);
    const c0 = await CO(pa); await E(pa, "G.key('KeyE', true)"); const rv = await until(() => !(v.pl.get(v.id)[6] & 4), 6000); await E(pa, "G.key('KeyE', false)"); await E(pa, "G.net.dbg('hold', { on: false })");
    const c1 = await CO(pa), na = await E(pa, "JSON.stringify([+G.P.x.toFixed(2), +G.P.z.toFixed(2), G.net.info().downed, G.net.info().dead])"); ok(rv && c1 >= c0, "A holds [E] -> DOWNED teammate revived (rv " + rv + ", coins " + c0 + "->" + c1 + ", flags " + v.pl.get(v.id)[6] + ", A " + JSON.stringify(na) + " bot " + JSON.stringify(vp) + ")"); v.dbg("god", { on: true }); }
  // bleed-out of browser B: its coins + items are gone, A keeps everything
  { const idB = (await NI(pb)).id, cA = await CO(pa); await E(pb, "G.net.dbg('down')"); await until(async () => (await NI(pb)).downed, 3000); await E(pa, `G.net.dbg('bleed', { p: ${idB} })`);
    const dead = await until(async () => (await NI(pb)).dead || (await NI(pb)).spec, 5000); await sleep(600); const i = await IT2(pb), fb = (await NI(pb)).feed.join(" | ");
    ok(dead && (await CO(pb)) === 0 && i.own[2] === 0 && i.rres === 0, "B bled out: coins 0, rail gone");
    ok(/КОИНЫ И ПРЕДМЕТЫ СГОРЕЛИ/.test(fb), "B is told the coins + items are lost");
    ok((await CO(pa)) >= cA && (await IT2(pa)).rres === IT.rail.add, "A keeps coins + items"); }
  // wipe -> restart from 0, then lobby
  { await E(pa, "G.net.dbg('downall')"); ok(await until(async () => (await NI(pa)).def && (await NI(pb)).def, 8000), "wipe -> defeat screen on both");
    await E(pa, "G.net.send({ t: 'nx' })"); await E(pb, "G.net.send({ t: 'nx' })"); for (const b of bots) b.send({ t: "nx" });
    ok(await until(async () => !(await NI(pa)).def && (await NI(pa)).run && (await NI(pa)).mode === "play", 15000), "restart after the vote"); await sleep(1500);
    const ia = await IT2(pa); ok((await CO(pa)) === 0 && (await CO(pb)) === 0 && ia.own[2] === 0 && ia.armor === 0, "after the wipe: 0 coins, no items on both browsers"); }
  { await E(pa, "G.net.dbg('coins', { v: 99 })"); await sleep(300); await E(pa, "G.net.send({ t: 'lobby' })"); const lb = await waitScr(pa, "lobby", 6000) && await waitScr(pb, "lobby", 3000); await sleep(400);
    const t = (await texts(pa)).join(" | "); ok(lb && (await CO(pa)) === 0 && (await CO(pb)) === 0 && !/МАГАЗИН/.test(t), "back in the lobby: 0 coins, no shop UI"); }
  ok(errs.length === 0, "co-op browsers: no console errors " + errs.slice(0, 3).join(" | "));
  ok(bots.every((b) => !b.errors.length), "bots: no errors");
  for (const b of bots) b.close(); await browser.close();
}
// =====================================================================================================================
if (ONLY.includes("C")) {
  console.log("---- C: solo browser " + ts());
  const browser = await launch(); const errs = [];
  const page = await mkPage(browser, URL, { width: 960, height: 540 }, "sp", errs);
  const ev = async (c) => { const r = await page.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
  const info = () => ev("JSON.stringify(G.shop.info())"), I = () => ev("JSON.stringify(G.items())"), coins = () => ev("G.coins.get()");
  const notes = async () => ev("JSON.stringify((G.AUDIO.log || []).map((n) => n.k))");
  const lay = async (tag) => { const c = await check(page); ok(!c.ov.length && !c.out.length, tag + ": no overlapping / clipped HUD text" + (c.ov.length || c.out.length ? " OV=" + JSON.stringify(c.ov).slice(0, 240) : "")); };
  const noShopUI = async (tag) => { const t = (await texts(page)).join(" | "), ids = await ev("JSON.stringify((G.ui.items() || []).map((i) => i.id))");
    ok(!/МАГАЗИН|SHOP/i.test(t) && !ids.some((i) => /shop/i.test(i)), tag + ": no shop button / text (" + ids.join(",") + ")"); return ids; };
  await waitScr(page, "main", 15000); await noShopUI("main menu");
  // LOC: both tables are complete; shop / item / purchase / coin copy is Russian in RU and Latin-free in EN
  // (control keys like WASD / RUSH are allowed in RU)
  { const fs = await import("fs"); const T = new Function(fs.readFileSync(new globalThis.URL("../src/00_lang.js", import.meta.url), "utf8") + "; return LOC_TABLE;")();
    const groups = ["shop", "items", "buy", "used", "coins", "wpn"];
    const walkRu = (o, p, bad) => { if (typeof o === "string") { if (/[A-Za-z]/.test(o.replace(/\bHP\b|\b[A-Z]\b|BONE ARCHON/g, ""))) bad.push(p + "=" + o); } else if (Array.isArray(o)) o.forEach((v, i) => walkRu(v, p + "." + i, bad)); else if (o && typeof o === "object") for (const k in o) walkRu(o[k], p + "." + k, bad); };
    const walkEn = (o, p, bad) => { if (typeof o === "string") { if (/[\u0400-\u04FF]/.test(o)) bad.push(p + "=" + o); } else if (Array.isArray(o)) o.forEach((v, i) => walkEn(v, p + "." + i, bad)); else if (o && typeof o === "object") for (const k in o) walkEn(o[k], p + "." + k, bad); };
    const badRu = [], badEn = [];
    for (const k of groups) { walkRu(T.ru[k], k, badRu); walkEn(T.en[k], k, badEn); }
    const L = T.ru;
    ok(badRu.length === 0 && badEn.length === 0 && L.items && SL.every((k) => L.items[k] && L.items[k].name), "LOC: shop / item / purchase strings localised in RU and EN (" + (badRu.concat(badEn).slice(0, 4).join("; ") || "RU Russian / EN Latin") + ")"); }
  await ev("G.AUDIO.log = []; G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.2)");
  ok((await coins()) === 0 && (await ev("JSON.stringify(G.coins.ls())")).length === 0, "new run: 0 coins, nothing in localStorage");
  let si = await info(); ok(si.shopIn === B.shop.first && !si.active, "solo: shop after " + si.shopIn + " zone changes");
  // ---- cadence (waves / boss pushed away so only regular changes happen)
  await ev("G.S.cyc.waveAt = 90; G.S.cyc.bossAt = 99");
  const kinds = [];
  for (let k = 0; k < 5; k++) {
    const c0 = await ev("G.S.cyc.count"); await ev("G.S.cyc.next = Math.floor(G.S.steps / 16) + 2");
    for (let j = 0; j < 20 && (await ev("G.S.cyc.count")) === c0; j++) await ev("G.step(0.3)");
    si = await info(); kinds.push(si.active ? "shop" : "shift"); if (si.active) break;
  }
  ok(kinds.join(",") === "shift,shift,shift,shift,shop", "cadence: " + kinds.join(","));
  const c5 = await coins(); ok(c5 >= minPrice && c5 === 5 * B.coins.zone, "economy: " + c5 + " coins from 5 zones alone (cheapest item " + minPrice + ")");
  si = await info();
  ok(si.active && si.ti === SHOP_TI && si.left > 29 && si.left <= 30.01 && si.sp.end - si.sp.at === B.shop.steps, "in the shop: timer " + si.left + " s");
  { const g = await ev("JSON.stringify({ en: G.EN.length, tape: G.tape.info().on, x: G.P.x, z: G.P.z, intro: G.shop.intro() })"), sp = G.shopSpawnPos(0, 1);
    ok(g.en === 0 && !g.tape && Math.hypot(g.x - sp.x, g.z - sp.z) < 0.3, "safe entry: no enemies, no cassette, player at the entrance");
    ok(g.intro, "intro card shown"); }
  await sleep(600); // the register "ka-ching" follows the entry sound after 0.38 s (real time)
  { const n = await notes(); ok(n.includes("shopEnter") && n.includes("register") && n.some((k) => k === "zone:shop"), "entry sound + register + shop music (" + n.filter((k) => /shop|register|zone/.test(k)).slice(-4).join(",") + ")"); }
  await page.screenshot({ path: "shots/shop/c1_entry.png" }); await lay("shop entry (timer + intro card)");
  // ---- every item: aim + E
  await ev("G.coins.set(1000); G.AUDIO.log = []");
  let spent = 0;
  for (let i = 0; i < SL.length; i++) {
    const f = front(i); await ev(`G.P.x = ${f.x}; G.P.z = ${f.z}; G.P.y = 0; G.step(0.05)`);
    const aim = await ev(`JSON.stringify(G.shop.lookAt(${SLOTS[i].x}, 0.9, ${SLOTS[i].z}))`); await ev("G.step(0.05)");
    await page.screenshot({ path: `shots/shop/c2_aim${i}_${SL[i]}.png` });
    const c = await check(page); const pr = G.shopPrice(SL[i], (await ev("JSON.stringify(G.shop.offer())")).ds); const okb = await ev("G.shop.use()"); await ev("G.step(0.05)"); spent += pr; // this visit's УЦЕНКА counter is 20% off
    ok(aim && aim.kind === "item" && aim.slot === i && okb && (await coins()) === 1000 - spent && !c.ov.length, "aim + E: " + SL[i] + " bought for " + pr + " (hint clean, " + (await coins()) + " left)");
  }
  let it = await I();
  ok(it.own[1] === 1 && it.mags[1] === IT.shotgun.mag && it.sres + it.mags[1] === IT.shotgun.add && it.own[2] === 1 && it.mags[2] === IT.rail.mag && it.rres === IT.rail.add && it.armor === IT.vest.n && it.take === 1 && it.gren === IT.gren.n && it.water === 1, "inventory: rail " + it.mags[2] + "+" + it.rres + ", armour " + it.armor + ", take " + it.take + ", gren " + it.gren + ", water " + it.water);
  { const n = await notes(); ok(n.filter((k) => k === "register").length >= 5 && n.includes("buy"), "register sound on every purchase"); }
  // deny cases: cap (take), not enough coins, far away
  { const f = front(2); await ev(`G.P.x = ${f.x}; G.P.z = ${f.z}; G.step(0.05)`); await ev(`G.shop.lookAt(${SLOTS[2].x}, 0.9, ${SLOTS[2].z})`); const c0 = await coins();
    const r = await ev("G.shop.use()"); ok(!r && (await coins()) === c0 && (await ev("JSON.stringify(G.info())")) && (await ev("G.AUDIO.log.some((n) => n.k === 'deny')")), "ВТОРОЙ ДУБЛЬ twice -> denied (cap), coins unchanged");
    const f3 = front(3); await ev(`G.P.x = ${f3.x}; G.P.z = ${f3.z}; G.step(0.05)`); await ev(`G.shop.lookAt(${SLOTS[3].x}, 0.9, ${SLOTS[3].z})`); await ev("G.shop.use()"); await ev("G.step(0.05)");
    it = await I(); ok(it.gren === IT.gren.cap, "grenades stack up to " + IT.gren.cap + " (" + it.gren + ")");
    const r3 = await ev("G.shop.use()"); ok(!r3 && (await I()).gren === IT.gren.cap, "grenades above the cap -> denied");
    await ev("G.coins.set(5)"); const f1 = front(4); await ev(`G.P.x = ${f1.x}; G.P.z = ${f1.z}; G.step(0.05)`); await ev(`G.shop.lookAt(${SLOTS[4].x}, 0.9, ${SLOTS[4].z})`); await ev("G.step(0.05)");
    await page.screenshot({ path: "shots/shop/c3_poor.png" });
    const r4 = await ev("G.shop.use()"); ok(!r4 && (await coins()) === 5 && (await I()).water === 1, "5 coins for water -> denied");
    await ev("G.P.x = 28; G.P.z = 33.2; G.P.yaw = 0; G.P.pitch = 0; G.step(0.05)"); const a = await ev("G.shop.aim()"); ok(!a, "no aim target from the entrance (nothing highlighted) " + (a ? JSON.stringify(a) + " P " + (await ev("JSON.stringify([G.P.x, G.P.y, G.P.z, G.P.yaw, G.P.pitch])")) : "")); }
  await ev("G.coins.set(200)");
  // ---- 30 s timer -> back to a normal zone, coins + items kept
  { si = await info(); const left = si.left; await ev(`G.step(${(left - 0.6).toFixed(2)})`); const a1 = await info(); await ev("G.step(1.0)"); const a2 = await info(); it = await I();
    ok(a1.active && !a2.active && a2.ti !== SHOP_TI, "timer runs out -> shop closes on its own (left " + a1.left + " -> zone " + a2.ti + ")");
    ok((await coins()) === 200 && it.rres === IT.rail.add && it.armor === IT.vest.n, "coins + items kept after the shop");
    const n = await notes(); ok(n.includes("shopTick"), "countdown ticks in the last seconds"); }
  await page.screenshot({ path: "shots/shop/c4_after.png" }); await lay("HUD with items after the shop");
  // ---- item effects
  { await ev("G.god(false); G.P.hp = 100; G.P.inv = 0"); let h = await ev("JSON.stringify(G.hurt(20))");
    ok(h.hp === 90 && h.armor === IT.vest.n - 10, "vest takes half of a hit (20 -> hp " + h.hp + ", armour " + h.armor + ")");
    h = await ev("JSON.stringify(G.hurt(100))"); ok(h.water === 0 && h.hp >= 60 && !h.dead, "water drunk automatically below " + IT.water.at + " HP (hp " + h.hp + ")");
    await ev("G.P.hp = 100"); h = await ev("JSON.stringify(G.hurt(999))"); ok(!h.dead && h.take === 0 && h.hp === IT.take.hp && h.inv >= IT.take.inv - 0.05, "ВТОРОЙ ДУБЛЬ: lethal hit -> " + h.hp + " HP + " + h.inv + " s invulnerable");
    await ev("G.god(true); G.P.hp = 100; G.P.inv = 0"); }
  { await ev("G.key('Digit3', true); G.step(0.05); G.key('Digit3', false); G.step(0.4); G.WP.cd = 0"); const R = G.WEAPONS[2];
    ok(R.dmg === 250 && R.pierce === 10 && R.bossMul === 0.35 && R.mag === IT.rail.mag && R.fat > 0.2, "NEON RAIL stats: dmg " + R.dmg + ", pierce " + R.pierce + ", boss x" + R.bossMul + ", mag " + R.mag + ", fat " + R.fat);
    await ev(`G.AUDIO.log = []; G.fire(true); G.step(${R.charge + 0.15}); G.fire(false); G.step(0.1)`); it = await I();
    await page.screenshot({ path: "shots/shop/c5_beam.png" });
    ok(it.mags[2] === IT.rail.mag - 1 && it.beams >= 1, "charged shot: beam drawn, " + it.mags[2] + " left in the magazine");
    const n = await notes(); ok(n.includes("railCharge") && n.includes("rail"), "rail charge + shot sounds");
    await ev("G.step(0.8); G.key('KeyR', true); G.step(0.05); G.key('KeyR', false)"); await ev(`G.step(${R.reload + 0.4})`); it = await I();
    ok(it.mags[2] === IT.rail.mag && it.rres === IT.rail.add - 1, "rail reload from the reserve (" + it.mags[2] + " + " + it.rres + ")"); }
  // ---- LOST TAPE: E only
  { await ev("G.tape.spawn(0); G.step(1.5)"); const t1 = await ev("JSON.stringify(G.tape.info())"); ok(t1.on, "cassette under the player stays (no auto pickup)");
    await ev("G.step(0.05)"); const c0 = await coins(); const g = await ev("G.tape.grab()"); await ev("G.step(0.1)"); const t2 = await ev("JSON.stringify(G.tape.info())");
    ok(g && !t2.on && t2.frz > 0 && (await coins()) === c0 + B.coins.tape, "look + E grabs the LOST TAPE (+" + B.coins.tape + " coins, freeze " + t2.frz + " s)"); }
  // ---- pause has no shop
  await ev("G.auto()"); await page.bringToFront(); await sleep(300);
  { let pz = false; for (let k = 0; k < 3 && !pz; k++) { await page.keyboard.press("KeyP"); pz = await waitScr(page, "pause", 2500); }
    ok(pz, "P opens the pause"); await sleep(300); await noShopUI("pause");
    await pressWhen(page, "pResume"); for (let i = 0; i < 30 && (await ev("G.S.mode")) !== "play"; i++) await sleep(100); const rs = [await ev("G.ui.scr"), await ev("G.S.mode")]; ok(rs[0] !== "pause" && rs[1] === "play", "ПРОДОЛЖИТЬ resumes (" + rs.join("/") + ")"); }
  // ---- death: coins + items gone, over screen without a shop, the next run starts from 0
  { await ev("G.step(0.05); G.god(false); G.WP.take = 0; G.P.inv = 0"); const hd = await ev("JSON.stringify(G.hurt(999))"); await ev("G.step(3); G.auto()"); const tk = await ev("G.prog().tok"); const upg = tk > 0 ? await waitScr(page, "upgrade", 8000) : true; // no tokens -> no upgrade screen
    if (tk > 0 && (await ev("G.ui.scr")) === "upgrade") await pressWhen(page, "up_done");
    const ov = await waitScr(page, "over", 8000); await sleep(400); it = await I();
    ok(hd.dead && upg && ov, "lethal hit without ВТОРОЙ ДУБЛЬ -> game over (upgrade screen only with tokens: " + tk + ")");
    ok((await coins()) === 0 && it.armor === 0 && it.rres === 0 && it.own[1] === 0 && it.sres === 0 && it.own[2] === 0 && it.gren === 0 && it.water === 0, "death: coins 0, every shop item gone");
    const ids = await noShopUI("game over"); ok(ids.includes("bAgain") && ids.includes("bMenu"), "game over: ЕЩЁ РАЗ + МЕНЮ");
    await pressWhen(page, "bAgain"); await sleep(800); ok((await coins()) === 0 && (await info()).shopIn === B.shop.first, "ЕЩЁ РАЗ: new run from 0 coins, shop counter reset"); }
  ok((await ev("JSON.stringify(G.coins.ls())")).length === 0, "still nothing coin-related in localStorage");
  ok(errs.length === 0, "solo: no console errors " + errs.slice(0, 3).join(" | "));
  await browser.close();
}
// =====================================================================================================================
const pass = res.filter((r) => r[0]).length; console.log(`\nshop: ${pass}/${res.length} passed (${ts()})`); process.exit(pass === res.length ? 0 : 1);
