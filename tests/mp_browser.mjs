// multi-client browser smoke test: 2 real browser clients + 1 node bot against the real server
import { createBot, sleep } from "./botlib.mjs";
import { launch, mkPage as mkP, uiCreate, uiJoin, lobby, hasItem, press, pressWhen, waitScr, texts, check } from "./uilib.mjs";
const PORT = process.env.PORT || 8099, HTTP = `http://localhost:${PORT}/?test`, WS = `ws://localhost:${PORT}/ws`;
const res = []; const ok = (c, m) => { res.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
const browser = await launch();
const logs = [];
const mkPage = (tag) => mkP(browser, HTTP, { width: 800, height: 450 }, tag, logs);
const ev = (p, c) => p.evaluate(c).catch((e) => "ERR " + e.message.slice(0, 300));
const info = async (p) => { const r = await ev(p, "JSON.stringify(G.net.info())"); try { return JSON.parse(r); } catch (e) { console.log("info err", r); return {}; } };
const shot = (p, n) => p.screenshot({ path: `/data/liminal_rush/shots/mp/${n}.png` });
const dbg = (p, cmd, a = {}) => ev(p, `G.net.dbg(${JSON.stringify(cmd)}, ${JSON.stringify(a)})`);
const lay = async (p, n) => { const c = await check(p); ok(!c.ov.length && !c.out.length, n + ": no UI overlap/clipping" + (c.ov.length || c.out.length ? " " + JSON.stringify(c.ov.concat(c.out)).slice(0, 240) : "")); };
const until = async (p, pred, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const i = await info(p); try { if (pred(i)) return i; } catch (e) {} await sleep(150); } return null; };

const A = await mkPage("A"), B = await mkPage("B");
// --- lobby
const code = await uiCreate(A, "alice", "localhost:" + PORT); ok(/^[A-Z0-9]{5,6}$/.test(code || ""), "A created room via CREATE screen: " + code);
await shot(A, "01_lobby_host");
const bot = await createBot(WS, "bot"); bot.send({ t: "join", v: 1, code, name: "ROBO" }); await bot.wait((x) => x.room);
ok(await uiJoin(B, "bob", "localhost:" + PORT, code), "B joined via JOIN screen"); await sleep(600);
const lb = await lobby(B), names = lb.pl.map((p) => p.n).join(","); ok(/ALICE/.test(names) && /BOB/.test(names) && /ROBO/.test(names), "lobby lists 3 players: " + names);
const tx = (await texts(B)).join(" | "); ok(/3\/5/.test(tx), "lobby shows 3/5"); ok(tx.includes(code), "lobby shows the room code (needed to invite; hidden once the run starts)");
await pressWhen(B, "bReady"); bot.send({ t: "ready", on: true }); await sleep(500); await shot(B, "02_lobby_ready");
ok(await hasItem(A, "bStart"), "host sees START"); ok(!(await hasItem(B, "bStart")), "guest has no START");
const ckL = await check(B); ok(!ckL.ov.length && !ckL.out.length, "lobby layout clean " + JSON.stringify(ckL.ov.concat(ckL.out)).slice(0, 200));
await pressWhen(A, "bReady");
const ia = await until(A, (i) => i.run && i.mode === "play", 8000), ib = await until(B, (i) => i.run && i.mode === "play", 8000);
ok(ia && ib, "both clients entered the run");
await dbg(A, "godall", { on: true }); await dbg(A, "cycle");
await sleep(2500);
let a = await info(A), b = await info(B);
ok(a.ti === b.ti && a.hashOk && b.hashOk, `same zone ti=${a.ti}/${b.ti} hashOk=${a.hashOk}/${b.hashOk}`);
ok(a.rp.length === 2 && b.rp.length === 2, "each client sees 2 remote players");
await shot(A, "03_run_A"); await shot(B, "04_run_B"); await lay(A, "MP HUD A"); await lay(B, "MP HUD B");
{ const t = (await texts(A)).join(" | "); ok(!t.includes(code), "no room code in the MP HUD"); ok(!/\d+\s*(MS|МС)\b/.test(t), "no exact ping number in the MP HUD"); }
// --- movement / interpolation: B walks forward, A should see it
await ev(B, "G.net.freeYaw()"); await sleep(300); const b0 = (await info(B)).pos;
await ev(B, "G.key('KeyW', true)"); await sleep(1500); await ev(B, "G.key('KeyW', false)"); await sleep(900);
const b1 = (await info(B)).pos, seenA1 = (await info(A)).rp.find((r) => r.id === b.id);
const mv = Math.hypot(b1[0] - b0[0], b1[2] - b0[2]), err = Math.hypot(seenA1.x - b1[0], seenA1.z - b1[2]);
ok(mv > 2, "B moved " + mv.toFixed(2) + "m (client prediction)"); ok(err < 0.6, "A's view of B matches B within " + err.toFixed(2) + "m (interp)");
ok((await info(B)).err < 0.5, "B reconciliation error small: " + (await info(B)).err);
// --- shooting: spawn enemies in front of A and fire
await dbg(A, "nospawn", { on: true }); await dbg(A, "killall"); await sleep(400);
bot.brain = "idle"; const k0 = (await info(A)).ms[0]; for (let k = 0; k < 6 && (await info(A)).en < 1; k++) { await dbg(A, "spawn", { n: 3, d: 5 + (k % 3) }); await sleep(800); }
for (let t = 0; t < 40; t++) { await ev(A, "G.net.aim() ? G.fire(true) : G.fire(false)"); await sleep(150); } await ev(A, "G.fire(false)"); await sleep(600);
bot.brain = "fight"; a = await info(A); ok(a.ms[0] > k0, "A killed enemies (server-confirmed): " + k0 + " -> " + a.ms[0]); await shot(A, "05_after_shoot");
// --- LOST TAPE (co-op): the server spawns a cassette, A grabs it, regular enemies freeze for everyone
bot.brain = "idle"; // the bot would shoot the test enemies
for (let k = 0; k < 6 && (await info(B)).en < 2; k++) { await dbg(A, "spawn", { n: 4, d: 7 + (k % 3) * 2 }); await sleep(700); }
await dbg(A, "hold"); await until(A, (i) => i.pend < 0, 8000); // no regular zone change may clear the cassette during this check
await dbg(A, "tape", { d: 3 }); const tpB = await until(B, (i) => i.tape, 4000); ok(!!tpB, "B sees the cassette spawned near A"); await sleep(300); await shot(A, "05b_tape_A");
{ await sleep(700); ok(!!(await info(A)).tape, "v1.4: the cassette is not picked up automatically"); const k = await ev(A, "G.tape.aim()"); ok(k === "tape", "A looks at the cassette ([E] hint)");
  if (k === "tape") { await ev(A, "G.key('KeyE', true)"); await sleep(120); await ev(A, "G.key('KeyE', false)"); } else await dbg(A, "tape", { d: 0, grab: 1 }); }
const fzB = await until(B, (i) => i.frz > 1.5 && !i.tape, 4000), fzA = (await until(A, (i) => i.frz > 1, 2000)) || (await info(A)); // each client enters the freeze on its own render clock (interpolation delay)
ok(!!fzB && fzA.frz > 1, "tape grabbed by A -> enemies frozen on both clients (A " + fzA.frz + "s, B " + (fzB && fzB.frz) + "s)");
ok((fzB ? fzB.feed : []).length >= 0 && fzA.ms[5] >= 150, "tape bonus counted in A's score (" + fzA.ms[5] + ")");
const enPos = (p) => ev(p, "JSON.stringify(G.EN.map((e) => [e.id, +e.x.toFixed(2), +e.z.toFixed(2)]))").then((r) => JSON.parse(r));
await sleep(500); // let B render a couple of frames inside the freeze (swiftshader runs at 1–3 fps)
const ep0 = await enPos(B); await sleep(1000); const ep1 = await enPos(B); await shot(B, "05c_tape_pause_B");
const mvMax = Math.max(0, ...ep1.map((q) => { const o = ep0.find((r) => r[0] === q[0]); return o ? Math.hypot(q[1] - o[1], q[2] - o[2]) : 0; }));
ok(ep0.length > 0 && mvMax < 0.05, "enemies stand still during the freeze (" + ep0.length + " enemies, max move " + mvMax.toFixed(3) + "m)");
await dbg(A, "spawn", { n: 4, d: 10 }); // fresh enemies spawned during the freeze must stay put, then chase once it ends
const unf = await until(B, (i) => i.frz === 0, 5000); const epU = await enPos(B); await sleep(2200); const ep2 = await enPos(B);
const mv2 = Math.max(0, ...ep2.map((q) => { const o = epU.find((r) => r[0] === q[0]); return o ? Math.hypot(q[1] - o[1], q[2] - o[2]) : 0; }));
ok(!!unf && mv2 > 0.2, "▶ PLAY: enemies move again after the freeze (max move " + mv2.toFixed(2) + "m)");
await dbg(A, "killall"); bot.brain = "fight";
// --- RUSH
await dbg(A, "rush"); await sleep(300); await ev(A, "G.key('KeyV', true)"); await sleep(100); await ev(A, "G.key('KeyV', false)"); await sleep(700);
a = await info(A); b = await info(B); ok(a.ru[1] > 0 && a.ru[1] === b.ru[1], "RUSH active & synced until=" + a.ru[1]); await shot(A, "06_rush_A"); await shot(B, "07_rush_B");
// --- ping (MMB)
await ev(B, "G.key('Mouse1', true)"); await sleep(80); await ev(B, "G.key('Mouse1', false)"); ok(!!(await until(A, (i) => i.pings >= 1, 3000)), "A sees B's ping"); await shot(A, "08_ping");
// --- DOWNED / revive
await dbg(A, "godall", { on: false }); await dbg(A, "down"); await sleep(700);
// a medkit dropped next to the (god-mode, full-HP) A is picked up the moment A is downed and revives A (server updatePicks -> doRevive);
// a medkit is taken once per player, so down A again in that case
if (!(await info(A)).downed) { console.log("note: A was revived by a nearby medkit, downing again"); await dbg(A, "down"); await sleep(700); }
a = await info(A); b = await info(B); ok(a.downed && b.rp.find((r) => r.id === a.id).fl & 4, "A downed, B sees it"); await shot(A, "09_downed_A"); await shot(B, "10_downed_seen_B"); await lay(A, "DOWNED HUD"); await lay(B, "teammate DOWNED HUD");
await ev(A, "G.key('KeyW', true)"); await sleep(800); await ev(A, "G.key('KeyW', false)"); a = await info(A);
await dbg(B, "tp", { x: a.pos[0] + 0.9, z: a.pos[2] }); await sleep(600); await ev(B, "G.key('KeyE', true)"); await sleep(1500); await shot(B, "11_reviving_B");
const rv = await until(A, (i) => !i.downed, 4000); await ev(B, "G.key('KeyE', false)"); ok(!!rv, "B revived A by holding E (hp=" + (rv && rv.hp) + ")"); await sleep(300); await shot(A, "12_revived_A");
await dbg(A, "godall", { on: true }); await dbg(A, "nospawn", { on: false });
// --- scoreboard
await ev(A, "G.key('Tab', true)"); await sleep(400); await shot(A, "13_scoreboard"); await lay(A, "TAB scoreboard"); await ev(A, "G.key('Tab', false)");
// --- all zones
const idle = () => until(A, (i) => i.pend < 0 && i.wave < 0 && !i.res, 20000);
for (const ti of [1, 2, 3, 4, 5, 0]) {
  await idle(); await dbg(A, "zone", { ti }); const z = await until(A, (i) => i.ti === ti, 9000), zb = await until(B, (i) => i.ti === ti, 3000);
  ok(z && zb && z.hashOk && zb.hashOk, "zone " + ti + " on both clients"); await sleep(600); await shot(B, "14_zone" + ti);
}
await idle(); await dbg(A, "wave"); const wv = await until(A, (i) => i.ti === 6, 25000); ok(!!wv, "tidal wave -> flooded zone 6"); await sleep(800); await shot(A, "15_flood"); ok((await info(B)).ti === 6, "B also flooded");
const sf = await until(A, (i) => i.ti !== 6, 30000); ok(!!sf, "surfaced to " + (sf && sf.ti));
// --- boss: storm zone, enrage, kill, results, next loop
await idle(); await dbg(A, "boss"); const st7 = await until(A, (i) => i.ti === 7, 30000); ok(!!st7, "ceiling breach -> storm zone 7");
const bs = await until(A, (i) => i.boss && i.boss.st !== "descend", 15000); ok(!!bs, "boss spawned (hp " + (bs && bs.boss.max) + ")"); await shot(A, "16_boss_A"); await shot(B, "17_boss_B"); await lay(A, "boss HUD");
await dbg(A, "bosshp", { f: 0.49 }); const en = await until(B, (i) => i.boss && i.boss.enr, 6000); ok(!!en, "enrage synced to B"); await sleep(800); await shot(B, "18_enraged");
await dbg(A, "bosshp", { f: 0.003 }); await dbg(A, "killall"); await dbg(A, "nospawn", { on: true });
// keep re-aiming at the (moving) boss and pulling the trigger until the server reports the results
const shootBoss = (on) => `{const b=G.S.boss; if(b){const dx=b.x-G.P.x, dz=b.z-G.P.z; G.look(Math.atan2(-dx,-dz), Math.max(0.1, Math.min(0.7, Math.atan2((b.y||0)+2.2-(G.P.y+1.6), Math.hypot(dx,dz)))));} G.fire(${on})}`;
let rs = null; for (let k = 0; k < 60 && !rs; k++) { await ev(A, shootBoss(k % 2 === 0)); await ev(B, shootBoss(k % 2 === 0)); await sleep(250); const ia = await info(A); if (ia.res) rs = ia; }
await ev(A, "G.fire(false)"); await ev(B, "G.fire(false)"); ok(!!rs, "boss killed -> results screen");
await sleep(1500); await shot(A, "19_results_A"); await shot(B, "20_results_B"); await lay(A, "victory/results A"); await lay(B, "victory/results B");
await ev(B, "G.key('Enter', true)"); await sleep(100); await ev(B, "G.key('Enter', false)"); ok(!!(await until(A, (i) => i.votes >= 1, 3000)), "B's vote visible to A"); await shot(A, "19b_vote");
await ev(A, "G.key('Enter', true)"); await sleep(100); await ev(A, "G.key('Enter', false)");
const nx = await until(A, (i) => !i.res && i.loop === 1, 8000); ok(!!nx, "next loop started (loop " + (nx && nx.loop) + ")"); await sleep(1500); await shot(A, "21_loop2");
// --- team wipe -> defeat -> restart
await dbg(A, "nospawn", { on: true }); await dbg(A, "downall"); const df = await until(A, (i) => i.def, 6000); ok(!!df, "team wipe -> defeat screen"); await sleep(1000); await shot(B, "22_defeat"); await lay(B, "defeat screen");
bot.send({ t: "nx" }); await ev(A, "G.key('Enter', true)"); await sleep(100); await ev(A, "G.key('Enter', false)"); await ev(B, "G.key('Enter', true)"); await sleep(100); await ev(B, "G.key('Enter', false)");
const rr = await until(A, (i) => !i.def && i.mode === "play" && !i.downed, 15000); ok(!!rr, "restart after defeat"); await sleep(1500); await shot(A, "23_restart");
// --- reconnect: kill B's socket, it should resume within grace
await ev(B, "G.net.NET.ws.close()"); await sleep(400); ok((await info(B)).recon, "B reconnecting state"); await shot(B, "24_reconnecting"); await lay(B, "reconnecting HUD");
const rc = await until(B, (i) => !i.recon && i.run, 10000); ok(!!rc, "B resumed session"); await sleep(1500);
b = await info(B); ok(b.rp.length === 2 && b.hashOk, "B back in sync after resume"); await shot(B, "25_resumed");
// --- pause overlay in MP doesn't stop the world
// --- leave: B leaves, A's feed shows it; host lobby
await B.bringToFront(); await B.keyboard.press("KeyP"); ok(await waitScr(B, "pause", 4000), "B opened the pause menu (MP: world keeps running)");
ok((await info(B)).run, "MP pause does not stop the run"); await sleep(400); await shot(B, "26_pause_B");
await pressWhen(B, "pNet"); ok(await waitScr(B, "net", 4000), "network sub-menu opens from pause"); await sleep(400); await shot(B, "27_net_B");
const ntx = (await texts(B)).join(" | "); ok(!ntx.includes(code), "room code hidden in network menu until 'show code'");
await pressWhen(B, "nShow"); let shown = false; for (let k = 0; k < 30 && !shown; k++) { await sleep(150); shown = (await texts(B)).join(" | ").includes(code); } ok(shown, "room code shown on demand");
await pressWhen(B, "nBack"); await waitScr(B, "pause", 4000);
await pressWhen(B, "bQuit"); await sleep(800); ok((await info(B)).mode === "menu", "B left to menu");
const fa = await until(A, (i) => i.rp.length === 1, 5000); ok(!!fa, "A sees B left");
const errs = logs.filter((l) => !/WebGL|GPU stall|Automatic fallback|swiftshader|AudioContext/i.test(l)); ok(errs.length === 0, "no console errors (" + errs.length + ")"); if (errs.length) console.log(errs.slice(0, 15).join("\n"));
console.log("SUMMARY " + res.filter((r) => r[0]).length + "/" + res.length);
bot.close(); await browser.close(); process.exit(0);
