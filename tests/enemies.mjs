// Enemy rework: the three kinds differ in silhouette / eyes / signature feature / attack telegraph, gameplay stats and
// hitboxes stay as before, and every kind is readable in all 7 zones + the flood (screenshot diff with vs without enemies).
import { createRequire } from "module";
import { execFileSync } from "child_process";
import { launch, mkPage } from "./uilib.mjs";
const SH = createRequire(import.meta.url)("../server/shared.js");
const res = []; const ok = (c, m) => { res.push(!!c); console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const J = (v) => JSON.stringify(v), DIR = "/data/liminal_rush/shots/enemies";
execFileSync("mkdir", ["-p", DIR]);
// ---- gameplay data untouched (balance, hitbox sizes) ----
// the 3 classic kinds keep their numbers (4 new kinds follow them: tests/enemies_new.mjs covers those)
ok(SH.KINDS.length === 7, "KINDS: 3 classic + 4 new kinds (" + SH.KINDS.length + ")");
ok(J(SH.KINDS.slice(0, 3).map((k) => ({ h: k.h, hp: k.hp, spd: k.spd, score: k.score, w: k.w, dmg: k.dmg }))) === J([{ h: 2.15, hp: 34, spd: 4.7, score: 100, w: 1, dmg: 10 }, { h: 1.95, hp: 22, spd: 7.1, score: 130, w: 0.8, dmg: 8 }, { h: 2.95, hp: 120, spd: 3.5, score: 300, w: 1.35, dmg: 18 }]), "classic KINDS (hp / speed / damage / hitbox height & width) unchanged");
const browser = await launch(); const errs = [];
const page = await mkPage(browser, "file:///data/liminal_rush/index.html?test", { width: 960, height: 540 }, "en", errs);
const ev = async (c) => { const r = await page.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
await ev("G.start(); G.god(true); G.noSpawn(true); G.clear()");
// ---- shapes: idle / telegraph / strike ----
const NM = ["STALKER", "RUNNER", "BRUTE"], S = [];
for (let k = 0; k < 3; k++) { const o = {}; for (const [st, t, sk, n] of [[1, 0, 0, "idle"], [2, 0.25, 0, "tele"], [3, 0, 0.15, "strike"]]) o[n] = await ev(`JSON.stringify(G.enemyShape(${k}, ${st}, ${t}, ${sk}))`); S.push(o); }
const H = (s) => s.bb[4] - s.bb[1], W = (s) => s.bb[3] - s.bb[0], maxEm = (s) => Math.max(...s.cols.map((c) => c[3])), tips = (s) => s.cols.filter((c) => c[3] >= 1.2 && c[3] < 4).length;
for (let k = 0; k < 3; k++) console.log("  " + NM[k] + ": boxes " + S[k].idle.n + ", eyes " + S[k].idle.eyes + ", bone " + S[k].idle.bone + ", glow tips " + tips(S[k].idle) + ", h " + H(S[k].idle).toFixed(2) + ", w " + W(S[k].idle).toFixed(2) + ", tele bb " + J(S[k].tele.bb));
ok(S[0].idle.eyes === 2 && S[1].idle.eyes === 1 && S[2].idle.eyes === 4, "eyes: stalker 2, runner 1 slit, brute 4 (" + S.map((s) => s.idle.eyes).join("/") + ")");
ok(S[0].idle.bone >= 3 && tips(S[1].idle) >= 3 && S[2].idle.bone >= 4, "signature features: stalker bone claws, runner glowing spine spikes, brute bone mask + plates");
{ const h = S.map((s) => H(s.idle)), w = S.map((s) => W(s.idle));
  ok(h[2] - h[0] > 0.5 && h[0] - h[1] > 0.15, "silhouette heights differ: brute " + h[2].toFixed(2) + " > stalker " + h[0].toFixed(2) + " > runner " + h[1].toFixed(2));
  ok(w[2] > w[0] * 1.3 && w[2] > w[1] * 1.3, "brute is much broader (" + w.map((v) => v.toFixed(2)).join(" / ") + ")"); }
ok(S[1].idle.bb[2] < S[0].idle.bb[2] - 0.03 && S[1].tele.bb[1] < S[0].tele.bb[1] - 0.1, "runner: long snout reaches furthest forward (" + S[1].idle.bb[2] + " vs " + S[0].idle.bb[2] + "), digitigrade crouch dips lowest");
ok(S.every((s) => s.idle.n <= 32), "light models (" + S.map((s) => s.idle.n).join(" / ") + " boxes)");
// telegraphs: stalker one arm up, brute both arms up (taller still), runner crouch-lunge forward
{ const dy = S.map((s) => s.tele.bb[4] - s.idle.bb[4]), dz = S.map((s) => s.tele.bb[2] - s.idle.bb[2]), dl = S.map((s) => s.tele.bb[1] - s.idle.bb[1]);
  ok(dy[0] > 0.7 && dy[2] > 0.7 && dy[1] < 0.3, "telegraph: stalker / brute raise arms overhead (+" + dy[0].toFixed(2) + " / +" + dy[2].toFixed(2) + " m), runner stays low (+" + dy[1].toFixed(2) + ")");
  ok(dz[1] < -0.3, "telegraph: runner lunges forward (" + dz[1].toFixed(2) + " m)");
  ok(S.every((s) => maxEm(s.tele) > maxEm(s.idle)), "telegraph: eyes flare up (" + S.map((s) => maxEm(s.idle) + "->" + maxEm(s.tele)).join(", ") + ")");
  const up = (s, idle) => s.ctr.filter((c) => c[1] > idle.bb[4] + 0.05).map((c) => Math.sign(c[0]));
  const u0 = up(S[0].tele, S[0].idle), u2 = up(S[2].tele, S[2].idle);
  ok(u0.length >= 2 && new Set(u0).size === 1 && u2.includes(1) && u2.includes(-1), "stalker raises ONE arm (" + u0.length + " boxes, one side), brute BOTH (" + u2.length + " boxes, both sides)"); }
ok(S.every((s) => s.strike.n === s.idle.n && s.strike.bb.every(isFinite)), "strike pose valid for all kinds");
// ---- readability in every zone + flood ----
const diffs = (base, noise, imgs) => execFileSync("python3", ["/data/liminal_rush/tests/imgdiff.py", base, noise, ...imgs]).toString().trim().split("\n").map((l) => { const [sh, bb] = l.split(" "); return { sh: +sh, bb: bb.split(",").map(Number) }; });
const ZN = ["BACKROOMS", "PARKING", "OFFICE", "ARCADE", "POOLROOMS", "SUPERMARKET", "UNDERWATER"];
// face the most open direction so all three spawn spots are free and in plain view
const AIM = (pick) => `(() => { const L = G.S.L, P = G.P, c = []; for (let i = 0; i < 32; i++) { const yaw = (i / 32) * Math.PI * 2; let sc = 0;
  for (const side of [-0.28, 0, 0.3]) for (let d = 1; d <= 7; d += 0.5) { const a = yaw + side, x = P.x - Math.sin(a) * d, z = P.z - Math.cos(a) * d; if (L.free(Math.floor(x), Math.floor(z))) sc++; else break; }
  c.push([sc, yaw]); } c.sort((a, b) => b[0] - a[0]); const q = c[Math.min(${pick} * 3, c.length - 1)]; P.yaw = q[1]; P.pitch = 0; return q[0]; })()`;
const RN = "G.renderNow(); G.renderNow(); G.renderNow(); G.renderNow()"; // settle frame-to-frame post effects
async function zoneCase(tag, setup, attempt = 0) { // props (cabinets, shelves, seaweed) can hide a spawn spot: retry facing another open direction
  await ev(setup); await ev("G.god(true); G.noSpawn(true); G.clear(); G.net.freeYaw(); G.S.banner = null; G.S.warn = null"); const open = await ev(AIM(attempt)); await ev("G.step(0.4)");
  const got = []; for (const [k, side] of [[0, -0.28], [1, 0], [2, 0.3]]) got.push(await ev(`G.spawnK(${k}, ${k === 2 ? 5.5 : 4.5}, ${side})`));
  await ev("for (const e of G.EN) e.spd = 0.3; G.step(0.6); G.S.banner = null; G.S.warn = null"); // slow walk: they stay where they spawned
  // one frame time, rendered without enemies (moved 100 m underground), again for the flicker mask, then each kind alone
  const f = (n) => `${DIR}/${tag}_${n}.png`;
  await ev("for (const e of G.EN) e.y -= 100; " + RN); await page.screenshot({ path: f("none") }); await ev(RN); await page.screenshot({ path: f("none2") });
  for (let k = 0; k < 3; k++) { await ev(`for (const e of G.EN) if (e.kind === ${k}) e.y += 100; ${RN}`); await page.screenshot({ path: f(NM[k].toLowerCase()) }); await ev(`for (const e of G.EN) if (e.kind === ${k}) e.y -= 100`); }
  await ev("for (const e of G.EN) e.y += 100; " + RN); await page.screenshot({ path: f("all") });
  const r = diffs(f("none"), f("none2"), NM.map((n) => f(n.toLowerCase())));
  const fine = got.every(Boolean) && r.every((x) => x.sh > 0.002);
  if (!fine && attempt < 2) { console.log("  (" + tag + ": spot partly hidden " + r.map((x) => (x.sh * 100).toFixed(2) + "%").join("/") + ", retry)"); return zoneCase(tag, setup === "0" ? "0" : setup, attempt + 1); }
  ok(fine, tag + ": every kind visible (" + r.map((x, k) => NM[k] + " " + (x.sh * 100).toFixed(2) + "% of frame").join(", ") + (got.every(Boolean) ? "" : " SPAWN FAIL " + J(got) + " open " + open) + ")");
  return r;
}
for (let ti = 0; ti < 7; ti++) await zoneCase("z" + ti + "_" + ZN[ti].toLowerCase(), `G.setLevel(${ti})`);
// flood: tidal wave in the Backrooms, water above the knees
await ev("G.setLevel(0); G.god(true); G.noSpawn(true); G.clear(); G.wave()"); for (let i = 0; i < 40 && (await ev("G.water.info().floodY")) < 0.7; i++) await ev("G.step(0.5)");
{ const fy = await ev("G.water.info().floodY"); ok(fy >= 0.7 || (await ev("G.S.L.ti")) === 6, "flood reached (water " + fy + " m)"); }
await zoneCase("flood", "0");
// strike FX + brute ground slam in a real fight (god mode)
await ev("G.setLevel(0); G.god(true); G.noSpawn(true); G.clear(); G.net.freeYaw(); G.step(0.3)");
for (const k of [2, 0, 1]) await ev(`G.spawnK(${k}, 2.2, ${(k - 1) * 0.4}); G.EN[G.EN.length - 1].atkCd = 0`);
await ev("G.step(3)"); ok((await ev("G.EN.length")) === 3, "enemies attack / strike / brute slam without errors");
await page.screenshot({ path: `${DIR}/strike.png` });
ok(errs.length === 0, "no console errors (" + errs.length + ")"); if (errs.length) console.log(errs.slice(0, 10).join("\n"));
console.log("SUMMARY " + res.filter(Boolean).length + "/" + res.length);
await browser.close(); process.exit(0);
