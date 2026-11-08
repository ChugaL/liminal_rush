const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");
const source = read("00_config.js") + "\n" + read("15b_coop_actions.js");

function harness({ keys = [], full = false, active = false, mode = "play", cooldown = 0, ...state } = {}) {
  const messages = [], traces = [], pressed = new Set(keys);
  const context = vm.createContext({
    S: { mode }, CR: { spec: false, dead: false, downed: false, pingCd: cooldown, ...state },
    P: { x: 10, cy: 2, eyeCur: 1, z: 20 }, CB: {},
    kh: (key) => pressed.has(key), rushOn: () => active,
    netSend: (message) => messages.push(JSON.parse(JSON.stringify(message))),
    camBasis: (basis) => Object.assign(basis, { fx: 0.6, fy: 0, fz: 0.8 }),
    traceShot: (...args) => { traces.push(args); return context.hit; },
    hit: { t: 10, kind: 0 },
  });
  vm.runInContext(source + "\nCR.ru = [0]; this.api = { coopActions, BALANCE };", context);
  context.CR.ru[0] = full ? context.api.BALANCE.rush.max : 0;
  return { context, messages, traces, keys: pressed, tick: (dt = 0) => context.api.coopActions(dt), balance: context.api.BALANCE };
}

test("V only activates RUSH when its meter is full", () => {
  for (const full of [false, true]) {
    const h = harness({ keys: ["KeyV"], full });
    h.tick();
    assert.deepEqual(h.messages, full ? [{ t: "ru" }] : []);
    assert.equal(h.traces.length, 0);
    assert.equal(h.context.CR.pingCd, 0);
  }
  const h = harness({ keys: ["KeyV"], full: true });
  h.context.CR.ru[0] -= 0.01;
  h.tick();
  assert.deepEqual(h.messages, []);
});

test("middle mouse pings independently of RUSH readiness and activity", () => {
  for (const full of [false, true]) for (const active of [false, true]) {
    const h = harness({ keys: ["Mouse1"], full, active });
    h.tick();
    assert.deepEqual(h.messages, [{ t: "pi", x: 15.91, y: 3, z: 27.88, k: 0 }]);
    assert.deepEqual(h.traces, [[10, 3, 20, 0.6, 0, 0.8, 90]]);
    assert.equal(h.context.CR.pingCd, h.balance.pingCooldown);
  }
});

test("simultaneous V and middle mouse retain both independent actions", () => {
  for (const full of [false, true]) {
    const h = harness({ keys: ["KeyV", "Mouse1"], full });
    h.tick();
    assert.deepEqual(h.messages.map((m) => m.t), full ? ["ru", "pi"] : ["pi"]);
  }
});

test("ping cooldown expires at its boundary without blocking RUSH", () => {
  const h = harness({ keys: ["KeyV", "Mouse1"], full: true, cooldown: 0.5 });
  h.tick(0.25);
  assert.deepEqual(h.messages, [{ t: "ru" }]);
  assert.equal(h.context.CR.pingCd, 0.25);
  h.keys.delete("KeyV");
  h.tick(0.25);
  assert.equal(h.messages[1].t, "pi");
  h.tick(0.01);
  assert.equal(h.messages.length, 2);
  h.tick(h.balance.pingCooldown);
  assert.equal(h.messages.length, 3);
});

test("downed and dead players cannot trigger RUSH but retain world pings", () => {
  for (const state of [{ downed: true }, { dead: true }]) {
    const h = harness({ keys: ["KeyV", "Mouse1"], full: true, ...state });
    h.tick();
    assert.deepEqual(h.messages.map((m) => m.t), ["pi"]);
  }
});

test("active RUSH cannot be retriggered and V never falls back to a ping", () => {
  const h = harness({ keys: ["KeyV"], full: true, active: true });
  h.tick();
  assert.deepEqual(h.messages, []);
});

test("spectators and paused/menu players send neither action", () => {
  for (const state of [{ spec: true }, { mode: "pause" }, { mode: "menu" }, { mode: "lobby" }]) {
    const h = harness({ keys: ["KeyV", "Mouse1"], full: true, cooldown: 1, ...state });
    h.tick(0.25);
    assert.deepEqual(h.messages, []);
    assert.equal(h.traces.length, 0);
    assert.equal(h.context.CR.pingCd, state.spec ? 0.75 : 1);
  }
});

test("no input sends no action, and ping hit classification and near-wall clamping are preserved", () => {
  const idle = harness({ full: true });
  idle.tick();
  assert.deepEqual(idle.messages, []);
  for (const kind of [0, 1, 2, 3]) {
    const h = harness({ keys: ["Mouse1"] });
    h.context.hit = { t: 0.05, kind };
    h.tick();
    assert.deepEqual(h.messages, [{ t: "pi", x: 10, y: 3, z: 20, k: kind === 1 || kind === 2 ? 1 : 0 }]);
  }
});
