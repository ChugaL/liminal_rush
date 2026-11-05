// browser joins mid-run: spectates a teammate, then spawns on the next zone transition
import { createBot, sleep } from "./botlib.mjs";
import { launch, mkPage, uiJoin, scr, check } from "./uilib.mjs";
const PORT = process.env.PORT || 8099; const ok = (c, m) => console.log((c ? "PASS " : "FAIL ") + m);
const bot = await createBot(`ws://localhost:${PORT}/ws`, "bot", { brain: "walk" }); bot.send({ t: "create", v: 1, name: "Runner" }); await bot.wait((x) => x.room);
bot.send({ t: "ready", on: true }); await bot.wait((x) => x.kf); bot.send({ t: "dbg", cmd: "godall", on: true }); bot.send({ t: "dbg", cmd: "cycle" }); await sleep(1500);
const browser = await launch(); const errs = [];
const A = await mkPage(browser, `http://localhost:${PORT}/?test&room=${bot.room.code}`, { width: 800, height: 450 }, "A", errs);
ok((await scr(A)) === "join" && (await A.evaluate("G.ui.UI.f.code")) === bot.room.code, "?room= link opens JOIN with the code prefilled");
await uiJoin(A, "late");
// a natural zone shift spawns the spectator, so sample the spectating state as soon as it appears
const inf = async () => JSON.parse(await A.evaluate("JSON.stringify(G.net.info())"));
let i = null, specOk = null, camD = -1; for (let k = 0; k < 40; k++) { i = await inf(); if (i.run && i.spec && i.mode === "play") { specOk = i; const cam = await A.evaluate("[G.P.x, G.P.z]"), r = i.rp[0]; if (r) camD = Math.hypot(cam[0] - r.x, cam[1] - r.z); if (camD >= 0 && camD < 1.5) break; } else if (specOk) break; await sleep(150); }
ok(!!specOk, "joined mid-run as spectator (run " + i.run + ", spec " + i.spec + ", mode " + i.mode + ", scr " + (await scr(A)) + ")");
ok(camD >= 0 && camD < 1.5, "spectator camera follows teammate (" + camD.toFixed(2) + "m)");
await A.screenshot({ path: "/data/liminal_rush/shots/mp/50_spectator.png" }); { const c = await check(A); ok(!c.ov.length && !c.out.length, "spectator HUD layout clean"); }
bot.send({ t: "dbg", cmd: "skip" }); let sp = null; for (let k = 0; k < 60 && !sp; k++) { await sleep(500); i = JSON.parse(await A.evaluate("JSON.stringify(G.net.info())")); if (!i.spec && !i.dead) sp = i; }
ok(!!sp, "spawned into the run on the zone transition (ti " + (sp && sp.ti) + ", hp " + (sp && sp.hp) + ")"); await sleep(1500); await A.screenshot({ path: "/data/liminal_rush/shots/mp/51_spawned.png" });
ok(errs.length === 0, "no console errors " + errs.slice(0, 3).join(" | "));
bot.close(); await browser.close(); process.exit(0);
