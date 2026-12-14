// v1.4 text fit: shop / item / cassette hints, shop intro card, timer, feed messages and prompts at every window size -
// nothing cut with "…", nothing overlapping, nothing outside the canvas, every hint line inside its plate. Solo only (no server state).
import { launch, mkPage, check } from "./uilib.mjs";
const PORT = process.env.PORT || 8099;
const VPS = (process.env.VPS || "640x360,800x450,1024x768,1280x720,1920x1080,480x270,400x700,320x200").split(",").map((v) => v.split("x").map(Number));
const res = []; const ok = (c, m) => { res.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await launch(); const errs = [];
const page = await mkPage(browser, `http://localhost:${PORT}/?test`, { width: 800, height: 450 }, "fit", errs);
const ev = async (c) => { const r = await page.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
// every string the v1.4 feed can show (long player names included)
// every feed line the shop / items / co-op can show, built from the active LOC (EN unless LR_LANG/URL overrides)
const FEEDS = await ev(`const { LOC, BALANCE } = G; JSON.stringify([LOC.shop.entered, LOC.shop.closed, LOC.shop.closingLeft(10), ...Object.values(LOC.buy).filter((v) => typeof v === "string"),
  ...Object.keys(BALANCE.items).map((k) => LOC.buy.ok + ": " + LOC.items[k].name), ...Object.keys(BALANCE.items).map((k) => "BOB_THE_LONG " + LOC.buy.other + ": " + LOC.items[k].short),
  ...Object.values(LOC.used).filter((v) => typeof v === "string"), LOC.coins.lost, "+15 " + LOC.coin + " " + LOC.coins.tape, "+40 " + LOC.coin + " " + LOC.coins.boss, "+8 " + LOC.coin + " " + LOC.coins.zone,
  "BOB_THE_LONG: " + LOC.items.take.name, "BOB_THE_LONG: " + LOC.hud.outLong, "↑ BOB_THE_LONG " + LOC.coop.backIn, LOC.coop.backUp("BOB_THE_LONG"), "BOB_THE_LONG ✚ PLAYER_12"])`);
const plateOk = () => ev(`(() => { const B = G.ui.UI.last.boxes, R = G.ui.UI.last.res, a = G.SHOP.aim, uiCY = G.cy; if (!a) return "no aim"; // hint lines lie inside one reserved plate
  const W = G.ui.UI.W, hint = B.filter((b) => b.y >= uiCY() + 14 && b.y <= uiCY() + 60 && b.x >= 96 && b.x + b.w <= W - 96); if (!hint.length) return "no hint text";
  const x0 = Math.min(...hint.map((b) => b.x)), x1 = Math.max(...hint.map((b) => b.x + b.w)), y1 = Math.max(...hint.map((b) => b.y + b.h));
  const p = R.find((r) => r.y <= uiCY() + 16 && r.y + r.h >= y1 && r.x <= x0 && r.x + r.w >= x1); return p ? "" : "text " + x0 + ".." + x1 + " outside the plate"; })()`);
let VP = "", nShot = 0;
async function lay(name, o = {}) {
  await ev("G.step(0.02)"); const c = await check(page), tag = VP + " " + name, cut = c.cut;
  ok(!c.ov.length && !c.out.length && !cut.length, tag + ": " + c.n + " labels fit" + (c.ov.length || c.out.length || cut.length ? " OV=" + JSON.stringify(c.ov).slice(0, 200) + " OUT=" + JSON.stringify(c.out).slice(0, 120) + " CUT=" + JSON.stringify(cut) : ""));
  if (o.plate) { const p = await plateOk(); ok(!p, tag + ": every hint line on its plate " + p); }
  if (o.shot) await page.screenshot({ path: `/data/liminal_rush/shots/fit/${VP}_${name}.png` });
}
for (const [w, h] of VPS) {
  VP = w + "x" + h; await page.setViewportSize({ width: w, height: h }); await page.waitForFunction(`innerWidth === ${w} && innerHeight === ${h}`); await sleep(100); await ev("G.auto()"); await sleep(300); // wait for the resize itself: under load the old height was laid out (corner OSD "outside" at 1280x720)
  await ev("G.ui.go('controls'); G.ui.UI.back.controls = 'main'"); await sleep(250); await page.waitForFunction("G.ui.UI.t - G.ui.UI.openT > 0.25"); await lay("controls", { shot: w === 640 }); // the 0.16 s VHS glitch-in shifts the screen up to 10 px; under load 250 ms of wall time is less UI time
  await ev("G.ui.go('main')"); await sleep(150);
  await ev("G.start(); G.god(true); G.noSpawn(true); G.clear(); G.S.cyc.shopIn = 99; G.step(1.2); G.S.banner = null");
  await ev("G.tape.spawn(2); G.step(0.05); G.tape.aim(); G.step(0.05)"); await lay("tape_hint", { plate: true, shot: true });
  await ev("G.tape.grab ? G.tape.grab() : 0; G.step(0.1)");
  for (let i = 0; i < FEEDS.length; i += 3) { await ev(`G.FEED.length = 0; ${JSON.stringify(FEEDS.slice(i, i + 3))}.forEach((t) => G.feed(t, G.PAL.yel)); G.step(0.02)`); await lay("feed_" + i, { shot: i === 0 && w === 320 }); }
  await ev("G.FEED.length = 0; G.coins.set(0); G.shop.force(true); G.step(0.3)");
  const nl = await ev("G.LOC.shop.lines.length");
  for (let i = 0; i < nl; i++) { await ev(`G.SHOP.line = ${i}; G.SHOP.introAt = G.S.real - 0.5; G.step(0.02)`); await lay("intro_" + i, { shot: i === 2 }); }
  await ev("G.SHOP.introAt = -99; G.FEED.length = 0; G.step(0.1)");
  const slots = await ev("JSON.stringify(G.shop.info().slots)");
  for (const s of slots) {
    for (const st of ["poor", "rich", "sale", "max"]) { // sale: this slot is the visit's УЦЕНКА (otherwise none, so the run does not depend on the random pick)
      await ev(`G.FEED.length = 0; G.S.shop.ds = ${st === "sale" ? `G.BALANCE.shopSlots.indexOf('${s.k}')` : -1}; G.coins.set(${st === "poor" ? 0 : 9999}); ${st === "max" ? `for (let j = 0; j < 12; j++) G.give('${s.k}');` : ""} G.P.x = ${s.x}; G.P.z = ${s.z + 1.35}; G.step(0.05); G.shop.lookAt(${s.x}, 0.9, ${s.z}); G.step(0.05)`);
      const a = await ev("JSON.stringify(G.shop.aim())"); ok(a && a.k === s.k, VP + " aim " + s.k + " (" + (a && a.k) + ")");
      await lay("aim_" + s.k + "_" + st, { plate: true, shot: st === "rich" && (s.k === "rail" || s.k === "take") });
      if (st === "sale" && a && a.k !== "soda") ok(await ev(`(() => { const full = G.BALANCE.items['${s.k}'].price; return G.ui.UI.last.boxes.some((b) => { const m = /^([0-9]+) ◉/.exec(b.t || ""); return m && +m[1] < full; }) ? 1 : 0; })()`), VP + " aim " + s.k + ": the lowered price is on the hint");
    }
  }
  await ev("G.shop.exit(); G.step(0.5); G.menu()"); await sleep(150);
}
ok(errs.length === 0, "no console errors " + errs.slice(0, 3).join(" | "));
console.log("SUMMARY " + res.filter((r) => r[0]).length + "/" + res.length);
await browser.close(); process.exit(res.every((r) => r[0]) ? 0 : 1);
