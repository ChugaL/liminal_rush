const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Run, newBody, newStats, now } = require("../server/sim");
const G = require("../server/shared");

function fixture(states = [{}], pickup = {}) {
  const players = states.map((state, i) => ({
    id: i + 1, body: newBody(10, 10, 0), spec: false, dead: false,
    downed: true, hp: 0, bleed: 15, inv: 0, rvBy: 0, rvT: 0,
    revive: null, stats: newStats(), ev: [], up: {}, ...state,
  }));
  const kit = { id: 1, x: 10, y: 0.6, z: 10, t0: now() - 500, taken: new Set(), ...pickup };
  const run = Object.assign(Object.create(Run.prototype), {
    room: { list: () => players }, picks: [kit], ev: [],
    rush: { m: 0, until: 0 },
  });
  return { run, players, kit };
}

test("downed player gets up with medkit health and existing revive protection", () => {
  const { run, players: [player], kit } = fixture([{ rvBy: 2, rvT: 0.25 }]);
  run.updatePicks();
  assert.equal(player.downed, false);
  assert.equal(player.hp, G.BALANCE.medkit.heal);
  assert.equal(player.inv, G.BALANCE.reviveInvuln);
  assert.equal(player.bleed, 0);
  assert.equal(player.rvBy, 0);
  assert.equal(player.rvT, 0);
  assert.equal(player.revive, null);
  assert.equal(player.stats.revives, 0);
  assert.equal(run.rush.m, 0);
  assert.deepEqual(run.ev, [{ e: "rv", p: player.id, by: player.id }]);
  assert.deepEqual(player.ev, [{ e: "pkt", i: kit.id }]);
  assert.equal(kit.taken.has(player.id), true);
  run.updatePicks();
  assert.equal(player.hp, G.BALANCE.medkit.heal);
  assert.equal(player.ev.length, 1);
});

test("medkit recovery clears every teammate hold without granting revive credit", () => {
  const { run, players } = fixture([
    { revive: { tid: 4, t: 1 }, rvBy: 2, rvT: 0.25 },
    { downed: false, hp: 100, revive: { tid: 1, t: 1.9 } },
    { downed: false, hp: 100, revive: { tid: 1, t: 0.5 } },
    { downed: false, hp: 100, revive: { tid: 5, t: 0.5 } },
  ]);
  run.updatePicks();
  for (const player of players.slice(0, 3)) {
    assert.equal(player.revive, null);
    assert.equal(player.stats.revives, 0);
  }
  assert.deepEqual(players[3].revive, { tid: 5, t: 0.5 });
  assert.equal(run.rush.m, 0);
});

test("alive teammate revive retains health, stats and RUSH reward", () => {
  const { run, players: [target, reviver] } = fixture([
    { rvBy: 2, rvT: 0.25 },
    { downed: false, hp: 100, revive: { tid: 1, t: 2 } },
  ]);
  run.doRevive(target, reviver);
  assert.equal(target.hp, 100 * G.BALANCE.reviveHp);
  assert.equal(target.downed, false);
  assert.equal(target.bleed, 0);
  assert.equal(target.rvT, 0);
  assert.equal(reviver.revive, null);
  assert.equal(reviver.stats.revives, 1);
  assert.equal(run.rush.m, G.BALANCE.rush.revive);
  assert.deepEqual(run.ev, [{ e: "rv", p: target.id, by: reviver.id }]);
});

test("dead, spectator, missing body, distant and already collected players cannot take medkits", () => {
  const states = [
    { dead: true }, { spec: true }, { body: null },
    { body: newBody(11.3, 10, 0) },
    { body: newBody(10, 11.3, 0) },
    { body: { ...newBody(10, 10, 0), y: 4 } },
  ];
  for (const state of states) {
    const { run, players: [player], kit } = fixture([state]);
    run.updatePicks();
    assert.equal(player.downed, true);
    assert.equal(player.hp, 0);
    assert.equal(kit.taken.size, 0);
    assert.deepEqual(player.ev, []);
    assert.deepEqual(run.ev, []);
  }
  const { run, players: [player] } = fixture([{}], { taken: new Set([1]) });
  run.updatePicks();
  assert.equal(player.downed, true);
  assert.equal(player.hp, 0);
});

test("pickup spawn delay and expiration still prevent recovery", () => {
  for (const age of [0, G.BALANCE.medkit.life * 1000 + 100]) {
    const { run, players: [player] } = fixture([{}], { t0: now() - age });
    run.updatePicks();
    assert.equal(player.downed, true);
    assert.equal(player.hp, 0);
    assert.equal(player.ev.length, 0);
    assert.equal(run.picks.length, age ? 0 : 1);
    assert.deepEqual(run.ev, age ? [{ e: "pkx", i: 1 }] : []);
  }
});

test("personal pickups heal each injured player independently and leave full health untouched", () => {
  const { run, players, kit } = fixture([
    {}, { downed: false, hp: 95 }, { downed: false, hp: 100 },
    { downed: false, hp: 40 },
  ]);
  run.updatePicks();
  assert.deepEqual(players.map((p) => p.hp), [G.BALANCE.medkit.heal, 100, 100, 40 + G.BALANCE.medkit.heal]);
  assert.deepEqual([...kit.taken], [1, 2, 4]);
  assert.equal(run.picks.length, 1);
  assert.equal(run.ev.length, 1);
  assert.equal(players[2].ev.length, 0);
});

test("medkit upgrades apply equally to standing healing and downed recovery", () => {
  const up = { med: 2 };
  const { run, players } = fixture([{ up }, { up, downed: false, hp: 30 }]);
  run.updatePicks();
  const heal = G.BALANCE.medkit.heal * G.upMul(up, "med");
  assert.ok(heal > G.BALANCE.medkit.heal);
  assert.equal(players[0].hp, heal);
  assert.equal(players[1].hp, 30 + heal);
});
