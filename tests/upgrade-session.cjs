// Token progression lifecycle using the real game/connection functions without WebGL:
// lr_prog storage, spending rules, death flow, old saves, two tabs, broken storage and co-op room transitions.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");
const main = read("13_main.js");
const flow = main.slice(main.indexOf("function pauseGame("), main.indexOf("function applySettings("));
const sources = [read("00_config.js"), read("00_lang.js"), read("12_game.js"), read("14_net.js"), flow].join("\n");

function session(storage = new Map(), broken = false) {
  const context = vm.createContext({
    console, performance: { now: () => 1000 }, setTimeout: (fn) => fn(),
    localStorage: {
      getItem: (key) => { if (broken) throw Error("SecurityError"); return storage.get(key) ?? null; },
      setItem: (key, value) => { if (broken) throw Error("QuotaExceededError"); storage.set(key, value); },
    },
    sessionStorage: {
      getItem: () => JSON.stringify({ code: "ABCDE", token: "token", url: "ws://localhost/ws" }),
      setItem() {}, removeItem() {},
    },
    document: { pointerLockElement: null },
  });
  vm.runInContext(sources + `
    langSync("ru");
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
const prog = (tok, up = {}) => JSON.stringify({ v: 1, tok, up });
const saved = (storage) => JSON.parse(storage.get("lr_prog"));

test("old saves: legacy lr_upgrades and other keys are ignored and untouched; a fresh profile has 0 tokens", () => {
  const legacy = JSON.stringify({ dmg: 9, med: 5 });
  const storage = new Map([["lr_upgrades", legacy], ["lr_best", "1234"], ["lr_settings", "{\"vol\":0.5}"]]);
  const run = session(storage);
  assert.equal(run("UPGRADE_KEYS.every(k => UPG[k] === 0) && PROG.tok === 0"), true);
  assert.equal(run('pickUpgrade("dmg")'), false);
  assert.equal(run("UPG.dmg"), 0);
  assert.equal(storage.get("lr_upgrades"), legacy);
  assert.equal(storage.get("lr_best"), "1234");
  assert.equal(storage.get("lr_settings"), "{\"vol\":0.5}");
  assert.equal(storage.has("lr_prog"), false, "a refused pick writes nothing");
});

test("tokens buy levels at 1 + floor(level / 4) and persist across page loads", () => {
  const storage = new Map([["lr_prog", prog(5)]]);
  const run = session(storage);
  assert.equal(run("[1, 2, 3, 4, 5].map(() => pickUpgrade('dmg')).join()"), "true,true,true,true,false");
  assert.equal(run("UPG.dmg + ':' + PROG.tok"), "4:1");
  const again = session(storage);
  assert.equal(again("UPG.dmg + ':' + PROG.tok"), "4:1");
  assert.equal(again("progAddToken() && pickUpgrade('dmg')"), true);
  assert.equal(again("UPG.dmg + ':' + PROG.tok"), "5:0");
  assert.equal(saved(storage).up.dmg, 5);
  assert.equal(saved(storage).tok, 0);
});

test("a full upgrade costs exactly 18 tokens and stops at level 10; invalid keys are refused", () => {
  const storage = new Map([["lr_prog", prog(40)]]);
  const run = session(storage);
  run("for (let i = 0; i < 25; i++) pickUpgrade('dmg')");
  assert.equal(run("UPG.dmg + ':' + PROG.tok"), "10:22");
  assert.equal(run("pickUpgrade('dmg') || pickUpgrade('invalid') || pickUpgrade('__proto__') || pickUpgrade(undefined)"), false);
  assert.equal(run("Object.keys(UPG).length === UPGRADE_KEYS.length"), true);
  assert.equal(saved(storage).tok, 22);
});

test("no free level on death: the screen opens only when something can be spent, spending is explicit", () => {
  let run = session();
  run("S.score = 0; gameOver()");
  assert.equal(run("S.screen + ':' + (S.upOffer === null)"), "over:true");
  assert.equal(run("UPGRADE_KEYS.every(k => UPG[k] === 0)"), true);
  const storage = new Map([["lr_prog", prog(1)]]);
  run = session(storage);
  run("S.score = 0; gameOver()");
  assert.equal(run("S.screen"), "upgrade");
  assert.equal(run("UPGRADE_KEYS.every(k => UPG[k] === 0) && PROG.tok === 1"), true, "opening spends nothing");
  run("pickUpgrade('luck'); upDone()");
  assert.equal(run("S.screen + ':' + UPG.luck + ':' + PROG.tok"), "over:1:0");
  run("upOpen()");
  assert.equal(run("S.screen"), "over", "nothing to spend: straight to the results");
  run("upOpen(true)");
  assert.equal(run("S.screen"), "upgrade", "on demand it shows the requirements");
  run("for (let i = 0; i < 50; i++) { upOpen(true); upDone(); }");
  assert.equal(run("S.screen + ':' + PROG.tok + ':' + UPG.luck + ':' + (S.upOffer === null)"), "over:0:1:true");
  run = session(new Map([["lr_prog", prog(5, { dmg: 10, spd: 10, resist: 10, rate: 10, regen: 10, jump: 10, luck: 10, med: 10 })]]));
  run("S.score = 0; gameOver()");
  assert.equal(run("S.screen + ':' + PROG.tok"), "over:5", "all maxed: skipped, tokens kept");
});

test("two tabs and rapid presses can never overspend or duplicate tokens", () => {
  const storage = new Map([["lr_prog", prog(1)]]);
  const a = session(storage), b = session(storage);
  assert.equal(a("pickUpgrade('dmg')"), true);
  assert.equal(b("PROG.tok"), 1, "tab b still shows the stale balance");
  assert.equal(b("pickUpgrade('spd')"), false, "but cannot spend it");
  assert.equal(b("PROG.tok"), 0, "and the refusal refreshes it");
  assert.equal(b("progAddToken() && progAddToken()"), true);
  assert.equal(a("pickUpgrade('spd')"), true, "tab a sees the tokens bought in tab b");
  assert.equal(a("for (let i = 0; i < 10; i++) pickUpgrade('rate'); UPG.rate + ':' + PROG.tok"), "1:0");
  assert.deepEqual(saved(storage), { v: 1, tok: 0, up: { dmg: 1, spd: 1, resist: 0, rate: 1, regen: 0, jump: 0, luck: 0, med: 0 } });
});

test("the token cap: progAddToken stops at TOKEN_MAX", () => {
  const storage = new Map([["lr_prog", prog(98)]]);
  const run = session(storage);
  assert.equal(run("[progAddToken(), progAddToken(), progAddToken()].join()"), "true,false,false");
  assert.equal(run("PROG.tok === TOKEN_MAX"), true);
  assert.equal(saved(storage).tok, 99);
});

test("damaged or hand-edited saves are clamped and never crash", () => {
  const cases = ["{bad json", "null", "[]", "42", JSON.stringify({ tok: 500, up: { dmg: 15 } }), JSON.stringify({ tok: -4, up: { dmg: -2 } }),
    JSON.stringify({ tok: "7", up: { dmg: 3.7, x: 5, __proto__: { med: 9 } } }), JSON.stringify({ tok: null, up: "oops" })];
  for (const raw of cases) {
    const run = session(new Map([["lr_prog", raw]]));
    const tok = run("PROG.tok");
    assert.ok(Number.isInteger(tok) && tok >= 0 && tok <= 99, raw + " tok " + tok);
    assert.equal(run("UPGRADE_KEYS.every(k => Number.isInteger(UPG[k]) && UPG[k] >= 0 && UPG[k] <= UPGRADE_MAX)"), true, raw);
    assert.equal(run("Object.keys(UPG).length === UPGRADE_KEYS.length"), true, raw);
    run("progAddToken(); pickUpgrade('jump'); S.score = 0; gameOver(); upDone()");
    assert.equal(run("S.screen"), "over", raw);
  }
  assert.equal(session(new Map([["lr_prog", JSON.stringify({ tok: 500, up: { dmg: 15 } })]]))("PROG.tok + ':' + UPG.dmg"), "99:10");
});

test("storage unavailable (private mode): the session keeps a memory copy", () => {
  const run = session(new Map(), true);
  assert.equal(run("PROG.tok"), 0);
  assert.equal(run("progAddToken() && progAddToken() && pickUpgrade('dmg')"), true);
  assert.equal(run("UPG.dmg + ':' + PROG.tok"), "1:1");
  assert.equal(run("pickUpgrade('dmg') && pickUpgrade('dmg')"), false);
  assert.equal(run("UPG.dmg + ':' + PROG.tok"), "2:0");
});

test("upgrades survive defeat, retry, pause, quit to menu and a temporary disconnect", () => {
  const storage = new Map([["lr_prog", prog(8)]]);
  const run = session(storage);
  run("UPGRADE_KEYS.forEach(k => pickUpgrade(k)); S.score = 0; gameOver(); startGame(); pauseGame(); resumeGame(); toMenu(); startGame(); NET.on = true; NET.room = {}; netClosed(1006)");
  assert.equal(run("UPGRADE_KEYS.every(k => UPG[k] === 1) && PROG.tok === 0"), true);
  assert.equal(run('NET.state === "reconnecting"'), true);
  assert.equal(run("const before = UPG; upReset(); upReset(); before === UPG && UPGRADE_KEYS.every(k => UPG[k] === 1)"), true, "idempotent reset keeps the object and the levels");
});

test("room exit and returning to the lobby keep purchased upgrades", () => {
  for (const active of [false, true]) {
    const run = session(new Map([["lr_prog", prog(1)]]));
    run(`NET.run = ${active}; NET.on = true; NET.room = {}; pickUpgrade('spd'); netLeave(); toMenu()`);
    assert.equal(run("UPG.spd + ':' + PROG.tok"), "1:0");
    assert.equal(run("NET.room"), null);
  }
  const run = session(new Map([["lr_prog", prog(1)]]));
  run("NET.run = true; NET.room = {}; pickUpgrade('jump'); netMsg({ t: 'room', st: 'lobby', you: 1, host: 1 })");
  assert.equal(run("UPG.jump"), 1);
  assert.equal(run("S.mode"), "lobby");
});

test("co-op: a purchase is announced to the server with the full level table", () => {
  const run = session(new Map([["lr_prog", prog(2, { med: 3 })]]));
  run("globalThis.sent = []; netSend = m => sent.push(JSON.parse(JSON.stringify(m))); NET.run = true; NET.on = true; NET.room = {}; pickUpgrade('resist'); pickUpgrade('nope')");
  assert.equal(run("sent.length"), 1);
  assert.equal(run("sent[0].t + ':' + sent[0].u.resist + ':' + sent[0].u.med"), "up:1:3");
});

test("page reload resumes the room with the saved (purchased) levels", () => {
  const run = session(new Map([["lr_prog", prog(0, { dmg: 3 })]]));
  run("let hello; netOpen = (url, cb) => cb(); netSend = m => { hello = m; }; netResume()");
  assert.equal(run("hello.t"), "resume");
  assert.equal(run("hello.up.dmg"), 3);
  assert.equal(run("UPGRADE_KEYS.filter(k => k !== 'dmg').every(k => hello.up[k] === 0)"), true);
});
