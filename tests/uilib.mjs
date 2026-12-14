// Browser-side helpers: the whole UI is drawn on a canvas, so tests drive it through the in-game test API
// (window.G.ui: press(id) / set(field, value) / scr / lobby() / check()) instead of DOM selectors.
import fs from "fs";
// test machine paths first; fall back to a local playwright-core + system Chrome (CHROME=... overrides)
const { chromium } = await import("/vercel/sandbox/node_modules/playwright/index.mjs").catch(() => import("playwright-core"));
const CHROME = process.env.CHROME || ["/usr/local/bin/chromium", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find((p) => fs.existsSync(p));
import { sleep } from "./botlib.mjs";
export const launch = (extra = []) => chromium.launch({ executablePath: CHROME, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox", "--autoplay-policy=no-user-gesture-required", ...extra] });
export const IGNORE = /WebGL|GPU stall|Automatic fallback|swiftshader|AudioContext|ERR_CONNECTION_REFUSED|WebSocket connection/i;
export async function mkPage(browser, url, vp, tag, errs) {
  const p = await browser.newPage({ viewport: vp || { width: 800, height: 450 } });
  p.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !IGNORE.test(m.text())) errs.push(tag + " " + m.type() + ": " + m.text().slice(0, 300)); });
  p.on("pageerror", (e) => errs.push(tag + " PAGEERROR: " + e.message + " " + (e.stack || "").slice(0, 300)));
  // LR_LANG=ru boots the page in Russian: the suites written against the original 1.x copy keep working,
  // while EN (the default) is covered by ui_screens / ui_text_fit / locale
  if (process.env.LR_LANG) await p.addInitScript((lang) => { try { const s = JSON.parse(localStorage.getItem("lr_settings") || "{}"); s.lang = lang; localStorage.setItem("lr_settings", JSON.stringify(s)); } catch (e) {} }, process.env.LR_LANG);
  await p.goto(url); await p.waitForFunction(() => window.G && window.G.ui && window.G.ui.scr === "main" || (window.G && window.G.ui && window.G.ui.scr === "join"), null, { timeout: 15000 }); await sleep(300); return p;
}
const J = (v) => JSON.stringify(v);
export const scr = (p) => p.evaluate("G.ui.scr");
export const press = (p, id) => p.evaluate(`G.ui.press(${J(id)})`);
export const setF = (p, k, v) => p.evaluate(`G.ui.set(${J(k)}, ${J(v)})`);
export const status = (p) => p.evaluate("G.ui.status().txt");
export const lobby = async (p) => JSON.parse(await p.evaluate("JSON.stringify(G.ui.lobby())"));
export const check = async (p) => JSON.parse(await p.evaluate("JSON.stringify(G.ui.check())"));
export const texts = async (p) => JSON.parse(await p.evaluate("JSON.stringify(G.ui.texts())"));
export const hasItem = async (p, id) => p.evaluate(`!!G.ui.items().find((i) => i.id === ${J(id)} && !i.hid)`);
export async function waitScr(p, s, ms = 8000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await scr(p)) === s) return true; await sleep(100); } return false; }
// press a button once it is on screen (frames are slow under software GL)
export async function pressWhen(p, id, ms = 6000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await hasItem(p, id)) { await press(p, id); await sleep(150); return true; } await sleep(100); } return false; }
export async function uiCreate(p, name, server) {
  await pressWhen(p, "mCreate"); await waitScr(p, "create"); await setF(p, "name", name); if (server) await setF(p, "server", server);
  await pressWhen(p, "bCreate"); if (!(await waitScr(p, "lobby"))) return null; return (await lobby(p)).code;
}
export async function uiJoin(p, name, server, code) {
  if ((await scr(p)) !== "join") { await pressWhen(p, "mJoin"); await waitScr(p, "join"); }
  await setF(p, "name", name); if (server) await setF(p, "server", server); if (code) await setF(p, "code", code);
  await pressWhen(p, "bJoin"); return waitScr(p, "lobby");
}
