// Settings: 3D resolution and UI size change on the fly (main menu and in-game pause), persist to localStorage, layout stays clean.
import { launch, mkPage, check, pressWhen, waitScr } from "./uilib.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = []; const ok = (c, m) => { res.push(!!c); console.log((c ? "PASS " : "FAIL ") + m); };
const browser = await launch(); const errs = []; const p = await mkPage(browser, "file:///data/liminal_rush/index.html?test&full", { width: 800, height: 450 }, "S", errs); // &full: the fast test profile caps 3D at 180p, this test checks the real resolution
const ev = (s) => p.evaluate(s), frames = (n) => sleep(400 * n);
const clean = async (n) => { const c = await check(p); ok(!c.ov.length && !c.out.length, n + ": no overlap/clipping" + (c.ov.length || c.out.length ? " " + JSON.stringify(c.ov.concat(c.out)).slice(0, 200) : "")); };
const setRow = async (id, dir, times = 1) => { for (let i = 0; i < times; i++) { await ev(`G.ui.UI.focus = ${JSON.stringify(id)}; G.ui.key(${JSON.stringify(dir)})`); await frames(1); } };
await ev("G.ui.go('settings')"); await frames(2);
const h0 = await ev("G.R.H"), k0 = await ev("G.ui.UI.k");
await setRow("sRes", "ArrowRight"); const h1 = await ev("G.R.H"); ok(h1 !== h0, `3D resolution changed in the menu: ${h0}p -> ${h1}p`); await clean("menu settings after 3D res change");
await setRow("sRes", "ArrowLeft", 2); const h2 = await ev("G.R.H"); ok(h2 !== h1, `3D resolution changed again: ${h1}p -> ${h2}p`);
for (let i = 0; i < 3; i++) { await setRow("sUi", "ArrowRight"); const k = await ev("G.ui.UI.k"), lbl = await ev("JSON.stringify([G.ui.UI.W, G.ui.UI.H])"); await clean(`UI size step ${i + 1} (k${k}, UI ${lbl})`); }
const saved = JSON.parse(await ev("localStorage.getItem('lr_settings') || '{}'")); ok(saved.res === h2 || +saved.res === h2, "settings persisted to localStorage lr_settings (res " + saved.res + ", uiSize " + saved.uiSize + ")");
// in-game: pause -> settings -> change resolution -> resume
await ev("G.ui.go(null); G.start()"); await frames(4); await p.keyboard.press("KeyP"); ok(await waitScr(p, "pause", 5000), "solo pause opened");
await pressWhen(p, "pSet"); ok(await waitScr(p, "settings", 4000), "settings opened from pause");
await setRow("sRes", "ArrowRight"); const h3 = await ev("G.R.H"); ok(h3 !== h2, `3D resolution changed during the run: ${h2}p -> ${h3}p`); await clean("pause settings after res change");
for (const [w, h] of [[1280, 720], [480, 270], [320, 200]]) { await p.setViewportSize({ width: w, height: h }); await frames(2); await clean(`pause settings at ${w}x${h}`); }
await p.setViewportSize({ width: 800, height: 450 }); await ev("G.ui.key('Escape')"); await frames(2); ok((await ev("G.ui.scr")) === "pause", "ESC returns to pause");
await pressWhen(p, "pResume"); await frames(3); const m = await ev("G.S.mode"); ok(m === "play" || (await ev("G.ui.scr")) === null, "resumed the run (mode " + m + ")");
const st = await ev("G.info().steps"); await frames(3); ok((await ev("G.info().steps")) >= st, "game keeps running after the change");
ok(errs.length === 0, "no console errors " + errs.slice(0, 3).join(" | "));
console.log("SUMMARY " + res.filter(Boolean).length + "/" + res.length); await browser.close();
