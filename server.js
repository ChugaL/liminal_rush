#!/usr/bin/env node
// LIMINAL//RUSH co-op server: serves the single-file client over HTTP and hosts co-op rooms over WebSocket (/ws).
//   npm install && node server.js        PORT=8080 HOST=0.0.0.0 (defaults)
//   LR_DEBUG=1 enables test/debug commands, LR_LAG=ms / LR_JITTER=ms simulate network latency.
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
let WebSocketServer;
try { ({ WebSocketServer } = require("ws")); } catch (e) { console.error("[liminal] package 'ws' is missing — run: npm install"); process.exit(1); }
const G = require("./server/shared");
const { Run, newStats, now } = require("./server/sim");
const { NETCFG, NET_PROTO, ROOM_ALPHABET, IB } = G;
const PORT = +process.env.PORT || NETCFG.port, HOST = process.env.HOST || "0.0.0.0", DEBUG = process.env.LR_DEBUG === "1";
const LAG = +process.env.LR_LAG || 0, JITTER = +process.env.LR_JITTER || 0, QUIET = process.env.LR_QUIET === "1";
const INDEX = path.join(__dirname, "index.html");
// (re)build index.html when it is missing or older than the sources (e.g. a new version unpacked over an old folder:
// the server simulates the new src/*.js while a stale client would run the old code)
function clientStale() {
  if (!fs.existsSync(INDEX)) return true;
  try { const t = fs.statSync(INDEX).mtimeMs, src = path.join(__dirname, "src"); return [path.join(__dirname, "index.src.html"), ...fs.readdirSync(src).filter((f) => f.endsWith(".js")).map((f) => path.join(src, f))].some((f) => fs.statSync(f).mtimeMs > t + 1000); }
  catch (e) { return false; } // packaged build without sources
}
if (clientStale()) { try { require("./build.js").build(); } catch (e) { console.error("[liminal] build failed:", e.message); } }
let buildStamp = "", buildStampMtime = -1;
function currentBuild() {
  try { const mt = fs.statSync(INDEX).mtimeMs; if (mt !== buildStampMtime) { const m = /name="lr-build" content="([0-9a-z]+)"/.exec(fs.readFileSync(INDEX, "utf8")); buildStamp = m ? m[1] : "dev"; buildStampMtime = mt; } return buildStamp; }
  catch (e) { return "dev"; }
}
const log = (...a) => { if (!QUIET) console.log(new Date().toISOString().slice(11, 19), ...a); };
const STATS = { started: Date.now(), ticks: 0, tickMs: 0, tickMax: 0, msgsIn: 0, msgsOut: 0, bytesOut: 0, dropped: 0, errors: 0, lastError: "", rejectedFull: 0, joins: 0, resumes: 0 };

// ---------------- rooms ----------------
const rooms = new Map();
function makeCode() { for (;;) { let c = ""; for (let i = 0; i < 5; i++) c += ROOM_ALPHABET[crypto.randomInt(ROOM_ALPHABET.length)]; if (!rooms.has(c)) return c; } }
function cleanName(n) { n = String(n || "").toUpperCase().replace(/[^A-Z0-9_\-А-ЯЁ]/g, "").slice(0, NETCFG.nameMax); return n || "PLAYER"; }
class Room {
  constructor(code) { this.code = code; this.players = new Map(); this.arr = []; this.state = "lobby"; this.debug = DEBUG; this.run = null; this.nextId = 1; this.hostId = 0; this.startAt = 0; this.created = now(); }
  list() { return this.arr; }
  byId(id) { return this.players.get(id); }
  refresh() { this.arr = [...this.players.values()]; }
  addPlayer(ws, name, look, up) {
    let n = cleanName(name), base = n, k = 2; const names = new Set(this.arr.map((p) => p.name)); while (names.has(n)) n = (base.slice(0, NETCFG.nameMax - 1) + k++).slice(0, NETCFG.nameMax);
    const want = G.lookClean(look), lk = G.lookAssign(want, this.arr.map((q) => q.look));
    const p = { id: this.nextId++, look: lk, name: n, token: crypto.randomBytes(12).toString("hex"), ws, conn: true, ready: false, spec: this.state === "run", ping: 0, ev: [], q: [], budget: 0, ack: -1, lastSeq: -1, up: G.upClean(up),
      body: null, w: null, stats: newStats(), hp: 100, inv: 0, downed: false, dead: false, bleed: 0, tp: 0, revive: null, rvBy: 0, rvT: 0, dcAt: 0, pingT: 0, voted: false, kfSent: false, joined: now(), god: false,
      coins: 0 }; // run-only coins (LEVEL SHOP): earned and spent inside one run, never stored
    p.lkNote = want.g >= 0 && want.g !== lk.g ? [want.g, lk.g] : null;
    this.players.set(p.id, p); this.refresh(); if (!this.hostId || !this.players.get(this.hostId)) this.hostId = p.id;
    return p;
  }
  removePlayer(p, why) {
    this.players.delete(p.id); this.refresh();
    if (this.hostId === p.id) this.migrateHost();
    this.broadcastMsg(p.name + (why === "timeout" ? " TIMED OUT" : " LEFT"), why === "timeout" ? "timeout" : "left", p.name);
    if (this.run) { for (const e of this.run.en) if (e.tgt === p.id) e.tgt = 0; this.run.ff.delete(p.id); this.run.bc({ e: "pl-", p: p.id }); }
    this.sendRoom();
  }
  migrateHost() {
    const c = this.arr.filter((q) => q.conn).sort((a, b) => a.joined - b.joined)[0] || this.arr[0];
    this.hostId = c ? c.id : 0; if (c) { this.broadcastMsg(c.name + " IS NOW HOST", "host", c.name); log(`[${this.code}] host -> ${c.name}`); }
  }
  // k = message code (client localizes it), n = player name; txt stays as an English fallback for logs/old clients
  broadcastMsg(txt, k, n) { const m = { txt, k: k || "", n: n || "" }; if (this.run) this.run.bc(Object.assign({ e: "msg" }, m)); else for (const p of this.arr) send(p, Object.assign({ t: "msg" }, m)); }
  // lobby look change: glow stays unique (taken -> nearest free colour), suit/head are free
  setLook(p, want) { const w = G.lookClean(want), lk = G.lookAssign(w, this.arr.filter((q) => q !== p).map((q) => q.look)); const ch = lk.b !== p.look.b || lk.g !== p.look.g || lk.v !== p.look.v; p.look = lk; if (w.g >= 0 && w.g !== lk.g) p.lkNote = [w.g, lk.g]; return ch; }
  // the wanted glow colour was taken -> tell that player which one they got
  lookNote(p) { if (p.lkNote && p.conn) send(p, { t: "lk", w: p.lkNote[0], g: p.lkNote[1] }); p.lkNote = null; }
  roomMsg(p) {
    return { t: "room", code: this.code, you: p.id, token: p.token, host: this.hostId, st: this.state, max: NETCFG.maxPlayers, v: NET_PROTO, debug: this.debug ? 1 : 0,
      pl: this.arr.map((q) => ({ id: q.id, n: q.name, c: q.look.g, b: q.look.b, v: q.look.v, r: q.ready ? 1 : 0, cn: q.conn ? 1 : 0, pg: q.ping | 0, h: q.id === this.hostId ? 1 : 0, sp: q.spec ? 1 : 0 })) };
  }
  sendRoom() { for (const p of this.arr) if (p.conn) send(p, this.roomMsg(p)); }
  allReady() { const c = this.arr.filter((p) => p.conn); return c.length > 0 && c.every((p) => p.ready); }
  // a new run: everybody starts with 0 coins and no LEVEL SHOP items
  startRun(by) {
    if (this.state === "run") return; this.state = "run"; this.startAt = 0;
    for (const p of this.arr) { p.spec = false; p.stats = newStats(); p.w = null; p.coins = 0; p.ready = false; p.q.length = 0; p.ack = -1; p.lastSeq = -1; p.ev.length = 0; p.voted = false; }
    this.run = new Run(this); log(`[${this.code}] run started by ${by} with ${this.arr.length} player(s)`);
    this.sendRoom(); this.sendKeyframes("start");
  }
  toLobby() {
    // back to the lobby = the run is over: coins and LEVEL SHOP items are gone
    for (const p of this.arr) { p.w = null; p.coins = 0; }
    this.state = "lobby"; this.run = null; for (const p of this.arr) { p.ready = false; p.spec = false; p.kfSent = false; } this.sendRoom(); log(`[${this.code}] back to lobby`);
  }
  sendKeyframes(why) { for (const p of this.arr) this.sendKeyframe(p, why); }
  sendKeyframe(p, why) { if (!this.run || !p.conn) return; p.q.length = 0; p.ev.length = 0; p.ack = -1; p.lastSeq = -1; p.budget = 0; send(p, this.run.keyframe(p, why)); p.kfSent = true; }
  // per-tick network flush: events every tick, personalised snapshots at snapHz
  flush(snap) {
    const run = this.run; const bev = run.ev.length ? run.ev.map((e) => JSON.stringify(e)).join(",") : ""; run.ev.length = 0;
    const shared = snap ? run.sharedSnap() : null;
    for (const p of this.arr) {
      if (!p.conn || !p.kfSent) { p.ev.length = 0; continue; }
      const pev = p.ev.length ? p.ev.map((e) => JSON.stringify(e)).join(",") : ""; p.ev.length = 0;
      const evs = bev && pev ? bev + "," + pev : bev || pev;
      if (snap) { let ps; try { ps = run.personalSnap(p); } catch (e) { STATS.errors++; STATS.lastError = String(e && e.stack || e).slice(0, 400); ps = '"ack":' + p.ack + ',"me":null,"w":null,"ms":null,"rv":0'; }
        send(p, '{"t":"s",' + shared + "," + ps + (evs ? ',"ev":[' + evs + "]" : "") + "}"); }
      else if (evs) send(p, '{"t":"e","st":' + Math.round(run.snapT || now()) + ',"ev":[' + evs + "]}");
    }
  }
}

// ---------------- transport ----------------
function rawSend(ws, str) { if (ws && ws.readyState === 1) { ws.send(str); STATS.msgsOut++; STATS.bytesOut += str.length; } }
function send(p, msg) {
  const ws = p && p.ws; if (!ws) return; const str = typeof msg === "string" ? msg : JSON.stringify(msg);
  if (LAG > 0 || JITTER > 0) { const t = Math.max(ws._lagT || 0, Date.now() + LAG + Math.random() * JITTER); ws._lagT = t; setTimeout(() => rawSend(ws, str), t - Date.now()); }
  else rawSend(ws, str);
}
function sendWs(ws, msg) { send({ ws }, msg); }
function err(ws, code, msg) { sendWs(ws, { t: "err", code, msg }); }

const server = http.createServer((req, res) => {
  const url = (req.url || "/").split("?")[0];
  if (url === "/" || url === "/index.html") {
    fs.readFile(INDEX, (e, data) => { if (e) { res.writeHead(500); res.end("index.html missing"); return; }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0", "Pragma": "no-cache", "Expires": "0", "X-LR-Build": currentBuild() });
      res.end(data); });
  } else if (url === "/version") {
    res.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" }); res.end(currentBuild());
  } else if (url === "/stats" || url === "/health") {
    const rs = [...rooms.values()].map((r) => ({ code: r.code, state: r.state, players: r.arr.map((p) => ({ id: p.id, name: p.name, conn: p.conn, spec: p.spec, ping: p.ping | 0, hp: Math.round(p.hp), downed: p.downed, dead: p.dead, kills: p.stats.kills, coins: p.coins | 0,
      inv: p.w ? { rail: p.w.own[2] ? p.w.mags[2] : 0, rres: p.w.rres | 0, gren: p.w.gren | 0, water: p.w.water | 0, armor: Math.ceil(p.w.armor || 0), take: p.w.take | 0 } : null, pos: p.body ? [Math.round(p.body.x * 100) / 100, Math.round(p.body.z * 100) / 100] : null })),
      run: r.run ? { ti: r.run.ti, loop: r.run.loop, steps: Math.round(r.run.steps), enemies: r.run.en.length, boss: r.run.boss ? { st: r.run.boss.state, hp: Math.round(r.run.boss.hp), max: r.run.boss.max } : null, wave: r.run.wave ? r.run.wave.phase : -1, results: !!r.run.results, defeat: !!r.run.defeat, rush: Math.round(r.run.rush.m), time: Math.round(r.run.time),
        pend: r.run.pend ? r.run.pend.ti : -1, pendK: r.run.pend ? r.run.pend.kind : "", bseq: !!r.run.bseq, team: r.run.teamSize(), scale: r.run.scale(),
        shop: r.run.shop ? { at: r.run.shop.at, end: r.run.shop.end, n: r.run.shop.n, on: r.run.shopOn() } : null, shopIn: r.run.shopIn, shops: r.run.shops, count: r.run.cyc.count } : null }));
    res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
    res.end(JSON.stringify({ ok: true, proto: NET_PROTO, uptime: Math.round((Date.now() - STATS.started) / 1000), stats: STATS, mem: Math.round(process.memoryUsage().rss / 1048576), rooms: rs }));
  } else { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("not found"); }
});
const wss = new WebSocketServer({ server, path: NETCFG.path, maxPayload: NETCFG.maxMsgBytes });
wss.on("connection", (ws, req) => {
  ws._meta = { room: null, p: null, tokens: NETCFG.msgBurst, t: Date.now(), viol: 0 };
  ws.on("message", (data, isBinary) => {
    if (isBinary) return; const m = ws._meta, t = Date.now();
    m.tokens = Math.min(NETCFG.msgBurst, m.tokens + ((t - m.t) / 1000) * NETCFG.msgRate); m.t = t;
    if (m.tokens < 1) { STATS.dropped++; if (++m.viol > 300) ws.close(4008, "rate limit"); return; } m.tokens -= 1;
    let msg; try { msg = JSON.parse(data.toString()); } catch (e) { return; }
    if (!msg || typeof msg.t !== "string") return; STATS.msgsIn++;
    const go = () => { try { handle(ws, msg); } catch (e) { STATS.errors++; STATS.lastError = String(e && e.stack || e).slice(0, 400); console.error("[liminal] handler error", e); } };
    if (LAG > 0 || JITTER > 0) { const d = Math.max(ws._inT || 0, Date.now() + LAG + Math.random() * JITTER); ws._inT = d; setTimeout(go, d - Date.now()); } else go();
  });
  ws.on("close", () => onClose(ws));
  ws.on("error", () => {});
});
function attach(ws, room, p) { ws._meta.room = room; ws._meta.p = p; p.ws = ws; p.conn = true; }
function onClose(ws) {
  const { room, p } = ws._meta; if (!room || !p || p.ws !== ws) return;
  p.conn = false; p.ws = null; p.dcAt = now(); p.q.length = 0; p.revive = null; p.kfSent = false;
  log(`[${room.code}] ${p.name} disconnected (grace ${NETCFG.reconnectGrace}s)`);
  if (room.hostId === p.id) room.migrateHost();
  room.broadcastMsg(p.name + " DISCONNECTED", "dc", p.name); room.sendRoom();
}
const fin = (v, a, b) => typeof v === "number" && isFinite(v) && v >= a && v <= b;
function handle(ws, msg) {
  const meta = ws._meta, room = meta.room, p = meta.p;
  switch (msg.t) {
    case "p": sendWs(ws, { t: "po", c: msg.c, s: Math.round(now() * 10) / 10 }); if (p && fin(msg.rtt, 0, 10000)) p.ping = msg.rtt; return;
    case "create": case "join": case "resume": {
      if (msg.v !== NET_PROTO) return err(ws, "ver", "PROTOCOL MISMATCH (SERVER v" + NET_PROTO + ")");
      if (room) return;
      if (msg.t === "create") { const r = new Room(makeCode()); rooms.set(r.code, r); const np = r.addPlayer(ws, msg.name, msg.look, msg.up); attach(ws, r, np); STATS.joins++; log(`[${r.code}] created by ${np.name}`); r.sendRoom(); return; }
      const code = String(msg.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6); const r = rooms.get(code);
      if (!r) return err(ws, "nf", "ROOM " + (code || "?") + " NOT FOUND");
      if (msg.t === "resume") {
        const q = r.arr.find((x) => x.token === msg.token);
        if (!q) return err(ws, "resume", "SESSION EXPIRED");
        if (q.ws && q.ws !== ws) { try { q.ws._meta.p = null; q.ws.close(4001, "replaced"); } catch (e) {} }
        attach(ws, r, q); STATS.resumes++; log(`[${r.code}] ${q.name} reconnected`); if (msg.up) q.up = G.upClean(msg.up); r.broadcastMsg(q.name + " RECONNECTED", "recon", q.name); r.sendRoom(); if (r.run) r.sendKeyframe(q, "resume"); return;
      }
      if (r.arr.length >= NETCFG.maxPlayers) { STATS.rejectedFull++; return err(ws, "full", "ROOM " + code + " IS FULL (" + r.arr.length + "/" + NETCFG.maxPlayers + ")"); }
      const np = r.addPlayer(ws, msg.name, msg.look, msg.up); attach(ws, r, np); STATS.joins++; log(`[${r.code}] ${np.name} joined${np.spec ? " as spectator" : ""}`);
      r.broadcastMsg(np.name + (np.spec ? " JOINED (SPECTATING UNTIL NEXT SHIFT)" : " JOINED"), np.spec ? "joinsp" : "join", np.name); r.sendRoom(); r.lookNote(np); if (r.run) r.sendKeyframe(np, "join"); return;
    }
  }
  if (!room || !p) return;
  const run = room.run, isHost = room.hostId === p.id;
  switch (msg.t) {
    case "cheats":
      if (!isHost) return err(ws, "cheats_host", "ONLY THE HOST CAN CHANGE ROOM CHEATS");
      if (room.state !== "lobby") return err(ws, "cheats_lobby", "CHANGE ROOM CHEATS IN THE LOBBY");
      if (typeof msg.on !== "boolean") return err(ws, "cheats_value", "CHEATS MUST BE TRUE OR FALSE");
      room.debug = msg.on;
      if (!room.debug) for (const q of room.arr) q.god = false;
      room.sendRoom(); return;
    case "ready": if (room.state !== "lobby") return; p.ready = !!msg.on; room.sendRoom(); if (room.allReady()) room.startAt = now() + 700; else room.startAt = 0; return;
    case "look": if (room.state !== "lobby") return; if (room.setLook(p, msg)) room.sendRoom(); else send(p, room.roomMsg(p)); room.lookNote(p); return;
    case "up": p.up = G.upClean(msg.u); return; // permanent progression: client reports the pick, applied by the next run
    case "start": if (isHost && room.state === "lobby") room.startRun(p.name); return;
    case "leave": { const r = room; meta.room = null; meta.p = null; p.ws = null; p.conn = false; r.removePlayer(p, "leave"); return; }
    case "lobby": if (isHost && room.state === "run") room.toLobby(); return;
    case "c": {
      if (!run || !p.kfSent || !Array.isArray(msg.c) || msg.c.length > NETCFG.maxCmdsPerMsg || !Number.isInteger(msg.s)) return;
      const vt = fin(msg.vt, 0, 1e13) ? msg.vt : now();
      for (let i = 0; i < msg.c.length; i++) {
        const c = msg.c[i], seq = msg.s + i; if (!Array.isArray(c) || seq <= p.lastSeq) continue;
        let [b, yaw, pitch] = c; if (!Number.isInteger(b) || b < 0 || b > G.IB_ALL || !fin(yaw, -1e4, 1e4) || !fin(pitch, -3, 3)) continue;
        yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); pitch = Math.max(-1.53, Math.min(1.53, pitch));
        p.q.push({ seq, b, yaw, pitch, vt: vt + i * (1000 / NETCFG.cmdHz) }); p.lastSeq = seq;
      }
      while (p.q.length > NETCFG.cmdQueueMax) { const a = p.q.shift(); p.ack = a.seq; }
      return;
    }
    case "pi": {
      if (!run || p.spec || !p.body || !fin(msg.x, -10, 70) || !fin(msg.y, -5, 40) || !fin(msg.z, -10, 70)) return; const t = now(); if (t - p.pingT < G.BALANCE.pingCooldown * 1000) return; p.pingT = t;
      if (Math.hypot(msg.x - p.body.x, msg.z - p.body.z) > 95) return; run.bc({ e: "pi", p: p.id, x: Math.round(msg.x * 100), y: Math.round(msg.y * 100), z: Math.round(msg.z * 100), k: msg.k ? 1 : 0 }); return;
    }
    case "ru": if (run) run.activateRush(p); return;
    case "nx": if (run && (run.results || run.defeat)) { const s = run.results ? run.results.votes : run.defeat.votes; s.add(p.id); if (isHost && run.results) run.results.force = !!msg.force; run.bc({ e: "vt", p: p.id }); } return;
    case "gridreq": if (run) send(p, { t: "grid", ti: run.ti, h: run.zone.h, d: run.gridRLE() }); return;
    case "buy": if (run) { if (run.buy(p, msg.s)) log(`[${room.code}] ${p.name} bought ${G.shopSlotKey(msg.s)} (${p.coins} left)`); } return; // LEVEL SHOP (validated by the run)
    case "use": if (run && msg.k === "tape" && Number.isInteger(msg.i)) run.useTape(p, msg.i); return; // [E] on the LOST TAPE
    case "dbg": if (!room.debug) return;
      if (run) { debugCmd(room, run, p, msg); send(p, { t: "dbgs", god: !!p.god, all: room.arr.every((q) => q.god), ns: !!run.noSpawn, hold: !!run.cyc.hold, tf: !!run.tapeForce }); } return;
  }
}
function debugCmd(room, run, p, m) {
  const c = run.cyc, G2 = G;
  // scene commands never stack on a pending change, wave, boss sequence, shop or results screen
  const calm = !run.pend && !run.wave && !run.bseq && !run.results && !run.shop && !run.defeat;
  switch (m.cmd) {
    case "state": break; // the caller always answers with the toggle state
    case "god": p.god = !!m.on; break;
    case "godall": for (const q of room.arr) q.god = !!m.on; break;
    case "nospawn": run.noSpawn = !!m.on; break;
    case "killall": for (const e of run.en.slice()) run.killEnemy(e, 0, 0, false, null, true); break;
    case "hold": G.sceneHold(run, m.on !== false); if (run.cyc.hold && run.pend && run.pend.kind === "shopx") { run.pend = null; run.bc({ e: "zh" }); } break; // tests: keep the current zone (no regular changes) / release
    case "skip": run.dbgSkip(); break;
    case "zone": if (calm) { const at = Math.ceil(run.steps) + G2.NETCFG.countdownSteps + 1; run.schedZone(m.ti | 0, at, "shift"); } break;
    case "wave": if (calm) { c.count = c.waveAt - 1; c.next = run.bar() + 1; run.ensureLead(); } break;
    case "boss": if (calm) { if (m.kind !== undefined) run.bossForce = m.kind === "cassette" || m.kind === "archon" ? m.kind : null; c.count = c.bossAt - 1; c.next = run.bar() + 1; run.ensureLead(); } break;
    case "cassph": if (run.boss && G2.CASS_PH.includes(m.ph)) { G2.S.boss = run.boss; G2.cassJump(run.boss, m.ph, run.cassX()); } break; // tests: jump the КАССЕТНИК FSM
    case "bosshp": if (run.boss && run.boss.state !== "descend" && !run.boss.gone && run.boss.state !== "dying") { run.boss.hp = Math.max(1, run.boss.max * (+m.f || 0.1)); } break;
    case "hurt": if (p.body) { const inv = p.inv; p.inv = 0; run.damagePlayer(p, +m.a || 10, p.body.x + 1, p.body.z, false); if (p.inv <= 0) p.inv = inv; } break;
    case "down": { const q = m.p ? room.byId(m.p) : p; if (q && run.alive(q)) { q.inv = 0; q.god = false; run.damagePlayer(q, 999, q.body.x + 1, q.body.z, false); } break; }
    case "downall": for (const q of room.arr) if (run.alive(q)) { q.inv = 0; q.god = false; run.damagePlayer(q, 999, q.body.x + 1, q.body.z, false); } break;
    case "rush": run.rush.m = G2.BALANCE.rush.max; break;
    case "cycle": c.count = 0; c.waveAt = 90; c.bossAt = 99; break;
    case "tp": if (p.body && fin(m.x, 1, 55) && fin(m.z, 1, 55)) { p.body.x = m.x; p.body.z = m.z; p.body.y = 0; G2.relocateBody(run.L, p.body); p.tp++; } break;
    case "spawn": { if (!p.body) break; const n = Math.min(20, m.n | 0 || 1), d = +m.d || 6; for (let i = 0; i < n; i++) { const a = p.body.yaw + (Math.random() - 0.5); const x = p.body.x - Math.sin(a) * d, z = p.body.z - Math.cos(a) * d; if (run.L.free(Math.floor(x), Math.floor(z))) run.spawnEnemy(m.k | 0, x, z, false); } break; }
    case "results": if (run.results) run.results.until = 0; break;
    case "tape": { // spawn the cassette m.d metres in front of the player (searches around for a free floor cell); d:0 = right on the player
      const b = p.body; if (!b) break; const d = m.d === undefined ? 4 : +m.d || 0; let x = b.x, z = b.z;
      if (d > 0) for (let k = 0; k < 16; k++) { const a = b.yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4, tx = G2.clamp(b.x - Math.sin(a) * d, 1.5, G2.LEVEL_N - 1.5), tz = G2.clamp(b.z - Math.cos(a) * d, 1.5, G2.LEVEL_N - 1.5);
        if (G2.cellH(run.L, Math.floor(tx), Math.floor(tz)) <= 0.45) { x = tx; z = tz; break; } }
      run.tapeClear(); run.tapePut(x, Math.max(0, G2.cellH(run.L, Math.floor(x), Math.floor(z))), z); if (m.grab && run.tape) run.useTape(p, run.tape.id); break; } // grab:1 = as if E was pressed
    case "tapeforce": run.tapeForce = !!m.on; break;
    case "coins": p.coins = G.coinClean(m.v !== undefined ? m.v : (p.coins | 0) + (+m.d || 0)); break;
    // LEVEL SHOP: make the next regular zone change the shop (at:1 = as soon as possible) / close the open shop early
    case "shop": if (run.shop || (run.pend && run.pend.kind === "shop")) break; run.shopIn = 1; if (m.now && calm) { c.next = run.bar() + 1; run.ensureLead(); } break;
    case "shopend": if (run.shop && !run.pend) run.shop.end = Math.ceil(run.steps) + G2.NETCFG.countdownSteps + 2; break;
    case "bleed": { const q = m.p ? room.byId(m.p) : p; if (q && q.downed) q.bleed = Math.max(0.05, +m.s || 0.2); break; } // shorten a DOWNED player's bleed-out to m.s seconds ("t" is the packet type)
    case "items": if (p.w) { const n = Math.min(10, m.n | 0 || 1); for (let i = 0; i < n; i++) G.wGive(p.w, String(m.k || "")); } break;
  }
}
// ---------------- main loop: fixed tick, drift-compensated ----------------
const TICK_MS = 1000 / NETCFG.tickHz, SNAP_EVERY = Math.max(1, Math.round(NETCFG.tickHz / NETCFG.snapHz));
let acc = 0, last = now(), tickNo = 0;
setInterval(() => {
  const t = now(); acc += t - last; last = t; if (acc > 250) acc = TICK_MS; // never spiral
  while (acc >= TICK_MS) {
    acc -= TICK_MS; tickNo++; const t0 = now(), tIdeal = t - acc; // ideal tick time: snapshots carry an evenly spaced clock
    for (const r of rooms.values()) {
      if (r.state === "lobby" && r.startAt && now() >= r.startAt) { if (r.allReady()) r.startRun("ready"); else r.startAt = 0; }
      if (!r.run) continue;
      try { r.run.snapT = tIdeal; r.run.tick(); r.flush(tickNo % SNAP_EVERY === 0); }
      catch (e) { STATS.errors++; STATS.lastError = String(e && e.stack || e).slice(0, 400); if (STATS.errors < 20) console.error("[liminal] tick error", e); }
    }
    const ms = now() - t0; STATS.ticks++; STATS.tickMs = STATS.tickMs * 0.98 + ms * 0.02; STATS.tickMax = Math.max(STATS.tickMax, ms);
  }
}, 4);
// housekeeping: reconnect grace expiry, empty rooms, periodic room info (pings) and scoreboard
setInterval(() => {
  const t = now();
  for (const r of [...rooms.values()]) {
    for (const p of r.arr.slice()) if (!p.conn && t - p.dcAt > NETCFG.reconnectGrace * 1000) { log(`[${r.code}] ${p.name} removed after grace`); r.removePlayer(p, "timeout"); }
    if (!r.arr.length) { rooms.delete(r.code); log(`[${r.code}] closed`); continue; }
    r.sendRoom();
  }
}, 1000);
server.listen(PORT, HOST, () => {
  const ifs = require("os").networkInterfaces(), lan = [];
  for (const k in ifs) for (const a of ifs[k] || []) if (a.family === "IPv4" && !a.internal) lan.push(a.address);
  console.log(`LIMINAL//RUSH co-op server v${NET_PROTO} on http://localhost:${PORT}` + (lan.length ? "  LAN: " + lan.map((a) => "http://" + a + ":" + PORT).join(" ") : "") + (DEBUG ? "  [debug]" : "") + (LAG ? `  [lag ${LAG}±${JITTER}ms]` : ""));
});
module.exports = { rooms, server };
