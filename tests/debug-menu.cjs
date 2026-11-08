// Exercise the real input and menu state transitions without requiring WebGL.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");

function game() {
  const listeners = new Map(), canvasListeners = new Map();
  const register = (map, type, fn) => {
    if (!map.has(type)) map.set(type, []);
    map.get(type).push(fn);
  };
  const canvas = { addEventListener: (type, fn) => register(canvasListeners, type, fn) };
  const document = {
    pointerLockElement: null,
    addEventListener: (type, fn) => register(listeners, type, fn),
    getElementById: () => ({ getContext: () => ({}) }),
    exitPointerLock() { this.pointerLockElement = null; },
  };
  const context = vm.createContext({
    console, canvas, document, window: { __TEST: false },
    performance: { now: () => 1000 }, innerWidth: 800, innerHeight: 450,
    addEventListener: (type, fn) => register(listeners, type, fn),
  });
  const player = read("08_player.js"), main = read("13_main.js");
  vm.runInContext(`
    const S = { mode: "play", L: { ti: 0 }, god: false, noSpawn: false, real: 0 };
    const P = { dead: false }, NET = { on: false, run: false, debug: false };
    const CR = {}, SCREENS = {}, TXT = { on: false, boxes: [] };
    const SETTINGS = { uiSize: 0 }, R = { outW: 800, outH: 450 };
    const THEMES = Array.from({ length: 8 }, (_, i) => ({ name: "ZONE " + i }));
    const calls = [], sent = [], audioPauses = [];
    const AUDIO = { init() {}, ui() {}, pauseFx(on) { audioPauses.push(on); } };
    let lockCalls = 0;
    function lockPointer() { lockCalls++; document.pointerLockElement = canvas; IN.locked = true; }
    function applyVolumes() {}
    function f11EatUnlock() { return false; }
    function netSend(m) { sent.push(m); }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function osd() { return { top: 24, bot: UI.H - 24 }; }
    function drawText(c, t, x, y, s, col, al) {
      if (TXT.on) TXT.boxes.push({ t, x: x - tw(t, s) * al, y, w: tw(t, s), h: 7 * s });
    }
    const G = {
      god(on) { S.god = on; calls.push(["god", on]); },
      noSpawn(on) { S.noSpawn = on; calls.push(["nospawn", on]); },
      clear() { calls.push(["killall"]); },
      coins: { get: () => 5, set(v) { calls.push(["coins", v]); } },
      give(k) { calls.push(["items", k]); },
      boss(kind) { calls.push(["boss", kind]); },
      wave() { calls.push(["wave"]); },
      setLevel(ti) { calls.push(["zone", ti]); },
    };
    window.G = G;
    ${player.slice(0, player.indexOf("// ===== player ====="))}
    ${read("16_ui.js")}
    ${main.slice(main.indexOf("function pauseGame("), main.indexOf("// back to the main menu"))}
    ${read("25_debug.js")}
    bindInput(); uiBind();
  `, context);
  const run = (code) => vm.runInContext(code, context);
  const event = (type, fields = {}) => {
    const e = { code: "", key: "", button: 0, preventDefault() {}, ...fields };
    for (const fn of listeners.get(type) || []) fn(e);
  };
  return { run, event, document, canvas };
}

test("F2 opens debug, releases the cursor and clears all gameplay input", () => {
  const { run, event, document, canvas } = game();
  document.pointerLockElement = canvas;
  run('IN.locked = true; IN.keys.add("KeyW"); IN.hit.add("KeyG"); IN.mouse = true; IN.dx = 7; IN.dy = 9; IN.wheel = 1');
  event("keydown", { code: "F2" });
  assert.equal(run('UI.scr === "debug" && S.mode === "pause"'), true);
  assert.equal(document.pointerLockElement, null);
  assert.equal(run("IN.keys.size + IN.hit.size + IN.dx + IN.dy + IN.wheel"), 0);
  assert.equal(run("IN.mouse"), false);
  event("pointerlockchange");
  assert.equal(run('UI.scr === "debug"'), true, "delayed unlock must not replace debug with pause");
});

test("F2 closes and reopens the menu without the console", () => {
  const { run, event } = game();
  for (let i = 0; i < 3; i++) {
    event("keydown", { code: "F2" });
    assert.equal(run('UI.scr === "debug"'), true);
    event("keydown", { code: "F2" });
    assert.equal(run('S.mode === "play" && UI.scr === null && IN.locked'), true);
  }
  assert.equal(run("lockCalls"), 3);
});

test("holding F2 does not toggle repeatedly; browser shortcuts are ignored", () => {
  const { run, event } = game();
  for (const flag of ["ctrlKey", "altKey", "metaKey"]) {
    event("keydown", { code: "F2", [flag]: true });
    assert.equal(run("UI.scr"), null);
  }
  event("keydown", { code: "F2" });
  for (let i = 0; i < 4; i++) event("keydown", { code: "F2", repeat: true });
  assert.equal(run('UI.scr === "debug"'), true);
  assert.equal(run('debugKey({ code: "KeyW" })'), false);
});

test("Escape returns from debug to play and restores mouse capture", () => {
  const { run, event } = game();
  run("debugToggle()");
  event("keydown", { code: "Escape" });
  run("uiInput()");
  assert.equal(run('S.mode === "play" && UI.scr === null'), true);
  assert.equal(run("lockCalls"), 1);
});

test("opening from pause, settings, main or lobby preserves the previous screen", () => {
  for (const [mode, screen] of [["pause", "pause"], ["pause", "settings"], ["menu", "main"], ["lobby", "lobby"]]) {
    const { run } = game();
    run(`S.mode = ${JSON.stringify(mode)}; uiGo(${JSON.stringify(screen)})`);
    assert.equal(run("debugToggle()"), true);
    assert.equal(run("debugClose()"), true);
    assert.equal(run("S.mode"), mode);
    assert.equal(run("UI.scr"), screen);
    assert.equal(run("lockCalls"), 0);
  }
});

test("upgrade choices are never replaced, and closing an unopened menu is inert", () => {
  const { run } = game();
  run('uiGo("upgrade")');
  assert.equal(run("debugToggle()"), false);
  assert.equal(run("debugClose()"), false);
  assert.equal(run("UI.scr"), "upgrade");
  assert.equal(run("S.mode"), "play");
});

test("normal pause releases pointer lock without waiting for browser Escape", () => {
  const { run, document, canvas } = game();
  document.pointerLockElement = canvas;
  run("IN.locked = true; pauseGame()");
  assert.equal(document.pointerLockElement, null);
  assert.equal(run('S.mode === "pause" && UI.scr === "pause"'), true);
});

test("losing pointer lock outside debug opens the normal pause screen", () => {
  const { run, event } = game();
  event("pointerlockchange");
  assert.equal(run('S.mode === "pause" && UI.scr === "pause"'), true);
});

test("late unlock after a fast debug close leaves a usable pause screen", () => {
  const { run, event, document, canvas } = game();
  document.pointerLockElement = canvas;
  run("IN.locked = true; debugToggle(); debugClose()");
  document.pointerLockElement = null;
  event("pointerlockchange");
  assert.equal(run("IN.locked"), false);
  assert.equal(run('S.mode === "pause" && UI.scr === "pause"'), true);
  run("resumeGame()");
  assert.equal(run('S.mode === "play" && UI.scr === null && IN.locked'), true);
});

test("debugClearInput resets both held input and queued one-shot actions", () => {
  const { run } = game();
  run('IN.keys.add("KeyW"); IN.hit.add("KeyG"); IN.mouse = true; IN.dx = 3; IN.dy = -8; IN.wheel = -1; UI.q.push({ t: "key", code: "Enter" }); debugClearInput()');
  assert.equal(run("IN.keys.size === 0 && IN.hit.size === 0 && !IN.mouse && IN.dx === 0 && IN.dy === 0 && IN.wheel === 0"), true);
  assert.equal(run("UI.q.length"), 0);
});

test("cheats require server opt-in in multiplayer", () => {
  const { run } = game();
  assert.equal(run("debugAvailable()"), true);
  run("NET.on = true");
  assert.equal(run("debugAvailable()"), false);
  run("NET.debug = true");
  assert.equal(run("debugAvailable()"), true);
});

test("debugCanAct requires a live run and never treats a disconnected co-op run as solo", () => {
  const { run } = game();
  assert.equal(run("debugCanAct()"), true);
  run("NET.run = true; NET.on = false");
  assert.equal(run("debugAvailable()"), false);
  assert.equal(run("debugCanAct()"), false);
  assert.equal(run('debugAction("god", { on: true })'), false);
  assert.equal(run("calls.length + sent.length"), 0);
  run("NET.debug = true");
  assert.equal(run("debugCanAct()"), true);
  run('S.mode = "lobby"');
  assert.equal(run("debugCanAct()"), false);
  run('S.mode = "pause"; P.dead = true');
  assert.equal(run("debugCanAct()"), false);
});

test("disabled, dead and inactive runs cannot execute debug actions", () => {
  for (const setup of [
    "NET.on = true; NET.run = true; NET.debug = false",
    "NET.on = true; NET.debug = true; NET.run = false",
    'S.mode = "menu"', 'S.mode = "lobby"', 'S.mode = "over"',
    "S.L = null", "P.dead = true",
  ]) {
    const { run } = game();
    run(setup);
    assert.equal(run('debugAction("god", { on: true })'), false, setup);
    assert.equal(run("calls.length + sent.length"), 0, setup);
  }
});

test("solo debug commands reuse the existing game API", () => {
  const { run } = game();
  const actions = [
    ["god", { on: true }, ["god", true]],
    ["nospawn", { on: true }, ["nospawn", true]],
    ["killall", {}, ["killall"]],
    ["coins", { d: 100 }, ["coins", 105]],
    ["items", { k: "rail" }, ["items", "rail"]],
    ["boss", { kind: "cassette" }, ["boss", "cassette"]],
    ["wave", {}, ["wave"]],
    ["zone", { ti: 3 }, ["zone", 3]],
  ];
  for (const [cmd, args, expected] of actions) {
    assert.equal(run(`debugAction(${JSON.stringify(cmd)}, ${JSON.stringify(args)})`), true);
    assert.deepEqual(JSON.parse(run("JSON.stringify(calls.at(-1))")), expected);
  }
});

test("multiplayer debug commands go to the authoritative server only", () => {
  const { run } = game();
  run("NET.on = NET.run = NET.debug = true");
  for (const [cmd, args] of [["god", { on: true }], ["coins", { d: 100 }], ["boss", { kind: "archon" }], ["zone", { ti: 2 }]]) {
    assert.equal(run(`debugAction(${JSON.stringify(cmd)}, ${JSON.stringify(args)})`), true);
    assert.deepEqual(JSON.parse(run("JSON.stringify(sent.at(-1))")), { t: "dbg", cmd, ...args });
  }
  assert.equal(run("calls.length"), 0);
});

test("unknown commands and malformed arguments do not mutate game state", () => {
  for (const multiplayer of [false, true]) {
    const { run } = game();
    if (multiplayer) run("NET.on = NET.run = NET.debug = true");
    for (const [cmd, args] of [
      ["missing", {}], ["zone", { ti: -1 }], ["zone", { ti: 999 }], ["zone", { ti: 1.5 }],
      ["boss", { kind: "missing" }], ["items", { k: "missing" }], ["god", { on: 1 }],
      ["nospawn", { on: "false" }], ["coins", {}], ["coins", { d: "100" }],
    ]) {
      assert.equal(run(`debugAction(${JSON.stringify(cmd)}, ${JSON.stringify(args)})`), false, cmd);
    }
    assert.equal(run("calls.length + sent.length"), 0);
  }
});

test("menu buttons remain reachable without overlap across supported window sizes", () => {
  const { run } = game();
  run("debugToggle()");
  for (const [w, h] of [[320, 200], [400, 225], [640, 360], [800, 450]]) {
    run(`UI.W = ${w}; UI.H = ${h}; UI.items = []; TXT.boxes = []; UI.rects = []; UI.res = []; TXT.on = true; SCREENS.debug.draw({ fillRect() {} })`);
    const items = JSON.parse(run("JSON.stringify(UI.items)"));
    assert.equal(items.length, 13);
    assert.equal(items.every((item) => !item.dis), true);
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      assert(a.x >= 0 && a.y >= 0 && a.x + a.w <= w && a.y + a.h <= h, a.id);
      assert(a.h >= 10, "click target too short: " + a.id);
      for (const b of items.slice(i + 1)) {
        assert(!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h), a.id + " / " + b.id);
      }
    }
    const boxes = JSON.parse(run("JSON.stringify(TXT.boxes)"));
    for (const b of boxes) assert(b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h, b.t);
  }
});

test("normal servers disable cheat buttons while preserving the close button", () => {
  const { run } = game();
  run("NET.on = NET.run = true; debugToggle(); SCREENS.debug.draw({ fillRect() {} })");
  assert.equal(run('UI.items.filter(i => i.id !== "dbg_close").every(i => i.dis)'), true);
  assert.equal(run('!!UI.items.find(i => i.id === "dbg_close").dis'), false);
});
