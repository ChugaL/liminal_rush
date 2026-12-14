// 5 real browser clients in one room + a 6th that must be rejected (small viewports to keep software GL usable)
import { sleep } from "./botlib.mjs";
import { launch, mkPage, uiCreate, uiJoin, lobby, status, scr, pressWhen, check, texts } from "./uilib.mjs";
process.env.LR_LANG = process.env.LR_LANG || "ru";
const PORT = process.env.PORT || 8099; const ok = (c, m) => console.log((c ? "PASS " : "FAIL ") + m);
const browser = await launch();
const errs = []; const pages = [];
const mk = (i) => mkPage(browser, `http://localhost:${PORT}/?test`, { width: 480, height: 270 }, "p" + (i + 1), errs);
for (let i = 0; i < 6; i++) pages.push(await mk(i));
const code = await uiCreate(pages[0], "p1"); ok(!!code, "p1 created room");
for (let i = 1; i < 5; i++) { ok(await uiJoin(pages[i], "p" + (i + 1), "", code), "p" + (i + 1) + " joined"); }
let lb = null, t55 = false; for (let k = 0; k < 40 && !(lb && lb.pl.length === 5 && t55); k++) { await sleep(250); lb = await lobby(pages[4]); t55 = (await texts(pages[4])).join(" ").includes("5/5"); }
ok(lb.pl.length === 5 && t55, "5 browsers in lobby (5/5)");
for (let i = 0; i < 5; i++) { const c = await check(pages[i]); ok(!c.ov.length && !c.out.length, "lobby p" + (i + 1) + " layout clean at 480x270" + (c.ov.length ? " " + JSON.stringify(c.ov).slice(0, 200) : "")); }
await pages[0].screenshot({ path: "/data/liminal_rush/shots/mp/39_lobby_five.png" });
await uiJoin(pages[5], "p6", "", code); await sleep(1500);
const st6 = await status(pages[5]); ok(/ЗАПОЛНЕНА/.test(st6) && (await scr(pages[5])) !== "lobby", "6th browser rejected: " + st6);
await pages[5].screenshot({ path: "/data/liminal_rush/shots/mp/39b_room_full.png" });
for (let i = 0; i < 5; i++) await pressWhen(pages[i], "bReady");
await sleep(6000);
const infos = []; for (let i = 0; i < 5; i++) infos.push(JSON.parse(await pages[i].evaluate("JSON.stringify(G.net.info())")));
ok(infos.every((x) => x.run && x.mode === "play"), "all 5 browsers in the run");
ok(infos.every((x) => x.rp.length === 4), "each sees 4 teammates (" + infos.map((x) => x.rp.length).join(",") + ")");
ok(infos.every((x) => x.ti === infos[0].ti && x.hashOk), "same zone everywhere (ti " + infos[0].ti + ")");
ok(infos.every((x) => Math.abs(x.ne - infos[0].ne) <= 2), "enemy counts consistent (" + infos.map((x) => x.ne).join(",") + ")");
for (let i = 0; i < 5; i++) { await pages[i].screenshot({ path: `/data/liminal_rush/shots/mp/40_five_p${i + 1}.png` }); const c = await check(pages[i]); ok(!c.ov.length && !c.out.length, "5-player HUD p" + (i + 1) + " layout clean" + (c.ov.length ? " " + JSON.stringify(c.ov).slice(0, 200) : "")); }
await pages[0].evaluate("G.key('Tab', true)"); await sleep(600); await pages[0].screenshot({ path: "/data/liminal_rush/shots/mp/41_five_tab.png" }); { const c = await check(pages[0]); ok(!c.ov.length && !c.out.length, "5-player TAB table clean"); } await pages[0].evaluate("G.key('Tab', false)");
ok(errs.length === 0, "no console errors " + errs.slice(0, 3).join(" | "));
await browser.close(); process.exit(0);
