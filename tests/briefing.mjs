// ИНСТРУКТАЖ (briefing) screen: the main-menu entry, every chapter at many window sizes and aspect ratios
// (nothing overlaps, nothing leaves the screen, no shortened strings), keyboard / mouse / wheel / touch input,
// rapid presses, reopening from chapter 1, and the main menu around it (settings, controls, solo start) still working.
// Needs the dev server:  PORT=8099 node server/server.js   ·   screenshots land in shots/brief/.
import fs from "fs";
import { fileURLToPath } from "url";
import { sleep } from "./botlib.mjs";
import { launch, mkPage, check, press, waitScr, texts, hasItem } from "./uilib.mjs";

process.env.LR_LANG = process.env.LR_LANG || "ru"; // RU chapter names: this suite reads the original Russian copy
const PORT = process.env.PORT || 8099, N = 8;
const SHOTS = fileURLToPath(new URL("../shots/brief/", import.meta.url));
fs.mkdirSync(SHOTS, { recursive: true });
const VPS = [[960, 540], [640, 360], [800, 450], [1024, 768], [1280, 720], [1920, 1080], [2560, 1080], [480, 270], [400, 700], [320, 200]];
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + m); };
const clean = (c) => !c.ov.length && !c.out.length && !c.cut.length;
const why = (c) => JSON.stringify({ ov: c.ov.slice(0, 2), out: c.out.slice(0, 2), cut: c.cut.slice(0, 2) });
const ev = (p, code) => p.evaluate(code);
// wait for n freshly rendered UI frames
async function tick(p, n = 2) {
  let last = await ev(p, "G.S.real"), k = 0; const t0 = Date.now();
  while (k < n && Date.now() - t0 < 8000) { await sleep(25); const r = await ev(p, "G.S.real"); if (r !== last) { k++; last = r; } }
}
const key = async (p, code) => { await ev(p, `G.ui.key(${JSON.stringify(code)})`); await tick(p); };
const tap = async (p, id) => { await press(p, id); await tick(p); };
// current chapter from the "n/8" counter, the chapter heading right after it, and the scroll marker "▼ 1–12/20"
async function state(p) {
  const t = await texts(p), i = t.findIndex((s) => /^\d+\/\d+$/.test(s)), m = i >= 0 ? /^(\d+)\/(\d+)$/.exec(t[i]) : null;
  const sc = t.map((s) => /^(▲?)(▼?) (\d+)–(\d+)\/(\d+)$/.exec(s)).find(Boolean);
  return { ch: m && +m[2] === N ? +m[1] : 0, head: i >= 0 ? t[i + 1] : "", scroll: sc ? { up: !!sc[1], dn: !!sc[2], a: +sc[3], b: +sc[4], n: +sc[5] } : null };
}
async function openBrief(p) { await ev(p, "G.ui.go('main')"); await tick(p); await tap(p, "mBrief"); return waitScr(p, "brief", 3000); }

const browser = await launch(), errs = [];

// ---------- desktop ----------
{
  const p = await mkPage(browser, `http://localhost:${PORT}/?test`, { width: 960, height: 540 }, "brief", errs);
  await tick(p, 3);
  const t = await texts(p), order = ["ОДИНОЧНАЯ ИГРА", "СОЗДАТЬ КОМНАТУ", "ПОДКЛЮЧИТЬСЯ", "ИНСТРУКТАЖ", "ПЕРСОНАЖ", "НАСТРОЙКИ", "УПРАВЛЕНИЕ"].map((s) => t.indexOf(s));
  ok(await hasItem(p, "mBrief"), "main menu has the ИНСТРУКТАЖ button");
  ok(order.every((v, i) => v >= 0 && (!i || v > order[i - 1])), "main menu order: play / room / join / ИНСТРУКТАЖ / ПЕРСОНАЖ / НАСТРОЙКИ / УПРАВЛЕНИЕ");

  // every chapter at every window size; long chapters are scrolled to the end
  for (const [w, h] of VPS) {
    await p.setViewportSize({ width: w, height: h }); await tick(p, 3);
    await ev(p, "G.ui.go('main')"); await tick(p);
    const cm = await check(p); ok(clean(cm), `${w}x${h} main menu fits (UI ${cm.W}x${cm.H}) ${clean(cm) ? "" : why(cm)}`);
    ok(await openBrief(p), `${w}x${h} ИНСТРУКТАЖ opens`);
    let bad = [], scrolled = 0, heads = new Set();
    for (let i = 1; i <= N; i++) {
      await key(p, "Digit" + i);
      const s = await state(p); heads.add(s.head);
      if (s.ch !== i) bad.push(`ch${i}: counter ${s.ch}`);
      let c = await check(p); if (!clean(c)) bad.push(`ch${i} ${why(c)}`);
      if (w === 960 || w === 320 || w === 400) await p.screenshot({ path: `${SHOTS}${w}x${h}_ch${i}.png` });
      if (s.scroll) {
        scrolled++; let st = s.scroll, guard = 0;
        if (st.up || !st.dn || st.a !== 1) bad.push(`ch${i}: scroll starts at ${JSON.stringify(st)}`);
        while (st && st.dn && guard++ < 80) { await key(p, "ArrowDown"); st = (await state(p)).scroll; c = await check(p); if (!clean(c)) bad.push(`ch${i} scrolled ${why(c)}`); }
        if (!st || st.dn || st.b !== st.n) bad.push(`ch${i}: could not scroll to the end ${JSON.stringify(st)}`);
        if (w === 320) await p.screenshot({ path: `${SHOTS}${w}x${h}_ch${i}_end.png` });
        await key(p, "ArrowUp"); const up = (await state(p)).scroll; if (!up || up.b !== st.b - 1 && up.a !== st.a - 1) bad.push(`ch${i}: ArrowUp did not scroll back`);
      }
    }
    ok(!bad.length, `${w}x${h} all ${N} chapters lay out cleanly${scrolled ? ` (${scrolled} scroll, scrolled to the end)` : ""} ${bad.slice(0, 3).join(" ; ")}`);
    ok(heads.size === N && ![...heads].some((x) => !x), `${w}x${h} ${N} distinct chapter headings`);
    await key(p, "Escape"); ok((await ev(p, "G.ui.scr")) === "main", `${w}x${h} Esc returns to the main menu`);
  }

  // keyboard paging, wrap-around, Enter on the focused ▶, reopen from chapter 1
  await p.setViewportSize({ width: 960, height: 540 }); await tick(p, 3);
  await openBrief(p);
  ok((await state(p)).ch === 1, "opens on chapter 1");
  const seq = [["ArrowRight", 2], ["KeyD", 3], ["PageDown", 4], ["ArrowLeft", 3], ["KeyA", 2], ["PageUp", 1], ["ArrowLeft", 8], ["ArrowRight", 1], ["Numpad7", 7], ["Digit9", 7]];
  let kb = [];
  for (const [k, want] of seq) { await key(p, k); const s = await state(p); if (s.ch !== want) kb.push(`${k}→${s.ch} (want ${want})`); }
  ok(!kb.length, "keyboard: ←/→, A/D, PgUp/PgDn, digits, wrap 1↔8, Digit9 ignored " + kb.join(" "));
  await key(p, "Digit1"); await key(p, "Enter"); ok((await state(p)).ch === 2, "Enter on the focused ▶ pages forward");
  await key(p, "Digit6"); await key(p, "Escape");
  ok((await ev(p, "G.ui.scr")) === "main", "Esc from chapter 6 → main menu");
  ok(await openBrief(p) && (await state(p)).ch === 1, "reopening starts again from chapter 1");
  await tap(p, "bf5"); ok((await state(p)).ch === 5, "chapter button 5");
  await tap(p, "bfPrev"); ok((await state(p)).ch === 4, "◀ button");
  await tap(p, "bfNext"); await tap(p, "bfNext"); ok((await state(p)).ch === 6, "▶ button");
  await tap(p, "bfBack"); ok((await ev(p, "G.ui.scr")) === "main", "НАЗАД button → main menu");

  // rapid presses inside one frame: no skipped / doubled state, no stuck screen
  await openBrief(p);
  await ev(p, "for (let i = 0; i < 20; i++) G.ui.press('bfNext')"); await tick(p, 3);
  ok((await state(p)).ch === 1 + (20 % N), `20 ▶ presses in one frame → chapter ${1 + (20 % N)}`);
  await ev(p, "G.ui.press('bfBack'); G.ui.press('bfBack'); G.ui.press('mBrief')"); await tick(p, 3);
  const rs = await ev(p, "G.ui.scr"); ok(rs === "main" || rs === "brief", `НАЗАД×2 + ИНСТРУКТАЖ in one frame → ${rs}`);
  if (rs !== "main") { await key(p, "Escape"); }
  for (let i = 0; i < 6; i++) { await tap(p, "mBrief"); await key(p, "Escape"); }
  ok((await ev(p, "G.ui.scr")) === "main" && (await check(p)).n > 5, "6× open / close in a row → main menu intact");

  // real mouse: click a chapter button and НАЗАД at canvas coordinates; wheel scrolls a long chapter
  const click = async (id) => {
    const r = await ev(p, `(() => { const it = G.ui.items().find((i) => i.id === ${JSON.stringify(id)}), c = G.ui.check(), b = document.getElementById("view").getBoundingClientRect();
      return it && { x: b.x + (it.x + it.w / 2) * b.width / c.W, y: b.y + (it.y + it.h / 2) * b.height / c.H }; })()`);
    if (!r) return false; await p.mouse.move(r.x, r.y); await tick(p); await p.mouse.down(); await tick(p); await p.mouse.up(); await tick(p, 3); return true;
  };
  await ev(p, "G.ui.go('main')"); await tick(p);
  ok(await click("mBrief") && (await ev(p, "G.ui.scr")) === "brief", "mouse click on ИНСТРУКТАЖ opens it");
  ok(await click("bf3") && (await state(p)).ch === 3, "mouse click on chapter 3");
  ok(await click("bfNext") && (await state(p)).ch === 4, "mouse click on ▶");
  ok(await click("bfBack") && (await ev(p, "G.ui.scr")) === "main", "mouse click on НАЗАД → main menu");
  await p.setViewportSize({ width: 320, height: 200 }); await tick(p, 3);
  await openBrief(p);
  let wheelCh = 0;
  for (let i = 1; i <= N && !wheelCh; i++) { await key(p, "Digit" + i); if ((await state(p)).scroll) wheelCh = i; }
  if (wheelCh) {
    const s0 = (await state(p)).scroll; await p.mouse.move(160, 100); await p.mouse.wheel(0, 120); await tick(p, 3);
    const s1 = (await state(p)).scroll; await p.mouse.wheel(0, -120); await tick(p, 3); const s2 = (await state(p)).scroll;
    ok(s1 && s1.a === s0.a + 1 && s2 && s2.a === s0.a && (await state(p)).ch === wheelCh, `mouse wheel scrolls chapter ${wheelCh} at 320x200 without paging`);
  } else ok(false, "some chapter scrolls at 320x200");
  await key(p, "Escape"); await p.setViewportSize({ width: 960, height: 540 }); await tick(p, 3);

  // the menu around it still works: settings, controls, solo start, back to the menu, ИНСТРУКТАЖ again
  await tap(p, "mSet"); ok(await waitScr(p, "settings", 3000), "НАСТРОЙКИ opens"); await key(p, "Escape"); ok(await waitScr(p, "main", 3000), "НАСТРОЙКИ → main");
  await tap(p, "mCtl"); ok(await waitScr(p, "controls", 3000), "УПРАВЛЕНИЕ opens"); await key(p, "Escape"); ok(await waitScr(p, "main", 3000), "УПРАВЛЕНИЕ → main");
  await openBrief(p); await key(p, "Escape");
  await tap(p, "mSolo");
  let t0 = Date.now(); while (Date.now() - t0 < 8000 && (await ev(p, "G.S.mode")) === "menu") await sleep(100);
  const mode = await ev(p, "G.S.mode"); ok(mode !== "menu", `ОДИНОЧНАЯ ИГРА still starts a run after the briefing (mode ${mode})`);
  await p.screenshot({ path: `${SHOTS}solo_start.png` });
  await ev(p, "G.ui.go('main')"); await tick(p, 3);
  ok(await openBrief(p), "ИНСТРУКТАЖ opens again after a run");
  await p.close();
}

// ---------- touch ----------
{
  const p = await mkPage(browser, `http://localhost:${PORT}/?touch&test`, { width: 960, height: 540 }, "brief-touch", errs);
  await tick(p, 3);
  ok(await openBrief(p), "touch: ИНСТРУКТАЖ opens");
  await key(p, "Digit2"); const h2 = (await state(p)).head;
  ok(/СЕНСОР/.test(h2), `touch: chapter 2 explains the touch controls ("${h2}")`);
  for (const [w, h] of [[960, 540], [640, 360], [800, 450], [400, 700], [320, 200]]) {
    await p.setViewportSize({ width: w, height: h }); await tick(p, 3);
    let bad = [], btns = 0;
    for (let i = 1; i <= N; i++) {
      await key(p, "Digit" + i); const s = await state(p), c = await check(p);
      if (!clean(c)) bad.push(`ch${i} ${why(c)}`);
      if (s.scroll) {
        const up = await hasItem(p, "bfUp"), dn = await hasItem(p, "bfDn"); if (!up || !dn) bad.push(`ch${i}: no ▲/▼ buttons`); else btns++;
        await tap(p, "bfDn"); const s1 = (await state(p)).scroll; await tap(p, "bfUp"); const s2 = (await state(p)).scroll;
        if (!s1 || s1.a <= s.scroll.a || !s2 || s2.a !== s.scroll.a) bad.push(`ch${i}: ▲/▼ ${JSON.stringify([s.scroll, s1, s2])}`);
      } else if (await hasItem(p, "bfDn")) bad.push(`ch${i}: ▼ shown without scrolling`);
      if (w === 640 || w === 320) await p.screenshot({ path: `${SHOTS}touch_${w}x${h}_ch${i}.png` });
    }
    ok(!bad.length, `touch ${w}x${h}: chapters clean${btns ? `, ▲/▼ on ${btns}` : ""} ${bad.slice(0, 3).join(" ; ")}`);
  }
  await tap(p, "bfBack"); ok((await ev(p, "G.ui.scr")) === "main", "touch: НАЗАД → main menu");
  await p.close();
}

ok(!errs.length, "no console / page errors " + errs.slice(0, 3).join(" | "));
await browser.close();
console.log(fails ? `FAILED ${fails}` : "ALL PASS");
process.exit(fails ? 1 : 0);
