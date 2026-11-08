const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { test } = require("node:test");
const G = require("../server/shared");
const { Run } = require("../server/sim");
const read = (name) => fs.readFileSync(path.join(__dirname, "../src", name), "utf8");
const state = () => ({ steps: 64, cyc: { next: 8, waveAt: 3, bossAt: 8 }, shop: { at: 48, end: 112 } });

test("held shop preserves its exact remaining time across ticks and release", () => {
  const s = state();
  assert.equal(G.sceneHold(s, true), true);
  for (const step of [65, 80, 180, 1000]) {
    s.steps = step; G.sceneHoldStep(s);
    assert.equal(s.shop.end - s.steps, 48);
    assert.equal(s.shop.end - s.shop.at, 64);
  }
  G.sceneHold(s, false);
  assert.equal(s.cyc.next * 16 - s.steps, 64);
  assert.equal(s.cyc.waveAt, 3); assert.equal(s.cyc.bossAt, 8);
  s.steps += 10; G.sceneHoldStep(s);
  assert.equal(s.shop.end - s.steps, 38);
});

test("hold/release are idempotent and work without a shop or a cycle", () => {
  assert.equal(G.sceneHold({}, true), false);
  const s = state(); s.shop = null;
  G.sceneHold(s, false); assert.equal(s.cyc.next, 8);
  G.sceneHold(s, true); s.steps += 40; G.sceneHold(s, true);
  s.steps += 24; G.sceneHold(s, false);
  assert.equal(s.cyc.next, 12);
  G.sceneHold(s, false); assert.equal(s.cyc.next, 12);
});

test("entering another shop while held starts an independent frozen timer", () => {
  const s = state(); G.sceneHold(s, true);
  s.shop = { at: 100, end: 200 }; s.steps = 100; G.sceneHoldStep(s);
  s.steps = 300; G.sceneHoldStep(s);
  assert.equal(s.shop.end - s.steps, 100);
});

test("solo updateCycle uses the held shop deadline and resumes expiry after release", () => {
  const S = state(); let exits = 0;
  const source = read("12_game.js");
  const context = vm.createContext({ S, sceneHoldStep: G.sceneHoldStep,
    AUDIO: { prepZone() {}, whoosh() {} }, shopExitSP: () => { exits++; }, STEP_DUR: 0.1 });
  vm.runInContext(source.slice(source.indexOf("function updateCycle("), source.indexOf("function startWave(")), context);
  G.sceneHold(S, true); S.steps = 1000;
  vm.runInContext("updateCycle(1)", context); assert.equal(exits, 0);
  G.sceneHold(S, false); S.steps = S.shop.end;
  vm.runInContext("updateCycle(1)", context); assert.equal(exits, 1);
});

test("server director never schedules shop exit during hold and resumes normally", () => {
  const s = state(), scheduled = [];
  const run = Object.assign(Object.create(Run.prototype), { cyc: s.cyc, shop: s.shop,
    pend: null, nextTheme: () => 1, schedZone: (...args) => scheduled.push(args) });
  Object.defineProperty(run, "steps", { value: 64, writable: true });
  G.sceneHold(run, true); run.steps = 1000; run.updateDirector();
  assert.deepEqual(scheduled, []);
  G.sceneHold(run, false); run.steps = run.shop.end; run.updateDirector();
  assert.deepEqual(scheduled, [[1, run.shop.end, "shopx"]]);
});

test("holding a shop cancels an already announced exit and frees the client preview", () => {
  const events = [], run = state(); run.pend = { kind: "shopx", sent: true }; run.bc = (e) => events.push(e);
  const serverSource = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  const serverContext = vm.createContext({ G, run });
  vm.runInContext(serverSource.slice(serverSource.indexOf("function debugCmd("), serverSource.indexOf("// ---------------- main loop")) + '\ndebugCmd({}, run, {}, {cmd:"hold", on:true});', serverContext);
  assert.equal(run.pend, null); assert.equal(events[0].e, "zh");
  const level = {}, freed = [], CR = { pend: { k: "shopx" }, nextL: level };
  const clientContext = vm.createContext({ NET: { id: 1 }, CR, freeLevel: (L) => freed.push(L) });
  const clientSource = read("15_coop.js"), start = clientSource.indexOf("function coopEvent(");
  const end = clientSource.indexOf("function coopMusic(", start);
  vm.runInContext(clientSource.slice(start, end) + '\ncoopEvent({e:"zh"},0);', clientContext);
  assert.equal(CR.pend, null); assert.equal(CR.nextL, null); assert.deepEqual(freed, [level]);
});

function boss() {
  return { kind: "archon", state: "summon", st: 0.8, t: 3, hp: 100, max: 100,
    x: 28, z: 28, y: 1, yaw: 0, ang: 0, headPitch: 0, headYaw: 0,
    charge: 0, jaw: 0, armL: 0, armR: 0, flash: 0 };
}

for (const noSpawn of [true, false]) {
  test(`solo Archon summon respects noSpawn=${noSpawn}`, () => {
    const spawned = [], S = { boss: boss(), L: { ti: 7, free: () => true }, noSpawn };
    const context = vm.createContext({ S, P: { x: 28, y: 0, z: 40 }, EN: [],
      BALANCE: G.BALANCE, TAU: Math.PI * 2, clamp: G.clamp, rand: (a, b) => (a + b) / 2,
      poseBoss() {}, spawnEnemy: (...args) => spawned.push(args), lerp: G.lerp,
      m4: { create: () => [] }, addPart() {} });
    vm.runInContext(read("11_boss.js") + "\nposeBoss = () => {}; updateBoss(0);", context);
    assert.equal(spawned.length, noSpawn ? 0 : 5);
    assert.equal(S.boss.summoned, true);
  });
  test(`co-op Archon summon respects noSpawn=${noSpawn}`, () => {
    const spawned = [], run = Object.assign(Object.create(Run.prototype), {
      boss: boss(), noSpawn, room: { list: () => [], byId: () => null }, ev: [],
      L: { ti: 7, free: () => true }, spawnEnemy: (...args) => spawned.push(args),
    });
    // Geometry is irrelevant to the summoning branch.
    const pose = G.poseBoss; G.poseBoss = () => {};
    try { run.updateBoss(0); } finally { G.poseBoss = pose; }
    assert.equal(spawned.length, noSpawn ? 0 : 5);
  });
}

test("cassette rewind cannot resurrect enemies with SPAWN OFF", () => {
  const context = vm.createContext({ P: { dead: false }, S: { noSpawn: true }, spawned: [],
    spawnEnemy: (...args) => { context.spawned.push(args); return { rid: 0 }; } });
  const source = read("11b_cassette.js");
  vm.runInContext(source.slice(source.indexOf("const _cassPL"), source.indexOf("// solo: the tape")) + "\nthis.hooks = CASS_HK;", context);
  assert.equal(context.hooks.spawnE(0, 1, 2), null); assert.equal(context.spawned.length, 0);
  context.S.noSpawn = false;
  assert.deepEqual(context.hooks.spawnE(0, 1, 2), { rid: 0 });
  assert.equal(context.spawned.length, 1);
});
