// Knockback on hit (client hitEnemy + server damageEnemy) and the server wake-on-hit.
// Regression: an inline comment added with the GLITCH x2 charge damage swallowed the rest of both lines.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const { Run, newStats, newBody } = require("../server/sim.js");

const files = ["00_config.js", "01_util.js", "03_textures.js", "04_mesh.js", "05_levels.js", "08_player.js", "08b_inventory.js", "10_enemies.js", "11_boss.js", "11b_cassette.js", "23_items.js"];
const source = files.map((file) => fs.readFileSync(path.join(__dirname, "../src", file), "utf8")).join("\n;\n");

function level() {
  return { N: 32, ti: 0, topH: new Float32Array(32 * 32), hasCeil: false,
    th: { eyes: [1, 0.5, 0.2] }, inb(x, z) { return x >= 0 && z >= 0 && x < 32 && z < 32; } };
}

function client() {
  const noop = () => {};
  const state = { L: level(), boss: null, diff: 1, time: 0, grens: [], rockets: [], fbs: [], picks: [], pops: [],
    combo: 0, maxCombo: 0, kills: 0, score: 0, coins: 0 };
  const context = vm.createContext({
    S: state, NET: { run: false }, UPG: {}, LOC: { coins: { tape: "t", zone: "z", boss: "b" } },
    AUDIO: new Proxy({}, { get: () => noop }), performance, window: {}, addEventListener: noop,
    addVoxel: noop, spawnSpark: noop, addLight: noop, addPart: noop, addTrauma: noop,
    coinsGet: () => state.coins,
  });
  vm.runInContext(source + "\nthis.api = { spawnEnemy, hitEnemy };", context);
  return context.api;
}

function server() {
  const team = [{ id: 1, body: newBody(5, 5, 0), hp: 100, spec: false, dead: false, downed: false, conn: true, up: {}, stats: newStats(), coins: 0, ev: [] }];
  const run = Object.assign(Object.create(Run.prototype), {
    room: { list: () => team, byId: (id) => team.find((player) => player.id === id) }, L: level(),
    diff: 1, en: [], eById: new Map(), eid: 1, pool: [], ev: [], picks: [], pkid: 1, grens: [], fbs: [],
    boss: null, tickN: 1, bhT: 0, rush: { m: 0, until: 0, bossAcc: 0 },
  });
  return { run, p: team[0] };
}

test("client: a hit pushes the enemy along the shot (kb x 2.2) and GLITCH takes x2 while charging", () => {
  const api = client();
  const e = api.spawnEnemy(0, 10.5, 10.5, false);
  e.hp = 1000; e.vx = 0; e.vz = 0; e.state = 1;
  api.hitEnemy(e, 10, 1, 0, 0.5, false, e.x, 1, e.z);
  assert.equal(e.hp, 990);
  assert.ok(Math.abs(e.vx - 1.1) < 1e-9, "vx " + e.vx);
  assert.ok(Math.abs(e.vz) < 1e-9, "vz " + e.vz);
  e.state = 5; e.vx = 0;
  api.hitEnemy(e, 10, 0, -1, 1, false, e.x, 1, e.z);
  assert.equal(e.hp, 970, "x2 while charging");
  assert.ok(Math.abs(e.vz + 2.2) < 1e-9, "vz " + e.vz);
});

test("server: a hit pushes the enemy, wakes an idle one and GLITCH takes x2 while charging", () => {
  const { run, p } = server();
  const e = run.spawnEnemy(0, 10.5, 10.5, false);
  e.hp = 1000; e.vx = 0; e.vz = 0; e.state = 0; e.t = 5;
  assert.equal(run.damageEnemy(e, 10, 1, 0, 0.5, false, p), false);
  assert.equal(e.hp, 990);
  assert.ok(Math.abs(e.vx - 1.1) < 1e-9, "vx " + e.vx);
  assert.equal(e.state, 1, "idle enemy wakes up when hit");
  assert.equal(e.t, 0);
  e.state = 5; e.vz = 0;
  run.damageEnemy(e, 10, 0, 1, 1, false, p);
  assert.equal(e.hp, 970, "x2 while charging");
  assert.ok(Math.abs(e.vz - 2.2) < 1e-9, "vz " + e.vz);
});
