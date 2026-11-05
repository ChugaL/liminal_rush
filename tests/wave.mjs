// Tidal wave + flood visuals: deterministic world-space wave (solo + co-op: same direction/front on every client),
// front sweeps the zone, water floods behind it, camera goes under when the crest passes, crash timings unchanged.
import { sleep } from "./botlib.mjs";
import { launch, mkPage, uiCreate, uiJoin, pressWhen } from "./uilib.mjs";
const PORT = process.env.PORT || 8099;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const browser = await launch(); const errs = [];
const shot = (p, n) => p.screenshot({ path: `/data/liminal_rush/shots/wave/${n}.png` });
const W = async (p) => JSON.parse(await p.evaluate("JSON.stringify(G.water.info())"));
// ---------- solo ----------
const A = await mkPage(browser, "file:///data/liminal_rush/index.html?test", { width: 960, height: 540 }, "sp", errs);
await A.evaluate("G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.3); G.setLevel(0); G.clear(); G.S.banner = null; G.net.freeYaw(); G.step(0.1)");
const yaw0 = await A.evaluate("G.P.yaw"); await A.evaluate("G.wave(); G.S.warn = null");
const st0 = await A.evaluate("G.S.wave.start");
await A.evaluate("G.step(0.5)"); const w1 = await W(A); ok(w1.on && Math.abs(w1.dx - Math.sin(yaw0)) < 1e-3 && Math.abs(w1.dz - Math.cos(yaw0)) < 1e-3, "solo: wave comes from where the player looked (dir " + w1.dx + "," + w1.dz + ")");
await A.evaluate(`G.P.yaw = ${yaw0} + 1.2`); await A.evaluate("G.step(0.2)"); const w2 = await W(A); ok(w2.dx === w1.dx && w2.dz === w1.dz && w2.front > w1.front, "direction fixed in the world while the player turns; front advances (" + w1.front + " -> " + w2.front + ")");
await A.evaluate(`G.P.yaw = ${yaw0}`); await shot(A, "sp_1_approach");
// step until the crest reaches the player, record the passage
let under = false, passed = false, maxH = 0, prev = await W(A);
for (let i = 0; i < 120 && !passed; i++) { await A.evaluate("G.step(1/30)"); const w = await W(A); under = under || w.under; maxH = Math.max(maxH, w.floodY);
  if (!passed && prev.myD < 0 && w.myD >= 0) { passed = true; await A.evaluate("G.step(1/30)"); await shot(A, "sp_2_hit"); } prev = w; }
ok(passed, "front passes over the player"); await A.evaluate("G.step(0.04)"); const wu = await W(A); under = under || wu.under; ok(under, "camera goes under the crest (water sheet over the screen)");
ok(maxH > 2.2, "crest height ~ceiling at the player (" + maxH.toFixed(2) + " m)");
await A.evaluate("G.step(0.5)"); const w3 = await W(A); ok(w3.floodY > 0.9 && w3.floodY < 1.6 && !w3.under, "flooded behind the front: chest-deep water (" + w3.floodY + " m)"); await shot(A, "sp_3_flooded");
await A.evaluate(`G.P.yaw = ${yaw0} + Math.PI`); await A.evaluate("G.step(0.05)"); await shot(A, "sp_4_receding");
// crash timing unchanged: flood at start + 32 steps, zone 6 after 0.32 s
let sw = -1; for (let i = 0; i < 200; i++) { await A.evaluate("G.step(1/30)"); const s = JSON.parse(await A.evaluate("JSON.stringify({ ti: G.S.L.ti, st: G.S.steps, fl: G.S.flood, ph: G.S.wave ? G.S.wave.phase : -9 })")); if (s.ti === 6) { sw = s.st; break; } }
const dSteps = sw - st0, exp = 32 + 0.32 / (60 / 140 / 4); ok(sw > 0 && Math.abs(dSteps - exp) < 1.2, "crash -> flooded zone at start + " + dSteps.toFixed(1) + " steps (expected ~" + exp.toFixed(1) + ")");
await A.evaluate("G.step(0.4)"); ok(!(await W(A)).on, "wave water off in the flooded zone"); await shot(A, "sp_5_zone6");
await A.context().close();
// ---------- co-op: two clients, same wave ----------
const mk = (tag) => mkPage(browser, `http://localhost:${PORT}/?test`, { width: 800, height: 450 }, tag, errs);
const H = await mk("H"), code = await uiCreate(H, "HOST"); const J = await mk("J"); await uiJoin(J, "GUEST", "", code);
for (const p of [H, J]) await p.evaluate("sessionStorage.setItem('lr_f11', '1')");
await H.evaluate("G.auto()"); await pressWhen(H, "bStart"); await sleep(3500);
const dbg = (cmd, a = {}) => H.evaluate(`G.net.dbg(${JSON.stringify(cmd)}, ${JSON.stringify(a)})`);
await dbg("godall", { on: true }); await dbg("nospawn", { on: true }); await dbg("killall"); await sleep(1500); await dbg("wave");
let wh = null, wj = null; for (let i = 0; i < 80; i++) { [wh, wj] = await Promise.all([W(H), W(J)]); if (wh.on && wj.on && wh.p > 0.25 && wj.p > 0.25) break; await sleep(100); }
ok(wh.on && wj.on, "co-op: wave visible on both clients");
ok(Math.abs(wh.dx - wj.dx) < 1e-6 && Math.abs(wh.dz - wj.dz) < 1e-6 && Math.abs(wh.yaw - wj.yaw) < 1e-9, "same world direction on both clients (" + wh.dx + "," + wh.dz + ")");
// both clients must show the same front at the same server step. Pages render at their own frame times (very slow
// with two software-GL browsers on a small CI box), so a raw read can be ~1 frame apart: compare at matching clocks.
{ const Q = (p) => p.evaluate("JSON.stringify([G.S.steps, G.water.info().front])").then(JSON.parse), hs = [], js = [];
  for (let i = 0; i < 40 && (new Set(hs.map((q) => q[0])).size < 2 || new Set(js.map((q) => q[0])).size < 2); i++) { const [a, b] = await Promise.all([Q(H), Q(J)]); hs.push(a); js.push(b); await sleep(40); }
  const a = hs[0], b = js[0], uj = [...new Map(js.map((q) => [q[0], q])).values()], [j0, j1] = [uj[0], uj[uj.length - 1]];
  const slope = j1 && j1[0] !== j0[0] ? (j1[1] - j0[1]) / (j1[0] - j0[0]) : 0, err = Math.max(...hs.map((q) => Math.abs(q[1] - (j0[1] + slope * (q[0] - j0[0])))));
  ok(Math.abs(a[1] - b[1]) < 2.5 || (slope > 0 && err < 2.5), "fronts in sync (host " + a[1].toFixed(2) + " m @ step " + a[0].toFixed(2) + " / guest " + b[1].toFixed(2) + " m @ step " + b[0].toFixed(2) + "; host off the guest's front(step) by " + err.toFixed(2) + " m)"); }
await Promise.all([shot(H, "coop_host"), shot(J, "coop_guest")]);
for (let i = 0; i < 60; i++) { const [a, b] = await Promise.all([H.evaluate("G.S.L.ti"), J.evaluate("G.S.L.ti")]); if (a === 6 && b === 6) break; await sleep(150); }
ok((await H.evaluate("G.S.L.ti")) === 6 && (await J.evaluate("G.S.L.ti")) === 6, "both clients flooded into zone 6 after the crash");
ok(!(await W(H)).on && !(await W(J)).on, "wave water off after the swap");
ok(errs.length === 0, "no console errors " + errs.slice(0, 3).join(" | "));
await browser.close(); process.exit();
