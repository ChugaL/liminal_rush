// Full co-op server test with 5-7 headless bot clients (real protocol over WebSocket).
// usage: PORT=8099 SOAK_MIN=10 node tests/bots.mjs   (server must run with LR_DEBUG=1)
import { createBot, sleep } from "./botlib.mjs";
import { createRequire } from "module";
const require = createRequire(import.meta.url); const G = require("../server/shared.js");
const PORT = +process.env.PORT || 8099, URL = `ws://localhost:${PORT}/ws`, SOAK = +(process.env.SOAK_MIN ?? 10), ONLY = process.env.ONLY || "";
const R = []; const ok = (c, m) => { R.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
const stats = async () => (await fetch(`http://localhost:${PORT}/stats`)).json();
const T0 = Date.now(); const ts = () => ((Date.now() - T0) / 1000).toFixed(1) + "s";
// wait for an event (in bot.events) after index `from`
const waitEv = async (b, pred, ms = 15000, from = 0) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { for (let i = from; i < b.events.length; i++) if (pred(b.events[i])) return b.events[i]; await sleep(40); } return null; };
const dbg = (b, cmd, a = {}) => b.send(Object.assign({ t: "dbg", cmd }, a));

// ---------- lobby: 5 players, unique names/colours, 6th rejected, protocol check ----------
const h = await createBot(URL, "b0", { keepEvents: true }); h.send({ t: "create", v: 1, name: "Bot" }); await h.wait((x) => x.room); const code = h.room.code;
const bots = [h];
for (let i = 1; i < 5; i++) { const b = await createBot(URL, "b" + i, { keepEvents: true }); b.send({ t: "join", v: 1, code, name: "Bot" }); await b.wait((x) => x.room); bots.push(b); }
await sleep(300);
const pl = bots[4].room.pl; ok(pl.length === 5, "5 players in room " + code);
ok(new Set(pl.map((p) => p.n)).size === 5 && new Set(pl.map((p) => p.c)).size === 5, "unique names/colours: " + pl.map((p) => p.n + "/" + G.PCOLOR_NAMES[p.c]).join(" "));
const x6 = await createBot(URL, "b6"); x6.send({ t: "join", v: 1, code, name: "Six" }); await x6.wait((x) => x.lastErr || x.room, 3000).catch(() => {});
ok(x6.lastErr && x6.lastErr.code === "full" && !x6.room, "6th player rejected: " + (x6.lastErr && x6.lastErr.msg)); x6.close();
const xv = await createBot(URL, "bv"); xv.send({ t: "join", v: 99, code, name: "Old" }, true); await xv.wait((x) => x.lastErr, 3000).catch(() => {}); ok(xv.lastErr && xv.lastErr.code === "ver", "protocol version mismatch rejected"); xv.close();
const xn = await createBot(URL, "bn"); xn.send({ t: "join", v: 1, code: "ZZZZZ", name: "Lost" }); await xn.wait((x) => x.lastErr, 3000).catch(() => {}); ok(xn.lastErr && xn.lastErr.code === "nf", "unknown room code rejected"); xn.close();
// ---------- READY / start ----------
for (let i = 0; i < 4; i++) bots[i].send({ t: "ready", on: true }); await sleep(900);
ok(!bots[0].kf && bots[0].room.st === "lobby" && bots[0].room.pl.filter((p) => p.r).length === 4, "4/5 READY -> still in lobby");
bots[4].send({ t: "ready", on: true }); await Promise.all(bots.map((b) => b.wait((x) => x.kf, 6000)));
ok(bots.every((b) => b.kf && b.kf.zone.seed === h.kf.zone.seed && b.kf.zone.h === h.kf.zone.h), "5/5 READY -> run started, shared seed " + h.kf.zone.seed);
{ const L = G.buildGrid(h.kf.zone.ti, { seed: h.kf.zone.seed, keeps: h.kf.zone.keeps.map((k) => ({ x: k[0], z: k[1] })) }); ok(G.gridHash(L) === h.kf.zone.h, "client-side level rebuild matches server hash"); }
dbg(h, "godall", { on: true }); dbg(h, "cycle");
await sleep(4000);
ok(bots.every((b) => b.snapN > 40), "snapshots flowing (" + bots.map((b) => b.snapN).join(",") + ")");
// ---------- host migration + resume within grace ----------
{
  const oldHost = h.room.host; h.drop(); await bots[1].wait((x) => x.room && x.room.host !== oldHost, 4000).catch(() => {});
  const nh = bots[1].room.host; ok(nh && nh !== oldHost, "host migrated " + oldHost + " -> " + nh);
  const dcSeen = await bots[1].wait((x) => [...x.pl.values()].some((p) => p[0] === oldHost && p[6] & 32), 3000).then(() => true, () => false); ok(dcSeen, "disconnected player flagged DC in snapshots");
  await sleep(2500);
  const r = await createBot(URL, "b0r", { keepEvents: true }); r.send({ t: "resume", v: 1, code, token: h.token }); await r.wait((x) => x.kf, 5000).catch(() => {});
  ok(r.kf && r.kf.why === "resume" && r.id === oldHost && r.me, "resumed within grace: same id, why=" + (r.kf && r.kf.why)); bots[0] = r;
  ok(bots[1].room.pl.length === 5 && bots[1].room.pl.every((p) => p.cn), "room back to 5 connected");
}
// ---------- grace expiry + mid-run join as spectator until next zone ----------
{
  const gone = bots[4]; const gid = gone.id; gone.drop(); const t0 = Date.now();
  await bots[1].wait((x) => x.room.pl.length === 4, 20000).catch(() => {}); const dt = (Date.now() - t0) / 1000;
  ok(bots[1].room.pl.length === 4 && dt > 14, "player removed after grace (" + dt.toFixed(1) + "s)");
  const late = await createBot(URL, "late", { keepEvents: true }); late.send({ t: "join", v: 1, code, name: "Late" }); await late.wait((x) => x.kf, 5000).catch(() => {});
  ok(late.kf && !late.kf.me && late.room.pl.find((p) => p.id === late.id).sp === 1, "mid-run join -> spectator (no body)");
  const e0 = late.events.length; dbg(bots[1], "zone", { ti: 3 }); const zs = await waitEv(late, (e) => e.e === "zs", 12000, e0); await sleep(500);
  ok(zs && late.me && !(late.me[15] & 4), "spectator spawned on zone transition (ti " + (zs && zs.ti) + ")"); bots[4] = late;
}
// ---------- zones: all 7 + safe relocation ----------
const checkReloc = (b, z) => { const L = G.buildGrid(z.ti, { seed: z.seed, keeps: z.keeps.map((k) => ({ x: k[0], z: k[1] })), storm: z.ti === 7 }); let bad = [];
  for (const p of b.pl.values()) { if (p[6] & (8 | 16)) continue; const x = p[1] / 100, y = p[2] / 100, zz = p[3] / 100; const hgt = G.cellH(L, Math.floor(x), Math.floor(zz)); if (!(hgt <= y + 0.6) || x < 1 || zz < 1 || x > 55 || zz > 55) bad.push([p[0], x.toFixed(1), zz.toFixed(1), y.toFixed(2), hgt]); }
  return { hashOk: G.gridHash(L) === z.h, bad }; };
const idle = async () => { for (let i = 0; i < 200; i++) { const s = await stats(); const run = s.rooms.find((r) => r.code === code).run; if (run && run.pend < 0 && run.wave < 0 && !run.bseq && !run.results && !run.defeat) return run; await sleep(150); } return null; };
const zoneSeen = new Set([h.kf.zone.ti]);
async function doZone(cmd, a, kind, ms = 15000) {
  await idle(); const b = bots[1], e0 = b.events.length; dbg(b, cmd, a);
  const zn = await waitEv(b, (e) => e.e === "zn" && (!kind || e.k === kind), ms, e0); const zs = zn && (await waitEv(b, (e) => e.e === "zs" && e.at === zn.at, 8000, e0));
  if (!zs) return null; await sleep(450); const c = checkReloc(b, zn); zoneSeen.add(zn.ti);
  const same = bots.every((q) => q.ti === zn.ti); return { zn, c, same };
}
if (!ONLY || ONLY.includes("zones")) {
  for (const ti of [1, 2, 3, 4, 5, 0]) { const r = await doZone("zone", { ti }, "shift"); ok(r && r.same && r.c.hashOk && !r.c.bad.length, `zone ${ti}: all 5 swapped, hash ok, safe positions ${r ? JSON.stringify(r.c.bad) : "timeout"}`); }
  const fl = await doZone("wave", {}, "flood", 30000); ok(fl && fl.zn.ti === 6 && fl.same && !fl.c.bad.length, "tidal wave -> flooded zone 6 synced");
  // NEXT ZONE while the zone is flooded surfaces early (idle() would wait for the flood to end on its own)
  const b = bots[1], e0 = b.events.length, t0 = Date.now(); dbg(b, "skip");
  const zn = await waitEv(b, (e) => e.e === "zn" && e.k === "surface", 9000, e0), zs = zn && (await waitEv(b, (e) => e.e === "zs" && e.at === zn.at, 8000, e0));
  if (zs) { await sleep(450); zoneSeen.add(zn.ti); }
  ok(zs && zn.ti !== 6 && bots.every((q) => q.ti === zn.ti) && !checkReloc(b, zn).bad.length && Date.now() - t0 < 6000, "skip surfaces from the flood -> zone " + (zn && zn.ti) + " in " + (Date.now() - t0) + " ms");
}
// ---------- boss: scaling, enrage, kill, results, next loop ----------
if (!ONLY || ONLY.includes("boss")) {
  await idle(); const b = bots[1], e0 = b.events.length; dbg(b, "boss");
  const bq = await waitEv(b, (e) => e.e === "bq", 30000, e0); ok(!!bq, "boss sequence: ceiling breach warning scheduled");
  const st = await waitEv(b, (e) => e.e === "zs" && e.k === "storm", 30000, e0); ok(st && st.ti === 7 && bots.every((q) => q.ti === 7), "storm zone 7 for all"); zoneSeen.add(7);
  const bs = await waitEv(b, (e) => e.e === "bs", 5000, e0); const n = 5, exp = Math.round(G.BALANCE.baseBossHealth * G.coopScale(n).boss);
  ok(bs && bs.hp === exp, "boss HP scaled for 5 players: " + (bs && bs.hp) + " (expected " + exp + ")");
  await b.wait((x) => x.boss && x.boss[10] !== 0, 15000).catch(() => {}); dbg(b, "bosshp", { f: 0.49 });
  const be = await waitEv(b, (e) => e.e === "be", 6000, e0); ok(!!be, "boss enrage at <50% HP");
  await sleep(2500); dbg(b, "bosshp", { f: 0.01 }); dbg(b, "killall");
  const bd = await waitEv(b, (e) => e.e === "bd", 40000, e0); ok(!!bd, "boss killed by bots' server-confirmed shots");
  const res = await waitEv(b, (e) => e.e === "res", 15000, e0); ok(res && res.st.length === 5 && res.ts > 0, "results screen: table " + (res && JSON.stringify(res.st.map((r) => r.slice(0, 4)))) + " team " + (res && res.ts));
  const bossDmg = res ? res.st.reduce((a, r) => a + r[3], 0) : 0; ok(bossDmg > 0, "boss damage attributed per player (" + bossDmg + ")");
  for (const q of bots) q.send({ t: "nx" }); const nx = await waitEv(b, (e) => e.e === "nx", 6000, e0); ok(nx && nx.loop === 1, "all voted -> next loop " + (nx && nx.loop));
  dbg(b, "cycle");
}
// ---------- team wipe -> defeat -> restart ----------
if (!ONLY || ONLY.includes("wipe")) {
  await idle(); const b = bots[1], e0 = b.events.length; dbg(b, "godall", { on: false }); dbg(b, "nospawn", { on: true }); dbg(b, "killall"); await sleep(300);
  dbg(b, "down", { p: bots[2].id }); await sleep(400); const dn = await b.wait((x) => [...x.pl.values()].some((p) => p[0] === bots[2].id && p[6] & 4), 3000).then(() => true, () => false); ok(dn, "single DOWNED");
  const bo = await waitEv(b, (e) => e.e === "rv" && e.p === bots[2].id, 15000, e0); ok(!!bo, "bot teammates revived the downed player (by " + (bo && bo.by) + ")");
  const e1 = b.events.length; dbg(b, "downall"); const df = await waitEv(b, (e) => e.e === "def", 5000, e1); ok(!!df, "all DOWNED -> team wipe / defeat");
  for (const q of bots) q.send({ t: "nx" }); const kf = await bots[2].wait((x) => x.kf && x.kf.why === "restart", 15000).then(() => true, () => false); ok(kf, "defeat -> restart loop keyframe");
  dbg(b, "godall", { on: true }); dbg(b, "nospawn", { on: false }); dbg(b, "cycle");
}
ok(zoneSeen.size >= 8 || ONLY, "zones visited: " + [...zoneSeen].sort().join(","));
// ---------- soak ----------
if (SOAK > 0) {
  console.log(ts(), "soak " + SOAK + " min with 5 bots (fight brain, real damage, auto revive)");
  dbg(bots[1], "godall", { on: false }); dbg(bots[1], "nospawn", { on: false });
  const s0 = await stats(); const snap0 = bots.map((b) => b.snapN); const tEnd = Date.now() + SOAK * 60000; let maxTick = 0, maxMem = 0, defeats = 0, last = 0, ek0 = bots[1].evCount.ek || 0, swaps0 = bots[1].evCount.zs || 0;
  while (Date.now() < tEnd) {
    await sleep(5000);
    for (const q of bots) if (q.defeat || q.results) { q.send({ t: "nx" }); }
    const s = await stats(); maxMem = Math.max(maxMem, s.mem); const run = s.rooms.find((r) => r.code === code); maxTick = Math.max(maxTick, s.stats.tickMs);
    if (Date.now() - last > 60000) { last = Date.now(); console.log(ts(), "soak: ti", run.run && run.run.ti, "loop", run.run && run.run.loop, "enemies", run.run && run.run.enemies, "tickMs", s.stats.tickMs.toFixed(2), "max", s.stats.tickMax.toFixed(1), "mem", s.mem + "MB", "errors", s.stats.errors, "kills", (bots[1].evCount.ek || 0) - ek0, "swaps", (bots[1].evCount.zs || 0) - swaps0); }
  }
  const s1 = await stats(); const secs = SOAK * 60, rates = bots.map((b, i) => ((b.snapN - snap0[i]) / secs).toFixed(1));
  ok(s1.stats.errors === 0, "soak: server errors 0 (" + s1.stats.errors + " " + s1.stats.lastError + ")");
  ok(bots.every((b) => !b.closed && b.errors.length === 0), "soak: all bots connected, no client errors");
  ok(rates.every((r) => r > 13), "soak: snapshot rate ~15Hz per client (" + rates.join(",") + ")");
  ok(s1.stats.tickMs < 8, "soak: avg tick " + s1.stats.tickMs.toFixed(2) + "ms (max " + s1.stats.tickMax.toFixed(1) + "ms)");
  ok(maxMem < 300, "soak: memory stable (max " + maxMem + "MB)");
  ok((bots[1].evCount.zs || 0) - swaps0 >= SOAK * 2, "soak: zone transitions " + ((bots[1].evCount.zs || 0) - swaps0) + ", kills " + ((bots[1].evCount.ek || 0) - ek0));
  console.log("bandwidth per client ~" + (bots[1].bytes / ((Date.now() - T0) / 1000) / 1024).toFixed(1) + " KB/s down");
}
console.log("SUMMARY " + R.filter((r) => r[0]).length + "/" + R.length + " in " + ts());
for (const b of bots) b.close(); await sleep(200); process.exit(R.every((r) => r[0]) ? 0 : 1);
