const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const G = require("../server/shared.js");
const { Run, newStats, newBody } = require("../server/sim.js");

const files = ["00_config.js", "01_util.js", "03_textures.js", "04_mesh.js", "05_levels.js", "08_player.js", "08b_inventory.js", "10_enemies.js", "11_boss.js", "11b_cassette.js", "23_items.js"];
const source = files.map((file) => fs.readFileSync(path.join(__dirname, "../src", file), "utf8")).join("\n;\n");
const origin = { id: 1, p: 1, x: 10.5, y: 1, z: 10.5 };

function level() {
  return { N: 32, ti: 0, topH: new Float32Array(32 * 32), hasCeil: false,
    th: { eyes: [1, 0.5, 0.2] }, inb(x, z) { return x >= 0 && z >= 0 && x < 32 && z < 32; } };
}

function solo() {
  const noop = () => {};
  const state = { L: level(), boss: null, diff: 1, time: 0, grens: [], rockets: [], fbs: [], picks: [], pops: [],
    combo: 0, maxCombo: 0, kills: 0, score: 0, coins: 0 };
  const context = vm.createContext({
    S: state, NET: { run: false }, UPG: {}, LOC: { coins: { tape: "t", zone: "z", boss: "b" } },
    AUDIO: new Proxy({}, { get: () => noop }), performance, window: {}, addEventListener: noop,
    addVoxel: noop, spawnSpark: noop, addLight: noop, addPart: noop, addTrauma: noop,
    coinsGet: () => state.coins,
  });
  vm.runInContext(source + "\nthis.api = { EN, P, spawnEnemy, grenBlastSP, updateGrens };", context);
  const api = context.api;
  return { state, level: state.L, upgrade: context.UPG, player: api.P, enemies: api.EN,
    spawn: (kind, x = origin.x, z = origin.z) => api.spawnEnemy(kind, x, z, false),
    blast: (grenade = origin) => api.grenBlastSP(grenade),
    setBoss: (boss) => { state.boss = boss; },
    fly: (grenade, dt) => { state.grens.push(grenade); api.updateGrens(dt); },
  };
}

function coop(players = 2) {
  const team = Array.from({ length: players }, (_, i) => ({ id: i + 1, body: newBody(5, 5, 0), hp: 100,
    spec: false, dead: false, downed: false, conn: true, up: {}, stats: newStats(), coins: 0, ev: [] }));
  const run = Object.assign(Object.create(Run.prototype), {
    room: { list: () => team, byId: (id) => team.find((player) => player.id === id) }, L: level(),
    diff: 1, en: [], eById: new Map(), eid: 1, pool: [], ev: [], picks: [], pkid: 1, grens: [], fbs: [],
    boss: null, tickN: 1, bhT: 0, rush: { m: 0, until: 0, bossAcc: 0 },
  });
  return { state: run, level: run.L, upgrade: team[0].up, player: team[0], enemies: run.en,
    spawn: (kind, x = origin.x, z = origin.z) => run.spawnEnemy(kind, x, z, false),
    blast: (grenade = origin) => run.grenBlast(grenade),
    setBoss: (boss) => { run.boss = boss; },
    fly: (grenade, dt) => { run.grens.push(grenade); run.updateGrens(dt); },
  };
}

function boss(kind = "archon", state = "idle") {
  if (kind === "cassette" && state === "idle") state = "fight";
  return { kind, state, phase: "hold_normal", hp: 3800, max: 3800, gone: false, x: origin.x, y: 0, z: origin.z,
    sph: [{ x: origin.x, y: origin.y, z: origin.z, r: 1 },
      { x: origin.x + 1, y: origin.y, z: origin.z, r: 1 }] };
}

test("grenade balance gives meaningful area damage and a reduced boss hit", () => {
  assert.equal(G.BALANCE.grenade.dmg, 150);
  assert.equal(G.BALANCE.grenade.bossMul, 0.5);
  assert.equal(G.BALANCE.grenade.radius, 5);
});

for (const make of [solo, coop]) {
  const mode = make.name;

  test(`${mode}: close blasts kill weak enemies with real kill rewards`, () => {
    const h = make();
    const targets = [h.spawn(0), h.spawn(1)];
    h.blast();
    assert(targets.every((enemy) => enemy.dead));
    assert.equal(h.enemies.length, 0, "all hit enemies are processed despite removal during death");
    const stats = mode === "solo" ? h.state : h.player.stats;
    assert.equal(stats.kills, 2);
    assert.equal(mode === "solo" ? h.state.coins : h.player.coins, 4);
    assert(stats.score > 0);
  });

  test(`${mode}: damage falls from 150 to 75 at the radius boundary and preserves slow`, () => {
    for (const distance of [0, 0.2, 2.5, 5, 5.001]) {
      const h = make();
      const enemy = h.spawn(2, origin.x + distance);
      enemy.hp = 1000;
      h.blast();
      const expected = distance <= 5 ? 150 - distance * 15 : 0;
      assert.equal(1000 - enemy.hp, expected, `distance ${distance}`);
      assert.equal(enemy.slowT || 0, expected > 0 ? G.BALANCE.grenade.slow : 0);
      assert(Number.isFinite(enemy.vx) && Number.isFinite(enemy.vz), "zero distance keeps knockback finite");
    }
  });

  test(`${mode}: walls block damage and slow`, () => {
    const h = make();
    h.level.topH[10 * h.level.N + 12] = 4;
    const enemy = h.spawn(2, origin.x + 3);
    const hp = enemy.hp;
    h.blast();
    assert.equal(enemy.hp, hp);
    assert.equal(enemy.slowT || 0, 0);
  });

  test(`${mode}: the damage upgrade applies to every enemy and boss`, () => {
    const h = make();
    h.upgrade.dmg = 10;
    const enemy = h.spawn(2);
    enemy.hp = 1000;
    const b = boss();
    h.setBoss(b);
    h.blast();
    assert.equal(1000 - enemy.hp, 210);
    assert.equal(3800 - b.hp, 105);
  });

  test(`${mode}: a boss takes one 75 damage hit regardless of overlapping spheres`, () => {
    for (const kind of ["archon", "cassette"]) {
      const h = make();
      const b = boss(kind);
      h.setBoss(b);
      h.blast();
      assert.equal(b.hp, 3725);
      assert.equal(b.slowT, G.BALANCE.grenade.bossSlow);
    }
  });

  test(`${mode}: protected, absent and out of range bosses take no damage`, () => {
    for (const state of ["descend", "dying", "gone", "distant", "rewind"]) {
      const h = make();
      const b = boss(state === "rewind" ? "cassette" : "archon", state);
      if (state === "gone") b.gone = true;
      if (state === "distant") for (const sphere of b.sph) sphere.x += 20;
      if (state === "rewind") { b.state = "fight"; b.phase = "rewind_active"; }
      h.setBoss(b);
      h.blast();
      assert.equal(b.hp, 3800, state);
    }
    make().blast();
  });

  test(`${mode}: fuse expiry detonates once and really kills a nearby enemy`, () => {
    const h = make();
    const grenade = { ...origin, y: 0.09, t: G.BALANCE.grenade.fuse - 0.01, vx: 0, vy: 0, vz: 0, b: 0 };
    const enemy = h.spawn(0);
    h.fly(grenade, 0.02);
    assert.equal(h.state.grens.length, 0);
    assert.equal(enemy.dead, true);
  });

  test(`${mode}: existing corpses receive neither damage nor slow`, () => {
    const h = make();
    const enemy = h.spawn(0);
    enemy.dead = true;
    const hp = enemy.hp;
    h.blast();
    assert.equal(enemy.hp, hp);
    assert.equal(enemy.slowT || 0, 0);
  });
}

test("solo: a grenade on the floor kills a fresh BRUTE nearby", () => {
  const h = solo();
  const enemy = h.spawn(2, origin.x + 1.5);
  h.blast({ ...origin, y: 0.09 });
  assert.equal(enemy.dead, true);
});

test("co-op: five-player HP scaling still leaves a useful blast without one-shotting BRUTEs", () => {
  const h = coop(5);
  const targets = [h.spawn(0), h.spawn(1), h.spawn(2)];
  const bruteHp = targets[2].hp;
  h.blast();
  assert.equal(targets[0].dead, true);
  assert.equal(targets[1].dead, true);
  assert.equal(targets[2].dead, false);
  assert.equal(targets[2].hp, bruteHp - 150);
  assert.equal(targets[2].slowT, G.BALANCE.grenade.slow);
  const event = h.state.ev.find((event) => event.e === "gx");
  assert.deepEqual(event.n, targets.map((enemy) => enemy.id));
  assert.equal(h.player.ev.find((event) => event.e === "hc").k, 2);
  assert(h.state.ev.indexOf(event) < h.state.ev.findIndex((event) => event.e === "ek"), "blast arcs precede deaths");
});

test("co-op: a thrown grenade keeps dealing damage after its owner leaves", () => {
  const h = coop();
  const enemy = h.spawn(2);
  enemy.hp = 1000;
  h.blast({ ...origin, p: 999 });
  assert.equal(enemy.hp, 850);
  assert.equal(enemy.slowT, G.BALANCE.grenade.slow);
  assert.equal(h.player.ev.length, 0, "no hit credit is sent to another player");
});
