// F11 welcome hint: shown once per browser session (sessionStorage) to the connecting player only, never when already
// fullscreen; F11 / Enter / Esc / click dismiss it and are consumed (no pause, no shot); placed in a free band (uiCheck clean).
// Covers: solo start, no repeat after menu / reload, Esc + click consumption, fullscreen, lobby (create), room join, mid-run join.
import { sleep } from "./botlib.mjs";
import { launch, IGNORE, uiCreate, uiJoin, pressWhen, check, waitScr } from "./uilib.mjs";
const PORT = process.env.PORT || 8099, URL = `http://localhost:${PORT}/?test&lang=ru`; // RU copy is what this suite reads
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const browser = await launch(); const errs = [], VP = { width: 960, height: 540 }, BIG = { width: 1920, height: 1080 };
const shot = (p, n) => p.screenshot({ path: `/data/liminal_rush/shots/ui/f11_${n}.png` });
async function open(tag, screen = BIG, url = URL) { // fresh context = fresh browser session (own sessionStorage)
  const ctx = await browser.newContext(screen ? { viewport: VP, screen } : { viewport: VP }); const p = await ctx.newPage();
  p.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !IGNORE.test(m.text())) errs.push(tag + " " + m.type() + ": " + m.text().slice(0, 300)); });
  p.on("pageerror", (e) => errs.push(tag + " PAGEERROR: " + e.message));
  await p.goto(url); await p.waitForFunction(() => window.G && G.ui && (G.ui.scr === "main" || G.ui.scr === "join"), null, { timeout: 15000 }); await sleep(300); return p;
}
const f = async (p) => JSON.parse(await p.evaluate("JSON.stringify(G.f11.info())"));
async function waitShown(p, ms = 5000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const i = await f(p); if (i.st === "on") return i; await sleep(100); } return f(p); }
async function waitGone(p, ms = 3000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const i = await f(p); if (i.st === "done") return i; await sleep(100); } return f(p); }
const clean = async (p, what) => { const c = await check(p); ok(!c.ov.length && !c.out.length, what + " layout clean (uiCheck)" + (c.ov.length || c.out.length ? " " + JSON.stringify([c.ov, c.out]).slice(0, 240) : "")); };
// 1) solo: appears ~0.65 s after the start, in a free band, then Enter closes it (consumed: still playing)
const A = await open("A");
ok((await f(A)).st === "off", "main menu: no hint before a game session starts");
await A.evaluate("G.auto()"); await pressWhen(A, "mSolo"); await sleep(250);
const a0 = await f(A); ok(a0.st === "armed" && a0.why === "sp", "solo start arms the hint (" + a0.st + "/" + a0.why + ")");
const a1 = await waitShown(A); ok(a1.st === "on" && a1.shown === 1 && !a1.fs, "hint visible in solo (" + JSON.stringify({ x: a1.x, y: a1.y, w: a1.w, h: a1.h, compact: a1.compact }) + ")");
await clean(A, "solo + hint"); await shot(A, "01_solo");
const typed = await A.waitForFunction(() => G.ui.texts().some((t) => /F11/.test(t)) && G.ui.texts().some((t) => /ПОЛНОЭКРАННЫЙ/.test(t)), null, { timeout: 4000 }).then(() => true, () => false);
ok(typed, "texts: PRESS F11 / ВКЛЮЧИТЕ ПОЛНОЭКРАННЫЙ РЕЖИМ");
await A.bringToFront(); await A.keyboard.press("Enter"); const a2 = await waitGone(A); ok(a2.st === "done" && a2.how === "key", "Enter closes the hint (" + a2.how + ")");
ok(await A.evaluate("G.S.mode === 'play' && !G.ui.scr"), "Enter was consumed (still playing, no menu)");
// 2) no repeat: back to the menu + new solo game, then a reload in the same session
await A.evaluate("G.ui.go('main'); G.S.mode = 'menu'"); await pressWhen(A, "mSolo"); await sleep(1500); ok((await f(A)).st === "done" && (await f(A)).shown === 1, "second solo game: no repeat");
await A.reload(); await A.waitForFunction(() => window.G && G.ui && G.ui.scr === "main"); await A.evaluate("G.auto()"); await pressWhen(A, "mSolo"); await sleep(1500);
{ const i = await f(A); ok(i.st === "off" && i.seen && i.shown === 0, "after reload (same session): not shown again (seen=" + i.seen + ")"); }
await A.context().close();
// 3) Esc closes and is consumed (no pause menu)
const B = await open("B"); await B.evaluate("G.auto()"); await pressWhen(B, "mSolo"); await waitShown(B);
await B.bringToFront(); await B.keyboard.press("Escape"); const b1 = await waitGone(B); ok(b1.how === "key", "Esc closes the hint");
await sleep(300); ok(await B.evaluate("G.S.mode === 'play' && G.ui.scr !== 'pause'"), "Esc consumed: game not paused");
await B.keyboard.press("Escape"); await sleep(500); ok(await B.evaluate("G.S.mode === 'pause' || G.ui.scr === 'pause'"), "next Esc works normally (pause)"); await B.context().close();
// 4) click closes and is consumed (no shot)
const C = await open("C"); await C.evaluate("G.auto()"); await pressWhen(C, "mSolo"); await waitShown(C);
const sh0 = await C.evaluate("G.S.shotsFired"); await C.mouse.click(480, 300); await sleep(400); const c1 = await waitGone(C);
ok(c1.how === "click" && (await C.evaluate("G.S.shotsFired")) === sh0, "click closes the hint, no shot fired (" + c1.how + ")"); await C.context().close();
// 5) F11 key closes it too (the browser handles fullscreen itself: no preventDefault)
const D = await open("D"); await D.evaluate("G.auto()"); await pressWhen(D, "mSolo"); await waitShown(D); await D.bringToFront(); await D.keyboard.press("F11"); const d1 = await waitGone(D); ok(d1.how === "f11", "F11 closes the hint"); await D.context().close();
// 6) already fullscreen (screen == viewport): never shown
const E = await open("E", null); await E.evaluate("G.auto()"); await pressWhen(E, "mSolo"); await sleep(1800); { const i = await f(E); ok(i.fs && i.st === "off" && i.shown === 0, "fullscreen: hint not shown"); }
await E.context().close();
// 7) co-op: lobby (create), room join, mid-run join — only the connecting player sees it
const H = await open("H"); const code = await uiCreate(H, "HOST"); ok(!!code, "room created " + code);
const h1 = await waitShown(H); ok(h1.st === "on" && h1.why === "lobby", "host: hint in the lobby (" + h1.why + ")"); await clean(H, "lobby + hint"); await shot(H, "02_lobby");
await H.mouse.click(10, 10); await waitGone(H);
const J = await open("J"); ok(await uiJoin(J, "GUEST", "", code), "guest joined the room");
const j1 = await waitShown(J); ok(j1.st === "on" && j1.shown === 1, "guest: own hint after joining"); await clean(J, "guest lobby + hint"); await shot(J, "03_join");
ok((await f(H)).shown === 1 && (await f(H)).st === "done", "host: not shown again when someone joins");
await J.bringToFront(); await J.keyboard.press("Enter"); await waitGone(J);
await H.evaluate("G.auto()"); await pressWhen(H, "bStart"); await sleep(3000); ok(await H.evaluate("G.S.mode === 'play' && G.net.NET.run"), "run started");
const M = await open("M"); ok(await uiJoin(M, "LATE", "", code).then(() => true), "late player joins mid-run");
let m1 = null; for (let i = 0; i < 40 && !(m1 && m1.st === "on"); i++) { await sleep(150); m1 = await f(M); }
ok(m1.st === "on" && await M.evaluate("G.S.mode === 'play' && G.net.NET.run"), "mid-run join: hint shown in-game (" + m1.why + ")"); await sleep(300); await clean(M, "mid-run HUD + hint"); await shot(M, "04_midrun");
ok((await f(H)).shown === 1 && (await f(J)).shown === 1, "others: no repeat for host / guest");
ok(errs.length === 0, "no console errors " + errs.slice(0, 3).join(" | "));
await browser.close(); process.exit();
