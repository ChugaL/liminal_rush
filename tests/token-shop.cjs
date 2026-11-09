// ЖЕТОН УЛУЧШЕНИЯ in the LEVEL SHOP: config, counter, one per visit, server-side validation (co-op path).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const G = require("../server/shared");
const { Run } = require("../server/sim");
const SLOTS = G.BALANCE.shopSlots, T = G.BALANCE.items.token, TS = SLOTS.indexOf("token");

test("token item: own counter, price, one per visit, run end clears the visit flag", () => {
  assert.ok(TS >= 0, "token has a counter slot");
  assert.equal(T.price, 40); assert.equal(T.cap, 1);
  assert.equal(G.shopSlotKey(TS), "token"); assert.equal(G.SODA_SLOT, SLOTS.length);
  const w = G.newWeapons();
  assert.equal(G.wFull(w, "token"), false);
  assert.equal(G.wGive(w, "token"), true);
  assert.equal(G.wFull(w, "token"), true, "a second token in the same visit is refused");
  G.wClearItems(w); assert.equal(G.wFull(w, "token"), false);
  assert.equal(G.shopPrice("token", TS), Math.round(T.price * (1 - G.BALANCE.shop.sale)), "the sale counter can mark the token down");
  assert.equal(G.shopPrice("token", SLOTS.indexOf("vest")), T.price);
});

test("server buy: distance, coins, one token per visit, rapid presses, sale, closed shop, dead player", () => {
  const run = Object.create(Run.prototype), out = [];
  run.personal = (p, m) => out.push(m); run.bc = () => {}; run.alive = () => true;
  run.ti = G.SHOP_TI; run.L = G.buildGrid(G.SHOP_TI, { seed: 7, keeps: [] }); Object.defineProperty(run, "steps", { value: 0, writable: true }); run.pend = null;
  run.shop = { at: 0, end: G.BALANCE.shop.steps, n: 1, sy: 1, ds: SLOTS.indexOf("vest") };
  const c = run.L.shop.find((q) => q.i === TS); assert.ok(c, "the shop level has a token counter");
  const p = { id: 1, w: G.newWeapons(), coins: 10, body: { x: c.x + 9, z: c.z } }, last = () => out[out.length - 1];
  run.buy(p, TS); assert.equal(last().why, "far");
  p.body.x = c.x; run.buy(p, TS); assert.equal(last().why, "coins"); assert.equal(p.coins, 10);
  p.coins = 100; assert.equal(run.buy(p, TS), true);
  assert.equal(p.coins, 60); assert.equal(last().k, "token"); assert.equal(last().ok, 1); assert.equal(last().c, 60);
  for (let i = 0; i < 10; i++) assert.equal(run.buy(p, TS), false);
  assert.equal(last().why, "once"); assert.equal(p.coins, 60, "rapid presses spend nothing more");
  assert.equal(out.filter((m) => m.ok && m.k === "token").length, 1, "exactly one credit");
  p.w.tokV = 0; assert.equal(run.buy(p, TS), true, "next visit: allowed again"); assert.equal(p.coins, 20);
  run.shop.ds = TS; p.w.tokV = 0; p.coins = 32; assert.equal(run.buy(p, TS), true, "32 coins buy the marked-down token"); assert.equal(p.coins, 0);
  p.w.tokV = 0; p.coins = 100; run.alive = () => false; run.buy(p, TS); assert.equal(last().why, "dead"); run.alive = () => true;
  run.steps = run.shop.end; run.buy(p, TS); assert.equal(last().why, "closed"); assert.equal(p.coins, 100);
});

test("every shop visit resets the per-visit token flag (server and solo)", () => {
  const sim = fs.readFileSync(path.join(__dirname, "..", "server", "sim.js"), "utf8");
  const a = sim.indexOf("  enterShop(pz) {"), b = sim.indexOf("\n  }", a);
  assert.ok(a > 0 && /tokV = 0/.test(sim.slice(a, b)), "Run.enterShop clears tokV");
  const game = fs.readFileSync(path.join(__dirname, "..", "src", "12_game.js"), "utf8");
  const s = game.indexOf("function shopEnterSP("), e = game.indexOf("\nfunction ", s + 10);
  assert.ok(s > 0 && /WP\.tokV = 0/.test(game.slice(s, e)), "shopEnterSP clears tokV");
});
