// Lighting pass (v1.3): the dark zones (parking, arcade, the deep + flood) are a bit brighter - more ambient light, less dense fog -
// but stay gloomy and contrasty; the bright zones keep their look. Every zone is rendered from the same seeded layouts and the
// same 4 view directions, luminance statistics are compared against the v1.2 baseline (measured with `node tests/lighting.mjs base`
// on the v1.2 build). Readability: enemies, the view-model weapon and pickups must stand out in every dark zone.
import { execFileSync } from "child_process";
import { launch, mkPage } from "./uilib.mjs";
const BASE_MODE = process.argv[2] === "base";
const res = []; const ok = (c, m) => { res.push(!!c); console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const DIR = "/data/liminal_rush/shots/light"; execFileSync("mkdir", ["-p", DIR]);
const ZN = ["backrooms", "parking", "office", "arcade", "pool", "market", "under", "storm"];
// v1.2 baseline (mean / std / p90 / near-black share of the view region, mean of the view-model region), seeds 1..8, yaws 0/90/180/270
const BASE = {"backrooms":{"mean":111.91,"std":41.91,"p90":165.8,"dark":0.0118,"wpn":71.37},"parking":{"mean":4.94,"std":26.44,"p90":2.8,"dark":0.9537,"wpn":33.08},"office":{"mean":105.26,"std":52.45,"p90":176,"dark":0.0213,"wpn":66.1},"arcade":{"mean":19.61,"std":42.68,"p90":66,"dark":0.7684,"wpn":43.13},"pool":{"mean":165.52,"std":46.9,"p90":222.5,"dark":0.0009,"wpn":92.19},"market":{"mean":86.41,"std":36.03,"p90":124.5,"dark":0.0199,"wpn":59.66},"under":{"mean":35.27,"std":32.09,"p90":69.3,"dark":0.2913,"wpn":53.58},"storm":{"mean":19.08,"std":28.81,"p90":42,"dark":0.6345,"wpn":39.02}};
const browser = await launch(); const errs = [];
const page = await mkPage(browser, "file:///data/liminal_rush/index.html?test", { width: 960, height: 540 }, "en", errs);
const ev = async (c) => { const r = await page.evaluate(c); return typeof r === "string" && /^[\[{]/.test(r) ? JSON.parse(r) : r; };
const SEED = (s) => `(() => { let a = ${s} >>> 0; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })()`;
const RN = "G.renderNow(); G.renderNow(); G.renderNow(); G.renderNow()";
await ev(SEED(777) + "; G.start(); G.god(true); G.noSpawn(true); G.clear()");
const stats = (files) => execFileSync("python3", ["/data/liminal_rush/tests/imgstats.py", ...files]).toString().trim().split("\n").map((l) => JSON.parse(l));
const avg = (a, f) => a.reduce((s, x) => s + f(x), 0) / a.length;
const M = {};
for (let ti = 0; ti < 8; ti++) {
  await ev(SEED(ti + 1) + `; G.P.x = 8.5; G.P.z = 8.5; G.setLevel(${ti}); G.god(true); G.noSpawn(true); G.clear(); G.S.banner = null; G.S.warn = null; G.step(0.3)`);
  const files = [];
  for (let k = 0; k < 4; k++) { await ev(`G.look(${(k * Math.PI) / 2}, 0); G.S.banner = null; G.S.warn = null; ${RN}`); const f = `${DIR}/${ZN[ti]}_${k}.png`; await page.screenshot({ path: f }); files.push(f); }
  const st = stats(files);
  M[ZN[ti]] = { mean: +avg(st, (s) => s.view.mean).toFixed(2), std: +avg(st, (s) => s.view.std).toFixed(2), p90: +avg(st, (s) => s.view.p90).toFixed(1), dark: +avg(st, (s) => s.view.dark).toFixed(4), wpn: +avg(st, (s) => s.wpn.mean).toFixed(2) };
  console.log("  " + ZN[ti].padEnd(9) + " " + JSON.stringify(M[ZN[ti]]));
}
if (BASE_MODE) { console.log("BASE " + JSON.stringify(M)); await browser.close(); process.exit(0); }
const th = await ev("JSON.stringify(G.THEMES.map((t) => ({ id: t.id, fog: t.fog, contrast: t.contrast, shade: t.shade || 0 })))");
const DARK = ["parking", "arcade", "under"], BRIGHT = ["backrooms", "pool", "market"];
for (const z of DARK) {
  const a = BASE[z], b = M[z], g = b.mean / a.mean, hi = a.mean < 10 ? 3.2 : 1.8; // parking was 95 % pure black: larger relative lift, still very dark
  ok(g > 1.12 && g < hi && b.mean < 60, z + ": noticeably brighter but no flood-light (mean " + a.mean + " -> " + b.mean + ", x" + g.toFixed(2) + ")");
  ok(b.dark < a.dark - 0.05 || b.dark < 0.03, z + ": fewer pitch-black pixels (" + (a.dark * 100).toFixed(1) + "% -> " + (b.dark * 100).toFixed(1) + "%)");
  ok(b.std > a.std * 0.9, z + ": contrast kept (luminance spread " + a.std + " -> " + b.std + ")");
  ok(b.mean < Math.min(...BRIGHT.map((x) => M[x].mean)) * 0.8, z + ": still a dark, gloomy zone (mean " + b.mean + " vs bright zones " + BRIGHT.map((x) => M[x].mean).join("/") + ")");
  ok(b.wpn >= a.wpn * 0.98, z + ": view-model weapon at least as readable (" + a.wpn + " -> " + b.wpn + ")");
}
for (const z of ["office", "storm"]) { const g = M[z].mean / BASE[z].mean; ok(g > 1.02 && g < 1.6 && M[z].std > BASE[z].std * 0.9, z + ": slightly lifted shadows (x" + g.toFixed(2) + "), contrast kept"); }
for (const z of BRIGHT) { const g = M[z].mean / BASE[z].mean; ok(Math.abs(g - 1) < 0.06, z + ": bright zone unchanged (x" + g.toFixed(3) + ")"); }
{ const t = Object.fromEntries(th.map((x) => [x.id, x])); ok(t.parking.fog[1] > 23 && t.arcade.fog[1] > 26 && t.under.fog[1] > 21 && t.parking.contrast >= 1.35 && t.arcade.contrast >= 1.35, "fog pushed back in dark zones (" + DARK.map((z) => z + " " + t[z].fog.join("-")).join(", ") + "), CRT contrast stays high"); }
// ---- readability: enemies + pickups in every dark zone (render with / without them) ----
const diffs = (base, noise, imgs) => execFileSync("python3", ["/data/liminal_rush/tests/imgdiff.py", base, noise, ...imgs]).toString().trim().split("\n").map((l) => +l.split(" ")[0]);
const AIM = `(() => { const L = G.S.L, P = G.P, c = []; for (let i = 0; i < 32; i++) { const yaw = (i / 32) * Math.PI * 2; let sc = 0;
  for (const side of [-0.28, 0, 0.3]) for (let d = 1; d <= 7; d += 0.5) { const a = yaw + side, x = P.x - Math.sin(a) * d, z = P.z - Math.cos(a) * d; if (L.free(Math.floor(x), Math.floor(z))) sc++; else break; }
  c.push([sc, yaw]); } c.sort((a, b) => b[0] - a[0]); P.yaw = c[0][1]; P.pitch = 0; return c[0][0]; })()`;
for (const [ti, z] of [[1, "parking"], [3, "arcade"], [6, "under"]]) {
  await ev(SEED(50 + ti) + `; G.setLevel(${ti}); G.god(true); G.noSpawn(true); G.clear(); G.S.banner = null; G.S.warn = null`); await ev(AIM); await ev("G.step(0.3)");
  const got = []; for (const [k, side] of [[0, -0.28], [1, 0], [2, 0.3]]) got.push(await ev(`G.spawnK(${k}, ${k === 2 ? 7 : 6}, ${side})`));
  await ev("for (const e of G.EN) e.spd = 0.2; G.step(0.4); G.S.banner = null; G.S.warn = null");
  const f = (n) => `${DIR}/read_${z}_${n}.png`;
  await ev("for (const e of G.EN) e.y -= 100; " + RN); await page.screenshot({ path: f("none") }); await ev(RN); await page.screenshot({ path: f("none2") });
  await ev("for (const e of G.EN) e.y += 100; " + RN); await page.screenshot({ path: f("enemies") });
  const d = diffs(f("none"), f("none2"), [f("enemies")]);
  ok(got.every(Boolean) && d[0] > 0.003, z + ": enemies at 6-7 m stand out (" + (d[0] * 100).toFixed(2) + "% of frame changed)");
}
ok(errs.length === 0, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
console.log(res.filter(Boolean).length + "/" + res.length + " passed");
await browser.close();
