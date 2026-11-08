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
  draw(c) {
    c.fillStyle = "rgba(0,0,0,0.8)"; c.fillRect(0, 0, UI.W, UI.H);
    const A = osd(c, "pause", "F2 / ESC ЗАКРЫТЬ · ENTER ВЫБРАТЬ");
    const w = Math.min(UI.W - 2 * U_M - 6, 370), h = Math.min(A.bot - A.top, 190);
    const p = panel(c, Math.round((UI.W - w) / 2), Math.round(A.top + (A.bot - A.top - h) / 2), w, h, "DEBUG / ЧИТЫ");
    const enabled = debugCanAct();
    let status = "СОЛО · ИГРА НА ПАУЗЕ";
    if (NET.on || NET.run) status = NET.debug ? "КООП · МИР ПРОДОЛЖАЕТСЯ" : "ЧИТЫ ВЫКЛЮЧЕНЫ НА СЕРВЕРЕ";
    if (debugAvailable() && !enabled) status = "СНАЧАЛА НАЧНИТЕ ЗАБЕГ";
    txt(c, status, p.x, p.y, PAL.amb, { maxW: p.w });
    const gap = 4, bw = Math.floor((p.w - gap) / 2), rowH = Math.min(20, Math.floor((p.h - 30) / 6));
    DEBUG_ACTIONS.forEach(([id, label, cmd, args], i) => {
      btn(c, "dbg_" + id, p.x + i % 2 * (bw + gap), p.y + 13 + Math.floor(i / 2) * rowH, bw, label,
        () => { if (debugAction(cmd, args)) toast("КОМАНДА: " + label, PAL.grnL); }, { h: rowH - 2, dis: !enabled });
    });
    btn(c, "dbg_close", p.x, p.b - 14, p.w, "ВЕРНУТЬСЯ · F2 / ESC", () => debugClose(), { h: 14 });
  },
  back() { debugClose(); },
};
