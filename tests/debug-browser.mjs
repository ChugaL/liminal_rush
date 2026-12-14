// Real Chromium regression: pointer capture, canvas buttons and server cheats.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { launch, mkPage, uiCreate, pressWhen } from "./uilib.mjs";

process.env.LR_LANG = process.env.LR_LANG || "ru";
const port = process.env.PORT || "8197";
const server = spawn(process.execPath, ["server.js"], {
  cwd: new URL("..", import.meta.url), windowsHide: true,
  env: { ...process.env, PORT: port, HOST: "127.0.0.1", LR_DEBUG: "0", LR_QUIET: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "", browser, page;
server.stdout.on("data", (chunk) => { output += chunk; });
server.stderr.on("data", (chunk) => { output += chunk; });

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Server startup timed out: " + output)), 10000);
    server.once("error", (error) => { clearTimeout(timer); reject(error); });
    server.once("exit", (code) => { clearTimeout(timer); reject(new Error("Server exited " + code + ": " + output)); });
    server.stdout.on("data", () => {
      if (output.includes("on http://localhost:")) { clearTimeout(timer); resolve(); }
    });
  });
  browser = await launch();
  const errors = [];
  page = await mkPage(browser, `http://127.0.0.1:${port}/?test`, { width: 960, height: 600 }, "debug", errors);
  page.setDefaultTimeout(10000);
  // Keep fast rendering, but exercise production pointer-lock behavior.
  await page.evaluate(() => { window.__TEST = false; sessionStorage.setItem("lr_f11", "1"); });
  await page.evaluate(() => G.start());
  await page.locator("#view").click();
  await page.waitForFunction(() => document.pointerLockElement !== null);
  await page.evaluate(() => G.debug());
  await page.waitForFunction(() => G.ui.scr === "debug" && document.pointerLockElement === null);
  assert.equal(await page.evaluate(() => G.S.mode), "pause");

  // Click the drawn canvas controls (PLAYER tab, then +100), rather than injecting an API action.
  for (const id of ["dbgt_player", "dbg_coins"]) {
    await page.waitForFunction((id) => G.ui.items().some((item) => item.id === id && !item.dis), id);
    const at = await page.evaluate((id) => {
      const item = G.ui.items().find((item) => item.id === id);
      return { x: (item.x + item.w / 2) * G.ui.UI.k, y: (item.y + item.h / 2) * G.ui.UI.k };
    }, id);
    await page.mouse.click(at.x, at.y);
  }
  await page.waitForFunction(() => G.coins.get() === 100);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => G.S.mode === "play" && G.ui.scr === null && document.pointerLockElement !== null);
  await page.keyboard.press("F2");
  await page.waitForFunction(() => G.ui.scr === "debug" && document.pointerLockElement === null);
  fs.mkdirSync(new URL("../shots/", import.meta.url), { recursive: true });
  await page.screenshot({ path: fileURLToPath(new URL("../shots/debug-menu.png", import.meta.url)) });
  for (const [width, height] of [[320, 200], [2048, 871]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => G.ui.UI.cv.width === G.ui.UI.W && G.ui.scr === "debug");
    // Wait for a completed render at the new viewport before checking its boxes.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const layout = await page.evaluate(() => G.ui.check());
    assert.deepEqual(layout.out, [], "debug text outside the viewport");
    assert.deepEqual(layout.ov, [], "overlapping debug text");
    await page.screenshot({ path: fileURLToPath(new URL(`../shots/debug-menu-${width}x${height}.png`, import.meta.url)) });
  }
  await page.setViewportSize({ width: 960, height: 600 });
  await page.keyboard.press("F2");
  await page.waitForFunction(() => G.S.mode === "play" && document.pointerLockElement !== null);
  await page.keyboard.press("KeyP");
  await page.waitForFunction(() => G.ui.scr === "pause" && document.pointerLockElement === null);
  await page.evaluate(() => G.menu());

  assert(await uiCreate(page, "DEBUG", `127.0.0.1:${port}`));
  assert.equal(await page.evaluate(() => G.net.NET.debug), false);
  await page.evaluate(() => G.cheats(true));
  await page.waitForFunction(() => G.net.NET.debug);
  await page.waitForFunction(() => G.ui.texts().includes("ЧИТЫ ВКЛЮЧЕНЫ · F2 В ЗАБЕГЕ"));
  for (const [width, height] of [[320, 200], [960, 600]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const layout = await page.evaluate(() => G.ui.check());
    assert.deepEqual(layout.out, [], "lobby text outside the viewport");
    assert.deepEqual(layout.ov, [], "overlapping lobby text");
  }
  await page.evaluate(() => G.cheats(false));
  await page.waitForFunction(() => !G.net.NET.debug);
  await page.evaluate(() => G.cheats(true));
  await page.waitForFunction(() => G.net.NET.debug);
  await pressWhen(page, "bStart");
  await page.waitForFunction(() => G.net.NET.run && G.S.mode === "play", null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => G.net.NET.debug), true);
  await page.keyboard.press("F2");
  await page.waitForFunction(() => G.ui.scr === "debug");
  await pressWhen(page, "dbgt_player");
  await pressWhen(page, "dbg_coins");
  await page.waitForFunction(() => G.coins.get() >= 100);
  await pressWhen(page, "dbg_kit");
  await page.waitForFunction(() => G.items().own[2] === 1 && G.items().own[3] === 1);
  await page.keyboard.press("F2");
  await page.waitForFunction(() => G.S.mode === "play" && G.ui.scr === null && document.pointerLockElement !== null);
  assert.deepEqual(errors, []);
  console.log("PASS debug browser: F2/Escape, real pointer capture, canvas clicks, server coins/weapons");
} catch (error) {
  if (page && !page.isClosed()) {
    console.error(await page.evaluate(() => ({
      mode: G.S.mode, scr: G.ui.scr, coins: G.coins.get(), locked: !!document.pointerLockElement,
      mouse: [G.ui.UI.mx, G.ui.UI.my], press: G.ui.UI.press, focus: G.ui.UI.focus, q: G.ui.UI.q, items: G.ui.items(),
    })));
  }
  throw error;
} finally {
  if (browser) await browser.close();
  if (server.exitCode === null) { const stopped = once(server, "exit"); server.kill(); await stopped; }
}
