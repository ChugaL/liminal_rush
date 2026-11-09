// Touch auto-aim modes: 0 off, 1 aim assist, 2 auto snap+fire, 3 auto-fire only. Mode 3 must pull the trigger
// while leaving the player's aim untouched; the AUTO button returns to the last chosen non-zero mode.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function harness() {
  const enemy = { kind: 0, x: 0, z: -10, y: 0, hy: 0, dead: false };
  const settings = { touchAssist: 2 };
  const IN = { autoFire: false, lookAt: 0 };
  const P = { x: 0, z: 0, cy: 0, eyeCur: 0, yaw: 0, pitch: 0, dead: false };
  const context = vm.createContext({
    console, performance: { now: () => 1000 },
    SETTINGS: settings, IN, P, TOUCH: { on: true }, S: { mode: "play", boss: null }, UI: { scr: null }, NET: { run: false },
    EN: [enemy], traceShot: () => ({ kind: 1, t: 1, ent: enemy }), saveSettings: () => {},
    PAL: { amb: 0 }, hudFeed: () => {}, resize: () => {},
  });
  const util = fs.readFileSync(path.join(__dirname, "../src/01_util.js"), "utf8");
  const aim = fs.readFileSync(path.join(__dirname, "../src/26a_autoaim.js"), "utf8");
  vm.runInContext(util + "\n;\n" + aim + "\nthis.api = { autoAimSet, autoAimToggle, autoAimStep, autoAimPick, autoAimInfo };", context);
  return { api: context.api, settings, IN, P, enemy };
}

test("auto-aim modes clamp to 0..3 and the AUTO button returns to the last mode", () => {
  const { api, settings } = harness();
  assert.equal(api.autoAimSet(3), 3);
  assert.equal(settings.touchAssist, 3);
  assert.equal(api.autoAimSet(9), 3);
  assert.equal(api.autoAimSet(-1), 0);
  assert.equal(api.autoAimToggle(), 3);
  assert.equal(api.autoAimToggle(), 0);
  api.autoAimSet(1);
  assert.equal(api.autoAimToggle(), 0);
  assert.equal(api.autoAimToggle(), 1);
});

test("mode 3 auto-fires without pulling the aim", () => {
  const { api, IN, P } = harness();
  api.autoAimSet(3);
  P.yaw = 0.1;
  for (let i = 0; i < 20; i++) api.autoAimStep(1 / 30);
  assert.equal(P.yaw, 0.1);
  assert.equal(IN.autoFire, true);
  assert.equal(api.autoAimInfo().mode, 3);
});

test("mode 2 still snaps and fires; mode 1 never fires", () => {
  const a = harness();
  a.api.autoAimSet(2);
  a.P.yaw = 0.3;
  for (let i = 0; i < 30; i++) a.api.autoAimStep(1 / 30);
  assert.ok(Math.abs(a.P.yaw) < 0.01);
  assert.equal(a.IN.autoFire, true);

  const b = harness();
  b.api.autoAimSet(1);
  for (let i = 0; i < 30; i++) b.api.autoAimStep(1 / 30);
  assert.equal(b.IN.autoFire, false);
});
