const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");
const enemies = read("10_enemies.js"), boss = read("11_boss.js");
const death = enemies.slice(enemies.indexOf("function killEnemy("), enemies.indexOf("// ----- enemy rendering"));
const enemyTypes = enemies.slice(enemies.indexOf("const EN ="), enemies.indexOf("let FF ="));
const shatter = boss.slice(boss.indexOf("function bossShatter("), boss.indexOf("// ===== underwater fauna"));

function game(kind = "archon", kinds = [0, 1, 2]) {
  const context = vm.createContext({ console });
  vm.runInContext(read("00_config.js") + "\n" + read("00_lang.js") + "\n" + read("12_game.js") + `
    ${enemyTypes}
    const NARROW_SPACE = "\u2009";
    const P = { hp: 100 }, T = { white: 1, flash: 2 };
    const events = { shards: [], sparks: [], lights: [], deaths: [], parts: 0, zones: [], spawned: 0 };
    const AUDIO = {
      shatter(x, z) { events.deaths.push([x, z]); }, hit() {}, crash() {}, explode() {},
      setZone(...args) { events.zones.push(args); }
    };
    function addVoxel(...args) { events.shards.push(args); }
    function spawnSpark(...args) { events.sparks.push(args); }
    function addLight(...args) { events.lights.push(args); }
    function addPart() { events.parts++; }
    function addTrauma() {}
    function poseBoss() {}
    function rand(a, b) { return (a + b) / 2; }
    function randi(a) { return a; }
    function upMul() { return 1; }
    function coinAdd(n) { S.coins += n; }
    function spawnRandomEnemy() { events.spawned++; }
    ${death}
    ${shatter}
    Object.assign(S, {
      mode: "play", loop: 1, real: 10, steps: 64, coins: 0, time: 80,
      L: { ti: 7, th: { eyes: [1, 0.4, 0.2] } },
      boss: { kind: ${JSON.stringify(kind)}, x: 28, y: 1, z: 28, gone: false },
      bossSeq: { phase: 1 }, cyc: { count: 8 }, spawnCd: -1,
    });
    for (const kind of ${JSON.stringify(kinds)}) {
      EN.push({ kind, x: 20 + kind, y: 0, z: 25 + kind, hx: 20 + kind, hy: 1.5, hz: 25 + kind, yaw: 0, dead: false });
    }
    this.api = { S, EN, events, KINDS, BALANCE, bossShatter, onBossDead, updateSpawning, updateBossSeq };
  `, context);
  return context.api;
}

for (const kind of ["archon", "cassette"]) {
  test(`${kind}: boss explosion kills every remaining mob with ordinary death effects`, () => {
    const { S, EN, events, KINDS, BALANCE, bossShatter } = game(kind);
    const remaining = EN.slice();
    bossShatter();
    assert.equal(EN.length, 0);
    assert(remaining.every((enemy) => enemy.dead));
    assert.equal(events.deaths.length, remaining.length);
    assert.equal(events.sparks.length, 8 * remaining.length);
    assert.equal(events.lights.length, remaining.length);
    const shards = remaining.reduce((n, enemy) => {
      const k = KINDS[enemy.kind];
      return n + Math.round(38 * k.w * k.h / 2.15) + 3;
    }, 0);
    assert.equal(events.shards.length, shards);
    assert(events.shards.every((shard) => shard.every(Number.isFinite)));
    assert.equal(events.parts, 120, "boss explosion is preserved");
    assert.equal(S.boss.gone, true);
    assert.equal(S.bossKills, 1);
    assert.equal(S.kills, remaining.length);
    assert.equal(S.coins, BALANCE.coins.boss + remaining.reduce((n, enemy) => n + BALANCE.coins.kill[enemy.kind], 0));
    assert.equal(S.victory.loop, 2);
    assert.equal(S.bossSeq.phase, 2);
    assert(events.zones.some(([zone]) => zone === "victory"));
  });

  test(`${kind}: victory with no mobs preserves the normal boss reward`, () => {
    const { S, EN, events, BALANCE, bossShatter } = game(kind, []);
    bossShatter();
    assert.equal(EN.length, 0);
    assert.equal(events.deaths.length, 0);
    assert.equal(S.coins, BALANCE.coins.boss);
    assert.equal(S.score, 20000);
  });
}

test("victory clears mixed groups of any size without skipping array entries", () => {
  for (const kinds of [[0], Array.from({ length: 60 }, (_, i) => i % 3)]) {
    const { EN, events, onBossDead } = game("archon", kinds);
    onBossDead();
    assert.equal(EN.length, 0);
    assert.equal(events.deaths.length, kinds.length);
    onBossDead();
    assert.equal(events.deaths.length, kinds.length, "no second death effect for removed enemies");
  }
});

test("no enemies spawn during victory; spawning resumes with the next cycle", () => {
  const { S, events, bossShatter, updateSpawning, updateBossSeq } = game();
  bossShatter();
  for (let i = 0; i < 100; i++) updateSpawning(1 / 30);
  assert.equal(events.spawned, 0);
  S.steps = S.bossSeq.endAt;
  updateBossSeq(1 / 30);
  assert.equal(S.bossSeq, null);
  assert.equal(S.boss, null);
  assert.equal(S.loop, 2);
  updateSpawning(1 / 30);
  assert.equal(events.spawned, 1);
});

test("regular fighting still spawns mobs; shops and noSpawn remain respected", () => {
  for (const blocked of ["shop", "noSpawn", null]) {
    const { S, events, updateSpawning } = game();
    if (blocked) S[blocked] = true;
    updateSpawning(1 / 30);
    assert.equal(events.spawned, blocked ? 0 : 1);
  }
});
