import assert from "node:assert/strict";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { launch, mkPage, uiJoin } from "./uilib.mjs";
import { createBot, sleep } from "./botlib.mjs";

const root = path.resolve(import.meta.dirname, "..");
const socket = net.createServer(); socket.listen(0, "127.0.0.1"); await once(socket, "listening");
const port = socket.address().port; await new Promise((resolve) => socket.close(resolve));
const url = `http://127.0.0.1:${port}`, ws = `ws://127.0.0.1:${port}/ws`;
const server = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", LR_DEBUG: "1" }, stdio: "pipe", windowsHide: true });
let log = ""; server.stdout.on("data", (data) => { log += data; }); server.stderr.on("data", (data) => { log += data; });
let browser, bot;
const errors = [];
try {
  const deadline = Date.now() + 10000;
  while (!log.includes("co-op server")) {
    if (server.exitCode !== null || Date.now() > deadline) throw new Error(`Server did not start: ${log}`);
    await sleep(50);
  }
  browser = await launch();
  const page = await mkPage(browser, url + "/?test", { width: 960, height: 540 }, "scene", errors);
  await page.evaluate(() => { G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.2); G.shop.force(true); });
  const shopStart = await page.evaluate(() => G.shop.info());
  assert.equal(shopStart.active, true);
  await page.evaluate(() => { G.hold(true); G.step(40); });
  const held = await page.evaluate(() => G.shop.info());
  assert.equal(held.active, true, "shop remains active while scene is held");
  assert(Math.abs(held.left - shopStart.left) < 0.2, `shop timer advanced during hold: ${shopStart.left} -> ${held.left}`);
  await page.evaluate(() => { G.hold(false); G.shop.exit(); G.step(0.1); });
  assert.equal((await page.evaluate(() => G.shop.info())).active, false, "releasing hold permits shop exit");

  for (const replacement of ["archon", "cassette"]) {
    await page.evaluate(() => {
      G.start(); G.god(true); G.noSpawn(true); G.clear(); G.boss("archon"); G.step(5);
      const b = G.S.boss; if (!b) throw new Error("debug boss did not spawn");
      b.state = "summon"; b.st = 1; G.step(0.1); if (G.EN.length !== 0) throw new Error("noSpawn permits boss summons");
      b.state = "laser"; b.st = 1; b.laser = { on: false, tx: G.P.x, ty: G.P.y + 1, tz: G.P.z, snd: null, ends: [[0, 0, 0], [0, 0, 0]] };
      G.step(0.1);
    });
    assert.equal(await page.evaluate(() => G.lasers()), 1, "real Web Audio laser starts");
    await page.evaluate((kind) => { G.boss(kind); G.step(5); }, replacement);
    assert.equal(await page.evaluate(() => G.lasers()), 0, `${replacement} replacement stops previous laser`);
    await page.evaluate(() => G.start());
    assert.equal(await page.evaluate(() => G.lasers()), 0, "restart keeps laser stopped");
  }
  await page.evaluate(() => { G.menu(); G.auto(); });
  bot = await createBot(ws, "scene-host", { brain: "idle" });
  bot.send({ t: "create", name: "scene-host" }); await bot.wait((b) => b.room);
  const joined = await uiJoin(page, "scene-browser", url, bot.room.code); assert(joined, JSON.stringify(await page.evaluate(() => ({ scr: G.ui.scr, status: G.ui.status(), lobby: G.ui.lobby(), net: G.net.info() }))));
  bot.send({ t: "ready", on: true });
  await page.evaluate(() => G.net.send({ t: "ready", on: true }));
  await bot.wait((b) => b.kf);
  await page.waitForFunction(() => G.net.info().run);
  bot.dbg("godall", { on: true }); bot.dbg("nospawn", { on: true }); bot.dbg("shop", { now: true });
  await page.waitForFunction(() => G.shop.info().active, null, { timeout: 12000 });
  await page.evaluate(() => G.hold(true));
  await sleep(300);
  const before = await page.evaluate(() => G.shop.info());
  const snapshots = bot.snapN;
  await sleep(1200);
  const after = await page.evaluate(() => G.shop.info());
  assert(bot.snapN > snapshots, "co-op snapshots continue during hold");
  assert.equal(after.active, true);
  assert(Math.abs(after.left - before.left) < 0.2, `co-op timer advanced during hold: ${before.left} -> ${after.left}`);
  await page.evaluate(() => G.hold(false)); bot.dbg("shopend");
  await page.waitForFunction(() => !G.shop.info().active, null, { timeout: 12000 });
  assert.deepEqual(bot.errors, []); assert.deepEqual(errors, []);
  console.log("PASS native solo/co-op scene hold/shop timers and real laser replacement/restart cleanup");
} finally {
  if (bot) bot.close();
  if (browser) await browser.close();
  if (server.exitCode === null) { const stopped = once(server, "exit"); server.kill(); await stopped; }
}
