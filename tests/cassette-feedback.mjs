import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(import.meta.dirname, "..");
const chrome = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(pathToFileURL(path.join(root, "index.html")).href + "?test");
  await page.waitForFunction(() => !!window.G);
  await page.evaluate(() => { G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.3); G.boss("cassette"); G.step(4); G.cass.phase("insert"); G.step(1.7); G.S.warn = null; G.S.banner = null; });
  for (const [name, active, moving] of [["telegraph", false, false], ["active-safe", true, false], ["active-moving", true, true]]) {
    await page.evaluate(({ active, moving }) => {
      const b = G.S.boss; b.attack = "pause_frame"; b.ast = active ? 1.2 : 0.3; b.aim.on = active;
      G.P.vx = moving ? 3 : 0; G.P.vz = 0; G.renderNow();
    }, { active, moving });
    const texts = await page.evaluate(() => G.ui.texts());
    assert(texts.some((t) => t.includes(active ? "\u041d\u0415 \u0414\u0412\u0418\u0413\u0410\u0422\u042c\u0421\u042f" : "\u0417\u0410\u041c\u0420\u0418 \u0427\u0415\u0420\u0415\u0417")), name);
    const check = await page.evaluate(() => G.ui.check());
    assert.deepEqual(check.ov, [], `${name}: HUD overlaps`); assert.deepEqual(check.out, [], `${name}: outside canvas`);
    fs.mkdirSync(path.join(root, "shots", "cass"), { recursive: true });
    await page.screenshot({ path: path.join(root, "shots", "cass", `pause-${name}.png`) });
  }
  assert.deepEqual(errors, []);
  console.log("PASS cassette telegraph / active safe / active movement HUD and screenshots");
} finally { await browser.close(); }

