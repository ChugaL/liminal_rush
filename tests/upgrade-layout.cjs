// Canvas layout regression without WebGL or a browser dependency.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const source = ["00_lang.js", "16_ui.js", "17_screens.js"].map((f) => fs.readFileSync(path.join(root, "src", f), "utf8")).join("\n");
const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(`
const S = { real: 0 }, NET = {}, CR = {}, SETTINGS = { vhs: false }, TXT = { on: true, boxes: [] };
const UPGRADE_MAX = 10, UPG = { dmg: 0, spd: 1, resist: 2, rate: 3, regen: 4, jump: 5, luck: 8, med: 9 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function touchCanFullscreen() { return false; } // 26_touch.js is not loaded: the settings list is built at load time
function drawText(c, t, x, y, s, col, al) { TXT.boxes.push({ t, x: Math.round(x - tw(t, s) * al), y, w: tw(t, s), h: 7 * s }); }
${source}
const c = { fillRect() {} };
for (const [w, h] of [[320, 200], [400, 225], [640, 360], [800, 450]]) {
  UI.W = w; UI.H = h;
  for (const picks of [["dmg", "spd", "resist"], ["rate", "regen", "jump"], ["luck", "med", "dmg"], ["med"]]) {
    S.upOffer = { picks }; UI.items = []; UI.rects = []; UI.res = []; TXT.boxes = [];
    SCREENS.upgrade.draw(c);
    for (const b of TXT.boxes) {
      if (b.x < 0 || b.y < 0 || b.x + b.w > w || b.y + b.h > h) throw Error("Outside: " + b.t);
      if (b.t.includes("...")) throw Error("Truncated: " + b.t);
    }
    for (let i = 0; i < TXT.boxes.length; i++) for (const b of TXT.boxes.slice(i + 1)) {
      const a = TXT.boxes[i];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) throw Error("Overlap: " + a.t + " / " + b.t);
    }
    if (UI.items.length !== picks.length || UI.items.some((it) => it.h < 100)) throw Error("Missing full-card click targets");
  }
}
`, sandbox);
assert.ok(true);
console.log("PASS upgrade cards: all eight upgrades, four sizes, no overlaps or truncated text");
