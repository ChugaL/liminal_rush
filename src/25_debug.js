// Debug tools share the regular canvas menu and pause/input lifecycle.
const DEBUG_MENU = { returnScreen: null, resume: false };

function debugClearInput() {
  IN.keys.clear(); IN.hit.clear(); IN.mouse = false;
  IN.dx = 0; IN.dy = 0; IN.wheel = 0;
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

// Validate once before dispatch so a disabled command cannot mutate solo state
// or send a packet to a normal multiplayer server.
function debugAction(cmd, args = {}) {
  if (!debugCanAct()) return false;
  switch (cmd) {
    case "god": case "nospawn": if (typeof args.on !== "boolean") return false; break;
    case "coins": if (!Number.isFinite(args.d)) return false; break;
    case "items": if (!["rail", "bazooka", "gren"].includes(args.k)) return false; break;
    case "boss": if (!["archon", "cassette"].includes(args.kind)) return false; break;
    case "zone": if (!Number.isInteger(args.ti) || args.ti < 0 || args.ti >= THEMES.length) return false; break;
    case "killall": case "wave": break;
    default: return false;
  }
  if (NET.run) { netSend({ ...args, t: "dbg", cmd }); return true; }
  switch (cmd) {
    case "god": G.god(args.on); break;
    case "nospawn": G.noSpawn(args.on); break;
    case "killall": G.clear(); break;
    case "coins": G.coins.set(G.coins.get() + args.d); break;
    case "items": G.give(args.k); break;
    case "boss": G.boss(args.kind); break;
    case "wave": G.wave(); break;
    case "zone": G.setLevel(args.ti); break;
  }
  return true;
}

const DEBUG_ACTIONS = [
  ["godOn", "БЕССМЕРТИЕ: ВКЛ", "god", { on: true }],
  ["godOff", "БЕССМЕРТИЕ: ВЫКЛ", "god", { on: false }],
  ["spawnOff", "СПАВН: ВЫКЛ", "nospawn", { on: true }],
  ["spawnOn", "СПАВН: ВКЛ", "nospawn", { on: false }],
  ["clear", "УБРАТЬ ВРАГОВ", "killall", {}],
  ["coins", "+100 КОИНОВ", "coins", { d: 100 }],
  ["rail", "РЕЛЬСОТРОН", "items", { k: "rail" }],
  ["bazooka", "БАЗУКА", "items", { k: "bazooka" }],
  ["archon", "BONE ARCHON", "boss", { kind: "archon" }],
  ["cassette", "КАССЕТНИК", "boss", { kind: "cassette" }],
  ["wave", "ПРИЛИВНАЯ ВОЛНА", "wave", {}],
  ["zone", "BACKROOMS", "zone", { ti: 0 }],
];

SCREENS.debug = {
  page: 0,
  pageCount: 1,
  setPage(page) {
    const next = clamp(page, 0, this.pageCount - 1);
    if (next === this.page) return;
    this.page = next;
    UI.focus = ""; UI.needFocus = true; UI.press = ""; UI.drag = "";
    // Queued input must wait for the new page's buttons to be drawn.
    UI.items.length = 0;
    uiSfx("move");
  },
  key(code) {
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
    const A = osd(c, "pause", "F2 / ESC ЗАКРЫТЬ · PGUP/PGDN / КОЛЕСО СТРАНИЦЫ");
    const rowStep = 20, buttonH = 16, statusH = 13, footerH = 38;
    const totalRows = Math.ceil(DEBUG_ACTIONS.length / 2);
    const w = Math.min(UI.W - 2 * U_M - 6, 390);
    const panelPaddingH = 28; // panel() reserves 22 px for its title and 6 px at the bottom.
    const h = Math.min(A.bot - A.top, panelPaddingH + statusH + totalRows * rowStep + footerH);
    const p = panel(c, Math.round((UI.W - w) / 2), Math.round(A.top + (A.bot - A.top - h) / 2), w, h, "DEBUG / ЧИТЫ");
    const rows = Math.max(1, Math.floor((p.h - statusH - footerH) / rowStep));
    const capacity = rows * 2, gridY = p.y + statusH, footerY = p.b - footerH;
    this.pageCount = Math.max(1, Math.ceil(DEBUG_ACTIONS.length / capacity));
    this.page = clamp(this.page, 0, this.pageCount - 1);
    const enabled = debugCanAct();
    let status = "СОЛО · ИГРА НА ПАУЗЕ";
    if (NET.on || NET.run) status = NET.debug ? "КООП · МИР ПРОДОЛЖАЕТСЯ" : "ЧИТЫ ВЫКЛЮЧЕНЫ НА СЕРВЕРЕ";
    if (debugAvailable() && !enabled) status = "СНАЧАЛА НАЧНИТЕ ЗАБЕГ";
    txt(c, status, p.x, p.y, PAL.amb, { maxW: p.w });
    const gap = 4, bw = Math.floor((p.w - gap) / 2);
    DEBUG_ACTIONS.slice(this.page * capacity, (this.page + 1) * capacity).forEach(([id, label, cmd, args, execute, available], i) => {
      const canExecute = available ? available() : enabled;
      btn(c, "dbg_" + id, p.x + i % 2 * (bw + gap), gridY + Math.floor(i / 2) * rowStep, bw, label,
        () => { if (execute ? execute() : debugAction(cmd, args)) toast("КОМАНДА: " + label, PAL.grnL); }, { h: buttonH, dis: !canExecute });
    });
    hline(c, p.x, footerY, p.w, PAL.edge);
    btn(c, "dbg_prev", p.x, footerY + 4, 66, "◀ СТР.", () => this.setPage(this.page - 1), { h: 14, dis: this.page === 0 });
    txt(c, (this.page + 1) + " / " + this.pageCount, p.x + p.w / 2, footerY + 8, PAL.gryL, { al: 0.5, maxW: p.w - 144 });
    btn(c, "dbg_next", p.r - 66, footerY + 4, 66, "СТР. ▶", () => this.setPage(this.page + 1), { h: 14, dis: this.page === this.pageCount - 1 });
    btn(c, "dbg_close", p.x, p.b - 14, p.w, "ВЕРНУТЬСЯ · F2 / ESC", () => debugClose(), { h: 14 });
  },
  back() { debugClose(); },
};
