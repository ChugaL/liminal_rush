// vertical slice: lobby -> 2 players -> shared zone -> enemies -> damage -> DOWNED -> revive
import { createBot, sleep } from "./botlib.mjs";
const URL = process.env.URL || "ws://localhost:8099/ws"; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const a = await createBot(URL, "alpha"), b = await createBot(URL, "bravo");
a.send({ t: "create", v: 1, name: "Alpha" }); await a.wait((x) => x.room); ok(/^[A-Z2-9]{5}$/.test(a.room.code), "room code " + a.room.code);
b.send({ t: "join", v: 1, code: a.room.code, name: "Alpha" }); await b.wait((x) => x.room && x.room.pl.length === 2);
ok(b.room.pl[1].n !== b.room.pl[0].n && b.room.pl[1].c !== b.room.pl[0].c, "unique names/colours " + b.room.pl.map((p) => p.n + ":" + p.c).join(","));
a.send({ t: "ready", on: true }); b.send({ t: "ready", on: true });
await a.wait((x) => x.kf); await b.wait((x) => x.kf); ok(a.kf.zone.seed === b.kf.zone.seed && a.kf.zone.h === b.kf.zone.h, "shared zone seed " + a.kf.zone.seed + " hash " + a.kf.zone.h);
await sleep(3500); ok(a.en.size > 0 && a.en.size === b.en.size, "enemies synced a=" + a.en.size + " b=" + b.en.size);
ok(a.snapN > 20, "snapshots " + a.snapN + " me=" + JSON.stringify(a.me && a.me.slice(0, 3)));
await sleep(8000); console.log("a stats", a.ms, "b stats", b.ms, "events", JSON.stringify(a.evCount));
ok((a.evCount.ek || 0) > 0, "kills happened: " + (a.evCount.ek || 0));
// downed + revive
b.brain = "idle"; a.brain = "idle"; a.send({ t: "dbg", cmd: "godall", on: false }); a.send({ t: "dbg", cmd: "nospawn", on: true }); a.send({ t: "dbg", cmd: "killall" });
await sleep(300); b.send({ t: "dbg", cmd: "down" }); await a.wait((x) => [...x.pl.values()].some((p) => p[0] === b.id && p[6] & 4), 4000); ok(true, "bravo DOWNED visible to alpha");
const bp = a.pl.get(b.id); a.send({ t: "dbg", cmd: "tp", x: bp[1] / 100 + 0.8, z: bp[3] / 100 }); await sleep(400);
a.brain = "fight"; const t0 = Date.now(); await a.wait(() => !(a.pl.get(b.id)[6] & 4), 8000); ok(true, "revived after " + ((Date.now() - t0) / 1000).toFixed(1) + "s, hp=" + a.pl.get(b.id)[7]);
ok(a.ms[3] === 1, "revive stat " + a.ms[3]);
a.close(); b.close(); await sleep(200); process.exit();
