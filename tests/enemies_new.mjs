// Enemy kinds 3-6 (МАНЕКЕН, ГЛЮК, РАСКОЛ, ОСКОЛОК): spawn mix + caps, gaze freeze + paused wind-up + creak, blink + charge
// weakness + STATIC jam + tape freeze, split vs explosion, TTK table per weapon, rendering, a long mixed solo wave with
// auto-fire; co-op: server freeze (any player's gaze), blink event, split / explosion. Needs the server (LR_DEBUG=1).
import { launch, mkPage } from "./uilib.mjs";
import { createBot, sleep } from "./botlib.mjs";
import { createRequire } from "module";
const G = createRequire(import.meta.url)("../server/shared.js");
const PORT = process.env.PORT || 8099, WS = "ws://localhost:" + PORT + "/ws", K = G.KINDS, IB = G.IB;
const res = []; const ok = (c, m) => { res.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
// ---------------- pure logic ----------------
ok(K.length === 7 && G.BALANCE.coins.kill.length === K.length && G.BALANCE.coins.kill.every((v) => v >= 1), "7 kinds, a coin reward for each: " + G.BALANCE.coins.kill.join("/"));
const Z = new Int16Array(7);
ok([0, 0.3, 0.6, 0.95].every((r) => [0.01, 0.12, 0.2, 0.5].every((r2) => G.pickEnemyKind(1, r, r2, Z) === 0)), "diff 1: only stalkers");
ok(G.pickEnemyKind(1.4, 0.5, 0.05, Z) === 4 && G.pickEnemyKind(1.3, 0.5, 0.05, Z) === 0, "ГЛЮК from diff 1.35");
ok(G.pickEnemyKind(1.6, 0.5, 0.12, Z) === 3 && G.pickEnemyKind(1.5, 0.5, 0.12, Z) === 0, "МАНЕКЕН from diff 1.55");
ok(G.pickEnemyKind(2.1, 0.5, 0.2, Z) === 5 && G.pickEnemyKind(1.9, 0.5, 0.2, Z) === 0, "РАСКОЛ from diff 2");
{ const c = new Int16Array(7); c[3] = 3; c[4] = 4; c[5] = 3; ok(G.pickEnemyKind(3, 0.5, 0.05, c) === 0 && G.pickEnemyKind(3, 0.1, 0.12, c) === 1 && G.pickEnemyKind(3, 0.95, 0.2, c) === 2, "caps: a full kind falls back to the classic mix"); }
{ let six = 0; for (let i = 0; i < 5000; i++) if (G.pickEnemyKind(5, Math.random(), Math.random(), Z) === 6) six++; ok(six === 0, "ОСКОЛОК never spawns on its own"); }
{ const h = new Array(7).fill(0); for (let i = 0; i < 20000; i++) h[G.pickEnemyKind(3, Math.random(), Math.random(), Z)]++; const p = h.map((v) => v / 200);
  ok(p[0] > 45 && p[3] > 5 && p[3] < 9 && p[4] > 8 && p[4] < 12 && p[5] > 4.5 && p[5] < 7.5, "mix at diff 3 (%): " + p.map((v) => v.toFixed(1)).join("/")); }
{ const c = G.kindCounts([{ kind: 3 }, { kind: 3, dead: true }, { kind: 6 }], new Int16Array(7)); ok(c[3] === 1 && c[6] === 1 && c[0] === 0, "kindCounts skips the dead"); }
// ---------------- solo ----------------
const browser = await launch(); const errs = [];
const page = await mkPage(browser, "http://localhost:" + PORT + "/?test", { width: 800, height: 450 }, "sp", errs);
const ev = async (c) => { const r = await page.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
const sw = async (k) => { await ev("G.key('" + k + "', true); G.step(0.05); G.key('" + k + "', false); G.step(0.45)"); return (await ev("JSON.stringify(G.items())")).cur; };
await ev("G.coins.set(1000); G.start(); G.S.cyc.next = 1e9; G.god(true); G.noSpawn(true); G.clear(); G.step(0.2)");
await ev("window.__last = () => G.EN[G.EN.length - 1]; window.__dist = (e) => Math.hypot(e.x - G.P.x, e.z - G.P.z); window.__home = { x: G.P.x, z: G.P.z, yaw: G.P.yaw }; window.__reset = () => { G.clear(); const P = G.P; P.x = __home.x; P.z = __home.z; P.yaw = __home.yaw; P.vx = 0; P.vz = 0; G.ticks(1 / 30); }; window.__clr = (d, s) => { const P = G.P, L = G.S.L, a = P.yaw + s, sn = Math.sin(a), cs = Math.cos(a); for (let t = 0.6; t <= d + 0.6; t += 0.25) for (const o of [-0.4, 0, 0.4]) { const x = P.x - sn * t + cs * o, z = P.z - cs * t - sn * o; if (!L.free(Math.floor(x), Math.floor(z))) return false; } return true; }; window.__sp = (k, d, side) => { for (const s0 of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6, 3.14]) for (const dd of [d, d - 1, d + 1, d - 2, d + 2]) for (const s of [side + s0, side + s0 + 0.15, side + s0 - 0.15]) if (__clr(dd, s) && G.spawnK(k, dd, s)) return true; return false; }");
// МАНЕКЕН: frozen in view, fast when unseen, creaks only while moving, re-freezes
const man = await ev(`(() => { __reset(); G.net.freeYaw(); const P = G.P; if (!__sp(3, 9, 0)) return null; const e = __last(); e.atkCd = 99;
  const d0 = __dist(e); G.ticks(1); const d1 = __dist(e), fr = e.frozen; let cr = 0; const f = G.AUDIO.creak; G.AUDIO.creak = function (...a) { cr++; return f.apply(this, a); };
  G.ticks(0.6); const crSeen = cr; P.yaw += Math.PI; G.ticks(0.8); const d2 = __dist(e), fr2 = e.frozen, cr2 = cr; P.yaw -= Math.PI; G.ticks(0.3);
  const x3 = e.x, z3 = e.z; G.ticks(0.8); const mv = Math.hypot(e.x - x3, e.z - z3); G.AUDIO.creak = f;
  return JSON.stringify({ d0, d1, fr, d2, fr2, crSeen, cr2, mv, fr3: e.frozen }); })()`);
ok(man && man.fr && Math.abs(man.d1 - man.d0) < 0.05, "МАНЕКЕН in view: frozen, moved " + (man && Math.abs(man.d1 - man.d0).toFixed(3)) + " m");
ok(man && !man.fr2 && man.d2 < man.d0 - 3, "МАНЕКЕН unseen: closes in " + (man && (man.d0 - man.d2).toFixed(1)) + " m in 0.8 s");
ok(man && man.crSeen === 0 && man.cr2 > 0, "creaks only while moving unseen (" + (man && man.cr2) + ")");
ok(man && man.fr3 && man.mv < 0.05, "turning back freezes it again");
const wind = await ev(`(() => { __reset(); const P = G.P; if (!__sp(3, 2.6, Math.PI)) return null; const e = __last(); e.atkCd = 0; let t = 0;
  while (e.state !== 2 && t < 3) { G.ticks(1 / 30); t += 1 / 30; } const st2 = e.state === 2; P.yaw += Math.PI; G.ticks(1); const held = e.state === 2 && e.frozen;
  P.yaw -= Math.PI; G.ticks(0.75); return JSON.stringify({ st2, held, after: e.state }); })()`);
ok(wind && wind.st2 && wind.held && wind.after !== 2, "МАНЕКЕН wind-up pauses while watched, resumes when unseen (" + JSON.stringify(wind) + ")");
// ГЛЮК: blink, charge weakness, STATIC jam, tape freeze
const bl = await ev(`(() => { const out = []; for (const side of [0, 0.4, -0.4, 0.8, -0.8, 1.2]) { __reset(); const P = G.P; if (!G.spawnK(4, 12, side)) continue; const e = __last(); e.atkCd = 99; e.hp = 1000; e.bk = 0.05;
    G.ticks(0.1); const st5 = e.state === 5, x0 = e.x, z0 = e.z, d0 = __dist(e); let t = 0; while (e.state === 5 && t < 1) { G.ticks(1 / 30); t += 1 / 30; }
    out.push({ st5, t: +t.toFixed(2), jump: +Math.hypot(e.x - x0, e.z - z0).toFixed(2), d0: +d0.toFixed(2), d1: +__dist(e).toFixed(2), bk: +e.bk.toFixed(2) }); } return JSON.stringify(out); })()`);
const jumped = (bl || []).filter((b) => b.jump > 1);
ok(bl && bl.length >= 3 && bl.every((b) => b.st5 && b.t >= 0.4 && b.t <= 0.6 && b.bk >= 2.1), "ГЛЮК charges ~0.45 s, then a 2.2-3.4 s cooldown (" + (bl || []).map((b) => b.t).join(",") + ")");
ok(jumped.length >= 2 && jumped.every((b) => b.jump >= 3.1 && b.jump <= 6.5 && b.d1 <= b.d0 + 0.3 && b.d1 >= 2.3), "blinks 3.2-5.5 m along its path (never away, never closer than 2.4 m), never closer than 2.4 m: " + jumped.map((b) => b.jump + "m->" + b.d1).join(" "));
const wk = await ev(`(() => { __reset(); if (!__sp(4, 6, 0)) return null; const e = __last(); e.atkCd = 99; e.bk = 99; e.hp = 1000; const WP = G.WP;
  const shoot = () => { WP.mags[0] = 99; WP.heat = 0; const h0 = e.hp; for (let i = 0; i < 15 && e.hp === h0; i++) { G.net.aim(); G.fire(true); G.ticks(1 / 30); G.fire(false); G.ticks(1 / 30); } G.ticks(0.25); return h0 - e.hp; };
  const a = shoot(); e.state = 5; e.t = -99; const b = shoot(); e.state = 1; e.t = 0; return JSON.stringify({ a, b }); })()`);
{ const u = G.WEAPONS[0].dmg, near = (v, ms) => ms.some((m) => Math.abs(v - u * m) < 0.3); ok(wk && near(wk.a, [1, 2.2]) && near(wk.b, [2, 4.4]), "ГЛЮК takes x2 damage while charging (normal " + (wk && wk.a.toFixed(1) + ", charging " + wk.b.toFixed(1)) + ", pistol " + u + " body / x2.2 head)"); }
const jam = await ev(`(() => { __reset(); if (!__sp(4, 12, 0)) return null; const e = __last(); e.atkCd = 99; e.bk = 0.05; e.slowT = 1.5; let s5 = 0; for (let i = 0; i < 30; i++) { G.ticks(1 / 30); if (e.state === 5) s5++; }
  e.slowT = 0; e.bk = 0.05; G.ticks(0.15); const ch = e.state === 5, x0 = e.x, z0 = e.z; e.slowT = 1; G.ticks(0.1); const ab = e.state === 1 && Math.hypot(e.x - x0, e.z - z0) < 0.5;
  e.slowT = 0; e.bk = 0.05; G.S.freezeT = 1; const x1 = e.x, z1 = e.z; G.ticks(0.8); const fz = e.state !== 5 && Math.hypot(e.x - x1, e.z - z1) < 0.01; G.S.freezeT = 0;
  return JSON.stringify({ s5, ch, ab, fz }); })()`);
ok(jam && jam.s5 === 0, "STATIC GRENADE slow jams the blink timer");
ok(jam && jam.ch && jam.ab, "slowing a charging ГЛЮК cancels the blink");
ok(jam && jam.fz, "LOST TAPE freeze pauses ГЛЮК too");
// РАСКОЛ: bullets split it, explosions do not
const sp = await ev(`(() => { __reset(); if (!__sp(5, 6, 0)) return null; const e = __last(); e.atkCd = 99; e.hp = 1; G.WP.mags[0] = 99; G.net.aim(); G.fire(true); G.ticks(1 / 30); G.fire(false); G.ticks(0.1);
  const sh = G.EN.filter((q) => q.kind === 6); return JSON.stringify({ dead: !G.EN.includes(e), n: sh.length, hp: sh.map((q) => Math.round(q.hp)), st: sh.map((q) => q.state), d: sh.map((q) => +__dist(q).toFixed(1)) }); })()`);
ok(sp && sp.dead && sp.n === 2 && sp.st.every((s) => s === 1), "РАСКОЛ killed by a bullet bursts into 2 ОСКОЛКИ (" + JSON.stringify(sp) + ")");
await ev("G.give('bazooka'); G.give('shotgun'); G.give('rail'); G.give('ak'); G.step(0.3)");
const rpgCur = await sw("Digit4");
const ex = await ev(`(() => { __reset(); if (!__sp(5, 8, 0)) return null; const e = __last(); e.atkCd = 99; e.hp = 5; G.WP.mags[3] = 1; G.net.aim(); G.fire(true); G.ticks(1 / 30); G.fire(false);
  for (let i = 0; i < 60 && G.EN.includes(e); i++) G.ticks(1 / 30); G.ticks(0.2); return JSON.stringify({ dead: !G.EN.includes(e), n: G.EN.filter((q) => q.kind === 6).length }); })()`);
ok(rpgCur === 3 && ex && ex.dead && ex.n === 0, "an RPG blast shatters РАСКОЛ whole, no shards (" + JSON.stringify(ex) + ")");
// TTK per weapon vs the new kinds (static target, real firing + aim)
await ev("window.__ttk = (wi, kind, d) => { const WP = G.WP; __reset(); G.net.freeYaw(); WP.mags[wi] = 999; WP.heat = 0; if (!__sp(kind, d, 0)) return null; const e = __last(), x0 = e.x, z0 = e.z, hp0 = e.hp; e.bk = 99; let t = 0; G.fire(true); for (let k = 0; k < 600 && G.EN.includes(e) && e.hp > 0; k++) { e.x = x0; e.z = z0; G.net.aim(); G.ticks(1 / 30); t += 1 / 30; } G.fire(false); const left = G.EN.includes(e) && e.hp > 0; G.ticks(0.6); return JSON.stringify({ t: +t.toFixed(2), shots: 999 - WP.mags[wi], hp: Math.round(hp0), dead: !left }); }");
const KEYS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5"], WN = ["PISTOL", "SHOTGUN", "RAIL", "RPG", "AUTOMAT"], KN = ["", "", "", "МАНЕКЕН", "ГЛЮК", "РАСКОЛ", "ОСКОЛОК"];
const table = {}; let allDead = true;
for (const wi of [0, 1, 2, 4, 3]) { const cur = await sw(KEYS[wi]); if (cur !== wi) { ok(false, "switch to " + WN[wi]); continue; }
  for (const kind of [3, 4, 5, 6]) for (const d of [7, 15]) { const r = await ev("window.__ttk(" + wi + "," + kind + "," + d + ")"); table[WN[wi] + " " + KN[kind] + " @" + d] = r; if (!r || !r.dead) allDead = false; } }
console.log("TTK " + JSON.stringify(table));
ok(allDead, "every weapon kills every new kind at 7 m and 15 m");
ok(table["RAIL МАНЕКЕН @15"] && table["RAIL МАНЕКЕН @15"].shots <= 1 && table["PISTOL ОСКОЛОК @7"].shots <= 2, "rail one-shots МАНЕКЕН, ОСКОЛОК dies to 1-2 pistol shots");
// rendering: every kind in view, every state (no exceptions)
const rd = await ev(`(() => { __reset(); let n = 0; for (const [k, s] of [[3, -0.3], [4, -0.1], [5, 0.1], [6, 0.3], [0, 0.45], [1, -0.45], [2, 0]]) if (__sp(k, 6 + (n++ % 4), s)) __last().atkCd = 99;
  for (const e of G.EN) if (e.kind === 4) { e.state = 5; e.t = -99; } G.step(0.5); for (const e of G.EN) { e.frozen = false; if (e.kind === 4) { e.state = 1; e.t = 0; } } G.P.yaw += Math.PI; G.step(0.3); G.P.yaw -= Math.PI; G.step(0.3);
  return JSON.stringify({ n: G.EN.length, kinds: [...new Set(G.EN.map((e) => e.kind))].sort() }); })()`);
ok(rd && [3, 4, 5, 6].every((k) => rd.kinds.includes(k)) && rd.n >= 6, "all kinds render in every state (" + JSON.stringify(rd) + ")");
// long mixed solo wave with an auto-firing АВТОМАТ: kinds appear with difficulty, caps hold, splits happen, no errors
await sw("Digit5");
const wave = await ev(`(() => { __reset(); G.noSpawn(false); const S = G.S, WP = G.WP, tis = [S.L.ti]; let worstI = -1, worstTi = null, seen = new Array(7).fill(0), maxA = new Array(7).fill(0), ids = new WeakSet(); let maxN = 0, ms = 0, n = 0, worst = 0;
  S.cyc.next = Math.floor(S.steps / 16) + 2; const t0 = S.time; for (let i = 0; i < 150 * 30; i++) { WP.mags[4] = 30; WP.ares = 180; WP.heat = 0; if (i % 3 === 0) G.net.aim(); G.fire(G.EN.length > 0);
    const a = performance.now(); G.ticks(1 / 30); const dtm = performance.now() - a; ms += dtm; n++; if (S.L.ti !== tis[tis.length - 1]) tis.push(S.L.ti); if (dtm > worst) { worst = dtm; worstI = i; worstTi = S.L.ti; }
    const c = new Array(7).fill(0); for (const e of G.EN) { c[e.kind]++; if (!ids.has(e)) { ids.add(e); seen[e.kind]++; } } for (let k = 0; k < 7; k++) maxA[k] = Math.max(maxA[k], c[k]); maxN = Math.max(maxN, G.EN.length); }
  G.fire(false); G.noSpawn(true); return JSON.stringify({ seen, maxA, maxN, diff: +S.diff.toFixed(2), secs: +(S.time - t0).toFixed(0), avgMs: +(ms / n).toFixed(3), worstMs: +worst.toFixed(1), worstI, worstTi, tis, kills: S.kills }); })()`);
console.log("WAVE " + JSON.stringify(wave));
ok(wave && wave.seen[3] > 0 && wave.seen[4] > 0 && wave.seen[5] > 0, "150 s wave: all new kinds appeared (" + (wave && wave.seen.join("/")) + ")");
ok(wave && wave.maxA[3] <= K[3].max && wave.maxA[4] <= K[4].max && wave.maxA[5] <= K[5].max && wave.maxN <= G.ENEMY_CAP, "per-kind caps and ENEMY_CAP hold (max alive " + (wave && wave.maxA.join("/")) + ", total " + (wave && wave.maxN) + ")");
ok(wave && wave.seen[6] > 0, "shards appeared from bullet kills (" + (wave && wave.seen[6]) + ")");
ok(wave && wave.avgMs < 4, "simulation cost per tick " + (wave && wave.avgMs) + " ms avg, worst " + (wave && wave.worstMs) + " ms");
ok(errs.length === 0, "no page errors in solo" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
await browser.close();
// ---------------- co-op (server) ----------------
const h = await createBot(WS, "en0", { keepEvents: true, brain: "idle" }); h.send({ t: "create", name: "EN0" }); await h.wait((x) => x.room); const code = h.room.code;
const v = await createBot(WS, "en1", { keepEvents: true, brain: "idle" }); v.send({ t: "join", code, name: "EN1" }); await v.wait((x) => x.room);
for (const b of [h, v]) b.send({ t: "ready", on: true }); await Promise.all([h, v].map((b) => b.wait((x) => x.kf, 8000)));
h.dbg("godall", { on: true }); h.dbg("nospawn", { on: true }); h.dbg("killall"); h.yaw = 0; v.yaw = 0; await sleep(900);
const rows = (k) => [...h.en.values()].filter((e) => e[6] === k);
const mp = () => h.pos(), dist2 = (e) => { const m = mp(); return Math.hypot(e[1] / 100 - m.x, e[3] / 100 - m.z); };
const face = (b, e) => { const m = b.pos(); b.yaw = Math.atan2(-(e[1] / 100 - m.x), -(e[3] / 100 - m.z)); };
const spawnK = async (k, ds) => { const y0 = h.yaw || 0; for (const off of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { h.yaw = y0 + off; if (off) await sleep(200); for (const d of ds) { h.dbg("spawn", { n: 1, d, k }); await sleep(400); const r = rows(k); if (r.length) return r[0][0]; } } return null; };
const rowId = (id) => h.en.get(id);
let mid = null; for (let a = 0; a < 6 && !mid; a++) { h.dbg("killall"); await sleep(300); const id = await spawnK(3, [8, 7, 6, 9, 5]); if (!id) continue; face(h, rowId(id)); face(v, rowId(id)); await sleep(900); const r = rowId(id); if (r && r[5] === 4) mid = id; }
{ const m0 = mid && rowId(mid); const p0 = m0 && [m0[1], m0[3]]; await sleep(1000); const m1 = mid && rowId(mid);
  ok(m0 && m1 && m1[5] === 4 && Math.hypot(m1[1] - p0[0], m1[3] - p0[1]) < 5, "co-op МАНЕКЕН watched: snapshot state 4, does not move");
  h.yaw += Math.PI; await sleep(800); const m2 = mid && rowId(mid); ok(m2 && m2[5] === 4, "one player still looking keeps it frozen (state " + (m2 && m2[5]) + ")");
  v.yaw += Math.PI; let m3 = null; for (let i = 0; i < 30; i++) { await sleep(60); m3 = mid && rowId(mid); if (m3 && m1 && m3[5] !== 4 && (dist2(m3) < dist2(m1) - 2 || m3[5] === 2 || m3[5] === 3)) break; } ok(m3 && m3[5] !== 4 && m1 && (dist2(m3) < dist2(m1) - 1 || ((m3[5] === 2 || m3[5] === 3) && dist2(m3) < dist2(m1) - 0.3)), "nobody looking: it moves in (" + (m1 && dist2(m1).toFixed(1)) + " -> " + (m3 && dist2(m3).toFixed(1)) + " m, state " + (m3 && m3[5]) + ")"); // already close: reaching wind-up range also counts
  if (m3) { face(h, m3); face(v, m3); } await sleep(700); const m4 = mid && rowId(mid); ok(m4 && m4[5] === 4, "looked at again: frozen"); }
h.dbg("killall"); await sleep(500);
{ const e0 = h.events.length; let gid = null; for (const yw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { h.yaw = yw; v.yaw = yw; await sleep(250); for (const d of [20, 18, 16, 14]) { h.dbg("spawn", { n: 1, d, k: 4 }); await sleep(350); if (rows(4).length) { gid = rows(4)[0][0]; break; } } if (gid) break; } let eb = null; for (let i = 0; i < 40 && !eb; i++) { await sleep(150); eb = h.events.slice(e0).find((x) => x.e === "eb"); }
  await sleep(400); const g = rows(4)[0];
  ok(eb && g && Math.hypot(g[1] - eb.x, g[3] - eb.z) / 100 >= 3, "co-op ГЛЮК blinks: \"eb\" event, new position " + (eb && g ? (Math.hypot(g[1] - eb.x, g[3] - eb.z) / 100).toFixed(1) + " m away" : "none")); }
h.dbg("killall"); await sleep(500);
{ const e0 = h.events.length; await spawnK(5, [6, 5, 7, 8, 4]); await sleep(300); h.dbg("killall"); await sleep(700);
  const ev2 = h.events.slice(e0); ok(ev2.some((x) => x.e === "es" && x.k === 5) && !ev2.some((x) => x.e === "es" && x.k === 6), "co-op: a splash/forced kill does not split РАСКОЛ"); }
{ const e0 = h.events.length; await spawnK(5, [6, 5, 7, 8, 4]); await sleep(200); h.brain = "fight"; let n6 = 0, sid = null;
  for (let i = 0; i < 60; i++) { await sleep(150); const ev2 = h.events.slice(e0); const s5 = ev2.find((x) => x.e === "es" && x.k === 5); sid = s5 && s5.i; n6 = ev2.filter((x) => x.e === "es" && x.k === 6).length; if (n6 >= 2) break; }
  const killed = h.events.slice(e0).some((x) => x.e === "ek" && x.i === sid); ok(killed && n6 === 2, "co-op: shot РАСКОЛ splits into 2 ОСКОЛКИ (" + n6 + ")");
  const shIds = h.events.slice(e0).filter((x) => x.e === "es" && x.k === 6).map((x) => x.i); let left = shIds.length; for (let i = 0; i < 90 && left; i++) { await sleep(150); const ev3 = h.events.slice(e0); left = shIds.filter((id) => !ev3.some((x) => x.e === "ek" && x.i === id)).length; } ok(shIds.length === 2 && left === 0, "the bot cleans up the shards (" + left + " left)"); h.brain = "idle"; }
h.dbg("killall"); await sleep(400);
{ h.dbg("items", { k: "bazooka" }); await sleep(500); for (let i = 0; i < 6 && h.w[0] !== 3; i++) { h.extraBits = IB.W3; await sleep(250); h.extraBits = 0; await sleep(350); } const w0 = h.w[0]; const e0 = h.events.length; const rid = await spawnK(5, [8, 7, 6, 9, 5]); for (let i = 0; i < 20; i++) { const r = rid && rowId(rid); if (r && r[5] !== 0) break; await sleep(100); } h.keepW = true; h.brain = "fight"; /* the fight brain quick-swaps now and then: a pistol finish would split it (correctly) */
  let done = false; for (let i = 0; i < 80 && !done; i++) { await sleep(150); const ev2 = h.events.slice(e0), s5 = ev2.find((x) => x.e === "es" && x.k === 5); done = !!(s5 && ev2.some((x) => x.e === "ek" && x.i === s5.i)); }
  h.brain = "idle"; h.keepW = false; await sleep(300); const ev2 = h.events.slice(e0); ok(w0 === 3 && done && !ev2.some((x) => x.e === "es" && x.k === 6), "co-op: an RPG rocket shatters РАСКОЛ whole (weapon " + w0 + ", spawn " + rid + ", killed " + done + ", w " + JSON.stringify(Array.from(h.w || []).slice(0, 8)) + ")"); }
for (const b of [h, v]) b.close();
const fail = res.filter((r) => !r[0]).length; console.log((res.length - fail) + "/" + res.length + " passed"); process.exit(fail ? 1 : 0);
