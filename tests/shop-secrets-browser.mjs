// Chromium smoke: real E input and cosmetic shop curiosities in solo/co-op.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { launch, mkPage, uiCreate, pressWhen } from "./uilib.mjs";

process.env.LR_LANG = process.env.LR_LANG || "ru";
const port = process.env.PORT || "8198";
const server = spawn(process.execPath, ["server.js"], {
  cwd: new URL("..", import.meta.url), windowsHide: true,
  env: { ...process.env, PORT: port, HOST: "127.0.0.1", LR_DEBUG: "1", LR_QUIET: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "", browser, page;
server.stdout.on("data", (chunk) => { output += chunk; });
server.stderr.on("data", (chunk) => { output += chunk; });
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Server startup timeout: " + output)), 20000);
    server.once("error", (error) => { clearTimeout(timer); reject(error); });
    server.once("exit", (code) => { clearTimeout(timer); reject(new Error("Server exited " + code + ": " + output)); });
    server.stdout.on("data", () => { if (output.includes("on http://localhost:")) { clearTimeout(timer); resolve(); } });
  });
  browser = await launch(); const errors = [];
  page = await mkPage(browser, `http://127.0.0.1:${port}/?test`, { width: 960, height: 600 }, "secrets", errors);
  page.setDefaultTimeout(20000);
  fs.mkdirSync(new URL("../shots/", import.meta.url), { recursive: true });
  for (const coop of [false, true]) {
    const mode = coop ? "coop" : "solo";
    if (coop) {
      await page.evaluate(() => G.menu());
      assert(await uiCreate(page, "SECRET", `127.0.0.1:${port}`));
      await pressWhen(page, "bStart");
      await page.waitForFunction(() => G.net.NET.run && G.S.mode === "play", null, { timeout: 30000 });
      await page.evaluate(() => { G.net.dbg("god", { on: true }); G.net.dbg("nospawn", { on: true }); G.net.dbg("shop", { now: true }); });
      await page.waitForFunction(() => G.shop.info().active, null, { timeout: 30000 });
      await page.evaluate(() => G.hold(true));
    } else {
      await page.evaluate(() => { G.start(); G.god(true); G.noSpawn(true); G.shop.force(true); G.hold(true); });
    }
    for (const width of [320, 960]) {
      await page.setViewportSize({ width, height: width === 320 ? 200 : 600 });
      for (const [key, x, y, z, phrase] of [["bell", 28.425, 1.06, 23.625, "КАССИР|ОЧЕРЕДЬ|ЗВОНОК|СЛЫШИМ"], ["crt", 29.6, 1.3, 23.45, "VHS"]]) {
        if (coop) {
          await page.evaluate(({ x, z }) => G.net.dbg("tp", { x, z: z + 1.5 }), { x, z });
          await page.waitForFunction(({ x, z }) => Math.hypot(G.P.x - x, G.P.z - z - 1.5) < 0.15, { x, z });
        } else {
          await page.evaluate(({ x, z }) => { G.P.x = x; G.P.z = z + 1.5; G.P.y = 0; G.P.cy = 0; G.P.eyeCur = 1.62; G.P.vx = G.P.vz = 0; }, { x, z });
        }
        await page.evaluate(({ x, y, z }) => G.shop.lookAt(x, y, z), { x, y, z });
        await page.waitForFunction((key) => G.shop.aim()?.key === key, key);
        await page.evaluate(() => { G.FEED.length = 0; });
        await page.keyboard.press("KeyE");
        await page.waitForFunction((phrase) => G.FEED.some((line) => new RegExp(phrase).test(line.txt)), phrase);
        assert.equal(await page.evaluate(() => G.shop.aim()?.key), key);
        await page.screenshot({ path: fileURLToPath(new URL(`../shots/shop-secret-${mode}-${key}-${width}.png`, import.meta.url)) });
        await page.waitForTimeout(850);
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log("PASS shop secrets browser: solo/co-op E prompts and responses at 320/960, no browser errors");
} catch (error) {
  if (page && !page.isClosed()) console.error(await page.evaluate(() => ({ mode: G.S.mode, info: G.shop.info(), aim: G.shop.aim(), pos: [G.P.x, G.P.y, G.P.z], feed: G.FEED })));
  throw error;
} finally {
  if (browser) await browser.close();
  if (server.exitCode === null) { const stopped = once(server, "exit"); server.kill(); await stopped; }
}
