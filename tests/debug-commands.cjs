// Contract between the grouped debug menu (client) and the authoritative server debug commands.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const G = require("../server/shared");
const { Run } = require("../server/sim");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const serverSrc = read("server.js");
const debugSrc = serverSrc.slice(serverSrc.indexOf("function debugCmd("), serverSrc.indexOf("// ---------------- main loop"));
const serverCmds = new Set([...debugSrc.matchAll(/case "(\w+)"/g)].map((m) => m[1]));

function menu() {
  const ctx = vm.createContext({ SCREENS: {}, S: { ti: 0, boss: null }, NET: { dbgState: null }, TAPE: { force: false }, DEBUG_MENU: null });
  vm.runInContext(read("src/25_debug.js") + "\n;globalThis.out = { DEBUG_COMMANDS, DEBUG_GROUPS, DEBUG_KIT };", ctx);
  return ctx.out;
}

function serverDebug() {
  const ctx = vm.createContext({ G, fin: (v, a, b) => Number.isFinite(v) && v >= a && v <= b });
  vm.runInContext(debugSrc + "\n;globalThis.debugCmd = debugCmd;", ctx);
  return ctx.debugCmd;
}

const runStub = (extra = {}) => Object.assign({
  cyc: { count: 0, waveAt: 3, bossAt: 8, next: 20 }, steps: 100, shopIn: 0, en: [],
  bar: () => 6, ensureLead() { this.led = (this.led || 0) + 1; }, schedZone(ti) { this.zoned = ti; },
}, extra);

test("every menu command has a unique id, a known group, a short label and a way to run", () => {
  const { DEBUG_COMMANDS, DEBUG_GROUPS } = menu();
  const groups = DEBUG_GROUPS.map((g) => g.id);
  assert.deepEqual(JSON.parse(JSON.stringify(groups)), ["diag", "level", "player", "enemy", "boss", "render", "sound", "net"]);
  assert.equal(new Set(DEBUG_COMMANDS.map((d) => d.id)).size, DEBUG_COMMANDS.length, "duplicate ids");
  for (const g of groups) assert(DEBUG_COMMANDS.some((d) => d.group === g), "empty group " + g);
  for (const d of DEBUG_COMMANDS) {
    assert(groups.includes(d.group), d.id);
    assert(d.label.length > 0 && d.label.length <= 16, "label too long: " + d.label);
    assert.equal(d.label, d.label.toUpperCase(), d.id);
    if (!d.coop) assert.equal(typeof d.solo, "function", "solo command without a solo operation: " + d.id);
    else assert(d.cmd || d.packets || d.solo, d.id);
    if (d.on) assert.equal(typeof d.on, "function", d.id);
  }
  for (const g of DEBUG_GROUPS) assert(g.label.length <= 7, "tab label too long: " + g.label);
});

test("no two buttons send the same server command", () => {
  const { DEBUG_COMMANDS } = menu();
  const seen = new Set();
  for (const d of DEBUG_COMMANDS.filter((x) => x.cmd && typeof x.args !== "function")) {
    const key = d.cmd + JSON.stringify(d.args || {});
    assert(!seen.has(key), "duplicate command: " + d.id);
    seen.add(key);
  }
});

test("every co-op packet maps to a server debug command", () => {
  const { DEBUG_COMMANDS, DEBUG_KIT } = menu();
  for (const d of DEBUG_COMMANDS) {
    if (d.cmd) assert(serverCmds.has(d.cmd), `${d.id}: server has no "${d.cmd}"`);
    if (d.packets) for (const m of d.packets()) assert(serverCmds.has(m.cmd), d.id + " -> " + m.cmd);
    const args = typeof d.args === "function" ? d.args() : d.args;
    if (args) assert(!("t" in args) && !("cmd" in args), d.id + ": argument collides with the packet envelope");
  }
  assert(serverCmds.has("state"), "the menu asks for toggle state when it opens");
  for (const k of DEBUG_KIT) assert.equal(G.wGive(G.newWeapons(), k), true, "server cannot give " + k);
  assert.match(serverSrc, /t: "dbgs"/, "server answers with toggle state");
  assert.match(read("src/14_net.js"), /case "dbgs":/, "client stores toggle state");
});

test("server scene commands never stack on a pending change, wave, boss, shop, results or defeat", () => {
  const debugCmd = serverDebug(), p = {};
  for (const busy of [{ pend: { kind: "shift" } }, { wave: { phase: 1 } }, { bseq: {} }, { results: {} }, { shop: { end: 900 } }, { defeat: {} }]) {
    const name = Object.keys(busy)[0];
    for (const m of [{ cmd: "zone", ti: 2 }, { cmd: "wave" }, { cmd: "boss", kind: "cassette" }, { cmd: "shop", now: 1 }]) {
      const run = runStub(busy);
      debugCmd({ arr: [p] }, run, p, m);
      assert.equal(run.zoned, undefined, name + " " + m.cmd);
      assert.equal(run.cyc.next, 20, name + " " + m.cmd);
      assert.equal(run.cyc.count, 0, name + " " + m.cmd);
      assert.equal(run.bossForce, undefined, name + " " + m.cmd);
    }
  }
  const zone = runStub(); debugCmd({ arr: [p] }, zone, p, { cmd: "zone", ti: 2 }); assert.equal(zone.zoned, 2);
  const wave = runStub(); debugCmd({ arr: [p] }, wave, p, { cmd: "wave" }); assert.deepEqual([wave.cyc.count, wave.cyc.next], [2, 7]);
  const boss = runStub(); debugCmd({ arr: [p] }, boss, p, { cmd: "boss", kind: "cassette" });
  assert.deepEqual([boss.bossForce, boss.cyc.count, boss.cyc.next], ["cassette", 7, 7]);
  const shop = runStub(); debugCmd({ arr: [p] }, shop, p, { cmd: "shop", now: 1 }); assert.deepEqual([shop.shopIn, shop.cyc.next], [1, 7]);
});

test("server toggles and bleed use their own arguments", () => {
  const debugCmd = serverDebug(), a = {}, b = { downed: true, bleed: 30 }, room = { arr: [a, b], byId: (id) => (id === 2 ? b : null) };
  const run = runStub();
  debugCmd(room, run, a, { cmd: "godall", on: true });
  assert.equal(a.god && b.god, true);
  debugCmd(room, run, a, { cmd: "nospawn", on: true }); assert.equal(run.noSpawn, true);
  debugCmd(room, run, a, { cmd: "tapeforce", on: false }); assert.equal(run.tapeForce, false);
  debugCmd(room, run, a, { t: "dbg", cmd: "bleed", p: 2, s: 0.5 }); assert.equal(b.bleed, 0.5);
  debugCmd(room, run, a, { t: "dbg", cmd: "bleed", p: 2 }); assert.equal(b.bleed, 0.2);
  debugCmd(room, run, a, { t: "dbg", cmd: "state" });
  assert.equal(run.zoned, undefined);
  // a spectator / dead player has no body: body-relative commands are ignored instead of throwing in the handler
  for (const cmd of ["spawn", "tape", "tp", "hurt"]) assert.doesNotThrow(() => debugCmd(room, run, {}, { cmd, n: 3, x: 5, z: 5 }), cmd);
  assert.equal(run.en.length, 0);
});

test("server skip ends the current scene at the next safe boundary", () => {
  const lead = 100 + G.NETCFG.countdownSteps + 1;
  const mk = ({ steps = 100, ...extra } = {}) => Object.assign(Object.defineProperty(Object.create(Run.prototype), "steps", { value: steps }), { cyc: { next: 20 }, ensureLead() {} }, extra);
  for (const blocked of [{ pend: {} }, { bseq: {} }, { results: {} }, { defeat: {} }]) assert.equal(mk(blocked).dbgSkip(), false, JSON.stringify(blocked));
  { const r = mk({ steps: -5 }); assert.equal(r.dbgSkip(), true, "start countdown"); assert.equal(r.cyc.next, 0, "countdown skip schedules the change on bar 0"); } // tests/shop.mjs skips right after the start
  const shop = mk({ shop: { end: 900 } });
  assert.equal(shop.dbgSkip(), true); assert.equal(shop.shop.end, lead + 1);
  const held = mk({ shop: { end: 900 }, cyc: { next: 20, hold: {} } });
  assert.equal(held.dbgSkip(), false); assert.equal(held.shop.end, 900);
  assert.equal(mk({ wave: { phase: 0, end: 900 } }).dbgSkip(), false, "flood cannot be cut");
  assert.equal(mk({ wave: { phase: 1, end: 900, sched: true } }).dbgSkip(), false, "surface already scheduled");
  const wave = mk({ wave: { phase: 1, end: 900 } });
  assert.equal(wave.dbgSkip(), true); assert.equal(wave.wave.end, Math.ceil(lead / 16) * 16);
  assert.equal(mk({ cyc: { next: 20, hold: {} } }).dbgSkip(), false);
  const idle = mk();
  assert.equal(idle.dbgSkip(), true); assert.equal(idle.cyc.next, idle.bar() + 1);
});
