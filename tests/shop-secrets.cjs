const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const files = ["00_config.js", "00_lang.js", "01_util.js", "03_textures.js", "04_mesh.js", "05_levels.js", "24_shop.js", "24a_shop_secrets.js"];
const source = files.map((name) => fs.readFileSync(path.join(__dirname, "../src", name), "utf8")).join("\n");

function harness(coop = false) {
  const feeds = [], lights = [], sparks = [], sends = [], noop = () => {};
  const state = { mode: "play", real: 0, steps: 1, shop: { at: 0, end: 280 }, coins: 123 };
  const context = vm.createContext({
    S: state, NET: { run: coop }, CR: { sp: [0, 280] }, P: { dead: false }, WP: {}, TAPE: { on: false },
    R: { camW: null }, CB: {}, PAL: { yel: "yellow", amb: "amber", wht: "white", ink: "black", gryL: "gray" },
    performance, camBasis: noop, reviveNear: () => false, netSend: (message) => sends.push(message),
    hudFeed: (message) => feeds.push(message), addLight: (...args) => lights.push(args), spawnSpark: (...args) => sparks.push(args),
    AUDIO: new Proxy({}, { get: () => noop }),
  });
  vm.runInContext(source + "\nthis.api = { buildGrid, SHOP_TI, SHOP, SHOP_SECRETS, SHOP_SECRET_STATE, shopSecretsReset, shopSecretScan, shopSecretUse, useScan, usePress, hudUseHint, LOC, langSet };", context);
  const api = context.api;
  state.L = api.buildGrid(api.SHOP_TI, { seed: 13 });
  let eye;
  vm.runInContext("useEye = () => testEye;", context);
  return { api, state, context, feeds, lights, sparks, sends,
    aim(key, distance = 1.5) {
      const target = api.SHOP_SECRETS[key];
      eye = [target.x, 1.62, target.z + distance, 0, 0, 0];
      const dy = target.y - eye[1], dz = target.z - eye[2], len = Math.hypot(dy, dz);
      eye[4] = dy / len; eye[5] = dz / len; context.testEye = eye;
      return api.useScan();
    },
    eye: () => eye,
  };
}

for (const coop of [false, true]) {
  const mode = coop ? "co-op" : "solo";
  test(`${mode}: existing bell and CRT have reachable E prompts and local cosmetic responses`, () => {
    const h = harness(coop);
    for (const key of ["bell", "crt"]) {
      const aim = h.aim(key);
      assert.equal(aim.kind, "secret"); assert.equal(aim.key, key);
      assert(h.api.usePress());
      assert(h.feeds.at(-1).length > 10);
    }
    assert.equal(h.state.coins, 123);
    assert.equal(h.sends.length, 0, "secrets never send purchase or reward messages");
    assert.equal(h.lights.length, 2); assert.equal(h.sparks.length, 12);
  });
  test(`${mode}: bell cooldown and repeated ring sequence`, () => {
    const h = harness(coop); h.aim("bell");
    assert(h.api.usePress()); assert.equal(h.api.usePress(), false);
    h.state.real = 0.7; assert(h.api.usePress());
    h.state.real = 1.4; assert(h.api.usePress());
    assert.equal(h.feeds.at(-1), h.api.LOC.secrets.bell.fourth);
    h.state.real = 5; assert(h.api.usePress());
    assert.notEqual(h.feeds.at(-1), h.api.LOC.secrets.bell.fourth);
    assert.equal(h.feeds.length, 4);
  });
  test(`${mode}: CRT cycles channels and resets each visit`, () => {
    const h = harness(coop); h.aim("crt");
    for (let i = 0; i < 4; i++) { h.state.real = i; assert(h.api.usePress()); }
    assert.equal(new Set(h.feeds).size, 3); assert.equal(h.feeds[0], h.feeds[3]);
    h.api.shopSecretsReset(); assert(h.api.usePress()); assert.equal(h.feeds.at(-1), h.feeds[0]);
    h.context.NET.run ? h.context.CR.sp[0] = 1 : h.state.shop.at = 1;
    h.api.useScan(); assert.equal(h.api.usePress(), false, "scene hold timer updates retain cooldown");
    h.state.real++;
    assert(h.api.usePress()); assert.equal(h.feeds.at(-1), h.feeds[1], "scene hold retains the channel");
    h.state.L = h.api.buildGrid(h.api.SHOP_TI, { seed: 14 });
    h.api.useScan(); assert(h.api.usePress()); assert.equal(h.feeds.at(-1), h.feeds[0]);
  });
}

test("secrets respect walls, use distance, closer items, closed shops and camera direction", () => {
  const h = harness();
  h.aim("bell", 4); assert.equal(h.api.shopSecretScan(h.eye(), 2.6), null);
  h.aim("bell"); h.eye()[5] = 1; h.eye()[4] = 0;
  assert.equal(h.api.useScan(), null);
  h.aim("crt", 2.1);
  h.state.L.topH[24 * h.state.L.N + 29] = 4;
  assert.equal(h.api.useScan(), null);
  h.state.L.topH[24 * h.state.L.N + 29] = 0;
  h.aim("crt");
  h.state.L.shop.push({ i: 99, k: "rail", x: 29.6, z: 24.8 });
  assert.equal(h.api.useScan().kind, "item");
  h.state.L.shop.pop(); h.state.steps = 281;
  assert.equal(h.api.useScan(), null);
  h.state.L.ti = 0; assert.equal(h.api.shopSecretScan(h.eye(), 2.6), null);
});

test("stale aims, dead players and hidden weapon scenes cannot activate secrets", () => {
  const h = harness(); h.aim("bell");
  h.context.P.dead = true; assert.equal(h.api.usePress(), false);
  h.context.P.dead = false; h.state.hideVM = true; assert.equal(h.api.usePress(), false);
  h.state.hideVM = false; h.eye()[5] = 1; assert.equal(h.api.usePress(), false);
  h.aim("bell"); h.state.steps = 300; assert.equal(h.api.usePress(), false);
  assert.equal(h.feeds.length, 0);
});

test("secret hint renders its own description and action without purchase data", () => {
  const h = harness(); h.aim("bell"); const labels = [], noop = () => {};
  h.context.tw = (text) => text.length * 4;
  h.context.wrapSep = (text) => [text];
  h.context.txt = (canvas, text) => { labels.push(text); return text.length * 4; };
  h.context.reserve = noop;
  assert(h.api.hudUseHint({ fillRect: noop }, 160, 80, 300) > 0);
  assert(labels.includes(h.api.SHOP_SECRETS.bell.name));
  assert(labels.includes(h.api.SHOP_SECRETS.bell.action));
  assert(labels.includes(h.api.SHOP_SECRETS.bell.desc));
});
