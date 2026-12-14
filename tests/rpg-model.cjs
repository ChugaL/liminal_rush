const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const src = (name) => fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");
const levels = src("05_levels.js"), render = src("07_render.js");
const shop = levels.slice(levels.indexOf("function buildShopItem("), levels.indexOf("GEN.shop ="));
const held = render.slice(render.indexOf("function buildRPG("), render.indexOf("// --- light selection"));
vm.runInNewContext(`
const assert = check, O = (name, opts = {}) => ({ name, ...opts }), SHOP_RAILC = [0.35, 0.95, 1];
class MB {
  constructor() { this.boxes = []; }
  box(...args) { for (let i = 0; i < 3; i++) assert(args[i] < args[i + 3], "Invalid box"); this.boxes.push(args); }
  data() { return this.boxes; }
}
const makeMesh = data => data;
${shop}
${held}
const mb = new MB(); buildShopItem(mb, "bazooka", 10, 0.95, 20);
assert(mb.boxes.length >= 10, "Missing shop RPG");
assert(mb.boxes.filter(b => b[6].em > 0).length === 8, "Missing shop glow details (side rocket magazine adds two strips)");
const rpg = buildRPG(), glow = rpg.parts.find(p => p.t === 2).m;
assert(glow.length === 4 && glow.every(b => b[6].em > 0), "Missing held RPG glow details");
assert(rpg.muzzle[2] === -0.71, "Muzzle must not change");
`, { check: assert });
console.log("PASS RPG models: shop geometry, glowing details, unchanged muzzle");
