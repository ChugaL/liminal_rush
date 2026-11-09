// Solo BONE ARCHON must not keep attacking a dead player (laser already stopped; the volley kept firing).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const src = fs.readFileSync(path.join(__dirname, "..", "src", "11_boss.js"), "utf8");
const start = src.indexOf("function updateBoss("), end = src.indexOf("function fireball(");
assert(start >= 0 && end > start, "updateBoss source");

function game(dead, state = "volley") {
  const noop = () => {};
  const g = {
    TAU: Math.PI * 2, T: {}, EN: [], shots: 0,
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)), lerp: (a, b, t) => a + (b - a) * t,
    rand: (a, b) => (a + b) / 2, pick: (a) => a[0],
    addPart: noop, addTrauma: noop, addVoxel: noop, addLight: noop, poseBoss: noop, bossLaserOff: noop,
    AUDIO: { growl: noop, roar: noop, charge: noop, crash: noop },
    BALANCE: { grenade: { bossSlowMul: 0.5 }, bossLaser: { cd: 4, cdEnr: 3, dur: 2, durEnr: 2.5, dps: 10 } },
    S: { L: { ti: 7 }, bossLight: null, rings: [], noSpawn: false },
    P: { x: 28, y: 0, z: 40, vx: 0, vz: 0, dead },
  };
  g.fireball = () => g.shots++;
  g.S.boss = { kind: "archon", state, st: 0.5, t: 10, next: 0, vol: 2, volT: 0, hp: 100, max: 100, x: 28, y: 1.2, z: 28,
    yaw: 0, headPitch: 0, headYaw: 0, ang: 0, charge: 0, jaw: 0, armL: 0, armR: 0, flash: 0 };
  vm.createContext(g);
  vm.runInContext(src.slice(start, end), g);
  return g;
}

test("volley keeps firing at a living player", () => {
  const g = game(false);
  g.updateBoss(0.05);
  assert.equal(g.shots, 1); assert.equal(g.S.boss.state, "volley");
});

test("volley stops when the player is dead and no new attack starts", () => {
  const g = game(true);
  for (let i = 0; i < 100; i++) g.updateBoss(0.05);
  assert.equal(g.shots, 0); assert.equal(g.S.boss.state, "idle");
});
