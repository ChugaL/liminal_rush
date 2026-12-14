// Touch auto-aim: 0 off, 1 aim assist, 2 snap + auto-fire. The AUTO button toggles auto mode on/off;
// the player still owns movement, and aiming writes the normal P.yaw / P.pitch + IN.autoFire path.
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
    PAL: { amb: 0 }, hudFeed: () => {}, resize: () => {}, LOC: { hud: { autoQuality: (r) => "AUTO QUALITY: " + r + "P" } },
  });
  const util = fs.readFileSync(path.join(__dirname, "../src/01_util.js"), "utf8");
  const aim = fs.readFileSync(path.join(__dirname, "../src/26a_autoaim.js"), "utf8");
  vm.runInContext(util + "\n;\n" + aim + "\nthis.api = { autoAimSet, autoAimToggle, autoAimStep, autoAimPick, autoAimInfo };", context);
  return { api: context.api, settings, IN, P, enemy };
}

test("auto-aim modes clamp to 0..2 and AUTO toggles auto mode", () => {
  const { api, settings } = harness();
  assert.equal(api.autoAimSet(2), 2);
  assert.equal(settings.touchAssist, 2);
  assert.equal(api.autoAimSet(9), 2);
  assert.equal(api.autoAimSet(-1), 0);
  assert.equal(api.autoAimToggle(), 2);
  assert.equal(api.autoAimToggle(), 0);
  api.autoAimSet(1);
  assert.equal(api.autoAimToggle(), 0);
  assert.equal(api.autoAimToggle(), 2);
});

test("mode 2 snaps to the target and pulls the trigger", () => {
  const { api, IN, P } = harness();
  api.autoAimSet(2);
  P.yaw = 0.1;
  for (let i = 0; i < 30; i++) api.autoAimStep(1 / 30);
  assert.ok(Math.abs(P.yaw) < 0.01, "yaw converged (" + P.yaw + ")");
  assert.equal(IN.autoFire, true);
  assert.equal(api.autoAimInfo().mode, 2);
});

test("mode 1 assists the aim but never fires; mode 0 does nothing", () => {
  const b = harness();
  b.api.autoAimSet(1);
  b.P.yaw = 0.3;
  for (let i = 0; i < 30; i++) b.api.autoAimStep(1 / 30);
  assert.equal(b.IN.autoFire, false);
  assert.ok(Math.abs(b.P.yaw) < 0.3, "assist moved the aim");

  const c = harness();
  c.api.autoAimSet(0);
  c.P.yaw = 0.3;
  for (let i = 0; i < 30; i++) c.api.autoAimStep(1 / 30);
  assert.equal(c.P.yaw, 0.3);
  assert.equal(c.IN.autoFire, false);
});
