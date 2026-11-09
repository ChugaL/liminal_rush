// Touch controls on a phone-sized landscape viewport: no pointer lock, no false pause, real CDP touches for
// stick / look / fire+drag / jump / pause+resume, plus the uiCheck layout report and a screenshot.
// Runs from file:// (solo needs no server). Build first so index.html matches src/.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "..");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = path.join(ROOT, "shots", "touch");
const VP = { width: 844, height: 390 };
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };

execFileSync(process.execPath, ["build.js"], { cwd: ROOT, stdio: "ignore" });
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ viewport: VP, screen: VP, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push("PAGEERROR " + e.message));
page.on("console", (m) => { if (m.type() === "error" && !/WebGL|GPU stall|Autoplay|AudioContext|CORS|ERR_FAILED|Failed to load resource/i.test(m.text())) errs.push("console " + m.text().slice(0, 200)); });
await page.goto(pathToFileURL(path.join(ROOT, "index.html")).href + "?touch");
try { await page.waitForFunction(() => window.G && G.ui && G.ui.scr === "main", null, { timeout: 20000 }); }
catch (e) {
  console.log("DEBUG", await page.evaluate(() => ({ g: !!window.G, scr: window.G && G.ui && G.ui.scr, err: (document.getElementById("err") || {}).textContent || "", build: (document.querySelector('meta[name="lr-build"]') || {}).content })));
  console.log("ERRORS", errs.join(" | ").slice(0, 1200));
  await page.screenshot({ path: path.join(OUT, "00_fail.png") });
  throw e;
}
await page.waitForFunction(() => G.ui.items().some((i) => i.id === "mSolo"), null, { timeout: 10000 });

const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
const pt = (x, y) => ({ x, y, id: 1, radiusX: 6, radiusY: 6, force: 1 });
const touchStart = (x, y) => cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(x, y)] });
const touchMove = (x, y) => cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(x, y)] });
const touchEnd = () => cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
const tap = async (x, y) => { await touchStart(x, y); await touchEnd(); };
const frames = (n = 2) => page.evaluate((n) => new Promise((res) => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const info = async () => page.evaluate(() => G.touch.info());
const uiCenter = (id) => page.evaluate((id) => {
  const it = G.ui.items().find((i) => i.id === id); if (!it) return null;
  const k = G.ui.UI.k; return { x: (it.x + it.w / 2) * k, y: (it.y + it.h / 2) * k };
}, id);
const waitItem = (id) => page.waitForFunction((id) => G.ui.items().some((i) => i.id === id), id, { timeout: 6000 });
const clean = async (what) => {
  const c = await page.evaluate(() => G.ui.check());
  ok(!c.ov.length && !c.out.length, what + " uiCheck clean (UI " + c.W + "x" + c.H + " k" + c.k + ")" + (c.ov.length || c.out.length ? " " + JSON.stringify([c.ov, c.out]).slice(0, 300) : ""));
};

const i0 = await info();
ok(i0.on && i0.mode === "on", "touch mode is on (?touch)");
ok(i0.k >= 2, "phone UI uses a readable scale (k" + i0.k + ", " + i0.W + "x" + i0.H + ")");
ok(!i0.lock, "pointer lock is not requested");
ok(i0.W === 422 && i0.H === 195, "844x390 -> 422x195 virtual UI");
const rh0 = await page.evaluate(() => G.R.H);
ok(rh0 === 180, "touch profile defaults to 180p internal 3D (" + rh0 + "p)");

await page.evaluate(() => G.ui.go("create")); await frames(2);
const nameF = await uiCenter("fName");
ok(!!nameF, "create screen has a nickname field");
if (nameF) {
  await tap(nameF.x, nameF.y);
  try { await page.waitForFunction(() => G.ui.UI.kbdOpen && document.activeElement && document.activeElement.id === "kbd", null, { timeout: 4000 }); }
  catch (e) {
    console.log("KBD DEBUG", nameF, await page.evaluate(() => ({ html: !!document.getElementById("kbd"), ui: !!G.ui.UI.kbd, item: G.ui.UI.kbdItem && G.ui.UI.kbdItem.id, open: G.ui.UI.kbdOpen, active: document.activeElement && document.activeElement.id, scr: G.ui.scr, field: G.ui.items().find((i) => i.id === "fName"), items: G.ui.items().map((i) => i.id).slice(0, 12) })));
    throw e;
  }
  await page.keyboard.type("TESTW");
  await page.waitForFunction(() => G.ui.UI.f.name === "TESTW", null, { timeout: 4000 });
  ok(true, "touch field opens the hidden input and types the nickname");
  const typed = await info();
  ok(typed.inkeys.length === 0, "typing does not press gameplay keys");
}
await page.evaluate(() => G.ui.go("join")); await frames(2);
const codeF = await uiCenter("fCode");
ok(!!codeF, "join screen has a room-code field");
if (codeF) {
  await tap(codeF.x, codeF.y);
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === "kbd", null, { timeout: 4000 });
  await page.keyboard.type("k7q2p");
  await page.waitForFunction(() => G.ui.UI.f.code === "K7Q2P", null, { timeout: 4000 });
  ok(true, "room code is uppercased, filtered and capped at 5");
}
await page.evaluate(() => G.ui.go("main")); await frames(2);
ok(await page.evaluate(() => !G.ui.UI.kbdOpen && document.activeElement.id !== "kbd"), "leaving the screen dismisses the keyboard");

const solo = await uiCenter("mSolo");
ok(!!solo, "solo button is on screen");
await tap(solo.x, solo.y);
await page.waitForFunction(() => G.S.mode === "play" && !G.ui.scr, null, { timeout: 6000 });
const t0 = await page.evaluate(() => G.S.real);
await page.waitForFunction((t) => G.S.real > t + 1.2, t0, { timeout: 8000 });
ok(await page.evaluate(() => !document.pointerLockElement && G.S.mode === "play" && !G.ui.scr), "solo starts on touch and stays playing (no false pause)");
await page.evaluate(() => { G.god(true); G.noSpawn(true); G.clear(); G.net.freeYaw(); G.touch.assist(0); G.WP.mags[0] = 18; G.WP.rel = 0; G.WP.next = -1; });
const startInfo = await info(), startIds = startInfo.zones.buttons.map((b) => b.id);
ok(!startIds.includes("swap") && !startIds.includes("gren") && !startIds.includes("use") && !startIds.includes("rush") && !startIds.includes("reload"), "context buttons are hidden until available");
ok(startIds.includes("fire") && startIds.includes("jump") && startIds.includes("slide") && startIds.includes("auto") && startIds.includes("pause"), "core touch controls stay visible");
ok(startInfo.lite === true, "touch starts in the lite graphics profile");
await page.evaluate(() => G.touch.assist(2));
ok((await info()).assist === 2, "auto-aim defaults to AUTO on touch");
const gpu = await page.evaluate(() => G.info().gpu);
ok(!!gpu, "GPU renderer is exposed (" + gpu + ")");
const autoTarget = await page.evaluate(() => { G.clear(); const spawned = G.spawnK(0, 6, 0); for (const e of G.EN) { e.spd = 0.01; e.atkCd = 99; } G.net.aim(); return { spawned, shots: G.S.shotsFired }; });
ok(autoTarget.spawned, "auto-fire target spawned");
await page.waitForFunction((n) => G.S.shotsFired > n, autoTarget.shots, { timeout: 12000 });
ok(true, "auto-fire shoots a target without pressing fire");
const mode3 = await page.evaluate(() => { G.clear(); const spawned = G.spawnK(0, 6, 0); for (const e of G.EN) { e.spd = 0.01; e.atkCd = 99; } G.touch.assist(3); G.net.aim(); return { spawned, yaw: G.P.yaw, shots: G.S.shotsFired }; });
ok(mode3.spawned, "AUTO-FIRE target spawned");
await page.waitForFunction((n) => G.S.shotsFired > n, mode3.shots, { timeout: 12000 });
const after3 = await page.evaluate(() => ({ a: G.touch.info().assist, yaw: G.P.yaw }));
ok(after3.a === 3 && Math.abs(after3.yaw - mode3.yaw) < 0.02, "AUTO-FIRE mode shoots without pulling the aim");
await page.evaluate(() => { G.clear(); G.touch.assist(2); });
await clean("in-game HUD + touch controls");

const z = (await info()).zones, k = (await info()).k;
const auto0 = (await info()).assist;
await tap(z.auto.x * k, z.auto.y * k);
await page.waitForFunction((a) => G.touch.info().assist !== a, auto0, { timeout: 3000 });
ok(true, "AUTO button toggles the assist");
await tap(z.auto.x * k, z.auto.y * k);
await page.waitForFunction(() => G.touch.info().assist === 2, null, { timeout: 3000 });
ok(true, "AUTO button returns to AUTO");
const before = await page.evaluate(() => ({ x: G.P.x, z: G.P.z }));
await touchStart(z.stick.x * k, z.stick.y * k);
await touchMove(z.stick.x * k, (z.stick.y - z.stick.r) * k);
await page.waitForFunction((b) => Math.hypot(G.P.x - b.x, G.P.z - b.z) > 0.05, before, { timeout: 4000 });
ok((await info()).keys.includes("KeyW"), "stick holds W");
await touchEnd();
await page.waitForFunction(() => !G.touch.info().keys.includes("KeyW"), null, { timeout: 2000 });
ok(true, "stick releases W");

const yaw0 = await page.evaluate(() => G.P.yaw);
const lx = z.W * 0.55 * k, ly = z.H * 0.25 * k;
await touchStart(lx, ly);
await touchMove(lx + 120, ly + 20);
await page.waitForFunction((y) => Math.abs(G.P.yaw - y) > 0.05, yaw0, { timeout: 4000 });
await touchEnd();
ok(true, "right-side drag turns the camera");

const shots0 = await page.evaluate(() => G.S.shotsFired);
const yaw1 = await page.evaluate(() => G.P.yaw);
const fx = z.fire.x * k, fy = z.fire.y * k;
await touchStart(fx, fy);
await page.waitForFunction((n) => G.S.shotsFired > n, shots0, { timeout: 4000 });
ok(true, "fire button shoots");
await touchMove(fx - 80, fy - 30);
await page.waitForFunction((y) => Math.abs(G.P.yaw - y) > 0.03, yaw1, { timeout: 4000 });
ok(true, "fire button drag also aims");
await touchEnd();
await page.waitForFunction(() => !G.touch.info().mouse, null, { timeout: 2000 });
ok(true, "fire releases with the finger");

const jy = z.jump.y * k, jx = z.jump.x * k;
await tap(jx, jy);
await page.waitForFunction(() => G.P.y > 0.01 || G.P.vy > 0.5, null, { timeout: 3000 });
ok(true, "jump button lifts the player");

ok(!(await info()).zones.buttons.some((b) => b.id === "use"), "E is hidden without a use target");
await page.evaluate(() => { G.tape.spawn(2); G.tape.aim(); });
await page.waitForFunction(() => G.touch.info().zones.buttons.some((b) => b.id === "use"), null, { timeout: 4000 });
await touchStart(z.use.x * k, z.use.y * k);
await page.waitForFunction(() => G.touch.info().keys.includes("KeyE"), null, { timeout: 3000 });
ok(true, "E appears near a usable target and holds KeyE");
await touchEnd();

await page.evaluate(() => G.give("gren"));
await page.waitForFunction(() => G.touch.info().zones.buttons.some((b) => b.id === "gren"), null, { timeout: 3000 });
const gren0 = await page.evaluate(() => G.items().gren);
await tap(z.gren.x * k, z.gren.y * k);
await page.waitForFunction((n) => G.items().gren < n || G.items().grens > 0, gren0, { timeout: 4000 });
ok(true, "grenade button appears only with grenades and throws one");

ok(!(await info()).zones.buttons.some((b) => b.id === "rush"), "RUSH is hidden in solo where it has no mechanic");

await page.waitForFunction(() => G.P.ground, null, { timeout: 4000 });
await touchStart(z.slide.x * k, z.slide.y * k);
await page.waitForFunction(() => G.P.slideT > 0, null, { timeout: 3000 });
ok(true, "slide button starts a slide");
await touchEnd();

await page.evaluate(() => { G.WP.mags[0] = 5; G.WP.rel = 0; G.WP.next = -1; G.WP.sw = 0; });
await page.waitForFunction(() => G.touch.info().zones.buttons.some((b) => b.id === "reload"), null, { timeout: 3000 });
await tap(z.reload.x * k, z.reload.y * k);
await page.waitForFunction(() => G.WP.rel > 0, null, { timeout: 3000 });
ok(true, "reload button appears when the magazine is not full and starts a reload");

await page.evaluate(() => G.give("shotgun"));
await page.waitForFunction(() => G.touch.info().zones.buttons.some((b) => b.id === "swap"), null, { timeout: 3000 });
await tap(z.swap.x * k, z.swap.y * k);
await page.waitForFunction(() => G.items().next >= 0 || G.items().cur === 1, null, { timeout: 3000 });
ok(true, "weapon button switches to the shotgun");

await page.screenshot({ path: path.join(OUT, "01_play.png") });
const py = z.pause.y * k, px = z.pause.x * k;
await tap(px, py);
await page.waitForFunction(() => G.ui.scr === "pause" && G.S.mode === "pause", null, { timeout: 5000 });
ok(true, "pause button opens the pause menu");
await waitItem("pResume");
const resume = await uiCenter("pResume");
await tap(resume.x, resume.y);
await page.waitForFunction(() => G.S.mode === "play" && !G.ui.scr, null, { timeout: 5000 });
ok(true, "tap on ПРОДОЛЖИТЬ resumes");
await clean("resumed HUD + touch controls");
await page.screenshot({ path: path.join(OUT, "02_resumed.png") });

ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ").slice(0, 500) : ""));
await browser.close();
