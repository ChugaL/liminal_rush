// LOST TAPE in co-op (server authoritative): tp/tg/tx events reach everyone, freeze stops enemies on the server,
// score bonus goes to the picker, a resumed client gets the freeze in its keyframe, zone change clears the cassette.
import { createBot, sleep } from "./botlib.mjs";
const URL = process.env.URL || "ws://localhost:8099/ws"; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const a = await createBot(URL, "a", { keepEvents: true, brain: "idle" }), b = await createBot(URL, "b", { keepEvents: true, brain: "idle" });
a.send({ t: "create", name: "Tapa" }); await a.wait((x) => x.room); b.send({ t: "join", code: a.room.code, name: "Tapb" }); await b.wait((x) => x.room && x.room.pl.length === 2);
a.send({ t: "ready", on: true }); b.send({ t: "ready", on: true }); await a.wait((x) => x.kf); await b.wait((x) => x.kf);
a.send({ t: "dbg", cmd: "godall", on: true }); a.send({ t: "dbg", cmd: "cycle" }); a.send({ t: "dbg", cmd: "nospawn", on: true }); await sleep(2600);
a.send({ t: "dbg", cmd: "spawn", n: 5, d: 9 }); await sleep(1800);
a.send({ t: "dbg", cmd: "tape", d: 3 }); await a.wait((x) => x.tape, 3000).catch(() => {}); await b.wait((x) => x.tape, 3000).catch(() => {});
ok(a.tape && b.tape && a.tape[0] === b.tape[0], "tp event: both players see cassette #" + (a.tape && a.tape[0]));
const snapE = (bot) => [...bot.en.values()].filter((e) => e[5] > 0).map((e) => [e[0], e[1], e[3], e[5]]);
// enemies whose AI state changed between two snapshots (an enemy already in melee range attacks in place: its state cycles, it does not move)
const stCh = (p, q) => q.filter((e) => { const o = p.find((r) => r[0] === e[0]); return o && o[3] !== e[3]; }).length;
const mv = (p, q) => Math.max(0, ...q.map((e) => { const o = p.find((r) => r[0] === e[0]); return o ? Math.hypot(e[1] - o[1], e[2] - o[2]) / 100 : 0; }));
const e0 = snapE(b); await sleep(700); const e1 = snapE(b); ok(mv(e0, e1) > 0.2, "enemies move before the pickup (" + mv(e0, e1).toFixed(2) + "m)");
const sc0 = a.ms[5], id0 = a.tape && a.tape[0]; a.send({ t: "dbg", cmd: "tape", d: 0 }); await a.wait((x) => x.tape && x.tape[0] !== id0, 3000).catch(() => {}); await sleep(700);
ok(a.tape && b.tape && !b.frz, "v1.4: cassette under A is not picked up automatically");
a.useTape(a.tape[0]); await b.wait((x) => x.frz > 0 && !x.tape, 3000).catch(() => {}); // [E] = {t:"use", k:"tape", i}
ok(b.frz > 0 && b.tapeBy === a.id, "tg event: B learns A grabbed it, freeze until " + b.frz); await sleep(300);
ok(a.ms[5] - sc0 >= 150, "picker gets +150 (" + sc0 + " -> " + a.ms[5] + ")");
const f0 = snapE(b); await sleep(1500); const f1 = snapE(b); ok(f0.length > 0 && mv(f0, f1) < 0.02, "server froze " + f0.length + " enemies (max move " + mv(f0, f1).toFixed(3) + "m)");
// resume during freeze -> keyframe carries frz
const tok = b.token, code = a.room.code; b.drop(); await sleep(200);
const r = await createBot(URL, "b2", { keepEvents: true, brain: "idle" }); r.send({ t: "resume", code, token: tok }); await r.wait((x) => x.kf, 4000).catch(() => {});
ok(r.kf && r.kf.frz > 0, "resumed client's keyframe includes the freeze (" + (r.kf && r.kf.frz) + ")");
await sleep(2200); const g0 = snapE(r); await sleep(800); const g1 = snapE(r); ok(mv(g0, g1) > 0.2 || stCh(g0, g1) > 0, "enemies act again after the freeze (max move " + mv(g0, g1).toFixed(2) + "m, state changes " + stCh(g0, g1) + ")");
// zone change clears an unclaimed cassette
a.send({ t: "dbg", cmd: "tape", d: 4 }); await a.wait((x) => x.tape, 3000).catch(() => {}); const id = a.tape && a.tape[0];
const ti0 = a.ti; a.send({ t: "dbg", cmd: "zone", ti: ti0 === 3 ? 2 : 3 }); // (a natural shift may already be pending — any zone change must clear it)
await a.wait((x) => x.ti !== ti0, 15000).catch(() => {}); await sleep(200);
ok(a.ti !== ti0 && a.events.some((e) => e.e === "tx" && e.i === id) && !(a.tape && a.tape[0] === id), "zone shift removes the unclaimed cassette #" + id + " (tx; ti " + ti0 + " -> " + a.ti + ")");
// natural spawn with forced chance after a SHIFT
const tn = a.ti === 1 ? 2 : 1; // (a natural shift may already have landed on zone 1)
a.send({ t: "dbg", cmd: "tapeforce", on: true }); a.send({ t: "dbg", cmd: "zone", ti: tn }); await a.wait((x) => x.ti === tn, 12000).catch(() => {});
await a.wait((x) => x.tape, 6000).catch(() => {}); ok(!!a.tape, "regular SHIFT schedules a natural cassette (forced chance)");
if (a.tape && a.me) { const d = Math.hypot(a.tape[1] / 100 - a.me[0], a.tape[3] / 100 - a.me[2]); ok(d > 3 && d < 22, "natural cassette " + d.toFixed(1) + "m away"); }
ok(!a.errors.length && !r.errors.length, "no protocol errors");
a.close(); r.close(); b.close(); await sleep(200); process.exit();
