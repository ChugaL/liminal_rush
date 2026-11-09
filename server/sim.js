// Authoritative co-op run simulation: director (zones/SHIFT/wave/boss sequence), players (commands,
// DOWNED/revive), enemies (spawn, aggro, AI), BONE ARCHON, projectiles, pickups, RUSH, snapshots.
"use strict";
const { performance } = require("perf_hooks");
const G = require("./shared");
const { NETCFG, BALANCE, STEP_DUR, IB, KINDS, WEAPONS, ENEMY_CAP, TAU, clamp, lerp } = G;
const STEP_MS = STEP_DUR * 1000, TICK_DT = 1 / NETCFG.tickHz, CMD_DT = 1 / NETCFG.cmdHz, HIST = 12;
const now = () => performance.now();
const rand = (a = 0, b = 1) => a + (b - a) * Math.random();
const randi = (a, b) => Math.floor(a + (b - a + 1) * Math.random());
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const cm = (v) => Math.round(v * 100), r4 = (v) => Math.round(v * 1e4) / 1e4, mr = (v) => Math.round(v * 1000);
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const BSTATES = ["descend", "idle", "laser", "volley", "summon", "slam", "dying", "fight"]; // "fight" = КАССЕТНИК (its FSM is in boss.phase)
const ZLABEL = { shift: 1, flood: 2, surface: 3, boss: 1, storm: 4, shop: 6, shopx: 7 }; // client ZLBL indexes (6 = next change is LEVEL SHOP)
const DIRS = new Float32Array(64);

function newBody(x, z, yaw) { return { x, y: 0, z, vx: 0, vy: 0, vz: 0, yaw: yaw || 0, pitch: 0, ground: true, coyote: 0, jbuf: 0, slideT: 0, slideCd: 0, sbuf: 0, airT: 0, swim: 0, sliding: false }; }
const newWeapons = G.newWeapons; // pistol (+ LEVEL SHOP shotgun and item slots: rail, grenades, water, vest, take), same as the client
function newStats() { return { kills: 0, assists: 0, bossDmg: 0, revives: 0, downs: 0, score: 0, combo: 0, comboT: 0, maxCombo: 0, shots: 0, hits: 0 }; }

class Run {
  constructor(room) {
    this.room = room; this.t0 = now() + NETCFG.startDelay * 1000; this.loop = 0; this.time = 0; this.tickN = 0;
    this.en = []; this.eById = new Map(); this.eid = 1; this.pool = [];
    this.picks = []; this.pkid = 1; this.fbs = []; this.fbid = 1; this.rings = []; this.ringId = 1;
    this.boss = null; this.wave = null; this.bseq = null; this.pend = null; this.results = null; this.defeat = null;
    this.rush = { m: 0, until: 0, bossAcc: 0 }; this.ev = []; this.spawnCd = 1.5; this.diff = 1; this.noSpawn = false;
    this.histT = new Float64Array(HIST); this.histI = 0; this.ff = new Map(); this.ffT = 0; this.scT = 0; this.hist = [];
    this.salt = (Math.random() * 1e9) | 0; this.bhT = 0; this.ended = false; this.snapN = 0;
    this.tape = null; this.tapeId = 1; this.tapeAt = 0; this.frz = 0; this.tapeForce = false;
    this.grens = []; this.grid = 1; this.rockets = []; this.rocketId = 1;
    // LEVEL SHOP: zone changes left until the next shop (the cadence runs through loops; a wipe = a new run resets it), active shop window
    this.shopIn = BALANCE.shop.first; this.shop = null; this.shops = 0; this.offers = null;
    this.startLoop(true);
  }
  get steps() { return (now() - this.t0) / STEP_MS; }
  bar(st) { return Math.floor((st === undefined ? this.steps : st) / 16); }
  bc(e) { this.ev.push(e); }
  personal(p, e) { p.ev.push(e); }
  players() { return this.room.list(); }
  inRun(p) { return !p.spec; }
  alive(p) { return !p.spec && !p.dead && !p.downed; }
  targetable(p) { return this.alive(p) && p.conn; }
  teamSize() { let n = 0; for (const p of this.players()) if (!p.spec) n++; return Math.max(1, n); }
  scale() { return G.coopScale(this.teamSize()); }
  rushOn() { return now() < this.rush.until; }
  // ---------- run / loop lifecycle ----------
  startLoop(first) {
    const c = this.cyc = { next: 0, count: 0, waveAt: first ? randi(3, 4) : randi(2, 3), bossAt: 8 };
    for (const e of this.en) this.freeEnemy(e); this.en.length = 0; this.eById.clear();
    this.picks.length = 0; this.fbs.length = 0; this.rings.length = 0; this.boss = null; this.wave = null; this.bseq = null; this.pend = null; this.results = null; this.defeat = null;
    this.rush.m = 0; this.rush.until = 0;
    const st = Math.max(0, this.steps); c.next = this.bar(st) + 6;
    const ps = this.players(), keeps = [];
    ps.forEach((p, i) => { if (first || true) p.spec = false; const a = (i / Math.max(1, ps.length)) * TAU, x = 28 + Math.cos(a) * 1.4, z = 28 + Math.sin(a) * 1.4; keeps.push({ x, z }); this.spawnPlayer(p, x, z, 100, a); });
    const seed = (Math.random() * 1e9) | 0 || 1;
    this.setZone(0, seed, keeps.length ? keeps : [{ x: 28, z: 28 }]);
    for (const p of ps) relocBody(this, p);
    this.spawnCd = 1.5; for (let i = 0; i < 6; i++) this.spawnRandomEnemy();
    this.frz = 0; this.tapeSched(0);
    this.grens.length = 0; this.rockets.length = 0; this.shop = null;
  }
  spawnPlayer(p, x, z, hp, yaw) {
    p.body = newBody(x, z, yaw !== undefined ? yaw : Math.random() * TAU); if (!p.w) p.w = newWeapons(); else { p.w.mags[0] = WEAPONS[0].mag; p.w.rel = 0; p.w.next = -1; p.w.sw = 0; }
    p.w.chg = 0;
    p.hp = hp; p.regenT = 0; p.inv = BALANCE.spawnInvuln; p.downed = false; p.dead = false; p.bleed = 0; p.revive = null; p.rvBy = 0; p.rvT = 0; p.tp = (p.tp || 0) + 1; p.spec = false;
    if (!p.stats) p.stats = newStats(); p.stats.combo = 0; p.q.length = 0; p.budget = 0;
  }
  setZone(ti, seed, keeps, L, open) {
    this.L = L || G.buildGrid(ti, { seed, keeps, storm: ti === 7, open }); this.ti = ti; this.zone = { ti, seed, keeps: keeps.map((k) => [r2(k.x), r2(k.z)]), h: G.gridHash(this.L), o: open ? 1 : 0 };
    this.hist.push(ti); if (this.hist.length > 6) this.hist.shift(); this.ff.clear(); this.ffT = 0;
    this.rockets.length = 0;
    this.tapeClear();
  }
  nextTheme() { const c = [0, 1, 2, 3, 4, 5].filter((t) => t !== this.ti && t !== this.hist[this.hist.length - 2]); return pick(c); }
  // ---------- director (port of updateCycle / waves / boss sequence, scheduled ahead for sync) ----------
  schedZone(ti, at, kind, seed) { this.pend = { ti, at, kind, seed: seed || ((Math.random() * 1e9) | 0) || 7, sent: false }; this.bc({ e: "zc", ti, at, k: kind }); }
  sendZone(pz) {
    const lead = NETCFG.keepLeadSteps * STEP_DUR, keeps = [];
    for (const p of this.players()) if (!p.spec && !p.dead && p.body) keeps.push({ x: clamp(p.body.x + p.body.vx * lead, 2.5, G.LEVEL_N - 2.5), z: clamp(p.body.z + p.body.vz * lead, 2.5, G.LEVEL_N - 2.5) });
    if (!keeps.length) keeps.push({ x: 28, z: 28 });
    const ks = keeps.slice(0, NETCFG.maxPlayers).map((k) => ({ x: r2(k.x), z: r2(k.z) })), open = pz.kind === "tape"; // tape: КАССЕТНИК world, open sky, boss orbit kept clear
    if (open) for (const k of G.CASS_KEEPS) ks.push({ x: k.x, z: k.z });
    pz.keeps = ks; pz.L = G.buildGrid(pz.ti, { seed: pz.seed, keeps: ks, storm: pz.ti === 7, open }); pz.h = G.gridHash(pz.L); pz.sent = true;
    this.bc({ e: "zn", ti: pz.ti, seed: pz.seed, keeps: ks.map((k) => [k.x, k.z]), at: pz.at, k: pz.kind, h: pz.h, o: open ? 1 : 0 });
  }
  applyZone(pz) {
    if (!pz.sent) this.sendZone(pz);
    const done = this.players().filter((p) => !p.spec && !p.dead && p.body); // zone survived -> coins (before the respawns below)
    this.setZone(pz.ti, pz.seed, pz.keeps, pz.L, pz.kind === "tape"); const L = this.L;
    if (pz.kind === "shift" || pz.kind === "flood" || pz.kind === "surface" || pz.kind === "boss" || pz.kind === "shop") { for (const p of done) this.coin(p, BALANCE.coins.zone, "z");
      for (const p of this.players()) if (p.w && G.sodaZone(p.w)) this.personal(p, { e: "it", k: "sx", p: p.id }); } // ГАЗВОДА: one survived zone
    if (pz.kind === "shop") return this.enterShop(pz);
    for (const p of this.players()) {
      if (p.spec || p.dead) { if (pz.kind !== "tape") this.respawnNear(p, p.spec ? 100 : BALANCE.respawnHp); continue; } // a tape world is not a free revive
      if (relocBody(this, p)) p.tp++;
    }
    this.relocateEnemies(); this.picks = this.picks.filter((k) => G.cellH(L, Math.floor(k.x), Math.floor(k.z)) < 0.5);
    this.fbs.length = 0; this.rings.length = 0; if (pz.kind === "tape") G.rwReset(this.rwH); // rewind never crosses into the previous map
    this.bc({ e: "zs", ti: pz.ti, at: pz.at, k: pz.kind });
    const st = pz.at, c = this.cyc;
    if (pz.kind === "flood" && this.wave) { this.wave.phase = 1; this.wave.end = (this.bar(st) + 6) * 16; this.wave.sched = false; }
    else if (pz.kind === "surface") { this.wave = null; c.next = this.bar(st) + pick([6, 8]); }
    else if (pz.kind === "shift") { c.next = this.bar(st) + pick([6, 8]); }
    else if (pz.kind === "shopx") { this.shop = null; c.next = this.bar(st) + pick([6, 8]); }
    else if (pz.kind === "boss" && this.bseq) { this.bseq.phase = 0; this.bc({ e: "bq", warnAt: this.bseq.warnAt, at: this.bseq.at }); }
    else if (pz.kind === "storm" && this.bseq) { this.spawnBoss(); this.bseq.phase = 1; }
    if (pz.kind === "shift" || pz.kind === "surface" || pz.kind === "shopx") this.tapeSched(pz.ti);
  }
  // ---------- LEVEL SHOP (safe boundary: no enemies, projectiles, pickups, cassette; everybody alive, standing in one row) ----------
  enterShop(pz) {
    for (const e of this.en.slice()) this.removeEnemy(e, true);
    for (const k of this.picks) this.bc({ e: "pkx", i: k.id }); this.picks.length = 0;
    this.fbs.length = 0; this.rings.length = 0; this.grens.length = 0; this.rockets.length = 0; this.frz = 0; this.tapeClear();
    const ps = this.players(), n = ps.length;
    ps.forEach((p, i) => {
      const sp = G.shopSpawnPos(i, n), back = p.spec || p.dead || p.downed, hp = p.spec ? 100 : p.dead || p.downed ? Math.max(BALANCE.respawnHp, 35) : p.hp;
      for (const q of ps) if (q.revive && q.revive.tid === p.id) q.revive = null;
      this.spawnPlayer(p, sp.x, sp.z, hp, 0); p.inv = Math.max(p.inv, 1); if (p.w) p.w.tokV = 0; if (back) this.bc({ e: "rsp", p: p.id });
    });
    // per-visit offers: the soda syrup and the УЦЕНКА counter, never the same as on the previous visit
    const of = this.offers || (this.offers = { sy: -1, ds: -1 }); of.sy = G.offerPick(of.sy, BALANCE.items.soda.syrups.length, Math.random()); of.ds = G.offerPick(of.ds, BALANCE.shopSlots.length, Math.random());
    this.shops++; this.shop = { at: pz.at, end: pz.at + BALANCE.shop.steps, n: this.shops, sy: of.sy, ds: of.ds };
    this.bc({ e: "zs", ti: pz.ti, at: pz.at, k: pz.kind, sp: [this.shop.at, this.shop.end], n: this.shops, sy: of.sy, ds: of.ds });
  }
  shopOn() { return !!(this.shop && this.ti === G.SHOP_TI); }
  // purchase {t:"buy", s:slot}: shop open, buyer alive and at the counter, enough coins, below the cap -> personal reply + broadcast
  buy(p, slot) {
    const k = G.shopSlotKey(slot), I = k ? BALANCE.items[k] : null, reply = (ok, why) => { this.personal(p, { e: "buy", ok: ok ? 1 : 0, k: k || "", s: slot | 0, why: why || "", c: p.coins | 0 }); return ok; };
    if (!I || !Number.isInteger(slot)) return reply(false, "item");
    if (!this.shopOn() || this.steps >= this.shop.end || this.pend) return reply(false, "closed");
    if (!this.alive(p) || !p.body || !p.w) return reply(false, "dead");
    const c = k === "soda" ? this.L.vend : this.L.shop && this.L.shop.find((q) => q.i === slot); if (!c) return reply(false, "item");
    const B = k === "soda" ? G.SODA_BOX : G.SHOP_BOX, b = p.body, dx = Math.max(0, Math.abs(b.x - c.x) - B.hx), dz = Math.max(0, Math.abs(b.z - c.z) - B.hz);
    if (Math.hypot(dx, dz) > BALANCE.shop.useDist + 0.8) return reply(false, "far");
    if (G.wFull(p.w, k)) return reply(false, k === "soda" ? "drunk" : k === "token" ? "once" : "cap");
    const price = G.shopPrice(k, this.shop.ds); if ((p.coins | 0) < price) return reply(false, "coins");
    if (!G.wGive(p.w, k, this.shop.sy)) return reply(false, "cap");
    p.coins = G.coinClean((p.coins | 0) - price); reply(true); this.bc({ e: "bt", p: p.id, s: slot }); return true;
  }
  // [E] on the cassette {t:"use", k:"tape", i}: alive, same cassette, close enough (no auto pickup since v1.4)
  useTape(p, id) {
    const tp = this.tape, B = BALANCE.tape; if (!tp || tp.id !== id || !this.alive(p) || !p.body) return false;
    const b = p.body; if (Math.hypot(b.x - tp.x, b.z - tp.z) > BALANCE.shop.useDist + 0.8 || Math.abs(b.y - tp.y) > 2.2) return false;
    this.tape = null; this.frz = now() + B.freeze * 1000; p.stats.score += B.score; this.coin(p, BALANCE.coins.tape, "t");
    this.bc({ e: "tg", i: tp.id, p: p.id, u: Math.round(this.frz) }); return true;
  }
  // what the next regular change will be (same rule as the solo soloNextKind)
  nextKind() { const c = this.cyc, n = c.count + 1; return n >= c.bossAt ? "boss" : n >= c.waveAt ? "flood" : this.shopIn <= 1 ? "shop" : "shift"; }
  // ---------- LOST TAPE: a cassette sometimes appears in a regular zone; grabbing it freezes regular enemies ----------
  tapeSched(ti) {
    this.tapeAt = 0; if (ti > 5 || this.wave || this.bseq || this.boss) return; const B = BALANCE.tape;
    if (this.tapeForce || Math.random() < B.chance) this.tapeAt = Math.max(now(), this.t0) + rand(B.delay[0], B.delay[1]) * 1000;
  }
  tapeClear() { if (this.tape) this.bc({ e: "tx", i: this.tape.id }); this.tape = null; this.tapeAt = 0; }
  tapePut(x, y, z) { this.tape = { id: this.tapeId++, x, y, z }; this.bc({ e: "tp", i: this.tape.id, x: cm(x), y: cm(y), z: cm(z) }); }
  tapeSpawn() {
    const B = BALANCE.tape, L = this.L, n = L.N, al = this.players().filter((p) => this.targetable(p) && this.ff.get(p.id)); if (!al.length) return false;
    const F = this.ff.get(pick(al).id);
    for (let k = 0; k < 400; k++) {
      const x = randi(1, n - 2), z = randi(1, n - 2), i = z * n + x, d = F[i] / 2;
      if (F[i] < 0 || d < B.minDist || d > B.maxDist || L.topH[i] > 0.45) continue;
      this.tapePut(x + 0.5, L.topH[i], z + 0.5); return true;
    }
    return false;
  }
  updateTape() {
    const B = BALANCE.tape, t = now();
    if (!this.tape && this.tapeAt && t >= this.tapeAt) { if (this.wave || this.bseq || this.boss || this.pend || this.ti > 5) this.tapeAt = 0; else if (!this.tapeSpawn()) this.tapeAt = t + 300; else this.tapeAt = 0; }
    // v1.4: no auto pickup - a player has to look at the cassette and press E (useTape)
  }
  frozen() { return now() < this.frz; }
  respawnNear(p, hp) {
    const mates = this.players().filter((q) => q !== p && this.alive(q) && q.body); const m = mates.length ? pick(mates) : null;
    let x = 28, z = 28; if (m) { const a = Math.random() * TAU; x = m.body.x + Math.cos(a) * 1.2; z = m.body.z + Math.sin(a) * 1.2; }
    this.spawnPlayer(p, x, z, hp); relocBody(this, p); this.bc({ e: "rsp", p: p.id });
  }
  updateDirector() {
    const st = this.steps; if (st < 0 || this.defeat) return;
    G.sceneHoldStep(this);
    const pz = this.pend;
    if (pz) { if (!pz.sent && st >= pz.at - NETCFG.keepLeadSteps) this.sendZone(pz); if (st >= pz.at) { this.pend = null; this.applyZone(pz); } }
    const c = this.cyc, cd = NETCFG.countdownSteps;
    if (this.shop) { if (!c.hold && !pz && st >= this.shop.end - cd) this.schedZone(this.nextTheme(), this.shop.end, "shopx"); }
    else if (this.wave) {
      const w = this.wave;
      if (w.phase === -1 && st >= w.start) { w.phase = 0; this.bc({ e: "wv", st: w.start }); }
      if (w.phase === 0 && !w.sched && st >= w.start + 35 - cd) { w.sched = true; this.schedZone(6, w.start + 35, "flood"); }
      if (w.phase === 1 && !w.sched && !this.pend && st >= w.end - cd) { w.sched = true; this.schedZone(this.nextTheme(), w.end, "surface"); }
    } else if (this.bseq) {
      const q = this.bseq;
      if (q.phase === 0 && !q.sched && !this.pend && st >= q.at - cd) { q.sched = true; this.schedZone(7, q.at, "storm"); }
    } else if (this.results) {
      const r = this.results; const voters = this.players().filter((p) => !p.spec && p.conn);
      if (now() >= r.until || (voters.length && voters.every((p) => r.votes.has(p.id))) || r.force) this.nextLoop();
    } else if (!this.pend) {
      const target = c.next * 16;
      if (st >= target - cd) {
        c.count++; this.shopIn--;
        if (c.count >= c.bossAt) { this.bseq = { phase: -1, st: target, warnAt: target + 16, at: target + 32, sched: false }; this.schedZone(0, target, "boss"); }
        else if (c.count >= c.waveAt) { c.waveAt = c.count + randi(3, 4); this.wave = { phase: -1, start: target, end: 0, sched: false }; c.next = 1e9; }
        else if (this.shopIn <= 0) { this.shopIn = randi(BALANCE.shop.every[0], BALANCE.shop.every[1]); this.schedZone(G.SHOP_TI, target, "shop"); } // LEVEL SHOP instead of this change
        else this.schedZone(this.nextTheme(), target, "shift");
      }
    }
  }
  ensureLead() { const c = this.cyc, st = Math.max(0, this.steps); while (c.next * 16 - st < NETCFG.countdownSteps + 1) c.next++; }
  // debug NEXT ZONE: end the current stage on the next safe bar (regular zone, the flood or the LEVEL SHOP); boss fights and pending changes are left alone
  dbgSkip() {
    if (this.pend || this.bseq || this.results || this.defeat) return false; // the start countdown counts as a regular zone: the change lands on bar 0
    const lead = Math.ceil(this.steps) + NETCFG.countdownSteps + 1, w = this.wave;
    if (this.shop) { if (this.cyc.hold) return false; this.shop.end = Math.min(this.shop.end, lead + 1); return true; }
    if (w) { if (w.phase !== 1 || w.sched) return false; w.end = Math.min(w.end, Math.ceil(lead / 16) * 16); return true; }
    if (this.cyc.hold) return false;
    this.cyc.next = this.bar() + 1; this.ensureLead(); return true;
  }
  shiftInfo() {
    const pz = this.pend;
    if (this.defeat || this.results) return [0, 0];
    if (pz && pz.kind !== "tape") return [pz.at, ZLABEL[pz.kind] || 1];
    if (this.shop) return [this.shop.end, 7];
    if (this.wave) return this.wave.phase === 1 ? [this.wave.end, 3] : [this.wave.start + 32, 5];
    if (this.bseq) return this.bseq.phase <= 0 ? [this.bseq.at, 4] : [0, 0];
    return [this.cyc.next * 16, this.nextKind() === "shop" ? 6 : 1];
  }
  nextLoop() {
    this.results = null; this.bseq = null; this.boss = null; this.loop++;
    const c = this.cyc; c.count = 0; c.waveAt = randi(2, 3); c.bossAt = 8; c.next = this.bar() + 1; this.ensureLead();
    for (const p of this.players()) p.voted = false;
    this.tapeClear(); this.frz = 0;
    this.bc({ e: "nx", loop: this.loop });
  }
  // ---------- tick ----------
  tick() {
    const dt = TICK_DT; this.tickN++; const t = this.snapT || now(); const st = this.steps;
    for (const p of this.players()) this.runCommands(p);
    if (st >= 0 && !this.defeat) this.time += dt;
    this.updateDirector();
    if (this.defeat) { const d = this.defeat; const voters = this.players().filter((p) => p.conn); if (t >= d.until || (voters.length && voters.every((p) => d.votes.has(p.id)))) this.restartLoop(); return; }
    const rw = this.rewinding(); // КАССЕТНИК rewind: bodies / enemies / projectiles come from the history buffer
    this.updatePlayers(dt); if (!rw) { this.updateGrens(dt); this.updateRockets(dt); }
    this.ffT -= dt; if (this.ffT <= 0) { this.ffT = 0.15; this.buildFlowFields(); }
    this.updateTape();
    if (!this.frozen() && !this.shop && !rw) { this.updateEnemies(dt); if (st >= 0 && !this.pend && !this.results) this.updateSpawning(dt); }
    if (this.boss) this.updateBoss(dt);
    if (!this.rewinding()) this.updateProjectiles(dt); this.updatePicks(dt);
    this.recordHistory(t);
    this.checkWipe();
  }
  // ---------- players ----------
  runCommands(p) {
    if (!p.conn) { p.q.length = 0; return; }
    p.budget = Math.min(NETCFG.cmdBudgetMax, p.budget + TICK_DT);
    // anti speed-hack / clock drift: never more than real time, merge excess backlog
    while (p.q.length > NETCFG.maxCmdsPerMsg + 4) { const a = p.q.shift(), b = p.q[0]; b.b |= a.b & (IB.JHIT | IB.SHIT | IB.RL | IB.W0 | IB.W1 | IB.W2 | IB.W3 | IB.W4 | IB.WQ | IB.WN | IB.WPV | IB.GREN); p.ack = a.seq; }
    // p.cc counts applied commands: clients interpolate remote players on this uniform timeline
    while (p.q.length && p.budget >= CMD_DT - 1e-6) { const c = p.q.shift(); p.budget -= CMD_DT; this.applyCmd(p, c); p.ack = c.seq; p.cc = (p.cc | 0) + 1; }
  }
  applyCmd(p, c) {
    if (p.spec || p.dead || !p.body || this.defeat) return;
    const b = p.body; b.yaw = c.yaw; b.pitch = c.pitch;
    if (this.rewinding()) return; // the tape drives every body: only looking around (clients do not predict either)
    const crawl = p.downed, rush = this.rushOn();
    const mods = { spd: (rush ? BALANCE.rush.moveSpeed : 1) * G.upMul(p.up, "spd") * G.sodaMul(p.w, "spd"), rate: (rush ? BALANCE.rush.fireRate : 1) * G.upMul(p.up, "rate") * G.sodaMul(p.w, "rate"), jump: G.upMul(p.up, "jump"), crawl, canFire: !crawl && this.steps >= 0 };
    if (G.bossSolid(this.boss)) { mods.bx = this.boss.x; mods.bz = this.boss.z; } // the landed boss is solid (client prediction does the same)
    this.curCmd = c; this.curP = p;
    G.netStep(b, p.w, c.b, CMD_DT, this.L, mods, this.fireFx);
    if (!isFinite(b.x) || !isFinite(b.y) || !isFinite(b.z)) { Object.assign(b, newBody(28, 28, b.yaw)); relocBody(this, p); p.tp++; }
    // revive (hold E near a DOWNED teammate)
    if ((c.b & IB.USE) && this.alive(p)) {
      let tg = p.revive ? this.room.byId(p.revive.tid) : null;
      if (!tg || !tg.downed || !tg.body || dist2(tg.body, b) > BALANCE.reviveRadius) { tg = null; let bd = BALANCE.reviveRadius; for (const q of this.players()) if (q !== p && q.downed && q.body) { const d = dist2(q.body, b); if (d < bd) { bd = d; tg = q; } } p.revive = tg ? { tid: tg.id, t: 0 } : null; }
      if (tg) { p.revive.t += CMD_DT; tg.rvBy = p.id; tg.rvT = 0.25; if (p.revive.t >= BALANCE.reviveHold) this.doRevive(tg, p); }
    } else p.revive = null;
  }
  doRevive(t, by, hp = 100 * BALANCE.reviveHp) {
    t.downed = false; t.hp = hp; t.inv = BALANCE.reviveInvuln; t.bleed = 0; t.rvBy = 0; t.rvT = 0; t.revive = null;
    for (const p of this.players()) if (p.revive && p.revive.tid === t.id) p.revive = null;
    if (by) { by.revive = null; by.stats.revives++; this.addRush(BALANCE.rush.revive); }
    this.bc({ e: "rv", p: t.id, by: by ? by.id : t.id });
  }
  updatePlayers(dt) {
    for (const p of this.players()) {
      if (!p.body) continue; p.inv -= dt;
      const s = p.stats; s.comboT -= dt; if (s.comboT <= 0) s.combo = 0;
      if (p.spec || p.dead) continue;
      if (p.downed) {
        p.rvT -= dt; if (p.rvT <= 0) p.rvBy = 0;
        if (!p.rvBy && p.conn) p.bleed -= dt;
        if (p.bleed <= 0) { p.downed = false; p.dead = true; p.hp = 0; p.coins = 0; if (p.w) G.wClearItems(p.w); this.rockets = this.rockets.filter((g) => g.p !== p.id); this.bc({ e: "bo", p: p.id }); } // death: personal coins + items are gone
        continue;
      }
      p.regenT -= dt; if (p.regenT <= 0 && p.hp < 100) p.hp = Math.min(100, p.hp + 6 * G.upMul(p.up, "regen") * dt);
      if (!p.conn) { p.body.vx = 0; p.body.vz = 0; }
    }
  }
  damagePlayer(p, amount, sx, sz, cont, source) {
    if (!this.alive(p) || !p.conn || p.inv > 0 || p.god || this.steps < 0) return false;
    amount /= G.upMul(p.up, "resist") * G.sodaMul(p.w, "resist"); // permanent progression: -4% damage taken per level
    const a0 = p.w ? p.w.armor : 0; amount = G.armorAbsorb(p.w, amount); // БРОНЕЖИЛЕТ takes its share first
    if (a0 > 0) { const gone = !(p.w.armor > 0); if (gone || now() - (p.vhT || 0) > 350) { p.vhT = now(); this.personal(p, { e: "it", k: gone ? "vx" : "vh", p: p.id }); } }
    p.hp -= amount; p.regenT = 4.5; this.personal(p, { e: "dm", a: Math.round(amount * 10) / 10, x: cm(sx), z: cm(sz), c: cont ? 1 : 0, k: source });
    if (!cont) p.stats.combo = Math.max(0, p.stats.combo - 2);
    const used = G.itemsAfterHit(p.w, p); // ВТОРОЙ ДУБЛЬ (instead of DOWNED) / МИНДАЛЬНАЯ ВОДА (low HP)
    if (used) { if (used === "take") p.inv = Math.max(p.inv, BALANCE.items.take.inv); this.bc({ e: "it", k: used, p: p.id }); }
    if (p.hp <= 0) this.downPlayer(p);
    return true;
  }
  downPlayer(p) {
    p.hp = 0; p.downed = true; p.bleed = BALANCE.bleedOut; p.revive = null; p.rvBy = 0; p.stats.downs++; p.stats.combo = 0;
    for (const q of this.players()) if (q.revive && q.revive.tid === p.id) q.revive = null;
    this.bc({ e: "dn", p: p.id });
  }
  checkWipe() {
    if (this.defeat || this.steps < 0) return; const ps = this.players().filter((p) => !p.spec && p.conn);
    if (!ps.length) return;
    if (ps.every((p) => p.downed || p.dead)) {
      this.defeat = { until: now() + NETCFG.defeatTime * 1000, votes: new Set() };
      for (const p of this.players()) { if (p.w) G.wClearItems(p.w); p.coins = 0; } this.grens.length = 0; this.rockets.length = 0; this.shop = null; // the run is over: its coins and LEVEL SHOP items are gone
      const bb = this.boss; if (bb && bb.aim) { bb.aim.on = false; bb.attack = ""; }
      if (bb && bb.laser) { bb.laser = null; if (bb.state === "laser") { bb.state = "idle"; bb.st = 0; } bb.charge = 0; } // no beam frozen over the defeat screen
      this.bc({ e: "def", u: Math.round(this.defeat.until), loop: this.loop, st: this.statsTable(), ts: this.teamScore() });
    }
  }
  restartLoop() {
    this.defeat = null; for (const p of this.players()) { p.voted = false; p.coins = 0; if (p.w) G.wClearItems(p.w); } // a new run: zero coins, no items
    this.loop = 0; this.time = 0; this.diff = 1; // a new run starts at the same difficulty as a fresh lobby
    this.shopIn = BALANCE.shop.first; this.shops = 0; this.offers = null;
    this.startLoop(false); this.cyc.waveAt = randi(3, 4);
    this.room.sendKeyframes("restart");
  }
  addRush(v) { if (this.rushOn()) return; this.rush.m = Math.min(BALANCE.rush.max, this.rush.m + v); }
  activateRush(p) {
    if (this.rushOn() || this.rush.m < BALANCE.rush.max || !this.alive(p)) return;
    this.rush.until = now() + BALANCE.rush.duration * 1000; this.rush.m = 0; this.bc({ e: "ru", by: p.id, u: Math.round(this.rush.until) });
  }
  teamScore() { let s = 0; for (const p of this.players()) if (p.stats) s += p.stats.score; return s; }
  statsTable() { return this.players().map((p) => { const s = p.stats || newStats(); return [p.id, s.kills, s.assists, Math.round(s.bossDmg), s.revives, s.downs, s.score, s.maxCombo]; }); }
  // ---------- shooting (server-confirmed, lag compensated) ----------
  get fireFx() { if (!this._fireFx) { const run = this; this._fireFx = { fire(w, wi) { run.resolveShot(run.curP, wi, w.shotHeat, run.curCmd); }, gren(w) { run.throwGren(run.curP); } }; } return this._fireFx; }
  resolveShot(p, wi, heat, c) {
    const wd = WEAPONS[wi]; if (wd.rail) return this.resolveRail(p, wd, c); if (wd.rocket) return this.fireRocket(p, c);
    const b = p.body, n = G.pelletDirs(b.yaw, b.pitch, wi, heat, G.shotSeed(p.id, c.seq, this.salt), DIRS);
    const ex = b.x, ey = b.y + (b.slideT > 0 ? 0.86 : 1.62), ez = b.z; const rw = this.rewind(c.vt);
    const ends = [], hitE = new Map(); let mask = 0, kills = 0, head = false, bossHit = false; p.stats.shots++;
    const dmul = G.upMul(p.up, "dmg") * G.sodaMul(p.w, "dmg");
    for (let k = 0; k < n; k++) {
      const dx = DIRS[k * 3], dy = DIRS[k * 3 + 1], dz = DIRS[k * 3 + 2]; const h = this.trace(ex, ey, ez, dx, dy, dz, rw);
      const hx = ex + dx * h.t, hy = ey + dy * h.t, hz = ez + dz * h.t; ends.push(cm(hx), cm(hy), cm(hz));
      if (h.kind === 1) {
        mask |= 1 << k; const e = h.ent; if (h.head) head = true;
        if (!hitE.has(e.id)) hitE.set(e.id, [cm(hx), cm(hy), cm(hz)]);
        if (this.damageEnemy(e, wd.dmg * dmul * G.shotFall(wd, h.t) * (h.head ? 2.2 : 1), dx, dz, wd.kb, h.head, p)) kills++;
      } else if (h.kind === 2) { mask |= 1 << k; bossHit = true; this.hitBoss(wd.dmg * dmul * G.shotFall(wd, h.t) * (h.head ? 2.5 : 1), p, h.head, hx, hy, hz); }
    }
    if (mask) p.stats.hits++;
    for (const [id, pos] of hitE) this.bc({ e: "ed", i: id, x: pos[0], y: pos[1], z: pos[2], p: p.id });
    this.bc({ e: "sh", p: p.id, w: wi, s: c.seq, o: [cm(ex), cm(ey), cm(ez)], d: ends, m: mask });
    if (mask) this.personal(p, { e: "hc", k: kills, hd: head ? 1 : 0, b: bossHit ? 1 : 0 });
  }
  // NEON RAIL: one straight beam (same direction as the client), walls stop it, BONE ARCHON blocks it,
  // pierces up to wd.pierce enemies (lag-compensated like regular shots); headshot x headMul, boss x bossMul
  resolveRail(p, wd, c) {
    const b = p.body; G.pelletDirs(b.yaw, b.pitch, 2, 0, 0, DIRS); const dx = DIRS[0], dy = DIRS[1], dz = DIRS[2];
    const ex = b.x, ey = b.y + (b.slideT > 0 ? 0.86 : 1.62), ez = b.z, rw = this.rewind(c.vt); p.stats.shots++;
    let end = G.rayLevel(this.L, ex, ey, ez, dx, dy, dz, 90), bossT = Infinity, bossHead = false;
    const bo = this.boss; if (bo && !bo.gone) for (const sp of bo.sph) { const t = G.raySphere(ex, ey, ez, dx, dy, dz, sp.x, sp.y, sp.z, sp.r); if (t < bossT) { bossT = t; bossHead = sp.head; } }
    if (bossT < end) end = bossT; else bossT = Infinity;
    const hits = [];
    for (const e of this.en) { if (e.dead) continue; const t = this.enemyT(e, rw, ex, ey, ez, dx, dy, dz, wd.fat); if (t < end) hits.push({ e, t, head: G.RHEAD.v }); }
    hits.sort((a, q) => a.t - q.t); if (hits.length >= wd.pierce) { hits.length = wd.pierce; end = hits[wd.pierce - 1].t; bossT = Infinity; }
    let kills = 0, head = false; const dmul = G.upMul(p.up, "dmg") * G.sodaMul(p.w, "dmg");
    for (const h of hits) { const hx = ex + dx * h.t, hy = ey + dy * h.t, hz = ez + dz * h.t; if (h.head) head = true;
      this.bc({ e: "ed", i: h.e.id, x: cm(hx), y: cm(hy), z: cm(hz), p: p.id });
      if (this.damageEnemy(h.e, wd.dmg * dmul * (h.head ? wd.headMul : 1), dx, dz, wd.kb, h.head, p)) kills++; }
    if (bossT < Infinity) this.hitBoss(wd.dmg * dmul * wd.bossMul * (bossHead ? wd.headMul : 1), p, bossHead);
    const any = hits.length > 0 || bossT < Infinity; if (any) p.stats.hits++;
    this.bc({ e: "sh", p: p.id, w: 2, s: c.seq, o: [cm(ex), cm(ey), cm(ez)], d: [cm(ex + dx * end), cm(ey + dy * end), cm(ez + dz * end)], m: any ? 1 : 0 });
    if (any) this.personal(p, { e: "hc", k: kills, hd: head ? 1 : 0, b: bossT < Infinity ? 1 : 0 });
  }
  // ---------- BAZOOKA (shared swept flight, server-confirmed splash; no friendly fire) ----------
  fireRocket(p, c) {
    const b = p.body, g = G.rocketNew(b.x, b.y + (b.slideT > 0 ? 0.86 : 1.62), b.z, b.yaw, b.pitch);
    g.id = this.rocketId++; g.p = p.id; g.s = c.seq; this.rockets.push(g); p.stats.shots++;
    this.bc({ e: "rn", i: g.id, p: g.p, s: g.s, x: cm(g.x), y: cm(g.y), z: cm(g.z), vx: cm(g.vx), vy: cm(g.vy), vz: cm(g.vz) });
  }
  updateRockets(dt) {
    for (let i = this.rockets.length - 1; i >= 0; i--) { const g = this.rockets[i];
      if (G.rocketStep(g, dt, this.L, this.en, this.boss)) { this.rockets.splice(i, 1); this.rocketBlast(g); } }
  }
  rocketBlast(g) {
    const p = this.room.byId(g.p) || null, wd = WEAPONS[3], dmul = p ? G.upMul(p.up, "dmg") * G.sodaMul(p.w, "dmg") : 1; let hits = 0, kills = 0, bh = 0;
    this.bc({ e: "rx", i: g.id, p: g.p, s: g.s, x: cm(g.x), y: cm(g.y), z: cm(g.z) });
    for (const e of this.en.slice()) { if (e.dead) continue; const y = e.y + KINDS[e.kind].h * 0.5, dmg = G.rocketDamage(this.L, g, e.x, y, e.z, 0.35, e) * dmul; if (!dmg) continue;
      const d = Math.hypot(e.x - g.x, e.z - g.z) || 1; hits++;
      this.bc({ e: "ed", i: e.id, p: g.p, x: cm(e.x), y: cm(y), z: cm(e.z) });
      if (this.damageEnemy(e, dmg, (e.x - g.x) / d, (e.z - g.z) / d, wd.kb, false, p, true)) kills++; }
    const b = this.boss;
    if (b && !b.gone && b.state !== "descend" && b.state !== "dying") { for (const sp of b.sph) bh = Math.max(bh, G.rocketDamage(this.L, g, sp.x, sp.y, sp.z, sp.r, b)); if (bh) this.hitBoss(bh * dmul * wd.bossMul, p, false); }
    if (p && (hits || bh)) { p.stats.hits++; this.personal(p, { e: "hc", k: kills, hd: 0, b: bh ? 1 : 0 }); }
  }
  // enemy hit distance on the (optionally rewound) body, G.RHEAD.v = head
  enemyT(e, rw, ox, oy, oz, dx, dy, dz, fat) {
    let x = e.x, y = e.y, z = e.z, hx = e.hx, hy = e.hy, hz = e.hz, em = e.state === 0 ? smooth(0, 0.8, e.t) : 1;
    if (rw) { const h = e.h, a = rw.a * 7, b = rw.b * 7, f = rw.f; x = lerp(h[a], h[b], f); y = lerp(h[a + 1], h[b + 1], f); z = lerp(h[a + 2], h[b + 2], f); hx = lerp(h[a + 3], h[b + 3], f); hy = lerp(h[a + 4], h[b + 4], f); hz = lerp(h[a + 5], h[b + 5], f); em = lerp(h[a + 6], h[b + 6], f); }
    return G.enemyRayT(e.kind, x, y, z, hx, hy, hz, em, ox, oy, oz, dx, dy, dz, fat);
  }
  // ---------- STATIC GRENADE (server-side flight with the shared grenStep, blast = small damage + slow) ----------
  throwGren(p) {
    const b = p.body, w = p.w; if (!b) return; const g = G.grenNew(b.x, b.y + (b.slideT > 0 ? 0.86 : 1.62), b.z, b.yaw, b.pitch);
    g.id = this.grid++; g.p = p.id; g.g = w.gn; this.grens.push(g);
    this.bc({ e: "gn", i: g.id, p: p.id, g: w.gn, x: cm(g.x), y: cm(g.y), z: cm(g.z), vx: cm(g.vx), vy: cm(g.vy), vz: cm(g.vz) });
  }
  updateGrens(dt) {
    const fuse = BALANCE.grenade.fuse;
    for (let i = this.grens.length - 1; i >= 0; i--) { const g = this.grens[i]; G.grenStep(g, dt, this.L); if (g.t >= fuse) { this.grens.splice(i, 1); this.grenBlast(g); } }
  }
  grenBlast(g) {
    const B = BALANCE.grenade, L = this.L, p = this.room.byId(g.p) || null, tg = [], ids = [], dmul = p ? G.upMul(p.up, "dmg") * G.sodaMul(p.w, "dmg") : 1;
    for (const e of this.en) {
      if (e.dead) continue; const ex = e.x - g.x, ey = e.y + 1 - g.y, ez = e.z - g.z, d = Math.hypot(ex, ey, ez); if (d > B.radius) continue;
      const dl = d || 1; if (d > 0.4 && G.rayLevel(L, g.x, g.y, g.z, ex / dl, ey / dl, ez / dl, d) < d - 0.3) continue;
      tg.push([e, d, ex / dl, ez / dl]); ids.push(e.id);
    }
    const b = this.boss; let bh = 0;
    if (b && !b.gone && b.state !== "descend" && b.state !== "dying") { let md = 1e9, mp = null; for (const sp of b.sph) { const d = Math.hypot(sp.x - g.x, sp.y - g.y, sp.z - g.z) - sp.r; if (d < md) { md = d; mp = sp; } }
      if (mp && md < B.radius) bh = [cm(mp.x), cm(mp.y), cm(mp.z)]; }
    this.bc({ e: "gx", i: g.id, p: g.p, x: cm(g.x), y: cm(g.y), z: cm(g.z), n: ids, b: bh }); // before the damage: clients draw arcs to enemies that die
    let kills = 0;
    for (const [e, d, nx, nz] of tg) { e.slowT = B.slow; if (this.damageEnemy(e, B.dmg * dmul * (1 - (d / B.radius) * 0.5), nx, nz, 0.4, false, p, true)) kills++; }
    if (bh) { this.hitBoss(B.dmg * dmul * B.bossMul, p, false); if (this.boss) this.boss.slowT = B.bossSlow; }
    if (p && (tg.length || bh)) this.personal(p, { e: "hc", k: kills, hd: 0, b: bh ? 1 : 0 });
  }
  // ---------- coins: personal, this run only (reset on a wipe / new run / lobby), never stored anywhere ----------
  coin(p, n, r) { if (!p || !(n > 0)) return; p.coins = G.coinClean((p.coins | 0) + n); if (r) this.personal(p, { e: "cn", n, r }); }
  rewind(vt) {
    const t = clamp(vt || now(), now() - NETCFG.lagCompMax * 1000, now());
    const newest = (this.histI - 1 + HIST) % HIST;
    if (t >= this.histT[newest]) return null; // current state
    for (let k = 0; k < HIST - 1; k++) {
      const bI = (newest - k + HIST) % HIST, aI = (newest - k - 1 + HIST) % HIST, ta = this.histT[aI], tb = this.histT[bI];
      if (ta && ta <= t && t <= tb) return { a: aI, b: bI, f: tb > ta ? (t - ta) / (tb - ta) : 0 };
    }
    const old = this.histI % HIST; return { a: old, b: old, f: 0 };
  }
  recordHistory(t) {
    const i = this.histI % HIST; this.histT[i] = t;
    for (const e of this.en) this.writeHist(e, i);
    this.histI = (this.histI + 1) % HIST;
  }
  writeHist(e, i) { const o = i * 7, h = e.h; h[o] = e.x; h[o + 1] = e.y; h[o + 2] = e.z; h[o + 3] = e.hx; h[o + 4] = e.hy; h[o + 5] = e.hz; h[o + 6] = e.state === 0 ? smooth(0, 0.8, e.t) : 1; }
  trace(ox, oy, oz, dx, dy, dz, rw) {
    const L = this.L; let best = G.rayLevel(L, ox, oy, oz, dx, dy, dz, 90), kind = 0, ent = null, head = false; const H = TR;
    for (const e of this.en) {
      if (e.dead) continue; const k = KINDS[e.kind], s = k.h / 2.15;
      let x = e.x, y = e.y, z = e.z, hx = e.hx, hy = e.hy, hz = e.hz, em = e.state === 0 ? smooth(0, 0.8, e.t) : 1;
      if (rw) { const h = e.h, a = rw.a * 7, b = rw.b * 7, f = rw.f; x = lerp(h[a], h[b], f); y = lerp(h[a + 1], h[b + 1], f); z = lerp(h[a + 2], h[b + 2], f); hx = lerp(h[a + 3], h[b + 3], f); hy = lerp(h[a + 4], h[b + 4], f); hz = lerp(h[a + 5], h[b + 5], f); em = lerp(h[a + 6], h[b + 6], f); }
      const by = y - (1 - em) * k.h;
      const th = G.raySphere(ox, oy, oz, dx, dy, dz, hx, hy - (1 - em) * k.h, hz, 0.2 * s + 0.07); if (th < best) { best = th; kind = 1; ent = e; head = true; }
      const tc = G.rayCylY(ox, oy, oz, dx, dy, dz, x, z, 0.27 * k.w * s + 0.05, Math.max(0, by), by + 1.8 * s); if (tc < best) { best = tc; kind = 1; ent = e; head = false; }
    }
    const bo = this.boss; if (bo && !bo.gone) for (const sp of bo.sph) { const t = G.raySphere(ox, oy, oz, dx, dy, dz, sp.x, sp.y, sp.z, sp.r); if (t < best) { best = t; kind = 2; ent = bo; head = sp.head; } }
    H.t = best; H.kind = kind; H.ent = ent; H.head = head; return H;
  }
  // ---------- enemies ----------
  allocEnemy() { return this.pool.pop() || { h: new Float32Array(HIST * 7), dmgBy: new Map() }; }
  freeEnemy(e) { e.dead = true; e.dmgBy.clear(); if (this.pool.length < 64) this.pool.push(e); }
  spawnEnemy(kind, x, z, emerge = true) {
    if (this.en.length >= ENEMY_CAP) return null; const k = KINDS[kind], sc = this.scale(), hpM = (1 + (this.diff - 1) * 0.12) * sc.hp;
    const e = this.allocEnemy(); const tg = this.nearestTarget(x, z);
    Object.assign(e, { id: this.eid++, kind, x, z, y: 0, vx: 0, vz: 0, yaw: tg ? Math.atan2(-(tg.body.x - x), -(tg.body.z - z)) : Math.random() * TAU, hp: k.hp * hpM, maxHp: k.hp * hpM, state: emerge ? 0 : 1, t: 0,
      atkCd: 0.5, los: false, losCd: Math.random() * 0.2, spd: k.spd * rand(0.92, 1.1) * Math.min(1.35, 1 + (this.diff - 1) * 0.06), hx: x, hy: 2, hz: z, dead: false, sp: 0,
      tgt: tg ? tg.id : 0, rid: 0, retT: rand(0.8, 1.4), stT: 2, stX: x, stZ: z, stN: 0, sent: null, dmg: k.dmg, slowT: 0, frozen: false, gzCd: 0, bk: rand(0.9, 1.8) });
    e.dmgBy.clear(); for (let i = 0; i < HIST; i++) this.writeHist(e, i);
    this.en.push(e); this.eById.set(e.id, e);
    this.bc({ e: "es", i: e.id, k: kind, x: cm(x), y: 0, z: cm(z), yw: mr(e.yaw), em: emerge ? 1 : 0 });
    return e;
  }
  removeEnemy(e, silent) { const i = this.en.indexOf(e); if (i >= 0) this.en.splice(i, 1); this.eById.delete(e.id); if (silent) this.bc({ e: "er", i: e.id }); this.freeEnemy(e); }
  nearestTarget(x, z) { let best = null, bd = 1e9; for (const p of this.players()) if (this.targetable(p)) { const d = Math.hypot(p.body.x - x, p.body.z - z); if (d < bd) { bd = d; best = p; } } return best; }
  pickSpawnCell(minD, maxD) {
    const L = this.L, n = L.N, ts = this.players().filter((p) => this.inRun(p) && !p.dead && p.body); if (!ts.length) return null;
    let best = null, bw = -1;
    for (let k = 0; k < 28; k++) {
      const c = L.spawnCells[(Math.random() * L.spawnCells.length) | 0]; if (!c) break; const cx = c.x + 0.5, cz = c.z + 0.5;
      let dmin = 1e9, ok = true, near = null;
      for (const p of ts) {
        const dx = cx - p.body.x, dz = cz - p.body.z, d = Math.hypot(dx, dz); if (d < dmin) { dmin = d; near = p; }
        // never materialise inside a player's view cone with line of sight
        if (d < 26) { const fx = -Math.sin(p.body.yaw), fz = -Math.cos(p.body.yaw); if ((fx * dx + fz * dz) / (d || 1) > BALANCE.spawnViewCos && G.losCells(L, p.body.x, p.body.z, cx, cz, 0.46)) { ok = false; break; } }
      }
      if (!ok || dmin < minD || dmin > maxD) continue;
      const ff = near && this.ff.get(near.id); if (ff && ff[c.z * n + c.x] < 0) continue;
      const w = c.w * Math.random(); if (w > bw) { bw = w; best = c; }
    }
    return best;
  }
  spawnRandomEnemy() {
    const c = this.pickSpawnCell(BALANCE.spawnMinDist, BALANCE.spawnMaxDist); if (!c) return;
    this.spawnEnemy(G.pickEnemyKind(this.diff, Math.random(), Math.random(), G.kindCounts(this.en, this._kc || (this._kc = new Int16Array(KINDS.length)))), c.x + 0.5, c.z + 0.5, true);
  }
  enemyTarget(spawnBase) {
    let target = Math.min(ENEMY_CAP, Math.floor(9 + this.diff * 4)); if (this.boss) target = Math.min(target, 8 + this.loop * 3); if (this.ti === 6) target = Math.floor(target * 0.6);
    return Math.min(ENEMY_CAP, target + this.scale().count);
  }
  updateSpawning(dt) {
    if (this.noSpawn) return; this.diff = 1 + this.time / 80 + this.loop * 0.7;
    if (!this.players().some((p) => this.targetable(p))) return;
    this.spawnCd -= dt; if (this.en.length < this.enemyTarget() && this.spawnCd <= 0) { this.spawnRandomEnemy(); this.spawnCd = Math.max(0.12, 0.6 / this.diff) / this.scale().spawn; }
  }
  relocateEnemies() {
    const L = this.L, n = L.N;
    for (const e of this.en.slice()) {
      if (G.cellH(L, Math.floor(e.x), Math.floor(e.z)) <= 0.45) { e.y = Math.min(e.y, L.ti === 6 ? 9 : 0.5); continue; }
      let done = false;
      for (let r = 1; r <= 4 && !done; r++) for (let dz = -r; dz <= r && !done; dz++) for (let dx = -r; dx <= r && !done; dx++) { const x = Math.floor(e.x) + dx, z = Math.floor(e.z) + dz; if (L.inb(x, z) && L.topH[z * n + x] === 0) { e.x = x + 0.5; e.z = z + 0.5; done = true; } }
      if (!done) { const c = this.pickSpawnCell(8, 40); if (c) { e.x = c.x + 0.5; e.z = c.z + 0.5; e.state = 0; e.t = 0; } else { this.removeEnemy(e, true); continue; } }
      e.y = 0; for (let i = 0; i < HIST; i++) this.writeHist(e, i);
    }
  }
  buildFlowFields() {
    const L = this.L, n = L.N; const seen = new Set();
    for (const p of this.players()) {
      if (!this.targetable(p)) continue; seen.add(p.id); let F = this.ff.get(p.id); if (!F || F.length !== n * n) { F = new Int16Array(n * n); this.ff.set(p.id, F); }
      const Q = this._ffq || (this._ffq = new Int32Array(n * n)); F.fill(-1);
      const sx = clamp(Math.floor(p.body.x), 0, n - 1), sz = clamp(Math.floor(p.body.z), 0, n - 1); let h = 0, t = 0; const s = sz * n + sx; F[s] = 0; Q[t++] = s;
      while (h < t) { const c = Q[h++], x = c % n, z = (c / n) | 0, d = F[c];
        for (let k = 0; k < 8; k++) { const dx = FFDX[k], dz = FFDZ[k], xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= n || zz >= n) continue; const j = zz * n + xx;
          if (F[j] >= 0 || L.topH[j] > 0.45) continue; if (k >= 4 && (L.topH[z * n + xx] > 0.45 || L.topH[zz * n + x] > 0.45)) continue; F[j] = d + (k >= 4 ? 3 : 2); Q[t++] = j; } }
    }
    for (const id of this.ff.keys()) if (!seen.has(id)) this.ff.delete(id);
  }
  chooseTarget(e, load) {
    let best = null, bs = 1e9;
    for (const p of this.players()) {
      if (!this.targetable(p)) continue; const d = Math.hypot(p.body.x - e.x, p.body.z - e.z);
      const l = (load.get(p.id) || 0) - (e.tgt === p.id ? 1 : 0); const s = d + BALANCE.aggroSpread * l - (e.tgt === p.id ? 2.5 : 0) - (e.dmgBy.has(p.id) ? 2 : 0);
      if (s < bs) { bs = s; best = p; }
    }
    return best;
  }
  updateEnemies(dt) {
    const L = this.L, n = L.N, under = L.ti === 6, slow = this.rushOn() ? BALANCE.rush.enemySpeed : 1, sc = this.scale();
    const load = new Map(); for (const e of this.en) if (e.tgt) load.set(e.tgt, (load.get(e.tgt) || 0) + 1);
    const bodies = this.players().filter((p) => !p.spec && !p.dead && p.body);
    for (let i = 0; i < this.en.length; i++) {
      const e = this.en[i], k = KINDS[e.kind]; e.t += dt; e.atkCd -= dt;
      if (e.state === 0) { if (e.t >= 0.8) { e.state = 1; e.t = 0; } else continue; }
      e.retT -= dt; let tp = e.tgt ? this.room.byId(e.tgt) : null;
      if (e.retT <= 0 || !tp || !this.targetable(tp)) { e.retT = rand(0.9, 1.5); const o = e.tgt; const nt = this.chooseTarget(e, load); if (o) load.set(o, (load.get(o) || 1) - 1); e.tgt = nt ? nt.id : 0; if (nt) load.set(nt.id, (load.get(nt.id) || 0) + 1); tp = nt; }
      if (!tp) { e.vx *= 0.9; e.vz *= 0.9; if (e.state !== 1) { e.state = 1; e.t = 0; } this.enemyHead(e, k, Math.hypot(e.vx, e.vz)); continue; }
      const pb = tp.body, dx = pb.x - e.x, dz = pb.z - e.z, d = Math.hypot(dx, dz) || 1e-3;
      e.losCd -= dt; if (e.losCd <= 0) { e.losCd = 0.22; e.los = d < 16 && G.losCells(L, e.x, e.z, pb.x, pb.z, 0.46); }
      let tx = dx / d, tz = dz / d; const FF = this.ff.get(tp.id);
      if (!e.los && FF) {
        const cx = Math.floor(e.x), cz = Math.floor(e.z); let bd = L.inb(cx, cz) ? FF[cz * n + cx] : -1, bx = -1, bz = -1; if (bd < 0) bd = 32767;
        for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) { if (!ox && !oz) continue; const x = cx + ox, z = cz + oz; if (!L.inb(x, z)) continue; const v = FF[z * n + x]; if (v >= 0 && v < bd) { bd = v; bx = x; bz = z; } }
        if (bx >= 0) { const ex = bx + 0.5 - e.x, ez = bz + 0.5 - e.z, el = Math.hypot(ex, ez) || 1; tx = ex / el; tz = ez / el; }
      }
      if (k.gaze) { // МАНЕКЕН: frozen while any living player looks at it
        e.gzCd -= dt; if (e.gzCd <= 0) { e.gzCd = 0.1; let f = false; for (const q of bodies) if (G.gazeSeen(L, e, q.body.x, q.body.z, q.body.yaw)) { f = true; break; } e.frozen = f; }
        if (e.frozen) { e.vx = 0; e.vz = 0; if (e.slowT > 0) e.slowT -= dt; if (e.state === 2) e.t -= dt; e.atkCd = Math.max(e.atkCd, 0.15); e.stT = 2; e.stX = e.x; e.stZ = e.z; this.enemyHead(e, k, 0); continue; }
      } else if (k.blink) { // ГЛЮК: static charge, then a blink towards the target
        if (e.state === 5) { e.vx = 0; e.vz = 0;
          if (e.slowT > 0) { e.state = 1; e.t = 0; e.bk = 1.2; }
          else if (e.t < 0.45) { this.enemyHead(e, k, 0); continue; }
          else { const ox = e.x, oz = e.z; if (G.glitchDest(L, FF, e, tx, tz, d, bodies.map((q) => q.body), EO)) { e.x = EO.x; e.z = EO.z; e.stX = e.x; e.stZ = e.z; this.bc({ e: "eb", i: e.id, x: cm(ox), y: cm(e.y), z: cm(oz) }); } e.state = 1; e.t = 0; e.bk = rand(2.2, 3.4); e.atkCd = Math.max(e.atkCd, 0.4); }
        } else if (e.state === 1 && !(e.slowT > 0)) { e.bk -= dt; if (e.bk <= 0) { if (d > 5 && d < 24) { e.state = 5; e.t = 0; } else e.bk = 0.5; } }
      }
      let spd = e.spd * (under ? 0.75 : 1) * slow; if (e.slowT > 0) { e.slowT -= dt; spd *= BALANCE.grenade.slowMul; } if (e.state === 2) spd *= 0.25; if (e.state === 3) spd *= 0.5; if (d < 1.0) spd *= 0.2;
      let sx = 0, sz = 0;
      for (let j = 0; j < this.en.length; j++) { if (j === i) continue; const o = this.en[j]; const ox = e.x - o.x, oz = e.z - o.z, od = ox * ox + oz * oz; if (od < 0.64 && od > 1e-6) { const q = Math.sqrt(od); sx += (ox / q) * (0.8 - q); sz += (oz / q) * (0.8 - q); } }
      if (e.nudge > 0) { e.nudge -= dt; sx += e.nx * 1.5; sz += e.nz * 1.5; }
      const wvx = tx * spd + sx * 4, wvz = tz * spd + sz * 4, a = Math.min(1, dt * 7); e.vx += (wvx - e.vx) * a; e.vz += (wvz - e.vz) * a;
      const o = EO; o.x = e.x + e.vx * dt; o.z = e.z + e.vz * dt;
      for (const q of bodies) { const b = q.body, px = o.x - b.x, pz = o.z - b.z, pd = Math.hypot(px, pz); if (pd < 0.78 && Math.abs(b.y - e.y) < 1.6) { const kk = pd > 1e-3 ? 0.78 / pd : 0; o.x = b.x + (pd > 1e-3 ? px * kk : 0.78); o.z = b.z + pz * kk; } }
      G.pushOut(L, o, e.y, 0.28, 0.45); e.x = o.x; e.z = o.z;
      const gh = G.groundH(L, e.x, e.z, 0.22, e.y, 0.5);
      if (under) { const ty = clamp(pb.y + Math.sin(e.t * 1.3 + e.id) * 0.3, gh, 8.5); e.y += clamp(ty - e.y, -2.5 * dt, 2.5 * dt); } else e.y += (gh - e.y) * Math.min(1, dt * 12);
      const tyaw = Math.atan2(-dx, -dz); let dyaw = tyaw - e.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); e.yaw += dyaw * Math.min(1, dt * 8);
      const sp = Math.hypot(e.vx, e.vz);
      // anti-stuck: if barely moving while far from the target, nudge sideways; respawn if hopeless
      e.stT -= dt; if (e.stT <= 0) { const mv = Math.hypot(e.x - e.stX, e.z - e.stZ); if (e.state === 1 && d > 3 && mv < 0.6) { e.stN++; const a2 = Math.random() * TAU; e.nx = Math.cos(a2); e.nz = Math.sin(a2); e.nudge = 0.7; if (e.stN >= 3) { const c = this.pickSpawnCell(BALANCE.spawnMinDist, 40); if (c) { e.x = c.x + 0.5; e.z = c.z + 0.5; e.state = 0; e.t = 0; e.stN = 0; for (let h = 0; h < HIST; h++) this.writeHist(e, h); this.bc({ e: "et", i: e.id, x: cm(e.x), z: cm(e.z) }); } } } else e.stN = 0; e.stT = 2; e.stX = e.x; e.stZ = e.z; }
      // attack
      const dy = Math.abs(pb.y - e.y);
      if (e.state === 1 && d < 1.55 && dy < 1.6 && e.atkCd <= 0) { e.state = 2; e.t = 0; }
      else if (e.state === 2 && e.t > (k.wind || 0.3)) {
        e.state = 3; e.t = 0; const dmg = k.dmg * Math.min(1.8, 1 + (this.diff - 1) * 0.1) * sc.dmg;
        let victim = d < 2.1 && dy < 1.8 && this.targetable(tp) ? tp : null;
        if (!victim) { let bd = 2.1; for (const q of this.players()) if (this.targetable(q)) { const dd = Math.hypot(q.body.x - e.x, q.body.z - e.z); if (dd < bd && Math.abs(q.body.y - e.y) < 1.8) { bd = dd; victim = q; } } }
        if (victim) this.damagePlayer(victim, dmg, e.x, e.z, false);
      } else if (e.state === 3 && e.t > 0.45) { e.state = 1; e.t = 0; e.atkCd = 0.6; }
      this.enemyHead(e, k, sp);
    }
  }
  enemyHead(e, k, sp) { const s = k.h / 2.15, lean = 0.2 + Math.min(0.35, sp * 0.04), fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw); e.hx = e.x + fx * Math.sin(lean) * 0.95 * s; e.hz = e.z + fz * Math.sin(lean) * 0.95 * s; e.hy = e.y + (1.0 + Math.cos(lean) * 0.95) * s; e.sp = sp; }
  damageEnemy(e, dmg, dx, dz, kb, head, p, splash) {
    if (e.dead) return false; e.hp -= e.state === 5 ? dmg * 2 : dmg; e.vx += dx * kb * 2.2; e.vz += dz * kb * 2.2; if (e.state === 0) { e.state = 1; e.t = 0; } // x2 while ГЛЮК is charging (unstable)
    if (p) { e.dmgBy.set(p.id, (e.dmgBy.get(p.id) || 0) + dmg); if (!e.tgt || Math.random() < 0.3) { if (this.targetable(p)) e.tgt = p.id; } }
    if (e.hp <= 0) { this.killEnemy(e, dx, dz, head, p, splash); return true; }
    return false;
  }
  killEnemy(e, dx, dz, head, p, splash) {
    const k = KINDS[e.kind]; let pts = 0;
    if (p) {
      const s = p.stats; s.combo++; s.comboT = 2.6; s.maxCombo = Math.max(s.maxCombo, s.combo); s.kills++;
      const mult = 1 + Math.min(s.combo - 1, 40) * 0.1; pts = Math.round((k.score + (head ? 50 : 0)) * mult); s.score += pts;
      this.addRush(BALANCE.rush.kill + (s.combo > 1 ? Math.min(s.combo - 1, BALANCE.rush.streakCap) * BALANCE.rush.streak : 0));
      this.coin(p, BALANCE.coins.kill[e.kind] || 1);
      for (const [pid, dmg] of e.dmgBy) if (pid !== p.id && dmg >= e.maxHp * BALANCE.assistMinFrac) { const a = this.room.byId(pid); if (a && a.stats) { a.stats.assists++; a.stats.score += 25; this.addRush(BALANCE.rush.assist); this.personal(a, { e: "as", i: e.id }); this.coin(a, BALANCE.coins.assist); } }
    }
    const lowHp = p && p.hp < 35, lk = (p ? G.upMul(p.up, "luck") : 1) * (k.drop || 1); if (Math.random() < BALANCE.medkit.chance * lk || (lowHp && Math.random() < BALANCE.medkit.lowHpChance * lk)) this.spawnPick(e.x, e.y, e.z);
    this.bc({ e: "ek", i: e.id, dx: cm(dx), dz: cm(dz), hd: head ? 1 : 0, p: p ? p.id : 0, pts });
    const sp = k.split && !splash ? [e.x, e.y, e.z, e.yaw] : null; // read before the pooled object is recycled
    this.removeEnemy(e, false);
    if (sp) for (let j = 0; j < 2; j++) { // РАСКОЛ bursts into shards (an explosion shatters it whole)
      const L = this.L, a = sp[3] + (j ? 1.57 : -1.57), x = sp[0] - Math.sin(a) * 0.45, z = sp[2] - Math.cos(a) * 0.45, cx = Math.floor(x), cz = Math.floor(z), ok = L.inb(cx, cz) && L.topH[cz * L.N + cx] <= 0.45;
      const c = this.spawnEnemy(k.split, ok ? x : sp[0], ok ? z : sp[2], false); if (c) { c.y = sp[1]; c.vx = -Math.sin(a) * 4 + dx * 2; c.vz = -Math.cos(a) * 4 + dz * 2; c.atkCd = 0.7; }
    }
  }
  // ---------- pickups (personal states: every player can take every medkit once) ----------
  spawnPick(x, y, z) { const g = G.cellH(this.L, Math.floor(x), Math.floor(z)); const k = { id: this.pkid++, x, z, y: (g < 3 ? g : 0) + 0.6, t0: now(), taken: new Set() }; this.picks.push(k); this.bc({ e: "pk", i: k.id, x: cm(x), y: cm(y + 0.9), z: cm(z) }); }
  updatePicks() {
    const t = now(), life = BALANCE.medkit.life * 1000;
    for (let i = this.picks.length - 1; i >= 0; i--) {
      const k = this.picks[i]; if (t - k.t0 > life) { this.picks.splice(i, 1); this.bc({ e: "pkx", i: k.id }); continue; }
      if (t - k.t0 < 350) continue;
      for (const p of this.players()) {
        if (p.spec || p.dead || !p.body || p.hp >= 100 || k.taken.has(p.id)) continue;
        const b = p.body;
        if (Math.hypot(k.x - b.x, k.z - b.z, (k.y - (b.y + 0.9)) * 0.6) >= 1.3) continue;
        const hp = Math.min(100, p.hp + BALANCE.medkit.heal * G.upMul(p.up, "med"));
        k.taken.add(p.id);
        if (p.downed) this.doRevive(p, null, hp); else p.hp = hp;
        this.personal(p, { e: "pkt", i: k.id });
      }
    }
  }
  // ---------- BONE ARCHON (port of updateBoss with multi-target AI) ----------
  spawnBoss() {
    const kind = this.bossForce || G.bossKindFor(this.loop);
    if (kind === "cassette") {
      const hp = Math.round(BALANCE.cassette.hp * (1 + BALANCE.bossLoopHealth * this.loop) * this.scale().boss), tg = this.nearestTarget(28, 28);
      this.boss = G.cassNew(hp, (this.salt ^ Math.imul(this.loop + 1, 0x9e3779b1)) | 0, tg ? Math.atan2(-(tg.body.x - 28), -(tg.body.z - 28)) : 0);
      if (!this.rwH) this.rwH = G.rwNew(); G.rwReset(this.rwH);
      this.bc({ e: "bs", hp, x: 2800, z: 2800, kd: 1 }); return;
    }
    const hp = Math.round(BALANCE.baseBossHealth * (1 + BALANCE.bossLoopHealth * this.loop) * this.scale().boss);
    const tg = this.nearestTarget(28, 28);
    this.boss = { x: 28, z: 28, y: 34, yaw: tg ? Math.atan2(-(tg.body.x - 28), -(tg.body.z - 28)) : 0, hp, max: hp, state: "descend", st: 0, t: 0, flash: 0, enraged: false, headYaw: 0, headPitch: 0, jaw: 0, armL: 0, armR: 0, charge: 0,
      sph: [], eyes: [[0, 0, 0], [0, 0, 0]], mouth: [0, 0, 0], handL: [0, 0, 0], handR: [0, 0, 0], next: 1.5, ang: Math.random() * TAU, laser: null, vol: 0, volT: 0, last: "", dyingT: 0, gone: false, tgt: tg ? tg.id : 0, summoned: false, slammed: false };
    this.bc({ e: "bs", hp, x: 2800, z: 2800 });
  }
  bossTarget(prefFar) {
    const ts = this.players().filter((p) => this.targetable(p)); if (!ts.length) return null; const b = this.boss;
    if (ts.length === 1) return ts[0];
    const c = ts.filter((p) => p.id !== b.lastTgt); return pick(c.length ? c : ts);
  }
  updateBoss(dt) {
    const b = this.boss; if (!b || b.gone) return; if (b.kind === "cassette") { this.cassUpdate(dt); return; }
    if (b.slowT > 0) { b.slowT -= dt; dt *= BALANCE.grenade.bossSlowMul; } // STATIC GRENADE: brief, weak slow
    b.t += dt; b.st += dt; b.flash = Math.max(0, b.flash - dt); const sc = this.scale();
    let tp = b.tgt ? this.room.byId(b.tgt) : null; if (!tp || !this.targetable(tp)) { tp = this.nearestTarget(b.x, b.z); b.tgt = tp ? tp.id : 0; }
    const T = tp ? tp.body : { x: 28, y: 0, z: 40, vx: 0, vz: 0 };
    const dx = T.x - b.x, dz = T.z - b.z, d = Math.hypot(dx, dz) || 1;
    const wasEn = b.enraged; b.enraged = b.hp < b.max * 0.5; const en = b.enraged; if (en && !wasEn) this.bc({ e: "be" });
    if (b.state === "descend") {
      const k = clamp(b.st / 3.2, 0, 1); b.y = lerp(34, 1.2, 1 - Math.pow(1 - k, 3)); b.jaw = 0.5;
      if (k >= 1) { b.state = "idle"; b.st = 0; this.addRing(b.x, b.z, 2, 16, 26, 0); this.bc({ e: "bl" }); }
    } else if (b.state !== "dying") {
      b.ang += dt * (en ? 0.4 : 0.25); const tx = 28 + Math.cos(b.ang) * 2.8, tz = 28 + Math.sin(b.ang) * 2.8; b.x += (tx - b.x) * Math.min(1, dt * 0.8); b.z += (tz - b.z) * Math.min(1, dt * 0.8);
      let dip = 0; if (b.state === "slam") dip = b.st < 0.8 ? -0.3 * (b.st / 0.8) : b.st < 1.0 ? -2.2 * ((b.st - 0.8) / 0.2) : -2.2 * Math.max(0, 1 - (b.st - 1.0) / 0.6);
      b.y += (1.2 + dip - b.y) * Math.min(1, dt * 10);
    }
    const tyaw = Math.atan2(-dx, -dz); let dy = tyaw - b.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); b.yaw += dy * Math.min(1, dt * (b.state === "laser" ? 0.9 : 1.6));
    const skY = b.y + 9.0; b.headPitch += (clamp(Math.atan2((T.y || 0) + 1.4 - skY, d), -0.75, 0.25) - b.headPitch) * Math.min(1, dt * 4);
    let hy = tyaw - b.yaw; hy = Math.atan2(Math.sin(hy), Math.cos(hy)); b.headYaw += (clamp(hy, -0.6, 0.6) - b.headYaw) * Math.min(1, dt * 5);
    G.S.boss = b; G.poseBoss(0);
    b.charge = Math.max(0, b.charge - dt * 2); b.jaw += ((b.state === "volley" || b.state === "summon" ? 0.55 : 0.08 + Math.sin(b.t * 3) * 0.04) - b.jaw) * Math.min(1, dt * 8);
    b.armL += ((b.state === "summon" ? 1 : 0) - b.armL) * Math.min(1, dt * 5);
    const armRT = b.state === "summon" ? 1 : b.state === "slam" ? (b.st < 0.8 ? 1.05 : b.st < 1.0 ? -0.15 : 0) : 0; b.armR += (armRT - b.armR) * Math.min(1, dt * (b.state === "slam" && b.st > 0.8 ? 22 : 5));
    if (b.state === "idle") {
      if (b.st > b.next && tp) {
        const near = this.players().some((p) => this.targetable(p) && Math.hypot(p.body.x - b.x, p.body.z - b.z) < 15);
        const opts = b.t >= (b.lzAt || 0) ? ["laser", "laser", "volley", "volley"] : ["volley", "volley"]; if (this.en.length < 26) opts.push("summon"); if (near) opts.push("slam", "slam");
        let s = pick(opts); if (s === b.last && Math.random() < 0.6) s = pick(opts); b.last = s; b.state = s; b.st = 0; b.vol = 0; b.volT = 0;
        const t2 = s === "laser" || s === "volley" ? this.bossTarget() : tp; if (t2) { b.tgt = t2.id; b.lastTgt = t2.id; }
        if (s === "laser") { const q = (t2 || tp).body; b.laser = { on: false, tx: q.x, ty: q.y + 1, tz: q.z, ends: [[0, 0, 0], [0, 0, 0]] }; }
        this.bc({ e: "ba", a: s, tg: b.tgt, t: Math.round(now()) });
      }
    } else if (b.state === "laser") {
      const lz = b.laser, BL = BALANCE.bossLaser, tele = 0.9, dur = en ? BL.durEnr : BL.dur, sw = en ? 8.5 : 6.5;
      if (b.st < tele) { b.charge = Math.min(1, b.charge + dt * 3); const a = Math.min(1, dt * 3); lz.tx += (T.x - lz.tx) * a; lz.ty += ((T.y || 0) + 1 - lz.ty) * a; lz.tz += (T.z - lz.tz) * a; }
      else if (b.st < tele + dur) {
        if (!lz.on) { lz.on = true; }
        b.charge = 1; const ax = T.x - lz.tx, ay = (T.y || 0) + 1 - lz.ty, az = T.z - lz.tz, al = Math.hypot(ax, ay, az); if (al > 1e-3) { const m = Math.min(al, sw * dt); lz.tx += (ax / al) * m; lz.ty += (ay / al) * m; lz.tz += (az / al) * m; }
        const hitSet = new Set();
        for (let i = 0; i < 2; i++) {
          const e = b.eyes[i]; let ddx = lz.tx + (i ? 0.25 : -0.25) - e[0], ddy = lz.ty - e[1], ddz = lz.tz - e[2]; const dl = Math.hypot(ddx, ddy, ddz) || 1; ddx /= dl; ddy /= dl; ddz /= dl;
          const tt = G.rayLevel(this.L, e[0], e[1], e[2], ddx, ddy, ddz, 90); const ex = e[0] + ddx * tt, ey = e[1] + ddy * tt, ez = e[2] + ddz * tt;
          for (const p of this.players()) { if (!this.targetable(p) || hitSet.has(p.id)) continue; const q = p.body; const dd = Math.min(G.segDist(q.x, q.y + 0.9, q.z, e[0], e[1], e[2], ex, ey, ez), G.segDist(q.x, q.y + 1.55, q.z, e[0], e[1], e[2], ex, ey, ez)); if (dd < 0.6) { hitSet.add(p.id); this.damagePlayer(p, BL.dps * dt * sc.dmg, b.x, b.z, true); } }
        }
      } else { b.laser = null; b.state = "idle"; b.st = 0; b.next = en ? rand(0.6, 1.1) : rand(1.2, 2.0); b.lzAt = b.t + (en ? BL.cdEnr : BL.cd); }
    } else if (b.state === "volley") {
      const N = en ? 10 : 7, iv = en ? 0.12 : 0.17;
      b.volT -= dt; if (b.vol < N && b.volT <= 0 && b.st > 0.35) { b.vol++; b.volT = iv; this.fireball(b); }
      if (b.vol >= N && b.st > 0.35 + N * iv + 0.4) { b.state = "idle"; b.st = 0; b.next = en ? rand(0.6, 1.0) : rand(1.1, 1.8); }
    } else if (b.state === "summon") {
      if (b.st > 0.7 && !b.summoned) { b.summoned = true; const n = (en ? 7 : 5) + sc.summon; for (let i = 0; i < n; i++) { const a = Math.random() * TAU, rr = rand(5, 9), x = Math.floor(28 + Math.cos(a) * rr), z = Math.floor(28 + Math.sin(a) * rr); if (!this.noSpawn && this.L.free(x, z)) this.spawnEnemy(Math.random() < 0.35 ? 1 : 0, x + 0.5, z + 0.5, true); } }
      if (b.st > 1.6) { b.summoned = false; b.state = "idle"; b.st = 0; b.next = rand(0.8, 1.4); }
    } else if (b.state === "slam") {
      if (b.st > 1.0 && !b.slammed) { b.slammed = true; this.addRing(b.handR[0], b.handR[2], 0.5, en ? 17 : 13, 26, 24 * sc.dmg); }
      if (b.st > 1.7) { b.slammed = false; b.state = "idle"; b.st = 0; b.next = rand(0.9, 1.5); }
    } else if (b.state === "dying") {
      b.dyingT += dt; b.jaw = 0.8; if (b.dyingT > 1.9) this.bossShatter();
    }
  }
  // ---------- КАССЕТНИК (shared FSM in src/11b_cassette.js; the server owns the RNG, phases and the rewind) ----------
  rewinding() { return G.cassRewinding(this.boss); }
  cassTargets() {
    const out = this._ct || (this._ct = []), ps = this.players().filter((p) => this.targetable(p)).sort((a, q) => a.id - q.id); out.length = ps.length;
    ps.forEach((p, i) => { const o = out[i] || (out[i] = {}), q = p.body; o.id = p.id; o.x = q.x; o.y = q.y; o.z = q.z; o.vx = q.vx; o.vz = q.vz; }); return out;
  }
  cassX() {
    if (this._cx) return this._cx; const run = this, rp = { b: null, h: null };
    const hk = { pl: (id) => { const p = run.room.byId(id); if (!p || !run.alive(p) || !p.body) return null; rp.b = p.body; rp.h = p; return rp; },
      spawnE: (k, x, z) => run.noSpawn ? null : run.spawnEnemy(k, x, z, false), killE: (e) => run.removeEnemy(e, true),
      mkFb: () => ({}), mkRing: () => ({ id: run.ringId++, hit: new Set() }), fixRing: (r) => r.hit.clear(), mkGr: () => ({}), mkRk: () => ({}) };
    const ls = { en: null, fbs: null, rings: null, grens: null, rockets: null };
    return (this._cx = { targets: [], L: null,
      damage: (id, a, sx, sz, cont) => { const p = run.room.byId(id); if (p) run.damagePlayer(p, a * run.scale().dmg, sx, sz, cont, cont && run.boss.attack === "pause_frame" ? "pause_frame" : undefined); },
      ev: (n, a) => run.cassEv(n, a),
      rwBegin: () => G.rwSpan(run.rwH),
      rwApply: (back) => { ls.en = run.en; ls.fbs = run.fbs; ls.rings = run.rings; ls.grens = run.grens; ls.rockets = run.rockets; G.rwApply(run.rwH, back, hk, ls); },
      rwEnd: (back) => { G.rwTruncate(run.rwH, back); for (const e of run.en) for (let i = 0; i < HIST; i++) run.writeHist(e, i); run.bc(Object.assign({ e: "rwx", t: Math.round(now()) }, run.projArr())); } });
  }
  cassEv(n, a) {
    const b = this.boss;
    if (n === "phase") { const d = Math.round(G.cassDur(b, a) * 1000); b.pms = Math.round(now()); this.bc({ e: "cp", ph: G.CASS_PH.indexOf(a), t: b.pms, d, rw: a === "rewind_active" ? [b.pms, b.pms + d] : 0 }); }
    else if (n === "attack") this.bc({ e: "ca", a: G.CASS_ATK.indexOf(a), tg: b.attackTarget, t: Math.round(now()) });
    else if (n === "land") { this.addRing(b.x, b.z, 2, 16, 26, 0); this.bc({ e: "bl" }); }
    else if (n === "enrage") this.bc({ e: "be" });
    else if (n === "world") this.schedZone(b.world, Math.ceil(this.steps) + Math.max(NETCFG.keepLeadSteps + 1, Math.round(BALANCE.cassette.insert * 0.7 / STEP_DUR)), "tape", b.wseed); // swap when the tape enters the deck
  }
  cassUpdate(dt) {
    const b = this.boss; if (b.slowT > 0) { b.slowT -= dt; dt *= BALANCE.grenade.bossSlowMul; }
    const X = this.cassX(); X.targets = this.cassTargets(); X.L = this.L;
    if (b.state === "fight" && !this.rewinding()) { // record players / enemies / projectiles (never the boss)
      const pl = this._rwPl || (this._rwPl = []); let n = 0; for (const p of this.players()) if (this.alive(p) && p.body) { const o = pl[n] || (pl[n] = {}); o.id = p.id; o.b = p.body; o.h = p; n++; } pl.length = n;
      G.rwRecord(this.rwH, dt, pl, this.en, this.fbs, this.rings, this.grens, this.rockets);
    }
    G.S.boss = b; G.cassStep(b, dt, X);
    if (b.state === "dying" && b.dyingT > 1.9) this.bossShatter();
  }
  projArr() {
    return { fb: this.fbs.map((f) => [f.id, cm(f.x), cm(f.y), cm(f.z), cm(f.vx), cm(f.vy), cm(f.vz)]), rg: this.rings.map((r) => [cm(r.x), cm(r.z), cm(r.r), cm(r.spd), r.max, r.dmg ? 1 : 0]),
      gr: this.grens.map((g) => [g.id, g.p, g.g, cm(g.x), cm(g.y), cm(g.z), cm(g.vx), cm(g.vy), cm(g.vz), Math.round(g.t * 1000)]), rk: this.rockets.map((g) => [g.id, g.p, g.s, cm(g.x), cm(g.y), cm(g.z), cm(g.vx), cm(g.vy), cm(g.vz), Math.round(g.t * 1000)]) };
  }
  addRing(x, z, r, spd, max, dmg) { const g = { id: this.ringId++, x, z, r, spd, max, dmg, hit: new Set() }; this.rings.push(g); this.bc({ e: "rg", x: cm(x), z: cm(z), r: cm(r), s: cm(spd), mx: max, d: dmg ? 1 : 0, t: Math.round(now()) }); }
  fireball(b) {
    const ts = this.players().filter((p) => this.targetable(p)); const tp = ts.length ? pick(ts) : null; if (!tp) return; const q = tp.body;
    const m = b.mouth, lead = 0.45; const tx = q.x + q.vx * lead + rand(-1.5, 1.5), ty = q.y + 0.9 + rand(-0.3, 0.8), tz = q.z + q.vz * lead + rand(-1.5, 1.5);
    let dx = tx - m[0], dy = ty - m[1], dz = tz - m[2]; const dl = Math.hypot(dx, dy, dz) || 1, sp = b.enraged ? 18 : 15; dx /= dl; dy /= dl; dz /= dl;
    const f = { id: this.fbid++, x: m[0], y: m[1], z: m[2], vx: dx * sp, vy: dy * sp, vz: dz * sp, t: 0 }; this.fbs.push(f);
    this.bc({ e: "fb", i: f.id, x: cm(f.x), y: cm(f.y), z: cm(f.z), vx: cm(f.vx), vy: cm(f.vy), vz: cm(f.vz), t: Math.round(now()) });
  }
  explodeAt(f, r, dmg) {
    const x = f.x, y = Math.max(0.2, f.y), z = f.z; this.bc({ e: "fx", i: f.id, x: cm(x), y: cm(y), z: cm(z) });
    for (const p of this.players()) { if (!this.targetable(p)) continue; const q = p.body, d = Math.hypot(x - q.x, y - (q.y + 0.9), z - q.z);
      if (d < r && this.damagePlayer(p, dmg * (1 - (d / r) * 0.6), x, z, false)) { const k = (1 - d / r) * 7, dl = Math.hypot(q.x - x, q.z - z) || 1; q.vx += ((q.x - x) / dl) * k; q.vz += ((q.z - z) / dl) * k; q.vy += k * 0.5; q.ground = false; } }
    for (const e of this.en.slice()) { const de = Math.hypot(e.x - x, e.z - z); if (de < r * 0.8) this.damageEnemy(e, 60, (e.x - x) / (de || 1), (e.z - z) / (de || 1), 2, false, null, true); }
  }
  updateProjectiles(dt) {
    const L = this.L, sc = this.scale();
    for (let i = this.fbs.length - 1; i >= 0; i--) {
      const f = this.fbs[i]; f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      const h = G.cellH(L, Math.floor(f.x), Math.floor(f.z)); let hitP = false;
      for (const p of this.players()) if (this.targetable(p) && Math.hypot(f.x - p.body.x, f.y - (p.body.y + 0.9), f.z - p.body.z) < 0.9) hitP = true;
      if (f.y < 0.15 || (h > 0 && f.y < h) || hitP || f.t > 6 || (L.hasCeil && f.y > L.ceilH)) { this.fbs.splice(i, 1); this.explodeAt(f, 3.2, 26 * sc.dmg); }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.r += r.spd * dt; if (r.r > r.max) { this.rings.splice(i, 1); continue; }
      if (!r.dmg) continue;
      for (const p of this.players()) { if (!this.targetable(p) || r.hit.has(p.id)) continue; const q = p.body, d = Math.hypot(q.x - r.x, q.z - r.z);
        if (Math.abs(d - r.r) < 0.9 && q.y < 0.7) { r.hit.add(p.id); if (this.damagePlayer(p, r.dmg, r.x, r.z, false)) { q.vy = 6; q.ground = false; const k = 8 / (d || 1); q.vx += (q.x - r.x) * k; q.vz += (q.z - r.z) * k; } } }
    }
  }
  hitBoss(dmg, p, head) {
    const b = this.boss; if (!b || b.gone || b.state === "descend" || b.state === "dying" || G.cassInvuln(b)) return; // КАССЕТНИК: no damage while rewinding
    b.hp -= dmg; b.flash = 0.05; if (p) { p.stats.bossDmg += dmg; p.stats.score += Math.round(dmg * (head ? 1.5 : 1)); }
    this.rush.bossAcc += dmg; while (this.rush.bossAcc >= BALANCE.rush.bossDmgPer) { this.rush.bossAcc -= BALANCE.rush.bossDmgPer; this.addRush(1); }
    if (this.bhT !== this.tickN) { this.bhT = this.tickN; this.bc({ e: "bh" }); }
    if (b.hp <= 0) { b.hp = 0; b.state = "dying"; b.st = 0; b.dyingT = 0; b.laser = null; if (b.aim) { b.aim.on = false; b.attack = ""; } this.fbs.length = 0; this.bc({ e: "bd" }); }
  }
  bossShatter() {
    const b = this.boss; b.gone = true; const pts = 10000 * (this.loop + 1), ps = this.players().filter((p) => !p.spec);
    const share = Math.round(pts / Math.max(1, ps.length)); for (const p of ps) { p.stats.score += share; this.coin(p, BALANCE.coins.boss, "b"); }
    this.grens.length = 0; this.rockets.length = 0; // victory: the run goes on (next loop) - coins and LEVEL SHOP items stay until the run ends
    this.bc({ e: "bx", pts }); this.bseq = null;
    for (const e of this.en.slice()) this.killEnemy(e, 0, 0, false, null, true);
    this.results = { until: now() + NETCFG.resultsTime * 1000, votes: new Set() };
    this.bc({ e: "res", loop: this.loop, u: Math.round(this.results.until), st: this.statsTable(), ts: this.teamScore() });
  }
  // ---------- network snapshots ----------
  enemyDelta(full) {
    const out = [];
    for (const e of this.en) {
      const q = [e.id, cm(e.x), cm(e.y), cm(e.z), Math.round(e.yaw * 100), e.frozen && e.state >= 1 ? 4 : e.state, e.kind];
      const s = e.sent; if (full || !s || Math.abs(s[1] - q[1]) > 1 || Math.abs(s[3] - q[3]) > 1 || Math.abs(s[2] - q[2]) > 2 || Math.abs(s[4] - q[4]) > 1 || s[5] !== q[5]) { out.push(q); if (!full) e.sent = q; }
    }
    return out;
  }
  bossArr() {
    const b = this.boss; if (!b || b.gone) return 0; const lz = b.laser;
    if (b.kind === "cassette") { const t = this.snapT || now(), bm = b.aim, ps = b.pms || Math.round(t - b.pt * 1000); // tail 20+: kind, phase, pt, phase start / end (server ms), attack, attack time, target, beam, cursor
      return [cm(b.x), cm(b.y), cm(b.z), mr(b.yaw), mr(b.headYaw), mr(b.headPitch), 0, 0, 0, mr(b.charge), BSTATES.indexOf(b.state), Math.round(b.hp), b.max, b.enraged ? 1 : 0, 0, 0, 0, 0, mr(b.t), b.tgt || 0,
        1, G.CASS_PH.indexOf(b.phase), mr(b.pt), ps, ps + Math.round(G.cassDur(b, b.phase) * 1000), G.CASS_ATK.indexOf(b.attack), mr(b.ast), b.attackTarget || 0, cm(bm.tx), cm(bm.ty), cm(bm.tz), bm.on ? 1 : 0, mr(b.historyCursor)]; }
    return [cm(b.x), cm(b.y), cm(b.z), mr(b.yaw), mr(b.headYaw), mr(b.headPitch), mr(b.jaw), mr(b.armL), mr(b.armR), mr(b.charge), BSTATES.indexOf(b.state), Math.round(b.hp), b.max, b.enraged ? 1 : 0,
      lz ? (lz.on ? 2 : 1) : 0, lz ? cm(lz.tx) : 0, lz ? cm(lz.ty) : 0, lz ? cm(lz.tz) : 0, mr(b.t), b.tgt || 0];
  }
  playerArr(p) {
    const b = p.body; if (!b) return [p.id, 0, 0, 0, 0, 0, 16, 0, 1, 0, 0, p.cc | 0];
    const fl = (b.ground ? 1 : 0) | (b.slideT > 0 ? 2 : 0) | (p.downed ? 4 : 0) | (p.dead ? 8 : 0) | (p.spec ? 16 : 0) | (p.conn ? 0 : 32) | (p.w.rel > 0 ? 64 : 0) | (p.revive ? 128 : 0) | (p.inv > 0 ? 256 : 0) | (p.w.chg > 0 ? 512 : 0);
    return [p.id, cm(b.x), cm(b.y), cm(b.z), mr(b.yaw), mr(b.pitch), fl, Math.ceil(p.hp), p.w.cur, Math.ceil(p.bleed), p.rvBy || 0, p.cc | 0];
  }
  meArr(p) {
    const b = p.body; if (!b) return null;
    return [r4(b.x), r4(b.y), r4(b.z), r4(b.vx), r4(b.vy), r4(b.vz), b.ground ? 1 : 0, r4(b.coyote), r4(b.jbuf), r4(b.slideT), r4(b.slideCd), r4(b.sbuf), r4(b.airT), Math.round(p.hp * 10) / 10, p.inv > 0 ? r4(p.inv) : 0,
      (p.downed ? 1 : 0) | (p.dead ? 2 : 0) | (p.spec ? 4 : 0), r4(p.bleed), p.tp];
  }
  wArr(p) { const w = p.w; if (!w) return null; return [w.cur, w.next, r4(w.sw), r4(w.cd), w.mags[0], w.mags[1], r4(w.rel), r4(w.relDur), r4(w.heat), w.mags[2], w.own[2], r4(w.chg), w.gren, r4(w.gcd), w.prev, w.gn, w.rres | 0, w.water | 0, Math.ceil(w.armor || 0), w.take | 0, w.mags[3] | 0, w.own[3] | 0, w.rres3 | 0, w.own[1], w.sres, w.soda | 0, w.sodaZ | 0, w.own[4] | 0, w.mags[4] | 0, w.ares | 0]; }
  statsArr(p) { const s = p.stats || (p.stats = newStats()); return [s.kills, s.assists, Math.round(s.bossDmg), s.revives, s.combo, s.score, r4(Math.max(0, s.comboT)), s.maxCombo, s.downs]; }
  sharedSnap() {
    const t = this.snapT || now(); const si = this.shiftInfo();
    return '"st":' + Math.round(t) + ',"k":' + this.tickN + ',"pl":' + JSON.stringify(this.players().map((p) => this.playerArr(p))) + ',"en":' + JSON.stringify(this.enemyDelta(false)) + ',"b":' + JSON.stringify(this.bossArr()) +
      ',"ru":[' + Math.floor(this.rush.m * 10) / 10 + "," + Math.round(this.rush.until) + '],"sf":[' + si[0] + "," + si[1] + '],"ts":' + this.teamScore() + ',"ne":' + this.en.length + ',"sp":' + (this.shopOn() ? "[" + this.shop.at + "," + this.shop.end + "," + this.shop.n + "," + this.shop.sy + "," + this.shop.ds + "]" : "0") + (this.rewinding() ? ',"rw":' + JSON.stringify(this.projArr()) : "") + (++this.snapN % 15 === 1 ? ',"tb":' + JSON.stringify(this.statsTable()) : "");
  }
  personalSnap(p) {
    const rv = p.revive ? [p.revive.tid, r4(p.revive.t / BALANCE.reviveHold)] : 0;
    return '"ack":' + p.ack + ',"me":' + JSON.stringify(this.meArr(p)) + ',"w":' + JSON.stringify(this.wArr(p)) + ',"ms":' + JSON.stringify(this.statsArr(p)) + ',"rv":' + JSON.stringify(rv) + ',"cn":' + (p.coins | 0);
  }
  keyframe(p, why) {
    const t = this.snapT || now(); const pz = this.pend, w = this.wave, q = this.bseq;
    return { t: "kf", why: why || "", st: Math.round(t), t0: Math.round(this.t0), loop: this.loop, time: this.time, salt: this.salt, zone: this.zone,
      pend: pz ? { ti: pz.ti, at: pz.at, k: pz.kind, sent: pz.sent, seed: pz.sent ? pz.seed : 0, keeps: pz.sent ? pz.keeps.map((k) => [k.x, k.z]) : 0, h: pz.h || 0 } : 0,
      wave: w ? { phase: w.phase, start: w.start, end: w.end } : 0, bseq: q ? { phase: q.phase, warnAt: q.warnAt, at: q.at } : 0,
      en: this.enemyDelta(true), b: this.bossArr(), bmax: this.boss ? this.boss.max : 0, picks: this.picks.filter((k) => !k.taken.has(p.id)).map((k) => [k.id, cm(k.x), cm(k.y), cm(k.z), Math.round(k.t0)]),
      fbs: this.fbs.map((f) => [f.id, cm(f.x), cm(f.y), cm(f.z), cm(f.vx), cm(f.vy), cm(f.vz)]), rings: this.rings.map((r) => [cm(r.x), cm(r.z), cm(r.r), cm(r.spd), r.max, r.dmg ? 1 : 0]),
      results: this.results ? { u: Math.round(this.results.until), st: this.statsTable(), ts: this.teamScore() } : 0, defeat: this.defeat ? { u: Math.round(this.defeat.until), st: this.statsTable(), ts: this.teamScore() } : 0,
      ack: p.ack, me: this.meArr(p), w: this.wArr(p), ms: this.statsArr(p), pl: this.players().map((q2) => this.playerArr(q2)), ru: [this.rush.m, Math.round(this.rush.until)], sf: this.shiftInfo(),
      tape: this.tape ? [this.tape.id, cm(this.tape.x), cm(this.tape.y), cm(this.tape.z)] : 0, frz: this.frozen() ? Math.round(this.frz) : 0,
      gr: this.grens.map((g) => [g.id, g.p, g.g, cm(g.x), cm(g.y), cm(g.z), cm(g.vx), cm(g.vy), cm(g.vz), Math.round(g.t * 1000)]), rk: this.rockets.map((g) => [g.id, g.p, g.s, cm(g.x), cm(g.y), cm(g.z), cm(g.vx), cm(g.vy), cm(g.vz), Math.round(g.t * 1000)]), sp: this.shopOn() ? [this.shop.at, this.shop.end, this.shop.n] : 0, cn: p.coins | 0 };
  }
  gridRLE() { const a = this.L.topH, out = []; let prev = -1, n = 0; for (let i = 0; i < a.length; i++) { const v = Math.round(a[i] * 50); if (v === prev) n++; else { if (n) out.push(prev, n); prev = v; n = 1; } } out.push(prev, n); return out; }
}
const TR = { t: 0, kind: 0, ent: null, head: false }, EO = { x: 0, z: 0 };
const FFDX = [1, -1, 0, 0, 1, 1, -1, -1], FFDZ = [0, 0, 1, -1, 1, -1, 1, -1];
function r2(v) { return Math.round(v * 100) / 100; }
function dist2(a, b) { return Math.hypot(a.x - b.x, a.z - b.z, (a.y - b.y) * 0.5); }
function relocBody(run, p) { return p.body ? G.relocateBody(run.L, p.body) : false; }
module.exports = { Run, newStats, newBody, newWeapons, now, STEP_MS, TICK_DT, CMD_DT };
