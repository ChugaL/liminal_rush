// Smoothness harness: same scene + resolution in SP and co-op, measures what the eye sees per rendered frame.
//   node tests/smooth.mjs [scenario...]   scenarios: sp coop2 coop5 lag100 lag200 lag300 (default: all)
// Spawns its own server per scenario (PORT 8096, LR_DEBUG, LR_LAG/LR_JITTER one-way each direction).
// Metrics: camera speed CV / stutter frames / RMS deviation from a straight line, remote-player speed CV,
// render-clock monotonicity, reconciliation corrections, snapshot gaps & arrival jitter, frame times,
// JS heap allocation rate, movement input latency.
import { spawn } from "child_process";
import { writeFileSync } from "fs";
import { launch, mkPage, uiCreate, pressWhen } from "./uilib.mjs";
import { createBot, sleep } from "./botlib.mjs";
const PORT = 8096, URL = `http://localhost:${PORT}/?test`, WS = `ws://localhost:${PORT}/ws`;
const ALL = { sp: {}, coop2: { n: 2 }, coop5: { n: 5 }, lag100: { n: 2, lag: 45, jit: 20 }, lag200: { n: 2, lag: 90, jit: 40 }, lag300: { n: 2, lag: 135, jit: 60 } };
const want = process.argv.slice(2).filter((a) => ALL[a]); const list = want.length ? want : Object.keys(ALL);
const label = process.env.LABEL || "run";
const IB = { F: 1, B: 2 };
const NR = !!process.env.NORENDER; // skip WebGL drawing: measures the simulation/interpolation at a high, uncapped frame rate
function startServer(lag, jit) {
  return new Promise((res) => {
    const env = Object.assign({}, process.env, { PORT: String(PORT), LR_DEBUG: "1", LR_QUIET: "1", LR_LAG: String(lag || 0), LR_JITTER: String(jit || 0) });
    const ch = spawn("node", ["server.js"], { cwd: process.env.SRV_DIR || "/data/liminal_rush", env, stdio: ["ignore", "pipe", "pipe"] }); let done = false;
    ch.stdout.on("data", (d) => { if (!done && /server v/.test(String(d))) { done = true; res(ch); } }); ch.stderr.on("data", (d) => process.stderr.write("[srv] " + d));
    setTimeout(() => { if (!done) { done = true; res(ch); } }, 3000);
  });
}
const mean = (a) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
const std = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };
const pct = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))] || 0; };
// split a 1D-projected trajectory into constant-direction segments (trim accel/decel) and measure per-frame speed
function motion(F, getX, getZ) {
  const n = F.length; if (n < 30) return null;
  // main movement axis = direction of largest spread
  const xs = F.map(getX), zs = F.map(getZ), mx = mean(xs), mz = mean(zs); let sxx = 0, szz = 0, sxz = 0;
  for (let i = 0; i < n; i++) { const a = xs[i] - mx, b = zs[i] - mz; sxx += a * a; szz += b * b; sxz += a * b; }
  const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), ux = Math.cos(ang), uz = Math.sin(ang);
  const s = xs.map((x, i) => (x - mx) * ux + (zs[i] - mz) * uz), t = F.map((f) => f.t / 1000);
  const K = 6, vs = s.map((_, i) => { const a = Math.max(0, i - K), b = Math.min(n - 1, i + K); return (s[b] - s[a]) / Math.max(1e-3, t[b] - t[a]); });
  const vmax = pct(vs.map(Math.abs), 0.9); const segs = []; let cur = null;
  for (let i = 0; i < n; i++) { const sg = Math.abs(vs[i]) > 0.75 * vmax ? Math.sign(vs[i]) : 0; if (sg && cur && cur.sg === sg && i === cur.b + 1) cur.b = i; else { if (cur) segs.push(cur); cur = sg ? { sg, a: i, b: i } : null; } }
  if (cur) segs.push(cur);
  const sp = [], res = []; let stutter = 0, frames = 0;
  for (const g of segs) {
    let a = g.a, b = g.b; while (a < b && t[a] - t[g.a] < 0.25) a++; while (b > a && t[g.b] - t[b] < 0.25) b--; if (b - a < 8) continue;
    const v = []; for (let i = a + 1; i <= b; i++) v.push(Math.abs(s[i] - s[i - 1]) / Math.max(1e-4, t[i] - t[i - 1]));
    const med = pct(v, 0.5); for (const q of v) { frames++; if (Math.abs(q - med) > 0.25 * med) stutter++; } sp.push(...v);
    // straight-line fit residual
    const tt = t.slice(a, b + 1), ss = s.slice(a, b + 1), mt = mean(tt), ms = mean(ss); let num = 0, den = 0; for (let i = 0; i < tt.length; i++) { num += (tt[i] - mt) * (ss[i] - ms); den += (tt[i] - mt) ** 2; }
    const k = num / (den || 1); for (let i = 0; i < tt.length; i++) res.push(ss[i] - (ms + k * (tt[i] - mt)));
  }
  if (!sp.length) return null;
  return { speed: +mean(sp).toFixed(2), cv: +(std(sp) / mean(sp)).toFixed(3), stutterPct: +((100 * stutter) / frames).toFixed(1), rmsMm: +(Math.sqrt(mean(res.map((r) => r * r))) * 1000).toFixed(1), frames, segs: segs.length };
}
function analyse(tr, extra) {
  const w = tr.w, F = []; for (let i = 0; i < tr.n; i++) { const o = i * w, d = tr.d; F.push({ t: d[o], f0: d[o + 1], work: d[o + 2], x: d[o + 3], y: d[o + 4], z: d[o + 5], yaw: d[o + 6], rt: d[o + 7], rx: d[o + 8], rz: d[o + 9], err: d[o + 10], heap: d[o + 11], sn: d[o + 12], sn2: d[o + 13] }); }
  const dts = []; for (let i = 1; i < F.length; i++) dts.push(F[i].t - F[i - 1].t);
  const dur = (F[F.length - 1].t - F[0].t) / 1000; let alloc = 0, gcs = 0; for (let i = 1; i < F.length; i++) { const d = F[i].heap - F[i - 1].heap; if (d > 0) alloc += d; else if (d < -65536) gcs++; }
  const out = { frames: F.length, fps: +(F.length / dur).toFixed(1), dtAvg: +mean(dts).toFixed(2), dtP99: +pct(dts, 0.99).toFixed(1), dtMax: +Math.max(...dts).toFixed(1), workAvg: +mean(F.map((f) => f.work)).toFixed(2), workMax: +Math.max(...F.map((f) => f.work)).toFixed(1),
    allocKBs: F[0].heap ? +(alloc / 1024 / dur).toFixed(0) : null, gcPerMin: +((gcs / dur) * 60).toFixed(1), cam: motion(F, (f) => f.x, (f) => f.z) };
  if (extra.coop) {
    const rts = []; let back = 0, jumps = 0; for (let i = 1; i < F.length; i++) { const d = F[i].rt - F[i - 1].rt, rd = F[i].t - F[i - 1].t; if (d < 0) back++; if (Math.abs(d - rd) > Math.max(8, rd * 0.1)) jumps++; rts.push(Math.abs(d / Math.max(0.1, rd) - 1)); }
    let corr = 0, recs = 0; for (let i = 1; i < F.length; i++) if (F[i].sn !== F[i - 1].sn) { recs++; if (F[i].err > 0.02) corr++; }
    out.rt = { backward: back, jumps, rateDevP50: +pct(rts, 0.5).toFixed(3), rateDevP95: +pct(rts, 0.95).toFixed(3) }; out.recon = { snaps: recs, corrections: corr };
    const mv = F.filter((f) => f.rx || f.rz); out.remote = motion(mv, (f) => f.rx, (f) => f.rz);
  }
  return out;
}
async function inputLatency(page) {
  // the key goes down exactly at the start of frame 20 (in-page); latency = frames/ms until the camera moves
  const lat = [], fr = [];
  for (let k = 0; k < 5; k++) {
    await page.evaluate("G.key('KeyW', false); G.key('KeyS', false)"); await sleep(600);
    await page.evaluate(`G.trace.start(400, 0, ${NR}, 20)`); await sleep(700);
    const r = JSON.parse(await page.evaluate("JSON.stringify(G.trace.get())")); await page.evaluate("G.trace.stop(); G.key('KeyW', false)");
    const d = r.d, w = r.w, o0 = 20 * w; if (r.n < 40) continue; const x0 = d[o0 - w + 3], z0 = d[o0 - w + 5];
    for (let i = 20; i < r.n; i++) { const o = i * w; if (Math.hypot(d[o + 3] - x0, d[o + 5] - z0) > 0.0005) { fr.push(i - 20); lat.push(d[o + 1] + d[o + 2] - d[o0 + 1]); break; } }
    await sleep(150); await page.evaluate("G.key('KeyS', true)"); await sleep(420); await page.evaluate("G.key('KeyS', false)");
  }
  return lat.length ? { ms: +mean(lat).toFixed(1), frames: +mean(fr).toFixed(2), n: lat.length } : null;
}
async function walkTrace(page, secs) {
  await page.evaluate(`G.trace.start(${Math.round(secs * 1500)}, 0, ${NR})`);
  const t0 = Date.now(); let fw = true;
  while (Date.now() - t0 < secs * 1000) { await page.evaluate(fw ? "G.key('KeyS', false); G.key('KeyW', true)" : "G.key('KeyW', false); G.key('KeyS', true)"); fw = !fw; await sleep(HOLD); }
  await page.evaluate("G.key('KeyW', false); G.key('KeyS', false); G.trace.stop()");
  return JSON.parse(await page.evaluate("JSON.stringify(G.trace.get())"));
}
const hook = () => { window.__snap = []; const O = window.WebSocket; window.WebSocket = class extends O { constructor(...a) { super(...a); this.addEventListener("message", (e) => { const s = e.data; if (typeof s === "string" && s.startsWith('{"t":"s"')) { const m = /"st":(\d+)/.exec(s.slice(0, 40)); window.__snap.push(performance.now(), m ? +m[1] : 0); } }); } }; };
function snapStats(a) {
  const arr = [], st = []; for (let i = 0; i < a.length; i += 2) { arr.push(a[i]); st.push(a[i + 1]); }
  const di = [], ds = []; let dups = 0; for (let i = 1; i < arr.length; i++) { di.push(arr[i] - arr[i - 1]); ds.push(st[i] - st[i - 1]); if (st[i] === st[i - 1]) dups++; }
  const exp = 1000 / 15; return { n: arr.length, perSec: +(arr.length / ((arr[arr.length - 1] - arr[0]) / 1000)).toFixed(1), arrivalJitterMs: +std(di).toFixed(1), gaps: di.filter((d) => d > exp * 1.6).length, stStdMs: +std(ds).toFixed(2), dups };
}
// a spot with a long free straight line (same test path in SP and co-op, no wall scraping)
const FIND = `(() => { const L = G.S.L, P = G.P, ox = P.x, oz = P.z, oy = P.yaw; let best = null;
  for (let k = 0; k < 500; k++) { const x = 2 + Math.floor(Math.random() * (L.N - 4)), z = 2 + Math.floor(Math.random() * (L.N - 4)); if (!L.free(x, z)) continue;
    P.x = x + 0.5; P.z = z + 0.5; const bt = G.net.freeYaw(); if (!best || bt > best.bt) best = { x: P.x, z: P.z, yaw: P.yaw, bt }; if (bt >= 30) break; }
  P.x = ox; P.z = oz; P.yaw = oy; return best; })()`;
let HOLD = 2000;
const results = {};
for (const name of list) {
  const sc = ALL[name]; const srv = await startServer(sc.lag, sc.jit);
  const browser = await launch(process.env.UNCAP || NR ? ["--disable-frame-rate-limit", "--disable-gpu-vsync", "--enable-precise-memory-info"] : ["--enable-precise-memory-info"]); const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } }); await ctx.addInitScript(hook);
  const page = await ctx.newPage(); page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
  await page.goto(URL); await page.waitForFunction(() => window.G && window.G.ui && window.G.ui.scr === "main", null, { timeout: 15000 }); await sleep(400);
  const bots = []; let res; const res0 = {};
  try {
    if (name === "sp") {
      await page.evaluate("G.start(); G.god(true); G.noSpawn(true)"); await sleep(1500); await page.evaluate("G.clear(); G.S.trauma = 0");
      const ln = await page.evaluate(FIND); HOLD = Math.min(2000, ((ln.bt - 1.5) / 8.6) * 1000); res0.line = +ln.bt.toFixed(1); await page.evaluate(`G.P.x = ${ln.x}; G.P.z = ${ln.z}; G.P.yaw = ${ln.yaw}; G.P.vx = G.P.vz = 0`); await sleep(500);
    } else {
      await page.evaluate(`G.ui.press('mCreate')`); await sleep(400); await page.evaluate(`G.ui.set('name','host'); G.ui.set('server','localhost:${PORT}'); G.ui.press('bCreate')`);
      await page.waitForFunction(() => window.G.ui.scr === "lobby", null, { timeout: 10000 }); const code = await page.evaluate("G.ui.lobby().code");
      for (let i = 1; i < sc.n; i++) { const b = await createBot(WS, "b" + i, { brain: i === 1 ? "idle" : "walk" }); b.send({ t: "join", code, name: "Bot" + i }); await b.wait((x) => x.room); b.send({ t: "ready", on: true }); bots.push(b); }
      await page.evaluate("G.ui.press('bReady')"); await page.waitForFunction(() => window.G.net.NET.run && window.G.S.mode === "play", null, { timeout: 15000 }); await sleep(2500);
      await page.evaluate("G.net.dbg('godall',{on:true}); G.net.dbg('nospawn',{on:true}); G.net.dbg('killall'); G.net.dbg('cycle')"); await sleep(600);
      const me = await page.evaluate(FIND); HOLD = Math.min(2000, ((me.bt - 1.5) / 8.6) * 1000); res0.line = +me.bt.toFixed(1);
      await page.evaluate(`G.net.dbg('killall'); G.net.dbg('tp', { x: ${me.x}, z: ${me.z} })`); await sleep(400); await page.evaluate(`G.P.yaw = ${me.yaw}`); await sleep(300);
      // walker bot: same free line as the host, forward/back at a fixed yaw (same hold time)
      const w = bots[0], half = Math.round((HOLD / 1000) * 60);
      w.send({ t: "dbg", cmd: "tp", x: me.x, z: me.z }); w.yaw = me.yaw; let k = 0; w.think = function () { k++; return [(k % (2 * half)) < half ? IB.F : IB.B, me.yaw, 0]; };
      await sleep(800);
    }
    const lat = await inputLatency(page);
    await page.evaluate("window.__snap.length = 0"); const tr = await walkTrace(page, 12);
    res = Object.assign(res0, analyse(tr, { coop: name !== "sp" })); res.inputLat = lat;
    if (name !== "sp") { res.snap = snapStats(await page.evaluate("window.__snap")); res.net = JSON.parse(await page.evaluate("JSON.stringify({ rtt: Math.round(G.net.NET.rtt), age: Math.round(G.net.CR.age) })")); }
    await page.screenshot({ path: `/data/liminal_rush/shots/smooth/${label}_${name}.png`, timeout: 4000 }).catch(() => {});
  } catch (e) { res = { error: String(e.message || e).slice(0, 300) }; }
  res.errors = errs.slice(0, 5); results[name] = res; console.log(name, JSON.stringify(res));
  for (const b of bots) b.close(); await browser.close(); if (srv) { srv.kill(); await sleep(400); }
}
writeFileSync(`/data/liminal_rush/shots/smooth/${label}.json`, JSON.stringify(results, null, 1));
process.exit(0);
