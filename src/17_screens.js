// ===== retro screens: main menu, create / join, lobby, settings, controls, pause, net info, SP death =====
// Every screen is an immediate-mode draw function on the UI canvas. Content is laid out inside the
// "content area" between the VHS OSD lines, so OSD corners, hints and panels never overlap.
const tc = (sec) => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60; return h + ":" + (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s; };
const pct = (v) => Math.round(v * 100) + "%";
const QLBL = ["НЕТ СВЯЗИ", "ПЛОХАЯ", "СРЕДНЯЯ", "ХОРОШАЯ"], QCOL = () => [PAL.red, PAL.red, PAL.amb, PAL.grn];
// connection quality 0..3 (no exact numbers in the normal UI)
function netQuality() {
  if (!NET.on) return 0; if (NET.recon || !NET.ws) return 0;
  if (performance.now() - NET.lastMsg > NETCFG.lostWarnMs) return 1;
  const r = NET.rtt, a = NET.run ? CR.age : 0; return r < 90 && a < 170 ? 3 : r < 180 && a < 300 ? 2 : 1;
}
function pingQuality(p) { if (!p || !p.cn) return 0; if (p.id === NET.id) return netQuality(); const g = p.pg | 0; return g < 90 ? 3 : g < 180 ? 2 : 1; }
// three pixel bars, 11x7
function qbars(c, x, y, q) { const col = QCOL()[q]; for (let i = 0; i < 3; i++) { const h = 3 + i * 2; c.fillStyle = "#000"; c.fillRect(x + i * 4 + 1, y + 8 - h, 3, h); c.fillStyle = i < q ? col : "#33342a"; c.fillRect(x + i * 4, y + 7 - h, 3, h); } return 11; }
function sessionInfo() { let s = null; try { s = JSON.parse(sessionStorage.getItem("lr_session") || "null"); } catch (e) {} return s && Date.now() - s.t < NETCFG.reconnectGrace * 1000 ? s : null; }
function bestScore() { return +(localStorage.getItem("lr_best") || 0) || 0; }
function inviteLink(code) {
  const base = location.protocol.startsWith("http") ? location.origin + location.pathname : "http://" + String(NET.url || "").replace(/^wss?:\/\//, "").replace(/\/ws$/, "") + "/";
  return base + "?room=" + code;
}
function copyInvite() {
  const r = NET.room; if (!r) return; const link = inviteLink(r.code); UI.lastLink = link;
  const ok = () => toast("ССЫЛКА СКОПИРОВАНА", PAL.grnL), bad = () => toast("КОД КОМНАТЫ: " + r.code, PAL.yel);
  try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(ok, bad); else bad(); } catch (e) { bad(); }
}
// ---------- VHS OSD frame (corners + key hints) ----------
function osd(c, mode, hint) {
  const m = U_M, W = UI.W, H = UI.H, by = H - m - 7; let l = 0;
  if (mode === "rec") { if (blinkOn()) { c.fillStyle = PAL.red; c.fillRect(m, m + 1, 5, 5); } l = 8 + txt(c, "REC", m + 8, m, PAL.wht); }
  else if (mode === "pause") l = txt(c, "▮▮ PAUSE", m, m, blinkOn() ? PAL.yel : PAL.wht);
  else if (mode === "stop") l = txt(c, "■ STOP", m, m, PAL.red);
  else l = txt(c, "▶ PLAY", m, m, PAL.wht);
  txt(c, "SP " + tc(S.real), W - m, m, PAL.wht, { al: 1 });
  const lw = txt(c, "CH 03", m, by, PAL.gry), d = new Date(), ds = String(d.getDate()).padStart(2, "0") + "." + String(d.getMonth() + 1).padStart(2, "0") + ".98";
  const rw = txt(c, ds, W - m, by, PAL.gry, { al: 1 });
  if (hint) { const x0 = m + lw + 10, x1 = W - m - rw - 10, w = x1 - x0; let h = hint.split(" · ");
    while (h.length > 1 && tw(h.join(" · ")) > w) h.shift(); // drop whole hints (least important first) instead of cutting words
    if (w > 30) txt(c, h.join(" · "), (x0 + x1) / 2, by, PAL.gryD, { al: 0.5, maxW: w }); }
  return { top: m + 12, bot: H - m - 11 };
}
const HINT_NAV = "↑↓ ВЫБОР · ENTER ОК · ESC НАЗАД";
// centred vertical stack of buttons in a panel; rows: [{id,label,act,o}]
// panel metrics for n buttons inside maxH: buttons shrink 15 -> 11 px, then the gap 3 -> 2 (shared by layout code that centres a screen)
function buttonPanelM(n, title, maxH) {
  const th = title ? 16 : 0; let bh = 15, gap = 3;
  while (bh > 11 && th + 12 + n * (bh + gap) - gap > maxH) bh--; if (th + 12 + n * (bh + gap) - gap > maxH) gap = 2;
  return { bh, gap, h: th + 12 + n * (bh + gap) - gap };
}
function buttonPanel(c, x, y, w, rows, title, maxH) {
  const { bh, gap, h } = buttonPanelM(rows.length, title, maxH), r = panel(c, x, y, w, h, title); let yy = r.y;
  for (const b of rows) { btn(c, b.id, r.x, yy, r.w, b.label, b.act, Object.assign({ h: bh }, b.o || {})); yy += bh + gap; }
  return h;
}
const SCREENS = {};
// ---------- main menu ----------
SCREENS.main = {
  draw(c) {
    const W = UI.W, A = osd(c, "play", "↑↓ / МЫШЬ ВЫБОР · ENTER ОК"), title = "LIMINAL//RUSH";
    const ts = Math.max(2, Math.min(fitScale(title, W - 2 * U_M - 12, 6), UI.H >= 330 ? 6 : UI.H >= 250 ? 4 : 3));
    const s = sessionInfo(), rows = [
      { id: "mSolo", label: "ОДИНОЧНАЯ ИГРА", act: () => { setStatus(""); AUDIO.init(); startGame(); lockPointer(); } },
      { id: "mCreate", label: "СОЗДАТЬ КОМНАТУ", act: () => { setStatus(""); uiGo("create"); } },
      { id: "mJoin", label: "ПОДКЛЮЧИТЬСЯ", act: () => { setStatus(""); uiGo("join"); } },
    ];
    if (s) rows.push({ id: "mResume", label: "ВЕРНУТЬСЯ: " + s.code, act: () => netResume(), o: { hot: true, dis: NET.state === "connecting" } });
    rows.push({ id: "mBrief", label: LOC.brief.btn, act: () => { setStatus(""); uiGo("brief", { ret: "main" }); } }, { id: "mLook", label: "ПЕРСОНАЖ", act: () => { setStatus(""); uiGo("look", { ret: "main" }); } }, { id: "mSet", label: "НАСТРОЙКИ", act: () => uiGo("settings", { ret: "main" }) }, { id: "mCtl", label: "УПРАВЛЕНИЕ", act: () => uiGo("controls", { ret: "main" }) });
    const st = UI.status.txt ? wrapStr(UI.status.txt, Math.min(W - 24, 300)).slice(0, 2) : [], foot = st.length * 9;
    // centre the whole stack (title, subtitle, buttons, status / record) in the content area — with the small UI size
    // (more virtual pixels) it used to hang at the top with a big empty band below
    const head = 7 * ts + 5 + 17, avail = A.bot - A.top, ph0 = buttonPanelM(rows.length, "", avail - 4 - head - foot - 6).h, total = head + ph0 + 6 + foot;
    let y = A.top + Math.max(4, Math.round((avail - total) / 2)); titleFX(c, title, W / 2, y, ts); y += 7 * ts + 5 + 17;
    const pw = Math.round(clamp(W * 0.46, 176, 230)), ph = buttonPanel(c, (W - pw) / 2, y, pw, rows, "", A.bot - y - foot - 6);
    y += ph + 6;
    st.forEach((l) => { txt(c, l, W / 2, y, UI.status.bad ? PAL.red : PAL.grnL, { al: 0.5 }); y += 9; });
  },
  back() {},
};
// ---------- create / join ----------
function serverPh() { return location.protocol.startsWith("http") ? location.host + " (ЭТОТ)" : "localhost:" + NETCFG.port; }
function connScreen(c, join) {
  const W = UI.W, A = osd(c, "play", "TAB ПОЛЕ · ENTER " + (join ? "ВОЙТИ" : "СОЗДАТЬ") + " · ESC НАЗАД"), busy = NET.state === "connecting" || (NET.on && !!NET.room);
  const pw = Math.round(Math.min(W - 2 * U_M - 6, 300)), go = join ? () => netJoin(UI.f.code) : () => netCreate();
  const st = UI.status.txt ? wrapStr(UI.status.txt, pw - 16).slice(0, 3) : [];
  const ph = 22 + (join ? 3 : 2) * 25 + 11 + Math.max(1, st.length) * 9 + 4 + 15 + 6, y = Math.round(clamp(A.top + (A.bot - A.top - ph) / 2, A.top, A.bot - ph));
  const r = panel(c, (W - pw) / 2, y, pw, ph, join ? "ПОДКЛЮЧИТЬСЯ" : "СОЗДАТЬ КОМНАТУ"); let yy = r.y;
  yy += field(c, "fName", r.x, yy, r.w, "ПОЗЫВНОЙ", "name", { max: NETCFG.nameMax, ph: "PLAYER", enter: go }) + 3;
  if (join) yy += field(c, "fCode", r.x, yy, r.w, "КОД КОМНАТЫ", "code", { max: 5, ph: "ABCDE", enter: go, col: PAL.yel }) + 3;
  yy += field(c, "fServer", r.x, yy, r.w, "СЕРВЕР", "server", { max: 64, ph: serverPh(), enter: go }) + 3;
  txt(c, join ? "КОД — 5 СИМВОЛОВ ИЗ ЛОББИ ХОСТА" : "ДО 5 ИГРОКОВ · КОД ПОЯВИТСЯ В ЛОББИ", r.x, yy, PAL.gryD, { maxW: r.w }); yy += 11;
  if (st.length) st.forEach((l, i) => txt(c, l, r.x, yy + i * 9, UI.status.bad ? PAL.red : PAL.grnL, { maxW: r.w }));
  yy += Math.max(1, st.length) * 9 + 4;
  const bw = (r.w - 6) >> 1;
  btn(c, join ? "bJoin" : "bCreate", r.x, yy, bw, busy ? "СВЯЗЬ…" : join ? "ВОЙТИ" : "СОЗДАТЬ", go, { dis: busy });
  btn(c, "bBack", r.x + bw + 6, yy, bw, "НАЗАД", () => SCREENS[UI.scr].back());
}
function connBack() { if (NET.state === "connecting" && !NET.room) netLeave(true); setStatus(""); uiGo("main"); }
SCREENS.create = { draw: (c) => connScreen(c, false), back: connBack };
SCREENS.join = { draw: (c) => connScreen(c, true), back: connBack };
// ---------- lobby ----------
SCREENS.lobby = {
  draw(c) {
    const W = UI.W, r = NET.room, A = osd(c, "rec", NET.debug ? "ЧИТЫ ВКЛЮЧЕНЫ · F2 В ЗАБЕГЕ" : "ENTER ВЫБОР · ССЫЛКА - ПРИГЛАСИТЬ");
    if (!r) { txt(c, "НЕТ ДАННЫХ КОМНАТЫ…", W / 2, (A.top + A.bot) / 2, PAL.gry, { al: 0.5 }); return; }
    const me = r.pl.find((p) => p.id === NET.id), host = NET.host, q = netQuality(), pw = Math.round(Math.min(W - 2 * U_M - 6, 340));
    const avail = A.bot - A.top, rowH = avail >= 230 ? 15 : avail >= 200 ? 13 : 12, bh = avail >= 200 ? 14 : 12;
    const ph = Math.min(avail, 22 + 22 + 5 * rowH + 6 + 2 * (bh + 3) + 20 + 6), y = Math.round(A.top + (avail - ph) / 2);
    const p = panel(c, (W - pw) / 2, y, pw, ph, "ЛОББИ · ЗАПИСЬ ГОТОВИТСЯ"); let yy = p.y;
    // header: code + players + quality
    txt(c, "КОД", p.x, yy + 3, PAL.gry); txt(c, r.code, p.x + 22, yy, PAL.yel, { s: 2 });
    const cnt = r.pl.length + "/" + r.max; txt(c, cnt, p.r - 18, yy, PAL.wht, { al: 1 }); qbars(c, p.r - 11, yy, q);
    txt(c, "СВЯЗЬ: " + QLBL[q] + (r.st === "run" ? " · ИДЁТ ЗАБЕГ" : ""), p.r, yy + 9, q >= 2 ? PAL.grnL : PAL.red, { al: 1, maxW: p.w - 90 });
    yy += 20;
    hline(c, p.x, yy, p.w, PAL.edge); yy += 3;
    for (let i = 0; i < r.max; i++) {
      const q2 = r.pl[i], ry = yy + i * rowH;
      if (!q2) { txt(c, "· СВОБОДНЫЙ СЛОТ ·", p.x + 10, ry + 2, "#45463a", { maxW: p.w - 20 }); continue; }
      const col = css(PCOLORS[q2.c] || PCOLORS[0]), mine = q2.id === NET.id;
      if (mine) { c.fillStyle = "rgba(242,212,58,0.08)"; c.fillRect(p.x - 2, ry, p.w + 4, rowH - 1); }
      lookIcon(c, p.x - 1, ry + Math.max(0, (rowH - 11) >> 1), q2.b | 0, q2.c | 0, q2.v | 0, !q2.cn);
      const st = !q2.cn ? ["НЕТ СВЯЗИ", PAL.red] : q2.sp ? ["НАБЛЮДАЕТ", PAL.gry] : q2.r ? ["✓ ГОТОВ", PAL.grn] : ["НЕ ГОТОВ", PAL.gry];
      const sw = tw(st[0]), tagW = (q2.h ? 10 : 0) + (mine ? 18 : 0), nameW = p.w - 12 - sw - 16 - tagW - 6;
      let x = p.x + 11; x += txt(c, q2.n, x, ry + 2, q2.cn ? col : PAL.gryD, { maxW: nameW }) + 4;
      if (q2.h) { txt(c, "★", x, ry + 2, PAL.yel); x += 10; }
      if (mine) { c.fillStyle = PAL.yelD; c.fillRect(x - 1, ry + 1, 15, 9); txt(c, "ВЫ", x + 1, ry + 2, PAL.ink, { sh: false }); }
      txt(c, st[0], p.r - 15, ry + 2, st[1], { al: 1 }); qbars(c, p.r - 11, ry + 1, pingQuality(q2));
    }
    yy += r.max * rowH + 3;
    // buttons
    const act = r.pl.filter((x) => x.cn), all = act.every((x) => x.r), ready = !!(me && me.r), nb = host ? 2 : 1, b2 = Math.floor((p.w - 6 * (nb - 1)) / nb);
    btn(c, "bReady", p.x, yy, b2, ready ? (host ? "✓ ОТМЕНИТЬ" : "✓ ГОТОВ · ОТМЕНИТЬ") : "ГОТОВ", () => netSend({ t: "ready", on: !ready }), { h: bh, hot: !ready });
    if (host) btn(c, "bStart", p.r - b2, yy, b2, all ? "СТАРТ" : "СТАРТ " + act.filter((x) => x.r).length + "/" + act.length, () => netSend({ t: "start" }), { h: bh, hot: all });
    yy += bh + 3;
    const lb = [["bLink", "ССЫЛКА", copyInvite], ["bLook", "ПЕРСОНАЖ", () => uiGo("look", { ret: "lobby" })], ["bLSet", "НАСТРОЙКИ", () => uiGo("settings", { ret: "lobby" })], ["bLeave", "ВЫЙТИ", () => { netLeave(false); toMenu(); }]];
    const need = lb.reduce((s2, b) => s2 + tw(b[1]) + 24, 0), extra = Math.max(0, p.w - 18 - need) / lb.length; let bx = p.x;
    lb.forEach((b, i) => { const w2 = i === lb.length - 1 ? p.r - bx : Math.round(tw(b[1]) + 24 + extra); btn(c, b[0], bx, yy, w2, b[1], b[2], { h: bh, danger: b[0] === "bLeave" }); bx += w2 + 6; });
    yy += bh + 4;
    const hint = host ? (all ? "ВСЕ ГОТОВЫ — ЖМИ СТАРТ" : "СТАРТ МОЖНО НАЖАТЬ И ДО ГОТОВНОСТИ ВСЕХ") : ready ? "ЖДЁМ ОСТАЛЬНЫХ И ХОСТА…" : "НАЖМИ ГОТОВ, КОГДА БУДЕШЬ ГОТОВ";
    txt(c, hint, p.x, yy, PAL.gryL, { maxW: p.w });
    if (yy + 9 + 7 <= p.b + 2) txt(c, "ПРИГЛАШЕНИЕ: КОД " + r.code + " · " + inviteLink(r.code).replace(/^https?:\/\//, "").replace(/\?.*$/, ""), p.x, yy + 9, PAL.gryD, { maxW: p.w });
  },
  back() { UI.focus = "bLeave"; },
};
// ---------- settings (scrolling row list) ----------
const SET_ROWS = [
  { id: "sFov", l: "ПОЛЕ ЗРЕНИЯ", k: "slider", key: "fov", min: 90, max: 100, step: 1, fmt: (v) => v + "°" },
  { id: "sSens", l: "ЧУВСТВИТЕЛЬНОСТЬ", k: "slider", key: "sens", min: 0.2, max: 3, step: 0.05, fmt: (v) => v.toFixed(2) },
  { id: "sMus", l: "МУЗЫКА", k: "slider", key: "music", min: 0, max: 1, step: 0.05, fmt: pct },
  { id: "sSfx", l: "ЗВУКИ", k: "slider", key: "sfx", min: 0, max: 1, step: 0.05, fmt: pct },
  { id: "sAlm", l: "ТРЕВОГА НИЗКОГО HP", k: "slider", key: "alarm", min: 0, max: 1, step: 0.05, fmt: pct },
  { id: "sSting", l: "АТМОСФЕРНЫЕ СТИНГЕРЫ", k: "slider", key: "sting", min: 0, max: 1, step: 0.05, fmt: pct },
  { id: "sRes", l: "РАЗРЕШЕНИЕ 3D", k: "choice", key: "res", vals: [60, 120, 180, 240, 360], labels: ["60P ЖЕСТЬ", "120P НИЗКО", "180P ГРУБО", "240P PS1", "360P ЧЁТКО"] },
  { id: "sUi", l: "РАЗМЕР ИНТЕРФЕЙСА", k: "choice", key: "uiSize", vals: [0, 1, 2], labels: ["АВТО", "КРУПНЫЙ", "МЕЛКИЙ"] },
  { id: "sScan", l: "СКАНЛАЙНЫ CRT", k: "tog", key: "scan" },
  { id: "sCA", l: "ЦВЕТОВОЙ СДВИГ", k: "tog", key: "ca" },
  { id: "sVhs", l: "VHS-ПОМЕХИ", k: "tog", key: "vhs" },
  { id: "sShake", l: "ТРЯСКА КАМЕРЫ", k: "tog", key: "shake" },
  { id: "sInv", l: "ИНВЕРСИЯ МЫШИ Y", k: "tog", key: "invert" },
  { id: "sDbg", l: "ОТЛАДКА СЕТИ", k: "tog", key: "netDebug" },
];
const TOUCH_ROWS = [
  { id: "sAssist", l: "АВТОПРИЦЕЛ", k: "choice", key: "touchAssist", vals: [0, 1, 2], labels: ["ВЫКЛ", "ДОВОДКА", "АВТО"] },
  { id: "sTSens", l: "ЧУВСТВ. СЕНСОРА", k: "slider", key: "touchSens", min: 0.4, max: 2.5, step: 0.05, fmt: (v) => v.toFixed(2) },
  { id: "sTSize", l: "РАЗМЕР КНОПОК", k: "choice", key: "touchScale", vals: [0.85, 1, 1.15], labels: ["МЕЛКИЕ", "ОБЫЧНЫЕ", "КРУПНЫЕ"] },
  { id: "sBloom", l: "BLoom", k: "tog", key: "mobileBloom" },
  { id: "sAutoQ", l: "АВТОКАЧЕСТВО", k: "tog", key: "autoQ" },
  { id: "sLite", l: "ЛЁГКАЯ ГРАФИКА", k: "tog", key: "touchLite" },
  { id: "sPerf", l: "ПОКАЗ FPS/GPU", k: "tog", key: "touchPerf" },
  { id: "sTFull", l: "ПОЛНЫЙ ЭКРАН", k: "tog", key: "touchFull" },
].filter((r) => r.id !== "sTFull" || touchCanFullscreen());
function setVal(key, v) { SETTINGS[key] = v; applySettings(key); }
function setRowItem(row, x, y, w, hid) {
  const v = SETTINGS[row.key], set = (nv) => setVal(row.key, nv);
  if (hid) { // off-screen row: keyboard-focusable only
    const o = { id: row.id, x: 0, y: -50, w: 0, h: 0, kind: row.k, hid: true };
    if (row.k === "slider") o.adj = (d) => set(clamp(Math.round((v + d * row.step) / row.step) * row.step, row.min, row.max));
    else if (row.k === "tog") o.act = () => set(!v);
    else { const i = Math.max(0, row.vals.indexOf(v)), n = row.vals.length; o.adj = (d) => set(row.vals[(i + d + n) % n]); o.act = () => set(row.vals[(i + 1) % n]); }
    UI.items.push(o); return;
  }
  const cw = Math.min(124, Math.round(w * 0.46)), foc = UI.focus === row.id;
  txt(c0(), row.l, x, y + 2, foc ? PAL.yel : PAL.gryL, { maxW: w - cw - 8 });
  if (row.k === "slider") slider(c0(), row.id, x + w - cw, y, cw, v, row.min, row.max, row.step, row.fmt, set);
  else if (row.k === "tog") tog(c0(), row.id, x + w - cw, y, cw, !!v, set);
  else { const i = Math.max(0, row.vals.indexOf(v)); choice(c0(), row.id, x + w - cw, y, cw, i, row.labels, (j) => set(row.vals[j])); }
}
const c0 = () => UI.ctx;
SCREENS.settings = {
  scroll: 0,
  draw(c) {
    const W = UI.W, A = osd(c, S.mode === "pause" ? "pause" : "play", "←→ ИЗМЕНИТЬ · ESC НАЗАД"), rows = TOUCH.on ? TOUCH_ROWS.concat(SET_ROWS) : SET_ROWS;
    const two = W >= 600 && A.bot - A.top < 22 + rows.length * 14 + 40, cols = two ? 2 : 1, pw = Math.round(Math.min(W - 2 * U_M - 6, two ? 600 : 330));
    const perCol = Math.ceil(rows.length / cols), rh = A.bot - A.top >= 260 ? 15 : 13, need = 22 + perCol * rh + 8 + 15 + 6;
    const ph = Math.min(A.bot - A.top, need), y = Math.round(A.top + (A.bot - A.top - ph) / 2), p = panel(c, (W - pw) / 2, y, pw, ph, "НАСТРОЙКИ");
    const vis = Math.max(3, Math.floor((p.h - 15 - 8) / rh)), cw = cols === 2 ? (p.w - 16) >> 1 : p.w, maxScroll = Math.max(0, rows.length - vis);
    // keep the focused row visible
    const fi = rows.findIndex((r) => r.id === UI.focus);
    if (cols === 1) { if (fi >= 0) { if (fi < this.scroll) this.scroll = fi; if (fi >= this.scroll + vis) this.scroll = fi - vis + 1; } this.scroll = clamp(this.scroll, 0, maxScroll); } else this.scroll = 0;
    rows.forEach((row, i) => {
      const col = cols === 2 ? Math.floor(i / perCol) : 0, li = cols === 2 ? i % perCol : i - this.scroll, shown = li >= 0 && li < vis;
      setRowItem(row, p.x + col * (cw + 16), p.y + li * rh, cw, !shown);
    });
    btn(c, "sBack", p.x, p.b - 14, Math.min(120, p.w), "НАЗАД", () => this.back(), { h: 14 });
    const up = cols === 1 && this.scroll > 0, dn = cols === 1 && this.scroll + vis < rows.length, paged = TOUCH.on && cols === 1 && maxScroll > 0, pageR = paged ? p.r - 76 : p.r;
    if (paged) {
      btn(c, "sTUp", p.r - 66, p.b - 14, 30, "▲", () => { this.scroll = clamp(this.scroll - Math.max(1, vis - 1), 0, maxScroll); uiSfx("move"); }, { h: 14 });
      btn(c, "sTDn", p.r - 30, p.b - 14, 30, "▼", () => { this.scroll = clamp(this.scroll + Math.max(1, vis - 1), 0, maxScroll); uiSfx("move"); }, { h: 14 });
    }
    if (up || dn) txt(c, (up ? "▲" : "") + (dn ? "▼" : "") + " ЕЩЁ " + (this.scroll + 1) + "–" + Math.min(rows.length, this.scroll + vis) + "/" + rows.length, pageR, p.b - 11, PAL.yel, { al: 1, maxW: p.w - 130 });
    else txt(c, "СОХРАНЯЕТСЯ АВТОМАТИЧЕСКИ", pageR, p.b - 11, PAL.gryD, { al: 1, maxW: p.w - 130 });
  },
  back() { saveSettings(); uiGo(UI.back.settings || "main"); },
};
// ---------- controls ----------
const CONTROLS = [["WASD", "ДВИЖЕНИЕ"], ["МЫШЬ", "ОБЗОР"], ["ЛКМ", "ОГОНЬ (ЗАЖАТЬ)"], ["ПРОБЕЛ", "ПРЫЖОК / ВСПЛЫТЬ"], ["SHIFT / C", "ПОДКАТ"], ["R", "ПЕРЕЗАРЯДКА"],
  ["1–5 / Q", "ОРУЖИЕ / ПРОШЛОЕ"], ["КОЛЕСО", "СЛЕД. / ПРЕД. ОРУЖИЕ"], ["G", LOC.ctl.gren], ["E", LOC.ctl.use], ["E (ДЕРЖАТЬ)", "ПОДНЯТЬ НАПАРНИКА"], ["V", "RUSH (ПОЛНАЯ ШКАЛА)"], ["СКМ", "МЕТКА"], ["TAB", "ТАБЛИЦА СЧЁТА"], ["ESC / P", "МЕНЮ / ПАУЗА"], ["F2", "DEBUG / ЧИТЫ"], ["ENTER", "ГОТОВ (ИТОГИ)"]];
const TAPE_HINT = "КАССЕТА: НАВЕДИ ВЗГЛЯД И НАЖМИ [E] — ВСЕ ВРАГИ ЗАМРУТ НА 3 С. ИЩИ ПО СИГНАЛУ (ПИСК И ШКАЛА СПРАВА ВВЕРХУ). МАГАЗИН — ОТДЕЛЬНАЯ ЗОНА ЗАБЕГА: КОИНЫ ТОЛЬКО НА ЭТОТ ЗАБЕГ.";
const TOUCH_CONTROLS = [["ЛЕВЫЙ СТИК", "ДВИЖЕНИЕ"], ["ПРАВЫЙ ОБЗОР", "КАМЕРА"], ["ОГОНЬ", "ЗАЖАТЬ; ДОВОДКА ОБЗОРА"], ["АВТО", "АВТОПРИЦЕЛ / АВТООГОНЬ"], ["ПРЫЖ", "ПРЫЖОК / ВСПЛЫТЬ"], ["СКАТ", "ПОДКАТ"],
  ["E", "ТОЛЬКО У ЦЕЛИ / ДЛЯ ПОДЪЁМА"], ["E (ДЕРЖАТЬ)", "ПОДНЯТЬ НАПАРНИКА"], ["R", "ЕСЛИ МАГАЗИН НЕ ПОЛОН"], ["ОРУЖ", "ЕСЛИ ЕСТЬ ВТОРОЕ ОРУЖИЕ"], ["ГРАН", "ЕСЛИ ЕСТЬ ГРАНАТЫ"], ["RUSH", "КООП, ПОЛНАЯ ШКАЛА"], ["II", "ПАУЗА / МЕНЮ"]];
const TOUCH_HINT = "ТЕЛЕФОН: ЛАНДШАФТ. ЛЕВЫЙ СТИК — ДВИЖЕНИЕ, ПРАВЫЙ ОБЗОР — КАМЕРА. ОГОНЬ ДЕРЖАТЬ; ВЕДИ ПАЛЬЦЕМ, ЧТОБЫ ЦЕЛИТЬСЯ. АВТО — АВТОПРИЦЕЛ И АВТООГОНЬ. КНОПКИ ПОЯВЛЯЮТСЯ ПО МЕРЕ НУЖДЫ; [E] ДЕРЖАТЬ — ПОДЪЁМ НАПАРНИКА.";
SCREENS.controls = {
  scroll: 0, maxScroll: 0,
  draw(c) {
    const W = UI.W, rows = TOUCH.on ? TOUCH_CONTROLS : CONTROLS, hintText = TOUCH.on ? TOUCH_HINT : TAPE_HINT;
    const A = osd(c, S.mode === "pause" ? "pause" : "play", this.maxScroll ? "↑↓ ПРОКРУТКА · ESC НАЗАД" : "ESC НАЗАД"), avail = A.bot - A.top, two = W >= 520, cols = two ? 2 : 1, per = Math.ceil(rows.length / cols);
    const pw = Math.round(Math.min(W - 2 * U_M - 6, two ? 500 : 320)), rh = avail >= 240 ? 12 : 10, hint = wrapStr(hintText, pw - 16), need = 22 + per * rh + 4 + hint.length * 9 + 6 + 15 + 6;
    const ph = Math.min(avail, need), y = Math.round(A.top + (avail - ph) / 2), p = panel(c, (W - pw) / 2, y, pw, ph, "УПРАВЛЕНИЕ");
    const cw = cols === 2 ? (p.w - 14) >> 1 : p.w, kw = Math.min(76, Math.round(cw * 0.44)), hl = wrapStr(hintText, p.w), vis = Math.max(1, Math.floor((p.h - 15 - 6) / rh));
    if (need <= avail) { // everything fits: key table + hint
      this.scroll = 0; this.maxScroll = 0;
      rows.forEach(([k, d], i) => { const col = Math.floor(i / per), li = i % per, x = p.x + col * (cw + 14), yy = p.y + li * rh;
        txt(c, k, x, yy, PAL.yel, { maxW: kw - 4 }); txt(c, d, x + kw, yy, PAL.gryL, { maxW: cw - kw }); });
      const ty = p.y + per * rh + 4; hl.forEach((l, i) => txt(c, l, p.x, ty + i * 9, PAL.amb));
    } else { // small window: one scrolling list (keys, then the hint lines)
      const list = rows.map(([k, d]) => ({ k, d })).concat(hl.map((l) => ({ h: l })));
      this.maxScroll = Math.max(0, list.length - vis); this.scroll = clamp(this.scroll, 0, this.maxScroll);
      list.slice(this.scroll, this.scroll + vis).forEach((r, i) => { const yy = p.y + i * rh;
        if (r.h) txt(c, r.h, p.x, yy, PAL.amb, { maxW: p.w }); else { txt(c, r.k, p.x, yy, PAL.yel, { maxW: kw - 4 }); txt(c, r.d, p.x + kw, yy, PAL.gryL, { maxW: cw - kw }); } });
      const up = this.scroll > 0, dn = this.scroll < this.maxScroll;
      txt(c, (up ? "▲" : "") + (dn ? "▼" : "") + " " + (this.scroll + 1) + "–" + Math.min(list.length, this.scroll + vis) + "/" + list.length, TOUCH.on && this.maxScroll > 0 ? p.r - 76 : p.r, p.b - 11, PAL.yel, { al: 1, maxW: p.w - 130 });
    }
    btn(c, "cBack", p.x, p.b - 14, Math.min(120, p.w), "НАЗАД", () => this.back(), { h: 14 });
    if (TOUCH.on && this.maxScroll > 0) {
      btn(c, "cUp", p.r - 66, p.b - 14, 30, "▲", () => { this.scroll = clamp(this.scroll - Math.max(1, vis - 1), 0, this.maxScroll); uiSfx("move"); }, { h: 14 });
      btn(c, "cDn", p.r - 30, p.b - 14, 30, "▼", () => { this.scroll = clamp(this.scroll + Math.max(1, vis - 1), 0, this.maxScroll); uiSfx("move"); }, { h: 14 });
    }
  },
  // arrows / wheel scroll the list when it does not fit
  key(code) { if (!this.maxScroll) return false; const d = code === "ArrowUp" || code === "KeyW" ? -1 : code === "ArrowDown" || code === "KeyS" ? 1 : 0; if (!d) return false;
    const n = clamp(this.scroll + d, 0, this.maxScroll); if (n !== this.scroll) { this.scroll = n; uiSfx("move"); } return true; },
  wheel(d) { return this.key(d > 0 ? "ArrowDown" : "ArrowUp"); },
  back() { this.scroll = 0; uiGo(UI.back.controls || "main"); },
};
// ---------- ИНСТРУКТАЖ (main menu): the run loop in short chapters; ←→ / A D / 1–8 / buttons switch chapters, ↑↓ / wheel scroll one that does not fit ----------
SCREENS.brief = {
  page: 0, scroll: 0, maxScroll: 0, cache: null,
  // every chapter wrapped for the current panel width (re-wrapped only when the width or the input mode changes)
  layout(iw) {
    const key = iw + "|" + (TOUCH.on ? 1 : 0); if (this.cache && this.cache.key === key) return this.cache;
    const stack = iw < 300, kw = stack ? 0 : Math.min(84, Math.round(iw * 0.27)), pages = LOC.brief.pages().map((pg) => {
      const L = [];
      pg.b.forEach(([k, d], bi) => { const g = bi ? 4 : 0;
        if (stack) { L.push({ k, s: "", g }); wrapStr(d, iw).forEach((s) => L.push({ k: "", s, g: 0 })); }
        else wrapStr(d, iw - kw).forEach((s, i) => L.push({ k: i ? "" : k, s, g: i ? 0 : g })); });
      return { h: pg.h, L };
    });
    return (this.cache = { key, kw, pages, most: Math.max(...pages.map((pg) => this.span(pg.L, 0, pg.L.length))) });
  },
  // height of lines a..b-1 (9 px a line + the gap before every block but the first visible one)
  span(L, a, b) { let h = 0; for (let i = a; i < b; i++) h += 9 + (i > a ? L[i].g : 0); return h; },
  count() { return this.cache ? this.cache.pages.length : LOC.brief.pages().length; },
  go(i) { const n = this.count(), j = ((i % n) + n) % n; if (j === this.page) return; this.page = j; this.scroll = 0; uiSfx("move"); },
  draw(c) {
    const W = UI.W, A = osd(c, "play", this.maxScroll ? LOC.brief.navS : LOC.brief.nav), avail = A.bot - A.top;
    const pw = Math.round(Math.min(W - 2 * U_M - 6, 440)), Ly = this.layout(pw - 16), n = Ly.pages.length; this.page = clamp(this.page, 0, n - 1);
    const need = 22 + 30 + Ly.most + 4 + 14 + 6, ph = Math.min(avail, need), y = Math.round(A.top + (avail - ph) / 2);
    const p = panel(c, (W - pw) / 2, y, pw, ph, LOC.brief.title), L = Ly.pages[this.page].L, bw = 28, st = 30, dig = p.w >= (n + 2) * st + 28;
    // chapter strip  ◀ 1 … n ▶  (narrow panels: ◀ ••●•• ▶); ▶ is registered first, so Enter right after opening pages forward
    btn(c, "bfNext", dig ? p.x + (n + 1) * st : p.x + bw + 8 + n * 8, p.y, bw, "▶", () => this.go(this.page + 1), { h: 12 });
    btn(c, "bfPrev", p.x, p.y, bw, "◀", () => this.go(this.page - 1), { h: 12 });
    for (let i = 0; i < n; i++) {
      if (dig) btn(c, "bf" + (i + 1), p.x + (i + 1) * st, p.y, bw, String(i + 1), () => this.go(i), { h: 12, hot: i === this.page });
      else txt(c, i === this.page ? "●" : "•", p.x + bw + 6 + i * 8, p.y + 3, i === this.page ? PAL.yel : PAL.gry);
    }
    txt(c, this.page + 1 + "/" + n, p.r, p.y + 3, PAL.gry, { al: 1 });
    txt(c, Ly.pages[this.page].h, p.x, p.y + 16, PAL.amb, { maxW: p.w }); hline(c, p.x, p.y + 26, p.w, PAL.gryD);
    const top = p.y + 30, ch = p.b - 18 - top;
    let ms = 0; while (ms < L.length - 1 && this.span(L, ms, L.length) > ch) ms++;
    this.maxScroll = ms; this.scroll = clamp(this.scroll, 0, ms);
    let yy = top, last = this.scroll;
    for (let i = this.scroll; i < L.length; i++) { const l = L[i], g = i > this.scroll ? l.g : 0; if (yy + g + 9 > top + ch) break; yy += g;
      if (l.k) txt(c, l.k, p.x, yy, PAL.yel, { maxW: Ly.kw ? Ly.kw - 6 : p.w });
      if (l.s) txt(c, l.s, p.x + Ly.kw, yy, PAL.gryL, { maxW: p.w - Ly.kw });
      yy += 9; last = i + 1; }
    if (ms) { const up = this.scroll > 0, dn = this.scroll < ms;
      txt(c, (up ? "▲" : "") + (dn ? "▼" : "") + " " + (this.scroll + 1) + "–" + last + "/" + L.length, TOUCH.on ? p.r - 76 : p.r, p.b - 11, PAL.yel, { al: 1, maxW: p.w - 130 }); }
    btn(c, "bfBack", p.x, p.b - 14, Math.min(120, p.w), LOC.brief.back, () => this.back(), { h: 14 });
    if (TOUCH.on && ms) { const step = Math.max(1, Math.floor(ch / 9) - 1);
      btn(c, "bfUp", p.r - 66, p.b - 14, 30, "▲", () => { this.scroll = clamp(this.scroll - step, 0, this.maxScroll); uiSfx("move"); }, { h: 14 });
      btn(c, "bfDn", p.r - 30, p.b - 14, 30, "▼", () => { this.scroll = clamp(this.scroll + step, 0, this.maxScroll); uiSfx("move"); }, { h: 14 });
    }
  },
  key(code) {
    if (code === "ArrowLeft" || code === "KeyA" || code === "PageUp") { this.go(this.page - 1); return true; }
    if (code === "ArrowRight" || code === "KeyD" || code === "PageDown") { this.go(this.page + 1); return true; }
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(code); if (m && +m[1] <= this.count()) { this.go(+m[1] - 1); return true; }
    if (!this.maxScroll) return false; const d = code === "ArrowUp" || code === "KeyW" ? -1 : code === "ArrowDown" || code === "KeyS" ? 1 : 0; if (!d) return false;
    const s = clamp(this.scroll + d, 0, this.maxScroll); if (s !== this.scroll) { this.scroll = s; uiSfx("move"); } return true;
  },
  wheel(d) { return this.maxScroll ? this.key(d > 0 ? "ArrowDown" : "ArrowUp") : false; },
  // every opening starts from chapter 1
  back() { this.page = 0; this.scroll = 0; uiGo(UI.back.brief || "main"); },
};

// ---------- pause (SP: real pause; co-op: overlay menu, the run continues) ----------
SCREENS.pause = {
  draw(c) {
    const W = UI.W, mp = NET.run, A = osd(c, mp ? "rec" : "pause", HINT_NAV), pw = Math.round(clamp(W * 0.5, 200, 260));
    const rows = [{ id: "pResume", label: "ПРОДОЛЖИТЬ", act: () => resumeGame() }, { id: "pSet", label: "НАСТРОЙКИ", act: () => uiGo("settings", { ret: "pause" }) }, { id: "pCtl", label: "УПРАВЛЕНИЕ", act: () => uiGo("controls", { ret: "pause" }) }];
    if (mp) rows.push({ id: "pNet", label: "СВЕДЕНИЯ О СВЯЗИ", act: () => uiGo("net") });
    if (mp && NET.host) rows.push({ id: "bLobby", label: "ВСЕХ В ЛОББИ", act: () => netSend({ t: "lobby" }) });
    rows.push({ id: "bQuit", label: mp ? "ПОКИНУТЬ КОМНАТУ" : "В ГЛАВНОЕ МЕНЮ", act: () => { if (NET.on) netLeave(false); toMenu(); }, o: { danger: true } });
    // status line
    let st, col = PAL.gryL;
    if (mp) { if (CR.downed) { st = "DOWNED · " + Math.max(0, Math.ceil(CR.bleed)) + " С · ЗОВИ НАПАРНИКОВ"; col = blinkOn() ? PAL.red : PAL.wht; } else if (CR.dead) st = "ВНЕ ИГРЫ ДО СЛЕДУЮЩЕГО SHIFT"; else if (CR.spec) st = "НАБЛЮДЕНИЕ"; else { st = "HP " + Math.ceil(P.hp) + " · ВРАГОВ " + (CR.ne | 0); col = P.hp < 30 ? PAL.red : PAL.grnL; } }
    else st = (S.L ? S.L.th.name + " · " : "") + "ЦИКЛ " + (S.loop + 1) + " · " + fmtTime(S.time);
    if (!TOUCH.on && performance.now() - UI.capture.failT < 4000) { st = LOC.lockFail; col = PAL.red; }
    const head = 9 + 9 + 6, avail = A.bot - A.top, ph0 = Math.min(avail - head, 16 + 12 + rows.length * 18), y0 = Math.round(A.top + (avail - head - ph0) / 2);
    txt(c, mp ? "ЗАБЕГ ПРОДОЛЖАЕТСЯ" : "ЗАПИСЬ НА ПАУЗЕ", W / 2, y0, mp ? PAL.amb : PAL.yel, { al: 0.5, maxW: W - 24 });
    txt(c, st, W / 2, y0 + 10, col, { al: 0.5, maxW: W - 24 });
    buttonPanel(c, (W - pw) / 2, y0 + head, pw, rows, mp ? "МЕНЮ" : "ПАУЗА", A.bot - y0 - head);
  },
  back() { if (performance.now() - UI.lockLost > 1100) resumeGame(); },
};
// ---------- network details (inside the pause menu only) ----------
SCREENS.net = {
  draw(c) {
    const W = UI.W, A = osd(c, "rec", "ESC НАЗАД"), r = NET.room, q = netQuality(), pw = Math.round(Math.min(W - 2 * U_M - 6, 300));
    const rows = [["КОМНАТА", r ? (UI.showCode ? r.code : "• • • • •") : "—"], ["ИГРОКОВ", r ? r.pl.length + " / " + r.max : "—"], ["КАЧЕСТВО", QLBL[q]], ["ЗАДЕРЖКА", Math.round(NET.rtt) + " МС"],
      ["ВОЗРАСТ СНИМКА", Math.round(CR.age) + " МС"], ["ВХОДЯЩИЙ ПОТОК", NET.kbIn.toFixed(1) + " КБ/С"], ["ОШИБКА ПРОГНОЗА", CR.err.toFixed(2) + " М"], ["КАДРОВ В СЕКУНДУ", String(S.fps)],
      ["СЕРВЕР", String(NET.url || "—").replace(/^wss?:\/\//, "").replace(/\/ws$/, "")]];
    const avail = A.bot - A.top, rh = avail >= 220 ? 11 : 10, ph = Math.min(avail, 22 + rows.length * rh + 6 + 2 * 17 + 4), y = Math.round(A.top + (avail - ph) / 2), p = panel(c, (W - pw) / 2, y, pw, ph, "СВЕДЕНИЯ О СВЯЗИ");
    const vis = Math.floor((p.h - 2 * 17 - 4) / rh);
    rows.slice(0, vis).forEach(([k, v], i) => { const yy = p.y + i * rh; txt(c, k, p.x, yy, PAL.gry, { maxW: p.w * 0.5 }); const vw = txt(c, v, p.r, yy, k === "КАЧЕСТВО" ? QCOL()[q] : PAL.wht, { al: 1, maxW: p.w * 0.48 - 14 });
      if (k === "КАЧЕСТВО") qbars(c, p.r - vw - 15, yy, q); });
    const b2 = (p.w - 6) >> 1, by = p.b - 31;
    btn(c, "nShow", p.x, by, b2, UI.showCode ? "СКРЫТЬ КОД" : "ПОКАЗАТЬ КОД", () => { UI.showCode = !UI.showCode; });
    btn(c, "nLink", p.x + b2 + 6, by, b2, "ССЫЛКА", copyInvite);
    btn(c, "nBack", p.x, by + 17, p.w, "НАЗАД", () => this.back());
  },
  back() { UI.showCode = false; uiGo("pause"); },
};
// ---------- permanent progression: +4% levels bought with ЖЕТОНЫ (sold in the LEVEL SHOP) at the end of a run ----------
const UP_ICONS = {
  dmg: ["0010100", "0011100", "1111111", "0111110", "0011100", "0010100", "0100010"],
  spd: ["0001100", "0011000", "0111110", "0001100", "0011000", "0110000", "0100000"],
  resist: ["1111111", "1000001", "1011101", "1011101", "0111110", "0011100", "0001000"],
  rate: ["1001001", "0100100", "0010010", "1111111", "0010010", "0100100", "1001001"],
  regen: ["0011100", "0100010", "1001001", "1011101", "1001001", "0100010", "0011100"],
  jump: ["0001000", "0011100", "0111110", "0001000", "0001000", "1001001", "1111111"],
  luck: ["0110110", "1111111", "0111110", "0011100", "0111110", "1111111", "0110110"],
  med: ["0011100", "0011100", "1111111", "1111111", "1111111", "0011100", "0011100"],
};
SCREENS.upgrade = {
  // Spend ЖЕТОНЫ УЛУЧШЕНИЯ: all eight upgrades as cards (4x2, or 2x4 on narrow screens), each with its level bar and one
  // clear state line (УЛУЧШИТЬ ◆ cost / НУЖНО ◆ cost / МАКС). Opened after a death when something can be bought, or from the
  // death screen; ДАЛЕЕ / Esc leaves. Several levels can be bought in one visit.
  draw(c) {
    const W = UI.W, o = S.upOffer, L = LOC.upg; if (!o) return;
    c.fillStyle = "rgba(4,6,8,0.88)"; c.fillRect(0, 0, W, UI.H);
    const A = osd(c, "stop", L.nav), avail = A.bot - A.top, gap = W >= 450 ? 6 : 4, aw = Math.min(W - 2 * U_M - 6, 560);
    const cols = aw >= 4 * 96 + 3 * gap ? 4 : 2, rows = Math.ceil(UPGRADE_KEYS.length / cols), cw = Math.floor((aw - gap * (cols - 1)) / cols);
    const big = avail >= 230 && aw >= 300, head = big ? 30 : 22, foot = 20;
    const ch = clamp(Math.floor((avail - head - foot - gap * (rows - 1)) / rows), 24, 64);
    const gw = cols * cw + (cols - 1) * gap, gh = rows * ch + (rows - 1) * gap, x0 = Math.floor((W - gw) / 2);
    const y = Math.round(A.top + Math.max(0, (avail - head - gh - foot) / 2)), gy = y + head, can = UPGRADE_KEYS.some(upCan);
    txt(c, L.title, x0, y, PAL.wht, { s: big ? 2 : 1 });
    txt(c, "◆ " + L.tokN(PROG.tok), x0 + gw, y + (big ? 4 : 0), PROG.tok ? PAL.amb : PAL.gry, { al: 1 });
    txt(c, tw(L.hint) <= gw ? L.hint : L.hintS, x0, y + (big ? 18 : 10), PAL.gry, { maxW: gw });
    UPGRADE_KEYS.forEach((k, i) => {
      const u = L[k], lv = UPG[k] | 0, mx = lv >= UPGRADE_MAX, cost = upCost(lv), ok = !mx && PROG.tok >= cost;
      const x = x0 + (i % cols) * (cw + gap), cy = gy + Math.floor(i / cols) * (ch + gap);
      const foc = item({ id: "up_" + k, x, y: cy, w: cw, h: ch, kind: "btn", label: u.n, dis: mx, quiet: true, act: () => AUDIO.ui(pickUpgrade(k) ? "buy" : "deny") });
      const fl = o.got && o.got.k === k && UI.t - o.got.t < 0.45, col = mx ? PAL.yel : ok ? PAL.grnL : PAL.gry;
      panel(c, x, cy, cw, ch, "", { accent: foc ? (ok ? PAL.grnL : PAL.red) : mx ? PAL.yelD : PAL.edge, bg: fl ? "#26352b" : foc ? "#20262a" : "#101519" });
      c.fillStyle = col; UP_ICONS[k].forEach((row, r) => { for (let j = 0; j < row.length; j++) if (row[j] === "1") c.fillRect(x + 5 + j, cy + 5 + r, 1, 1); });
      const lvT = lv + "/" + UPGRADE_MAX, nw = cw - 24 - tw(lvT);
      txt(c, tw(u.n) <= nw ? u.n : u.s, x + 15, cy + 5, mx ? PAL.yel : PAL.wht, { maxW: nw });
      txt(c, lvT, x + cw - 5, cy + 5, col, { al: 1 });
      if (ch >= 34) { const sw = (cw - 10) / UPGRADE_MAX;
        for (let j = 0; j < UPGRADE_MAX; j++) { c.fillStyle = j < lv ? (mx ? PAL.yel : PAL.grnL) : j === lv && ok && blinkOn() ? PAL.wht : "#30383b"; c.fillRect(Math.round(x + 5 + j * sw), cy + 16, Math.max(1, Math.floor(sw) - 1), 3); } }
      if (ch >= 50) wrapStr(u.d, cw - 10).slice(0, Math.floor((ch - 37) / 9)).forEach((s, j) => txt(c, s, x + 5, cy + 24 + j * 9, PAL.gryL));
      const st = mx ? L.max : ok ? L.up + " ◆ " + cost : L.need + " ◆ " + cost;
      txt(c, st, x + 5, cy + ch - 11, mx ? PAL.yel : ok ? (foc ? PAL.wht : PAL.grnL) : PAL.red, { maxW: cw - 10 });
    });
    const bw = Math.min(140, gw);
    btn(c, "up_done", Math.round((W - bw) / 2), gy + gh + 5, bw, L.done, () => upDone(), { hot: !can });
  },
  back() { upDone(); },
};
// ---------- solo death screen ----------
SCREENS.over = {
  draw(c) {
    const W = UI.W, A = osd(c, "stop", HINT_NAV), o = S.over || { score: 0, kills: 0, time: 0, maxCombo: 0, bossKills: 0, best: 0, nb: false, loop: 0 };
    const pw = Math.round(Math.min(W - 2 * U_M - 6, 320)), avail = A.bot - A.top, cellH = avail >= 139 ? 30 : 27, ph = Math.min(avail, 22 + 12 + 2 * cellH + 6 + 15 + 6 + 18);
    const y = Math.round(A.top + (avail - ph) / 2), p = panel(c, (W - pw) / 2, y, pw, ph, "ЗАПИСЬ ОБОРВАЛАСЬ", { accent: PAL.red });
    txt(c, "ТЕБЯ ПОГЛОТИЛА ТЬМА · ЦИКЛ " + (o.loop + 1), W / 2, p.y, PAL.gryL, { al: 0.5, maxW: p.w });
    const cells = [[String(o.score), "ОЧКИ"], [String(o.kills), "УБИЙСТВ"], [fmtTime(o.time), "ВРЕМЯ"], ["X" + o.maxCombo, "МАКС. КОМБО"], [String(o.bossKills), "БОССОВ"], [o.nb ? "НОВЫЙ!" : String(o.best), "РЕКОРД"]];
    const cw = Math.floor(p.w / 3);
    cells.forEach(([v, l], i) => { const cx = p.x + (i % 3) * cw + cw / 2, cy = p.y + 12 + Math.floor(i / 3) * cellH, hi = i === 5 && o.nb;
      const s = fitScale(v, cw - 6, 2); txt(c, v, cx, cy, hi ? (blinkOn() ? PAL.yel : PAL.amb) : PAL.wht, { al: 0.5, s, maxW: cw - 4 }); txt(c, l, cx, cy + 7 * s + 2, PAL.gry, { al: 0.5, maxW: cw - 4 }); });
    const b2 = Math.floor((p.w - 6) / 2);
    btn(c, "bAgain", p.x, p.b - 14, b2, "ЕЩЁ РАЗ", () => { AUDIO.init(); startGame(); lockPointer(); }, { hot: true });
    btn(c, "bMenu", p.r - b2, p.b - 14, b2, "В МЕНЮ", () => toMenu());
    btn(c, "bUp", p.x, p.b - 32, p.w, LOC.upg.open + " · ◆ " + PROG.tok, () => upOpen(true), { col: UPGRADE_KEYS.some(upCan) ? PAL.amb : undefined }); // spend / look up the requirements
  },
  back() { toMenu(); },
};
