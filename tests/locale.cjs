// Locale contract: EN is the default, RU is complete, both tables mirror each other, EN copy has no
// Cyrillic, every glyph the tables use exists in the 5x7 font, the briefing builds in both languages,
// and the choice persists in lr_settings.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");

function store(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}
// 00_config + 00_lang + 01_util (for the font) in one sandbox; the DOM/storage bits are stubbed
function game(storage = store(), search = "") {
  const context = vm.createContext({
    localStorage: storage, location: { search }, document: { documentElement: {} }, console,
    Reflect, Proxy, JSON, Object, Array, Set, Math, Map,
  });
  vm.runInContext(read("00_config.js") + "\n" + read("00_lang.js") + "\n" + read("01_util.js") +
    "\nconst TOUCH = { on: false };" +
    "\nthis.api = { LOC, LOC_TABLE, LANG_KEYS, LANG_LABELS, langGet, langSet, langSync, themeName, themeSub, FONT, BALANCE, UPGRADE_KEYS, UPGRADE_MAX };", context);
  return { context, storage, api: context.api };
}
const EN = { name: "LEVEL 0", sub: "THE BACKROOMS", id: "backrooms" }, SHOP = { name: "SHOP", sub: "30 SECONDS TO SHOP", id: "shop" };
const strings = (o, out = []) => { for (const k in o) { const v = o[k]; if (typeof v === "string") out.push(v); else if (v && typeof v === "object") strings(v, out); } return out; };

test("English is the default, Russian switches instantly and invalid codes fall back", () => {
  const g = game();
  assert.equal(g.api.langGet(), "en");
  assert.deepEqual(Array.from(g.api.LANG_KEYS), ["en", "ru"]);
  assert.equal(g.api.LANG_LABELS.en, "ENGLISH"); assert.equal(g.api.LANG_LABELS.ru, "РУССКИЙ");
  assert.equal(g.api.LOC.menu.solo, "SOLO PLAY");
  assert.equal(g.api.langSet("ru"), "ru");
  assert.equal(g.api.LOC.menu.solo, "ОДИНОЧНАЯ ИГРА");
  assert.equal(g.api.LOC.hud.kills(7), "УБИЙСТВ 7");
  assert.equal(g.api.langSet("en"), "en");
  assert.equal(g.api.LOC.hud.kills(7), "KILLS 7");
  assert.equal(g.api.langSet("de"), "en", "unknown codes fall back to EN");
  assert.equal(g.api.langSync("ru"), "ru", "loadSettings-style sync");
  assert.equal(g.api.langSync("de"), "ru", "invalid sync is ignored");
});

test("?lang= boots in that language for one load and rejects unsupported values", () => {
  assert.equal(game(store(), "?test&lang=ru").api.langGet(), "ru");
  assert.equal(game(store(), "?lang=en&room=ABCDE").api.langGet(), "en");
  assert.equal(game(store(), "?test&lang=de").api.langGet(), "en");
  assert.equal(game(store(), "?lang=FR").api.langGet(), "en");
});

test("the choice is persisted in lr_settings.lang next to the other settings and restored on load", () => {
  const g = game(store({ lr_settings: JSON.stringify({ lang: "ru", music: 0.33 }) }));
  assert.equal(g.api.langGet(), "ru");
  g.api.langSet("en");
  const saved = JSON.parse(g.storage.map.get("lr_settings"));
  assert.equal(saved.lang, "en");
  assert.equal(saved.music, 0.33, "other settings survive a language switch");
  assert.equal(game(store({ lr_settings: JSON.stringify({ music: 0.5 }) })).api.langGet(), "en", "old saves without lang boot in EN");
});

test("both tables have an identical structure and matching value types", () => {
  const g = game(), diffs = [];
  const walk = (a, b, p) => {
    if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) { if (typeof a !== typeof b) diffs.push(p + ": " + typeof a + " vs " + typeof b); return; }
    for (const k of Object.keys(a)) if (!(k in b)) diffs.push(p + "." + k + ": missing in RU");
    for (const k of Object.keys(b)) if (!(k in a)) diffs.push(p + "." + k + ": missing in EN");
    for (const k of Object.keys(a)) if (k in b) walk(a[k], b[k], p + "." + k);
  };
  walk(g.api.LOC_TABLE.en, g.api.LOC_TABLE.ru, "LOC");
  assert.deepEqual(diffs, []);
});

test("the EN copy contains no Cyrillic while the RU copy is actually Russian", () => {
  const g = game(), cyr = /[\u0400-\u04FF]/;
  const en = strings(g.api.LOC_TABLE.en), ru = strings(g.api.LOC_TABLE.ru);
  assert.deepEqual(en.filter((s) => cyr.test(s)), []);
  assert.ok(ru.filter((s) => cyr.test(s)).length > en.length * 0.55, "most RU strings are Cyrillic (" + ru.filter((s) => cyr.test(s)).length + "/" + ru.length + ")");
  assert.ok(ru.length > 250 && en.length === ru.length, "both tables carry every leaf string");
});

test("every glyph used by either language exists in the 5x7 bitmap font", () => {
  const g = game(), missing = new Map();
  const walk = (o) => { for (const k in o) { const v = o[k]; if (typeof v === "string") {
    for (const ch of v.toUpperCase()) if (!(ch in g.api.FONT) && !missing.has(ch)) missing.set(ch, k);
  } else if (v && typeof v === "object") walk(v); } };
  walk(g.api.LOC_TABLE.en); walk(g.api.LOC_TABLE.ru);
  assert.deepEqual(Array.from(missing.keys()), [], "glyphs missing from FONT: " + JSON.stringify(Array.from(missing.entries())));
  assert.ok(g.api.FONT["⏸"], "the STOP FRAME pause glyph is drawable");
});

test("the briefing builds 8 chapters in both languages from BALANCE", () => {
  for (const lang of ["en", "ru"]) {
    const g = game(); g.api.langSet(lang);
    const pages = g.api.LOC.brief.pages(), cyr = /[\u0400-\u04FF]/;
    assert.equal(pages.length, 8, lang + " chapters");
    for (const pg of pages) {
      assert.ok(pg.h && pg.h.length > 3, lang + " chapter header");
      assert.ok(pg.b.length >= 3 && pg.b.every(([k, d]) => k && d && d.length >= 4), lang + " chapter rows");
      if (lang === "en") assert.ok(!cyr.test(pg.h) && pg.b.every(([, d]) => !cyr.test(d)), "EN briefing has no Cyrillic: " + pg.h);
      else assert.ok(cyr.test(pg.h), "RU briefing is Russian: " + pg.h);
    }
    const all = pages.map((pg) => pg.h + " " + pg.b.map(([k, d]) => k + " " + d).join(" ")).join(" ");
    assert.ok(all.includes(String(g.api.BALANCE.items.soda.price)), lang + " soda price comes from BALANCE");
    assert.ok(all.includes(String(g.api.BALANCE.shop.first)), lang + " shop cadence comes from BALANCE");
    assert.ok(pages.some((pg) => /WEAPONS|ОРУЖИЕ/i.test(pg.h) && pg.b.some(([k]) => /SHOTGUN|ДРОБОВИК/i.test(k))), lang + " weapon chapter is present");
  }
});

test("the shop zone name follows the language while the other levels stay English", () => {
  const g = game();
  assert.equal(g.api.themeName(SHOP), "SHOP");
  assert.equal(g.api.themeSub(SHOP), "30 SECONDS TO SHOP");
  g.api.langSet("ru");
  assert.equal(g.api.themeName(SHOP), "МАГАЗИН");
  assert.equal(g.api.themeSub(SHOP), "30 СЕКУНД НА ПОКУПКИ");
  assert.equal(g.api.themeName(EN), "LEVEL 0");
  assert.equal(g.api.themeSub(EN), "THE BACKROOMS");
});

test("formatters keep their numbers and units in both languages", () => {
  const g = game();
  const en = g.api.LOC;
  assert.equal(en.hud.combo("2.0", 7), "×2.0 COMBO 7");
  assert.equal(en.hud.timeLeft("12.3"), "LEFT: 12.3 S");
  assert.match(en.shop.closingLeft(10), /10 S/);
  assert.equal(en.buy.price(45), "45 ◉");
  assert.equal(en.upg.tokN(1), "1 TOKEN");
  assert.equal(en.upg.tokN(3), "3 TOKENS");
  assert.equal(en.soda.zones(1), "FOR 1 ZONE");
  assert.equal(en.soda.zones(3), "FOR 3 ZONES");
  assert.equal(en.debug.frameLine("1.0", "2.0", "3.0", 240), "T 1.0 · R 2.0 · G 3.0 MS · 240P");
  g.api.langSet("ru");
  assert.equal(g.api.LOC.hud.combo("2.0", 7), "×2.0 КОМБО 7");
  assert.equal(g.api.LOC.hud.timeLeft("12.3"), "ДО КОНЦА: 12.3 С");
  assert.match(g.api.LOC.shop.closingLeft(10), /10 С/);
  assert.equal(g.api.LOC.upg.tokN(1), "1 ЖЕТОН");
  assert.equal(g.api.LOC.upg.tokN(3), "3 ЖЕТОНА");
  assert.equal(g.api.LOC.upg.tokN(5), "5 ЖЕТОНОВ");
  assert.equal(g.api.LOC.soda.zones(3), "НА 3 ЗОНЫ");
  assert.equal(g.api.LOC.debug.frameLine("1.0", "2.0", "3.0", 240), "Т 1.0 · Р 2.0 · Г 3.0 МС · 240P");
});
