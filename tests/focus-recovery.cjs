const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const read = (file) => fs.readFileSync(path.join(__dirname, "../src", file), "utf8");

function game() {
  const handlers = new Map(), pauses = [], requests = [];
  const bind = (type, fn) => { if (!handlers.has(type)) handlers.set(type, []); handlers.get(type).push(fn); };
  const canvas = { addEventListener: bind, requestPointerLock: (...args) => { requests.push(args); } };
  const document = { pointerLockElement: null, hidden: false,
    addEventListener: bind, getElementById: () => ({ getContext: () => ({}) }),
    exitPointerLock() { this.pointerLockElement = null; },
  };
  const context = vm.createContext({ canvas, document, window: { __TEST: false },
    performance: { now: () => 1000 }, innerWidth: 800, innerHeight: 450,
    addEventListener: bind, pauses });
  const player = read("08_player.js"), main = read("13_main.js");
  vm.runInContext(`
    const S = {mode:"play"}, NET = {run:false};
    const SETTINGS = {uiSize:0}, R = {outW:800, outH:450};
    const AUDIO = {init(){}, ui(){}, pauseFx(on){pauses.push(on);}};
    function applyVolumes(){} function debugKey(){return false;}
    function f11EatUnlock(){return false;}
    ${player.slice(0, player.indexOf("// ===== player ====="))}
    ${read("16_ui.js")}
    ${main.slice(main.indexOf("function lockPointer("), main.indexOf("// back to the main menu"))}
    bindInput(); uiBind();
  `, context);
  return { context, document, canvas, pauses, requests,
    run: (s) => vm.runInContext(s, context),
    event(type, fields = {}) {
      const e = {code:"", key:"", preventDefault(){}, ...fields};
      for (const fn of handlers.get(type) || []) fn(e);
    },
  };
}

function dirty(g) {
  g.run('IN.keys.add("KeyW"); IN.hit.add("KeyG"); IN.mouse=true; IN.dx=12; IN.dy=-6; IN.wheel=1; UI.q.push({t:"up"}); UI.press="pResume"; UI.drag="music";');
}
function cleared(g) {
  assert.equal(g.run('IN.keys.size+IN.hit.size+IN.dx+IN.dy+IN.wheel+UI.q.length'), 0);
  assert.equal(g.run('IN.mouse || !!UI.press || !!UI.drag'), false);
}

for (const multiplayer of [false, true]) {
  for (const type of ["blur", "visibilitychange"]) {
    test(`${multiplayer ? "co-op" : "solo"}: ${type} clears all input and opens usable pause`, () => {
      const g = game(); g.run(`NET.run=${multiplayer}; IN.locked=true;`);
      g.document.pointerLockElement = g.canvas; g.document.hidden = true; dirty(g);
      g.event(type); cleared(g);
      assert.equal(g.run('S.mode === "pause" && UI.scr === "pause"'), true);
      assert.equal(g.document.pointerLockElement, null);
      assert.deepEqual(g.pauses, multiplayer ? [] : [true]);
      g.event("pointerlockchange"); g.document.hidden = false; g.event("focus");
      assert.equal(g.run("IN.locked"), false);
      g.run("resumeGame()"); assert.equal(g.requests.length, 1);
      assert.equal(g.run('S.mode === "play" && UI.scr === null'), true);
    });
  }
}

test("focus repairs stale locked state even when unlock event was missed", () => {
  const g = game(); g.run("IN.locked=true"); dirty(g); g.event("focus"); cleared(g);
  assert.equal(g.run('!IN.locked && UI.scr === "pause"'), true);
});

test("focus with valid capture does not interrupt gameplay", () => {
  const g = game(); g.document.pointerLockElement = g.canvas; g.event("focus");
  assert.equal(g.run('IN.locked && S.mode === "play" && !UI.scr'), true);
});

for (const scr of ["pause", "debug", "settings", "upgrade", "lobby"]) {
  test(`focus loss preserves ${scr} and clears stale pointer/button state`, () => {
    const g = game(); g.run(`UI.scr="${scr}"; S.mode="${scr === "upgrade" ? "play" : "pause"}";`);
    g.document.pointerLockElement = g.canvas; dirty(g); g.event("blur");
    cleared(g); assert.equal(g.run("UI.scr"), scr);
    g.event("pointerlockchange"); g.event("focus");
    assert.equal(g.run("UI.scr"), scr); assert.equal(g.run("IN.locked"), false);
  });
}

test("late pointer acquisition cannot trap the cursor inside a menu", () => {
  const g = game(); g.run("pauseGame()"); g.document.pointerLockElement = g.canvas;
  g.event("pointerlockchange"); assert.equal(g.document.pointerLockElement, null);
  g.event("pointerlockchange"); assert.equal(g.run('!IN.locked && UI.scr === "pause"'), true);
});

test("synchronous pointer-lock rejection returns to pause and allows retry", () => {
  const g = game(); g.canvas.requestPointerLock = () => { throw new Error("Not focused"); };
  g.run("lockPointer()"); assert.equal(g.run('UI.scr === "pause" && !UI.capture.pending'), true);
  g.canvas.requestPointerLock = () => { g.document.pointerLockElement = g.canvas; };
  g.run("resumeGame()"); g.event("pointerlockchange");
  assert.equal(g.run('S.mode === "play" && IN.locked && !UI.capture.pending'), true);
});

test("rejected async capture never leaves gameplay stranded without a cursor lock", async () => {
  const g = game(); g.canvas.requestPointerLock = () => Promise.reject(new Error("Denied"));
  g.run("lockPointer()"); await new Promise(setImmediate);
  assert.equal(g.run('S.mode === "pause" && UI.scr === "pause" && !UI.capture.pending'), true);
});

test("unsupported raw mouse falls back once without an error event interrupting capture", async () => {
  const g = game(); let calls = 0;
  g.canvas.requestPointerLock = (options) => {
    calls++;
    if (options) return Promise.reject(Object.assign(new Error("Raw unsupported"), {name:"NotSupportedError"}));
    g.document.pointerLockElement = g.canvas; return Promise.resolve();
  };
  g.run("lockPointer()"); g.event("pointerlockerror"); await new Promise(setImmediate);
  g.event("pointerlockchange");
  assert.equal(calls, 2); assert.equal(g.run('S.mode === "play" && IN.locked'), true);
});

test("focus loss invalidates pending requests and ignores their late rejection", async () => {
  const g = game(); let reject;
  g.canvas.requestPointerLock = () => new Promise((_, r) => { reject = r; });
  g.run("lockPointer()"); g.event("blur");
  g.canvas.requestPointerLock = () => { g.document.pointerLockElement = g.canvas; return Promise.resolve(); };
  g.run("resumeGame()"); await new Promise(setImmediate); g.event("pointerlockchange");
  reject(Object.assign(new Error("Old request"), {name:"NotSupportedError"})); await new Promise(setImmediate);
  assert.equal(g.run('S.mode === "play" && IN.locked && !UI.scr'), true);
});

test("legacy pointer-lock error recovers without a promise", () => {
  const g = game(); g.run("lockPointer()"); g.event("pointerlockerror");
  assert.equal(g.run('UI.scr === "pause" && !UI.capture.pending'), true);
});

test("test mode clears held input on blur without forcing a pause", () => {
  const g = game(); g.run("window.__TEST=true"); dirty(g); g.event("blur"); cleared(g);
  assert.equal(g.run("S.mode"), "play");
});
