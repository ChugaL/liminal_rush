// Headless co-op bot clients for automated multiplayer tests (real WebSocket clients speaking the game protocol).
import WebSocket from "ws";
import { createRequire } from "module";
const SHARED = createRequire(import.meta.url)("../server/shared.js");
export const PROTO = SHARED.NET_PROTO; // hello messages always carry the current protocol version
const IB = SHARED.IB; export const IBITS = IB;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export class Bot {
  constructor(url, name, opts = {}) {
    this.url = url; this.name = name; this.opts = opts; this.room = null; this.errors = []; this.msgs = 0; this.bytes = 0; this.events = []; this.evCount = {};
    this.en = new Map(); this.pl = new Map(); this.me = null; this.w = null; this.ms = null; this.seq = 0; this.pend = []; this.off = 0; this.rtt = 0; this.bestRtt = 1e9;
    this.brain = opts.brain || "fight"; this.kf = null; this.snapN = 0; this.lastSnap = 0; this.ti = -1; this.zoneSwaps = []; this.boss = null; this.closed = false; this.useHeld = false; this.extraBits = 0;
  }
  connect() {
    return new Promise((res, rej) => {
      const ws = (this.ws = new WebSocket(this.url)); this.closed = false;
      ws.on("open", () => { res(); this.pingTimer = setInterval(() => this.send({ t: "p", c: performance.now(), rtt: Math.round(this.rtt) }), 500); });
      ws.on("error", (e) => { this.errors.push("ws:" + e.message); rej(e); });
      ws.on("close", (c) => { this.closed = true; clearInterval(this.pingTimer); clearInterval(this.cmdTimer); this.closeCode = c; });
      ws.on("message", (d) => { this.msgs++; this.bytes += d.length; let m; try { m = JSON.parse(d.toString()); } catch (e) { this.errors.push("json"); return; } try { this.onMsg(m); } catch (e) { this.errors.push("handler:" + e.message); } });
    });
  }
  send(m, raw) { if (!raw && m && (m.t === "create" || m.t === "join" || m.t === "resume")) m = Object.assign({}, m, { v: PROTO }); if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  sNow() { return performance.now() + this.off; }
  wait(pred, ms = 10000, step = 50) { return new Promise((res, rej) => { const t0 = Date.now(); const h = setInterval(() => { let ok = false; try { ok = pred(this); } catch (e) {} if (ok) { clearInterval(h); res(true); } else if (Date.now() - t0 > ms) { clearInterval(h); rej(new Error(this.name + ": timeout waiting " + pred.toString().slice(0, 90))); } }, step); }); }
  onMsg(m) {
    if (m.t === "po") { const t = performance.now(), rtt = t - m.c; this.rtt = rtt; if (rtt < this.bestRtt + 5) { this.bestRtt = Math.min(this.bestRtt, rtt); this.off = m.s + rtt / 2 - t; } return; }
    if (m.t === "err") { this.lastErr = m; return; }
    if (m.t === "room") { this.room = m; this.token = m.token; this.id = m.you; this.lo = m.lo; return; }
    if (m.t === "msg") { this.lastMsg = m; return; }
    if (m.t === "kf") { this.tape = m.tape || null; this.frz = m.frz || 0; this.kf = m; this.ti = m.zone.ti; this.en.clear(); for (const e of m.en) this.en.set(e[0], e); this.applySnap(m); this.seq = 0; this.pend.length = 0; this.startCmds(); this.results = m.results || null; this.defeat = m.defeat || null; return; }
    if (m.t === "s") { this.snapN++; this.lastSnap = Date.now(); this.applySnap(m); if (m.en) for (const e of m.en) this.en.set(e[0], e); }
    if (m.ev) for (const e of m.ev) this.onEv(e);
  }
  applySnap(m) {
    if (m.cn !== undefined) this.coins = m.cn; if (m.sp !== undefined) this.sp = m.sp || 0; // v1.4: run coins + LEVEL SHOP [at, end(, n)] or 0
    if (m.me) this.me = m.me; if (m.w) this.w = m.w; if (m.ms) this.ms = m.ms; if (m.ack !== undefined) this.ack = m.ack; if (m.ru) this.rush = m.ru; if (m.sf) this.sf = m.sf; this.rv = m.rv;
    if (m.pl) { this.pl.clear(); for (const p of m.pl) this.pl.set(p[0], p); }
    if (m.b !== undefined) this.boss = m.b || null;
  }
  onEv(e) {
    this.evCount[e.e] = (this.evCount[e.e] || 0) + 1; if (this.opts.keepEvents) this.events.push(e);
    switch (e.e) {
      case "es": this.en.set(e.i, [e.i, e.x, e.y, e.z, 0, e.em ? 0 : 1]); break;
      case "ek": case "er": this.en.delete(e.i); break;
      case "zs": this.ti = e.ti; this.zoneSwaps.push({ ti: e.ti, at: e.at, k: e.k, sp: e.sp, n: e.n, sy: e.sy, ds: e.ds, t: Date.now() }); if (e.k === "shop") this.sp = e.sp; else if (e.k === "shopx") this.sp = 0; break;
      case "buy": (this.buys || (this.buys = [])).push(e); if (e.c !== undefined) this.coins = e.c; break;
      case "bt": (this.bts || (this.bts = [])).push(e); break;
      case "cn": this.coinEv = (this.coinEv || 0) + e.n; break;
      case "res": this.results = e; break; case "nx": this.results = null; break;
      case "def": this.defeat = e; break;
      case "tp": this.tape = [e.i, e.x, e.y, e.z]; break; case "tg": this.tape = null; this.frz = e.u; this.tapeBy = e.p; break; case "tx": this.tape = null; break;
    }
  }
  startCmds() {
    clearInterval(this.cmdTimer); let batch = [], first = 0, n = 0;
    this.cmdTimer = setInterval(() => {
      for (let k = 0; k < 2; k++) { const c = this.think(); if (!batch.length) first = this.seq; batch.push(c); this.seq++; }
      if (++n % 1 === 0) { this.send({ t: "c", s: first, c: batch, vt: Math.round(this.sNow() - 110) }); batch = []; }
    }, 1000 / 30);
  }
  pos() { return this.me ? { x: this.me[0], y: this.me[1], z: this.me[2] } : null; }
  think() {
    const me = this.pos(); if (!me || this.brain === "idle") return [this.extraBits, this.yaw || 0, this.pitch || 0];
    let b = this.extraBits; this.t = (this.t || 0) + 1;
    // revive downed teammates first
    let down = null, dd = 1e9;
    for (const p of this.pl.values()) if (p[0] !== this.id && p[6] & 4) { const d = Math.hypot(p[1] / 100 - me.x, p[3] / 100 - me.z); if (d < dd) { dd = d; down = p; } }
    if (down && this.brain !== "noRevive" && dd < 30) {
      const tx = down[1] / 100, tz = down[3] / 100; this.yaw = Math.atan2(-(tx - me.x), -(tz - me.z));
      if (dd > 1.5) b |= IB.F; b |= IB.USE; return [b, this.yaw, -0.4];
    }
    if (this.useHeld) b |= IB.USE;
    let best = null, bd = 1e9; for (const e of this.en.values()) { const d = Math.hypot(e[1] / 100 - me.x, e[3] / 100 - me.z); if (d < bd) { bd = d; best = e; } }
    if (this.boss && this.boss[10] !== 0 && this.boss[10] !== 6) { const bx = this.boss[0] / 100, bz = this.boss[2] / 100, d = Math.hypot(bx - me.x, bz - me.z); if (!best || d < bd + 8) { best = [0, this.boss[0], this.boss[1] + 600, this.boss[2]]; bd = d; } }
    if (best && this.brain !== "walk") {
      const ex = best[1] / 100, ey = best[2] / 100 + 1.2, ez = best[3] / 100; this.yaw = Math.atan2(-(ex - me.x), -(ez - me.z)); const pitch = Math.atan2(ey - (me.y + 1.62), Math.max(0.5, bd));
      if (bd < 28) b |= IB.FIRE; if (bd > 9) b |= IB.F; else if (bd < 4) b |= IB.B; if (this.t % 90 < 30) b |= IB.L; else if (this.t % 90 > 60) b |= IB.R;
      if (this.t % 200 === 0) b |= IB.JHIT | IB.JUMP; if (this.t % 333 === 0) b |= IB.SHIT; if (this.t % 600 === 0 && !this.keepW) b |= IB.WQ; /* keepW: a test pins the current weapon */
      return [b, this.yaw, pitch];
    }
    this.yaw = (this.yaw || 0) + 0.01; b |= IB.F; if (this.t % 120 === 0) b |= IB.JHIT | IB.JUMP; return [b, this.yaw, 0];
  }
  // v1.4 LEVEL SHOP / E-interaction helpers
  buy(slot) { this.send({ t: "buy", s: slot }); }
  useTape(id) { this.send({ t: "use", k: "tape", i: id }); }
  dbg(cmd, extra) { this.send(Object.assign({ t: "dbg", cmd }, extra || {})); }
  inShop() { return !!this.sp; } // snapshot "sp" is 0 unless the shop zone is installed and open
  close() { clearInterval(this.cmdTimer); clearInterval(this.pingTimer); try { this.ws.close(); } catch (e) {} }
  drop() { clearInterval(this.cmdTimer); clearInterval(this.pingTimer); try { this.ws.terminate(); } catch (e) {} }
}
export async function createBot(url, name, opts) { const b = new Bot(url, name, opts); await b.connect(); return b; }
