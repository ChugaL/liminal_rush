const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function game() {
  const context = vm.createContext({});
  const read = (file) => fs.readFileSync(path.join(__dirname, "..", "src", file), "utf8");
  vm.runInContext(read("00_config.js") + read("00_lang.js") + `
    langSet("ru");
    const S = { real: 10, mode: "play", boss: null }, P = { vx: 0, vz: 0, dead: false };
    const NET = { run: false }, CR = {}, UI = { W: 320, H: 180 }, U_M = 6;
    const PAL = { red: "red", grnL: "green", yel: "yellow", gryD: "gray" };
    const labels = [], rectangles = [], reservations = [];
    const canvas = { fillRect(...args) { rectangles.push(args); } };
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const cassIs = (b) => !!b && b.kind === "cassette";
    function txt(c, text) { labels.push(text); }
    function reserve(...args) { reservations.push(args); }
  ` + read("11c_cassette_feedback.js") + `
    S.boss = { kind: "cassette", state: "fight", attack: "pause_frame", aim: { on: false }, ast: 0 };
    this.api = { S, P, NET, CR, labels, rectangles, reservations, canvas, cassPauseHit, cassPauseStatus, drawCassPauseHud, BALANCE };
  `, context);
  return context.api;
}

test("pause telegraph counts down; active window uses normal and enraged duration", () => {
  const g = game(), b = g.S.boss;
  let f = g.cassPauseStatus(b, g.P, 10);
  assert.equal(f.active, false); assert.equal(f.left, 1.1); assert.equal(f.progress, 1);
  b.ast = 1.1; b.aim.on = true;
  f = g.cassPauseStatus(b, g.P, 10);
  assert(Math.abs(f.left - 1.6) < 1e-9); assert.equal(f.progress, 1);
  b.enraged = true;
  assert.equal(g.cassPauseStatus(b, g.P, 10).left, 2.2);
  b.ast = 9;
  assert.equal(g.cassPauseStatus(b, g.P, 10).left, 0);
});

test("movement preview matches horizontal speed threshold, including diagonal movement", () => {
  const g = game(), b = g.S.boss, status = () => g.cassPauseStatus(b, g.P, 10);
  g.P.vx = 2.2; assert.equal(status().moving, false);
  g.P.vx = 2.201; assert.equal(status().moving, true);
  g.P.vx = -1.6; g.P.vz = -1.6; assert.equal(status().moving, true);
  g.P.vx = 0; g.P.vz = 0; g.P.vy = 20; assert.equal(status().moving, false);
});

test("confirmed damage pulse expires and never implies damage from movement alone", () => {
  const g = game(), b = g.S.boss;
  g.P.vx = 10; assert.equal(g.cassPauseStatus(b, g.P, 10).hit, false);
  g.cassPauseHit(); assert.equal(g.cassPauseStatus(b, g.P, 10).hit, true);
  assert.equal(g.cassPauseStatus(b, g.P, 10.35).hit, false);
  b.gone = true; delete b.pauseHitUntil; g.cassPauseHit(); assert.equal(b.pauseHitUntil, undefined);
  g.S.boss = null; g.cassPauseHit();
});

test("feedback is absent for other attacks, inactive bosses and dead players", () => {
  const g = game(), b = g.S.boss;
  for (const patch of [{ kind: "archon" }, { gone: true }, { state: "dying" }, { attack: "fast_forward" }]) {
    assert.equal(g.cassPauseStatus({ ...b, ...patch }, g.P, 10), null);
  }
  assert.equal(g.cassPauseStatus(null, g.P, 10), null);
  g.P.dead = true; assert.equal(g.cassPauseStatus(b, g.P, 10), null);
});

test("solo and co-op draw telegraph, persistent active state, damage and reserved HUD panel", () => {
  for (const mp of [false, true]) {
    const g = game(); g.NET.run = mp;
    g.drawCassPauseHud(g.canvas); assert(g.labels.includes("ЗАМРИ ЧЕРЕЗ 1.1 С"));
    assert.equal(g.reservations.length, 1);
    g.S.boss.aim.on = true; g.S.boss.ast = 1.1;
    g.drawCassPauseHud(g.canvas); assert(g.labels.includes("СТОИШЬ - БЕЗОПАСНО"));
    g.P.vx = 3; g.drawCassPauseHud(g.canvas); assert(g.labels.includes("ДВИЖЕНИЕ - ОПАСНО"));
    g.cassPauseHit(); g.drawCassPauseHud(g.canvas); assert(g.labels.includes("УРОН ЗА ДВИЖЕНИЕ"));
    assert(g.rectangles.some((r) => r[0] === 0 && r[1] === 0 && r[2] === 320 && r[3] === 2));
  }
});

test("HUD hides during pause and co-op spectator, dead and downed states", () => {
  const g = game(); g.S.mode = "pause"; g.drawCassPauseHud(g.canvas); assert.equal(g.labels.length, 0);
  g.S.mode = "play"; g.NET.run = true;
  for (const key of ["spec", "dead", "downed"]) {
    g.CR[key] = true; g.drawCassPauseHud(g.canvas); assert.equal(g.labels.length, 0); g.CR[key] = false;
  }
});
