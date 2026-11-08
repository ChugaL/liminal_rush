// КАССЕТНИК tape worlds are regular zones with the lid removed (8 m boss, open sky). Nothing may keep hanging from
// the missing ceiling: parking lamp rows and the market aisle signs / ceiling light strips used to float mid-air.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const files = ["00_config.js", "01_util.js", "03_textures.js", "04_mesh.js", "05_levels.js"];
const source = files.map((name) => fs.readFileSync(path.join(__dirname, "../src", name), "utf8")).join("\n;\n");
const noop = () => {};

function harness() {
  const context = vm.createContext({ performance, console: { log: noop, warn: noop, error: noop } });
  vm.runInContext(source + "\nthis.api = { buildGrid, MB, THEMES };", context);
  return context.api;
}

const api = harness();
// the same keeps the boss uses for a tape world (the arena orbit stays clear)
const KEEPS = [{ x: 28, z: 28 }, { x: 30.6, z: 28 }, { x: 25.4, z: 28 }, { x: 28, z: 30.6 }, { x: 28, z: 25.4 }];
const CASS_WORLDS = [0, 1, 2, 3, 4, 5], SEEDS = [7, 12345, 777];
const STRIDE = 18; // one vertex in the MB layout (x, y, z, normal, uv, colour, ...)

// Vertical extent of every prop on its own: the shell (floor, walls, wall tops) is not built here.
function propExtents(L) {
  const out = [];
  for (const prop of L.props) {
    const mb = new api.MB();
    prop(mb);
    const d = mb.data(); let lo = Infinity, hi = -Infinity;
    for (let i = 1; i < d.length; i += STRIDE) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; }
    if (lo !== Infinity) out.push({ lo, hi });
  }
  return out;
}

// a prop that starts this high has nothing under it once the lid is gone; the arcade wall neon (2.5 m) stays below
const floatBand = (L) => Math.min(2.8, L.ceilH - 0.35);

function openWorld(ti, seed) {
  const L = api.buildGrid(ti, { seed, keeps: KEEPS, open: true });
  return { L, props: propExtents(L), band: floatBand(L) };
}

function closedWorld(ti, seed) {
  const L = api.buildGrid(ti, { seed, keeps: KEEPS });
  return { L, props: propExtents(L), band: floatBand(L) };
}

test("open tape worlds: no prop keeps hanging from the removed ceiling", () => {
  for (const ti of CASS_WORLDS) for (const seed of SEEDS) {
    const zone = api.THEMES[ti].id, { props, band } = openWorld(ti, seed);
    const floaters = props.filter((p) => p.lo > band);
    assert.ok(!floaters.length, `${zone} (seed ${seed}): ${floaters.length} floating prop(s), lowest at ${floaters.map((p) => p.lo.toFixed(2)).join(", ")} m`);
  }
});

test("closed zones still build their ceiling fixtures (the check can fail)", () => {
  for (const ti of [1, 5]) { // parking lamps; market ceiling strips and hanging aisle signs
    const zone = api.THEMES[ti].id, { props, band } = closedWorld(ti, 7);
    assert.ok(props.some((p) => p.lo > band), `${zone}: expected a ceiling fixture above ${band.toFixed(2)} m`);
  }
});
