const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const G = require("../server/shared.js");
const { Run, newStats, newBody } = require("../server/sim.js");

const files = ["00_config.js", "01_util.js", "03_textures.js", "04_mesh.js", "05_levels.js", "08_player.js", "08a_rockets.js", "08b_inventory.js", "10_enemies.js", "11_boss.js", "11b_cassette.js", "23_items.js"];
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
    coopExplodeFx: noop, addVoxel: noop, spawnSpark: noop, addLight: noop, addPart: noop, addTrauma: noop,
    coinsGet: () => state.coins,
  });
  vm.runInContext(source + "\nthis.api = { EN, P, spawnEnemy, rocketBlastSP, updateRockets };", context);
  const api = context.api;
  return { state, level: state.L, upgrade: context.UPG, player: api.P, enemies: api.EN,
    spawn: (kind, x = origin.x, z = origin.z) => api.spawnEnemy(kind, x, z, false),
    blast: (grenade = origin) => api.rocketBlastSP(grenade),
    setBoss: (boss) => { state.boss = boss; },
    fly: (grenade, dt) => { state.rockets.push(grenade); api.updateRockets(dt); },
  };
}

function coop(players = 2) {
  const team = Array.from({ length: players }, (_, i) => ({ id: i + 1, body: newBody(5, 5, 0), hp: 100,
    spec: false, dead: false, downed: false, conn: true, up: {}, stats: newStats(), coins: 0, ev: [] }));
  const run = Object.assign(Object.create(Run.prototype), {
    room: { list: () => team, byId: (id) => team.find((player) => player.id === id) }, L: level(),
    diff: 1, en: [], eById: new Map(), eid: 1, pool: [], ev: [], picks: [], pkid: 1, grens: [], rockets: [], fbs: [],
    boss: null, tickN: 1, bhT: 0, rush: { m: 0, until: 0, bossAcc: 0 },
  });
  return { state: run, level: run.L, upgrade: team[0].up, player: team[0], enemies: run.en,
    spawn: (kind, x = origin.x, z = origin.z) => run.spawnEnemy(kind, x, z, false),
    blast: (grenade = origin) => run.rocketBlast(grenade),
    setBoss: (boss) => { run.boss = boss; },
    fly: (grenade, dt) => { run.rockets.push(grenade); run.updateRockets(dt); },
  };
}

function boss(kind = "archon", state = "idle") {
  if (kind === "cassette" && state === "idle") state = "fight";
  return { kind, state, phase: "hold_normal", hp: 3800, max: 3800, gone: false, x: origin.x, y: 0, z: origin.z,
    sph: [{ x: origin.x, y: origin.y, z: origin.z, r: 1 },
      { x: origin.x + 1, y: origin.y, z: origin.z, r: 1 }] };
}

test("RPG separates direct and area damage", () => {
  assert.equal(G.WEAPONS[3].dmg, 450);
  assert.equal(G.WEAPONS[3].splashDmg, 270);
  assert.equal(G.WEAPONS[3].name, "RPG");
});

for (const make of [solo, coop]) {
  test(`${make.name}: direct target takes one 450 hit while neighbours take splash`, () => {
    const h = make(), direct = h.spawn(2), neighbour = h.spawn(2);
    direct.hp = neighbour.hp = 2000;
    const g = { ...origin, target: direct };
    h.blast(g);
    assert.equal(2000 - direct.hp, 450);
    assert.equal(2000 - neighbour.hp, G.rocketDamage(h.level, g, neighbour.x, neighbour.y + G.KINDS[2].h * 0.5, neighbour.z, 0.35));
  });
  test(`${make.name}: upgraded direct boss hit applies once across overlapping spheres`, () => {
    const h = make(), b = boss(); h.setBoss(b); h.upgrade.dmg = 10;
    h.blast({ ...origin, target: b });
    assert.equal(3800 - b.hp, 450 * 1.4 * G.WEAPONS[3].bossMul);
  });
  test(`${make.name}: a flying rocket records and damages its direct victim`, () => {
    const h = make(), e = h.spawn(2, 10.5, 8.5); e.hp = 2000; e.state = 1;
    const g = G.rocketNew(10.5, 1, 10.5, 0, 0); g.p = 1; g.id = 1;
    h.fly(g, 0.2);
    assert.equal(g.target, e);
    assert.equal(2000 - e.hp, 450);
    assert.equal(h.state.rockets.length, 0);
  });
}

test("shared splash preserves radius falloff and wall occlusion", () => {
  const L = level(), g = { ...origin };
  for (const distance of [0, 2.25, 4.5, 4.501]) {
    const expected = distance <= 4.5 ? 270 * (1 - distance / 4.5 * 0.7) : 0;
    assert.equal(G.rocketDamage(L, g, g.x + distance, g.y, g.z), expected);
  }
  L.topH[10 * L.N + 12] = 4;
  assert.equal(G.rocketDamage(L, g, g.x + 3, g.y, g.z), 0);
});

test("shared flight selects the nearest live target and clears target on a miss", () => {
  const L = level(), far = { x: 10.5, y: 0, z: 6, hx: 10.5, hy: 2, hz: 6, kind: 2, state: 1 }, near = { ...far, z: 8, hz: 8 };
  const g = G.rocketNew(10.5, 1, 10.5, 0, 0);
  assert.equal(G.rocketStep(g, 0.3, L, [far, near], null), true);
  assert.equal(g.target, near);
  const miss = G.rocketNew(10.5, 1, 10.5, 0, 0); miss.target = near;
  assert.equal(G.rocketStep(miss, 0.01, L, [{ ...near, dead: true }], null), false);
  assert.equal(miss.target, null);
});

for (const make of [solo, coop]) {
  test(`${make.name}: protected and gone bosses reject direct hits`, () => {
    for (const state of ["descend", "dying", "gone", "rewind"]) {
      const h = make(), b = boss(state === "rewind" ? "cassette" : "archon", state);
      if (state === "gone") b.gone = true;
      if (state === "rewind") { b.state = "fight"; b.phase = "rewind_active"; }
      h.setBoss(b); h.blast({ ...origin, target: b });
      assert.equal(b.hp, 3800, state);
    }
  });
  test(`${make.name}: dead enemies are ignored and ownerless rockets still damage`, () => {
    const h = make(), dead = h.spawn(2), live = h.spawn(2);
    dead.dead = true; dead.hp = live.hp = 2000;
    h.blast({ ...origin, p: 999, target: live });
    assert.equal(dead.hp, 2000);
    assert.equal(live.hp, 1550);
  });
}

test("shared flight handles boss and shark direct collisions, and lifetime splash", () => {
  const L = level(), b = boss(); b.sph = [{ x: 10.5, y: 1, z: 8, r: 1 }];
  const shark = { x: 10.5, y: 1, z: 8, dead: false };
  for (const target of [b, shark]) {
    const g = G.rocketNew(10.5, 1, 10.5, 0, 0);
    assert(G.rocketStep(g, 0.2, L, [], target === b ? b : null, target === shark ? [shark] : []));
    assert.equal(g.target, target);
    assert.equal(G.rocketDamage(L, g, target.x, 1, target.z, 1, target), 450);
  }
  const expired = G.rocketNew(10.5, 1, 10.5, 0, 0); expired.t = G.WEAPONS[3].life - 0.01;
  assert(G.rocketStep(expired, 0.02, L, [], null));
  assert.equal(expired.target, null);
  assert.equal(G.rocketDamage(L, expired, expired.x, expired.y, expired.z), 270);
});

test("shared flight never damages a direct target behind a wall", () => {
  const L = level(), b = boss(); b.sph = [{ x: 10.5, y: 1, z: 6, r: 1 }];
  L.topH[8 * L.N + 10] = 4;
  const g = G.rocketNew(10.5, 1, 10.5, 0, 0);
  assert(G.rocketStep(g, 0.3, L, [], b));
  assert.equal(g.target, null);
  assert.equal(G.rocketDamage(L, g, 10.5, 1, 6, 1, b), 0);
});
