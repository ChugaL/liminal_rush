// Every screen / HUD state at 8 window sizes: no overlapping text, nothing outside the canvas, screenshots to shots/ui/.
// Needs the server (PORT, LR_DEBUG=1) for the co-op part.
import { createBot, sleep } from "./botlib.mjs";
import { launch, mkPage, check, press, pressWhen, waitScr, uiCreate, texts } from "./uilib.mjs";
const PORT = process.env.PORT || 8099, WS = `ws://localhost:${PORT}/ws`;
const VPS = (process.env.VPS || "640x360,800x450,1024x768,1280x720,1920x1080,480x270,400x700,320x200").split(",").map((v) => v.split("x").map(Number));
const res = [], cuts = new Map(); const ok = (c, m) => { res.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
const browser = await launch(); const errs = [];
const page = await mkPage(browser, `http://localhost:${PORT}/?test`, { width: 800, height: 450 }, "ui", errs);
const ev = async (c) => { const r = await page.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
async function frames(n = 2, ms = 9000) { let last = await ev("G.S.real"), k = 0; const t0 = Date.now(); while (k < n && Date.now() - t0 < ms) { await sleep(60); const r = await ev("G.S.real"); if (r !== last) { k++; last = r; } } }
let VP = "";
async function lay(name, o = {}) {
  const c = await check(page), tag = VP + " " + name;
  if (o.scr !== undefined) ok(c.scr === o.scr, tag + ": screen is " + o.scr + " (got " + c.scr + ")");
  ok(!c.ov.length && !c.out.length, tag + ": " + c.n + " labels, no overlap/clipping (UI " + c.W + "x" + c.H + " k" + c.k + ")" + (c.ov.length || c.out.length ? " OV=" + JSON.stringify(c.ov).slice(0, 300) + " OUT=" + JSON.stringify(c.out).slice(0, 200) : ""));
  if (c.cut.length) cuts.set(tag, c.cut);
  await page.screenshot({ path: `/data/liminal_rush/shots/ui/${VP}_${name}.png` });
  return c;
}
const go = async (s, extra = "") => { await ev(`G.ui.go(${JSON.stringify(s)}); ${extra}`); await frames(2); };
// ---------------- solo + menus at every size ----------------
for (const [w, h] of VPS) {
  VP = w + "x" + h; await page.setViewportSize({ width: w, height: h }); await ev("G.auto()"); await frames(3);
  await go("main"); await lay("01_main", { scr: "main" });
  await go("create"); await lay("02_create", { scr: "create" });
  await go("join", "G.ui.set('code', 'K7Q2P'); G.ui.set('name', 'ОПЕРАТОР_12')"); await lay("03_join", { scr: "join" });
  await ev("G.ui.set('code', ''); G.ui.set('name', '')");
  await go("settings", "G.ui.UI.back.settings = 'main'"); await lay("04_settings", { scr: "settings" });
  await ev("G.ui.key('ArrowUp')"); await frames(1); await ev("G.ui.key('ArrowUp')"); await frames(2); await lay("04b_settings_end"); // wraps to НАЗАД, then the last row
  await go("controls", "G.ui.UI.back.controls = 'main'"); await lay("05_controls", { scr: "controls" });
  for (let i = 0; i < 20; i++) await ev("G.ui.key('ArrowDown')"); await frames(2); await lay("05b_controls_end");
  await go("look", "G.ui.UI.back.look = 'main'"); await lay("06_look", { scr: "look" }); // ПЕРСОНАЖ (3D preview + options)
  await go("main"); await frames(1);
  // solo run
  await ev("G.start(); G.god(true); G.noSpawn(true); G.clear(); G.spawn(4, 9); G.step(1.2)"); await lay("10_sp_hud", { scr: null });
  await ev("G.S.banner = null; G.S.combo = 7; G.S.comboT = 2; G.S.score = 123450; G.tape.spawn(6); G.step(0.3)"); await lay("11_sp_combo_tape");
  await ev("G.S.warn = { txt: '!! ПРИЛИВНАЯ ВОЛНА !!', t: 2 }; G.S.banner = { t: 0, a: 'LEVEL 3', b: 'ПРИЛИВ', pri: 45 }; G.step(0.1)"); await lay("12_sp_warn_banner");
  await ev("G.S.warn = null; G.S.banner = null; G.tape.grab(); G.step(0.15)"); await lay("13_sp_tape_freeze");
  await ev("G.key('Tab', true); G.step(0.05)"); await lay("14_sp_tab"); await ev("G.key('Tab', false); G.step(0.05)");
  await ev("G.S.victory = { at: G.S.real, loop: 1 }; G.step(0.4)"); await lay("15_sp_victory"); await ev("G.S.victory = null; G.step(0.05)");
  await ev("G.WP.mags[G.WP.cur] = 0; G.P.hp = 18; G.step(0.1)"); await lay("16_sp_lowhp_reload");
  // every shop item on the HUD (rail magazine + reserve + charge bar, grenades, vest, water, take) + the [E] cassette hint
  await ev("G.P.hp = 100; for (const k of ['rail', 'gren', 'vest', 'water', 'take']) G.give(k); G.WP.rel = 0; G.WP.cur = 2; G.WP.chg = 0.5; G.tape.spawn(2); G.step(0.05); G.tape.aim(); G.step(0.05)"); await lay("17_sp_items_hint");
  // LEVEL SHOP: timer + intro card, then the "[E] NAME — PRICE" hint at a counter (9999 coins = widest numbers)
  await ev("G.WP.chg = 0; G.coins.set(9999); G.shop.force(true); G.step(0.3)"); await lay("18_sp_shop_intro", { scr: null });
  await ev("G.step(3); const s = G.shop.info().slots[0]; G.P.x = s.x; G.P.z = s.z + 1.35; G.step(0.05); G.shop.lookAt(s.x, 0.9, s.z); G.step(0.05)"); await lay("19_sp_shop_aim");
  ok(await ev("!!G.shop.aim()"), VP + " shop: counter aimed");
  await ev("G.shop.exit(); G.step(0.6); G.WP.cur = 1; G.coins.set(0)");
  await ev("G.auto()"); await page.bringToFront(); await page.keyboard.press("KeyP"); await waitScr(page, "pause", 5000); await frames(2); await lay("20_sp_pause", { scr: "pause" });
  await pressWhen(page, "pSet"); await waitScr(page, "settings", 4000); await frames(2); await lay("21_pause_settings", { scr: "settings" });
  await ev("G.ui.key('Escape')"); await waitScr(page, "pause", 4000);
  await pressWhen(page, "pCtl"); await waitScr(page, "controls", 4000); await frames(2); await lay("22_pause_controls", { scr: "controls" });
  await ev("G.ui.key('Escape')"); await waitScr(page, "pause", 4000);
  await pressWhen(page, "pResume"); await frames(2);
  await ev("G.progSet({ tok: 3, up: { dmg: 2 } }); G.god(false); G.P.dead = true; G.S.deadT = 5; G.step(0.05)"); await ev("G.auto()");
  // with tokens to spend a lost run opens the upgrade screen (12_game.js upOpen); ДАЛЕЕ leads to the defeat screen
  await waitScr(page, "upgrade", 5000); await frames(2); await lay("23a_sp_upgrade", { scr: "upgrade" });
  { const up = await ev("(G.ui.items().find((i) => /^up_/.test(i.id)) || {}).id || ''"); if (up) await pressWhen(page, up); await pressWhen(page, "up_done"); }
  await waitScr(page, "over", 5000); await frames(2); await lay("23_sp_over", { scr: "over" });
  await pressWhen(page, "bMenu"); await waitScr(page, "main", 4000);
}
// ---------------- co-op: lobby with 1..5 players, HUD, table, downed, results/defeat, pause/net ----------------
await page.setViewportSize({ width: 800, height: 450 }); VP = "800x450"; await frames(2);
const code = await uiCreate(page, "ХОСТ", "localhost:" + PORT); ok(!!code, "room created " + code);
const bots = [];
const sizes = async (name, list) => { for (const [w, h] of list) { VP = w + "x" + h; await page.setViewportSize({ width: w, height: h }); await frames(3); await lay(name); } };
await sizes("30_lobby_1p", VPS);
for (let n = 2; n <= 5; n++) {
  const b = await createBot(WS, "bot" + n, { brain: "fight" }); b.send({ t: "join", code, name: ["", "", "ALICE", "BOB_THE_LONGNAME", "ЖЕНЯ", "Z"][n] }); await b.wait((x) => x.room); bots.push(b); await sleep(400);
  await sizes("31_lobby_" + n + "p", n === 5 ? VPS : [[480, 270], [320, 200], [1280, 720]]);
}
await ev("G.ui.go('look'); G.ui.UI.back.look = 'lobby'"); await frames(2); await sizes("32_lobby_look_5p", [[480, 270], [800, 450], [320, 200], [1920, 1080], [400, 700]]); // ПЕРСОНАЖ in a full lobby (taken colours crossed out)
await page.setViewportSize({ width: 800, height: 450 }); await ev("G.ui.go('lobby')"); await frames(2);
for (const b of bots) b.send({ t: "ready", on: true });
await page.setViewportSize({ width: 800, height: 450 }); await pressWhen(page, "bReady");
const t0 = Date.now(); while (Date.now() - t0 < 10000 && !(await ev("G.net.NET.run && G.S.mode === 'play'"))) await sleep(200);
ok(await ev("G.net.NET.run"), "co-op run started with 5 players");
await ev("G.net.dbg('godall', { on: true }); G.net.dbg('cycle')"); await sleep(2500);
await sizes("40_mp_hud", VPS);
await ev("for (const k of ['rail', 'gren', 'vest', 'water', 'take']) G.net.dbg('items', { k })"); await sleep(500); await ev("G.key('Digit3', true)"); await sleep(120); await ev("G.key('Digit3', false)"); await sleep(500);
await sizes("40b_mp_hud_items", [[480, 270], [800, 450], [1920, 1080], [320, 200], [400, 700]]);
await ev("G.key('Digit2', true)"); await sleep(120); await ev("G.key('Digit2', false)");
// co-op LEVEL SHOP: timer (+ intro card), then the aim hint at a counter
await ev("G.net.dbg('coins', { v: 9999 })"); // "shop now" waits while a regular change is already pending -> re-send
{ const t1 = Date.now(); let k = 0; while (Date.now() - t1 < 30000 && !(await ev("G.shop.info().active"))) { if (k++ % 25 === 0) await ev("G.net.dbg('shop', { now: 1 })"); await sleep(150); } }
ok(await ev("G.shop.info().active"), "co-op: in the LEVEL SHOP"); await sizes("40c_mp_shop", VPS);
await ev("G.net.dbg('tp', { x: 28, z: 30.85 })"); await sleep(800); await ev("G.shop.lookAt(28, 0.9, 29.5)"); await sleep(200); ok(await ev("!!G.shop.aim()"), "co-op: counter aimed");
await sizes("40d_mp_shop_aim", [[480, 270], [800, 450], [1920, 1080], [320, 200], [400, 700]]);
await ev("G.net.dbg('shopend')"); { const t1 = Date.now(); while (Date.now() - t1 < 9000 && (await ev("G.shop.info().active"))) await sleep(150); } await sleep(500);
{ const t = (await texts(page)).join(" | "); ok(!t.includes(code), "no room code in MP HUD"); ok(!/\d+\s*(MS|МС)\b/.test(t), "no exact ping in MP HUD"); }
await ev("G.key('Tab', true)"); await sizes("41_mp_tab", VPS); await ev("G.key('Tab', false)");
await ev("G.net.dbg('rush')"); await sleep(300); await ev("G.key('KeyV', true)"); await sleep(150); await ev("G.key('KeyV', false)"); await sleep(600);
await sizes("42_mp_rush", [[480, 270], [800, 450], [1920, 1080], [320, 200]]);
await ev("G.net.dbg('tape', { d: 0 })"); await sleep(700); await sizes("43_mp_tape_freeze", [[480, 270], [800, 450], [320, 200]]);
await ev("G.net.dbg('godall', { on: false }); G.net.dbg('down')"); await sleep(900); await sizes("44_mp_downed", [[480, 270], [800, 450], [1920, 1080], [320, 200], [400, 700]]);
await ev("G.net.dbg('godall', { on: true })"); await sleep(4000);
await page.bringToFront(); await page.keyboard.press("KeyP"); await waitScr(page, "pause", 5000); await sizes("45_mp_pause", VPS);
await pressWhen(page, "pNet"); await waitScr(page, "net", 4000); await sizes("46_mp_net", [[480, 270], [800, 450], [320, 200], [1920, 1080]]);
await ev("G.ui.key('Escape')"); await waitScr(page, "pause", 4000); await pressWhen(page, "pResume"); await frames(2);
// results / defeat overlays (client-side injection of the server payload for layout; the real flow is covered by mp_browser)
await ev("G.net.CR.results = { loop: 0, u: Math.round(performance.now() + G.net.NET.offS + 20000), st: G.net.CR.tb, ts: 98765 }; G.S.victory = null"); await sleep(600);
await sizes("47_mp_results", VPS); await ev("G.net.CR.results = null");
await ev("G.net.CR.defeat = { loop: 0, u: Math.round(performance.now() + G.net.NET.offS + 20000), st: G.net.CR.tb, ts: 4321 }"); await sleep(600);
await sizes("48_mp_defeat", [[480, 270], [800, 450], [1920, 1080], [320, 200], [400, 700]]); await ev("G.net.CR.defeat = null");
// disconnect notice
await ev("G.net.NET.ws.close()"); await sleep(500); await sizes("49_mp_reconnect", [[480, 270], [800, 450]]); await sleep(3000);
for (const b of bots) b.close();
console.log("\nTRUNCATED STRINGS (fitStr):"); for (const [k, v] of cuts) console.log("  " + k + ": " + v.slice(0, 6).join(" / "));
ok(errs.length === 0, "no console errors (" + errs.length + ")"); if (errs.length) console.log(errs.slice(0, 15).join("\n"));
console.log("SUMMARY " + res.filter((r) => r[0]).length + "/" + res.length);
await browser.close(); process.exit(0);
