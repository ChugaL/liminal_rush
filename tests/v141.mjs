// v1.4.1 fixes: (1) props sit where they belong (no walk-through / half-in-wall / floating props, pool slides, sunk cars),
// (2) parked cars carry their centre for the tidal-wave shader, (3) the landed boss is solid (shared moveCore + solo),
// (4) THE DEEP fauna stays out of rocks and inside the map, (5) the main menu is vertically centred at a large UI size.
// The co-op shop fix is covered by tests/shop.mjs. Usage: node tests/v141.mjs [grid,cars,boss,fauna,menu]
import { launch } from "./uilib.mjs";
import { createRequire } from "module";
import vm from "vm";
const G = createRequire(import.meta.url)("../server/shared.js");
const PORT = process.env.PORT || 8099, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const res = []; const ok = (c, m) => { res.push([!!c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
const ONLY = process.argv[2] ? process.argv[2].split(",") : null, on = (k) => !ONLY || ONLY.includes(k);
const MB = vm.runInContext("MB", G.ctx), STRIDE = 18;
const meshOf = (p) => { const mb = new MB(); try { p(mb); } catch (e) { return null; } const d = mb.data(); return d.length ? d : null; };
const bbox = (d) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let o = 0; o < d.length; o += STRIDE) for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], d[o + a]); b[a + 3] = Math.max(b[a + 3], d[o + a]); } return b; };
function rngK(s) { let x = s * 9301 + 49297; return () => ((x = (x * 9301 + 49297) % 233280) / 233280); }
// ---------- (1) prop audit on the final grid (after keep clearing and the connectivity pass) ----------
if (on("grid")) {
  const bad = {}, ex = []; let slides = 0, poolN = 0, deepFloat = 0;
  for (const mode of ["solo", "coop"]) for (let ti = 0; ti < 8; ti++) for (let s = 1; s <= 6; s++) {
    const rr = rngK(s * 7 + ti), keeps = Array.from({ length: mode === "coop" ? 2 + (s % 4) : 1 }, () => ({ x: 4 + rr() * 48, z: 4 + rr() * 48 }));
    const L = G.buildGrid(ti, { seed: 1000 + s, keeps, storm: ti === 7 }), n = L.N; if (ti === 4) poolN++;
    const H = (x, z) => (x < 0 || z < 0 || x >= n || z >= n ? 99 : L.topH[z * n + x]), W = (x, z) => (x < 0 || z < 0 || x >= n || z >= n ? 1 : L.wall[z * n + x]);
    L.props.forEach((p, pi) => {
      const d = meshOf(p); if (!d) return; const cnt = d.length / STRIDE, [x0, y0, z0, x1, y1, z1] = bbox(d), tx = x1 - x0, tz = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const key = (k) => { bad[k] = (bad[k] || 0) + 1; if (ex.length < 6) ex.push(`${k} ${mode} ti${ti} s${s} p${pi} [${x0.toFixed(1)},${y0.toFixed(1)},${z0.toFixed(1)}]-[${x1.toFixed(1)},${y1.toFixed(1)},${z1.toFixed(1)}]`); };
      let kelp = false; for (let o = 0; o < d.length; o += STRIDE) if (d[o + 17] > 8.5) { kelp = true; break; }
      if (ti === 6 && y0 > 0.3) { deepFloat++; key("deepFloat"); }
      if (Math.max(tx, tz) > 5) { if (ti === 4 && cnt > 1000) slides++; return; }
      if (y0 > 0.6 && y1 < (L.ceilH || 12) - 0.05 && (tx < 0.16 || tz < 0.16) && Math.max(tx, tz) < 3.5) { // thin slab: needs a wall right behind it
        let okw = false;
        if (tz < 0.16) { const zb = Math.round(cz); for (const zz of [zb - 1, zb]) if (W(Math.floor(cx), zz) && H(Math.floor(cx), zz) >= y1 - 0.05) okw = true; }
        else { const xb = Math.round(cx); for (const xx of [xb - 1, xb]) if (W(xx, Math.floor(cz)) && H(xx, Math.floor(cz)) >= y1 - 0.05) okw = true; }
        if (!okw) key("floatSlab");
      }
      if (!kelp && y0 < 0.3 && y1 > 0.8 && tx * tz > 0.4) { // solid prop on the floor: its footprint must be occupied and not half inside a wall
        let free = 0, tot = 0, wall = 0;
        for (let z = Math.floor(z0 + 0.35); z <= Math.floor(z1 - 0.35); z++) for (let x = Math.floor(x0 + 0.35); x <= Math.floor(x1 - 0.35); x++) { tot++; if (H(x, z) === 0) free++; if (W(x, z) && H(x, z) >= y1) wall++; }
        if (tot && free / tot > 0.5) key("walkThrough");
        if (tot && wall > 0) key(wall < tot ? "halfInWall" : "buried");
      }
    });
  }
  console.log("   audit: " + JSON.stringify(bad) + (ex.length ? "\n   " + ex.join("\n   ") : ""));
  ok(!bad.walkThrough && !bad.halfInWall && !bad.buried, "props: no walk-through, half-in-wall or buried props on 8 levels x 6 seeds (solo + co-op keeps)");
  ok(!bad.floatSlab, "props: signs/posters hang on a wall or on wires (no floating slabs)");
  ok(deepFloat === 0, "THE DEEP: sunk cars and other props rest on the sea floor (" + deepFloat + " floating)");
  ok(slides === poolN * 3, "POOLROOMS: 3 water slides per level, all placed (" + slides + "/" + poolN * 3 + ")");
}
// ---------- (2) parked cars: sp = 7 + encoded centre (read by the WAVE shader) ----------
if (on("cars")) {
  let cars = 0, badC = 0;
  for (let s = 1; s <= 6; s++) { const L = G.buildGrid(1, { seed: 2000 + s, keeps: [{ x: 28, z: 28 }] });
    for (const p of L.props) { const d = meshOf(p); if (!d) continue; const cv = []; for (let o = 0; o < d.length; o += STRIDE) if (d[o + 17] > 6.5 && d[o + 17] < 7.5) cv.push(o); if (!cv.length) continue; cars++;
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, codes = new Set(); for (const o of cv) { x0 = Math.min(x0, d[o]); x1 = Math.max(x1, d[o]); z0 = Math.min(z0, d[o + 2]); z1 = Math.max(z1, d[o + 2]); codes.add(Math.floor((d[o + 17] - 7) * 10000 + 0.5) - 1); }
      const c = [...codes][0], ccx = Math.floor(c / 64), ccz = c - ccx * 64;
      if (codes.size !== 1 || Math.abs(ccx - (x0 + x1) / 2) > 0.6 || Math.abs(ccz - (z0 + z1) / 2) > 0.6) badC++; } }
  ok(cars >= 30 && badC === 0, "parking: every parked car encodes its own centre for the wave shader (" + cars + " cars, " + badC + " wrong)");
}
// ---------- (3) the boss is solid: shared moveCore (server + co-op prediction) ----------
if (on("boss")) {
  ok(G.bossSolid({ y: 0, state: "fight" }) && G.bossSolid({ y: 1, state: "descend" }) && !G.bossSolid({ y: 6, state: "descend" }) && !G.bossSolid({ y: 0, state: "fight", gone: true }) && !G.bossSolid(null), "boss: solid once landed, not while high in the air or gone");
  const L = G.buildGrid(0, { seed: 77, keeps: [{ x: 28, z: 28 }] }), n = L.N; let bx = -1, bz = -1;
  for (let r = 0; r < 20 && bx < 0; r++) for (let z = 28 - r; z <= 28 + r && bx < 0; z++) for (let x = 28 - r; x <= 28 + r && bx < 0; x++) { let free = true; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (L.topH[(z + a) * n + x + b] > 0) free = false; if (free) { bx = x + 0.5; bz = z + 0.5; } }
  let minD = 1e9; const p = { x: bx + 0.3, y: 0, z: bz + 3, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true, coyote: 0, jbuf: 0, slideCd: 0, sbuf: 0, slideT: 0, swim: 0 };
  for (let i = 0; i < 90; i++) { G.moveCore(p, 1, 0, false, 1 / 30, L, { bx, bz }); if (i > 0) minD = Math.min(minD, Math.hypot(p.x - bx, p.z - bz)); }
  const p2 = { ...p, x: bx + 0.1, z: bz + 0.05, vx: 0, vz: 0 }; G.moveCore(p2, 0, 0, false, 1 / 30, L, { bx, bz }); const d2 = Math.hypot(p2.x - bx, p2.z - bz);
  ok(bx > 0 && minD >= G.BOSS_R - 1e-3 && d2 >= G.BOSS_R - 1e-3, "boss: walking into the boss stops at its body, a player inside is pushed out (min " + minD.toFixed(2) + " m, pushed " + d2.toFixed(2) + " m, R " + G.BOSS_R + ")");
}
// ---------- browser parts ----------
const needB = on("boss") || on("fauna") || on("menu");
const browser = needB ? await launch() : null; const errs = [];
const page0 = async (w, h, init) => { const ctx = await browser.newContext({ viewport: { width: w, height: h } }); if (init) await ctx.addInitScript(init); const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(String(e).slice(0, 200))); await p.goto(`http://localhost:${PORT}/?test`); await sleep(1500); return [ctx, p]; };
if (on("boss")) { // solo: the player standing in the boss is pushed out every frame
  const [ctx, p] = await page0(640, 360);
  await p.evaluate("G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.3); G.setLevel(0); G.clear(); G.boss(); G.step(6)");
  const r = JSON.parse(await p.evaluate(`(() => { const b = G.S.boss; if (!b) return "{}"; let m = 1e9; for (let i = 0; i < 20; i++) { G.P.x = b.x + 0.05; G.P.z = b.z; G.P.vx = 0; G.P.vz = 0; G.step(1 / 30); m = Math.min(m, Math.hypot(G.P.x - b.x, G.P.z - b.z)); } return JSON.stringify({ m, st: b.state, y: b.y }); })()`));
  ok(r.m >= 1.4, "boss (solo): the player cannot stand inside the landed boss (closest " + (r.m || 0).toFixed(2) + " m, state " + r.st + ")");
  await ctx.close();
}
if (on("fauna")) {
  const [ctx, p] = await page0(640, 360);
  await p.evaluate("G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.3); G.setLevel(6); G.clear(); G.S.banner = null; G.step(0.3)");
  const r = JSON.parse(await p.evaluate(`(() => { const L = G.S.L, n = L.N; let fishIn = 0, fishN = 0, shIn = 0, shN = 0, shOut = 0; const pts = [[6, 6], [50, 6], [6, 50], [50, 50], [28, 28], [3, 28], [28, 3]];
    const inside = (x, y, z, r) => { for (let k = 0; k < 4; k++) { const cx = Math.floor(x + (k & 1 ? r : -r) * 0.6), cz = Math.floor(z + (k & 2 ? r : -r) * 0.6); const h = cx < 0 || cz < 0 || cx >= n || cz >= n ? 99 : L.topH[cz * n + cx]; if (h > y - r * 0.6) return true; } return false; };
    for (const [px, pz] of pts) { let gx = px, gz = pz; for (let k = 0; k < 40 && L.topH[Math.floor(gz) * n + Math.floor(gx)] > 0; k++) { gx += (28 - gx) * 0.08; gz += (28 - gz) * 0.08; }
      G.P.x = gx + 0.5; G.P.z = gz + 0.5; G.P.y = 0;
      for (let s = 0; s < 200; s++) { G.step(1 / 30); if (s < 45) continue;
        for (const sc of G.S.schools) for (const f of sc.fish) { fishN++; if (inside(f.x, f.y, f.z, 0.15)) fishIn++; }
        for (const sh of G.S.sharks) { if (sh.dead) continue; shN++; if (inside(sh.x, sh.y, sh.z, 0.55)) shIn++; const nx = sh.x - Math.sin(sh.yaw) * 2, nz = sh.z - Math.cos(sh.yaw) * 2; if (nx < 0.6 || nz < 0.6 || nx > n - 0.6 || nz > n - 0.6 || sh.x < 1 || sh.z < 1 || sh.x > n - 1 || sh.z > n - 1) shOut++; } } }
    return JSON.stringify({ fishIn, fishN, shIn, shN, shOut }); })()`));
  ok(r.shN > 500 && r.shIn === 0 && r.shOut === 0, "THE DEEP: sharks never swim into rocks or out of the map (" + r.shIn + " in rock, " + r.shOut + " out, " + r.shN + " samples)");
  ok(r.fishN > 10000 && r.fishIn / r.fishN < 0.005, "THE DEEP: fish schools stay out of rocks (" + r.fishIn + "/" + r.fishN + ")");
  await ctx.close();
}
if (on("menu")) { // main menu: gap above the content = gap below it, at the largest UI size
  for (const [w, h] of [[1913, 937], [1280, 720], [1024, 600]]) {
    const [ctx, p] = await page0(w, h, "localStorage.setItem('lr_settings', JSON.stringify({uiSize:2}))");
    await p.evaluate('G.ui.go("main")'); await sleep(300);
    const r = await p.evaluate(`(()=>{const U=G.ui.UI, H=U.H, top=6+12, bot=H-6-11; const bx=U.last.boxes.concat(U.last.rects||[]); let y0=1e9,y1=-1e9; for(const q of bx){ if(q.y<top-1||q.y+q.h>bot+2) continue; y0=Math.min(y0,q.y); y1=Math.max(y1,q.y+q.h);} return {up:Math.round(y0-top), dn:Math.round(bot-y1)};})()`);
    ok(r.up >= 4 && Math.abs(r.up - r.dn) <= 10, `menu ${w}x${h} UI size 2: main menu centred (gap above ${r.up}, below ${r.dn})`);
    await ctx.close();
  }
}
if (browser) { ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.slice(0, 2).join(" | ") : "")); await browser.close(); }
const f = res.filter((r) => !r[0]).length; console.log(`\n${res.length - f}/${res.length} passed`); process.exit(f ? 1 : 0);
