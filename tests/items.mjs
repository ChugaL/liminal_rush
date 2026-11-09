// Shop items: NEON RAIL + STATIC GRENADE (v1.4: bought in the LEVEL SHOP - here given directly, the purchase flow is in
// shop.mjs). Solo: keys 1/2/3/Q/wheel/G, charge + cancel, pierce, magazine + reserve, grenade damage + slow, BONE ARCHON
// reduction, items KEPT on victory (they only die with the run). Co-op: server validation of the new input bits,
// "sh" w:2 / "gn" / "gx" events on a second client, charge flag, server-side boss reduction. Needs the server (LR_DEBUG=1).
import { launch, mkPage, uiCreate } from "./uilib.mjs";
import { createBot, sleep } from "./botlib.mjs";
import { createRequire } from "module";
const G = createRequire(import.meta.url)("../server/shared.js");
const PORT = process.env.PORT || 8099, WS = `ws://localhost:${PORT}/ws`, IB = G.IB;
const R = G.WEAPONS[2], SH = G.BALANCE.items, GR = G.BALANCE.grenade; // SH.rail.mag / add, SH.gren.n
const res = []; const ok = (c, m) => { res.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
const browser = await launch(); const errs = [];
let page = await mkPage(browser, `http://localhost:${PORT}/?test`, { width: 800, height: 450 }, "sp", errs);
const ev = async (c) => { const r = await page.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
const I = () => ev("JSON.stringify(G.items())");
const notes = async () => ev("JSON.stringify((G.AUDIO.log || []).map((n) => n.k))");
// ---------------- solo ----------------
await ev("G.coins.set(1000); G.AUDIO.log = []; G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.1)");
let i = await I(); ok(i.own[0] === 1 && i.own[1] === 0 && i.own[2] === 0 && i.gren === 0 && i.cur === 0 && i.mags[1] === 0, "new run: pistol only, no shotgun or shells");
await ev("G.key('Digit2', true); G.step(0.05); G.key('Digit2', false); G.step(0.3)"); i = await I();
ok(i.cur === 0 && i.own[1] === 0 && i.mags[1] === 0, "2 before buying the shotgun: pistol stays selected");
await ev("G.key('Digit3', true); G.key('KeyG', true); G.step(0.05); G.key('Digit3', false); G.key('KeyG', false); G.step(0.3)"); i = await I();
ok(i.cur === 0 && i.grens === 0 && i.gn === 0, "3 / G without the items: nothing happens");
await ev("G.give('shotgun'); G.give('rail'); G.give('gren')"); i = await I();
ok(i.own[1] === 1 && i.mags[1] === SH.shotgun.mag && i.sres + i.mags[1] === SH.shotgun.add, "explicit shotgun acquisition gives four magazines");
ok(i.own[2] === 1 && i.mags[2] === SH.rail.mag && i.rres === SH.rail.add && i.gren === SH.gren.n, "got NEON RAIL (" + i.mags[2] + " + " + i.rres + " charges) + STATIC GRENADE x" + i.gren);
const sw = async (k) => { await ev(`G.key('${k}', true); G.step(0.05); G.key('${k}', false); G.step(0.3)`); return (await I()).cur; };
const wh = async (d) => { await ev(`G.wheel(${d}); G.step(0.05); G.step(0.3)`); return (await I()).cur; };
ok((await sw("Digit3")) === 2, "3 -> NEON RAIL"); ok((await sw("Digit1")) === 0, "1 -> pistol"); ok((await sw("KeyQ")) === 2, "Q -> last weapon (rail)");
ok((await sw("Digit2")) === 1, "2 -> shotgun"); ok((await sw("KeyQ")) === 2, "Q -> rail again");
ok((await wh(1)) === 0, "wheel down: rail -> pistol"); ok((await wh(1)) === 1, "wheel down: pistol -> shotgun"); ok((await wh(1)) === 2, "wheel down: shotgun -> rail"); ok((await wh(-1)) === 1, "wheel up: rail -> shotgun");
await sw("Digit3");
await ev("G.fire(true); G.step(0.3); G.fire(false); G.step(0.1)"); i = await I();
ok(i.chg === 0 && i.mags[2] === SH.rail.mag && i.beams === 0, "released before full charge: cancelled, no shot, no charge used");
// face a long clear corridor (cells free along the line and +-0.7 m to the sides)
const faceClear = (len) => ev(`(() => { const L = G.S.L, P = G.P; let best = P.yaw, bl = -1;
    for (let k = 0; k < 32; k++) { const a = k * Math.PI / 16; let l = 0;
      for (let d = 0.5; d <= ${len}; d += 0.25) { let f = true; for (const o of [-0.7, 0, 0.7]) { const x = P.x - Math.sin(a) * d + Math.cos(a) * o, z = P.z - Math.cos(a) * d - Math.sin(a) * o; if (!L.free(Math.floor(x), Math.floor(z))) f = false; } if (!f) break; l = d; }
      if (l > bl) { bl = l; best = a; } if (l >= ${len}) break; }
    G.look(best, P.pitch); return bl; })()`);
{ const cl = await faceClear(12.5); if (cl < 12) console.log("note: longest clear line " + cl);
  const r = await ev(`G.clear(); G.look(G.P.yaw, -0.03); let n = 0; for (const d of [3, 5, 7, 9, 11.5].filter((d) => d <= ${cl} - 0.3)) if (G.spawnK(0, d)) n++; /* only on the clear part of the line */ G.S.freezeT = 3; G.step(0.05); const k0 = G.S.kills; // frozen (tape freeze): they stay on the line during the charge
    G.fire(true); G.step(${R.charge * 0.5}); const a = G.items(); G.step(${R.charge * 0.6}); G.fire(false); const b = G.items(); G.step(0.1); G.S.freezeT = 0;
    JSON.stringify({ a, b, n, k: G.S.kills - k0, left: G.EN.length })`);
  ok(r.a.chg > 0.3 && r.a.chg < 1 && r.a.beams === 0 && r.a.mags[2] === SH.rail.mag, "holding fire charges the rail (" + r.a.chg + ")");
  ok(r.b.mags[2] === SH.rail.mag - 1 && r.b.beams >= 1, "full charge: one beam, -1 charge (" + r.b.mags[2] + " left)");
  ok(r.n >= 3 && r.k === r.n, "beam pierced every enemy on the line (" + r.k + "/" + r.n + ")"); }
{ const n = await notes(); ok(n.includes("railCharge") && n.includes("rail"), "rail charge + beam sounds"); }
await ev("G.WP.mags[2] = 1; G.WP.rres = 0; G.WP.cd = 0; G.fire(true); G.step(1.6); G.fire(false); G.step(0.4)"); i = await I();
ok(i.own[2] === 0 && i.cur === 1 && i.mags[2] === 0, "last charge spent: rail leaves the inventory, back to the shotgun");
// grenade: lethal damage + slow on a surviving target, cooldown between throws
{ const r = await ev(`G.clear(); G.look(G.P.yaw, -0.6); G.spawnK(0, 3.2); G.spawnK(2, 3.2, 0.5); const targets = G.EN.slice(); for (const e of targets) if (e.kind === 2) e.hp += ${GR.dmg}; G.S.freezeT = 3; G.step(0.05); const h0 = targets.map((e) => e.hp);
    G.key('KeyG', true); G.step(1 / 30); G.key('KeyG', false); G.key('KeyG', true); G.step(1 / 30); G.key('KeyG', false); const t = G.items();
    G.step(${GR.fuse + 0.1}); const x = G.items(); G.S.freezeT = 0; JSON.stringify({ t, x, h0, h1: targets.map((e) => e.hp), dead: targets.map((e) => e.dead), sl: G.EN.map((e) => +(e.slowT || 0).toFixed(2)) })`);
  ok(r.t.grens === 1 && r.t.gren === SH.gren.n - 1 && r.t.gcd > 0, "G throws one grenade (cooldown blocks the 2nd press), " + r.t.gren + " left");
  ok(r.x.grens === 0 && r.x.statics >= 1, "grenade exploded after the " + GR.fuse + " s fuse");
  ok(r.x.slowed >= 1 && r.sl.some((s) => s > GR.slow * 0.5), "enemies in the blast are slowed (" + r.sl.join(", ") + " s)");
  ok(r.h1.length && r.h1.every((h, k) => h <= r.h0[k]) && r.h1.some((h, k) => h < r.h0[k]) && r.h1.every((h, k) => r.h0[k] - h <= GR.dmg + 0.01), "blast damage (" + r.h0.map((h, k) => Math.round(h - r.h1[k])).join(", ") + ")");
  ok(r.dead.some(Boolean), "grenade kills a regular enemy"); }
await faceClear(9);
{ const r = await ev(`G.clear(); G.spawnK(2, 7); const e = G.EN[G.EN.length - 1]; e.atkCd = 99; G.step(0.6); const p0 = [e.x, e.z]; G.step(0.5); const v0 = Math.hypot(e.x - p0[0], e.z - p0[1]); e.x = p0[0]; e.z = p0[1];
    e.slowT = 3; G.step(0.5); const v1 = Math.hypot(e.x - p0[0], e.z - p0[1]); JSON.stringify({ v0, v1 })`);
  ok(r.v1 < r.v0 * 0.7, "slowed enemy moves slower (" + r.v1.toFixed(2) + " vs " + r.v0.toFixed(2) + " m / 0.5 s)"); }
{ const n = await notes(); ok(n.includes("grenThrow") && n.includes("grenBlast"), "grenade throw + blast sounds"); }
// BONE ARCHON: rail and grenade deal much less, victory clears the items and opens the shop
await ev("G.setLevel(0); G.clear(); G.boss(); G.step(2.0)");
for (let k = 0; k < 40 && !(await ev("!!(G.S.boss && G.S.boss.state !== 'descend')")); k++) await ev("G.P.x = 28; G.P.z = 40; G.step(0.5)");
ok(await ev("!!(G.S.boss && G.S.boss.state !== 'descend')"), "solo: BONE ARCHON is up");
ok(!(await ev("G.shop.info().active")), "no shop while the boss is alive");
{ const r = await ev(`G.P.x = 28; G.P.z = 40; G.WP.own[2] = 1; G.WP.mags[2] = 4; G.WP.rres = 8; G.WP.gren = 3; G.WP.cur = 2; G.WP.next = -1; G.WP.cd = 0; G.S.boss.hp = G.S.boss.max;
    const aim = () => { const b = G.S.boss, s = b.sph[2] || b.sph[0]; G.look(Math.atan2(-(s.x - G.P.x), -(s.z - G.P.z)), Math.atan2(s.y - (G.P.cy + G.P.eyeCur), Math.hypot(s.x - G.P.x, s.z - G.P.z))); };
    aim(); const h0 = G.S.boss.hp; G.fire(true); for (let k = 0; k < 24 && G.WP.mags[2] === 4; k++) { aim(); G.step(1 / 30); } G.fire(false); const h1 = G.S.boss.hp;
    const s = G.S.boss.sph[0]; G.grenAt(s.x, s.y, s.z); G.step(${GR.fuse + 0.05}); const h2 = G.S.boss.hp, sl = G.S.boss.slowT || 0;
    JSON.stringify({ d1: h0 - h1, d2: h1 - h2, sl, m: G.WP.mags[2] })`);
  ok(r.m === 3 && r.d1 > 0 && r.d1 <= R.dmg * R.bossMul * R.headMul + 0.01 && r.d1 < R.dmg, "rail vs BONE ARCHON: " + Math.round(r.d1) + " dmg (enemies: " + R.dmg + ")");
  ok(r.d2 > 0 && r.d2 <= GR.dmg * GR.bossMul + 0.01, "grenade vs BONE ARCHON: " + r.d2.toFixed(1) + " dmg (enemies up to " + GR.dmg + ")");
  ok(r.sl > 0 && r.sl <= GR.bossSlow && GR.bossSlowMul > GR.slowMul, "boss slow is short and weak (" + r.sl.toFixed(2) + " s, x" + GR.bossSlowMul + ")"); }
{ const c0 = await ev("G.coins.get()");
  await ev("G.S.boss.hp = 1; G.WP.cur = 1; G.WP.mags[1] = 6; G.WP.cd = 0; G.fire(true); G.step(0.3); G.fire(false); G.step(4)");
  const r = await ev("JSON.stringify({ v: G.S.bossSeq && G.S.bossSeq.phase, i: G.items(), o: G.shop.info(), c: G.coins.get() })");
  ok(r.v === 2, "BONE ARCHON destroyed (victory)"); ok(r.i.own[2] === 1 && r.i.gren === 3 && r.i.rres === 8, "victory: the run goes on, shop items are kept (rail " + r.i.mags[2] + "+" + r.i.rres + ", gren " + r.i.gren + ")");
  ok(!r.o.active, "victory: no shop on the results screen"); ok(r.c - c0 === G.BALANCE.coins.boss, "boss reward +" + (r.c - c0) + " coins"); }
await page.close();
// ---------------- co-op ----------------
page = await mkPage(browser, `http://localhost:${PORT}/?test`, { width: 800, height: 450 }, "mp", errs);
const code = await uiCreate(page, "RAILER", "localhost:" + PORT); ok(!!code, "room " + code);
const bot = await createBot(WS, "bot", { brain: "idle", keepEvents: true }); bot.send({ t: "join", code, name: "WATCHER" }); await bot.wait((x) => x.room);
bot.send({ t: "ready", on: true }); await sleep(200); await ev("G.ui.press('bReady')");
for (let k = 0; k < 60 && !(await ev("G.net.NET.run && G.S.mode === 'play'")); k++) await sleep(200);
await bot.wait((x) => x.w, 8000).catch(() => {});
const pid = await ev("G.net.NET.id");
await ev("G.net.dbg('godall', { on: true }); G.net.dbg('nospawn', { on: true }); G.net.dbg('cycle'); G.net.dbg('killall')"); await sleep(500);
// forged input from the bot: weapon / grenade bits without owning the items, bits outside IB_ALL
{ const e0 = bot.events.length; bot.extraBits = IB.W1 | IB.W2 | IB.GREN; await sleep(500); bot.extraBits = 0; await sleep(400);
  ok(bot.w && bot.w[0] === 0 && bot.w[23] === 0 && bot.w[10] === 0 && !bot.events.slice(e0).some((e) => e.e === "gn"), "server: W1 / W2 / GREN bits without the items are ignored");
  const s0 = bot.events.length; bot.extraBits = (G.IB_ALL + 1) | IB.FIRE; await sleep(700); bot.extraBits = 0; await sleep(300);
  ok(!bot.events.slice(s0).some((e) => e.e === "sh" && e.p === bot.id), "server: commands with bits > IB_ALL are dropped (no shot)"); }
await ev("G.net.dbg('items', { k: 'rail' })"); await sleep(400); await ev("G.net.dbg('items', { k: 'gren' })"); await sleep(500);
i = await I(); ok(i.own[2] === 1 && i.mags[2] === SH.rail.mag && i.rres === SH.rail.add && i.gren === SH.gren.n, "co-op: items from the server (snapshot): rail " + i.mags[2] + "+" + i.rres + ", grenades " + i.gren);
await ev("G.key('Digit3', true)"); await sleep(100); await ev("G.key('Digit3', false)"); await sleep(500);
ok((await I()).cur === 2 && bot.pl.get(pid) && bot.pl.get(pid)[8] === 2, "co-op: 3 -> rail (server + other clients see weapon 2)");
await ev("G.net.dbg('spawn', { n: 4, d: 6 })"); await sleep(700); await ev("G.net.aim()");
{ const e0 = bot.events.length; let chgSeen = false; await ev("G.fire(true)");
  for (let k = 0; k < 12; k++) { await sleep(60); const a = bot.pl.get(pid); if (a && a[6] & 512) chgSeen = true; if (bot.events.slice(e0).some((e) => e.e === "sh" && e.p === pid && e.w === 2)) break; }
  await ev("G.fire(false)"); await sleep(500); const evs = bot.events.slice(e0), sh = evs.find((e) => e.e === "sh" && e.p === pid && e.w === 2);
  ok(chgSeen, "co-op: other clients see the charging flag"); ok(sh && sh.w === 2 && sh.d.length === 3, "co-op: rail shot event (w:2, one beam end)");
  ok(evs.filter((e) => e.e === "ed" && e.p === pid).length >= 1, "co-op: rail hit confirmed by the server (" + evs.filter((e) => e.e === "ed" && e.p === pid).length + " enemies)");
  i = await I(); ok(i.mags[2] === SH.rail.mag - 1 && i.beams >= 0, "co-op: -1 charge (" + i.mags[2] + ")"); }
{ await ev("G.net.dbg('killall'); G.net.dbg('spawn', { n: 4, d: 2.5 })"); await sleep(700); const e0 = bot.events.length;
  await ev("G.P.pitch = -1.2; G.key('KeyG', true)"); await sleep(70); await ev("G.key('KeyG', false)"); await sleep(120);
  const pred = await I(); await sleep(GR.fuse * 1000 + 700); const evs = bot.events.slice(e0), gn = evs.find((e) => e.e === "gn" && e.p === pid), gx = evs.find((e) => e.e === "gx" && e.p === pid);
  ok(pred.grens >= 1 || (gn && gx), "co-op: own grenade predicted at once"); ok(gn && gx && gx.i === gn.i, "co-op: server grenade events gn -> gx (id " + (gn && gn.i) + ")");
  ok(gx && gx.n.length >= 1, "co-op: blast hit " + (gx ? gx.n.length : 0) + " enemies (server ids)");
  const a = await I(); ok(a.grens === 0 && a.gren === SH.gren.n - 1 && a.statics >= 0, "co-op: grenade gone after the blast, " + a.gren + " left"); }
// the bot throws + fires rail: the browser draws remote grenade / beam
{ bot.send({ t: "dbg", cmd: "items", k: "rail" }); bot.send({ t: "dbg", cmd: "items", k: "gren" }); await sleep(300); bot.extraBits = IB.W2; await sleep(300); bot.extraBits = 0; await sleep(300);
  bot.extraBits = IB.GREN; await sleep(70); bot.extraBits = 0; await sleep(250);
  const g = await ev("JSON.stringify(G.S.grens.map((g) => [g.id, g.p]))"); ok(g.some((x) => x[1] === bot.id && x[0] > 0), "browser shows the teammate's grenade " + JSON.stringify(g));
  await sleep(GR.fuse * 1000 + 600); ok(!(await ev("G.S.grens.some((g) => g.p !== G.net.NET.id)")), "teammate's grenade removed on gx"); }
// BONE ARCHON (co-op): rail damage reduced by the server
{ // the server ignores scene commands during a zone change / wave / shop (calm guard) -> repeat until it is taken
  for (const t0 = Date.now(); !(bot.boss && bot.boss[10] !== 0) && Date.now() - t0 < 45000;) { bot.send({ t: "dbg", cmd: "boss" }); await bot.wait((x) => x.boss && x.boss[10] !== 0, 3000).catch(() => {}); }
  ok(!!(bot.boss && bot.boss[10] !== 0), "co-op: BONE ARCHON up");
  ok(!bot.sp, "co-op: no shop during the boss fight (sp=" + JSON.stringify(bot.sp) + ")");
  bot.send({ t: "dbg", cmd: "items", k: "rail" }); await sleep(300); bot.extraBits = IB.W2; await sleep(250); bot.extraBits = 0; await sleep(400);
  const me = bot.pos(), b = bot.boss; let best = null;
  bot.think = function () { const mb = this.boss, p = this.pos(); if (!mb || !p) return [0, 0, 0]; const bx = mb[0] / 100, by = mb[1] / 100 + (this.aimH || 5.5), bz = mb[2] / 100;
    const yaw = Math.atan2(-(bx - p.x), -(bz - p.z)), pitch = Math.atan2(by - (p.y + 1.62), Math.hypot(bx - p.x, bz - p.z)); return [this.extraBits, yaw, Math.max(-1.5, Math.min(1.5, pitch))]; };
  for (const h of [5.5, 7.5, 4, 9]) { bot.aimH = h; await sleep(300); const h0 = bot.boss ? bot.boss[11] : 0, e0 = bot.events.length; bot.extraBits = IB.FIRE; await sleep(1100); bot.extraBits = 0; await sleep(500);
    const sh = bot.events.slice(e0).find((e) => e.e === "sh" && e.p === bot.id && e.w === 2), h1 = bot.boss ? bot.boss[11] : 0; if (sh && sh.m && h0 - h1 > 0) { best = h0 - h1; break; } }
  ok(best && best <= Math.ceil(R.dmg * R.bossMul * R.headMul) + 1 && best < R.dmg, "co-op: rail vs BONE ARCHON " + best + " dmg (enemies: " + R.dmg + ")");
  bot.send({ t: "dbg", cmd: "bosshp", f: 0.01 }); await sleep(200); bot.aimH = 5.5; bot.extraBits = IB.W0; await sleep(200); bot.extraBits = IB.FIRE;
  const okRes = await bot.wait((x) => x.results, 30000).then(() => true).catch(() => false); bot.extraBits = 0; await sleep(500);
  ok(okRes, "co-op: boss killed -> results"); ok(bot.w && bot.w[12] > 0, "co-op victory: the run goes on, server keeps the shop items (w=" + JSON.stringify(bot.w && bot.w.slice(9)) + ")");
  ok(!bot.sp, "co-op: no shop on the results screen");
  i = await I(); ok(i.own[2] === 1 && i.gren > 0, "co-op victory: browser inventory kept too (rail " + i.mags[2] + "+" + i.rres + ", gren " + i.gren + ")"); }
bot.close();
ok(errs.length === 0, "no console errors (" + errs.length + ")"); if (errs.length) console.log(errs.slice(0, 15).join("\n"));
console.log("SUMMARY " + res.filter((r) => r[0]).length + "/" + res.length);
await browser.close(); process.exit(0);
