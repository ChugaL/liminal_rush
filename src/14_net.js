// ===== co-op networking: connection, clock sync, reconnection (screens live in 17_screens.js) =====
// Solo mode never touches this module: no socket is opened until CREATE / JOIN is pressed.
const NET = { on: false, ws: null, url: "", state: "off", room: null, id: 0, token: "", code: "", host: false, leaving: false,
  off: 0, offS: 0, rtt: 0, samples: [], lastMsg: 0, pingT: 0, pingN: 0, run: false, recon: null, err: "", debug: false, dbgState: null, sentB: 0, recvB: 0, kbIn: 0, kbT: 0 };
function sNow() { return performance.now() + NET.offS; }
function netUrl(addr) {
  let a = String(addr || "").trim(); if (!a) a = location.protocol.startsWith("http") ? location.host : "localhost:" + NETCFG.port;
  let sec = location.protocol === "https:"; a = a.replace(/^(https?|wss?):\/\//, (m, p) => { sec = p === "https" || p === "wss"; return ""; }).replace(/\/+$/, "");
  if (!/:\d+$/.test(a) && !location.protocol.startsWith("http")) a += ":" + NETCFG.port;
  return (sec ? "wss://" : "ws://") + a + NETCFG.path;
}
function netStatus(txt, bad) { setStatus(txt || "", !!bad); }
// server notices arrive as codes (k) + name (n); old servers send plain txt
const MSG_KEYS = ["join", "joinsp", "left", "timeout", "dc", "recon", "host"];
function localizeMsg(k, n, txt) { return MSG_KEYS.includes(k) ? LOC.msg[k] + (n || "") : String(txt || ""); }
// notices about myself are redundant (my own connection state is shown by the HUD)
function aboutMe(k, n) { const me = NET.room && NET.room.pl.find((p) => p.id === NET.id); return !!(k && k !== "host" && n && me && me.n === n); }
function netSend(m) { const ws = NET.ws; if (ws && ws.readyState === 1) { const s = typeof m === "string" ? m : JSON.stringify(m); ws.send(s); NET.sentB += s.length; return true; } return false; }
// Room policy is authoritative: only the host can change it before a run.
function netCheats(on) {
  const E = LOC.msg.api;
  if (typeof on !== "boolean") throw new TypeError(E.useBool);
  if (!NET.on || !NET.room) throw new Error(E.noRoom);
  if (!NET.host) throw new Error(E.hostOnly);
  if (NET.state !== "lobby") throw new Error(E.lobbyOnly);
  if (!netSend({ t: "cheats", on })) throw new Error(E.noConn);
  return E.sent;
}
function netOpen(url, onOpen) {
  let ws; try { ws = new WebSocket(url); } catch (e) { netFail(LOC.msg.badServer); return; }
  NET.ws = ws; NET.url = url;
  const to = setTimeout(() => { if (ws.readyState !== 1) { try { ws.close(); } catch (e) {} } }, 4000);
  ws.onopen = () => { clearTimeout(to); NET.lastMsg = performance.now(); NET.pingN = 0; netPing(); onOpen(); };
  ws.onmessage = (ev) => { if (NET.ws !== ws) return; NET.lastMsg = performance.now(); NET.recvB += ev.data.length; let m; try { m = JSON.parse(ev.data); } catch (e) { return; } try { netMsg(m); } catch (e) { console.error("net message error", m && m.t, e); } };
  ws.onclose = (ev) => { clearTimeout(to); if (NET.ws !== ws) return; NET.ws = null; netClosed(ev.code); };
  ws.onerror = () => {};
}
function netCreate() { netStart({ t: "create", v: NET_PROTO, name: netName(), look: lookWant(), up: UPG }); }
function netJoin(code) { code = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); if (code.length < 5) { netStatus(LOC.msg.enterCode, true); return; } netStart({ t: "join", v: NET_PROTO, code, name: netName(), look: lookWant(), up: UPG }); }
function netName() { const n = String(UI.f.name || "").toUpperCase().replace(/[^A-Z0-9_\-А-ЯЁ]/g, "").slice(0, NETCFG.nameMax) || "PLAYER" + ((Math.random() * 90 + 10) | 0); UI.f.name = n; try { localStorage.setItem("lr_name", n); } catch (e) {} return n; }
function netStart(hello) {
  if (NET.ws) return; AUDIO.init(); const addr = String(UI.f.server || "").trim(); try { localStorage.setItem("lr_server", addr); } catch (e) {}
  NET.leaving = false; NET.state = "connecting"; NET.err = ""; netStatus(LOC.msg.connecting);
  netOpen(netUrl(addr), () => netSend(hello));
}
function netResume() {
  let s = null; try { s = JSON.parse(sessionStorage.getItem("lr_session") || "null"); } catch (e) {}
  if (!s) return; AUDIO.init(); NET.leaving = false; NET.code = s.code; NET.token = s.token; NET.state = "connecting"; netStatus(LOC.msg.restoring);
  netOpen(s.url, () => netSend({ t: "resume", v: NET_PROTO, code: s.code, token: s.token, up: UPG }));
}
function netFail(txt) { NET.state = "off"; NET.on = false; netStatus(txt + LOC.msg.soloAvailable, true); }
function netPing() { NET.pingT = performance.now(); NET.pingN++; netSend({ t: "p", c: Math.round(performance.now() * 10) / 10, rtt: Math.round(NET.rtt) }); }
function netSaveSession() { try { sessionStorage.setItem("lr_session", JSON.stringify({ code: NET.code, token: NET.token, url: NET.url, t: Date.now() })); } catch (e) {} }
function netMsg(m) {
  switch (m.t) {
    case "po": {
      const t = performance.now(), rtt = Math.max(0, t - m.c), off = m.s + rtt / 2 - t; NET.rtt = NET.rtt ? NET.rtt * 0.7 + rtt * 0.3 : rtt;
      NET.samples.push({ rtt, off }); if (NET.samples.length > 10) NET.samples.shift();
      let best = NET.samples[0]; for (const s of NET.samples) if (s.rtt < best.rtt) best = s; NET.off = best.off;
      if (!NET.offInit || Math.abs(NET.off - NET.offS) > 250) { NET.offS = NET.off; NET.offInit = true; } // otherwise slewed in netUpdate (no clock jumps)
      return;
    }
    case "err":
      if (m.code === "resume") { try { sessionStorage.removeItem("lr_session"); } catch (e) {} netLeave(true); netFail(LOC.msg.err.resume); toMenu(); return; }
      NET.err = LOC.msg.err[m.code] || m.msg || LOC.msg.error; netStatus(NET.err, true); if (!NET.room) { NET.leaving = true; if (NET.ws) NET.ws.close(); NET.ws = null; NET.state = "off"; NET.on = false; }
      return;
    case "room": {
      const first = !NET.room; NET.room = m; NET.id = m.you; NET.token = m.token; NET.code = m.code; NET.host = m.host === m.you; NET.on = true; NET.debug = !!m.debug;
      NET.state = m.st === "run" ? "run" : "lobby"; netSaveSession(); if (NET.recon) { NET.recon = null; hudFeed(LOC.msg.restored, PAL.grn); }
      if (m.st === "lobby") { if (NET.run) coopEndRun(); coinsReset(); wClearItems(WP); S.mode = "lobby"; if (UI.scr === "settings" || UI.scr === "controls" || UI.scr === "look") UI.back[UI.scr] = "lobby"; else if (UI.scr !== "lobby") showLobby(); }
      lookOnRoom(m, first);
      if (first) { netStatus(""); f11Arm(m.st === "run" ? "join-run" : "lobby"); }
      return;
    }
    case "msg": { if (aboutMe(m.k, m.n)) return; const t = localizeMsg(m.k, m.n, m.txt); hudFeed(t); if (S.mode === "lobby" && UI.scr === "lobby") toast(t, PAL.yel); return; }
    case "dbgs": NET.dbgState = m; return; // co-op debug toggles (server-owned) for the debug menu
    case "lk": lookTakenMsg(m); return;
    case "grid": coopGrid(m); return;
    case "kf": coopKeyframe(m); return;
    case "s": case "e": coopPacket(m); return;
  }
}
function netClosed(code) {
  if (NET.leaving || !NET.on) { if (!NET.room && !NET.leaving) netFail(LOC.msg.serverDown); NET.state = "off"; return; }
  // unexpected drop: keep the session for the grace period and retry
  if (!NET.recon) { NET.recon = { until: performance.now() + NETCFG.reconnectGrace * 1000, next: performance.now() + 600 }; }
  NET.state = "reconnecting";
}
function netUpdate() {
  if (!NET.on) return; const t = performance.now(), udt = Math.min(250, t - (NET.uT || t)); NET.uT = t;
  // server clock offset: slew at most 2% of real time toward the best estimate, so the shared clock never jumps or runs backwards
  if (NET.offInit) { const d = NET.off - NET.offS, mx = udt * 0.02; NET.offS += d > mx ? mx : d < -mx ? -mx : d; }
  if (NET.ws && NET.ws.readyState === 1 && t - NET.pingT > (NET.pingN < 6 ? 300 : 1000)) netPing();
  if (NET.recon && !NET.ws) {
    if (t > NET.recon.until) { NET.recon = null; netLeave(true); netFail(LOC.msg.lost); toMenu(); return; }
    if (t > NET.recon.next) { NET.recon.next = t + 1000; netOpen(NET.url, () => netSend({ t: "resume", v: NET_PROTO, code: NET.code, token: NET.token, up: UPG })); }
  }
  if (t - NET.kbT > 1000) { NET.kbIn = NET.recvB / 1024 / ((t - NET.kbT) / 1000 || 1); NET.recvB = 0; NET.kbT = t; }
}
function netLeave(silent) {
  NET.leaving = true; if (!silent) netSend({ t: "leave" }); const ws = NET.ws; NET.ws = null; if (ws) setTimeout(() => { try { ws.close(); } catch (e) {} }, 50);
  if (!silent) try { sessionStorage.removeItem("lr_session"); } catch (e) {}
  NET.on = false; NET.room = null; NET.state = "off"; NET.recon = null; NET.samples.length = 0; NET.offInit = false; if (NET.run) coopEndRun();
}
// ---------- lobby ----------
function showLobby() { S.mode = "lobby"; if (document.pointerLockElement) document.exitPointerLock(); uiGo("lobby"); }
