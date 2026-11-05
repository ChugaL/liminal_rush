// host returns everyone to the lobby from the in-game menu, then starts a new run; plus solo still works from file:// without a server
import { createBot, sleep } from "./botlib.mjs";
import { launch, mkPage, uiCreate, pressWhen, waitScr, status, press } from "./uilib.mjs";
const PORT = process.env.PORT || 8099; const ok = (c, m) => console.log((c ? "PASS " : "FAIL ") + m);
const browser = await launch(); const errs = []; const mk = (url) => mkPage(browser, url, { width: 640, height: 360 }, "", errs);
const A = await mk(`http://localhost:${PORT}/?test`);
const code = await uiCreate(A, "host");
const bot = await createBot(`ws://localhost:${PORT}/ws`, "bot"); bot.send({ t: "join", v: 1, code, name: "Mate" }); await bot.wait((x) => x.room);
await pressWhen(A, "bStart"); await sleep(3000); ok(await A.evaluate("G.S.mode === 'play' && G.net.NET.run"), "host START (bot not ready) -> run");
await A.bringToFront(); await A.keyboard.press("KeyP"); await waitScr(A, "pause", 4000); await pressWhen(A, "bLobby"); await waitScr(A, "lobby", 6000);
ok(await A.evaluate("G.S.mode === 'lobby' && !G.net.NET.run"), "host 'back to lobby' -> everyone in lobby"); await bot.wait((x) => x.room.st === "lobby", 3000).then(() => ok(true, "bot sees lobby"), () => ok(false, "bot sees lobby"));
bot.kf = null; bot.send({ t: "ready", on: true }); await pressWhen(A, "bReady"); await bot.wait((x) => x.kf, 6000).catch(() => {}); await sleep(1500);
ok(await A.evaluate("G.S.mode === 'play' && G.net.NET.run"), "second run started after READY");
await A.keyboard.press("KeyP"); await waitScr(A, "pause", 4000); await pressWhen(A, "bQuit"); await sleep(600); ok(await A.evaluate("G.S.mode === 'menu' && !G.net.NET.on"), "leave room -> main menu");
// solo from file:// (no server at all)
const S = await mk("file:///data/liminal_rush/index.html?test");
await pressWhen(S, "mSolo"); await sleep(1500); ok(await S.evaluate("G.S.mode === 'play' && !G.net.NET.on && G.EN.length > 0"), "SOLO from file:// without server");
await S.evaluate("G.P.hp = 1; G.god(false)"); await S.evaluate("for (const e of G.EN) { e.x = G.P.x + 0.6; e.z = G.P.z; }"); await sleep(4000);
const md = await S.evaluate("G.S.mode"); ok(md === "over" || md === "play", "solo damage/death flow (mode " + md + ")");
await waitScr(S, "over", 6000); if ((await S.evaluate("G.ui.scr")) === "over") await pressWhen(S, "bMenu"); else { await S.bringToFront(); await S.keyboard.press("KeyP"); await waitScr(S, "pause", 4000); await pressWhen(S, "bQuit"); } await sleep(400); ok(await S.evaluate("G.S.mode === 'menu'"), "solo back to menu");
await pressWhen(S, "mCreate"); await waitScr(S, "create"); await S.evaluate("G.ui.set('server', 'localhost:1')"); await pressWhen(S, "bCreate"); await sleep(5000); const st = await status(S); ok(/ОДИНОЧНАЯ ИГРА ДОСТУПНА/.test(st), "no server -> friendly error, solo still available: " + st);
await S.screenshot({ path: "/data/liminal_rush/shots/mp/60_no_server.png" });
ok(errs.length === 0, "no console errors " + errs.slice(0, 3).join(" | "));
bot.close(); await browser.close(); process.exit(0);
