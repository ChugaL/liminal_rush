const assert = require("node:assert/strict");
const { test } = require("node:test");
const G = require("../server/shared");
const { Run } = require("../server/sim");

const I = G.BALANCE.items.soda, SLOTS = G.BALANCE.shopSlots;

test("soda: one glass per visit syrup, valid syrups only, its stat only", () => {
  for (const bad of [undefined, -1, I.syrups.length, 1.5, "0"]) assert.equal(G.wGive(G.newWeapons(), "soda", bad), false, "syrup " + bad);
  I.syrups.forEach(([stat, mul], sy) => {
    const w = G.newWeapons();
    assert.equal(G.wFull(w, "soda"), false);
    assert.equal(G.wGive(w, "soda", sy), true);
    assert.equal(w.soda, sy + 1); assert.equal(w.sodaZ, I.zones);
    assert.equal(G.wFull(w, "soda"), true, "a second glass is refused while the first works");
    for (const k of ["rate", "spd", "dmg", "resist"]) assert.equal(G.sodaMul(w, k), k === stat ? mul : 1);
  });
  assert.equal(G.sodaMul(null, "dmg"), 1);
});

test("soda wears off after the configured number of zones", () => {
  const w = G.newWeapons(); G.wGive(w, "soda", 2);
  for (let i = 1; i < I.zones; i++) { assert.equal(G.sodaZone(w), false); assert.equal(w.sodaZ, I.zones - i); }
  assert.equal(G.sodaZone(w), true, "the last zone reports the end once");
  assert.equal(w.soda, 0); assert.equal(w.sodaZ, 0); assert.equal(G.sodaMul(w, "dmg"), 1);
  assert.equal(G.sodaZone(w), false, "no glass -> nothing to wear off");
  assert.equal(G.wFull(w, "soda"), false, "a new glass can be bought again");
  G.wGive(w, "soda", 0); G.wClearItems(w); assert.equal(w.soda, 0); assert.equal(w.sodaZ, 0);
});

test("sale price: 20% off on the marked counter only, the machine never discounts", () => {
  SLOTS.forEach((k, ds) => {
    for (let j = 0; j < SLOTS.length; j++) assert.equal(G.shopPrice(SLOTS[j], ds), j === ds ? Math.round(G.BALANCE.items[k].price * (1 - G.BALANCE.shop.sale)) : G.BALANCE.items[SLOTS[j]].price);
    assert.equal(G.shopPrice("soda", ds), I.price);
  });
  for (const bad of [-1, undefined, SLOTS.length, 0.5]) assert.equal(G.shopPrice("vest", bad), G.BALANCE.items.vest.price);
  assert.equal(G.shopSlotKey(G.SODA_SLOT), "soda"); assert.equal(G.SODA_SLOT, SLOTS.length);
  for (let s = 0; s < SLOTS.length; s++) assert.equal(G.shopSlotKey(s), SLOTS[s]);
  assert.equal(G.shopSlotKey(G.SODA_SLOT + 1), undefined);
});

test("offers never repeat the previous visit and stay in range", () => {
  for (const n of [SLOTS.length, I.syrups.length]) {
    for (let prev = 0; prev < n; prev++) for (let i = 0; i <= 20; i++) { const v = G.offerPick(prev, n, i / 20 - (i === 20 ? 1e-9 : 0)); assert.ok(Number.isInteger(v) && v >= 0 && v < n && v !== prev, n + "/" + prev + " -> " + v); }
    for (const prev of [-1, undefined, n]) { const v = G.offerPick(prev, n, 0.999999); assert.ok(v >= 0 && v < n); }
  }
  assert.equal(G.offerPick(0, 1, 0.5), 0);
});

test("server buy: machine distance, coins, one glass, sale counter price, closed shop", () => {
  const run = Object.create(Run.prototype), out = [];
  run.personal = (p, m) => out.push(m); run.bc = () => {}; run.alive = () => true;
  run.ti = G.SHOP_TI; run.L = G.buildGrid(G.SHOP_TI, { seed: 7, keeps: [] }); Object.defineProperty(run, "steps", { value: 0, writable: true }); run.pend = null; // the real clock is a getter
  const v = run.L.vend; assert.ok(v, "the shop level has the soda machine");
  run.shop = { at: 0, end: G.BALANCE.shop.steps, n: 1, sy: 1, ds: SLOTS.indexOf("vest") };
  const p = { id: 1, w: G.newWeapons(), coins: 10, body: { x: v.x + 6, z: v.z } }, last = () => out[out.length - 1];
  run.buy(p, G.SODA_SLOT); assert.equal(last().why, "far");
  p.body.x = v.x + 1.2; run.buy(p, G.SODA_SLOT); assert.equal(last().why, "coins");
  p.coins = 100; assert.equal(run.buy(p, G.SODA_SLOT), true); assert.equal(p.coins, 100 - I.price); assert.equal(p.w.soda, 2); assert.equal(last().k, "soda");
  run.buy(p, G.SODA_SLOT); assert.equal(last().why, "drunk"); assert.equal(p.coins, 100 - I.price);
  const c = run.L.shop.find((q) => q.k === "vest"); p.body.x = c.x; p.body.z = c.z + 1.2; p.coins = 40;
  assert.equal(run.buy(p, SLOTS.indexOf("vest")), true, "36 coins buy the marked-down vest"); assert.equal(p.coins, 40 - Math.round(G.BALANCE.items.vest.price * 0.8));
  run.steps = run.shop.end; p.w.soda = 0; p.w.sodaZ = 0; p.body.x = v.x + 1.2; p.body.z = v.z; p.coins = 100;
  run.buy(p, G.SODA_SLOT); assert.equal(last().why, "closed"); assert.equal(p.coins, 100);
  run.steps = 0; run.buy(p, G.SODA_SLOT + 1); assert.equal(last().why, "item");
});
