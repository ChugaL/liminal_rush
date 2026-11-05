// browser client against a lagged server (LR_LAG=120 LR_JITTER=40): prediction/reconciliation + interpolation quality
import { createBot, sleep } from "./botlib.mjs";
import { launch, mkPage, uiCreate, pressWhen, texts } from "./uilib.mjs";
const PORT = process.env.PORT || 8098; const ok = (c, m) => console.log((c ? "PASS " : "FAIL ") + m);
const browser = await launch(); const errs = [];
const A = await mkPage(browser, `http://localhost:${PORT}/?test`, { width: 640, height: 360 }, "A", errs);
const code = await uiCreate(A, "laggy", "localhost:" + PORT); const bot = await createBot(`ws://localhost:${PORT}/ws`, "bot", { brain: "walk" }); bot.send({ t: "join", v: 1, code, name: "Walker" }); await bot.wait((x) => x.room);
bot.send({ t: "ready", on: true }); await pressWhen(A, "bReady"); await sleep(3500);
await A.evaluate("G.net.dbg('godall',{on:true}); G.net.dbg('nospawn',{on:true}); G.net.dbg('killall'); G.net.dbg('cycle')"); await sleep(500);
const info = async () => JSON.parse(await A.evaluate("JSON.stringify(G.net.info())"));
let i = await info(); ok(i.rtt > 180, "measured RTT " + i.rtt + "ms (server lag 120±40 each way)");
let maxErr = 0, sumErr = 0, n = 0, moved = 0; let p0 = i.pos;
for (const yaw of [0, 1.6, 3.1, 4.7]) {
  await A.evaluate(`G.look(${yaw}, 0); G.key('KeyW', true)`);
  for (let k = 0; k < 8; k++) { await sleep(150); const q = await info(); maxErr = Math.max(maxErr, q.err); sumErr += q.err; n++; }
  await A.evaluate("G.key('Space', true)"); await sleep(120); await A.evaluate("G.key('Space', false); G.key('KeyW', false)"); await sleep(300);
  const q = await info(); moved += Math.hypot(q.pos[0] - p0[0], q.pos[2] - p0[2]); p0 = q.pos;
}
ok(moved > 6, "client moved " + moved.toFixed(1) + "m immediately (prediction, no waiting for server)");
ok(sumErr / n < 0.15 && maxErr < 1.0, "reconciliation error avg " + (sumErr / n).toFixed(3) + "m max " + maxErr.toFixed(3) + "m");
// interpolation of the bot: sample remote position, look for teleports
let jumps = 0, last = null, maxStep = 0;
for (let k = 0; k < 30; k++) { const r = JSON.parse(await A.evaluate("JSON.stringify(Object.assign({t: performance.now()}, G.net.info().rp[0]))")); if (last && r) { const d = Math.hypot(r.x - last.x, r.z - last.z), v = d / Math.max(0.05, (r.t - last.t) / 1000); maxStep = Math.max(maxStep, v); if (v > 25) jumps++; } last = r; await sleep(100); }
ok(jumps === 0, "remote player interpolation smooth (max apparent speed " + maxStep.toFixed(1) + " m/s, no teleports)");
await A.screenshot({ path: "/data/liminal_rush/shots/mp/30_lag.png" });
{ const t = (await texts(A)).join(" | "); ok(!/\d+\s*(MS|МС)\b/.test(t), "lagged HUD shows a quality indicator, not an exact ping"); }
ok(errs.length === 0, "no console errors under lag " + errs.slice(0, 3).join(" | "));
bot.close(); await browser.close(); process.exit(0);
