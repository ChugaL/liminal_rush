// Session lifecycle regression using the real game/connection functions without WebGL.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");
const main = read("13_main.js");
const flow = main.slice(main.indexOf("function pauseGame("), main.indexOf("function applySettings("));
const sources = [read("00_config.js"), read("12_game.js"), read("14_net.js"), flow].join("\n");

function session(storage = new Map()) {
  const context = vm.createContext({
    console, performance: { now: () => 1000 }, setTimeout: (fn) => fn(),
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    sessionStorage: {
      getItem: () => JSON.stringify({ code: "ABCDE", token: "token", url: "ws://localhost/ws" }),
      setItem() {}, removeItem() {},
    },
    document: { pointerLockElement: null },
  });
  vm.runInContext(sources + `
    const IN = { keys: new Set(), mouse: false }, EN = [], WP = {}, SHOP = {};
    const P = {}, AUDIO = { init() {}, ok() { return false; }, pauseFx() {} };
    const TAU = Math.PI * 2;
    function uiGo(screen) { S.screen = screen; }
    function uiClearInput() { IN.keys.clear(); IN.mouse = false; }
    function coopEndRun() { NET.run = false; }
    function bossLaserOff() {}
    function railChargeSnd() {}
    function tapeReset() {}
    function coinsReset() {}
    function wClearItems() {}
    function resetPlayer() {}
    function resetWeapons() {}
    function clearFX() {}
    function f11Arm() {}
    function applyVolumes() {}
    function spawnRandomEnemy() {}
    function tapeZoneSP() {}
    function lockPointer() {}
    function lookOnRoom() {}
    function setStatus() {}
    const UI = { scr: null };
    function randi(a) { return a; }
    changeLevel = function () { S.L = {}; S.palT = [[1, 1, 1], [1, 1, 1]]; };
  `, context);
  return (code) => vm.runInContext(code, context);
}

test("fresh page ignores legacy saved upgrades and never persists new picks", () => {
  const storage = new Map([["lr_upgrades", JSON.stringify({ dmg: 9, med: 5 })]]);
  const run = session(storage);
  assert.equal(run("UPGRADE_KEYS.every(k => UPG[k] === 0)"), true);
  run('pickUpgrade("dmg")');
  assert.equal(run("UPG.dmg"), 1);
  assert.equal(JSON.parse(storage.get("lr_upgrades")).dmg, 9);
  assert.equal(session(storage)("UPG.dmg"), 0);
});

test("all upgrades survive defeat, retry, pause and a temporary disconnect", () => {
  const run = session();
  run("UPGRADE_KEYS.forEach(k => pickUpgrade(k)); S.score = 0; gameOver(); startGame(); pauseGame(); resumeGame(); NET.on = true; NET.room = {}; netClosed(1006)");
  assert.equal(run("UPGRADE_KEYS.every(k => UPG[k] === 1)"), true);
  assert.equal(run('NET.state === "reconnecting"'), true);
});

test("solo quit clears every upgrade and the pending offer before the next run", () => {
  const run = session();
  run("const original = UPG; UPGRADE_KEYS.forEach(k => pickUpgrade(k)); S.upOffer = { picks: ['dmg'] }; toMenu(); startGame()");
  assert.equal(run("UPGRADE_KEYS.every(k => UPG[k] === 0)"), true);
  assert.equal(run("S.upOffer"), null);
  assert.equal(run("UPG === original"), true);
});

test("room exit clears upgrades, including when already in the lobby", () => {
  for (const active of [false, true]) {
    const run = session();
    run(`NET.run = ${active}; NET.on = true; NET.room = {}; pickUpgrade('spd'); netLeave(); toMenu()`);
    assert.equal(run("UPGRADE_KEYS.every(k => UPG[k] === 0)"), true);
    assert.equal(run("NET.room"), null);
  }
});

test("returning to the same room lobby keeps session upgrades", () => {
  const run = session();
  run("NET.run = true; NET.room = {}; pickUpgrade('jump'); netMsg({ t: 'room', st: 'lobby', you: 1, host: 1 })");
  assert.equal(run("UPG.jump"), 1);
  assert.equal(run("S.mode"), "lobby");
});

test("page reload resumes the room with zero upgrades instead of restoring server values", () => {
  const run = session();
  run("let hello; netOpen = (url, cb) => cb(); netSend = m => { hello = m; }; netResume()");
  assert.equal(run("hello.t"), "resume");
  assert.equal(run("UPGRADE_KEYS.every(k => hello.up[k] === 0)"), true);
});

test("upgrade cap, invalid choices and idempotent reset", () => {
  const run = session();
  run("for (let i = 0; i < 20; i++) pickUpgrade('dmg'); pickUpgrade('invalid')");
  assert.equal(run("UPG.dmg"), 10);
  assert.equal(run("Object.keys(UPG).length === UPGRADE_KEYS.length"), true);
  run("upReset(); upReset()");
  assert.equal(run("UPGRADE_KEYS.every(k => UPG[k] === 0)"), true);
});
