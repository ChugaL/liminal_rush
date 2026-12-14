// КАССЕТНИК solo (file://, no server): look (tall suit + CRT/VHS head + one big pixel eye + cassette in hand), explicit FSM order,
// rage only with the tape in the deck and free hands, attacks only in rage and always telegraphed, rewind rolls back the player
// and enemies but not the boss / clocks, the cycle continues, HUD has no overlaps, no console errors, screenshots in shots/cass/.
// Usage: node tests/cassette_sp.mjs [full]   (CHROME=path to override the browser)
import fs from "fs"; import path from "path"; import { fileURLToPath, pathToFileURL } from "url";
let pw; try { pw = await import("playwright"); } catch (e) { pw = await import("playwright-core"); }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), OUT = path.join(ROOT, "shots", "cass"); fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME || ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/local/bin/chromium", "/usr/bin/chromium"].find((p) => fs.existsSync(p));
const full = process.argv[2] === "full";
const browser = await pw.chromium.launch({ executablePath: CHROME, headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const logs = []; page.on("console", (m) => { if (m.type() === "error" && !/version\?t=|ERR_FAILED|CORS/.test(m.text())) logs.push(m.text().slice(0, 300)); }); page.on("pageerror", (e) => logs.push("PAGEERROR: " + e.message));
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) { fails++; process.exitCode = 1; } };
await page.goto(pathToFileURL(path.join(ROOT, "index.html")).href + (full ? "?test&full&lang=ru" : "?test&lang=ru")); await page.waitForTimeout(1500);
const ev = (c) => page.evaluate(c);
const tag = full ? "full_" : "";
// face the boss from ~11 m in front of it (free floor)
const face = `(() => { const b = G.S.boss; for (let i = 0; i < 24; i++) { const a = b.yaw + (i % 2 ? 1 : -1) * Math.floor(i / 2) * 0.2, x = b.x - Math.sin(a) * 11, z = b.z - Math.cos(a) * 11;
  if (G.S.L.free(Math.floor(x), Math.floor(z))) { G.P.x = x; G.P.z = z; break; } } G.look(Math.atan2(-(b.x - G.P.x), -(b.z - G.P.z)), 0.3); })()`;
const shot = async (n) => { await ev(face + "; G.step(0.04)"); await page.screenshot({ path: path.join(OUT, tag + n + ".png") }); };

await ev('G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.3); G.boss("cassette"); G.step(4.0)');
await ev("(() => { for (let i = 0; i < 300 && G.S.boss.state !== 'fight'; i++) G.ticks(1 / 30, null); })()"); // descend + land
await ev('G.cass.phase("hold_normal")'); // start the sampled cycle from its first phase
let I = JSON.parse(await ev("JSON.stringify(G.cass.info())"));
ok(I && I.kind === "cassette" && I.state === "fight" && I.phase === "hold_normal", "boss landed in hold_normal (" + (I && I.state + "/" + I.phase) + ")");
// 1) look
await ev(face + "; G.step(0.05)"); const sh = JSON.parse(await ev("JSON.stringify(G.cass.shape())"));
const h = sh.bb[4] - sh.bb[1], wd = Math.max(sh.bb[3] - sh.bb[0], sh.bb[5] - sh.bb[2]);
ok(h > 7.5 && h / wd > 1.6, "tall thin silhouette: " + h.toFixed(2) + " m high, " + wd.toFixed(2) + " m wide, " + sh.n + " boxes (budget < 160)" + (sh.n < 160 ? "" : " OVER"));
ok(sh.n < 160, "polygon budget: " + sh.n + " boxes");
const eyePix = sh.cols.filter((c) => c[3] >= 0.6 && c[0] > 0.9 && c[1] > 0.9).length, rim = sh.cols.filter((c) => c[3] >= 0.6 && c[0] > 0.9 && c[1] < 0.3 && c[2] > 0.5).length;
ok(I.screenMode === "eye" && eyePix >= 6 && rim >= 4, "one big pixel eye on the screen (white spans " + eyePix + ", magenta rim spans " + rim + ")");
ok(JSON.stringify(I.sph) === JSON.stringify(["body", "body", "head", "eye", "slot"]), "hit spheres: " + I.sph.join(","));
const dh = Math.hypot(I.cass[0] - I.handR[0], I.cass[1] - I.handR[1], I.cass[2] - I.handR[2]);
ok(I.cassetteSlot === "hand" && dh < 0.6, "cassette in the right hand (" + dh.toFixed(2) + " m from the palm)");
ok(I.eye[1] > 5.5 && I.mouth[1] < I.eye[1] && I.eye[1] - I.y > 5.5, "CRT head on top: eye at " + I.eye[1] + " m, slot/mouth below it at " + I.mouth[1] + " m");
await shot("1_hold_eye");
// 2-5) one full cycle sampled every tick inside the page; X.damage is wrapped to log every damaging call (attack, attack time)
const rec = JSON.parse(await ev(`(() => { const out = [], dt = 1 / 30, X = G.cass.X, d0 = X.damage; let dmg = null;
  X.damage = (id, a, sx, sz, c) => { dmg = [G.S.boss.attack, +G.S.boss.ast.toFixed(3)]; return d0(id, a, sx, sz, c); };
  // strafe back and forth near the boss (STOP FRAME needs a moving player, the lash / dash need one in range)
  for (let i = 0; i < 30 * 40; i++) { G.P.vx = 7 * Math.sign(Math.sin(i / 12) || 1); G.ticks(dt, null, dt); const b = G.S.boss;
    out.push([b.phase, b.cassetteSlot, b.handsFree ? 1 : 0, b.attack, +b.ast.toFixed(3), dmg ? dmg[0] : "", dmg ? dmg[1] : 0, b.screenMode, G.S.L.ti, G.S.L.hasCeil ? 1 : 0, +(b.envB || 0).toFixed(2), +G.cass.post().s.toFixed(2)]); dmg = null; }
  X.damage = d0; return JSON.stringify(out); })()`));
const seq = []; for (const r of rec) if (seq[seq.length - 1] !== r[0]) seq.push(r[0]);
const want = ["hold_normal", "insert", "rage_play", "eject_dark", "pull_tape", "rewind_active", "return_tape", "insert"];
ok(want.every((p, i) => seq[i] === p), "FSM order: " + seq.join(" > "));
ok(rec.filter((r) => r[0] === "rage_play").every((r) => r[1] === "deck" && r[2] === 1), "rage_play only with the cassette in the deck and free hands");
ok(rec.filter((r) => r[3]).every((r) => r[0] === "rage_play"), "no rage attacks outside rage_play (" + [...new Set(rec.filter((r) => r[3]).map((r) => r[0]))].join(",") + ")");
const atks = new Set(rec.filter((r) => r[3]).map((r) => r[3])); ok(atks.size >= 2 && [...atks].every((a) => ["pause_frame", "fast_forward", "tape_lash"].includes(a)), "new attacks seen: " + [...atks].join(", "));
const B = await ev("JSON.stringify(G.BALANCE.cassette)").then(JSON.parse), T = { pause_frame: B.pause.tele, fast_forward: B.ff.tele, tape_lash: B.lash.tele };
const dm = rec.filter((r) => r[5]); ok(dm.length > 0 && dm.every((r) => r[6] >= T[r[5]] - 1e-3), "every damage call comes after its telegraph (" + dm.length + " calls: " + [...new Set(dm.map((r) => r[5]))].join(",") + ")");
ok(rec.filter((r) => r[0] === "rage_play").every((r) => r[7] === "rage") && rec.some((r) => r[0] === "eject_dark" && r[7] === "sceneB") && rec.some((r) => r[0] === "rewind_active" && r[7] === "rewind"), "screen modes: rage / sceneB / rewind per phase");
ok(rec.filter((r) => r[0] === "pull_tape" || r[0] === "rewind_active").every((r) => r[1] === "film"), "pull_tape / rewind: cassette with pulled film");
const ret = rec.filter((r) => r[0] === "return_tape"); ok(ret.length && ret[ret.length - 1][1] === "hand", "return_tape ends with the cassette back in the hand");
// cassette worlds: arena (7) until the first tape is in, then a random existing zone with open sky; the second insert loads a different one
const worlds = []; for (const r of rec) if (worlds[worlds.length - 1] !== r[8]) worlds.push(r[8]);
ok(worlds[0] === 7 && worlds.length >= 3 && worlds.slice(1).every((t) => t >= 0 && t <= 5) && worlds[1] !== worlds[2], "tape worlds: " + worlds.join(" -> "));
ok(rec.filter((r) => r[8] !== 7).every((r) => r[9] === 0), "tape worlds have no ceiling (8 m boss)");
const swap = rec.findIndex((r) => r[8] !== 7); ok(swap > 0 && rec[swap][0] === "insert" && rec[swap][1] === "deck", "the world changes when the tape enters the deck (" + rec[swap][0] + ")");
const rwr = rec.filter((r) => r[0] === "rewind_active"); ok(rwr.length && rwr.every((r) => r[10] === 0 && r[11] >= 1), "no darkening during the rewind (envB 0, saturation >= 1)");
const pz = JSON.parse(await ev("JSON.stringify({ free: G.S.L.free(Math.floor(G.P.x), Math.floor(G.P.z)), boss: [0, 1].every((i) => G.S.L.free(Math.floor(28 + (i ? 2.5 : -2.5)), 28)) })"));
ok(pz.free && pz.boss, "player and the boss orbit are on free floor in the tape world");
// screenshots of each phase
for (const [ph, dt, n] of [["insert", 1.0, "2_insert"], ["rage_play", 0.8, "3_rage"], ["eject_dark", 0.5, "4_eject_dark"], ["pull_tape", 1.2, "5_pull_tape"], ["rewind_active", 1.0, "6_rewind"]]) {
  await ev(`G.cass.phase("${ph}"); G.ticks(${dt}, null)`); await shot(n); }
const post = JSON.parse(await ev("JSON.stringify(G.cass.post())")); ok(post.v > 0.3 && post.g > 0.2 && post.s >= 1, "rewind post FX: vhs " + post.v.toFixed(2) + ", glitch " + post.g.toFixed(2) + ", sat " + post.s.toFixed(2));
// 6-9) rewind: player + enemies back, boss / clocks forward
// (rage attacks are held back here so knockback does not blur what the rewind restores)
await ev('G.cass.phase("insert"); G.ticks(1.8, null); G.S.boss.attack = ""; G.S.boss.aim.on = false; G.S.boss.cd = 99; G.P.x = 28; G.P.z = 33.4; G.P.y = 0; G.P.vx = G.P.vz = 0; G.look(0, 0); G.spawnK(0, 6, 0); G.spawnK(0, 6, 0.5); G.spawnK(1, 6, -0.5); G.ticks(2.5, null)');
const s1 = JSON.parse(await ev("JSON.stringify({ x: G.P.x, z: G.P.z, hp: G.P.hp, en: G.EN.length })"));
await ev("G.god(false); G.hurt(30); G.god(true); window.__kRid = G.EN[0].rid; G.EN.splice(0, 1); G.P.x += 4; G.S.boss.hp -= 500");
const s2 = JSON.parse(await ev("JSON.stringify({ x: G.P.x, z: G.P.z, hp: G.P.hp, en: G.EN.length, bhp: G.S.boss.hp, time: G.S.time, steps: G.S.steps })"));
// SPAWN OFF also blocks the rewind from restoring enemies (debug policy, tests/debug-scene-policy.cjs), so the switch is opened for the rewind itself
await ev('G.ticks(3.0, null); G.noSpawn(false); G.cass.phase("pull_tape"); G.ticks(1.45, null)'); // the rewind (6 s back) lands before S1, after this world loaded
const mid = JSON.parse(await ev("(() => { const a0 = G.WP.mags.slice(); G.fire(true); G.ticks(0.5, null); G.fire(false); return JSON.stringify({ ph: G.S.boss.phase, mags: G.WP.mags.join() === a0.join(), cur: G.cass.info().historyCursor }); })()"));
ok(mid.ph === "rewind_active" && mid.mags, "rewind: player cannot fire (no ammo used), cursor " + mid.cur);
await ev("G.ticks(2.6, null)");
const s3 = JSON.parse(await ev("JSON.stringify({ x: G.P.x, z: G.P.z, hp: G.P.hp, en: G.EN.length, back: G.EN.filter((e) => e.rid === window.__kRid).length, rid: window.__kRid, bhp: G.S.boss.hp, ph: G.S.boss.phase, time: G.S.time, steps: G.S.steps })"));
await ev("G.noSpawn(true)");
ok(Math.hypot(s3.x - s1.x, s3.z - s1.z) < 1.2, "player rewound to S1 (" + s3.x.toFixed(2) + "," + s3.z.toFixed(2) + " vs " + s1.x.toFixed(2) + "," + s1.z.toFixed(2) + ")");
ok(Math.abs(s3.hp - s1.hp) < 3 && s3.hp > s2.hp + 20, "player HP rolled back (" + s2.hp + " -> " + s3.hp + ")");
ok(typeof s3.rid === "number" && s2.en === s1.en - 1 && s3.back === 1, "killed enemy came back (rid " + s3.rid + ", x" + s3.back + "; " + s1.en + " -> " + s2.en + " -> " + s3.en + ")");
ok(s3.bhp === s2.bhp, "boss HP not rewound (" + s2.bhp + " -> " + s3.bhp + ")");
ok(s3.ph === "return_tape", "boss FSM kept going (" + s3.ph + ")");
ok(s3.time > s2.time + 6 && s3.steps > s2.steps, "S.time / music steps only go forward (" + s2.time.toFixed(1) + " -> " + s3.time.toFixed(1) + ")");
const rw = JSON.parse(await ev("JSON.stringify(G.cass.rw())")); ok(rw.n <= 106 && rw.count <= rw.n, "history buffer bounded (" + rw.count + "/" + rw.n + " frames)");
// 13) HUD: warnings + boss bar without overlaps
const guard = await ev('G.cass.phase("rage_play")'); ok(guard === false, "jumping to rage_play with the tape out of the deck is refused");
await ev('G.cass.phase("insert"); G.ticks(1.7, null); G.renderNow()'); const ck = JSON.parse(await ev("JSON.stringify(G.ui.check())"));
ok(!ck.ov.length && !ck.out.length, "HUD: no overlaps with the boss bar / warnings (" + (ck.ov.join("; ") || "ok") + ")");
const texts = JSON.parse(await ev("JSON.stringify(G.ui.texts())")); ok(texts.some((t) => /КАССЕТНИК/.test(t)) && texts.some((t) => /ЯРОСТЬ/.test(t)), "boss bar КАССЕТНИК + ЯРОСТЬ warning (" + texts.join(" · ") + ")");
await shot("7_hud_rage");
// reset: death of the boss, then a new run clears FX and sounds
await ev("G.S.boss.hp = 1; G.cass.phase('hold_normal'); G.ticks(0.1, null)");
await ev("(() => { const b = G.S.boss; G.look(Math.atan2(-(b.x - G.P.x), -(b.z - G.P.z)), Math.atan2(b.eyes[0][1] - G.P.y - 1.6, Math.hypot(b.x - G.P.x, b.z - G.P.z))); G.fire(true); G.ticks(1.0, null); G.fire(false); G.ticks(3, null); })()");
const end = JSON.parse(await ev("JSON.stringify({ gone: !G.S.boss || G.S.boss.gone, post: G.cass.post(), snd: G.AUDIO.lasers })"));
ok(end.gone && end.post.g === 0 && end.post.v === 0 && end.post.s === 1, "boss dead: VHS scene / post FX reset (" + JSON.stringify(end.post) + ")");
ok(!logs.length, "no console errors" + (logs.length ? ": " + logs.slice(0, 3).join(" | ") : ""));
await browser.close(); console.log(fails ? fails + " FAILED" : "ALL PASS");
