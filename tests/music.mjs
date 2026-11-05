// Adaptive zone music: one 140 BPM song, a separate arrangement per zone (8 zones + victory), crossfades on the shared
// step clock without restarting the song, beat/bar-aligned starts, fill + riser before known changes, per-zone loudness
// balance against the SFX, and identical blends on two co-op clients. Needs the server (PORT, LR_DEBUG=1) for the co-op part.
import { sleep } from "./botlib.mjs";
import { launch, mkPage, uiCreate, uiJoin, pressWhen } from "./uilib.mjs";
const PORT = process.env.PORT || 8099;
const res = []; const ok = (c, m) => { res.push(!!c); console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const browser = await launch(["--autoplay-policy=no-user-gesture-required"]); const errs = [];
const page = await mkPage(browser, "file:///data/liminal_rush/index.html?test", { width: 480, height: 270 }, "sp", errs);
const ev = async (c, p = page) => { const r = await p.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
const J = (v) => JSON.stringify(v);
const zinfo = (s, p = page) => ev(`JSON.stringify(G.audio.zone(${s === undefined ? "" : s}))`, p);
const clock = (p = page) => ev("JSON.stringify(G.audio.clock())", p);
const log = (p = page) => ev("JSON.stringify(G.audio.get())", p);
const waitStep = async (s, p = page, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await clock(p)).step >= s) return true; await sleep(60); } return false; };
const KEYS = ["backrooms", "parking", "office", "arcade", "pool", "market", "under", "boss"];
const db = (a, b) => 20 * Math.log10(a / b);
await page.bringToFront(); await page.keyboard.press("ArrowDown"); // user gesture -> AudioContext
await ev("G.audio.log(true); G.start(); G.god(true); G.noSpawn(true); G.clear(); G.auto(); G.S.cyc.next = 999; G.S.cyc.waveAt = 99; G.S.cyc.bossAt = 99; G.P.regenT = 999; G.tape.TAPE.at = -1; G.tape.force(false)");
await sleep(2000);
// ---- 1) arrangements: every zone has its own, all share one tempo ----
const arr = await ev("JSON.stringify(G.audio.arr())");
ok(KEYS.every((k) => arr[k]) && arr.victory, "arrangement for every zone + victory (" + Object.keys(arr).join(", ") + ")");
{ const sig = KEYS.map((k) => arr[k].voices.slice().sort().join("+") + "|" + arr[k].lp + "|" + arr[k].kick); ok(new Set(sig).size === KEYS.length, "8 zone arrangements all differ (voices / filter / groove)"); }
{ const own = { backrooms: "drone", parking: "glide", office: "arp", arcade: "chip", pool: "drip", market: "keys", under: "sonar", boss: "roll" };
  const g = Object.entries(own).filter(([k, v]) => !(arr[k].voices.includes(v) || (v === "glide" && arr[k].lp))); ok(!g.length, "signature voice per zone (drone/808 glide/arp/chip/drips/e-piano/sonar/rolls)" + (g.length ? " missing " + J(g) : "")); }
ok(arr.under.lp < arr.pool.lp && arr.pool.lp < arr.office.lp && arr.boss.lp >= arr.arcade.lp, "filters: underwater darkest, boss/arcade brightest");
let c0 = await clock(); ok(c0.playing && Math.abs(c0.sd - 60 / 140 / 4) < 1e-9, "music playing at 140 BPM (step " + c0.sd.toFixed(5) + " s)");
let z = await zinfo(); ok(z.k === "backrooms" && z.w.backrooms === 1, "solo run starts on the Backrooms arrangement (" + J(z.w) + ")");
// ---- 2) zone change mid-bar: no restart, beat-aligned start, smooth monotonic 2-bar crossfade ----
for (const [ti, key] of [[1, "parking"], [4, "pool"], [6, "under"], [3, "arcade"]]) {
  c0 = await clock(); await ev(`G.setLevel(${ti})`); const c1 = await clock(); z = await zinfo();
  const L = z.layers[z.layers.length - 1];
  ok(L.k === key && L.s0 % 4 === 0 && L.s0 >= c0.step && L.s0 <= c1.step + 4, key + ": crossfade starts on the next beat (step " + c1.step + " -> s0 " + L.s0 + ", len " + L.len + ")");
  ok(Math.abs(c1.t0 - c0.t0) < 1e-6 && c1.step >= c0.step, key + ": song keeps running (same clock origin, step " + c0.step + " -> " + c1.step + ")");
  let mono = true, sum = true, maxd = 0, prev = -1, first = -1, full = -1;
  for (let s = L.s0 - 4; s <= L.s0 + L.len + 4; s++) { const w = (await zinfo(s)).w, v = w[key] || 0, t = Object.values(w).reduce((a, b) => a + b, 0);
    if (Math.abs(t - 1) > 0.01) sum = false; if (prev >= 0) { if (v < prev - 1e-3) mono = false; maxd = Math.max(maxd, v - prev); } if (v > 0 && first < 0) first = s; if (v >= 0.999 && full < 0) full = s; prev = v; }
  ok(mono && sum && maxd < 0.1 && first >= L.s0 && full >= L.s0 + L.len - 1, key + ": weights fade in monotonically, always sum to 1, max step " + maxd.toFixed(3) + " (audible from " + first + ", full at " + full + ")");
  await waitStep(L.s0 + L.len + 6); z = await zinfo();
  ok(z.layers.length === 1 && z.w[key] === 1, key + ": fade finished, old layers dropped (" + J(z.w) + ")");
  const lp = z.lp, tl = arr[key].lp; ok(Math.abs(Math.log(lp / tl)) < 0.15, key + ": music filter glided to the zone colour (" + lp + " Hz, target " + tl + ")");
}
{ const l = await log(); const zs = l.filter((e) => e.k.startsWith("zone:")).map((e) => e.k.slice(5)); ok(["parking", "pool", "under", "arcade"].every((k) => zs.includes(k)), "zone changes logged (" + zs.join(" > ") + ")"); }
// ---- 3) real cycle SHIFT: fill/riser prepared in the bar before, change lands exactly on the bar line ----
{
  await ev("G.audio.log(true)"); const nb = await ev("Math.floor(G.S.steps / 16) + 2"); await ev(`G.S.cyc.next = ${nb}`);
  const target = nb * 16; { const t0 = Date.now(); while (Date.now() - t0 < 20000 && (await clock()).steps < target + 3) await sleep(80); } // game clock (the shift fires on it)
  const l = await log(), prep = l.find((e) => e.k === "prep"), zn = l.find((e) => e.k.startsWith("zone:"));
  ok(prep && prep.v === target, "shift: fill + riser prepared for step " + target + " (" + (prep ? prep.v : "none") + ")");
  ok(zn && zn.v === target && target % 16 === 0, "shift: new arrangement starts on the bar line " + (zn ? zn.k + " @" + zn.v : "none"));
  await ev("G.S.cyc.next = 999");
}
// ---- 4) wave / underwater / boss / victory keys + rage layer on a bar line ----
{
  const kz = []; for (const k of ["under", "boss", "victory"]) { z = await ev(`JSON.stringify(G.audio.set(${J(k)}))`); kz.push(z.layers[z.layers.length - 1]); }
  ok(kz[0].k === "under" && kz[0].len === 16 && kz[1].k === "boss" && kz[1].len === 16 && kz[2].k === "victory" && kz[2].len === 32, "flood/boss fade faster (1 bar), victory 2 bars (" + J(kz) + ")");
  ok((await zinfo()).layers.length <= 4, "layer stack bounded even with rapid changes");
  await ev("G.audio.set('backrooms', undefined, true)"); await ev("G.S.manual = true; G.AUDIO.rage = true"); /* manual clock: the game loop does not reset AUDIO.rage */ const s = (await clock()).step; await waitStep(Math.ceil((s + 1) / 16) * 16 + 2);
  { const zi = await zinfo(), c = await clock(); ok(zi.rage === true, "boss enrage layer switches in on the next bar (step " + s + " -> " + c.step + ", rage " + (await ev("G.AUDIO.rage")) + "/" + zi.rage + ")"); } await ev("G.AUDIO.rage = false; G.auto()");
}
// ---- 5) loudness balance per zone (music bus RMS) and vs the SFX ----
{
  const rms = {}; await ev("G.AUDIO.intensity = 0.5");
  for (const k of KEYS) {
    await ev(`G.audio.set(${J(k)}, undefined, true)`); const s = (await clock()).step; await waitStep(s + 20);
    const v = []; const t0 = Date.now(); while (Date.now() - t0 < 3600) { const m = await ev("JSON.stringify(G.audio.meter())"); v.push(m.mRms); await sleep(40); }
    rms[k] = Math.sqrt(v.reduce((a, b) => a + b * b, 0) / v.length);
  }
  const vals = Object.values(rms), mx = Math.max(...vals), mn = Math.min(...vals);
  console.log("  music RMS per zone: " + KEYS.map((k) => k + " " + db(rms[k], rms.backrooms).toFixed(1) + "dB").join(", "));
  ok(db(mx, mn) < 7, "zone arrangements balanced: loudest vs quietest " + db(mx, mn).toFixed(1) + " dB (< 7)");
  await ev("G.audio.set('arcade', undefined, true)"); await sleep(600);
  const pk = []; for (let i = 0; i < 6; i++) { await ev("G.AUDIO.shotgun()"); for (let j = 0; j < 4; j++) { pk.push((await ev("JSON.stringify(G.audio.meter())")).peak); await sleep(30); } await sleep(250); }
  const sp = Math.max(...pk); ok(db(sp, mx) > 9, "gunfire stays on top of the loudest zone music (" + db(sp, mx).toFixed(1) + " dB over music RMS)");
}
await page.context().close();
// ---- 6) co-op: both clients blend the same arrangements at the same server steps ----
const mk = (tag) => mkPage(browser, `http://localhost:${PORT}/?test`, { width: 480, height: 270 }, tag, errs);
const H = await mk("H"), code = await uiCreate(H, "HOST"); const G2 = await mk("J"); await uiJoin(G2, "GUEST", "", code);
for (const p of [H, G2]) await p.evaluate("sessionStorage.setItem('lr_f11', '1'); G.auto()");
await pressWhen(H, "bStart"); await sleep(3500);
const dbg = (cmd, a = {}) => H.evaluate(`G.net.dbg(${J(cmd)}, ${J(a)})`);
await dbg("godall", { on: true }); await dbg("nospawn", { on: true }); await dbg("killall"); await sleep(1500);
for (const p of [H, G2]) await p.evaluate("G.audio.log(true)");
const st0 = await Promise.all([H, G2].map((p) => clock(p)));
ok(st0.every((c) => c.playing && Math.abs(c.sp - c.srv) < 1), "both clients: song position locked to the server step clock (off by " + st0.map((c) => (c.sp - c.srv).toFixed(2)).join(" / ") + " steps)");
const zk = await ev("JSON.stringify(G.audio.zone().k)", H), tgt = zk === "pool" ? 3 : 4, tkey = tgt === 4 ? "pool" : "arcade";
await dbg("zone", { ti: tgt });
const lay = []; for (const p of [H, G2]) { let L = null; for (let i = 0; i < 150; i++) { const zi = await zinfo(undefined, p); L = zi.layers[zi.layers.length - 1]; if (L.k === tkey) break; await sleep(100); } lay.push(L); }
ok(lay[0] && lay[1] && lay[0].k === tkey && lay[1].k === tkey && lay[0].s0 === lay[1].s0 && lay[0].len === lay[1].len && lay[0].s0 % 4 === 0, "co-op shift: same arrangement, same start step on host and guest (" + J(lay) + ")");
{ const l = await Promise.all([H, G2].map((p) => log(p))); const pr = l.map((x) => (x.find((e) => e.k === "prep") || {}).v); ok(pr[0] === lay[0].s0 && pr[1] === lay[0].s0, "co-op: both clients prepared the fill for that step (" + pr.join(" / ") + ")"); }
{ let same = true; for (let s = lay[0].s0 - 2; s <= lay[0].s0 + lay[0].len + 2; s += 3) { const a = (await zinfo(s, H)).w, b = (await zinfo(s, G2)).w; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (Math.abs((a[k] || 0) - (b[k] || 0)) > 1e-3) same = false; } ok(same, "co-op: identical crossfade weights on both clients at every step"); }
await waitStep(lay[0].s0 + lay[0].len + 4, H);
const st1 = await Promise.all([H, G2].map((p) => clock(p)));
ok(st1.every((c, i) => Math.abs(c.t0 - st0[i].t0) < 0.25 && c.playing), "co-op: song not restarted by the shift (t0 drift " + st1.map((c, i) => (c.t0 - st0[i].t0).toFixed(3)).join(" / ") + " s)");
await H.close(); await G2.close();
ok(errs.length === 0, "no console errors (" + errs.length + ")"); if (errs.length) console.log(errs.slice(0, 10).join("\n"));
console.log("SUMMARY " + res.filter(Boolean).length + "/" + res.length);
await browser.close(); process.exit(0);
