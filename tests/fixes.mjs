// v1.3 bug fixes: (1) shotgun pellets spread over a cone instead of one point (shared pattern: solo, co-op prediction, server),
// (2) BONE ARCHON eye lasers: less damage + a pause between lasers, still tracking and dangerous (solo + server),
// (3) parking: parked cars do not stick out of the tidal-wave flood (pixels at the car roof = water),
// (4) the laser hum stops for good when the boss dies or the player dies (solo, co-op boss death, co-op wipe, co-op downed).
import { launch, mkPage, uiCreate } from "./uilib.mjs";
import { createBot, sleep } from "./botlib.mjs";
import { createRequire } from "module";
import { PNG } from "/vercel/sandbox/node_modules/playwright-core/lib/utilsBundle.js";
const G = createRequire(import.meta.url)("../server/shared.js");
const PORT = process.env.PORT || 8099, WS = `ws://localhost:${PORT}/ws`, IB = G.IB, BL = G.BALANCE.bossLaser, SG = G.WEAPONS[1];
const res = []; const ok = (c, m) => { res.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
const ONLY = process.argv[2] ? process.argv[2].split(",") : null, on = (k) => !ONLY || ONLY.includes(k);
// ---------- (1) shotgun pattern, shared code (server + co-op client use exactly this) ----------
const stats = (dirsOf, shots) => { // angular offsets of every pellet from the aim direction
  let rs = 0, n = 0, rmax = 0, nn = 0, nnN = 0, center = 0, wide = 0;
  for (let s = 0; s < shots; s++) {
    const off = dirsOf(s); for (const [x, y] of off) { const r = Math.hypot(x, y); rs += r; n++; rmax = Math.max(rmax, r); if (r < 0.012) center++; }
    for (let i = 0; i < off.length; i++) { let b = 1e9; for (let j = 0; j < off.length; j++) if (i !== j) b = Math.min(b, Math.hypot(off[i][0] - off[j][0], off[i][1] - off[j][1])); nn += b; nnN++; }
    const xs = off.map((o) => o[0]); wide += (Math.max(...xs) - Math.min(...xs)) * 10; // pattern width at 10 m
  }
  return { mean: rs / n, max: rmax, nn: nn / nnN, center: center / n, w10: wide / shots };
};
const offsets = (yaw, pitch, d) => { const fx = -Math.sin(yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = -Math.cos(yaw) * Math.cos(pitch), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const ux = Math.sin(yaw) * Math.sin(pitch), uy = Math.cos(pitch), uz = Math.cos(yaw) * Math.sin(pitch), out = [];
  for (let k = 0; k < d.length; k += 3) { const f = d[k] * fx + d[k + 1] * fy + d[k + 2] * fz; out.push([(d[k] * rx + d[k + 2] * rz) / f, (d[k] * ux + d[k + 1] * uy + d[k + 2] * uz) / f]); } return out; };
if (on("shotgun")) {
  const D = new Float32Array(64);
  const now = stats((s) => { const n = G.pelletDirs(0.7, -0.1, 1, 0, G.shotSeed(2, s, 99), D); return offsets(0.7, -0.1, D.slice(0, n * 3)); }, 400);
  const mul = (a) => { let t = a >>> 0; return () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; };
  const old = stats((s) => { const r = mul(s * 7919 + 1), o = []; for (let k = 0; k < 10; k++) o.push([(r() + r() + r() - 1.5) * 0.8 * 0.072, (r() + r() + r() - 1.5) * 0.8 * 0.072]); return o; }, 400);
  const f = (o) => "mean " + o.mean.toFixed(3) + " rad, nearest " + o.nn.toFixed(3) + ", centre " + Math.round(o.center * 100) + "%, width@10m " + o.w10.toFixed(2) + " m";
  console.log("   v1.2 pattern: " + f(old) + "\n   v1.3 pattern: " + f(now));
  ok(now.mean > old.mean * 1.35 && now.w10 > old.w10 * 1.3 && now.w10 >= 1.0, "shotgun: pellets spread over a real cone (" + f(now) + ")");
  ok(now.nn > old.nn * 1.5 && now.center < 0.05 && now.center < old.center * 0.5, "shotgun: no clumping into one point (nearest pellet " + now.nn.toFixed(3) + " vs " + old.nn.toFixed(3) + " rad)");
  ok(now.max <= SG.spread * 1.001 && G.pelletDirs(0, 0, 0, 0, 5, D) === 1, "shotgun: every pellet inside the " + SG.spread + " rad cone; pistol unchanged (1 pellet)");
  let same = true; const A = new Float32Array(64), B = new Float32Array(64); G.pelletDirs(1, 0, 1, 0, 1234, A); G.pelletDirs(1, 0, 1, 0, 1234, B); for (let k = 0; k < 30; k++) if (A[k] !== B[k]) same = false;
  ok(same, "shotgun: pattern is deterministic per shot seed (client prediction = server)");
}
const browser = await launch(); const errs = [];
let page = await mkPage(browser, `http://localhost:${PORT}/?test`, { width: 800, height: 450 }, "sp", errs);
const ev = async (c) => { const r = await page.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
await ev("G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.3)");
if (on("shotgun")) { // solo: real shots at a wall, pellet hit points from the tracers
  const r = await ev(`(() => { G.setLevel(0); G.clear(); G.step(0.1); const L = []; for (let s = 0; s < 12; s++) { G.net.freeYaw(); const yaw = G.P.yaw, pitch = -0.05; G.P.pitch = pitch;
      G.WP.cur = 1; G.WP.next = -1; G.WP.mags[1] = 6; G.WP.cd = 0; G.WP.rel = 0; G.WP.shotHeat = 0; const n0 = G.tracers().length; G.fire(true); G.step(1 / 30); G.fire(false);
      const ex = G.P.x, ey = G.P.cy + G.P.eyeCur, ez = G.P.z, t = G.tracers().slice(-10).map((p) => { const dx = p[0] - ex, dy = p[1] - ey, dz = p[2] - ez, l = Math.hypot(dx, dy, dz); return [dx / l, dy / l, dz / l]; });
      L.push({ yaw, pitch, d: t.flat() }); G.step(0.6); } return JSON.stringify(L); })()`);
  const st = stats((s) => offsets(r[s].yaw, r[s].pitch, r[s].d), r.length);
  ok(r.every((x) => x.d.length === 30) && st.w10 >= 0.9 && st.nn > 0.012 && st.max <= SG.spread * 1.15, "solo shotgun at a wall: width@10m " + st.w10.toFixed(2) + " m, nearest pellet " + st.nn.toFixed(3) + " rad, max " + st.max.toFixed(3));
}
// ---------- (2) + (4) solo: BONE ARCHON lasers ----------
const bossOk = "!!(G.S.boss && !G.S.boss.dead && G.S.boss.hp > 0 && !['descend', 'dying'].includes(G.S.boss.state))";
const bossUp = async () => { await ev("G.S.boss = null; G.setLevel(0); G.clear(); G.boss(); G.step(2.0)"); for (let k = 0; k < 40 && !(await ev(bossOk)); k++) await ev("G.P.x = 28; G.P.z = 40; G.step(0.5)"); return ev(bossOk); };
const forceLaser = "(() => { const b = G.S.boss, o = b.laser; if (o && o.snd) o.snd.stop(); if (o && o.lt) o.lt.life = 0; b.state = 'laser'; b.st = 0; b.laser = { on: false, tx: G.P.x, ty: G.P.y + 1, tz: G.P.z, snd: null, ends: [[0, 0, 0], [0, 0, 0]] }; G.EN.length = 0; G.S.fbs.length = 0; })()";
if (on("laser") || on("sound")) {
  ok(await bossUp(), "solo: BONE ARCHON up");
  await ev("G.AUDIO.log = []; G.AUDIO.clock = () => G.S.time; G.P.x = 28; G.P.z = 40; G.S.boss.hp = G.S.boss.max");
  // damage: player standing still in the beam for 0.5 s (both eye beams hit)
  const r = await ev(`(() => { ${forceLaser}; G.god(false); G.P.hp = 100; G.P.inv = 0; G.step(0.95); const on = G.S.boss.laser && G.S.boss.laser.on, l1 = G.lasers(), h0 = G.P.hp; G.step(0.5); const h1 = G.P.hp; G.god(true); G.P.hp = 100;
    return JSON.stringify({ on, l1, d: h0 - h1 }); })()`);
  ok(r.on && r.l1 === 1, "solo: laser beam on, one laser hum playing");
  ok(r.d > 0.5 * BL.dps * 1.2 && r.d <= 0.5 * 2 * BL.dps + 0.5 && r.d < 0.5 * 2 * 42, "solo: laser still hurts (" + r.d.toFixed(1) + " HP in 0.5 s; v1.2: " + (0.5 * 2 * 42) + ")");
  await ev("G.step(3)"); ok((await ev("G.lasers()")) === 0, "solo: hum stops when the beam ends");
  // frequency: 90 s of boss fight (god mode), laser starts and gaps
  const f = await ev(`(() => { const b = G.S.boss; b.hp = b.max * 0.8; const st = []; let prev = b.state; G.ticks(90, () => { G.P.x = 28; G.P.z = 40; G.P.hp = 100; G.EN.length = Math.min(G.EN.length, 6);
      if (b.state === 'laser' && prev !== 'laser') st.push(+G.S.time.toFixed(2)); prev = b.state; }); return JSON.stringify(st); })()`);
  const gaps = f.slice(1).map((t, k) => t - f[k]), minGap = gaps.length ? Math.min(...gaps) : 0;
  ok(f.length >= 3 && minGap >= 0.9 + BL.dur + BL.cd - 0.1, "solo: lasers less often - " + f.length + " in 90 s, shortest gap " + minGap.toFixed(1) + " s (>= " + (0.9 + BL.dur + BL.cd).toFixed(1) + ")");
}
if (on("sound")) {
  // boss dies during the beam
  await ev(`(() => { const b = G.S.boss; b.hp = b.max; ${forceLaser}; G.step(1.2); })()`); const l1 = await ev("G.lasers()");
  const r = await ev(`(() => { const b = G.S.boss; b.hp = 1; G.WP.cur = 1; G.WP.mags[1] = 6; G.WP.cd = 0; G.WP.next = -1; G.WP.rel = 0; const s = b.sph[2] || b.sph[0];
      G.look(Math.atan2(-(s.x - G.P.x), -(s.z - G.P.z)), Math.atan2(s.y - (G.P.cy + G.P.eyeCur), Math.hypot(s.x - G.P.x, s.z - G.P.z))); G.fire(true); G.step(1 / 30); G.fire(false);
      const st = b.state, a = G.lasers(); G.AUDIO.log = []; let mx = 0; G.ticks(4, () => { mx = Math.max(mx, G.lasers()); }); return JSON.stringify({ st, a, mx, on: G.AUDIO.log.filter((n) => n.k === 'laserOn').length }); })()`);
  ok(l1 === 1 && (r.st === "dying" || !r.st) && r.a === 0 && r.mx === 0 && r.on === 0, "solo: boss killed mid-beam -> hum stopped at once and stays off (" + JSON.stringify(r) + ")");
  // player dies during the beam -> death screen, new run
  ok(await bossUp(), "solo: next BONE ARCHON up");
  await ev(`(() => { ${forceLaser}; G.step(1.2); })()`); const l2 = await ev("G.lasers()");
  const d = await ev(`(() => { G.god(false); G.P.inv = 0; G.P.hp = 3; G.AUDIO.log = []; let mx = 0, dead = -1; G.ticks(3, () => { if (G.P.dead && dead < 0) dead = G.lasers(); if (G.P.dead) mx = Math.max(mx, G.lasers()); });
      return JSON.stringify({ dead: G.P.dead, at: dead, mx, mode: G.S.mode, bs: G.S.boss && G.S.boss.state, on: G.AUDIO.log.filter((n) => n.k === 'laserOn').length }); })()`);
  ok(l2 === 1 && d.dead && d.at === 0 && d.mx === 0 && d.on === 0 && d.bs !== "laser", "solo: player killed by the beam -> hum stopped, boss stops lasering (" + JSON.stringify(d) + ")");
  await ev("G.auto()"); await sleep(2500); ok((await ev("G.S.mode")) === "over" && (await ev("G.lasers()")) === 0, "solo: death screen is silent (no laser hum)");
  await ev("G.start(); G.god(true); G.step(0.2)"); ok((await ev("G.lasers()")) === 0, "solo: new run without a leftover hum");
}
// ---------- (3) parking: cars under the flood ----------
if (on("parking")) {
  const shot = async () => PNG.sync.read(await page.screenshot());
  const px = (img, x, y) => { let r = 0, g = 0, b = 0, n = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = Math.round(x + dx), yy = Math.round(y + dy); if (xx < 0 || yy < 0 || xx >= img.width || yy >= img.height) continue; const i = (yy * img.width + xx) * 4; r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; n++; } return [r / n, g / n, b / n]; };
  const cd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let tried = 0, good = 0; const notes = [];
  for (let run = 0; run < 3; run++) {
    await ev("G.auto(); G.S.manual = true; G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.3); G.setLevel(1); G.clear(); G.S.banner = null; G.S.warn = null; G.step(0.1)");
    const car = await ev(`(() => { const L = G.S.L, n = L.N; for (let z = 4; z < n - 4; z++) for (let x = 4; x < n - 4; x++) { if (Math.abs(L.topH[z * n + x] - 1.45) > 0.01) continue;
        // car = connected block of 1.45 cells; centre
        let x0 = x, x1 = x, z0 = z, z1 = z; while (Math.abs(L.topH[z * n + x1 + 1] - 1.45) < 0.01 && x1 - x0 < 3) x1++; while (Math.abs(L.topH[(z1 + 1) * n + x] - 1.45) < 0.01 && z1 - z0 < 3) z1++;
        const cx = (x0 + x1 + 1) / 2, cz = (z0 + z1 + 1) / 2;
        for (const [dx, dz] of [[0, 5.5], [0, -5.5], [5.5, 0], [-5.5, 0]]) { const px = cx + dx, pz = cz + dz; let ok = true;
          for (let t = 0; t <= 1.0; t += 0.05) { const qx = px - dx * t * 0.62, qz = pz - dz * t * 0.62; for (const o of [-0.6, 0, 0.6]) if (!L.free(Math.floor(qx + (dz ? o : 0)), Math.floor(qz + (dx ? o : 0)))) ok = false; }
          if (ok) return JSON.stringify({ cx, cz, px, pz, yaw: Math.atan2(dx, dz) }); } } return "null"; })()`);
    if (!car) continue;
    const view = "G.S.trauma = 0; G.P.cy = G.P.y + 1.15; G.P.pitch = -0.42; G.renderNow();"; // camera lifted above the water: roofs seen against the surface
    const place = `G.P.x = ${car.px}; G.P.z = ${car.pz}; G.P.vx = G.P.vz = 0; G.P.yaw = ${car.yaw}; G.P.pitch = -0.22; G.WP.cur = 0; G.S.hideVM = true;`;
    const proj = `(() => { const m = G.R.vp, f = (x, y, z) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * innerWidth, (1 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5 + 0.5)) * innerHeight]; };
      const wx = ${car.cx} + (${car.px} - ${car.cx}) * 0.45, wz = ${car.cz} + (${car.pz} - ${car.cz}) * 0.45; return JSON.stringify({ roof: f(${car.cx}, 1.4, ${car.cz}), water: f(wx, G.S.floodY || 1.2, wz) }); })()`;
    await ev(place + " G.step(1 / 30); " + view); const p0 = await ev(proj); const dry = await shot(); const roofDry = px(dry, ...p0.roof);
    await ev(`G.wave(); G.S.wave.yaw = ${car.yaw}; G.S.warn = null`);
    let w = null; for (let k = 0; k < 80; k++) { await ev(place + " G.step(0.1); G.S.warn = null; G.S.banner = null"); w = await ev("JSON.stringify({ p: G.S.wave ? G.S.wave.p : 9, ph: G.S.wave ? G.S.wave.phase : 9, fl: G.S.floodY, i: G.water.info() })");
      const sc = car.cx * w.i.dx + car.cz * w.i.dz, sp = car.px * w.i.dx + car.pz * w.i.dz; if (w.ph !== 0 || w.p >= 0.98) break; if (w.i.front - Math.max(sc, sp) > 6 && w.fl < 1.6) break; }
    if (!w || w.ph !== 0 || w.p >= 0.98) { notes.push("run " + run + ": front did not settle"); continue; }
    await ev(place + " G.step(1 / 30); " + view); const p1 = await ev(proj); const wet = await shot(); tried++;
    const roofWet = px(wet, ...p1.roof), water = px(wet, ...p1.water);
    const sub = cd(roofWet, water), changed = cd(roofWet, roofDry);
    { const fs = await import("fs"); fs.mkdirSync("shots/fixes", { recursive: true }); fs.writeFileSync("shots/fixes/parking_dry" + run + ".png", PNG.sync.write(dry)); fs.writeFileSync("shots/fixes/parking_flood" + run + ".png", PNG.sync.write(wet)); }
    notes.push(`run ${run}: roof dry ${roofDry.map(Math.round)} -> flood ${roofWet.map(Math.round)}, water ${water.map(Math.round)} (d ${sub.toFixed(0)}), water y ${(+w.fl).toFixed(2)}`);
    // under water = the roof pixel turned into water colour (blue-dominant like the surface, far from the dry car paint); the surface itself varies a lot (foam, highlight)
    // under water = the roof area looks like the surrounding water surface (same brightness), not a dark slab sticking out of it
    const lum = (img, x0, y0, rx, ry) => { let n = 0, l = 0; for (let y = y0 - ry; y <= y0 + ry; y += 2) for (let x = x0 - rx; x <= x0 + rx; x += 3) { const xx = Math.round(x), yy = Math.round(y); if (xx < 0 || yy < 0 || xx >= img.width || yy >= img.height) continue; const i = (yy * img.width + xx) * 4; n++; l += 0.3 * img.data[i] + 0.59 * img.data[i + 1] + 0.11 * img.data[i + 2]; } return n ? l / n : 0; };
    const lr = lum(wet, ...p1.roof, 24, 8), lw = lum(wet, ...p1.water, 40, 10), ratio = lr / Math.max(1, lw);
    notes.push(`run ${run}: roof area brightness ${lr.toFixed(0)} vs water ${lw.toFixed(0)} (x${ratio.toFixed(2)})`);
    if (ratio > 0.6 && changed > 30) good++;
  }
  console.log("   " + notes.join("\n   "));
  ok(tried >= 2 && good === tried, "parking: after the wave front the car roofs are under the water surface (" + good + "/" + tried + " cars; shots/fixes/)");
  await ev("G.S.hideVM = false");
}
await page.close();
// ---------- co-op: shotgun on the server, laser numbers, laser hum on boss death / wipe / downed ----------
if (on("coop")) {
  page = await mkPage(browser, `http://localhost:${PORT}/?test`, { width: 800, height: 450 }, "mp", errs);
  const code = await uiCreate(page, "HUMTEST", "localhost:" + PORT); ok(!!code, "room " + code);
  const bot = await createBot(WS, "bot", { brain: "idle", keepEvents: true }); bot.send({ t: "join", code, name: "TARGET" }); await bot.wait((x) => x.room);
  bot.send({ t: "ready", on: true }); await sleep(200); await ev("G.ui.press('bReady')");
  for (let k = 0; k < 60 && !(await ev("G.net.NET.run && G.S.mode === 'play'")); k++) await sleep(200);
  await bot.wait((x) => x.w && x.me, 8000).catch(() => {}); await sleep(400);
  await ev("G.audio.log(true); G.net.dbg('nospawn', { on: true }); G.net.dbg('cycle'); G.net.dbg('killall'); G.net.dbg('god', { on: true })"); await sleep(400);
  { bot.dbg("items", { k: "shotgun" }); await sleep(300); /* the shotgun is a LEVEL SHOP buy: a fresh player owns only the pistol */ const e0 = bot.events.length; bot.extraBits = IB.W1; await sleep(400); bot.extraBits = IB.FIRE; await sleep(250); bot.extraBits = 0; await sleep(500);
    const sh = bot.events.slice(e0).find((e) => e.e === "sh" && e.p === bot.id && e.w === 1);
    if (sh) { const o = sh.o.map((v) => v / 100), d = []; for (let k = 0; k < sh.d.length; k += 3) { const x = sh.d[k] / 100 - o[0], y = sh.d[k + 1] / 100 - o[1], z = sh.d[k + 2] / 100 - o[2], l = Math.hypot(x, y, z); d.push(x / l, y / l, z / l); }
      let mx = 0, my = 0, mz = 0; for (let k = 0; k < d.length; k += 3) { mx += d[k]; my += d[k + 1]; mz += d[k + 2]; } const yaw = Math.atan2(-mx, -mz), pitch = Math.atan2(my, Math.hypot(mx, mz));
      const st = stats(() => offsets(yaw, pitch, d), 1); ok(d.length === 30 && st.w10 >= 0.6 && st.nn > 0.01, "co-op: server shotgun pellets spread (width@10m " + st.w10.toFixed(2) + " m, nearest " + st.nn.toFixed(3) + " rad)"); }
    else ok(false, "co-op: server shotgun shot event"); }
  // boss: laser damage per tick + gaps between lasers (the bot is the only one that can be hurt)
  bot.send({ t: "dbg", cmd: "boss" }); await bot.wait((x) => x.boss && x.boss[10] !== 0, 45000).catch(() => {}); ok(!!(bot.boss && bot.boss[10] !== 0), "co-op: BONE ARCHON up");
  const sc = G.coopScale(2).dmg, per = Math.round(BL.dps / 30 * sc * 10) / 10;
  { const e0 = bot.events.length, t0 = Date.now(); let mxL = 0, hum = 0;
    while (Date.now() - t0 < (process.env.FX_QUICK ? 1000 : 75000)) { await sleep(500); const l = await ev("G.lasers()"); mxL = Math.max(mxL, l); if (l) hum++; if (bot.me && bot.me[13] < 45 && !(bot.me[15] & 3)) bot.send({ t: "dbg", cmd: "hurt", a: -40 }); } // me[13] = hp, me[15] = downed|dead: keep the target standing (negative hurt = heal)
    const evs = bot.events.slice(e0), ls = evs.filter((e) => e.e === "ba" && e.a === "laser").map((e) => e.t), gaps = ls.slice(1).map((t, k) => (t - ls[k]) / 1000);
    const dm = evs.filter((e) => e.e === "dm" && e.c === 1).map((e) => e.a), lz = dm.filter((a) => Math.abs(a - per) < 0.051);
    ok(ls.length >= 3 && Math.min(...gaps) >= 0.9 + BL.dur + BL.cd - 0.15, "co-op: " + ls.length + " lasers in 75 s, shortest gap " + (gaps.length ? Math.min(...gaps).toFixed(1) : "-") + " s (>= " + (0.9 + BL.dur + BL.cd).toFixed(1) + ")");
    ok(lz.length >= 5 && dm.every((a) => a <= per + 0.051), "co-op: laser damage " + per + " HP/tick (" + (per * 30).toFixed(0) + " dps at 2 players; v1.2 " + (42 * sc).toFixed(0) + "), " + lz.length + " ticks hit the bot");
    ok(mxL === 1 && hum > 0, "co-op: browser plays one laser hum while a beam is on"); }
  // wait for a beam, then the whole team goes down -> defeat screen must be silent
  const waitBeam = async (ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await ev("G.lasers()")) === 1) return true; await sleep(100); } return false; };
  { ok(await waitBeam(), "co-op: beam on (wipe case)"); const diag = async (w) => console.log("   " + w + ": bot " + JSON.stringify({ me: bot.me, ws: bot.ws && bot.ws.readyState, defeat: !!bot.defeat }) + " browser " + JSON.stringify(await ev("JSON.stringify(G.net.info())")));
    await ev("G.net.dbg('downall')"); await bot.wait((x) => x.defeat, 8000).catch(() => {});
    for (let k = 0; k < 30 && !(await ev("!!G.net.CR.defeat")); k++) await sleep(100); // the browser got the defeat too
    if (!bot.defeat) await diag("no defeat");
    let mx = 0, dg = []; for (let k = 0; k < 25; k++) { await sleep(200); const l = await ev("G.lasers()"); mx = Math.max(mx, l); if (l) dg.push(await ev("JSON.stringify({ k: " + k + ", def: !!G.net.CR.defeat, m: G.S.mode, bs: G.S.boss && G.S.boss.state, bl: !!(G.S.boss && G.S.boss.laser), snd: !!G.net.CR.laserSnd, dead: !!(G.S.boss && G.S.boss.dead) })")); }
    ok(!!bot.defeat && mx === 0, "co-op wipe: laser hum gone on the defeat screen (defeat " + !!bot.defeat + ", max " + mx + " over 5 s" + (dg.length ? " " + JSON.stringify(dg.slice(0, 3)) : "") + ")");
    bot.send({ t: "nx" }); await ev("G.net.send({ t: 'nx' })"); await bot.wait((x) => !x.defeat, 15000).catch(() => {}); await sleep(1500); }
  // only the browser player goes down during a beam: the beam may finish on the others, then the hum must end
  { await ev("G.net.dbg('god', { on: false })"); bot.send({ t: "dbg", cmd: "god", on: true }); bot.send({ t: "dbg", cmd: "boss" }); await bot.wait((x) => x.boss && x.boss[10] !== 0 && x.boss[10] !== 6, 45000).catch(() => {});
    ok(await waitBeam(60000), "co-op: beam on (downed case)"); await ev("G.net.dbg('down')"); await sleep(300); const t0 = Date.now(); let off = false;
    while (Date.now() - t0 < (BL.durEnr + 1.5) * 1000) { if ((await ev("G.lasers()")) === 0) { off = true; break; } await sleep(100); }
    ok((await ev("G.net.info().downed")) && off, "co-op: player downed during a beam -> hum ends with the beam (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)"); }
  // boss dies during the beam: hum stops at once, the delayed interpolation must not restart it
  { bot.send({ t: "dbg", cmd: "godall", on: true }); await sleep(300);
    bot.think = function () { const mb = this.boss, p = this.pos(); if (!mb || !p) return [0, 0, 0]; const bx = mb[0] / 100, by = mb[1] / 100 + 5.5, bz = mb[2] / 100;
      return [this.extraBits, Math.atan2(-(bx - p.x), -(bz - p.z)), Math.max(-1.5, Math.min(1.5, Math.atan2(by - (p.y + 1.62), Math.hypot(bx - p.x, bz - p.z))))]; };
    bot.extraBits = IB.W0; await sleep(300); bot.extraBits = 0;
    ok(await waitBeam(60000), "co-op: beam on (boss death case)"); const e0 = bot.events.length; bot.send({ t: "dbg", cmd: "bosshp", f: 0.0001 }); await ev("G.AUDIO.log = []");
    for (let k = 0; k < 30 && !bot.events.slice(e0).some((e) => e.e === "bd"); k++) { bot.extraBits = IB.FIRE; await sleep(80); bot.extraBits = 0; await sleep(70); }
    const bd = bot.events.slice(e0).some((e) => e.e === "bd"); await sleep(150); let mx = 0; for (let k = 0; k < 25; k++) { await sleep(200); mx = Math.max(mx, await ev("G.lasers()")); }
    const ons = (await ev("JSON.stringify(G.AUDIO.log.map((n) => n.k))")).filter((k) => k === "laserOn").length;
    ok(bd && mx === 0 && ons === 0, "co-op: boss killed mid-beam -> hum off and never restarted (max " + mx + ", restarts " + ons + ")"); }
  bot.close(); await page.close();
}
ok(errs.length === 0, "no console errors (" + errs.length + ")"); if (errs.length) console.log(errs.slice(0, 15).join("\n"));
console.log("SUMMARY " + res.filter((r) => r[0]).length + "/" + res.length);
await browser.close(); process.exit(0);
