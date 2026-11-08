const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const { Run, newStats } = require("../server/sim");
const G = require("../server/shared");

function serverFixture(kinds) {
  const players = [1, 2].map((id) => ({ id, spec: false, coins: 17, ev: [], stats: newStats() }));
  const enemies = kinds.map((kind, index) => ({
    id: index + 1, kind, x: 10 + index * 3, y: 0, z: 12,
    maxHp: 100, dmgBy: new Map([[1, 40], [2, 50]]),
  }));
  const pickups = [];
  const run = Object.assign(Object.create(Run.prototype), {
    boss: { gone: false }, loop: 1, room: { list: () => players },
    en: enemies.slice(), eById: new Map(enemies.map((e) => [e.id, e])), pool: [], ev: [],
    grens: [{}], rockets: [{}], bseq: {},
    // Isolate random pickup placement from victory and death-event behavior.
    spawnPick: (...position) => pickups.push(position),
  });
  return { run, players, enemies, pickups };
}

function clientFixture(enemies) {
  const effects = { shatters: [], voxels: [], sparks: [], lights: [], parts: [], zones: [] };
  const EN = enemies.map((enemy) => ({
    id: enemy.id, kind: enemy.kind, x: enemy.x, y: enemy.y, z: enemy.z,
    yaw: 0, hx: enemy.x, hy: enemy.y + 2, hz: enemy.z,
  }));
  const context = vm.createContext({
    console: { error: (...args) => assert.fail(args.map(String).join(" ")) },
    NET: { id: 1, run: true }, EN, KINDS: G.KINDS, MOVEFX: {},
    S: { L: { th: { eyes: [0.3, 0.9, 0.5] } }, steps: 0, kills: 5, bossKills: 0,
      boss: { x: 28, y: 0, z: 28, gone: false }, pops: [], fbs: [{}], rockets: [{}] },
    AUDIO: { step: 0, crash() {}, explode() {},
      shatter: (...args) => effects.shatters.push(args),
      setZone: (...args) => effects.zones.push(args) },
    T: { white: 1, flash: 2 },
    rand: (a, b) => (a + b) / 2,
    cassSndOff() {}, poseBoss() {}, addTrauma() {},
    addVoxel: (...args) => effects.voxels.push(args),
    spawnSpark: (...args) => effects.sparks.push(args),
    addLight: (...args) => effects.lights.push(args),
    addPart: (...args) => effects.parts.push(args),
  });
  const sources = ["00_config.js", "00_lang.js", "15_coop.js"].map((name) =>
    fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8"));
  vm.runInContext(sources.join("\n") + "\nthis.api = { CR, coopPacket };", context);
  for (const enemy of EN) context.api.CR.em.set(enemy.id, enemy);
  context.api.CR.fb.set(42, {});
  return { context, EN, effects, state: context.api.CR,
    receive: (events) => context.api.coopPacket({ t: "ev", st: 1000, ev: events }) };
}

test("co-op victory sends ordinary deaths for every surviving enemy before results", () => {
  const { run, players, enemies } = serverFixture([0, 1, 2, 0]);
  run.bossShatter();
  assert.deepEqual(run.ev.map((event) => event.e), ["bx", "ek", "ek", "ek", "ek", "res"]);
  const deaths = run.ev.filter((event) => event.e === "ek");
  assert.deepEqual(deaths, enemies.map((enemy) => ({
    e: "ek", i: enemy.id, dx: 0, dz: 0, hd: 0, p: 0, pts: 0,
  })));
  assert.equal(run.en.length, 0);
  assert.equal(run.eById.size, 0);
  assert.equal(run.pool.length, enemies.length);
  assert.ok(enemies.every((enemy) => enemy.dead));
  assert.equal(run.boss.gone, true);
  assert.equal(run.bseq, null);
  assert.equal(run.grens.length, 0);
  assert.equal(run.rockets.length, 0);
  for (const player of players) {
    assert.deepEqual(player.stats, { ...newStats(), score: 10000 });
    assert.equal(player.coins, 17 + G.BALANCE.coins.boss);
    assert.deepEqual(player.ev, [{ e: "cn", n: G.BALANCE.coins.boss, r: "b" }]);
  }
});

test("co-op client renders normal shatter effects for all victory deaths without kill rewards", () => {
  const { run, enemies } = serverFixture([0, 1, 2]);
  const client = clientFixture(enemies);
  run.bossShatter();
  client.receive(run.ev);
  assert.equal(client.EN.length, 0);
  assert.equal(client.state.em.size, 0);
  assert.deepEqual(client.effects.shatters, enemies.map((enemy) => [enemy.x, enemy.z]));
  assert.equal(client.effects.lights.length, enemies.length);
  assert.equal(client.effects.sparks.length, 8 * enemies.length);
  const voxelCount = enemies.reduce((sum, enemy) => {
    const kind = G.KINDS[enemy.kind];
    return sum + Math.round(38 * kind.w * kind.h / 2.15) + 3;
  }, 0);
  assert.equal(client.effects.voxels.length, voxelCount);
  assert.ok(client.effects.voxels.every((voxel) => voxel.every(Number.isFinite)));
  assert.equal(client.context.S.kills, 5);
  assert.equal(client.context.S.bossKills, 1);
  assert.equal(client.context.S.pops.length, 1);
  assert.equal(client.context.S.pops[0].txt, "BOSS +20000");
  assert.equal(client.state.kills.size, enemies.length);
  assert.equal(client.state.results.loop, 1);
  assert.equal(client.effects.zones[0][0], "victory");
});

test("empty co-op victory still reaches results without enemy death events or effects", () => {
  const { run } = serverFixture([]);
  const client = clientFixture([]);
  run.bossShatter();
  assert.deepEqual(run.ev.map((event) => event.e), ["bx", "res"]);
  client.receive(run.ev);
  assert.equal(run.en.length, 0);
  assert.equal(client.EN.length, 0);
  assert.equal(client.state.em.size, 0);
  assert.equal(client.effects.shatters.length, 0);
  assert.equal(client.effects.voxels.length, 0);
  assert.equal(client.effects.sparks.length, 0);
  assert.equal(client.context.S.bossKills, 1);
  assert.ok(client.state.results);
});

test("a repeated ordinary death event cannot shatter the same enemy twice", () => {
  const { run, enemies } = serverFixture([1]);
  const client = clientFixture(enemies);
  run.bossShatter();
  client.receive(run.ev);
  const death = run.ev.find((event) => event.e === "ek");
  const count = client.effects.voxels.length;
  client.receive([death]);
  assert.equal(client.effects.shatters.length, 1);
  assert.equal(client.effects.voxels.length, count);
  assert.equal(client.context.S.kills, 5);
});
