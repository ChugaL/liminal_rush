// Canvas layout regression without WebGL or a browser: the token upgrade screen and the HUD progression block.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { test } = require("node:test");
const root = path.resolve(__dirname, "..");
const rd = (f) => fs.readFileSync(path.join(root, "src", f), "utf8");
const hud = rd("18_hud.js");
const hudPart = hud.slice(hud.indexOf("function hudUpRows("), hud.indexOf("function hudBL(c) {"));
const source = [rd("00_config.js"), rd("00_lang.js"), rd("16_ui.js"), rd("17_screens.js"), hudPart].join("\n");
const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(`
const S = { real: 0 }, NET = {}, CR = {}, SETTINGS = { vhs: false }, TXT = { on: true, boxes: [] };
const UPG = {}, PROG = { tok: 0 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function upCan(k) { const lv = UPG[k] | 0; return lv < UPGRADE_MAX && PROG.tok >= upCost(lv); }
function touchCanFullscreen() { return false; } // 26_touch.js is not loaded: the settings list is built at load time
function drawText(c, t, x, y, s, col, al) { TXT.boxes.push({ t, x: Math.round(x - tw(t, s) * al), y, w: tw(t, s), h: 7 * s }); }
${source}
langSync("ru");
Object.assign(UPG, upClean({}));
const c = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ width: 0 })), set: (t, k, v) => ((t[k] = v), true) });
function check(w, h, tag) {
  for (const b of TXT.boxes) {
    if (b.x < 0 || b.y < 0 || b.x + b.w > w || b.y + b.h > h) throw Error(tag + " outside: " + b.t);
    if (b.t.includes("...")) throw Error(tag + " truncated: " + b.t);
  }
  for (let i = 0; i < TXT.boxes.length; i++) for (const b of TXT.boxes.slice(i + 1)) {
    const a = TXT.boxes[i];
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) throw Error(tag + " overlap: " + a.t + " / " + b.t);
  }
}
this.T = {
  prof(tok, up) { PROG.tok = tok; Object.assign(UPG, upClean(up)); },
  up(w, h) {
    UI.W = w; UI.H = h; S.upOffer = { got: null }; UI.items = []; UI.rects = []; UI.res = []; TXT.boxes = []; UI.focus = "";
    SCREENS.upgrade.draw(c); check(w, h, "upgrade " + w + "x" + h);
    return JSON.stringify({ items: UI.items.map((it) => ({ id: it.id, x: it.x, y: it.y, w: it.w, h: it.h, dis: !!it.dis })), texts: TXT.boxes.map((b) => b.t) });
  },
  hud(w, h, hide) {
    UI.W = w; UI.H = h; S.hideVM = !!hide; TXT.boxes = [];
    const r = hudUpRows(); if (r) hudUpgrades(c, 6, h - 6 - r * 9); check(w, h, "hud");
    return JSON.stringify({ rows: r, right: Math.max(0, ...TXT.boxes.map((b) => b.x + b.w)), texts: TXT.boxes.map((b) => b.t) });
  },
  cost: (lv) => upCost(lv), keys: () => JSON.stringify(UPGRADE_KEYS), L: LOC.upg,
};
`, sandbox);
const T = sandbox.T, KEYS = JSON.parse(T.keys()), L = T.L;
const SIZES = [[320, 200], [400, 225], [480, 270], [640, 360], [800, 450], [1280, 720], [225, 400], [640, 270]];
const PROFILES = [
  ["fresh", 0, {}],
  ["one token", 1, {}],
  ["short", 1, { dmg: 4, spd: 8, resist: 4, rate: 9, regen: 5, jump: 4, luck: 8, med: 4 }],
  ["mixed", 7, { dmg: 0, spd: 1, resist: 2, rate: 3, regen: 4, jump: 5, luck: 8, med: 10 }],
  ["rich", 99, { dmg: 10, spd: 10, resist: 9 }],
  ["all max", 12, Object.fromEntries(KEYS.map((k) => [k, 10]))],
];
const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("upgrade screen: eight cards + ДАЛЕЕ at every size and token balance, no overlaps or truncated text", () => {
  for (const [w, h] of SIZES) for (const [name, tok, up] of PROFILES) {
    T.prof(tok, Object.assign(Object.fromEntries(KEYS.map((k) => [k, 0])), up));
    const r = JSON.parse(T.up(w, h)), tag = name + " " + w + "x" + h;
    assert.deepEqual(r.items.map((i) => i.id), [...KEYS.map((k) => "up_" + k), "up_done"], tag);
    for (const it of r.items) assert.ok(it.x >= 0 && it.y >= 0 && it.x + it.w <= w && it.y + it.h <= h, tag + " inside " + it.id);
    for (let i = 0; i < r.items.length; i++) for (const b of r.items.slice(i + 1)) assert.ok(!over(r.items[i], b), tag + " overlap " + r.items[i].id + "/" + b.id);
    assert.ok(r.items.slice(0, 8).every((it) => it.h >= 24 && it.w >= 80), tag + " card click targets");
    const want = [], got = r.texts.filter((t) => t === L.max || t.startsWith(L.up + " ") || t.startsWith(L.need + " "));
    KEYS.forEach((k, i) => {
      const lv = up[k] | 0, c = T.cost(lv);
      want.push(lv >= 10 ? L.max : tok >= c ? L.up + " ◆ " + c : L.need + " ◆ " + c);
      assert.equal(r.items[i].dis, lv >= 10, tag + " maxed card is inert: " + k);
    });
    assert.deepEqual(got.sort(), want.sort(), tag + " state lines");
    assert.ok(r.texts.includes("◆ " + L.tokN(tok)), tag + " token balance shown");
  }
});

test("HUD block: nothing for a fresh profile, only owned upgrades, token line with the requirement", () => {
  const zero = Object.fromEntries(KEYS.map((k) => [k, 0]));
  T.prof(0, zero); assert.equal(JSON.parse(T.hud(480, 270)).rows, 0);
  T.prof(3, zero); let r = JSON.parse(T.hud(480, 270));
  assert.equal(r.rows, 1); assert.deepEqual(r.texts, ["◆ 3 ЖЕТОНА"]);
  T.prof(0, Object.assign({}, zero, { dmg: 2, luck: 1, med: 10 })); r = JSON.parse(T.hud(480, 270));
  assert.equal(r.rows, 2); assert.deepEqual(r.texts, [L.dmg.s, L.luck.s, L.med.s]);
  T.prof(1, Object.fromEntries(KEYS.map((k) => [k, 4]))); r = JSON.parse(T.hud(480, 270));
  assert.equal(r.texts[0], "◆ 1 ЖЕТОН · " + L.need + " 2");
  T.prof(5, Object.fromEntries(KEYS.map((k) => [k, 10]))); r = JSON.parse(T.hud(480, 270));
  assert.equal(r.texts[0], "◆ 5 ЖЕТОНОВ"); assert.equal(r.rows, 5);
  T.prof(99, Object.fromEntries(KEYS.map((k) => [k, 9]))); r = JSON.parse(T.hud(320, 200));
  assert.ok(r.right <= 6 + 148, "fits the reserved 148 px: " + r.right);
  assert.equal(JSON.parse(T.hud(480, 270, true)).rows, 0, "hidden with the viewmodel");
});

test("cost curve: 1/2/3 tokens per level, 18 per upgrade", () => {
  assert.deepEqual(Array.from({ length: 10 }, (_, i) => T.cost(i)), [1, 1, 1, 1, 2, 2, 2, 2, 3, 3]);
  assert.equal(Array.from({ length: 10 }, (_, i) => T.cost(i)).reduce((a, b) => a + b, 0), 18);
  assert.equal(L.tokN(1) + "|" + L.tokN(2) + "|" + L.tokN(5) + "|" + L.tokN(11) + "|" + L.tokN(21) + "|" + L.tokN(22), "1 ЖЕТОН|2 ЖЕТОНА|5 ЖЕТОНОВ|11 ЖЕТОНОВ|21 ЖЕТОН|22 ЖЕТОНА");
});
