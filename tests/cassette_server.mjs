// КАССЕТНИК in co-op (server authoritative, 2 bots): boss kind in bs / snapshot, identical phase events for everyone,
// rage attacks only in rage_play, rewind rolls players / enemies back (killed enemies return, HP restored) but never the
// boss (HP / FSM keep going), server clock never goes back, resume mid-fight gets a valid boss from the keyframe.
// Needs a server with LR_DEBUG=1 (default ws://localhost:8099/ws).
import { createBot, sleep } from "./botlib.mjs";
const URL = process.env.URL || "ws://localhost:8099/ws"; let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) { fails++; process.exitCode = 1; } };
const PH = ["hold_normal", "insert", "rage_play", "eject_dark", "pull_tape", "rewind_active", "return_tape"];
const a = await createBot(URL, "a", { keepEvents: true, brain: "idle" }), b = await createBot(URL, "b", { keepEvents: true, brain: "idle" });
a.send({ t: "create", name: "Kasa" }); await a.wait((x) => x.room); b.send({ t: "join", code: a.room.code, name: "Kasb" }); await b.wait((x) => x.room && x.room.pl.length === 2);
a.send({ t: "ready", on: true }); b.send({ t: "ready", on: true }); await a.wait((x) => x.kf); await b.wait((x) => x.kf);
a.send({ t: "dbg", cmd: "godall", on: true }); a.send({ t: "dbg", cmd: "nospawn", on: true }); await sleep(2600);
a.send({ t: "dbg", cmd: "killall" }); a.send({ t: "dbg", cmd: "boss", kind: "cassette" });
// snapshots: phase per server time, clock monotonic
const snaps = []; const orig = b.applySnap.bind(b); b.applySnap = (m) => { orig(m); if (m.st) snaps.push([m.st, m.b ? m.b[21] : -1, m.b ? m.b[11] : 0]); };
await a.wait((x) => x.events.some((e) => e.e === "bs"), 40000).catch(() => {});
const bs = a.events.find((e) => e.e === "bs"); ok(bs && bs.kd === 1, "bs event carries the КАССЕТНИК kind (kd " + (bs && bs.kd) + ")");
await a.wait((x) => x.boss && x.boss[10] === 7, 15000).catch(() => {});
ok(a.boss && a.boss[20] === 1 && a.boss[10] === 7, "boss landed: snapshot kind 1, state fight");
// natural cycle: hold -> insert -> rage
await a.wait((x) => x.events.some((e) => e.e === "cp" && e.ph === 2), 12000).catch(() => {});
const cpA = () => a.events.filter((e) => e.e === "cp").map((e) => [e.ph, e.t, e.d]), cpB = () => b.events.filter((e) => e.e === "cp").map((e) => [e.ph, e.t, e.d]);
ok(cpA().map((c) => c[0]).join() === "0,1,2", "natural FSM order hold -> insert -> rage (" + cpA().map((c) => PH[c[0]]).join(" > ") + ")");
// cassette world: the tape entering the deck swaps both clients to the same random existing zone (open sky, boss orbit clear)
const zsA = a.events.filter((e) => e.e === "zs" && e.k === "tape"), zsB = b.events.filter((e) => e.e === "zs" && e.k === "tape"), znA = a.events.find((e) => e.e === "zn" && e.k === "tape");
ok(zsA.length === 1 && zsB.length === 1 && zsA[0].ti === zsB[0].ti && zsA[0].at === zsB[0].at && zsA[0].ti >= 0 && zsA[0].ti <= 5, "tape world swap on both clients: ti " + (zsA[0] && zsA[0].ti) + " at step " + (zsA[0] && zsA[0].at));
ok(znA && znA.o === 1 && znA.keeps.length >= 6, "tape zone is open-sky and keeps the boss orbit clear (" + (znA && znA.keeps.length) + " keep points)");
const zcBeep = a.events.some((e) => e.e === "zc" && e.k === "tape") && a.lastSnap; ok(!!zcBeep, "tape swap announced ahead (zc) so clients build the level before the swap");
await sleep(3500);
// rewind scenario: state S1 (3 enemies near A, A at full HP and a known spot)
a.send({ t: "dbg", cmd: "tp", x: 28, z: 33.4 }); a.send({ t: "dbg", cmd: "spawn", n: 3, d: 5 }); await sleep(1200);
const s1 = { x: a.me[0], z: a.me[2], hp: a.me[13], en: a.en.size, bossHp: a.boss[11] };
const s1p = [...a.en.values()].map((e) => [e[1], e[3]]); // S1 spots (x100)
ok(s1.en >= 2, "S1: " + s1.en + " enemies, A hp " + s1.hp + " at " + s1.x.toFixed(1) + "," + s1.z.toFixed(1));
// change everything inside the rewind window
a.send({ t: "dbg", cmd: "god", on: false }); a.send({ t: "dbg", cmd: "hurt", a: 30 }); a.send({ t: "dbg", cmd: "god", on: true });
a.send({ t: "dbg", cmd: "killall" }); a.send({ t: "dbg", cmd: "tp", x: 28, z: 22.6 }); a.send({ t: "dbg", cmd: "bosshp", f: 0.8 });
await sleep(800); const s2 = { x: a.me[0], z: a.me[2], hp: a.me[13], en: a.en.size, bossHp: a.boss[11] };
ok(s2.en === 0 && s2.hp < s1.hp - 20 && Math.hypot(s2.x - s1.x, s2.z - s1.z) > 8, "S2: enemies killed, A hurt (" + s2.hp + "), moved, boss hp " + s2.bossHp);
const ca0 = a.events.filter((e) => e.e === "ca").length;
// SPAWN OFF also blocks the rewind from restoring enemies (debug policy, same as the solo hook), so the switch is opened for the rewind itself
await sleep(3200); a.send({ t: "dbg", cmd: "nospawn", on: false }); a.send({ t: "dbg", cmd: "cassph", ph: "pull_tape" }); // rewind starts ~6 s after S1 and goes 6 s back
await a.wait((x) => x.events.some((e) => e.e === "cp" && e.ph === 5), 4000).catch(() => {});
const rwA = a.events.find((e) => e.e === "cp" && e.ph === 5), rwB = b.events.find((e) => e.e === "cp" && e.ph === 5);
ok(rwA && rwB && JSON.stringify(rwA.rw) === JSON.stringify(rwB.rw) && rwA.rw[1] > rwA.rw[0], "both clients get the same rewind window " + JSON.stringify(rwA && rwA.rw));
await sleep(1200); ok(a.boss[21] === 5 && b.boss[21] === 5, "both snapshots in rewind_active");
const midAtk = a.events.filter((e) => e.e === "ca").length; await sleep(800);
await a.wait((x) => x.events.some((e) => e.e === "rwx"), 4000).catch(() => {}); await sleep(150);
const s3 = { x: a.me[0], z: a.me[2], hp: a.me[13], en: a.en.size, bossHp: a.boss[11], ph: a.boss[21] };
const back = s1p.filter(([x, z]) => [...a.en.values()].some((e) => Math.hypot(e[1] - x, e[3] - z) < 300)).length; a.send({ t: "dbg", cmd: "nospawn", on: true });
ok(Math.hypot(s3.x - s1.x, s3.z - s1.z) < 1.5, "A rewound to the S1 spot (" + s3.x.toFixed(1) + "," + s3.z.toFixed(1) + " vs " + s1.x.toFixed(1) + "," + s1.z.toFixed(1) + ")");
ok(s3.hp > s2.hp + 15, "A's HP rolled back (" + s2.hp + " -> " + s3.hp + ")");
ok(s1p.length >= 2 && back === s1p.length, "killed enemies are back at their S1 spots (" + back + " / " + s1p.length + ", " + s3.en + " now)");
ok(s3.bossHp <= s2.bossHp && s3.bossHp < s1.bossHp, "boss HP not rolled back (" + s1.bossHp + " -> " + s2.bossHp + " -> " + s3.bossHp + ")");
ok(s3.ph === 6, "boss FSM went forward to return_tape (" + PH[s3.ph] + ")");
ok(a.events.filter((e) => e.e === "ca").length === midAtk, "no attacks during pull / rewind");
let mono = true; for (let i = 1; i < snaps.length; i++) if (snaps[i][0] < snaps[i - 1][0]) mono = false; ok(mono && snaps.length > 100, "server clock in snapshots never goes back (" + snaps.length + " snaps)");
// attacks only inside rage_play (by the phase event that preceded each attack)
let cur = -1, bad = 0; for (const e of a.events) { if (e.e === "cp") cur = e.ph; if (e.e === "ca" && cur !== 2) bad++; } ok(bad === 0 && ca0 > 0, "rage attacks only in rage_play (" + a.events.filter((e) => e.e === "ca").length + " attacks, " + bad + " outside)");
await a.wait((x) => x.boss && x.boss[21] === 1, 4000).catch(() => {}); ok(a.boss[21] === 1, "cycle continues: return_tape -> insert");
ok(JSON.stringify(cpA()) === JSON.stringify(cpB()), "both clients received identical phase events (" + cpA().length + ")");
// resume during the fight: keyframe has a live boss
const tok = b.token, code = a.room.code; b.drop(); await sleep(300);
const r = await createBot(URL, "b2", { keepEvents: true, brain: "idle" }); r.send({ t: "resume", code, token: tok }); await r.wait((x) => x.kf, 4000).catch(() => {});
const kb = r.kf && r.kf.b; ok(kb && kb[20] === 1 && kb[10] === 7 && PH[kb[21]], "resumed keyframe: КАССЕТНИК in " + (kb && PH[kb[21]]));
ok(r.kf && r.kf.zone.o === 1 && r.kf.zone.ti <= 5, "resumed keyframe carries the open tape world (ti " + (r.kf && r.kf.zone.ti) + ")");
const p0 = kb ? kb[21] + ":" + kb[22] : ""; await sleep(2500); ok(r.boss && r.boss[21] + ":" + r.boss[22] !== p0, "boss not frozen after resume (" + p0 + " -> " + (r.boss && r.boss[21] + ":" + r.boss[22]) + ")");
ok(!a.errors.length && !r.errors.length, "no protocol errors");
a.close(); r.close(); b.close(); await sleep(200); console.log(fails ? fails + " FAILED" : "ALL PASS"); process.exit();
