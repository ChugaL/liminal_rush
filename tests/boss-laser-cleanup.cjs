const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function sourceFunction(file, name) {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", file), "utf8");
  const start = source.indexOf(`function ${name}(`);
  assert(start >= 0, `${name} exists`);
  const body = source.indexOf("{", start);
  let depth = 0;
  for (let i = body; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`Unclosed function ${name}`);
}

function game() {
  const g = {
    S: { boss: null, bossLight: null, loop: 0, trans: [] }, P: { x: 1, z: 1 },
    BALANCE: { cassette: { hp: 50 }, baseBossHealth: 100, bossLoopHealth: 0.1 }, TAU: Math.PI * 2,
    CR: { laserSnd: null, laserLt: null, bbuf: [] },
    stopped: 0, cassetteStops: 0, AUDIO: { roar() {}, cassInsert() {} },
    bossKindFor: () => "archon",
  };
  g.cassSndOff = () => g.cassetteStops++;
  g.cassSpawnSP = () => { g.S.boss = { kind: "cassette" }; };
  g.cassNew = () => ({ kind: "cassette" });
  vm.createContext(g);
  for (const [file, names] of [
    ["11_boss.js", ["bossLaserOff", "spawnBoss"]],
    ["15_coop.js", ["coopLaserOff", "coopBossGone", "coopBossSpawn", "coopBossSnap", "coopEndRun"]],
  ]) for (const name of names) vm.runInContext(sourceFunction(file, name), g);
  return g;
}

function beam(g) {
  const light = { life: 99 };
  const boss = { state: "laser", laser: { snd: { stop() { g.stopped++; } }, lt: light } };
  g.S.boss = boss;
  return { boss, light };
}

for (const kind of ["archon", "cassette"]) test(`solo replacement with ${kind} stops previous laser before losing its owner`, () => {
  const g = game(), old = beam(g); g.S.bossForce = kind;
  g.spawnBoss();
  assert.equal(g.stopped, 1); assert.equal(old.light.life, 0); assert.equal(old.boss.laser, null);
  assert.notEqual(g.S.boss, old.boss);
  g.bossLaserOff(); // restart / menu cleanup after replacement remains harmless
  assert.equal(g.stopped, 1);
});

test("solo cleanup is idempotent and supports charging beams and cassette cleanup", () => {
  const g = game(), old = beam(g);
  g.bossLaserOff(); g.bossLaserOff(); assert.equal(g.stopped, 1);
  g.S.boss = { state: "laser", laser: { snd: null } }; g.bossLaserOff();
  assert.equal(g.S.boss.state, "idle"); assert.equal(g.S.boss.laser, null);
  g.S.boss = { kind: "cassette" }; g.bossLaserOff(); assert.equal(g.cassetteStops, 1);
  g.S.boss = null; g.bossLaserOff(); assert.equal(g.cassetteStops, 2);
});

for (const kind of ["archon", "cassette"]) test(`co-op replacement with ${kind} releases sound and light`, () => {
  const g = game(), old = beam(g); g.CR.laserSnd = old.boss.laser.snd; g.CR.laserLt = old.light;
  g.coopBossSpawn(100, true, kind);
  assert.equal(g.stopped, 1); assert.equal(g.CR.laserSnd, null); assert.equal(g.CR.laserLt, null);
  assert.equal(old.light.life, 0); assert.equal(old.boss.laser, null);
});

for (const absent of ["live", "gone", "null"]) test(`missing co-op snapshot releases laser with ${absent} local boss`, () => {
  const g = game(), old = beam(g); g.CR.laserSnd = old.boss.laser.snd; g.CR.laserLt = old.light;
  if (absent === "gone") old.boss.gone = true;
  if (absent === "null") g.S.boss = null;
  g.coopBossSnap(null, 1); g.coopBossSnap(null, 2);
  assert.equal(g.stopped, 1); assert.equal(old.light.life, 0); assert.equal(g.S.boss, null);
  assert.equal(g.CR.laserSnd, null); assert.equal(g.CR.laserLt, null);
});

test("co-op exit releases laser before clearing the boss and switching to menu", () => {
  const g = game(), old = beam(g); g.CR.laserSnd = old.boss.laser.snd; g.CR.laserLt = old.light;
  Object.assign(g, { NET: { run: true }, WP: {}, SHOP: {}, EN: [], CAM: {}, tapeReset() {}, railChargeSnd() {}, clearItemsFX() {}, coinsReset() {}, wClearItems() {}, resetPlayer() {} });
  Object.assign(g.CR, { rp: new Map(), em: new Map(), fb: new Map(), pings: [] });
  g.coopEndRun();
  assert.equal(g.stopped, 1); assert.equal(old.light.life, 0); assert.equal(old.boss.laser, null);
  assert.equal(g.NET.run, false); assert.equal(g.S.mode, "menu"); assert.equal(g.S.boss, null);
});

test("solo restart stops the active laser before replacing run state", () => {
  const g = game(), old = beam(g), boundary = new Error("run reset boundary");
  Object.assign(g, { IN: { keys: new Set(), mouse: true }, EN: [], applyVolumes() {}, tapeReset() {}, f11Arm() {}, clearFX() { throw boundary; } });
  g.AUDIO.init = () => {};
  vm.runInContext(sourceFunction("12_game.js", "startGame"), g);
  assert.throws(() => g.startGame(), (error) => error === boundary);
  assert.equal(g.stopped, 1); assert.equal(old.light.life, 0); assert.equal(old.boss.laser, null);
});

test("co-op restart keyframe releases sound and light before resetting CR", () => {
  const g = game(), old = beam(g), boundary = new Error("replication reset boundary");
  g.CR.laserSnd = old.boss.laser.snd; g.CR.laserLt = old.light;
  Object.assign(g, { NET: { run: true }, crReset() { throw boundary; } });
  vm.runInContext(sourceFunction("15_coop.js", "coopKeyframe"), g);
  assert.throws(() => g.coopKeyframe({ why: "restart" }), (error) => error === boundary);
  assert.equal(g.stopped, 1); assert.equal(old.light.life, 0); assert.equal(old.boss.laser, null);
  assert.equal(g.CR.laserSnd, null); assert.equal(g.CR.laserLt, null);
});
