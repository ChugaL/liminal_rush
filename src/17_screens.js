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
    rows.push({ id: "mLook", label: "ПЕРСОНАЖ", act: () => { setStatus(""); uiGo("look", { ret: "main" }); } }, { id: "mSet", label: "НАСТРОЙКИ", act: () => uiGo("settings", { ret: "main" }) }, { id: "mCtl", label: "УПРАВЛЕНИЕ", act: () => uiGo("controls", { ret: "main" }) });
    const st = UI.status.txt ? wrapStr(UI.status.txt, Math.min(W - 24, 300)).slice(0, 2) : [], best = bestScore(), foot = (best ? 9 : 0) + st.length * 9;
    // centre the whole stack (title, subtitle, buttons, status / record) in the content area — with the small UI size
    // (more virtual pixels) it used to hang at the top with a big empty band below
    const head = 7 * ts + 5 + 17, avail = A.bot - A.top, ph0 = buttonPanelM(rows.length, "", avail - 4 - head - foot - 6).h, total = head + ph0 + 6 + foot;
    let y = A.top + Math.max(4, Math.round((avail - total) / 2)); titleFX(c, title, W / 2, y, ts); y += 7 * ts + 5 + 17;
    const pw = Math.round(clamp(W * 0.46, 176, 230)), ph = buttonPanel(c, (W - pw) / 2, y, pw, rows, "", A.bot - y - foot - 6);
    y += ph + 6;
    st.forEach((l) => { txt(c, l, W / 2, y, UI.status.bad ? PAL.red : PAL.grnL, { al: 0.5 }); y += 9; });
    if (best) txt(c, "РЕКОРД  " + best, W / 2, y, PAL.yelD, { al: 0.5 });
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
    const W = UI.W, r = NET.room, A = osd(c, "rec", "ENTER ВЫБОР · ССЫЛКА — ПРИГЛАСИТЬ");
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
  { id: "sRes", l: "РАЗРЕШЕНИЕ 3D", k: "choice", key: "res", vals: [180, 240, 360], labels: ["180P ГРУБО", "240P PS1", "360P ЧЁТКО"] },
  { id: "sUi", l: "РАЗМЕР ИНТЕРФЕЙСА", k: "choice", key: "uiSize", vals: [0, 1, 2], labels: ["АВТО", "КРУПНЫЙ", "МЕЛКИЙ"] },
  { id: "sScan", l: "СКАНЛАЙНЫ CRT", k: "tog", key: "scan" },
  { id: "sCA", l: "ЦВЕТОВОЙ СДВИГ", k: "tog", key: "ca" },
  { id: "sVhs", l: "VHS-ПОМЕХИ", k: "tog", key: "vhs" },
  { id: "sShake", l: "ТРЯСКА КАМЕРЫ", k: "tog", key: "shake" },
  { id: "sInv", l: "ИНВЕРСИЯ МЫШИ Y", k: "tog", key: "invert" },
  { id: "sDbg", l: "ОТЛАДКА СЕТИ", k: "tog", key: "netDebug" },
];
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
    const W = UI.W, A = osd(c, S.mode === "pause" ? "pause" : "play", "←→ ИЗМЕНИТЬ · ESC НАЗАД"), rows = SET_ROWS;
    const two = W >= 600 && A.bot - A.top < 22 + rows.length * 14 + 40, cols = two ? 2 : 1, pw = Math.round(Math.min(W - 2 * U_M - 6, two ? 600 : 330));
    const perCol = Math.ceil(rows.length / cols), rh = A.bot - A.top >= 260 ? 15 : 13, need = 22 + perCol * rh + 8 + 15 + 6;
    const ph = Math.min(A.bot - A.top, need), y = Math.round(A.top + (A.bot - A.top - ph) / 2), p = panel(c, (W - pw) / 2, y, pw, ph, "НАСТРОЙКИ");
    const vis = Math.max(3, Math.floor((p.h - 15 - 8) / rh)), cw = cols === 2 ? (p.w - 16) >> 1 : p.w;
    // keep the focused row visible
    const fi = rows.findIndex((r) => r.id === UI.focus);
    if (cols === 1) { if (fi >= 0) { if (fi < this.scroll) this.scroll = fi; if (fi >= this.scroll + vis) this.scroll = fi - vis + 1; } this.scroll = clamp(this.scroll, 0, Math.max(0, rows.length - vis)); } else this.scroll = 0;
    rows.forEach((row, i) => {
      const col = cols === 2 ? Math.floor(i / perCol) : 0, li = cols === 2 ? i % perCol : i - this.scroll, shown = li >= 0 && li < vis;
      setRowItem(row, p.x + col * (cw + 16), p.y + li * rh, cw, !shown);
    });
    btn(c, "sBack", p.x, p.b - 14, Math.min(120, p.w), "НАЗАД", () => this.back(), { h: 14 });
    const up = cols === 1 && this.scroll > 0, dn = cols === 1 && this.scroll + vis < rows.length;
    if (up || dn) txt(c, (up ? "▲" : "") + (dn ? "▼" : "") + " ЕЩЁ " + (this.scroll + 1) + "–" + Math.min(rows.length, this.scroll + vis) + "/" + rows.length, p.r, p.b - 11, PAL.yel, { al: 1, maxW: p.w - 130 });
    else txt(c, "СОХРАНЯЕТСЯ АВТОМАТИЧЕСКИ", p.r, p.b - 11, PAL.gryD, { al: 1, maxW: p.w - 130 });
  },
  back() { saveSettings(); uiGo(UI.back.settings || "main"); },
};
// ---------- controls ----------
const CONTROLS = [["WASD", "ДВИЖЕНИЕ"], ["МЫШЬ", "ОБЗОР"], ["ЛКМ", "ОГОНЬ (ЗАЖАТЬ)"], ["ПРОБЕЛ", "ПРЫЖОК / ВСПЛЫТЬ"], ["SHIFT / C", "ПОДКАТ"], ["R", "ПЕРЕЗАРЯДКА"],
  ["1 2 3 / Q", "ОРУЖИЕ / ПРОШЛОЕ"], ["КОЛЕСО", "СЛЕД. / ПРЕД. ОРУЖИЕ"], ["G", LOC.ctl.gren], ["E", LOC.ctl.use], ["E (ДЕРЖАТЬ)", "ПОДНЯТЬ НАПАРНИКА"], ["V / СКМ", "МЕТКА · RUSH"], ["TAB", "ТАБЛИЦА СЧЁТА"], ["ESC / P", "МЕНЮ / ПАУЗА"], ["ENTER", "ГОТОВ (ИТОГИ)"]];
const TAPE_HINT = "КАССЕТА: НАВЕДИ ВЗГЛЯД И НАЖМИ [E] — ВСЕ ВРАГИ ЗАМРУТ НА 3 С. ИЩИ ПО СИГНАЛУ (ПИСК И ШКАЛА СПРАВА ВВЕРХУ). МАГАЗИН — ОТДЕЛЬНАЯ ЗОНА ЗАБЕГА: КОИНЫ ТОЛЬКО НА ЭТОТ ЗАБЕГ.";
SCREENS.controls = {
  scroll: 0, maxScroll: 0,
  draw(c) {
    const W = UI.W, A = osd(c, S.mode === "pause" ? "pause" : "play", this.maxScroll ? "↑↓ ПРОКРУТКА · ESC НАЗАД" : "ESC НАЗАД"), avail = A.bot - A.top, two = W >= 520, cols = two ? 2 : 1, per = Math.ceil(CONTROLS.length / cols);
    const pw = Math.round(Math.min(W - 2 * U_M - 6, two ? 500 : 320)), rh = avail >= 240 ? 12 : 10, hint = wrapStr(TAPE_HINT, pw - 16), need = 22 + per * rh + 4 + hint.length * 9 + 6 + 15 + 6;
    const ph = Math.min(avail, need), y = Math.round(A.top + (avail - ph) / 2), p = panel(c, (W - pw) / 2, y, pw, ph, "УПРАВЛЕНИЕ");
    const cw = cols === 2 ? (p.w - 14) >> 1 : p.w, kw = Math.min(76, Math.round(cw * 0.44)), hl = wrapStr(TAPE_HINT, p.w);
    if (need <= avail) { // everything fits: key table + tape hint
      this.scroll = 0; this.maxScroll = 0;
      CONTROLS.forEach(([k, d], i) => { const col = Math.floor(i / per), li = i % per, x = p.x + col * (cw + 14), yy = p.y + li * rh;
        txt(c, k, x, yy, PAL.yel, { maxW: kw - 4 }); txt(c, d, x + kw, yy, PAL.gryL, { maxW: cw - kw }); });
      const ty = p.y + per * rh + 4; hl.forEach((l, i) => txt(c, l, p.x, ty + i * 9, PAL.amb));
    } else { // small window: one scrolling list (keys, then the hint lines)
      const list = CONTROLS.map(([k, d]) => ({ k, d })).concat(hl.map((l) => ({ h: l }))), vis = Math.max(1, Math.floor((p.h - 15 - 6) / rh));
      this.maxScroll = Math.max(0, list.length - vis); this.scroll = clamp(this.scroll, 0, this.maxScroll);
      list.slice(this.scroll, this.scroll + vis).forEach((r, i) => { const yy = p.y + i * rh;
        if (r.h) txt(c, r.h, p.x, yy, PAL.amb, { maxW: p.w }); else { txt(c, r.k, p.x, yy, PAL.yel, { maxW: kw - 4 }); txt(c, r.d, p.x + kw, yy, PAL.gryL, { maxW: cw - kw }); } });
      const up = this.scroll > 0, dn = this.scroll < this.maxScroll;
      txt(c, (up ? "▲" : "") + (dn ? "▼" : "") + " " + (this.scroll + 1) + "–" + Math.min(list.length, this.scroll + vis) + "/" + list.length, p.r, p.b - 11, PAL.yel, { al: 1, maxW: p.w - 130 });
    }
    btn(c, "cBack", p.x, p.b - 14, Math.min(120, p.w), "НАЗАД", () => this.back(), { h: 14 });
  },
  // arrows / wheel scroll the list when it does not fit
  key(code) { if (!this.maxScroll) return false; const d = code === "ArrowUp" || code === "KeyW" ? -1 : code === "ArrowDown" || code === "KeyS" ? 1 : 0; if (!d) return false;
    const n = clamp(this.scroll + d, 0, this.maxScroll); if (n !== this.scroll) { this.scroll = n; uiSfx("move"); } return true; },
  wheel(d) { return this.key(d > 0 ? "ArrowDown" : "ArrowUp"); },
  back() { this.scroll = 0; uiGo(UI.back.controls || "main"); },
};
// ---------- developer menu (opened from the console with G.debug()) ----------
let DEBUG_RET = null;
const DEBUG_ROWS = [
  ["dGodOn", "GOD ON", "godOn"], ["dGodOff", "GOD OFF", "godOff"],
  ["dGodAllOn", "GOD ALL ON", "godAllOn"], ["dGodAllOff", "GOD ALL OFF", "godAllOff"],
  ["dSpawnOn", "SPAWN ON", "spawnOn"], ["dSpawnOff", "SPAWN OFF", "spawnOff"],
  ["dHold", "HOLD SCENE", "hold"], ["dRelease", "RELEASE SCENE", "release"],
  ["dClear", "CLEAR ENEMIES", "clear"], ["dKill", "KILL ALL", "kill"],
  ["dSpawn", "SPAWN 3", "spawn"], ["dSkip", "NEXT ZONE", "skip"],
  ["dWave", "WAVE NOW", "wave"], ["dBoss", "BOSS NOW", "boss"], ["dBossHp", "BOSS HP 50%", "bosshp"],
  ["dCycle", "RESET CYCLE", "cycle"], ["dShop", "SHOP NOW", "shop"], ["dShopEnd", "END SHOP", "shopend"],
  ["dTape", "SPAWN TAPE", "tape"], ["dTapeForce", "FORCE TAPE", "tapeforce"],
  ["dCoins", "+100 COINS", "coins"], ["dKit", "FULL KIT", "kit"],
  ["dHurt", "HURT 10", "hurt"], ["dDown", "DOWN PLAYER", "down"], ["dDownAll", "DOWN ALL", "downall"],
  ["dBleed", "FAST BLEED", "bleed"], ["dResults", "RESULTS NOW", "results"],
  ["dRush", "RUSH", "rush"], ["dAim", "AIM ENEMY", "aim"],
  ["dYaw", "FREE YAW", "yaw"], ["dL0", "LEVEL 0", "level0"],
  ["dL6", "LEVEL 6", "level6"], ["dL7", "LEVEL 7", "level7"],
  ["dInfo", "SHOW INFO", "info"],
];
const DEBUG_RUN_ONLY = new Set(["hold", "release", "clear", "kill", "spawn", "skip", "wave", "boss", "bosshp", "cycle", "shop", "shopend", "tape", "tapeforce", "coins", "kit", "hurt", "down", "downall", "bleed", "results", "rush", "level0", "level6", "level7"]);
function debugMenu() {
  if (UI.scr === "debug") { SCREENS.debug.back(); return; }
  DEBUG_RET = { scr: UI.scr, mode: S.mode };
  if (!NET.run && S.mode === "play" && !UI.scr) pauseGame();
  SCREENS.debug.scroll = 0; uiGo("debug");
}
function debugServer(cmd, a) {
  if (!NET.debug) { toast("SERVER DEBUG OFF", PAL.red); return false; }
  return netSend(Object.assign({ t: "dbg", cmd }, a || {}));
}
function debugDo(k) {
  const mp = NET.run;
  if (!mp && S.mode !== "play" && S.mode !== "pause" && DEBUG_RUN_ONLY.has(k)) { toast("START A RUN FIRST", PAL.amb); return; }
  switch (k) {
    case "godOn": mp ? debugServer("god", { on: true }) : (S.god = true); break;
    case "godOff": mp ? debugServer("god", { on: false }) : (S.god = false); break;
    case "godAllOn": mp ? debugServer("godall", { on: true }) : (S.god = true); break;
    case "godAllOff": mp ? debugServer("godall", { on: false }) : (S.god = false); break;
    case "spawnOn": mp ? debugServer("nospawn", { on: false }) : (S.noSpawn = false); break;
    case "spawnOff": mp ? debugServer("nospawn", { on: true }) : (S.noSpawn = true); break;
    case "hold": mp ? debugServer("hold", { on: true }) : window.G.hold(true); break;
    case "release": mp ? debugServer("hold", { on: false }) : window.G.hold(false); break;
    case "clear": mp ? debugServer("killall") : (EN.length = 0); break;
    case "kill": if (mp) debugServer("killall"); else for (const e of EN.slice()) killEnemy(e, 0, 0, false); break;
    case "spawn": mp ? debugServer("spawn", { n: 3, d: 6 }) : window.G.spawn(3); break;
    case "skip": if (mp) debugServer("skip"); else if (S.cyc) { S.cyc.next = bar() + 1; doShift(); } break;
    case "wave": mp ? debugServer("wave") : window.G.wave(); break;
    case "boss": mp ? debugServer("boss") : window.G.boss(); break;
    case "bosshp": if (mp) debugServer("bosshp", { f: 0.5 }); else if (S.boss) S.boss.hp = Math.max(1, S.boss.max * 0.5); else toast("NO BOSS", PAL.amb); break;
    case "cycle": if (mp) debugServer("cycle"); else if (S.cyc) { S.cyc.count = 0; S.cyc.waveAt = 90; S.cyc.bossAt = 99; } break;
    case "shop": mp ? debugServer("shop", { now: 1 }) : window.G.shop.force(true); break;
    case "shopend": mp ? debugServer("shopend") : window.G.shop.exit(); break;
    case "tape": mp ? debugServer("tape", { d: 4 }) : window.G.tape.spawn(4); break;
    case "tapeforce": mp ? debugServer("tapeforce", { on: true }) : window.G.tape.force(true); break;
    case "coins": mp ? debugServer("coins", { d: 100 }) : window.G.coins.set((S.coins | 0) + 100); break;
    case "kit": if (mp) ["rail", "gren", "vest", "water", "take"].forEach((k2) => debugServer("items", { k: k2 })); else ["rail", "gren", "vest", "water", "take"].forEach((k2) => window.G.give(k2)); break;
    case "hurt": mp ? debugServer("hurt", { a: 10 }) : window.G.hurt(10); break;
    case "down": mp ? debugServer("down") : window.G.hurt(999); break;
    case "downall": mp ? debugServer("downall") : window.G.hurt(999); break;
    case "bleed": if (mp) debugServer("bleed", { t: 0.2 }); else toast("CO-OP ONLY", PAL.amb); break;
    case "results": if (mp) debugServer("results"); else toast("CO-OP ONLY", PAL.amb); break;
    case "rush": if (mp) debugServer("rush"); else toast("CO-OP ONLY", PAL.amb); break;
    case "aim": window.G.net.aim(); break;
    case "yaw": window.G.net.freeYaw(); break;
    case "level0": mp ? debugServer("zone", { ti: 0 }) : window.G.setLevel(0); break;
    case "level6": mp ? debugServer("zone", { ti: 6 }) : window.G.setLevel(6); break;
    case "level7": mp ? debugServer("zone", { ti: 7 }) : window.G.setLevel(7); break;
    case "info": toast((mp ? "COOP" : "SOLO") + "  ZONE " + S.ti + "  EN " + EN.length + "  FPS " + S.fps, PAL.grnL); break;
  }
}
SCREENS.debug = {
  scroll: 0, maxScroll: 0,
  draw(c) {
    const W = UI.W, A = osd(c, NET.run ? "rec" : "pause", "ARROWS SELECT · ENTER ACT · ESC BACK"), rows = DEBUG_ROWS;
    c.fillStyle = "rgba(4,6,8,0.78)"; c.fillRect(0, 0, W, UI.H);
    const cols = W >= 520 ? 2 : 1, per = Math.ceil(rows.length / cols), rh = A.bot - A.top >= 240 ? 14 : 12;
    const pw = Math.round(Math.min(W - 2 * U_M - 6, cols === 2 ? 560 : 300)), need = 22 + per * rh + 4 + 18 + 15 + 6;
    const ph = Math.min(A.bot - A.top, need), y = Math.round(A.top + (A.bot - A.top - ph) / 2), p = panel(c, (W - pw) / 2, y, pw, ph, "DEBUG / DEV", { accent: PAL.amb });
    const cw = cols === 2 ? (p.w - 10) >> 1 : p.w, vis = cols === 1 ? Math.max(4, Math.floor((p.h - 15 - 25) / rh)) : per;
    if (cols === 1) {
      const fi = rows.findIndex((r) => r[0] === UI.focus);
      if (fi >= 0) { if (fi < this.scroll) this.scroll = fi; if (fi >= this.scroll + vis) this.scroll = fi - vis + 1; }
      this.maxScroll = Math.max(0, rows.length - vis); this.scroll = clamp(this.scroll, 0, this.maxScroll);
    } else { this.scroll = 0; this.maxScroll = 0; }
    rows.forEach((r, i) => {
      const col = cols === 2 ? Math.floor(i / per) : 0, li = cols === 2 ? i % per : i - this.scroll, shown = li >= 0 && li < vis;
      if (shown) btn(c, r[0], p.x + col * (cw + 10), p.y + li * rh, cw, r[1], () => debugDo(r[2]), { h: rh - 1, col: PAL.gryL });
      else UI.items.push({ id: r[0], x: 0, y: -50, w: 0, h: 0, kind: "btn", hid: true, act: () => debugDo(r[2]), label: r[1] });
    });
    const by = p.b - 14, status = (NET.run ? (NET.debug ? "SERVER DEBUG ON" : "SERVER DEBUG OFF") : "SOLO") + "  ·  ZONE " + S.ti + "  ·  EN " + EN.length;
    txt(c, status, p.r, by - 18, NET.run && !NET.debug ? PAL.red : PAL.gry, { al: 1, maxW: p.w });
    if (!NET.run) txt(c, "GOD " + (S.god ? "ON" : "OFF") + "  ·  SPAWN " + (S.noSpawn ? "OFF" : "ON"), p.r, by - 9, PAL.gryD, { al: 1, maxW: p.w });
    btn(c, "dBack", p.x, by, Math.min(120, p.w), "BACK", () => this.back(), { h: 14 });
    if (this.maxScroll) txt(c, (this.scroll ? "▲" : "") + (this.scroll < this.maxScroll ? "▼" : "") + " " + (this.scroll + 1) + "-" + Math.min(rows.length, this.scroll + vis) + "/" + rows.length, p.r, by + 3, PAL.yel, { al: 1, maxW: p.w - 130 });
  },
  key(code) {
    if (!this.maxScroll) return false;
    const d = code === "ArrowUp" || code === "KeyW" ? -1 : code === "ArrowDown" || code === "KeyS" ? 1 : 0;
    if (!d) return false;
    const i = Math.max(0, DEBUG_ROWS.findIndex((r) => r[0] === UI.focus)), n = clamp(i + d, 0, DEBUG_ROWS.length - 1);
    UI.focus = DEBUG_ROWS[n][0]; this.scroll = clamp(n, 0, this.maxScroll); uiSfx("move"); return true;
  },
  back() {
    const r = DEBUG_RET || { scr: null, mode: S.mode }; DEBUG_RET = null;
    if (!NET.run && r.mode === "play" && S.mode === "pause") resumeGame(); else uiGo(r.scr || null);
  },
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
// ---------- permanent progression: one +4% pick from three after a lost run ----------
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
  draw(c) {
    const W = UI.W, o = S.upOffer; if (!o || !o.picks.length) return;
    c.fillStyle = "rgba(4,6,8,0.88)"; c.fillRect(0, 0, W, UI.H);
    const A = osd(c, "stop", "←→ ВЫБОР · ENTER ОК"), n = o.picks.length, gap = W >= 450 ? 10 : 6;
    const cw = Math.floor((Math.min(W - 2 * U_M - 6, 540) - gap * (n - 1)) / n), ch = Math.min(174, A.bot - A.top - 43);
    const x0 = Math.floor((W - n * cw - (n - 1) * gap) / 2), y = Math.round(A.top + (A.bot - A.top - ch - 43) / 2), cy = y + 29;
    txt(c, "СТАНЬ СИЛЬНЕЕ", W / 2, y, PAL.wht, { al: 0.5, s: ch >= 150 ? 2 : 1 });
    txt(c, "ОДНО УЛУЧШЕНИЕ · НАВСЕГДА", W / 2, y + (ch >= 150 ? 18 : 12), PAL.gry, { al: 0.5 });
    o.picks.forEach((k, i) => {
      const u = LOC.upg[k], lv = UPG[k] | 0, x = x0 + i * (cw + gap), mid = x + cw / 2;
      const col = ["#f2d43a", "#71d9d0", "#c1a0ed"][i], id = "up_" + k;
      const foc = item({ id, x, y: cy, w: cw, h: ch, kind: "btn", label: u.n, act: () => pickUpgrade(k) });
      panel(c, x, cy, cw, ch, "", { accent: foc ? col : PAL.edge, bg: foc ? "#20262a" : "#101519" });
      hline(c, x + 6, cy + 3, cw - 12, col);
      txt(c, "0" + (i + 1), x + 7, cy + 9, foc ? col : PAL.gryD);
      c.fillStyle = col;
      UP_ICONS[k].forEach((row, r) => { for (let j = 0; j < row.length; j++) if (row[j] === "1") c.fillRect(Math.round(mid - 7) + j * 2, cy + 9 + r * 2, 2, 2); });
      // Split the longest name rather than shrinking or truncating the pixel font.
      const name = k === "rate" && tw(u.n) > cw - 12 ? ["СКОРО", "СТРЕЛЬНОСТЬ"] : wrapStr(u.n, cw - 12);
      name.forEach((line, j) => txt(c, line, mid, cy + 29 + j * 9, PAL.wht, { al: 0.5 }));
      txt(c, "+4%", mid, cy + 49, col, { al: 0.5, s: 2 });
      wrapStr(u.d, cw - 12).forEach((line, j) => txt(c, line, mid, cy + 67 + j * 9, PAL.gryL, { al: 0.5 }));
      txt(c, "УР. " + lv + " → " + (lv + 1), mid, cy + ch - 29, col, { al: 0.5 });
      const sw = (cw - 16) / UPGRADE_MAX;
      for (let j = 0; j < UPGRADE_MAX; j++) { c.fillStyle = j < lv ? col : j === lv ? PAL.wht : "#30383b"; c.fillRect(Math.round(x + 8 + j * sw), cy + ch - 18, Math.max(1, Math.floor(sw) - 1), 3); }
      txt(c, foc ? "[ ВЫБРАТЬ ]" : "ВЫБРАТЬ", mid, cy + ch - 11, foc ? PAL.wht : PAL.gryD, { al: 0.5 });
    });
    txt(c, "СОХРАНЯЕТСЯ МЕЖДУ ЗАБЕГАМИ", W / 2, cy + ch + 7, PAL.gry, { al: 0.5 });
  },
};
// ---------- solo death screen ----------
SCREENS.over = {
  draw(c) {
    const W = UI.W, A = osd(c, "stop", HINT_NAV), o = S.over || { score: 0, kills: 0, time: 0, maxCombo: 0, bossKills: 0, best: 0, nb: false, loop: 0 };
    const pw = Math.round(Math.min(W - 2 * U_M - 6, 320)), avail = A.bot - A.top, cellH = avail >= 150 ? 30 : 27, ph = Math.min(avail, 22 + 12 + 2 * cellH + 6 + 15 + 6);
    const y = Math.round(A.top + (avail - ph) / 2), p = panel(c, (W - pw) / 2, y, pw, ph, "ЗАПИСЬ ОБОРВАЛАСЬ", { accent: PAL.red });
    txt(c, "ТЕБЯ ПОГЛОТИЛА ТЬМА · ЦИКЛ " + (o.loop + 1), W / 2, p.y, PAL.gryL, { al: 0.5, maxW: p.w });
    const cells = [[String(o.score), "ОЧКИ"], [String(o.kills), "УБИЙСТВ"], [fmtTime(o.time), "ВРЕМЯ"], ["X" + o.maxCombo, "МАКС. КОМБО"], [String(o.bossKills), "БОССОВ"], [o.nb ? "НОВЫЙ!" : String(o.best), "РЕКОРД"]];
    const cw = Math.floor(p.w / 3);
    cells.forEach(([v, l], i) => { const cx = p.x + (i % 3) * cw + cw / 2, cy = p.y + 12 + Math.floor(i / 3) * cellH, hi = i === 5 && o.nb;
      const s = fitScale(v, cw - 6, 2); txt(c, v, cx, cy, hi ? (blinkOn() ? PAL.yel : PAL.amb) : PAL.wht, { al: 0.5, s, maxW: cw - 4 }); txt(c, l, cx, cy + 7 * s + 2, PAL.gry, { al: 0.5, maxW: cw - 4 }); });
    const b2 = Math.floor((p.w - 6) / 2);
    btn(c, "bAgain", p.x, p.b - 14, b2, "ЕЩЁ РАЗ", () => { AUDIO.init(); startGame(); lockPointer(); }, { hot: true });
    btn(c, "bMenu", p.r - b2, p.b - 14, b2, "В МЕНЮ", () => toMenu());
  },
  back() { toMenu(); },
};
