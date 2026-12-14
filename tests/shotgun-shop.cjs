const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const G = require("../server/shared");
const { Run } = require("../server/sim");

test("new runs start with only the pistol; unowned shotgun cannot be selected", () => {
  const w = G.newWeapons();
  assert.equal(w.cur, 0);
  assert.deepEqual(Array.from(w.own), Array.from(G.WEAPONS, (_, i) => (i ? 0 : 1)));
  assert.equal(w.mags[1], 0);
  for (const bits of [G.IB.W1, G.IB.WQ, G.IB.WN, G.IB.WPV]) {
    G.wpnStep(w, bits, 0.2, 1, true);
    assert.equal(w.cur, 0);
  }
});

test("shotgun purchases give four magazines and respect the reserve cap", () => {
  const w = G.newWeapons(), I = G.BALANCE.items.shotgun;
  assert.equal(G.wGive(w, "shotgun"), true);
  assert.equal(w.own[1], 1);
  assert.equal(w.mags[1], I.mag);
  assert.equal(w.mags[1] + w.sres, I.mag * 4);
  const before = w.sres;
  G.wGive(w, "shotgun");
  assert.equal(w.sres - before, I.mag * 4);
  while (!G.wFull(w, "shotgun")) G.wGive(w, "shotgun");
  assert.equal(w.sres, I.cap);
  assert.equal(G.wGive(w, "shotgun"), false);
});

test("shotgun reload consumes only available reserve; exhausted ammo cannot regenerate", () => {
  const w = G.newWeapons();
  G.wGive(w, "shotgun"); w.cur = 1; w.mags[1] = 2; w.sres = 3;
  G.wpnStep(w, G.IB.RL, G.WEAPONS[1].reload + 0.01, 1, true);
  assert.equal(w.mags[1], 5); assert.equal(w.sres, 0);
  w.mags[1] = 0;
  for (let i = 0; i < 20; i++) G.wpnStep(w, G.IB.FIRE | G.IB.RL, 0.2, 1, true);
  assert.equal(w.mags[1], 0); assert.equal(w.rel, 0);
  assert.equal(w.own[1], 1);
  G.wGive(w, "shotgun");
  assert.equal(w.sres, 24);
});

test("last shotgun shell shatters the weapon and selects the pistol", () => {
  const w = G.newWeapons(); G.wGive(w, "shotgun"); w.cur = 1; w.mags[1] = 1; w.sres = 0;
  let out = -1; G.wpnStep(w, G.IB.FIRE, 0.2, 1, true, { weaponOut: (i) => { out = i; } });
  assert.equal(out, 1); assert.equal(w.own[1], 0); assert.equal(w.next, 0);
});

test("run cleanup removes shotgun and returns to a usable pistol", () => {
  const w = G.newWeapons(); G.wGive(w, "shotgun");
  w.cur = 1; w.next = 1; w.prev = 1; w.rel = 1;
  G.wClearItems(w);
  assert.equal(w.cur, 0); assert.equal(w.next, -1); assert.equal(w.prev, 0);
  assert.equal(w.own[1], 0); assert.equal(w.mags[1], 0); assert.equal(w.sres, 0);
});

test("co-op respawns and shop entry preserve finite shotgun ammunition", () => {
  const run = Object.create(Run.prototype);
  for (const owned of [false, true]) {
    const p = { w: G.newWeapons(), q: [] };
    if (owned) { G.wGive(p.w, "shotgun"); p.w.mags[1] = 2; p.w.sres = 7; }
    for (let i = 0; i < 3; i++) run.spawnPlayer(p, 28, 33.2, 100, 0);
    assert.equal(p.w.own[1], owned ? 1 : 0);
    assert.equal(p.w.mags[1], owned ? 2 : 0);
    assert.equal(p.w.sres, owned ? 7 : 0);
  }
});

test("special weapons exhausted without a shotgun return to the pistol", () => {
  for (const [item, index, reserve] of [["rail", 2, "rres"], ["bazooka", 3, "rres3"]]) {
    const w = G.newWeapons(); G.wGive(w, item); w.cur = index; w.mags[index] = 1; w[reserve] = 0;
    G.wpnStep(w, G.IB.FIRE, 1, 1, true);
    assert.equal(w.own[index], 0); assert.equal(w.next, 0);
  }
});

test("co-op shop validates purchases and snapshots shotgun ownership and reserve", () => {
  const slot = G.BALANCE.shopSlots.indexOf("shotgun"), counter = G.SHOP_SLOTS[slot];
  assert.ok(counter);
  const replies = [], run = Object.create(Run.prototype);
  Object.defineProperty(run, "steps", { value: 0, writable: true });
  Object.assign(run, { shop: { end: 100 }, ti: G.SHOP_TI, L: { shop: [{ ...counter, i: slot }] },
    alive: () => true, personal: (p, e) => replies.push(e), bc() {} });
  const p = { id: 1, body: { x: counter.x, z: counter.z }, w: G.newWeapons(), coins: 1000 };
  assert.equal(run.buy(p, slot), true);
  assert.equal(p.coins, 1000 - G.BALANCE.items.shotgun.price);
  assert.equal(p.w.mags[1] + p.w.sres, 24);
  const arr = run.wArr(p);
  const source = fs.readFileSync(require.resolve("../src/15_coop.js"), "utf8");
  const start = source.indexOf("function coopApplyMe("), end = source.indexOf("\nfunction ", start + 1);
  const context = vm.createContext({ WP: G.newWeapons(), CR: {}, snapshot: arr });
  vm.runInContext(source.slice(start, end) + "\ncoopApplyMe(null, snapshot);", context);
  assert.equal(context.WP.own[1], 1); assert.equal(context.WP.sres, 18);
  assert.equal(context.WP.mags[1], 6);
  p.coins = 0;
  assert.equal(run.buy(p, slot), false); assert.equal(replies.at(-1).why, "coins");
  p.coins = 1000; p.body.x += 20;
  assert.equal(run.buy(p, slot), false); assert.equal(replies.at(-1).why, "far");
  p.body.x = counter.x; run.steps = 100;
  assert.equal(run.buy(p, slot), false); assert.equal(replies.at(-1).why, "closed");
});

test("solo shop purchases use the same ammunition and deduct coins once", () => {
  const read = name => fs.readFileSync(require.resolve("../src/" + name), "utf8");
  const context = vm.createContext({ console, Math, performance: { now: () => 1000 } });
  vm.runInContext(read("00_config.js") + read("00_lang.js") + `
    const S = { coins: 100, mode: "play", steps: 0, real: 0, L: { ti: 7 }, shop: { at: 0, end: 100 } };
    const SHOP_TI = 7, NET = { run: false }, P = {}, CR = {}, PAL = { grnL: "green", red: "red" };
    const AUDIO = new Proxy({}, { get: () => () => {} });
    const WP = { cur: 0, own: [1, 0, 0, 0, 0], mags: [18, 0, 0, 0, 0], sres: 0 };
    function hudFeed() {} function wSwitch(w, i) { w.next = i; }
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  ` + read("08b_inventory.js") + read("24_shop.js") + `
    const slot = BALANCE.shopSlots.indexOf("shotgun");
    globalThis.first = shopBuy(slot);
    globalThis.after = { coins: S.coins, loaded: WP.mags[1], reserve: WP.sres, next: WP.next };
    S.coins = 0; globalThis.denied = shopBuy(slot);
    globalThis.finalReserve = WP.sres;
  `, context);
  assert.equal(context.first, true); assert.equal(context.denied, false);
  assert.deepEqual(JSON.parse(JSON.stringify(context.after)), { coins: 55, loaded: 6, reserve: 18, next: 1 });
  assert.equal(context.finalReserve, 18);
});

test("shop layout provides an accessible shotgun counter and renders its model", () => {
  const L = G.buildGrid(G.SHOP_TI, { seed: 7, keeps: [{ x: 28, z: 33 }] });
  const counter = L.shop.find(s => s.k === "shotgun");
  assert.ok(counter);
  assert.equal(G.cellH(L, Math.floor(counter.x), Math.floor(counter.z + 1.35)), 0);
  const geometry = fs.readFileSync(require.resolve("../src/05_levels.js"), "utf8");
  const model = geometry.slice(geometry.indexOf("function buildShotgunHandModel("), geometry.indexOf("GEN.shop ="));
  const boxes = [], context = vm.createContext({ SHOP_RAILC: [], O: name => ({ name }), m4: { create: () => ({}), fromTY: () => ({}), scale() {}, rotX() {} }, mb: { box: (...args) => boxes.push(args), withXf: (m, fn) => fn() } });
  vm.runInContext(model + '\nbuildShopItem(mb, "shotgun", 34, 0.95, 26.5);', context);
  assert.equal(boxes.length, 26); // v2.3: side-loading magazine, shell rack and pump details
  for (const b of boxes) for (let i = 0; i < 3; i++) assert.ok(b[i] < b[i + 3]);
});
