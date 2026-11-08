const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function game() {
  const calls = [], packets = [], toasts = [];
  const record = (name) => (...args) => calls.push([name, ...args]);
  const context = vm.createContext({
    S: { mode: "play", L: {}, ti: 2, fps: 60, coins: 17,
      cyc: { next: 16, count: 5, waveAt: 6, bossAt: 8 }, boss: { hp: 80, max: 100 } },
    P: { dead: false }, NET: { on: false, run: false, debug: false }, SCREENS: {},
    EN: [{ id: 1 }, { id: 2 }], PAL: { amb: "amber", grnL: "green" },
    netSend: (packet) => packets.push(JSON.parse(JSON.stringify(packet))),
    toast: (message) => toasts.push(message), bar: () => 7, doShift: record("shift"),
    G: { hold: record("hold"), spawn: record("spawn"), wave: record("wave"), boss: record("boss"),
      shop: { force: record("shop"), exit: record("shopend") },
      tape: { spawn: record("tape"), force: record("tapeforce") },
      coins: { set: record("coins") }, give: record("give"), hurt: record("hurt"),
      net: { aim: record("aim"), freeYaw: record("yaw") }, setLevel: record("level") },
  });
  context.killEnemy = (enemy, ...args) => {
    calls.push(["kill", enemy.id, ...args]);
    context.EN.splice(context.EN.indexOf(enemy), 1);
  };
  const sources = ["25_debug.js", "25a_debug_commands.js"].map((name) =>
    fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8"));
  vm.runInContext(sources.join("\n") + "\nthis.api = { DEBUG_ACTIONS, DEBUG_COMMANDS, debugLegacyAction, debugLegacyCanAct };", context);
  return { context, calls, packets, toasts, ...context.api };
}

const packets = {
  godOn: ["god", { on: true }], godOff: ["god", { on: false }],
  godAllOn: ["godall", { on: true }], godAllOff: ["godall", { on: false }],
  spawnOn: ["nospawn", { on: false }], spawnOff: ["nospawn", { on: true }],
  hold: ["hold", { on: true }], release: ["hold", { on: false }],
  clear: ["killall", {}], kill: ["killall", {}], spawn: ["spawn", { n: 3, d: 6 }], skip: ["skip", {}],
  wave: ["wave", {}], boss: ["boss", {}], bosshp: ["bosshp", { f: 0.5 }], cycle: ["cycle", {}],
  shop: ["shop", { now: 1 }], shopend: ["shopend", {}], tape: ["tape", { d: 4 }],
  tapeforce: ["tapeforce", { on: true }], coins: ["coins", { d: 100 }],
  hurt: ["hurt", { a: 10 }], down: ["down", {}], downall: ["downall", {}],
  bleed: ["bleed", { t: 0.2 }], results: ["results", {}], rush: ["rush", {}],
  level0: ["zone", { ti: 0 }], level6: ["zone", { ti: 6 }], level7: ["zone", { ti: 7 }],
};

test("all 34 existing commands follow the twelve quick actions with working callbacks", () => {
  const g = game();
  assert.equal(g.DEBUG_ACTIONS.length, 46);
  assert.equal(g.DEBUG_COMMANDS.length, 34);
  assert.deepEqual(Array.from(g.DEBUG_ACTIONS.slice(0, 12), (row) => row[0]),
    ["godOn", "godOff", "spawnOff", "spawnOn", "clear", "coins", "rail", "bazooka", "archon", "cassette", "wave", "zone"]);
  const expected = new Set([...Object.keys(packets), "kit", "aim", "yaw", "info"]);
  assert.deepEqual(new Set(Array.from(g.DEBUG_COMMANDS, (row) => row[0])), expected);
  for (const [id, , , , execute, available] of g.DEBUG_ACTIONS.slice(12)) {
    assert.equal(typeof execute, "function", id);
    assert.equal(available(), true, id);
  }
});

for (const key of [...Object.keys(packets), "kit", "aim", "yaw", "info"]) {
  test("existing command " + key + " dispatches its multiplayer operation", () => {
    const g = game(); Object.assign(g.context.NET, { on: true, run: true, debug: true });
    const row = g.DEBUG_ACTIONS.find((action) => action[0] === "legacy_" + key);
    assert.equal(row[4](), true);
    if (key === "kit") {
      assert.deepEqual(g.packets, ["shotgun", "rail", "gren", "vest", "water", "take"].map((k) => ({ t: "dbg", cmd: "items", k })));
    } else if (packets[key]) {
      const [cmd, args] = packets[key]; assert.deepEqual(g.packets, [{ ...args, t: "dbg", cmd }]);
    } else {
      assert.deepEqual(g.packets, []);
      if (key === "info") assert.match(g.toasts[0], /^COOP/);
      else assert.deepEqual(g.calls, [[key]]);
    }
  });
}

const soloCalls = {
  hold: [["hold", true]], release: [["hold", false]], spawn: [["spawn", 3]], skip: [["shift"]],
  wave: [["wave"]], boss: [["boss"]], shop: [["shop", true]], shopend: [["shopend"]],
  tape: [["tape", 4]], tapeforce: [["tapeforce", true]], coins: [["coins", 117]],
  kit: ["shotgun", "rail", "gren", "vest", "water", "take"].map((k) => ["give", k]),
  hurt: [["hurt", 10]], down: [["hurt", 999]], downall: [["hurt", 999]],
  aim: [["aim"]], yaw: [["yaw"]], level0: [["level", 0]], level6: [["level", 6]], level7: [["level", 7]],
  kill: [["kill", 1, 0, 0, false], ["kill", 2, 0, 0, false]],
};

test("all existing commands retain solo effects, including clear versus ordinary deaths", () => {
  for (const [key] of game().DEBUG_COMMANDS) {
    const g = game(); assert.equal(g.debugLegacyAction(key), true, key);
    assert.deepEqual(g.packets, [], key);
    assert.deepEqual(g.calls, soloCalls[key] || [], key);
    if (["godOn", "godAllOn", "godOff", "godAllOff"].includes(key)) assert.equal(g.context.S.god, key.endsWith("On"));
    if (["spawnOn", "spawnOff"].includes(key)) assert.equal(g.context.S.noSpawn, key === "spawnOff");
    if (["clear", "kill"].includes(key)) assert.equal(g.context.EN.length, 0);
    if (key === "bosshp") assert.equal(g.context.S.boss.hp, 50);
    if (key === "skip") assert.equal(g.context.S.cyc.next, 8);
    if (key === "cycle") assert.deepEqual(JSON.parse(JSON.stringify(g.context.S.cyc)), { next: 16, count: 0, waveAt: 90, bossAt: 99 });
    if (["bleed", "results", "rush"].includes(key)) assert.deepEqual(g.toasts, ["CO-OP ONLY"]);
    if (key === "info") assert.match(g.toasts[0], /^SOLO/);
  }
});

test("all commands respect disabled servers, multiplayer lobby, and dead-player guards", () => {
  for (const setup of [
    (g) => Object.assign(g.context.NET, { on: true, run: true, debug: false }),
    (g) => { Object.assign(g.context.NET, { on: true, run: false, debug: true }); g.context.S.mode = "lobby"; },
    (g) => { g.context.P.dead = true; },
  ]) for (const [key] of game().DEBUG_COMMANDS) {
    const g = game(); setup(g);
    const before = JSON.stringify({ S: g.context.S, EN: g.context.EN });
    assert.equal(g.debugLegacyCanAct(key), false, key);
    assert.equal(g.debugLegacyAction(key), false, key);
    assert.deepEqual(g.packets, []); assert.deepEqual(g.calls, []); assert.deepEqual(g.toasts, []);
    assert.equal(JSON.stringify({ S: g.context.S, EN: g.context.EN }), before, key);
  }
});

test("solo pre-run permits original configuration and inspection but rejects run-only operations", () => {
  const g = game(); g.context.S.mode = "menu"; g.context.S.L = null;
  for (const key of ["godOn", "godOff", "godAllOn", "godAllOff", "spawnOn", "spawnOff", "aim", "yaw", "info"]) {
    assert.equal(g.debugLegacyAction(key), true, key);
  }
  for (const key of ["hold", "release", "kill", "shop", "down", "level6"]) assert.equal(g.debugLegacyAction(key), false, key);
  assert.equal(g.debugLegacyAction("unknown"), false);
});

test("boss health command preserves minimum HP and reports a missing boss", () => {
  const g = game(); g.context.S.boss.max = 1;
  assert.equal(g.debugLegacyAction("bosshp"), true); assert.equal(g.context.S.boss.hp, 1);
  g.context.S.boss = null;
  assert.equal(g.debugLegacyAction("bosshp"), true); assert.deepEqual(g.toasts, ["NO BOSS"]);
});
