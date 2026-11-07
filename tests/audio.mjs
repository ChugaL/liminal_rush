// Sound: quieter music (slider kept), LOST TAPE cue (hum + faster/higher beeps, stereo pan, not pumped by gunfire),
// VCR pickup clunk, tape-stop/PLAY in sync with the visible freeze (solo + co-op render clock, every client), music duck,
// the two new sounds (low-HP alarm with hysteresis, atmospheric stingers) with their own volume settings, limiter (no clipping).
import { sleep } from "./botlib.mjs";
import { launch, mkPage, uiCreate, uiJoin, pressWhen } from "./uilib.mjs";
const PORT = process.env.PORT || 8099;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const browser = await launch(["--autoplay-policy=no-user-gesture-required"]); const errs = [];
const page = await mkPage(browser, "file:///data/liminal_rush/index.html?test", { width: 480, height: 270 }, "sp", errs); // small viewport: headless software GL is slow, game time is clamped to 50 ms / frame
const ev = async (c, p = page) => { const r = await p.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
const log = async (p = page) => ev("JSON.stringify(G.audio.get())", p);
const meterAvg = async (ms, key, p = page) => { const v = []; const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = await ev("JSON.stringify(G.audio.meter())", p); v.push(m[key]); await sleep(50); } return { avg: v.reduce((a, b) => a + b, 0) / v.length, max: Math.max(...v) }; };
const frames = (n = 2, p = page) => p.evaluate(`new Promise((r) => { let k = ${n}; const f = () => (--k <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
const key = async (k, p = page) => { await p.keyboard.press(k); await frames(3, p); };
const db = (a, b) => (20 * Math.log10(a / b)).toFixed(1);
// --- settings: new sliders present, music slider still drives the music bus ---
await page.bringToFront(); await page.keyboard.press("ArrowDown"); // user gesture -> AudioContext
await ev("G.ui.go('settings')"); await sleep(400);
const ids = await ev("JSON.stringify(G.ui.items().map((i) => i.id))"); ok(["sMus", "sSfx", "sAlm", "sSting"].every((k) => ids.includes(k)), "settings: МУЗЫКА / ЗВУКИ / ТРЕВОГА НИЗКОГО HP / АТМОСФЕРНЫЕ СТИНГЕРЫ sliders");
await ev("G.ui.UI.focus = 'sMus'"); await key("ArrowLeft");
const v1 = await ev("JSON.stringify(G.audio.vols())"); ok(Math.abs(v1.music - 0.55) < 1e-6 && Math.abs(JSON.parse(await page.evaluate("localStorage.getItem('lr_settings')")).music - 0.55) < 1e-6, "music slider works + saved (0.60 -> " + v1.music + ")");
await ev("G.ui.UI.focus = 'sAlm'"); await key("ArrowLeft"); await ev("G.ui.UI.focus = 'sSting'"); await key("ArrowRight");
const v2 = await ev("JSON.stringify(G.audio.vols())"); ok(Math.abs(v2.alarm - 0.55) < 1e-6 && Math.abs(v2.sting - 0.75) < 1e-6, "alarm / stinger sliders -> AUDIO (" + v2.alarm + ", " + v2.sting + ")");
await ev("G.ui.UI.focus = 'sMus'"); await key("ArrowRight"); await ev("G.ui.UI.focus = 'sAlm'"); await key("ArrowRight"); await ev("G.ui.UI.focus = 'sSting'"); await key("ArrowLeft");
{ const v3 = await ev("JSON.stringify(G.audio.vols())"); ok(Math.abs(v3.music - 0.6) < 1e-6 && Math.abs(v3.alarm - 0.6) < 1e-6 && Math.abs(v3.sting - 0.7) < 1e-6, "sliders back to defaults (0.60 / 0.60 / 0.70)"); }
await ev("G.ui.go('main')"); await sleep(200);
// --- solo run ---
await ev("G.audio.log(true); G.start(); G.god(true); G.noSpawn(true); G.clear(); G.auto(); G.S.cyc.next = 999; G.S.cyc.waveAt = 99; G.S.cyc.bossAt = 99; G.P.regenT = 999; G.tape.TAPE.at = -1"); await sleep(2500);
ok((await ev("G.AUDIO.ctx.state")) === "running", "AudioContext running");
// 1) music level: new default vs the old mix (0.70 x 0.55 on the music bus)
const mNew = await meterAvg(2500, "mRms"); await ev("G.AUDIO.music.gain.value = 0.7 * 0.55"); const mOld = await meterAvg(2500, "mRms"); await ev("G.AUDIO.setVolumes(0.6, 0.85, 0.6, 0.7)");
ok(mNew.avg > 0.002 && mNew.avg < mOld.avg * 0.7, "music quieter: RMS " + mNew.avg.toFixed(4) + " vs old " + mOld.avg.toFixed(4) + " (" + db(mNew.avg, mOld.avg) + " dB)");
// music 0 also mutes the zone ambience (lamp hum / fridge / underwater loop), nothing musical is left behind
await ev("G.AUDIO.setVolumes(0, 0.85, 0.6, 0.7); G.AUDIO.setAmbience('hum')"); await sleep(1600);
const bg0 = await meterAvg(1200, "rms"); ok(bg0.max < 0.003, "music volume 0 -> background ambience silent too (RMS max " + bg0.max.toExponential(1) + ")");
await ev("G.AUDIO.setVolumes(0.6, 0.85, 0.6, 0.7)");
// 2) tape tracking cue: hum + beeps; nearer = faster + higher; panned
const beeps = async (n, ms) => { const t0 = Date.now(); let b = []; while (Date.now() - t0 < ms) { b = (await log()).filter((e) => e.k === "beep"); if (b.length >= n) break; await sleep(150); } return b; };
const ivg = (b) => (b.length > 1 ? ((b[b.length - 1].g - b[0].g) * 1000) / (b.length - 1) : 9999); // game-time interval (ms)
const iv = (b) => (b.length > 1 ? (b[b.length - 1].t - b[0].t) / (b.length - 1) : 9999);
await ev("G.tape.TAPE.on = false; G.AUDIO.tapeTrack(false); G.audio.log(true); G.P.yaw = 0; G.tape.spawn(15)"); await frames(3);
const lf = await log(); ok(lf.some((e) => e.k === "trackOn") && (await ev("G.audio.vols().trk")), "tracking hum starts with the cassette");
const far = await beeps(4, 15000);
await ev("G.P.z = G.tape.TAPE.z + 2.6; G.P.x = G.tape.TAPE.x"); await frames(3); await ev("G.audio.log(true)");
const near = await beeps(8, 15000);
ok(ivg(near) < ivg(far) * 0.4 && near[0].v > far[0].v + 0.3, "beeps faster + higher near (game time): every " + ivg(far).toFixed(0) + " ms at sig " + far[0].v + " -> every " + ivg(near).toFixed(0) + " ms at sig " + near[0].v);
const hum = await ev("JSON.stringify({ f: G.AUDIO.trk.a.frequency.value, g: G.AUDIO.trk.g.gain.value })"); ok(hum.f > 300 && hum.g > 0.1, "hum pitch/level rise near (" + hum.f.toFixed(0) + " Hz, gain " + hum.g.toFixed(3) + ")");
await ev("G.tape.TAPE.x = G.P.x + 7; G.tape.TAPE.z = G.P.z"); await sleep(600); const pr = await ev("G.AUDIO.trk.pan.pan.value");
await ev("G.tape.TAPE.x = G.P.x - 7"); await sleep(600); const pl = await ev("G.AUDIO.trk.pan.pan.value"); ok(pr > 0.5 && pl < -0.5, "stereo pan follows the cassette (right " + pr.toFixed(2) + ", left " + pl.toFixed(2) + ")");
// not lost under gunfire: the cue bus sits after the main compressor
const c0 = await meterAvg(1500, "cRms"); await ev("G.fire(true)"); const c1 = await meterAvg(1500, "cRms"); const o1 = await meterAvg(10, "peak"); await ev("G.fire(false)");
ok(c1.avg > c0.avg * 0.8, "cue not pumped by gunfire (cue RMS " + c0.avg.toFixed(4) + " -> " + c1.avg.toFixed(4) + " while firing)");
// 3) pickup: VCR clunk, then tape-stop + duck exactly when the freeze becomes visible
await ev("G.tape.TAPE.x = G.P.x; G.tape.TAPE.z = G.P.z - 6; G.audio.log(true)"); await sleep(300);
await ev(`(() => { const R = window.__rec = []; const f = () => { R.push([performance.now(), G.tape.info().frz]); if (R.length < 2000) requestAnimationFrame(f); }; requestAnimationFrame(f); })()`);
await ev("G.tape.grab()"); await sleep(700);
const g1 = await log(), gk = g1.map((e) => e.k); ok(gk.includes("grab") && gk.includes("stop") && gk.indexOf("grab") <= gk.indexOf("stop") && gk.includes("trackOff"), "pickup: grab clunk -> tape-stop, hum off (" + gk.filter((k) => k !== "beep").join(",") + ")");
const mt = await ev("JSON.stringify(G.audio.meter())"); ok(mt.duck < 0.4 && mt.lp < 1500, "music ducked + muffled during the freeze (duck " + mt.duck.toFixed(2) + ", lp " + mt.lp.toFixed(0) + " Hz)");
for (let i = 0; i < 400 && (await ev("G.tape.info().frz")) > 0; i++) await sleep(100); await frames(4);
{ const L2 = await log(), R = await ev("JSON.stringify(window.__rec)"), st = L2.find((e) => e.k === "stop"), pl2 = L2.find((e) => e.k === "play");
  const fOn = R.find((r) => r[1] > 0), fOff = R.find((r, i) => i > 0 && R[i - 1][1] > 0 && r[1] === 0);
  ok(st && fOn && Math.abs(st.t - fOn[0]) < 25, "tape-stop on the first frozen frame (Δ " + (st && fOn ? (st.t - fOn[0]).toFixed(0) : "?") + " ms)");
  ok(pl2 && fOff && Math.abs(pl2.t - fOff[0]) < 25, "PLAY on the first unfrozen frame (Δ " + (pl2 && fOff ? (pl2.t - fOff[0]).toFixed(0) : "?") + " ms)"); }
await sleep(1500); ok((await ev("G.audio.meter().duck")) > 0.85, "music back after PLAY");
// 4) low-HP alarm: on < 25, stays on until > 30, faster when lower; own volume
await ev("G.audio.log(true); G.P.hp = 20; G.P.regenT = 999"); await sleep(3200); let al = (await log()).filter((e) => e.k === "alarm");
const fr = await ev("new Promise((r) => { const T = []; const f = (t) => { T.push(t); if (T.length < 12) requestAnimationFrame(f); else r((T[11] - T[0]) / 11); }; requestAnimationFrame(f); })");
const iv20 = iv(al); ok(al.length >= 2 && Math.abs(iv20 - 903) < fr + 60, "alarm at 20 HP: " + al.length + " beats, every " + iv20.toFixed(0) + " ms (expected 903 ms, frame " + fr.toFixed(0) + " ms)");
const aOn = await meterAvg(1500, "aRms"); ok(aOn.max > 0.003, "alarm audible on its bus (RMS max " + aOn.max.toFixed(4) + ")");
await ev("G.audio.log(true); G.P.hp = 28; G.P.regenT = 999"); await sleep(2000); ok((await log()).some((e) => e.k === "alarm"), "hysteresis: still on at 28 HP");
await ev("G.P.hp = 35; G.P.regenT = 999"); await sleep(300); await ev("G.audio.log(true)"); await sleep(2000); ok(!(await log()).some((e) => e.k === "alarm"), "off above 30 HP");
await ev("G.P.hp = 28; G.P.regenT = 999"); await sleep(1500); ok(!(await log()).some((e) => e.k === "alarm"), "hysteresis: stays off at 28 HP");
await ev("G.audio.log(true); G.P.hp = 8; G.P.regenT = 999"); await sleep(3000); al = (await log()).filter((e) => e.k === "alarm"); ok(al.length >= 3 && iv(al) < iv20 - 100, "faster at 8 HP: every " + iv(al).toFixed(0) + " ms (expected 691 ms)");
await ev("G.AUDIO.setVolumes(0.6, 0.85, 0, 0.7)"); await sleep(250); const aOff = await meterAvg(2000, "aRms"); ok(aOff.max < 1e-4, "alarm volume 0 -> silent (" + aOff.max.toExponential(1) + ")");
await ev("G.AUDIO.setVolumes(0.6, 0.85, 0.6, 0.7); G.P.hp = 100"); await sleep(500);
// 5) stingers: zone SHIFT -> subtle, tidal wave -> danger; own volume
await ev("G.audio.log(true); G.S.cyc.next = 0"); await sleep(600); const s1 = await meterAvg(900, "sRms");
ok((await log()).some((e) => e.k === "sting:shift") && s1.max > 0.002, "SHIFT stinger (RMS max " + s1.max.toFixed(4) + ")");
await ev("G.S.cyc.next = 999; G.audio.log(true); G.wave()"); await sleep(300); const s2 = await meterAvg(900, "sRms");
ok((await log()).some((e) => e.k === "sting:danger") && s2.max > s1.max, "danger stinger on the tidal wave, stronger than SHIFT (" + s2.max.toFixed(4) + ")");
await ev("G.AUDIO.setVolumes(0.6, 0.85, 0.6, 0)"); await sleep(250); await ev("G.audio.sting('danger')"); const s3 = await meterAvg(900, "sRms"); ok(s3.max < 1e-4, "stinger volume 0 -> silent");
await ev("G.AUDIO.setVolumes(0.6, 0.85, 0.6, 0.7)");
// 6) stress: gunfire + explosions + crash + stinger + alarm + tape cue at once -> limiter keeps the output below full scale
await ev("G.P.hp = 6; G.P.regenT = 999; G.tape.spawn(3); G.fire(true); for (let i = 0; i < 4; i++) G.AUDIO.explode(G.P.x + i, G.P.z, 1); G.AUDIO.crash(1.3); G.audio.sting('danger')");
const pk = await meterAvg(2500, "peak"); await ev("G.fire(false); G.P.hp = 100"); ok(pk.max < 1.0, "no clipping under the heaviest mix (peak " + pk.max.toFixed(3) + ")");
await page.screenshot({ path: "/data/liminal_rush/shots/ui/audio_sp.png" });
await page.context().close();
// --- co-op: both clients hear the cue / pickup, and tape-stop / PLAY match the visibly frozen enemies (render clock CR.rt) ---
const mk = (tag) => mkPage(browser, `http://localhost:${PORT}/?test`, { width: 480, height: 270 }, tag, errs);
const H = await mk("H"), code = await uiCreate(H, "HOST"); const J = await mk("J"); await uiJoin(J, "GUEST", "", code);
for (const p of [H, J]) await p.evaluate("sessionStorage.setItem('lr_f11', '1')");
await H.evaluate("G.auto()"); await pressWhen(H, "bStart"); await sleep(3500);
const dbg = (cmd, a = {}) => H.evaluate(`G.net.dbg(${JSON.stringify(cmd)}, ${JSON.stringify(a)})`);
await dbg("godall", { on: true }); await dbg("cycle"); await dbg("hold"); await dbg("nospawn", { on: true }); await sleep(2500); // hold: no zone change clears the cassette
for (let i = 0; i < 60 && (await H.evaluate("G.net.info().pend")) >= 0; i++) await sleep(150); await dbg("spawn", { n: 5, d: 9 }); await sleep(2000);
const humOn = {}; for (const [n, p] of [["host", H], ["guest", J]]) humOn[n] = await p.evaluate("G.audio.log(true) && !!G.AUDIO.trk"); // a zone cassette may already hum
await dbg("tape", { d: 5 });
for (const [n, p] of [["host", H], ["guest", J]]) { for (let i = 0; i < 80 && (await log(p)).filter((e) => e.k === "beep").length < 2; i++) await sleep(150); const l = await log(p); ok((humOn[n] || l.some((e) => e.k === "trackOn")) && l.filter((e) => e.k === "beep").length >= 2, n + " hears the tracking cue (" + l.filter((e) => e.k === "beep").length + " beeps" + (l.some((e) => e.k === "trackOn") ? "" : "; no trackOn: " + [...new Set(l.map((e) => e.k))].join(",")) + ")"); }
const RECM = `(() => { const R = window.__rec = []; let prev = new Map(); const f = () => { const cur = new Map(); let mv = 0, n = 0; for (const e of G.EN) { if (!(e.state > 0)) continue; const k = e.nid !== undefined ? e.nid : e.id; cur.set(k, [e.x, e.z]); const q = prev.get(k); if (q) { mv = Math.max(mv, Math.hypot(e.x - q[0], e.z - q[1])); n++; } }
  prev = cur; R.push([performance.now(), +mv.toFixed(4), n, G.audio.vols().was ? 1 : 0, G.net.CR.dly]); if (R.length < 3000) requestAnimationFrame(f); }; requestAnimationFrame(f); })()`;
for (const p of [H, J]) await p.evaluate(RECM);
await dbg("spawn", { n: 4, d: 14 }); await sleep(600); // fresh enemies still walking in when the cassette is grabbed, so the resume is visible
await dbg("tape", { d: 0, grab: 1 }); await sleep(1500); // v1.4: no auto pickup - grab:1 = the host pressed E on it
for (let i = 0; i < 400 && ((await H.evaluate("G.tape.info().frz")) > 0 || (await J.evaluate("G.tape.info().frz")) > 0); i++) await sleep(100); await sleep(1200);
for (const [n, p] of [["host", H], ["guest", J]]) {
  const l = await log(p), R = await ev("JSON.stringify(window.__rec)", p), g = l.find((e) => e.k === "grab"), st = l.find((e) => e.k === "stop"), pl = l.find((e) => e.k === "play");
  ok(!!g && !!st && !!pl, n + ": grab clunk + tape-stop + PLAY heard (" + l.filter((e) => e.k !== "beep").map((e) => e.k).join(",") + ")");
  if (!g || !st || !pl) continue;
  // first frame after the grab where every enemy stopped (and stays stopped), and first frame where they move again
  const fi = R.findIndex((r, i) => r[0] >= g.t - 400 && r[2] > 0 && r[1] < 0.002 && R.slice(i, i + 4).every((q) => q[1] < 0.002)); const fv = fi >= 0 ? R[fi] : null;
  const ri = fi >= 0 ? R.findIndex((r, i) => i > fi + 4 && r[1] > 0.01) : -1, rv = ri >= 0 ? R[ri] : null;
  const fr = R.length > 2 ? (R[R.length - 1][0] - R[0][0]) / (R.length - 1) : 50, dly = R.length ? R[R.length - 1][4] : 0;
  ok(fv && Math.abs(st.t - fv[0]) <= fr + 12, n + ": tape-stop on the frame the enemies visibly freeze (Δ " + (fv ? (st.t - fv[0]).toFixed(0) : "?") + " ms, frame " + fr.toFixed(0) + " ms; pickup→stop " + (st.t - g.t).toFixed(0) + " ms, playout delay " + Math.round(dly) + " ms)");
  ok(rv && Math.abs(pl.t - rv[0]) <= fr + 12, n + ": PLAY on the frame the enemies visibly move again (Δ " + (rv ? (pl.t - rv[0]).toFixed(0) : "?") + " ms)");
}
ok(errs.length === 0, "no console errors " + errs.slice(0, 3).join(" | "));
await browser.close(); process.exit();
