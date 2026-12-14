// iPhone Safari has no element Fullscreen API: the settings row must still appear and use the CSS/Add-to-Home-Screen
// fallback. Chromium with an iPhone UA and the fullscreen methods removed reproduces that platform limitation.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "shots", "touch");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
execFileSync(process.execPath, ["build.js"], { cwd: ROOT, stdio: "ignore" });
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });
const context = await browser.newContext({
  viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
});
await context.addInitScript(() => {
  for (const [obj, key] of [[Element.prototype, "requestFullscreen"], [Element.prototype, "webkitRequestFullscreen"], [Document.prototype, "exitFullscreen"], [Document.prototype, "webkitExitFullscreen"]]) {
    try { Object.defineProperty(obj, key, { configurable: true, value: undefined }); } catch (e) {}
  }
});
const page = await context.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto(pathToFileURL(path.join(ROOT, "index.html")).href + "?touch&test&lang=ru");
await page.waitForFunction(() => window.G && G.ui && G.ui.scr === "main", null, { timeout: 20000 });
const frames = (n = 3) => page.evaluate((n) => new Promise((res) => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const info = () => page.evaluate(() => G.touch.info());

const start = await info();
ok(start.ios === true && start.fullMode === "ios" && start.canFull === true && start.full === false, "iPhone: fullscreen row is offered via the iOS fallback (mode " + start.fullMode + ")");
const meta = await page.evaluate(() => ({
  apple: document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.content,
  mobile: document.querySelector('meta[name="mobile-web-app-capable"]')?.content,
  bar: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.content,
}));
ok(meta.apple === "yes" && meta.mobile === "yes" && meta.bar === "black-translucent", "Add to Home Screen launches standalone (" + JSON.stringify(meta) + ")");

await page.evaluate(() => G.ui.go("settings"));
await frames(3);
const settings = await page.evaluate(() => {
  const it = G.ui.items().find((i) => i.id === "sTFull");
  return { row: !!it, hid: it ? !!it.hid : true, text: G.ui.texts().filter((t) => /ПОЛНЫЙ ЭКРАН|ДОМОЙ/.test(t)) };
});
ok(settings.row, "settings shows the fullscreen row on iPhone (" + JSON.stringify(settings.text) + ")");
const c1 = await page.evaluate(() => G.ui.check());
ok(!c1.ov.length && !c1.out.length, "settings layout is clean on iPhone");
await page.screenshot({ path: path.join(OUT, "ios_settings.png") });

await page.evaluate(() => G.ui.press("sTFull"));
await frames(4);
const on = await page.evaluate(() => ({ i: G.touch.info(), cls: document.documentElement.classList.contains("fs-ios"), h: document.body.style.height }));
ok(on.i.full === true && on.cls && on.h !== "", "settings toggle enters the iOS fullscreen mode (class + scroll range)");
await page.screenshot({ path: path.join(OUT, "ios_full_on.png") });
await page.evaluate(() => G.ui.press("sTFull"));
await frames(4);
const off = await page.evaluate(() => ({ i: G.touch.info(), cls: document.documentElement.classList.contains("fs-ios"), h: document.body.style.height }));
ok(off.i.full === false && !off.cls && off.h === "", "settings toggle leaves the iOS fullscreen mode");
const c2 = await page.evaluate(() => G.ui.check());
ok(!c2.ov.length && !c2.out.length, "settings layout stays clean after toggling");
ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ").slice(0, 500) : ""));
await browser.close();
