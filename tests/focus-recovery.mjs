// Real Chromium regression: switching tabs must release gameplay input and keep menus usable.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { launch, mkPage, uiCreate, pressWhen } from "./uilib.mjs";

const port = process.env.PORT || "8198";
const server = spawn(process.execPath, ["server.js"], {
  cwd: new URL("..", import.meta.url), windowsHide: true,
  env: { ...process.env, PORT: port, HOST: "127.0.0.1", LR_DEBUG: "1", LR_QUIET: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "", browser, page;
server.stdout.on("data", (chunk) => { output += chunk; });
server.stderr.on("data", (chunk) => { output += chunk; });

async function clickItem(page, id) {
  await page.waitForFunction((id) => G.ui.items().some((item) => item.id === id && !item.dis), id);
  const point = await page.evaluate((id) => {
    const item = G.ui.items().find((item) => item.id === id);
    return { x: (item.x + item.w / 2) * G.ui.UI.k, y: (item.y + item.h / 2) * G.ui.UI.k };
  }, id);
  await page.mouse.click(point.x, point.y);
}

async function playing(page) {
  await page.waitForFunction(() => G.S.mode === "play" && G.ui.scr === null && document.pointerLockElement === document.getElementById("view"));
}

// Chromium 153+ throttles pointer lock ("Too many pointer lock requests in a short window of time") when the
// capture is lost and re-taken several times within a few seconds. A refused capture must land back on the pause
// screen with the LOC.lockFail hint, and a later attempt has to succeed.
let throttled = 0;
async function capture(page, act) {
  for (let i = 0; i < 6; i++) {
    const t0 = await page.evaluate(() => performance.now());
    await act();
    const r = await (await page.waitForFunction((t0) => {
      if (G.S.mode === "play" && G.ui.scr === null && document.pointerLockElement === document.getElementById("view")) return "ok";
      return G.ui.UI.capture.failT > t0 && G.S.mode === "pause" && G.ui.scr === "pause" && !G.ui.UI.capture.pending ? "refused" : false;
    }, t0)).jsonValue();
    if (r === "ok") return;
    throttled++;
    await page.waitForTimeout(1500);
  }
  throw new Error("pointer capture never recovered");
}

async function switchAway(page, other) {
  await other.bringToFront();
  await page.waitForFunction(() => !document.hasFocus());
  await page.bringToFront();
  await page.waitForFunction(() => document.hasFocus() && document.pointerLockElement === null);
}

async function recoveryCycles(page, other, mode) {
  for (let cycle = 0; cycle < 3; cycle++) {
    await playing(page);
    await page.keyboard.down("KeyW");
    await switchAway(page, other);
    await page.waitForFunction(() => G.S.mode === "pause" && G.ui.scr === "pause");
    await capture(page, () => clickItem(page, "pResume"));
    // Deliberately withhold keyup: blur must clear the key that was held in the old tab.
    const drift = await page.evaluate(() => {
      G.step(0.5);
      const before = [G.P.x, G.P.z];
      G.step(0.5);
      const distance = Math.hypot(G.P.x - before[0], G.P.z - before[1]);
      G.auto();
      return distance;
    });
    assert(drift < 0.01, `${mode} cycle ${cycle}: held movement survived blur (${drift})`);
    await page.keyboard.up("KeyW");
    await page.keyboard.press("KeyP");
    await page.waitForFunction(() => G.ui.scr === "pause" && document.pointerLockElement === null);
    // Pause intentionally ignores Escape for 1100 ms after capture loss.
    await page.waitForFunction(() => performance.now() - G.ui.UI.lockLost > 1100);
    await capture(page, () => page.keyboard.press("Escape"));
  }

  await page.keyboard.press("KeyP");
  await page.waitForFunction(() => G.ui.scr === "pause");
  await switchAway(page, other);
  assert.equal(await page.evaluate(() => G.ui.scr), "pause", `${mode}: existing pause preserved`);
  await capture(page, () => clickItem(page, "pResume"));

  await page.keyboard.press("F2");
  await page.waitForFunction(() => G.ui.scr === "debug" && document.pointerLockElement === null);
  await switchAway(page, other);
  assert.equal(await page.evaluate(() => G.ui.scr), "debug", `${mode}: debug menu preserved`);
  await clickItem(page, "dbgt_player");
  await clickItem(page, "dbg_coins");
  await page.waitForFunction(() => G.coins.get() >= 100);
  // Escape closes the debug menu and resumes; a refused capture falls back to the pause screen, where Escape resumes
  await capture(page, () => page.keyboard.press("Escape"));
}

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
  const context = await browser.newContext({ viewport: { width: 960, height: 600 } });
  page = await mkPage({ newPage: () => context.newPage() }, `http://127.0.0.1:${port}/?test`, null, "focus", errors);
  page.setDefaultTimeout(10000);
  const other = await context.newPage();
  await other.goto("about:blank");
  // Playwright forces every headless page to appear focused; restore Chromium's native tab focus.
  await (await context.newCDPSession(page)).send("Emulation.setFocusEmulationEnabled", { enabled: false });
  await (await context.newCDPSession(other)).send("Emulation.setFocusEmulationEnabled", { enabled: false });
  await page.bringToFront();
  await page.evaluate(() => {
    window.__TEST = false;
    sessionStorage.setItem("lr_f11", "1");
    G.start(); G.god(true); G.noSpawn(true); G.clear();
  });
  await page.locator("#view").click();
  await recoveryCycles(page, other, "solo");

  await page.evaluate(() => G.menu());
  assert(await uiCreate(page, "FOCUS", `127.0.0.1:${port}`));
  assert(await pressWhen(page, "bStart"));
  await page.waitForFunction(() => G.net.NET.run && G.S.mode === "play", null, { timeout: 15000 });
  await page.evaluate(() => {
    G.net.dbg("god", { on: true });
    G.net.dbg("nospawn", { on: true });
    G.net.dbg("killall");
  });
  await page.locator("#view").click();
  await recoveryCycles(page, other, "co-op");
  assert.deepEqual(errors, []);
  console.log("PASS focus recovery: solo/co-op real pointer capture, repeated tab switches, held movement, pause/debug canvas controls (browser-throttled captures recovered: " + throttled + ")");
} catch (error) {
  if (page && !page.isClosed()) console.error(await page.evaluate(() => ({
    mode: G.S.mode, screen: G.ui.scr, locked: !!document.pointerLockElement,
    focused: document.hasFocus(), queue: G.ui.UI.q, status: G.ui.status(),
  })));
  throw error;
} finally {
  if (browser) await browser.close();
  if (server.exitCode === null) { const stopped = once(server, "exit"); server.kill(); await stopped; }
}
