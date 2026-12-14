// Player customisation: palette rules, unique glow per room (server lookAssign), lobby sync over the protocol, localStorage
// persistence, the ПЕРСОНАЖ screen (main menu + lobby) layout, the low-poly player model (colours, poses, budget), and
// remote players in a real co-op run (normal zone, underwater, flood, firing, hit, DOWNED). Needs the server (PORT, LR_DEBUG=1).
import { createRequire } from "module";
import fs from "node:fs";
import { createBot, sleep } from "./botlib.mjs";
import { launch, mkPage, check, press, pressWhen, waitScr, uiCreate, hasItem, lobby } from "./uilib.mjs";
const G = createRequire(import.meta.url)("../server/shared.js");
const PORT = process.env.PORT || 8099, WS = `ws://localhost:${PORT}/ws`, DIR = "/data/liminal_rush/shots/look";
const res = []; const ok = (c, m) => { res.push(!!c); console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const J = (v) => JSON.stringify(v);
fs.mkdirSync(DIR, { recursive: true }); // portable (the old "mkdir -p" only worked on POSIX)
// ================= A) palette + assignment rules (shared code, same as server and client) =================
const NG = G.PCOLORS.length, NB = G.BODY_COLORS.length, NV = G.HEAD_NAMES.length;
{ let mn = 9, pr = ""; for (let i = 0; i < NG; i++) for (let j = i + 1; j < NG; j++) { const d = G.lookDist(G.PCOLORS[i], G.PCOLORS[j]); if (d < mn) { mn = d; pr = G.PCOLOR_NAMES[i] + "/" + G.PCOLOR_NAMES[j]; } }
  ok(NG >= 5 && mn >= 0.12, NG + " glow colours, every pair clearly different (min OKLab dE " + mn.toFixed(3) + " " + pr + ")"); }
{ let mn = 9; for (const p of G.PCOLORS) for (const d of G.DANGER_COLORS) mn = Math.min(mn, G.lookDist(p, d)); ok(mn >= 0.1, "no glow colour can be mistaken for enemy eyes / DOWNED red / medkit green (min dE " + mn.toFixed(3) + ")"); }
{ let mn = 9; for (let i = 0; i < NB; i++) for (let j = i + 1; j < NB; j++) mn = Math.min(mn, G.lookDist(G.BODY_COLORS[i], G.BODY_COLORS[j])); ok(NB >= 6 && mn >= 0.07, NB + " suit colours, all distinct (min dE " + mn.toFixed(3) + ")"); }
{ const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], en = lum([0.055, 0.05, 0.065]); const m = Math.min(...G.BODY_COLORS.map(lum)); ok(m > en * 3, "suits never as dark as the shadow enemies (darkest suit luma " + m.toFixed(3) + " vs enemy " + en.toFixed(3) + ")"); }
ok(J(G.lookAssign({ b: 2, g: 3, v: 1 }, [])) === J({ b: 2, g: 3, v: 1 }), "free wish is granted as is");
{ const a = G.lookAssign({ b: 0, g: 3, v: 0 }, [{ b: 1, g: 3, v: 0 }]); let best = -1, bd = 9; for (let i = 0; i < NG; i++) if (i !== 3 && G.lookDist(G.PCOLORS[3], G.PCOLORS[i]) < bd) { bd = G.lookDist(G.PCOLORS[3], G.PCOLORS[i]); best = i; }
  ok(a.g === best && a.b === 0, "taken glow -> perceptually nearest free one (" + G.PCOLOR_NAMES[3] + " -> " + G.PCOLOR_NAMES[a.g] + ")"); }
ok(J(G.lookClean({ b: "x", g: 99, v: -3 })) === J({ b: -1, g: -1, v: -1 }) && J(G.lookClean(null)) === J({ b: -1, g: -1, v: -1 }) && J(G.lookClean({ b: 1.5, g: 2, v: 2 })) === J({ b: -1, g: 2, v: 2 }), "garbage looks are sanitised");
{ let bad = 0; const rnd = (n) => Math.floor(Math.random() * (n + 2)) - 1;
  for (let t = 0; t < 3000; t++) { const room = []; const n = 1 + Math.floor(Math.random() * G.NETCFG.maxPlayers); for (let i = 0; i < n; i++) room.push(G.lookAssign({ b: rnd(NB), g: Math.random() < 0.5 ? 0 : rnd(NG), v: rnd(NV) }, room));
    const gs = room.map((l) => l.g); if (new Set(gs).size !== gs.length || room.some((l) => !(l.b >= 0 && l.b < NB && l.g >= 0 && l.g < NG && l.v >= 0 && l.v < NV))) bad++; }
  ok(bad === 0, "3000 random rooms (1-" + G.NETCFG.maxPlayers + " players, half of them wanting the same glow): glow always unique, parts always valid (" + bad + " bad)"); }
{ const room = []; for (let i = 0; i < G.NETCFG.maxPlayers; i++) room.push(G.lookAssign({ b: -1, g: -1, v: -1 }, room)); ok(new Set(room.map((l) => l.g)).size === room.length && new Set(room.map((l) => l.b)).size === room.length, "players without a saved look get distinct suits and glows (" + J(room.map((l) => [l.b, l.g, l.v])) + ")"); }
// ================= B) protocol: unique glow, substitution notice, lobby sync, frozen during a run =================
const lkOf = (b) => { b.lk = []; b.ws.on("message", (d) => { try { const m = JSON.parse(d.toString()); if (m.t === "lk") b.lk.push(m); } catch (e) {} }); return b; };
const plOf = (b, id) => b.room && b.room.pl.find((p) => p.id === id);
{
  const A = lkOf(await createBot(WS, "A")); A.send({ t: "create", name: "AAA", look: { b: 1, g: 3, v: 2 } }); await A.wait((x) => x.room);
  const me = plOf(A, A.id); ok(me && me.c === 3 && me.b === 1 && me.v === 2, "create: wished look applied (" + J(me && { c: me.c, b: me.b, v: me.v }) + ")");
  const bots = [A];
  for (let i = 0; i < 4; i++) { const b = lkOf(await createBot(WS, "B" + i)); b.send({ t: "join", code: A.room.code, name: "B" + i, look: { b: 1, g: 3, v: 2 } }); await b.wait((x) => x.room); bots.push(b); await sleep(150); }
  await sleep(400); const pl = bots[0].room.pl, gs = pl.map((p) => p.c);
  ok(pl.length === 5 && new Set(gs).size === 5, "5 players all wanting " + G.PCOLOR_NAMES[3] + ": glows " + gs.map((g) => G.PCOLOR_NAMES[g]).join(", ") + " (unique)");
  ok(bots.slice(1).every((b) => b.lk.length === 1 && b.lk[0].w === 3 && b.lk[0].g === plOf(A, b.id).c) && A.lk.length === 0, "each substituted player got a notice {lk: wanted -> given}");
  ok(pl.every((p) => p.b === 1 && p.v === 2), "suit / head are free (no forced change)");
  const B = bots[1], free = [...Array(NG).keys()].find((i) => !gs.includes(i));
  B.send({ t: "look", b: 6, g: free === undefined ? plOf(A, B.id).c : free, v: 0 }); await sleep(500);
  { const p = plOf(A, B.id); ok(p && p.b === 6 && p.v === 0 && (free === undefined || p.c === free), "lobby change synced to everyone (" + J(p && { c: p.c, b: p.b, v: p.v }) + ")"); }
  B.lk.length = 0; B.send({ t: "look", b: 6, g: 3, v: 0 }); await sleep(500);
  { const p = plOf(A, B.id), gs2 = A.room.pl.map((q) => q.c); ok(p.c !== 3 && new Set(gs2).size === 5 && B.lk.length === 1 && B.lk[0].w === 3, "lobby: asking for a taken glow keeps the old/nearest free one + notice (" + G.PCOLOR_NAMES[p.c] + ")"); }
  B.send({ t: "look", b: 99, g: "x", v: { a: 1 } }); await sleep(400); { const p = plOf(A, B.id); ok(p && p.b >= 0 && p.b < NB && p.c >= 0 && p.c < NG && p.v >= 0 && p.v < NV && !B.closed, "malformed look message ignored safely"); }
  const before = J(A.room.pl.map((p) => [p.id, p.c, p.b, p.v]));
  A.send({ t: "start" }); await A.wait((x) => x.kf, 10000); bots[2].send({ t: "look", b: 0, g: 0, v: 1 }); await sleep(800);
  ok(J(A.room.pl.map((p) => [p.id, p.c, p.b, p.v])) === before, "looks are frozen while a run is in progress");
  for (const b of bots) b.close();
}
// ================= C) browser: menu screen, persistence, model, lobby, remote players =================
const browser = await launch(); const errs = [];
const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
const page = await ctx.newPage(); page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !/WebGL|GPU stall|Automatic fallback|swiftshader|AudioContext|ERR_CONNECTION_REFUSED|WebSocket connection/i.test(m.text())) errs.push(m.type() + ": " + m.text().slice(0, 300)); });
page.on("pageerror", (e) => errs.push("PAGEERROR: " + e.message));
const boot = async () => { await page.goto(`http://localhost:${PORT}/?test&lang=ru`); await page.waitForFunction(() => window.G && window.G.ui && window.G.ui.scr === "main", null, { timeout: 15000 }); await sleep(300); };
await boot(); await page.evaluate("localStorage.removeItem('lr_look'); sessionStorage.setItem('lr_f11', '1')"); await boot();
const ev = async (c) => { const r = await page.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
const ch = () => ev("JSON.stringify(G.char.get())");
const frames = async (n = 2) => { let last = await ev("G.S.real"), k = 0; const t0 = Date.now(); while (k < n && Date.now() - t0 < 9000) { await sleep(60); const r = await ev("G.S.real"); if (r !== last) { k++; last = r; } } };
const lay = async (tag, vps) => { for (const [w, h] of vps) { await page.setViewportSize({ width: w, height: h }); await frames(3); const c = await check(page);
  ok(c.scr === "look" && !c.ov.length && !c.out.length, tag + " " + w + "x" + h + ": " + c.n + " labels, no overlap / clipping" + (c.ov.length || c.out.length ? " OV=" + J(c.ov).slice(0, 240) + " OUT=" + J(c.out).slice(0, 160) : ""));
  await page.screenshot({ path: `${DIR}/${tag}_${w}x${h}.png` }); } await page.setViewportSize({ width: 800, height: 450 }); await frames(2); };
{ const c = await ch(); ok(!c.set, "fresh profile: no saved look (server hands out distinct defaults)"); }
ok(await hasItem(page, "mLook"), "main menu has ПЕРСОНАЖ"); await pressWhen(page, "mLook"); ok(await waitScr(page, "look"), "ПЕРСОНАЖ screen opens from the main menu");
await lay("menu_look", [[1280, 720], [800, 450], [480, 270], [320, 200], [400, 700], [1920, 1080]]);
{ const c0 = await ch(); await press(page, "lkBody"); await press(page, "lkGlow"); await press(page, "lkHead"); await frames(2); const c1 = await ch();
  ok(c1.b === (c0.b + 1) % NB && c1.g === (c0.g + 1) % NG && c1.v === (c0.v + 1) % NV && c1.set, "suit / glow / head buttons step through the options (" + J([c0.b, c0.g, c0.v]) + " -> " + J([c1.b, c1.g, c1.v]) + ")");
  const ls = await ev("localStorage.getItem('lr_look')"); ok(ls && ls.b === c1.b && ls.g === c1.g && ls.v === c1.v, "saved to localStorage " + J(ls)); }
{ const p0 = await ch(); for (const id of ["lkPose", "lkWpn", "lkBg"]) await press(page, id); await frames(2); const p1 = await ch(); ok(p1.pose !== p0.pose && p1.wpn !== p0.wpn && p1.bg !== p0.bg, "preview pose / weapon / background switch"); }
// every pose x a few backgrounds renders the preview
{ const sh = []; for (let pose = 0; pose < 6; pose++) { await ev(`G.char.set({ pose: ${pose}, bg: ${pose + 1}, wpn: ${pose % 2} })`); await frames(2); const st = await ev("JSON.stringify(G.char.stats())"); sh.push(st.pv); await page.screenshot({ path: `${DIR}/preview_pose${pose}.png` }); }
  ok(sh.every((n) => n === 0 || n > 20) && errs.length === 0, "preview renders all 6 poses (stand/run/fire/slide/swim/DOWNED) without errors"); }
await ev("G.char.set({ b: 4, g: 5, v: 1 })"); await press(page, "lkDone"); ok(await waitScr(page, "main"), "ГОТОВО returns to the main menu");
await boot(); { const c = await ch(); ok(c.set && c.b === 4 && c.g === 5 && c.v === 1, "look restored after a reload (" + J([c.b, c.g, c.v]) + ")"); }
// ---- model: colours, budget, variants, poses ----
{
  const shp = (b, g, v, o = {}) => ev(`JSON.stringify(G.char.shape(${b}, ${g}, ${v}, ${J(o)}))`), near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 0.03;
  let okc = true, maxN = 0, msg = "";
  for (let g = 0; g < NG; g++) for (const b of [g % NB, (g + 3) % NB]) { const s = await shp(b, g, g % NV); maxN = Math.max(maxN, s.n);
    const glow = s.cols.filter((c) => c[3] > 0 && near(c, G.PCOLORS[g])).length, suit = s.cols.filter((c) => near(c, G.BODY_COLORS[b].map((v) => v * 0.92))).length;
    if (glow < 6 || suit < 6) { okc = false; msg += ` g${g}b${b}: glow ${glow} suit ${suit}`; } }
  ok(okc, "every look: glow colour on >= 6 parts (visor, backpack, chest, shoulders, weapon...) and suit colour on >= 6 parts" + msg);
  ok(maxN <= 60, "player model budget: " + maxN + " boxes (<= 60)");
  const vs = []; for (let v = 0; v < NV; v++) vs.push(await shp(0, 0, v)); ok(new Set(vs.map((s) => s.n + ":" + s.bb.join(","))).size === NV, "3 head variants have different geometry (" + vs.map((s) => s.n + " boxes, top " + s.bb[4]).join(" / ") + ")");
  const st = await shp(0, 0, 0), dn = await shp(0, 0, 0, { downed: 1 }), sl = await shp(0, 0, 0, { slide: 1 }), sw = await shp(0, 0, 0, { swim: 1 }), fi = await shp(0, 0, 0, { fire: 1 }), ru = await shp(0, 0, 0, { spd: 6, ph: 1.2 });
  const h = (s) => s.bb[4] - s.bb[1], cy = (s) => s.ctr.reduce((a, c) => a + c[1], 0) / s.ctr.length, dz = (s) => s.bb[5] - s.bb[2];
  ok(h(st) > 1.7 && h(st) < 2.1, "standing height " + h(st).toFixed(2) + " m (matches the 1.8 m player capsule)");
  ok(cy(dn) < 0.45 && cy(sl) < cy(st) * 0.75 && dz(sw) > dz(st) * 1.3, "poses: DOWNED lies flat (centroid " + cy(dn).toFixed(2) + " m), slide crouches (" + cy(sl).toFixed(2) + " vs " + cy(st).toFixed(2) + "), swim stretches out (depth " + dz(sw).toFixed(2) + " vs " + dz(st).toFixed(2) + ")");
  ok(J(ru.ctr) !== J(st.ctr) && J(fi.ctr) !== J(st.ctr), "run cycle and firing recoil move the model");
  const t = await ev("(() => { const t0 = performance.now(); for (let i = 0; i < 400; i++) G.char.shape(i % 8, i % 7, i % 3, { spd: 5, ph: i * 0.3 }); return (performance.now() - t0) / 400; })()");
  ok(t < 1.0, "cheap to draw: " + (t * 1000).toFixed(0) + " µs per model incl. test overhead");
}
// ---- lobby: create with the saved look, a bot wanting the same glow, ПЕРСОНАЖ in the lobby skips taken colours ----
const code = await uiCreate(page, "ХОСТ", "localhost:" + PORT); ok(!!code, "room created " + code);
const myId = () => ev("G.net.NET.id");
{ const L = await lobby(page), me = L.pl.find((p) => p.id === L.you || p.n === "ХОСТ"); ok(me && me.c === 5 && me.b === 4 && me.v === 1, "lobby: host uses the saved look (" + J(me && [me.b, me.c, me.v]) + ")"); }
const b1 = lkOf(await createBot(WS, "bot1", { brain: "idle" })); b1.send({ t: "join", code, name: "ДРУГ", look: { b: 4, g: 5, v: 1 } }); await b1.wait((x) => x.room); await sleep(600);
{ const L = await lobby(page), id = await myId(), me = L.pl.find((p) => p.id === id), ot = L.pl.find((p) => p.id === b1.id);
  ok(ot && ot.c !== me.c && b1.lk.length === 1, "identical wish from a 2nd player -> different glow (" + G.PCOLOR_NAMES[me.c] + " vs " + G.PCOLOR_NAMES[ot.c] + "), notice sent"); }
await page.screenshot({ path: `${DIR}/lobby_2p.png` });
ok(await hasItem(page, "bLook"), "lobby has ПЕРСОНАЖ"); await pressWhen(page, "bLook"); ok(await waitScr(page, "look"), "ПЕРСОНАЖ opens from the lobby");
await lay("lobby_look", [[800, 450], [480, 270], [320, 200], [1280, 720]]);
{ const oc = plOf(b1, b1.id).c; await ev(`G.char.set({ g: ${(oc + NG - 1) % NG} })`); await sleep(500); await press(page, "lkGlow"); await sleep(700);
  const c = await ch(), id = await myId(), seen = plOf(b1, id); ok(c.cur.g !== oc && seen && seen.c === c.cur.g, "lobby: glow button skips the colour the other player has, server + other player see the change (" + G.PCOLOR_NAMES[c.cur.g] + ")"); }
{ await press(page, "lkBody"); await sleep(700); const c = await ch(), seen = plOf(b1, await myId()); ok(seen && seen.b === c.cur.b, "lobby: suit change reaches the other player (suit " + c.cur.b + ")"); }
{ const oc = plOf(b1, b1.id).c; await ev(`G.char.set({ g: ${oc} })`); await sleep(900); const c = await ch(), L = await lobby(page), me = L.pl.find((p) => p.n === "ХОСТ");
  ok(me.c !== oc && /ЗАНЯТА/.test(c.note || ""), "lobby: forcing a taken glow is refused by the server, note shown (" + c.note + ")"); }
{ const myc = (await lobby(page)).pl.find((p) => p.n === "ХОСТ").c; b1.lk.length = 0; b1.send({ t: "look", b: 2, g: myc, v: 2 }); await sleep(700);
  const L = await lobby(page), ot = L.pl.find((p) => p.id === b1.id); ok(ot.c !== myc && ot.b === 2 && ot.v === 2 && b1.lk.length === 1, "other player asking for my glow gets another one; suit/head arrive in my lobby"); }
await press(page, "lkDone"); ok(await waitScr(page, "lobby"), "ГОТОВО returns to the lobby");
const b2 = lkOf(await createBot(WS, "bot2", { brain: "idle" })); b2.send({ t: "join", code, name: "ТРЕТИЙ" }); await b2.wait((x) => x.room); await sleep(500);
{ const L = await lobby(page); ok(new Set(L.pl.map((p) => p.c)).size === 3, "3 players, 3 different glows (" + L.pl.map((p) => G.PCOLOR_NAMES[p.c]).join(", ") + ")"); await page.setViewportSize({ width: 480, height: 270 }); await frames(3); const c = await check(page); ok(!c.ov.length && !c.out.length, "lobby with avatars 480x270: no overlap"); await page.screenshot({ path: `${DIR}/lobby_3p_480.png` }); await page.setViewportSize({ width: 800, height: 450 }); }
// ---- run: remote players seen by the host in different situations ----
await pressWhen(page, "bStart"); { const t0 = Date.now(); while (Date.now() - t0 < 12000 && !(await ev("G.net.NET.run && G.S.mode === 'play'"))) await sleep(200); }
ok(await ev("G.net.NET.run"), "co-op run started");
const dbg = (cmd, a = {}) => ev(`G.net.dbg(${J(cmd)}, ${J(a)})`);
await dbg("godall", { on: true }); await dbg("nospawn", { on: true }); await dbg("killall"); await sleep(1500);
const place = async (tag) => { // both bots in front of the host, facing the camera
  const P = await ev("JSON.stringify({ x: G.P.x, z: G.P.z, yaw: G.P.yaw })"); const spots = [];
  for (const [b, side, d] of [[b1, 0.25, 3.2], [b2, -0.25, 3.6]]) { const a = P.yaw + side, x = P.x - Math.sin(a) * d, z = P.z - Math.cos(a) * d; b.send({ t: "dbg", cmd: "tp", x, z }); b.yaw = Math.atan2(-(P.x - x), -(P.z - z)); spots.push([x, z]); }
  await sleep(1200); const n = await ev("G.net.CR.rp.size"); await ev("G.S.banner = null"); await sleep(200); await page.screenshot({ path: `${DIR}/run_${tag}.png` }); return n; };
// find an open view direction first so the bots are not inside walls
await ev(`(() => { const L = G.S.L, P = G.P; let best = P.yaw, bs = -1; for (let i = 0; i < 32; i++) { const yaw = i / 32 * Math.PI * 2; let sc = 0; for (const s of [-0.25, 0.25]) for (let d = 1; d <= 5; d += 0.5) { const a = yaw + s; if (L.free(Math.floor(P.x - Math.sin(a) * d), Math.floor(P.z - Math.cos(a) * d))) sc++; else break; } if (sc > bs) { bs = sc; best = yaw; } } P.yaw = best; P.pitch = -0.05; })()`);
const cube0 = (await ev("JSON.stringify(G.char.stats())")).cube;
ok((await place("zone")) === 2, "2 remote players rendered in front of the host");
b1.extraBits = 128; await sleep(700); await page.screenshot({ path: `${DIR}/run_fire.png` }); b1.extraBits = 0; // firing: muzzle flash in the player's glow colour
b2.send({ t: "dbg", cmd: "hurt", a: 5 }); await sleep(90); await page.screenshot({ path: `${DIR}/run_hit.png` });
await dbg("godall", { on: false }); b2.send({ t: "dbg", cmd: "down" }); await sleep(1200); await page.screenshot({ path: `${DIR}/run_downed.png` });
{ const r = await ev("JSON.stringify([...G.net.CR.rp.values()].map((r) => [r.id, r.fl]))"); ok(r.some((x) => x[0] === b2.id && x[1] & 4), "DOWNED remote flagged + drawn lying with beacon"); }
await dbg("godall", { on: true }); await sleep(4500); // revive by the idle bot? not needed: just wait, then go underwater
// the server ignores "zone" while a wave / pending change is running: re-send until the zone really lands
const wantZone = async (ti) => { const t0 = Date.now(); while (Date.now() - t0 < 30000 && (await ev("G.S.L.ti")) !== ti) { await dbg("zone", { ti }); await sleep(500); } return (await ev("G.S.L.ti")) === ti; };
ok(await wantZone(6), "zone changed to THE DEEP"); await sleep(800);
await place("underwater");
await wantZone(0); await sleep(800);
await dbg("wave"); { const t0 = Date.now(); while (Date.now() - t0 < 25000 && (await ev("G.water.info().floodY")) < 0.8 && (await ev("G.S.L.ti")) !== 6) await sleep(400); }
await place("flood");
ok(errs.length === 0, "no console errors (" + errs.length + ")"); if (errs.length) console.log(errs.slice(0, 10).join("\n"));
b1.close(); b2.close(); console.log("SUMMARY " + res.filter(Boolean).length + "/" + res.length);
await browser.close(); process.exit(0);
