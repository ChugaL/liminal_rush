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
  const player = read("08_player.js"), main = read("13_main.js"), screens = read("17_screens.js");
  vm.runInContext(read("00_lang.js") + `
    langSync("ru");
    const S = { mode: "play", L: { ti: 0 }, god: false, noSpawn: false, real: 0, ti: 0, steps: 100, fps: 60, hideVM: false,
      cyc: { next: 10, count: 0 }, wave: null, bossSeq: null, boss: null, shop: null };
    const P = { dead: false }, NET = { on: false, run: false, debug: false, dbgState: null, ws: null, recon: null };
    const CR = {}, SCREENS = {}, TXT = { on: false, boxes: [] };
    const SETTINGS = { uiSize: 0 }, R = { outW: 800, outH: 450 };
    const THEMES = Array.from({ length: 8 }, (_, i) => ({ name: "ZONE " + i }));
    const calls = [], sent = [], audioPauses = [], closes = [];
    let volumeCalls = 0;
    const AUDIO = { init() {}, ui() {}, pauseFx(on) { audioPauses.push(on); } };
    let lockCalls = 0;
    function lockPointer() { lockCalls++; document.pointerLockElement = canvas; IN.locked = true; }
    function applyVolumes() { volumeCalls++; }
    function f11EatUnlock() { return false; }
    function netSend(m) { sent.push(m); }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function tc() { return "0:00:00"; }
    function drawText(c, t, x, y, s, col, al) {
      if (TXT.on) TXT.boxes.push({ t, x: x - tw(t, s) * al, y, w: tw(t, s), h: 7 * s });
    }
    const EN = [], TAPE = { force: false }, CASS_X = {}, CASS_NEXT = { hold_normal: "insert", insert: "rage_play" };
    function shopActive() { return S.shop; }
    function bar() { return 7; }
    function killEnemy(e) { e.dead = true; }
    function cassIs(b) { return !!b && b.kind === "cassette"; }
    function cassJump(b, ph) { b.phase = ph; return true; }
    const G = {
      coins: { get: () => 5, set(v) { calls.push(["coins", v]); } },
      give(k) { calls.push(["items", k]); },
      boss(kind) { calls.push(["boss", kind]); },
      wave() { calls.push(["wave"]); },
      setLevel(ti) { calls.push(["zone", ti]); },
      hold(on) { calls.push(["hold", on]); if (on) S.cyc.hold = {}; else delete S.cyc.hold; return true; },
      spawn(n) { calls.push(["spawn", n]); },
      hurt(a) { calls.push(["hurt", a]); },
      shop: { force(now) { calls.push(["shop", now]); return true; }, exit() { calls.push(["shopend"]); return true; } },
      tape: { spawn(d) { calls.push(["tape", d]); }, force(on) { TAPE.force = on; calls.push(["tapeforce", on]); } },
    };
    window.G = G;
    ${player.slice(0, player.indexOf("// ===== player ====="))}
    ${read("16_ui.js")}
    ${screens.slice(screens.indexOf("function osd("), screens.indexOf("const HINT_NAV"))}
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
  assert.equal(run('debugRun("god")'), false);
  assert.equal(run("calls.length + sent.length"), 0);
  assert.equal(run("S.god"), false);
  run("NET.debug = true");
  assert.equal(run("debugCanAct()"), true);
  run('S.mode = "lobby"');
  assert.equal(run("debugCanAct()"), false);
  run('S.mode = "pause"; P.dead = true');
  assert.equal(run("debugCanAct()"), false);
});

test("disabled, dead and inactive runs cannot execute debug commands", () => {
  for (const setup of [
    "NET.on = true; NET.run = true; NET.debug = false",
    "NET.on = true; NET.debug = true; NET.run = false",
    'S.mode = "menu"', 'S.mode = "lobby"', 'S.mode = "over"',
    "S.L = null", "P.dead = true",
  ]) {
    const { run } = game();
    run(setup);
    for (const id of ["god", "coins", "kit", "wave", "skip", "killall"]) assert.equal(run(`debugRun("${id}")`), false, setup + " " + id);
    assert.equal(run("calls.length + sent.length"), 0, setup);
    assert.equal(run("S.god"), false, setup);
  }
});

test("unknown command ids do nothing", () => {
  for (const multiplayer of [false, true]) {
    const { run } = game();
    if (multiplayer) run("NET.on = NET.run = NET.debug = true");
    for (const id of ["missing", "", "legacy_god", "extra1"]) assert.equal(run(`debugRun(${JSON.stringify(id)})`), false, id);
    assert.equal(run("calls.length + sent.length"), 0);
  }
});

test("solo debug commands reuse the existing game API", () => {
  const { run } = game();
  for (const [id, expected] of [
    ["coins", ["coins", 105]], ["wave", ["wave"]], ["zone", ["zone", 1]], ["archon", ["boss", "archon"]],
    ["cassette", ["boss", "cassette"]], ["shop", ["shop", true]], ["spawn", ["spawn", 3]], ["hurt", ["hurt", 10]],
    ["tape", ["tape", 4]], ["hold", ["hold", true]], ["hold", ["hold", false]], ["tapeforce", ["tapeforce", true]],
    ["tapeforce", ["tapeforce", false]],
  ]) {
    assert.equal(run(`debugRun("${id}")`), true, id);
    assert.deepEqual(JSON.parse(run("JSON.stringify(calls.at(-1))")), expected, id);
  }
  run("calls.length = 0");
  assert.equal(run('debugRun("kit")'), true);
  assert.deepEqual(JSON.parse(run("JSON.stringify(calls)")), JSON.parse(run('JSON.stringify(DEBUG_KIT.map((k) => ["items", k]))')));
  assert.equal(run("DEBUG_KIT.includes('rail') && DEBUG_KIT.includes('bazooka')"), true);
  run('debugRun("god")'); assert.equal(run("S.god"), true);
  run('debugRun("god")'); assert.equal(run("S.god"), false);
  run('debugRun("spawning")'); assert.equal(run("S.noSpawn"), true);
  run('debugRun("spawning")'); assert.equal(run("S.noSpawn"), false);
  run('debugRun("viewmodel")'); assert.equal(run("S.hideVM"), true);
  run('EN.push({ dead: false }, { dead: false }); debugRun("killall")');
  assert.equal(run("EN.every((e) => e.dead)"), true);
  run('S.god = true; debugRun("down")');
  assert.equal(run("S.god"), false, "falling must bypass god mode");
  assert.deepEqual(JSON.parse(run("JSON.stringify(calls.at(-1))")), ["hurt", 999]);
  assert.equal(run("sent.length"), 0);
});

test("solo scene commands never stack on a wave, boss sequence, boss or shop", () => {
  for (const busy of ['S.wave = { phase: 0, end: 500 }', "S.bossSeq = {}", 'S.boss = { state: "fight", hp: 100, max: 100 }', "S.shop = { end: 900 }"]) {
    const { run } = game();
    run(busy);
    for (const id of ["wave", "zone", "archon", "cassette", "shop"]) assert.equal(run(`debugRun("${id}")`), false, busy + " " + id);
    assert.equal(run("calls.length"), 0, busy);
  }
  const { run } = game();
  assert.equal(run('debugRun("shopend")'), false, "no shop to close");
  run("S.shop = { end: 900 }");
  assert.equal(run('debugRun("shopend")'), true);
  assert.equal(run('debugRun("spawn")'), false, "no enemies inside the shop");
  assert.equal(run('debugRun("tape")'), false);
});

test("solo skip ends the current scene at the next safe boundary", () => {
  const { run } = game();
  assert.equal(run('debugRun("skip")'), true);
  assert.equal(run("S.cyc.next"), 8, "regular zone: next bar instead of an immediate jump");
  run("S.cyc.hold = {}");
  assert.equal(run('debugRun("skip")'), false, "held zone stays");
  run("delete S.cyc.hold; S.wave = { phase: 0, end: 500 }");
  assert.equal(run('debugRun("skip")'), false, "the flood transition cannot be cut");
  run("S.wave.phase = 1");
  assert.equal(run('debugRun("skip")'), true);
  assert.equal(run("S.wave.end"), 128);
  run("S.wave = null; S.shop = { end: 900 }");
  assert.equal(run('debugRun("skip")'), true);
  assert.equal(run("S.shop.end"), 100);
  run("S.cyc.hold = {}; S.shop.end = 900");
  assert.equal(run('debugRun("skip")'), false);
  assert.equal(run("S.shop.end"), 900);
  run('delete S.cyc.hold; S.shop = null; S.boss = { state: "fight" }');
  assert.equal(run('debugRun("skip")'), false);
  run("S.boss = null; S.bossSeq = {}");
  assert.equal(run('debugRun("skip")'), false);
  assert.equal(run("calls.length"), 0);
});

test("boss HP and tape-phase commands only touch a fightable boss", () => {
  const { run } = game();
  assert.equal(run('debugRun("bosshp50")'), false);
  run('S.boss = { state: "descend", hp: 100, max: 100 }');
  assert.equal(run('debugRun("bosshp5")'), false);
  assert.equal(run("S.boss.hp"), 100);
  run('S.boss.state = "fight"');
  assert.equal(run('debugRun("bosshp5")'), true);
  assert.equal(run("S.boss.hp"), 5);
  assert.equal(run('debugRun("bosshp50")'), true);
  assert.equal(run("S.boss.hp"), 50);
  assert.equal(run('debugRun("cassph")'), false, "BONE ARCHON has no tape phases");
  run('S.boss.kind = "cassette"; S.boss.phase = "hold_normal"');
  assert.equal(run('debugRun("cassph")'), true);
  assert.equal(run("S.boss.phase"), "insert");
  run('S.boss.state = "dying"');
  assert.equal(run('debugRun("cassph")'), false);
  assert.equal(run('debugRun("bosshp5")'), false);
  run("S.boss.state = 'fight'; S.boss.gone = true");
  assert.equal(run('debugRun("bosshp5")'), false);
});

test("co-op debug commands go to the authoritative server only", () => {
  const { run } = game();
  run("NET.on = NET.run = NET.debug = true; NET.dbgState = { god: false, all: false, ns: false, hold: false, tf: false }");
  for (const [id, packet] of [
    ["god", { cmd: "god", on: true }], ["godall", { cmd: "godall", on: true }], ["spawning", { cmd: "nospawn", on: true }],
    ["hold", { cmd: "hold", on: true }], ["tapeforce", { cmd: "tapeforce", on: true }], ["coins", { cmd: "coins", d: 100 }],
    ["archon", { cmd: "boss", kind: "archon" }], ["zone", { cmd: "zone", ti: 1 }], ["skip", { cmd: "skip" }],
    ["rush", { cmd: "rush" }], ["results", { cmd: "results" }], ["bleed", { cmd: "bleed", s: 0.2 }], ["downall", { cmd: "downall" }],
  ]) {
    assert.equal(run(`debugRun("${id}")`), true, id);
    assert.deepEqual(JSON.parse(run("JSON.stringify(sent.at(-1))")), { t: "dbg", ...packet }, id);
  }
  run('NET.dbgState.god = true; NET.dbgState.ns = true; debugRun("god"); debugRun("spawning")');
  assert.deepEqual(JSON.parse(run("JSON.stringify(sent.slice(-2))")), [{ t: "dbg", cmd: "god", on: false }, { t: "dbg", cmd: "nospawn", on: false }]);
  run('sent.length = 0; debugRun("kit")');
  assert.deepEqual(JSON.parse(run("JSON.stringify(sent)")), JSON.parse(run('JSON.stringify(DEBUG_KIT.map((k) => ({ t: "dbg", cmd: "items", k })))')));
  const before = run("sent.length");
  assert.equal(run('debugRun("info")'), true, "local diagnostics work in co-op");
  assert.equal(run("sent.length"), before);
  assert.equal(run("calls.length"), 0);
  assert.equal(run("S.god"), false, "co-op god mode is server-owned");
});

test("opening the menu in a co-op cheat room refreshes the server toggle state", () => {
  const { run } = game();
  run("NET.on = NET.run = true; debugToggle(); debugClose()");
  assert.equal(run("sent.length"), 0, "normal rooms receive no debug packets");
  run("NET.debug = true; debugToggle()");
  assert.deepEqual(JSON.parse(run("JSON.stringify(sent)")), [{ t: "dbg", cmd: "state" }]);
});

test("co-op-only tools stay disabled in solo", () => {
  const { run } = game();
  for (const id of ["godall", "downall", "bleed", "rush", "results", "netinfo", "drop"]) assert.equal(run(`debugRun("${id}")`), false, id);
  assert.equal(run("calls.length + sent.length"), 0);
});

test("connection drop goes through the normal reconnect path", () => {
  const { run } = game();
  run('NET.on = NET.run = NET.debug = true; NET.ws = { close(code) { closes.push(code); } }');
  assert.equal(run('debugRun("drop")'), true);
  assert.deepEqual(JSON.parse(run("JSON.stringify(closes)")), [4000]);
  run("NET.recon = { until: 1 }");
  assert.equal(run('debugRun("drop")'), false, "no second drop while reconnecting");
});

test("sound and overlay toggles are session-only and work outside a run", () => {
  const { run } = game();
  run('S.mode = "menu"; S.L = null');
  for (const id of ["music", "sfx", "hud"]) assert.equal(run(`debugRun("${id}")`), true, id);
  assert.equal(run("DEBUG_MENU.mute.music && DEBUG_MENU.mute.sfx && DEBUG_MENU.hud"), true);
  assert.equal(run("volumeCalls"), 2);
  assert.equal(run("JSON.stringify(SETTINGS)"), JSON.stringify({ uiSize: 0 }), "nothing is written to saved settings");
  run('debugRun("music")');
  assert.equal(run("DEBUG_MENU.mute.music"), false);
});

test("debug mute silences audio without touching saved volumes", () => {
  const line = read("13_main.js").match(/function applyVolumes\(\) \{.*\}/)[0];
  const ctx = vm.createContext({
    DEBUG_MENU: { mute: { music: true, sfx: false } }, SETTINGS: { music: 0.6, sfx: 0.85, alarm: 0.5, sting: 0.7 },
    AUDIO: { setVolumes(...v) { ctx.v = v; } },
  });
  vm.runInContext(line + "; applyVolumes()", ctx);
  assert.deepEqual(ctx.v, [0, 0.85, 0.5, 0.7]);
  ctx.DEBUG_MENU.mute = { music: false, sfx: true };
  vm.runInContext("applyVolumes()", ctx);
  assert.deepEqual(ctx.v, [0.6, 0, 0.5, 0.7]);
  assert.equal(ctx.SETTINGS.music, 0.6);
});

function extendGroup(run, count) {
  run(`while (DEBUG_COMMANDS.filter((d) => d.group === "diag").length < ${count}) {
    const n = DEBUG_COMMANDS.filter((d) => d.group === "diag").length;
    DEBUG_COMMANDS.push({ group: "diag", id: "extra" + n, label: "КОМАНДА " + n, solo: () => { calls.push(["extra", n]); } });
  }`);
}

function drawMenu(run, w, h) {
  run(`UI.W = ${w}; UI.H = ${h}; UI.items = []; TXT.boxes = []; UI.rects = []; UI.res = []; TXT.on = true; SCREENS.debug.draw({ fillRect() {} })`);
  return JSON.parse(run("JSON.stringify({ items: UI.items, boxes: TXT.boxes })"));
}

function assertSeparate(boxes, w, h) {
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i], name = a.id || a.t;
    assert(a.x >= 0 && a.y >= 0 && a.x + a.w <= w && a.y + a.h <= h, "outside: " + name);
    for (const b of boxes.slice(i + 1)) {
      assert(!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h), name + " / " + (b.id || b.t));
    }
  }
}

function assertPage(items, boxes, w, h) {
  assertSeparate(items, w, h);
  assertSeparate(boxes, w, h);
  for (const text of boxes) for (const item of items) {
    const intersects = text.x < item.x + item.w && item.x < text.x + text.w && text.y < item.y + item.h && item.y < text.y + text.h;
    if (intersects) assert(text.x >= item.x && text.y >= item.y && text.x + text.w <= item.x + item.w && text.y + text.h <= item.y + item.h,
      "text crosses a button boundary: " + text.t + " / " + item.id);
  }
  for (const item of items) assert(item.h >= 14, "click target too short: " + item.id);
  assert.equal(items.filter((item) => item.id.startsWith("dbgt_")).length, 8, "all eight tabs stay reachable");
  assert(items.some((item) => item.id === "dbg_close" && !item.dis));
}

const SIZES = [[320, 200], [400, 225], [640, 360], [800, 450], [2048, 871], [682, 290]];

test("every tab fits phone and desktop screens without overlaps", () => {
  for (const multiplayer of [false, true]) for (const [w, h] of SIZES) {
    const { run } = game();
    if (multiplayer) run("NET.on = NET.run = NET.debug = true");
    run("debugToggle()");
    for (let tab = 0; tab < 8; tab++) {
      run(`SCREENS.debug.setTab(${tab})`);
      const ids = JSON.parse(run(`JSON.stringify(DEBUG_COMMANDS.filter((d) => d.group === DEBUG_GROUPS[${tab}].id).map((d) => "dbg_" + d.id))`));
      const seen = new Set();
      drawMenu(run, w, h);
      const pages = run("SCREENS.debug.pageCount");
      for (let page = 0; page < pages; page++) {
        run(`SCREENS.debug.setPage(${page})`);
        const { items, boxes } = drawMenu(run, w, h);
        assertPage(items, boxes, w, h);
        for (const item of items) if (ids.includes(item.id)) { assert(!seen.has(item.id), "repeated: " + item.id); seen.add(item.id); }
      }
      assert.deepEqual([...seen].sort(), [...ids].sort(), `tab ${tab} at ${w}x${h}`);
    }
  }
});

test("long command lists page cleanly at every size", () => {
  for (const count of [12, 35, 80]) for (const [w, h] of SIZES) {
    const { run } = game();
    extendGroup(run, count);
    run("debugToggle()");
    const seen = new Set();
    drawMenu(run, w, h);
    const pages = run("SCREENS.debug.pageCount");
    for (let page = 0; page < pages; page++) {
      run(`SCREENS.debug.setPage(${page})`);
      const { items, boxes } = drawMenu(run, w, h);
      assertPage(items, boxes, w, h);
      for (const item of items) if (/^dbg_(extra\d+|info|hud)$/.test(item.id)) seen.add(item.id);
    }
    assert.equal(seen.size, count, `${count} commands at ${w}x${h}`);
  }
});

test("toggle buttons show their current state", () => {
  const { run } = game();
  run("DEBUG_MENU.tab = 2; debugToggle()");
  const god = () => drawMenu(run, 640, 360).items.find((item) => item.id === "dbg_god");
  assert.match(god().label, /: ВЫКЛ$/);
  run("S.god = true");
  assert.match(god().label, /: ВКЛ$/);
  assert.equal(drawMenu(run, 640, 360).items.find((item) => item.id === "dbg_coins").label, "+100 КОИНОВ", "actions have no state suffix");
});

test("normal servers disable cheat buttons while keeping navigation", () => {
  const { run } = game();
  run("NET.on = NET.run = true; debugToggle()");
  for (let tab = 0; tab < 8; tab++) {
    run(`SCREENS.debug.setTab(${tab}); UI.items = []; SCREENS.debug.draw({ fillRect() {} })`);
    assert.equal(run('UI.items.filter((i) => !i.id.startsWith("dbgt_") && !["dbg_close", "dbg_prev", "dbg_next"].includes(i.id)).every((i) => i.dis)'), true, "tab " + tab);
    assert.equal(run('UI.items.filter((i) => i.id.startsWith("dbgt_")).every((i) => !i.dis)'), true);
    assert.equal(run('!!UI.items.find((i) => i.id === "dbg_close").dis'), false);
  }
});

test("number keys and tab buttons switch groups without firing stale buttons", () => {
  const { run, event } = game();
  run("debugToggle()");
  drawMenu(run, 320, 200);
  run('UI.focus = "dbg_hud"');
  event("keydown", { code: "Digit3" });
  event("keydown", { code: "Enter" });
  run("uiInput()");
  assert.equal(run("DEBUG_MENU.tab"), 2);
  assert.equal(run("DEBUG_MENU.hud"), false, "Enter queued before redraw must not activate the old tab");
  drawMenu(run, 320, 200);
  run('UI.q.push({ t: "press", id: "dbgt_boss" }); uiInput()');
  assert.equal(run("DEBUG_MENU.tab"), 4);
  assert.equal(run('SCREENS.debug.key("Digit9")'), false);
  run("debugClose(); debugToggle()");
  assert.equal(run("DEBUG_MENU.tab"), 4, "the last tab stays selected for quick access");
  assert.equal(run("SCREENS.debug.page"), 0);
});

test("keyboard page navigation reaches the last command without firing stale buttons", () => {
  const { run, event } = game();
  extendGroup(run, 35);
  run("debugToggle()");
  drawMenu(run, 320, 200);
  event("keydown", { code: "PageDown" });
  event("keydown", { code: "Enter" });
  run("uiInput()");
  assert.equal(run("SCREENS.debug.page"), 1);
  assert.equal(run("calls.length"), 0, "Enter queued before redraw must not activate an old page");
  drawMenu(run, 320, 200);
  event("keydown", { code: "End" });
  run("uiInput()");
  assert.equal(run("SCREENS.debug.page"), run("SCREENS.debug.pageCount - 1"));
  const { items } = drawMenu(run, 320, 200);
  assert(items.some((item) => item.id === "dbg_extra34" && !item.dis));
  run("uiInput()"); // the redraw resolves the page's initial focus before the player moves it
  run('UI.focus = "dbg_extra34"');
  event("keydown", { code: "Enter" });
  run("uiInput()");
  assert.equal(run("calls.length"), 1);
  event("keydown", { code: "PageUp" });
  run("uiInput()");
  assert.equal(run("SCREENS.debug.page"), run("SCREENS.debug.pageCount - 2"));
  drawMenu(run, 320, 200);
  event("keydown", { code: "Home" });
  run("uiInput()");
  assert.equal(run("SCREENS.debug.page"), 0);
  assert.equal(run('SCREENS.debug.key("ArrowDown")'), false, "normal focus navigation remains available");
});

test("wheel and page buttons respect both ends of the command list", () => {
  const { run, event } = game();
  extendGroup(run, 35);
  run("debugToggle()");
  drawMenu(run, 320, 200);
  event("wheel", { deltaY: -1 });
  run("uiInput()");
  assert.equal(run("SCREENS.debug.page"), 0);
  run('UI.q.push({ t: "press", id: "dbg_next" }); uiInput()');
  assert.equal(run("SCREENS.debug.page"), 1);
  run('SCREENS.debug.key("End")');
  drawMenu(run, 320, 200);
  const last = run("SCREENS.debug.pageCount - 1");
  event("wheel", { deltaY: 1 });
  run("uiInput()");
  assert.equal(run("SCREENS.debug.page"), last);
  run('UI.q.push({ t: "press", id: "dbg_prev" }); uiInput()');
  assert.equal(run("SCREENS.debug.page"), last - 1);
  drawMenu(run, 320, 200);
  event("wheel", { deltaY: 1 });
  run("uiInput()");
  assert.equal(run("SCREENS.debug.page"), last);
});

test("resizing clamps the page; reopening starts at the first page", () => {
  const { run } = game();
  extendGroup(run, 35);
  run("debugToggle()");
  drawMenu(run, 320, 200);
  run('SCREENS.debug.key("End")');
  drawMenu(run, 2048, 871);
  assert(run("SCREENS.debug.page <= SCREENS.debug.pageCount - 1"));
  assert(run("SCREENS.debug.pageCount") < 4);
  drawMenu(run, 320, 200);
  run('SCREENS.debug.key("End"); debugClose(); debugToggle()');
  assert.equal(run("SCREENS.debug.page"), 0);
  assert.equal(run("DEBUG_MENU.tab"), 0);
});

test("single-page groups have no page controls", () => {
  const { run } = game();
  run("debugToggle()");
  const { items } = drawMenu(run, 2048, 871);
  assert.equal(run("SCREENS.debug.pageCount"), 1);
  assert.equal(items.some((item) => item.id === "dbg_prev" || item.id === "dbg_next"), false);
  assert.equal(run('SCREENS.debug.key("PageDown")'), false);
  assert.equal(run("SCREENS.debug.wheel(1)"), false);
});

test("empty command lists keep tabs, status and footer separated", () => {
  const { run } = game();
  run("DEBUG_COMMANDS.length = 0; debugToggle()");
  const { items, boxes } = drawMenu(run, 320, 200);
  assert.equal(items.length, 9);
  assertPage(items, boxes, 320, 200);
  assert.equal(run("SCREENS.debug.pageCount"), 1);
});
