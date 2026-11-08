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
const check = () => page.evaluate(() => G.ui.check());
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
  await page.evaluate(() => { G.start(); G.god(true); G.noSpawn(true); G.clear(); G.S.banner = null; });
  await frames(3);
  const c2 = await check();
  kind(c2, w + "x" + h + " HUD");
  await shot("layout_" + w + "x" + h + "_play");
  await page.evaluate(() => G.menu());
  await frames(2);
}

ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ").slice(0, 500) : ""));
await browser.close();
