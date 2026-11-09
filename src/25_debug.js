// Debug tools share the regular canvas menu and pause/input lifecycle.
// Every command is defined once: its co-op packet, its solo operation, when it is available and, for toggles, its state.
const DEBUG_MENU = { returnScreen: null, resume: false, tab: 0, hud: false, mute: { music: false, sfx: false } };

function debugClearInput() {
  clearGameInput();
  UI.q.length = 0;
}

function debugAvailable() { return !(NET.on || NET.run) || !!NET.debug; }

function debugCanAct() {
  return debugAvailable() && !!S.L && !P.dead && ["play", "pause"].includes(S.mode) && (!(NET.on || NET.run) || NET.run);
}

function debugToggle() {
  if (UI.scr === "debug") return debugClose();
  if (UI.scr === "upgrade") return false;
  DEBUG_MENU.returnScreen = UI.scr;
  DEBUG_MENU.resume = S.mode === "play";
  SCREENS.debug.page = 0;
  if (DEBUG_MENU.resume) pauseGame();
  debugClearInput();
  uiGo("debug");
  if (document.pointerLockElement) document.exitPointerLock();
  // co-op toggles live on the server: refresh their values for the buttons
  if (NET.run && NET.debug) netSend({ t: "dbg", cmd: "state" });
  return true;
}

function debugClose() {
  if (UI.scr !== "debug") return false;
  debugClearInput();
  const resume = DEBUG_MENU.resume && S.mode === "pause";
  const screen = DEBUG_MENU.returnScreen;
  DEBUG_MENU.resume = false; DEBUG_MENU.returnScreen = null;
  if (resume) resumeGame(); else uiGo(screen);
  return true;
}

function debugKey(e) {
  if (e.code !== "F2" || e.ctrlKey || e.altKey || e.metaKey) return false;
  e.preventDefault();
  if (!e.repeat) debugToggle();
  return true;
}

// A scene command never lands on top of a wave, the boss sequence or the shop; the server applies the same rule.
function debugSceneBusy() { return !!(S.wave || S.bossSeq || S.boss || shopActive()); }
function debugCanSkip() { return !S.bossSeq && !S.boss && !(S.wave && S.wave.phase !== 1); }
// Solo twin of the server's dbgSkip: end the current scene at the next safe boundary.
function debugSkipSP() {
  const c = S.cyc;
  if (!c || S.bossSeq || S.boss) return false;
  if (S.shop) { if (c.hold) return false; S.shop.end = Math.min(S.shop.end, S.steps); return true; }
  if (S.wave) { if (S.wave.phase !== 1) return false; S.wave.end = Math.min(S.wave.end, (bar() + 1) * 16); return true; }
  if (c.hold) return false;
  c.next = Math.min(c.next, bar() + 1);
  return true;
}
function debugBossHittable() { const b = S.boss; return !!b && !b.gone && b.state !== "descend" && b.state !== "dying"; }
function debugBossHp(f) { if (!debugBossHittable()) return false; S.boss.hp = Math.max(1, S.boss.max * f); return true; }
function debugCassNext() { return debugBossHittable() && cassIs(S.boss) ? CASS_NEXT[S.boss.phase] || null : null; }
function debugRemote(key) { return !!(NET.dbgState && NET.dbgState[key]); }
function debugNextZone() { return ((S.ti | 0) + 1) % 6; }

const DEBUG_GROUPS = [
  { id: "diag", label: "ДИАГН." }, { id: "level", label: "УРОВЕНЬ" }, { id: "player", label: "ИГРОК" }, { id: "enemy", label: "ВРАГИ" },
  { id: "boss", label: "БОСС" }, { id: "render", label: "РЕНДЕР" }, { id: "sound", label: "ЗВУК" }, { id: "net", label: "СЕТЬ" },
];
const DEBUG_KIT = ["shotgun", "rail", "bazooka", "ak", "gren", "vest", "water", "take"];

// Fields: cmd/args = co-op packet, solo = local operation (false = refused), on = toggle state,
// ready = extra availability, coop = co-op only, free = usable outside a run.
function debugToggleCmd(o) {
  return Object.assign({ args: () => ({ on: !o.on() }), solo: () => o.set(!o.on()) !== false }, o);
}
const DEBUG_COMMANDS = [
  { group: "diag", id: "info", label: "ИНФО", solo: () => toast((NET.run ? "КООП" : "СОЛО") + " · ЗОНА " + S.ti + " · ВРАГИ " + EN.length + " · " + S.fps + " FPS", PAL.grnL) },
  debugToggleCmd({ group: "diag", id: "hud", label: "ОВЕРЛЕЙ", free: true, on: () => DEBUG_MENU.hud, set: (v) => { DEBUG_MENU.hud = v; } }),

  { group: "level", id: "skip", label: "СЛЕД. ЗОНА", cmd: "skip", solo: debugSkipSP, ready: debugCanSkip },
  { group: "level", id: "zone", label: "ЗОНА ▶", cmd: "zone", args: () => ({ ti: debugNextZone() }), solo: () => { G.setLevel(debugNextZone()); }, ready: () => !debugSceneBusy() },
  { group: "level", id: "wave", label: "ВОЛНА", cmd: "wave", solo: () => { G.wave(); }, ready: () => !debugSceneBusy() },
  { group: "level", id: "shop", label: "МАГАЗИН", cmd: "shop", args: { now: 1 }, solo: () => G.shop.force(true), ready: () => !debugSceneBusy() },
  { group: "level", id: "shopend", label: "ИЗ МАГАЗИНА", cmd: "shopend", solo: () => G.shop.exit(), ready: () => !!shopActive() },
  debugToggleCmd({ group: "level", id: "hold", label: "ДЕРЖАТЬ ЗОНУ", cmd: "hold", on: () => (NET.run ? debugRemote("hold") : !!(S.cyc && S.cyc.hold)), set: (v) => G.hold(v) }),
  { group: "level", id: "tape", label: "КАССЕТА", cmd: "tape", args: { d: 4 }, solo: () => { G.tape.spawn(4); }, ready: () => !shopActive() },
  debugToggleCmd({ group: "level", id: "tapeforce", label: "АВТОКАССЕТА", cmd: "tapeforce", on: () => (NET.run ? debugRemote("tf") : !!TAPE.force), set: (v) => { G.tape.force(v); } }),

  debugToggleCmd({ group: "player", id: "god", label: "БЕССМЕРТИЕ", cmd: "god", on: () => (NET.run ? debugRemote("god") : !!S.god), set: (v) => { S.god = v; } }),
  debugToggleCmd({ group: "player", id: "godall", label: "БЕССМ. ВСЕМ", cmd: "godall", coop: true, on: () => debugRemote("all") }),
  { group: "player", id: "coins", label: "+100 КОИНОВ", cmd: "coins", args: { d: 100 }, solo: () => { G.coins.set(G.coins.get() + 100); } },
  { group: "player", id: "kit", label: "ВЕСЬ АРСЕНАЛ", packets: () => DEBUG_KIT.map((k) => ({ t: "dbg", cmd: "items", k })), solo: () => { for (const k of DEBUG_KIT) G.give(k); } },
  { group: "player", id: "hurt", label: "УРОН 10", cmd: "hurt", args: { a: 10 }, solo: () => { G.hurt(10); } },
  { group: "player", id: "down", label: "УПАСТЬ", cmd: "down", solo: () => { S.god = false; G.hurt(999); } },
  { group: "player", id: "downall", label: "ВСЕ ПАДАЮТ", cmd: "downall", coop: true },
  { group: "player", id: "bleed", label: "КРОВОПОТЕРЯ", cmd: "bleed", args: { s: 0.2 }, coop: true },
  { group: "player", id: "rush", label: "RUSH", cmd: "rush", coop: true },

  debugToggleCmd({ group: "enemy", id: "spawning", label: "СПАВН", cmd: "nospawn", on: () => !(NET.run ? debugRemote("ns") : S.noSpawn), args: () => ({ on: !(NET.run ? debugRemote("ns") : S.noSpawn) }), set: (v) => { S.noSpawn = !v; } }),
  { group: "enemy", id: "spawn", label: "+3 ВРАГА", cmd: "spawn", args: { n: 3, d: 6 }, solo: () => { G.spawn(3); }, ready: () => !shopActive() },
  { group: "enemy", id: "killall", label: "УБИТЬ ВСЕХ", cmd: "killall", solo: () => { for (const e of EN.slice()) if (!e.dead) killEnemy(e, 0, 0, false, true); } },

  { group: "boss", id: "archon", label: "АРХОНТ", cmd: "boss", args: { kind: "archon" }, solo: () => { G.boss("archon"); }, ready: () => !debugSceneBusy() },
  { group: "boss", id: "cassette", label: "КАССЕТНИК", cmd: "boss", args: { kind: "cassette" }, solo: () => { G.boss("cassette"); }, ready: () => !debugSceneBusy() },
  { group: "boss", id: "bosshp50", label: "HP БОССА 50%", cmd: "bosshp", args: { f: 0.5 }, solo: () => debugBossHp(0.5), ready: debugBossHittable },
  { group: "boss", id: "bosshp5", label: "HP БОССА 5%", cmd: "bosshp", args: { f: 0.05 }, solo: () => debugBossHp(0.05), ready: debugBossHittable },
  { group: "boss", id: "cassph", label: "ФАЗА ▶", cmd: "cassph", args: () => ({ ph: debugCassNext() }), solo: () => cassJump(S.boss, debugCassNext(), CASS_X) !== false, ready: () => !!debugCassNext() },
  { group: "boss", id: "results", label: "ПРОПУСК ИТОГОВ", cmd: "results", coop: true },

  debugToggleCmd({ group: "render", id: "viewmodel", label: "ОРУЖИЕ В КАДРЕ", on: () => !S.hideVM, set: (v) => { S.hideVM = !v; } }),
  { group: "render", id: "frame", label: "КАДР", solo: () => toast("Т " + (+S.tickMs || 0).toFixed(1) + " · Р " + (+S.renderMs || 0).toFixed(1) + " · Г " + (+S.gpuMs || 0).toFixed(1) + " МС · " + R.H + "P", PAL.grnL) },

  debugToggleCmd({ group: "sound", id: "music", label: "МУЗЫКА", free: true, on: () => !DEBUG_MENU.mute.music, set: (v) => { DEBUG_MENU.mute.music = !v; applyVolumes(); } }),
  debugToggleCmd({ group: "sound", id: "sfx", label: "ЭФФЕКТЫ", free: true, on: () => !DEBUG_MENU.mute.sfx, set: (v) => { DEBUG_MENU.mute.sfx = !v; applyVolumes(); } }),
  { group: "sound", id: "sting", label: "ТЕСТ СТИНГА", free: true, solo: () => { AUDIO.stingPreview(); } },

  { group: "net", id: "netinfo", label: "ИНФО СЕТИ", coop: true, solo: () => toast("RTT " + Math.round(NET.rtt) + " · ERR " + CR.err.toFixed(2) + " · " + NET.kbIn.toFixed(1) + " КБ/С", PAL.grnL) },
  { group: "net", id: "drop", label: "ОБРЫВ СВЯЗИ", coop: true, solo: () => { if (!NET.ws) return false; NET.ws.close(4000, "debug"); }, ready: () => !!NET.ws && !NET.recon },
];

function debugReady(d) {
  if (!debugAvailable() || (d.coop && !NET.run)) return false;
  if (!d.free && !debugCanAct()) return false;
  return !d.ready || !!d.ready();
}

// Validate once before dispatch so a disabled command cannot mutate solo state
// or send a packet to a normal multiplayer server.
function debugRun(id) {
  const d = DEBUG_COMMANDS.find((x) => x.id === id);
  if (!d || !debugReady(d)) return false;
  if (NET.run && (d.cmd || d.packets)) {
    const args = typeof d.args === "function" ? d.args() : d.args;
    for (const m of d.packets ? d.packets() : [Object.assign({}, args, { t: "dbg", cmd: d.cmd })]) netSend(m);
    return true;
  }
  return !!d.solo && d.solo() !== false;
}

SCREENS.debug = {
  page: 0,
  pageCount: 1,
  resetFocus() {
    UI.focus = ""; UI.needFocus = true; UI.press = ""; UI.drag = "";
    // Queued input must wait for the new page's buttons to be drawn.
    UI.items.length = 0;
    uiSfx("move");
  },
  setTab(tab) {
    const next = (tab + DEBUG_GROUPS.length) % DEBUG_GROUPS.length;
    if (next === DEBUG_MENU.tab) return;
    DEBUG_MENU.tab = next; this.page = 0;
    this.resetFocus();
  },
  setPage(page) {
    const next = clamp(page, 0, this.pageCount - 1);
    if (next === this.page) return;
    this.page = next;
    this.resetFocus();
  },
  key(code) {
    const digit = /^Digit([1-8])$/.exec(code);
    if (digit) { this.setTab(+digit[1] - 1); return true; }
    if (this.pageCount <= 1) return false;
    switch (code) {
      case "PageUp": this.setPage(this.page - 1); break;
      case "PageDown": this.setPage(this.page + 1); break;
      case "Home": this.setPage(0); break;
      case "End": this.setPage(this.pageCount - 1); break;
      default: return false;
    }
    return true;
  },
  wheel(direction) {
    if (this.pageCount <= 1) return false;
    this.setPage(this.page + direction);
    return true;
  },
  draw(c) {
    c.fillStyle = "rgba(0,0,0,0.8)"; c.fillRect(0, 0, UI.W, UI.H);
    const A = osd(c, "pause", "F2 / ESC ЗАКРЫТЬ · 1-8 ВКЛАДКИ · PGUP/PGDN");
    const rowStep = 20, buttonH = 16, statusH = 13, tabStep = 17, tabsH = 2 * tabStep + 3, footerH = 20, gap = 4;
    const largest = Math.max(...DEBUG_GROUPS.map((g) => DEBUG_COMMANDS.filter((d) => d.group === g.id).length));
    const w = Math.min(UI.W - 2 * U_M - 6, 390);
    const panelPaddingH = 28; // panel() reserves 22 px for its title and 6 px at the bottom.
    // The panel is sized for the largest group so switching tabs never moves the layout.
    const h = Math.min(A.bot - A.top, panelPaddingH + statusH + tabsH + Math.ceil(largest / 2) * rowStep + footerH);
    const p = panel(c, Math.round((UI.W - w) / 2), Math.round(A.top + (A.bot - A.top - h) / 2), w, h, "DEBUG / ЧИТЫ");
    const tabW = Math.floor((p.w - 3 * gap) / 4), tabsY = p.y + statusH;
    DEBUG_GROUPS.forEach((g, i) => {
      const on = i === DEBUG_MENU.tab;
      btn(c, "dbgt_" + g.id, p.x + i % 4 * (tabW + gap), tabsY + Math.floor(i / 4) * tabStep, tabW, g.label, () => this.setTab(i), { h: 14, hot: on, col: on ? PAL.yel : PAL.gry, quiet: on });
    });
    const gridY = tabsY + tabsH, footerY = p.b - footerH;
    const list = DEBUG_COMMANDS.filter((d) => d.group === DEBUG_GROUPS[DEBUG_MENU.tab].id);
    const rows = Math.max(1, Math.floor((footerY - gridY) / rowStep)), capacity = rows * 2;
    this.pageCount = Math.max(1, Math.ceil(list.length / capacity));
    this.page = clamp(this.page, 0, this.pageCount - 1);
    let status = "СОЛО · ИГРА НА ПАУЗЕ";
    if (NET.on || NET.run) status = NET.debug ? "КООП · МИР ПРОДОЛЖАЕТСЯ" : "ЧИТЫ ВЫКЛЮЧЕНЫ В КОМНАТЕ";
    if (debugAvailable() && !debugCanAct()) status = "СНАЧАЛА НАЧНИТЕ ЗАБЕГ";
    const pageText = this.pageCount > 1 ? (this.page + 1) + "/" + this.pageCount : "";
    txt(c, status, p.x, p.y, PAL.amb, { maxW: p.w - (pageText ? 36 : 0) });
    if (pageText) txt(c, pageText, p.r, p.y, PAL.gryL, { al: 1, maxW: 32 });
    const bw = Math.floor((p.w - gap) / 2);
    list.slice(this.page * capacity, (this.page + 1) * capacity).forEach((d, i) => {
      const on = d.on ? d.on() : null, label = d.label + (on === null ? "" : on ? ": ВКЛ" : ": ВЫКЛ");
      btn(c, "dbg_" + d.id, p.x + i % 2 * (bw + gap), gridY + Math.floor(i / 2) * rowStep, bw, label, () => {
        if (debugRun(d.id)) toast("КОМАНДА: " + d.label, PAL.grnL); else toast("НЕДОСТУПНО: " + d.label, PAL.amb);
      }, { h: buttonH, dis: !debugReady(d), hot: on === true, col: on === true ? PAL.grnL : undefined });
    });
    hline(c, p.x, footerY, p.w, PAL.edge);
    const navW = this.pageCount > 1 ? 30 : 0, closeX = p.x + (navW ? navW + gap : 0), closeW = p.w - 2 * (navW ? navW + gap : 0);
    if (navW) {
      btn(c, "dbg_prev", p.x, p.b - 14, navW, "◀", () => this.setPage(this.page - 1), { h: 14, dis: this.page === 0 });
      btn(c, "dbg_next", p.r - navW, p.b - 14, navW, "▶", () => this.setPage(this.page + 1), { h: 14, dis: this.page === this.pageCount - 1 });
    }
    btn(c, "dbg_close", closeX, p.b - 14, closeW, "ВЕРНУТЬСЯ · F2 / ESC", () => debugClose(), { h: 14 });
  },
  back() { debugClose(); },
};
