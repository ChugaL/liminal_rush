// Phone/tablet landscape layouts with touch controls: menu and in-game HUD must fit and stay uiCheck-clean.
// Screenshots land in shots/touch/. Runs from file:// with ?touch&test (fast software profile).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "..");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = path.join(ROOT, "shots", "touch");
const SIZES = [[844, 390], [932, 430], [667, 375], [640, 360], [1024, 768]];
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };

execFileSync(process.execPath, ["build.js"], { cwd: ROOT, stdio: "ignore" });
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto(pathToFileURL(path.join(ROOT, "index.html")).href + "?touch&test");
await page.waitForFunction(() => window.G && G.ui && G.ui.scr === "main", null, { timeout: 20000 });

const frames = (n = 3) => page.evaluate((n) => new Promise((res) => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const framesOf = (p, n = 3) => p.evaluate((n) => new Promise((res) => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const check = () => page.evaluate(() => G.ui.check());
const checkOf = (p) => p.evaluate(() => G.ui.check());
const kind = (c, tag) => ok(!c.ov.length && !c.out.length, tag + " clean (" + c.W + "x" + c.H + " k" + c.k + ")" + (c.ov.length || c.out.length ? " " + JSON.stringify([c.ov, c.out]).slice(0, 300) : ""));
const shot = (name) => page.screenshot({ path: path.join(OUT, name + ".png") });

for (const [w, h] of SIZES) {
  await page.setViewportSize({ width: w, height: h });
  await frames(4);
  const info = await page.evaluate(() => G.touch.info());
  ok(info.k >= 2, w + "x" + h + ": touch UI scale k" + info.k + " (" + info.W + "x" + info.H + ")");
  await page.evaluate(() => G.ui.go("main"));
  await frames(3);
  const c1 = await check();
  kind(c1, w + "x" + h + " main");
  await shot("layout_" + w + "x" + h + "_main");
  await page.evaluate(() => G.ui.go("settings"));
  await frames(3);
  const hasTouchRows = await page.evaluate(() => ["sTSens", "sTSize"].every((id) => G.ui.items().some((i) => i.id === id)));
  ok(hasTouchRows, w + "x" + h + " settings has touch rows");
  await page.evaluate(() => G.touch.assist(3)); await frames(2);
  ok(await page.evaluate(() => G.touch.info().assist === 3 && G.ui.texts().includes("АВТООГОНЬ")), w + "x" + h + " settings offers the auto-fire mode");
  await shot("settings_autofire_" + w + "x" + h);
  await page.evaluate(() => G.touch.assist(2)); await frames(2);
  const settingsPaged = await page.evaluate(() => G.ui.items().some((i) => i.id === "sTDn"));
  ok(settingsPaged, w + "x" + h + " settings has touch page buttons");
  if (settingsPaged) {
    await page.evaluate(() => G.ui.press("sTDn")); await frames(2);
    ok(await page.evaluate(() => { const i = G.ui.items().find((i) => i.id === "sTSens"); return !!i && i.y < 0; }), w + "x" + h + " settings page down hides the first rows");
    await page.evaluate(() => G.ui.press("sTUp")); await frames(2);
    ok(await page.evaluate(() => { const i = G.ui.items().find((i) => i.id === "sTSens"); return !!i && i.y > 0; }), w + "x" + h + " settings page up returns");
  }
  kind(await check(), w + "x" + h + " settings");
  await shot("layout_" + w + "x" + h + "_settings");
  await page.evaluate(() => G.ui.go("controls")); await frames(2);
  await page.evaluate(() => G.ui.key("Escape")); await frames(1);
  await page.evaluate(() => G.ui.go("controls")); await frames(3);
  const ctl = await page.evaluate(() => G.ui.texts());
  ok(ctl.includes("ЛЕВЫЙ СТИК") && ctl.includes("ПРАВЫЙ ОБЗОР"), w + "x" + h + " controls lists touch scheme");
  const controlsPaged = await page.evaluate(() => G.ui.items().some((i) => i.id === "cDn"));
  ok(controlsPaged || ctl.includes("II"), w + "x" + h + " controls shows the whole touch list or page buttons");
  if (controlsPaged) {
    await page.evaluate(() => G.ui.press("cDn")); await frames(2);
    ok(await page.evaluate(() => G.ui.texts().some((t) => t.includes("▲"))), w + "x" + h + " controls page down");
    await page.evaluate(() => G.ui.press("cUp")); await frames(2);
  }
  kind(await check(), w + "x" + h + " controls");
  await shot("layout_" + w + "x" + h + "_controls");
  await page.evaluate(() => { G.start(); G.god(true); G.noSpawn(true); G.clear(); G.S.banner = null; });
  await frames(3);
  const c2 = await check();
  kind(c2, w + "x" + h + " HUD");
  await shot("layout_" + w + "x" + h + "_play");
  await page.evaluate(() => G.menu());
  await frames(2);
}

const i1 = await page.evaluate(() => G.touch.info());
ok(typeof i1.full === "boolean" && typeof i1.canFull === "boolean", "fullscreen state/API is exposed (full " + i1.full + ", canFull " + i1.canFull + ")");
ok(!i1.portrait, "landscape viewport is not portrait");
await page.evaluate(() => { G.start(); G.god(true); G.noSpawn(true); G.clear(); });
await frames(3);
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForFunction(() => G.touch.info().portrait, null, { timeout: 5000 });
await frames(3);
ok(await page.evaluate(() => G.S.mode === "pause" && G.ui.scr === "pause"), "portrait pauses solo and shows the rotate overlay");
ok(await page.evaluate(() => G.touch.info().rotDraw > 0), "rotate overlay is drawn");
kind(await check(), "390x844 portrait overlay");
await shot("portrait_rotate");
await page.setViewportSize({ width: 844, height: 390 });
await page.waitForFunction(() => !G.touch.info().portrait, null, { timeout: 5000 });
await frames(3);
ok(await page.evaluate(() => G.ui.scr === "pause"), "landscape returns to the pause menu");

await page.evaluate(() => G.ui.go("settings")); await frames(3);
const fullItem = await page.evaluate(() => { const it = G.ui.items().find((i) => i.id === "sTFull"); if (!it) return null; const k = G.ui.UI.k; return { x: (it.x + it.w / 2) * k, y: (it.y + it.h / 2) * k }; });
if (fullItem) {
  await page.touchscreen.tap(fullItem.x, fullItem.y); await frames(4);
  const full = await page.evaluate(() => G.touch.info().full);
  console.log("INFO fullscreen request from the settings toggle: " + full);
  if (full) { await page.evaluate(() => G.touch.fullscreen(false)); await frames(2); }
}

const dctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
const dp = await dctx.newPage();
const derrs = [];
dp.on("pageerror", (e) => derrs.push(e.message));
await dp.goto(pathToFileURL(path.join(ROOT, "index.html")).href + "?notouch&test");
await dp.waitForFunction(() => window.G && G.ui && G.ui.scr === "main", null, { timeout: 20000 });
await framesOf(dp, 3);
ok(!(await dp.evaluate(() => G.touch.info())).on, "?notouch keeps the desktop input off");
ok(!(await dp.evaluate(() => G.ui.items().map((i) => i.id))).includes("sTSens"), "desktop main has no touch rows");
kind(await checkOf(dp), "desktop main");
await dp.evaluate(() => G.ui.go("settings")); await framesOf(dp, 3);
ok(!(await dp.evaluate(() => G.ui.items().map((i) => i.id))).includes("sTSens"), "desktop settings has no touch rows");
kind(await checkOf(dp), "desktop settings");
await dp.evaluate(() => G.ui.go("controls")); await framesOf(dp, 3);
ok(!(await dp.evaluate(() => G.ui.texts())).includes("ЛЕВЫЙ СТИК"), "desktop controls keeps the keyboard scheme");
kind(await checkOf(dp), "desktop controls");
await dp.evaluate(() => { G.start(); G.god(true); G.noSpawn(true); G.clear(); }); await framesOf(dp, 3);
kind(await checkOf(dp), "desktop HUD");
ok(derrs.length === 0, "desktop no page errors" + (derrs.length ? ": " + derrs.join(" | ").slice(0, 500) : ""));
await dctx.close();

ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ").slice(0, 500) : ""));
await browser.close();
