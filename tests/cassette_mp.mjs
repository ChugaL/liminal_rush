// КАССЕТНИК with 2 real browser clients: both see the same boss kind, phase (same server phase start), screen mode and
// rewind window; rewind blocks local prediction / firing on both; HUD without overlaps; no console errors. Screenshots in shots/cass/.
// Needs a server with LR_DEBUG=1 (PORT, default 8099) serving the current build.
import fs from "fs"; import path from "path"; import { fileURLToPath } from "url";
import { sleep } from "./botlib.mjs";
import { launch, mkPage as mkP, uiCreate, uiJoin, pressWhen, check, texts } from "./uilib.mjs";
process.env.LR_LANG = process.env.LR_LANG || "ru";
const PORT = process.env.PORT || 8099, HTTP = `http://localhost:${PORT}/?test`;
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "shots", "cass"); fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) { fails++; process.exitCode = 1; } };
const browser = await launch(), logs = [];
const A = await mkP(browser, HTTP, { width: 800, height: 450 }, "A", logs), B = await mkP(browser, HTTP, { width: 800, height: 450 }, "B", logs);
const ev = (p, c) => p.evaluate(c);
const info = async (p) => JSON.parse(await ev(p, "JSON.stringify(G.net.info())"));
const dbg = (p, cmd, a = {}) => ev(p, `G.net.dbg(${JSON.stringify(cmd)}, ${JSON.stringify(a)})`);
const until = async (p, pred, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const i = await info(p); try { if (pred(i)) return i; } catch (e) {} await sleep(120); } return null; };
const face = "(() => { const b = G.S.boss; if (!b) return; G.look(Math.atan2(-(b.x - G.P.x), -(b.z - G.P.z)), 0.35); })()";
const shot = async (p, n) => { await ev(p, face); await sleep(250); await p.screenshot({ path: path.join(OUT, "mp_" + n + ".png") }); };

const code = await uiCreate(A, "kas", "localhost:" + PORT); ok(!!code, "room " + code);
ok(await uiJoin(B, "set", "localhost:" + PORT, code), "B joined"); await sleep(500);
await pressWhen(B, "bReady"); await pressWhen(A, "bReady");
ok((await until(A, (i) => i.run && i.mode === "play", 9000)) && (await until(B, (i) => i.run && i.mode === "play", 9000)), "both in the run");
await dbg(A, "godall", { on: true }); await dbg(A, "nospawn", { on: true }); await sleep(2500); await dbg(A, "killall");
await dbg(A, "boss", { kind: "cassette" });
const fa = await until(A, (i) => i.boss && i.boss.kind === "cassette" && i.boss.st === "fight", 45000), fb = await until(B, (i) => i.boss && i.boss.kind === "cassette" && i.boss.st === "fight", 5000);
ok(fa && fb, "both clients show the landed КАССЕТНИК");
const ta = (await texts(A)).join(" "); ok(/КАССЕТНИК/.test(ta) && !/BONE ARCHON/.test(ta), "boss bar name КАССЕТНИК");
// same phase / phase start / screen on both, sampled across hold -> insert -> rage
let same = 0, n = 0; const seen = new Set();
for (let i = 0; i < 40; i++) { const [x, y] = await Promise.all([info(A), info(B)]); if (x.boss && y.boss) { n++; seen.add(x.boss.ph); if (x.boss.ph === y.boss.ph && x.boss.pms === y.boss.pms && x.boss.scr === y.boss.scr) same++; } await sleep(150); }
ok(n > 30 && same / n > 0.85, "same phase + phase start + screen on both clients (" + same + "/" + n + ", phases " + [...seen].join(",") + ")");
await until(A, (i) => i.boss && i.boss.ph === "rage_play", 8000); await sleep(400);
{ const [x, y] = await Promise.all([info(A), info(B)]); ok(x.ti === y.ti && x.ti >= 0 && x.ti <= 5 && x.hashOk && y.hashOk, "both clients loaded the same tape world (ti " + x.ti + "/" + y.ti + ", grid hash ok " + x.hashOk + "/" + y.hashOk + ")"); }
await shot(A, "A_rage"); await shot(B, "B_rage");
for (const [p, t] of [[A, "A"], [B, "B"]]) { const c = await check(p); ok(!c.ov.length && !c.out.length, t + ": HUD without overlaps during rage (" + (c.ov.concat(c.out).join("; ") || "ok") + ")"); }
// rewind: same window, no prediction / firing on either client
await dbg(A, "cassph", { ph: "pull_tape" });
const ra = await until(A, (i) => i.rw, 5000), rb = await until(B, (i) => i.rw, 3000);
ok(ra && rb && JSON.stringify(ra.rwWin) === JSON.stringify(rb.rwWin) && ra.rwWin, "same rewind window on both " + JSON.stringify(ra && ra.rwWin));
const p0 = (await info(B)).pos; await ev(B, "G.key('KeyW', true); G.fire(true)"); await sleep(900); await ev(B, "G.key('KeyW', false); G.fire(false)");
const p1 = (await info(B)).pos; ok(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) < 1.0, "B cannot walk away during the rewind (moved " + Math.hypot(p1[0] - p0[0], p1[2] - p0[2]).toFixed(2) + " m)");
await shot(A, "A_rewind"); await shot(B, "B_rewind");
const ea = await until(A, (i) => !i.rw && i.boss && i.boss.ph !== "rewind_active", 5000); ok(ea && ["return_tape", "insert"].includes(ea.boss.ph), "rewind ends, the tape returns (" + (ea && ea.boss.ph) + ")");
const s0 = (await info(B)).steps; await sleep(600); ok((await info(B)).steps > s0, "music clock keeps running forward");
ok(!logs.length, "no console errors" + (logs.length ? ": " + logs.slice(0, 3).join(" | ") : ""));
await browser.close(); console.log(fails ? fails + " FAILED" : "ALL PASS"); process.exit();
