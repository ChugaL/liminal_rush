// LOST TAPE in solo: cassette spawn rules, pickup -> enemies freeze for BALANCE.tape.freeze s, score bonus, HUD/OSD, resume
import { sleep } from "./botlib.mjs";
import { launch, mkPage, check, texts } from "./uilib.mjs";
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const browser = await launch(); const errs = [];
const page = await mkPage(browser, "file:///data/liminal_rush/index.html?test", { width: 960, height: 540 }, "sp", errs);
const ev = async (c) => { const r = await page.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
const shot = (n) => page.screenshot({ path: `/data/liminal_rush/shots/ui/${n}.png` });
const pos = () => ev("JSON.stringify(G.EN.filter((e) => e.state > 0).map((e) => [+e.x.toFixed(3), +e.z.toFixed(3)]))");
const maxMove = (a, b) => Math.max(0, ...a.map((p, i) => (b[i] ? Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) : 0)));
await ev("G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.3)");
// 1) scheduling: forced chance -> a cassette appears 1.6..3.6 s after a regular zone starts, on a reachable cell 8..19 m away
await ev("G.tape.force(true); G.setLevel(2); G.S.banner = null; G.step(0.2)");
const sch = await ev("JSON.stringify(G.tape.info())"); ok(sch.at > 0 && !sch.on, "regular zone schedules a cassette (at " + sch.at.toFixed(2) + ")");
await ev("G.step(4.0)"); const sp = await ev("JSON.stringify(Object.assign(G.tape.info(), { px: G.P.x, pz: G.P.z }))");
const d = Math.hypot(sp.x - sp.px, sp.z - sp.pz); ok(sp.on && d > 3 && d < 21, "cassette spawned " + d.toFixed(1) + "m away, signal " + sp.sig);
await ev("G.renderNow()"); await shot("tape_01_signal");
// 2) no cassette in the flooded zone / during the boss sequence
await ev("G.setLevel(6); G.step(0.2)"); const f = await ev("JSON.stringify(G.tape.info())"); ok(!f.on && f.at < 0, "no cassette in the flooded zone");
await ev("G.tape.force(false); G.setLevel(0); G.S.banner = null; G.step(0.2)");
// 3) pickup -> freeze
await ev("G.clear(); for (let k = 0; k < 8 && G.EN.length < 4; k++) { G.P.yaw = k * 0.8; G.spawn(3, 8); } G.step(1.5)"); /* walls may block some directions */ const p0 = await pos(); ok(p0.length >= 3, "enemies spawned (" + p0.length + ")");
await ev("G.step(0.6)"); const p0b = await pos(); ok(maxMove(p0, p0b) > 0.3, "enemies move before the pickup (" + maxMove(p0, p0b).toFixed(2) + "m)");
const s0 = await ev("G.S.score"); await ev("G.tape.spawn(2.5); G.step(0.1); G.tape.grab(); G.step(0.1)");
const g = await ev("JSON.stringify(G.tape.info())"); const s1 = await ev("G.S.score");
ok(!g.on && g.frz > 2.5, "cassette grabbed -> freeze " + g.frz + "s"); ok(s1 - s0 >= 150, "score bonus +" + (s1 - s0));
const q0 = await pos(); await ev("G.step(1.5)"); const q1 = await pos(); ok(maxMove(q0, q1) < 0.001, "regular enemies frozen (max move " + maxMove(q0, q1).toFixed(4) + "m)");
ok((await texts(page)).some((t) => /PAUSE/.test(t)), "OSD shows ▮▮ PAUSE"); await shot("tape_02_pause");
{ const c = await check(page); ok(!c.ov.length && !c.out.length, "tape HUD layout clean" + (c.ov.length ? " " + JSON.stringify(c.ov).slice(0, 200) : "")); }
// 4) pause menu during freeze keeps the timer
await ev("G.auto()"); await page.bringToFront(); await page.keyboard.press("KeyP"); await sleep(600); const fp = await ev("G.tape.info().frz"); await sleep(800); const fp2 = await ev("G.tape.info().frz");
ok(Math.abs(fp - fp2) < 0.01, "freeze timer holds while the solo game is paused (" + fp + " -> " + fp2 + ")"); await shot("tape_03_paused_menu");
await ev("G.ui.press('pResume')"); await sleep(500); await ev("G.step(0.01)");
// 5) ▶ PLAY: enemies resume
await ev("G.step(2.0)"); const r = await ev("JSON.stringify(G.tape.info())"); ok(r.frz === 0, "freeze ended");
const z0 = await pos(); await ev("G.step(0.8)"); const z1 = await pos(); ok(maxMove(z0, z1) > 0.2, "enemies move again (" + maxMove(z0, z1).toFixed(2) + "m)"); await shot("tape_04_play");
ok(errs.length === 0, "no console errors " + errs.slice(0, 3).join(" | "));
await browser.close(); process.exit();
