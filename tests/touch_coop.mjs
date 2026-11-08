// Mobile co-op: two touch clients create/join a room by typing the nickname and the room code on the
// hidden input, start the run, then move / look / fire with the touch controls. Server: LR_DEBUG=1 on PORT.
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { chromium } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "..");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PORT = process.env.PORT || "8196";
const URL = `http://127.0.0.1:${PORT}/?touch&test`;
const VP = { width: 844, height: 390 };
const OUT = path.join(ROOT, "shots", "touch");
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };

execFileSync(process.execPath, ["build.js"], { cwd: ROOT, stdio: "ignore" });
fs.mkdirSync(OUT, { recursive: true });

const server = spawn(process.execPath, ["server.js"], {
  cwd: ROOT, windowsHide: true,
  env: { ...process.env, PORT, HOST: "127.0.0.1", LR_DEBUG: "1", LR_QUIET: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverOut = "";
server.stdout.on("data", (d) => { serverOut += d; });
server.stderr.on("data", (d) => { serverOut += d; });
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("server startup timeout: " + serverOut)), 12000);
  server.once("error", (e) => { clearTimeout(timer); reject(e); });
  server.once("exit", (c) => { clearTimeout(timer); reject(new Error("server exit " + c + ": " + serverOut)); });
  server.stdout.on("data", () => { if (serverOut.includes("on http://localhost:")) { clearTimeout(timer); resolve(); } });
});

const browser = await chromium.launch({ executablePath: CHROME, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });
const errs = [];
const pt = (x, y) => ({ x, y, id: 1, radiusX: 6, radiusY: 6, force: 1 });
async function open(tag) {
  const ctx = await browser.newContext({ viewport: VP, screen: VP, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(tag + " " + e.message));
  await page.goto(URL);
  await page.waitForFunction(() => window.G && G.ui && G.ui.scr === "main", null, { timeout: 20000 });
  await page.waitForFunction(() => G.ui.items().some((i) => i.id === "mCreate"), null, { timeout: 8000 });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  return { ctx, page, cdp };
}
const idOf = (p, id) => p.page.evaluate((id) => {
  const it = G.ui.items().find((i) => i.id === id); if (!it) return null;
  const k = G.ui.UI.k; return { x: (it.x + it.w / 2) * k, y: (it.y + it.h / 2) * k };
}, id);
const tap = async (p, x, y) => {
  await p.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(x, y)] });
  await p.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
const waitScr = (p, scr) => p.page.waitForFunction((s) => G.ui.scr === s, scr, { timeout: 10000 });
const waitItem = (p, id) => p.page.waitForFunction((id) => G.ui.items().some((i) => i.id === id), id, { timeout: 8000 });
const typeField = async (p, id, key, text) => {
  await waitItem(p, id);
  const c = await idOf(p, id); if (!c) throw new Error("missing field " + id);
  await tap(p, c.x, c.y);
  await p.page.waitForFunction(() => document.activeElement && document.activeElement.id === "kbd", null, { timeout: 4000 });
  await p.page.keyboard.type(text);
  await p.page.waitForFunction(([k, t]) => G.ui.UI.f[k] === t, [key, text], { timeout: 4000 });
};

const A = await open("A"), B = await open("B");
try {
  await tap(A, (await idOf(A, "mCreate")).x, (await idOf(A, "mCreate")).y);
  await waitScr(A, "create");
  await typeField(A, "fName", "name", "HOST");
  await A.page.keyboard.press("Enter");
  await waitScr(A, "lobby");
  const code = (await A.page.evaluate(() => G.ui.lobby())).code;
  ok(!!code, "mobile host created room " + code + " via the hidden input");

  await tap(B, (await idOf(B, "mJoin")).x, (await idOf(B, "mJoin")).y);
  await waitScr(B, "join");
  await typeField(B, "fName", "name", "GUEST");
  await typeField(B, "fCode", "code", code);
  await B.page.keyboard.press("Enter");
  await waitScr(B, "lobby");
  await A.page.waitForFunction(() => G.ui.lobby() && G.ui.lobby().pl.length === 2, null, { timeout: 10000 });
  await B.page.waitForFunction(() => G.ui.lobby() && G.ui.lobby().pl.length === 2, null, { timeout: 10000 });
  const names = await A.page.evaluate(() => G.ui.lobby().pl.map((p) => p.n));
  ok(names.includes("HOST") && names.includes("GUEST"), "both mobile nicknames reached the lobby (" + names.join("/") + ")");

  await waitItem(A, "bStart");
  const start = await idOf(A, "bStart"); ok(!!start, "host has the start button");
  await tap(A, start.x, start.y);
  await A.page.waitForFunction(() => G.S.mode === "play", null, { timeout: 12000 });
  await B.page.waitForFunction(() => G.S.mode === "play", null, { timeout: 12000 });
  await A.page.waitForFunction(() => G.S.mode === "play" && G.S.steps > 0, null, { timeout: 20000 });
  await B.page.waitForFunction(() => G.S.mode === "play" && G.S.steps > 0, null, { timeout: 20000 });
  ok(true, "co-op run started with two touch clients");
  await A.page.evaluate(() => G.touch.assist(0));
  await B.page.evaluate(() => G.touch.assist(0));

  const info = await A.page.evaluate(() => G.touch.info()), z = info.zones, k = info.k;
  const rushFull = await A.page.evaluate(() => G.net.info().ru[0] >= G.BALANCE.rush.max);
  const rushShown = await A.page.evaluate(() => G.touch.info().zones.buttons.some((b) => b.id === "rush"));
  ok(rushShown === rushFull, "RUSH button follows the co-op meter");
  await A.page.evaluate(() => G.net.freeYaw());
  const before = await A.page.evaluate(() => ({ x: G.P.x, z: G.P.z }));
  await A.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(z.stick.x * k, z.stick.y * k)] });
  await A.cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(z.stick.x * k, (z.stick.y - z.stick.r) * k)] });
  await A.page.waitForFunction((b) => Math.hypot(G.P.x - b.x, G.P.z - b.z) > 0.2, before, { timeout: 6000 });
  await A.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  ok(true, "touch stick moves the co-op player");

  const yaw0 = await A.page.evaluate(() => G.P.yaw), lx = z.W * 0.55 * k, ly = z.H * 0.25 * k;
  await A.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(lx, ly)] });
  await A.cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(lx + 80, ly + 10)] });
  await A.page.waitForFunction((y) => Math.abs(G.P.yaw - y) > 0.03, yaw0, { timeout: 5000 });
  await A.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  ok(true, "touch look turns the co-op camera");

  const mag0 = await A.page.evaluate(() => G.items().mags[0]);
  await A.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(z.fire.x * k, z.fire.y * k)] });
  await A.page.waitForFunction((m) => G.items().mags[0] < m, mag0, { timeout: 6000 });
  await A.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  ok(true, "touch fire spends pistol ammo in co-op");

  const aId = await A.page.evaluate(() => G.net.info().id);
  await B.page.waitForFunction((id) => G.net.info().rp.some((r) => r.id === id), aId, { timeout: 6000 });
  ok(true, "guest sees the host as a remote player");

  const aPos = await A.page.evaluate(() => G.net.info().pos);
  await B.page.evaluate(([id, x, z]) => { G.net.dbg("down", { p: id }); G.net.dbg("tp", { x, z }); }, [aId, aPos[0] + 0.5, aPos[2]]);
  await A.page.waitForFunction(() => G.net.info().downed, null, { timeout: 6000 });
  let revived = false;
  for (let attempt = 0; attempt < 3 && !revived; attempt++) {
    await B.page.waitForFunction(() => G.touch.info().zones.buttons.some((b) => b.id === "use"), null, { timeout: 5000 });
    const zi = await B.page.evaluate(() => G.touch.info()), kz = zi.zones, kb = zi.k;
    await B.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(kz.use.x * kb, kz.use.y * kb)] });
    await B.page.waitForFunction(() => G.touch.info().keys.includes("KeyE"), null, { timeout: 1000 }).catch(() => {});
    try { await A.page.waitForFunction(() => !G.net.info().downed, null, { timeout: 5000 }); revived = true; } catch (e) {}
    await B.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  ok(revived, "guest revives the downed host with the E button");
  await A.page.screenshot({ path: path.join(OUT, "03_coop_play.png") });
} finally {
  await browser.close();
  server.kill();
}
ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ").slice(0, 500) : ""));
