// Locale end-to-end: EN is the default, the SETTINGS row switches to RU instantly, the choice survives a
// reload, ?lang=ru boots a link in Russian, and every screen / HUD / shop state lays out without overlaps,
// cut strings or missing glyphs in both languages. Solo only (file://, ?test software GL). Screenshots: shots/locale/.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "shots", "locale"); fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME || ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/local/bin/chromium", "/usr/bin/chromium"].find((p) => fs.existsSync(p));
const BASE = pathToFileURL(path.join(ROOT, "index.html")).href;
const res = [], errs = [];
const ok = (c, m) => { res.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CYR = /[\u0400-\u04FF]/;
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });

async function open(search = "?test", init = null) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage();
  p.on("console", (m) => { if (m.type() === "error" && !/WebGL|swiftshader|Automatic fallback|GPU stall|AudioContext|version\?t=|CORS|ERR_FAILED|Failed to load resource/i.test(m.text())) errs.push(m.text().slice(0, 240)); });
  p.on("pageerror", (e) => errs.push("PAGEERROR " + e.message));
  await ready(p, search);
  return { ctx, p };
}
async function ready(p, search = "") {
  if (search) await p.goto(BASE + search);
  await p.waitForFunction(() => window.G && window.G.ui && window.G.ui.scr !== undefined, null, { timeout: 20000 });
  await sleep(250);
}
const ev = (p, code) => p.evaluate(code);
const J = (v) => JSON.stringify(v);
// the canvas resize is async: wait until the UI really is that small before drawing the next screen
async function resizeTo(p, w, h) {
  await p.setViewportSize({ width: w, height: h });
  await p.waitForFunction(([VW, VH]) => window.G && G.ui.UI.W <= VW && G.ui.UI.H <= VH, [w, h], { timeout: 8000 });
  await sleep(80); await ev(p, "G.step(0.2)");
}
let GLYPHS = null;
const screen = (p, code, sec = 0.45) => ev(p, `${code}; G.step(${sec})`);
async function audit(p, lang, tag, o = {}) {
  const r = JSON.parse(await ev(p, "JSON.stringify({ c: G.ui.check(), t: G.ui.texts() })"));
  const c = r.c, txt = r.t.join(" ");
  const bad = [...new Set([...r.t.join("").split("")].filter((ch) => !GLYPHS.has(ch)))];
  const issue = c.ov.length || c.out.length || c.cut.length;
  ok(!issue, `${lang} ${tag}: ${c.n} labels, no overlap/clip/cut` + (issue ? " OV=" + J(c.ov).slice(0, 3) + " OUT=" + J(c.out).slice(0, 3) + " CUT=" + J(c.cut).slice(0, 3) : ""));
  ok(!bad.length, `${lang} ${tag}: every glyph exists in the font` + (bad.length ? " missing " + J(bad) : ""));
  if (lang === "en") ok(!CYR.test(txt), `${lang} ${tag}: no Russian left in the English UI` + (CYR.test(txt) ? " (" + (txt.match(/[^ ]*[\u0400-\u04FF][^ ]*/) || [""])[0] + ")" : ""));
  else ok(CYR.test(txt) || o.quiet, `${lang} ${tag}: Russian copy is drawn`);
  if (o.shot) { await ev(p, "G.auto()"); await sleep(180); await p.screenshot({ path: path.join(OUT, lang + "_" + o.shot + ".png") }); await ev(p, "G.step(0.02)"); } // real frames so the compositor presents before capture
  return c;
}

// ---------- 1. default language, the SETTINGS row, instant switch, persistence, URL override ----------
{
  const { ctx, p } = await open("?test");
  GLYPHS = new Set(JSON.parse(await ev(p, "JSON.stringify(G.font())")));
  ok((await ev(p, "G.lang.get()")) === "en", "default language is English");
  await screen(p, 'G.ui.go("main")');
  let t = JSON.parse(await ev(p, "JSON.stringify(G.ui.texts())"));
  ok(["SOLO PLAY", "CREATE ROOM", "JOIN ROOM", "BRIEFING", "CHARACTER", "SETTINGS", "CONTROLS"].every((s) => t.includes(s)), "English main menu labels");
  await screen(p, 'G.ui.go("settings"); G.ui.UI.back.settings = "main"');
  const row = JSON.parse(await ev(p, "JSON.stringify(G.ui.items().find((i) => i.id === \"sLang\") || null)"));
  ok(row && row.kind === "choice", "SETTINGS has a LANGUAGE row (sLang)");
  t = JSON.parse(await ev(p, "JSON.stringify(G.ui.texts())"));
  ok(t.includes("LANGUAGE") && t.includes("ENGLISH"), "language row shows LANGUAGE / ENGLISH");
  await ev(p, 'G.ui.UI.focus = "sLang"; G.ui.key("ArrowRight"); G.step(0.2); G.step(0.3)');
  ok((await ev(p, "G.lang.get()")) === "ru", "ArrowRight on the row switches to Russian");
  const saved = JSON.parse(await ev(p, 'localStorage.getItem("lr_settings") || "{}"'));
  ok(saved.lang === "ru", "the choice is written to lr_settings");
  t = JSON.parse(await ev(p, "JSON.stringify(G.ui.texts())"));
  ok(t.includes("НАСТРОЙКИ") && t.includes("ЯЗЫК") && t.includes("РУССКИЙ"), "the open screen re-renders in Russian without a reload");
  await ev(p, 'G.ui.key("ArrowRight"); G.step(0.2); G.step(0.3)');
  ok((await ev(p, "G.lang.get()")) === "en", "ArrowRight wraps back to English");
  await ev(p, 'G.ui.key("ArrowRight"); G.step(0.2); G.step(0.3)');
  await p.reload(); await ready(p);
  ok((await ev(p, "G.lang.get()")) === "ru", "a reload keeps the chosen language");
  t = JSON.parse(await ev(p, "JSON.stringify(G.ui.texts())"));
  ok(t.includes("ОДИНОЧНАЯ ИГРА"), "the reloaded main menu is Russian");
  await ctx.close();
}
{ // a fresh context ignores the previous one; ?lang=ru wins for one load and does not persist
  const a = await open("?test"); ok((await ev(a.p, "G.lang.get()")) === "en", "a fresh browser starts in English"); await a.ctx.close();
  const b = await open("?test&lang=ru");
  ok((await ev(b.p, "G.lang.get()")) === "ru", "?lang=ru boots the client in Russian");
  ok((await ev(b.p, 'JSON.parse(localStorage.getItem("lr_settings") || "{}").lang || ""')) === "", "the URL override does not write the save file");
  await b.p.goto(BASE + "?test"); await ready(b.p);
  ok((await ev(b.p, "G.lang.get()")) === "en", "without the parameter the next load is English again");
  await b.ctx.close();
  const c = await open("?test", () => { try { localStorage.setItem("lr_settings", JSON.stringify({ lang: "ru", music: 0.33 })); } catch (e) {} });
  ok((await ev(c.p, 'G.lang.get() === "ru" && JSON.parse(localStorage.getItem("lr_settings")).music === 0.33')), "the stored language loads next to the other settings");
  await c.ctx.close();
}

// ---------- 2. every screen in both languages: no overlaps, no cut strings, no missing glyphs ----------
const SIZES = [[1280, 720], [800, 450], [320, 200]];
const SETUP = [
  ["main", 'G.S.mode = "menu"; G.ui.go("main")'],
  ["create", 'G.ui.go("create")'],
  ["join", 'G.ui.set("name", "OPERATOR_12"); G.ui.set("code", "K7Q2P"); G.ui.go("join")'],
  ["settings", 'G.ui.go("settings"); G.ui.UI.back.settings = "main"'],
  ["controls", 'G.ui.go("controls"); G.ui.UI.back.controls = "main"'],
  ["look", 'G.ui.go("look"); G.ui.UI.back.look = "main"'],
  ["pause", 'G.S.mode = "pause"; G.ui.go("pause")'],
  ["over", 'G.S.mode = "over"; G.S.over = { score: 12345, kills: 42, time: 754, maxCombo: 9, bossKills: 2, best: 99999, nb: true, loop: 1 }; G.ui.go("over")'],
  ["upgrade", 'localStorage.setItem("lr_prog", JSON.stringify({ v: 1, tok: 6, up: { dmg: 10 } })); G.upOpen(true)'],
];
for (const lang of ["en", "ru"]) {
  const { ctx, p } = await open("?test");
  if (lang === "ru") await ev(p, 'G.lang.set("ru")');
  for (const [w, h] of SIZES) {
    await resizeTo(p, w, h);
    for (const [name, code] of SETUP) {
      await screen(p, code);
      await audit(p, lang, `${w}x${h} ${name}`, { shot: w === 800 && (name === "main" || name === "settings" || name === "look") ? name + "_" + w + "x" + h : "" });
    }
    // briefing chapters (built from BALANCE, 8 of them) in both languages
    await screen(p, 'G.S.mode = "menu"; G.ui.go("brief")');
    const chapters = await ev(p, "G.LOC.brief.pages().length");
    ok(chapters === 8, lang + " briefing has 8 chapters (" + chapters + ")");
    for (let i = 0; i < chapters; i++) {
      await audit(p, lang, `${w}x${h} brief_${i + 1}`, { shot: i === 0 && w === 800 ? "brief_" + w + "x" + h : "" });
      await ev(p, 'G.ui.key("ArrowRight"); G.step(0.2); G.step(0.3)');
    }
  }
  await ctx.close();
}

// ---------- 3. HUD, LEVEL SHOP, prompts, feed and banners in both languages ----------
const SHOP_LINES = (loc) => loc.shop.lines;
for (const lang of ["en", "ru"]) {
  const { ctx, p } = await open("?test");
  if (!GLYPHS) GLYPHS = new Set(JSON.parse(await ev(p, "JSON.stringify(G.font())")));
  if (lang === "ru") await ev(p, 'G.lang.set("ru")');
  for (const [w, h] of [[320, 200], [1280, 720]]) {
    await resizeTo(p, w, h);
    await ev(p, 'G.start(); G.god(true); G.noSpawn(true); G.clear(); G.S.cyc.shopIn = 99; G.step(1.0); G.S.banner = null; G.S.warn = null');
    await ev(p, 'G.S.score = 123450; G.S.combo = 7; G.S.comboT = 2; G.step(0.1)');
    await audit(p, lang, `${w}x${h} hud`, { shot: w === 320 ? "hud_" + w + "x" + h : "" });
    await ev(p, 'G.ui.go("debug"); G.step(0.4)');
    await audit(p, lang, `${w}x${h} debug_panel`, { shot: w === 800 ? "debug" : "" });
    await ev(p, 'G.ui.go(null); G.step(0.2)');
    await ev(p, 'G.S.warn = { txt: G.LOC.game.tideWarn, t: 2 }; G.S.banner = { t: 0, a: G.LOC.game.levelZero, b: G.LOC.game.breachSub, pri: 45 }; G.step(0.1)');
    await audit(p, lang, `${w}x${h} warning+banner`);
    await ev(p, 'G.S.warn = null; G.S.banner = null; G.tape.spawn(3); G.step(0.05); G.tape.aim(); G.step(0.05)');
    await audit(p, lang, `${w}x${h} tape_hint`, { shot: w === 1280 ? "tape" : "" });
    await ev(p, 'G.FEED.length = 0; G.step(0.02)');
    // LEVEL SHOP intro card (every line), then the aim hint on every counter
    await ev(p, 'G.coins.set(9999); G.shop.force(true); G.step(0.3)');
    const nLines = await ev(p, "G.LOC.shop.lines.length");
    for (let i = 0; i < nLines; i++) {
      await ev(p, `G.SHOP.line = ${i}; G.SHOP.introAt = G.S.real - 0.5; G.step(0.03)`);
      await audit(p, lang, `${w}x${h} shop_intro_${i}`, { shot: i === 1 && w === 1280 ? "shop_intro" : "" });
    }
    await ev(p, "G.SHOP.introAt = -99; G.step(0.1)");
    const slots = JSON.parse(await ev(p, "JSON.stringify(G.shop.info().slots)"));
    const want = w === 320 ? slots : slots.filter((s) => ["rail", "bazooka", "token"].includes(s.k));
    for (const s of want) {
      await ev(p, `G.FEED.length = 0; G.coins.set(9999); G.P.x = ${s.x}; G.P.z = ${s.z + 1.35}; G.step(0.05); G.shop.lookAt(${s.x}, 0.9, ${s.z}); G.step(0.05)`);
      const a = JSON.parse(await ev(p, "JSON.stringify(G.shop.aim())"));
      ok(a && a.k === s.k, `${lang} ${w}x${h} aim ${s.k} (${a && a.k})`);
      await audit(p, lang, `${w}x${h} aim_${s.k}`, { shot: w === 320 && s.k === "rail" ? "shop_aim" : "" });
    }
    // the soda machine is not one of the counter slots: aim at its vend window too
    { const v = JSON.parse(await ev(p, "JSON.stringify(G.S.L && G.S.L.vend ? G.S.L.vend : null)"));
      if (v) {
        await ev(p, `G.FEED.length = 0; G.coins.set(9999); G.P.x = ${v.x + 0.9}; G.P.z = ${v.z}; G.step(0.05); G.shop.lookAt(${v.x}, 0.4, ${v.z}); G.step(0.05)`);
        const a = JSON.parse(await ev(p, "JSON.stringify(G.shop.aim())"));
        ok(a && a.k === "soda", `${lang} ${w}x${h} aim soda (${a && a.k})`);
        await audit(p, lang, `${w}x${h} aim_soda`, { shot: w === 320 ? "shop_soda" : "" });
      } else ok(false, lang + " " + w + "x" + h + " soda machine exists in the shop zone");
    }
    await ev(p, "G.shop.exit(); G.step(0.4)");
    // every feed line the shop / items / co-op can show, three at a time on the narrowest screen
    if (w === 320) {
      const feeds = JSON.parse(await ev(p, `(() => { const { LOC, BALANCE } = G; return JSON.stringify([LOC.shop.entered, LOC.shop.closed, LOC.shop.closingLeft(10),
        ...Object.values(LOC.buy).filter((v) => typeof v === "string"), ...Object.keys(BALANCE.items).map((k) => LOC.buy.ok + ": " + LOC.items[k].name),
        ...Object.keys(BALANCE.items).map((k) => "BOB_THE_LONG " + LOC.buy.other + ": " + LOC.items[k].short), ...Object.values(LOC.used).filter((v) => typeof v === "string"),
        LOC.coins.lost, "+15 " + LOC.coin + " " + LOC.coins.tape, "+40 " + LOC.coin + " " + LOC.coins.boss, "+8 " + LOC.coin + " " + LOC.coins.zone,
        "BOB_THE_LONG: " + LOC.items.take.name, "BOB_THE_LONG: " + LOC.hud.outLong, "↑ BOB_THE_LONG " + LOC.coop.backIn, LOC.coop.backUp("BOB_THE_LONG"), "BOB_THE_LONG ✚ PLAYER_12"]); })()`));
      for (let i = 0; i < feeds.length; i += 3) {
        await ev(p, `G.FEED.length = 0; ${J(feeds.slice(i, i + 3))}.forEach((t) => G.feed(t, G.PAL.yel)); G.step(0.02)`);
        await audit(p, lang, `${w}x${h} feed_${i}`);
      }
      await ev(p, "G.FEED.length = 0; G.step(0.02)");
    }
  }
  await ctx.close();
}

// ---------- 4. touch layouts: button labels and settings switch language too ----------
for (const lang of ["en", "ru"]) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on("console", (m) => { if (m.type() === "error" && !/WebGL|swiftshader|Automatic fallback|GPU stall|AudioContext|version\?t=|CORS|ERR_FAILED|Failed to load resource/i.test(m.text())) errs.push(m.text().slice(0, 240)); });
  p.on("pageerror", (e) => errs.push("PAGEERROR " + e.message));
  await ready(p, "?touch&test&lang=" + lang);
  if (!GLYPHS) GLYPHS = new Set(JSON.parse(await ev(p, "JSON.stringify(G.font())")));
  ok((await ev(p, "G.lang.get()")) === lang, lang + " touch: URL language applied");
  ok(await ev(p, "G.touch.info().k >= 2"), lang + " touch: scaled pixel UI");
  await screen(p, 'G.ui.go("main")'); await audit(p, lang, "touch main");
  await screen(p, 'G.ui.go("settings"); G.ui.UI.back.settings = "main"'); await audit(p, lang, "touch settings");
  await screen(p, 'G.ui.go("controls"); G.ui.UI.back.controls = "main"'); await audit(p, lang, "touch controls");
  await ev(p, 'G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.9); G.S.banner = null; G.step(0.1)');
  const labels = JSON.parse(await ev(p, "JSON.stringify(G.ui.texts())"));
  const want = JSON.parse(await ev(p, "JSON.stringify([G.LOC.touch.fire, G.LOC.touch.jump, G.LOC.touch.slide, G.LOC.touch.auto])")); // gren/rush are contextual
  ok(want.every((l) => labels.includes(l)), lang + " touch: on-screen buttons are labelled (" + want.join(", ") + ")");
  await audit(p, lang, "touch play", { shot: "touch_play" });
  await ctx.close();
}

// ---------- 5. co-op style overlays that carry Russian/English copy (downed, reconnect, results) ----------
for (const lang of ["en", "ru"]) {
  const { ctx, p } = await open("?test");
  if (lang === "ru") await ev(p, 'G.lang.set("ru")');
  await resizeTo(p, 480, 270);
  await ev(p, 'G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.8); G.S.banner = null; G.step(0.1)');
  await ev(p, 'G.S.tapeMsg = { by: "PLAYER", at: G.S.real }; G.step(0.05)');
  await audit(p, lang, `${lang} tape freeze message`);
  await ctx.close();
}

ok(errs.length === 0, "no console errors (" + errs.length + ")" + (errs.length ? " " + errs.slice(0, 5).join(" | ") : ""));
const pass = res.filter((r) => r[0]).length;
console.log("SUMMARY " + pass + "/" + res.length);
await browser.close();
process.exit(res.every((r) => r[0]) ? 0 : 1);
