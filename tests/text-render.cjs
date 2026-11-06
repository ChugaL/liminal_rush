const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function harness() {
  let fills = 0, images = 0, created = 0;
  class Canvas {
    constructor() { this.width = 1024; this.height = 256; this.ctx = new Context(this); }
    getContext() { return this.ctx; }
  }
  class Context {
    constructor(canvas) { this.canvas = canvas; this.pixels = new Map(); this.fillStyle = "#fff"; this.globalAlpha = 1; }
    pixel(x, y, alpha, color) {
      if (x < 0 || y < 0 || x >= this.canvas.width || y >= this.canvas.height) return;
      const key = x + "," + y, old = this.pixels.get(key) || [0, 0, 0, 0];
      const a = alpha * this.globalAlpha;
      this.pixels.set(key, [
        color[0] * a + old[0] * (1 - a), color[1] * a + old[1] * (1 - a),
        color[2] * a + old[2] * (1 - a), a + old[3] * (1 - a),
      ]);
    }
    fillRect(x, y, w, h) {
      fills++;
      const color = this.fillStyle.startsWith("rgba") ? this.fillStyle.match(/[\d.]+/g).map(Number) :
        this.fillStyle.slice(1).match(/../g).map(v => parseInt(v, 16));
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.pixel(xx, yy, color[3] ?? 1, color);
    }
    drawImage(cv, x, y) {
      images++;
      for (const [key, p] of cv.ctx.pixels) {
        const [xx, yy] = key.split(",").map(Number);
        this.pixel(x + xx, y + yy, p[3], p.slice(0, 3).map(v => v / p[3]));
      }
    }
  }
  const context = vm.createContext({ document: { createElement(tag) { assert.equal(tag, "canvas"); created++; return new Canvas(); } } });
  const src = fs.readFileSync(path.join(__dirname, "../src/01_util.js"), "utf8");
  vm.runInContext(src + "\nthis.api = { drawText, textBitmap, FONT, TXT, TEXT_BITMAPS, TEXT_BITMAP_LIMIT };", context);
  return { ...context.api, canvas: () => new Canvas(), stats: () => ({ fills, images, created }) };
}

// Independent reference for the existing pixel-font contract, including separate
// shadow/foreground alpha composition and unknown-character substitution.
function reference(api, ctx, str, x, y, s, color, align = 0, shadow = true) {
  str = String(str).toUpperCase(); const w = str.length * 6 * s - s;
  x = Math.round(x - w * align); y = Math.round(y);
  function pass(ox, oy, col) {
    ctx.fillStyle = col;
    for (let i = 0; i < str.length; i++) {
      const glyph = api.FONT[str[i]] || api.FONT["?"];
      for (let row = 0; row < 7; row++) for (let bit = 0; bit < 5; bit++) {
        if (glyph[row] & (16 >> bit)) ctx.fillRect(x + i * 6 * s + bit * s + ox, y + row * s + oy, s, s);
      }
    }
  }
  if (shadow) pass(s, s, "rgba(0,0,0,0.85)");
  pass(0, 0, color); return w;
}

test("cached text preserves glyphs, alignment, scaling, clipping and alpha", () => {
  const api = harness();
  for (const str of ["PLAYER_12", "русский ЁЖ", "!? ★☠", "unsupported: 漢", "\t\n", "", "  ", 12345]) {
    for (const s of [1, 2, 3]) for (const align of [0, 0.5, 1]) for (const alpha of [0.25, 0.5, 1]) for (const shadow of [false, true]) {
      const actual = api.canvas().ctx, expected = api.canvas().ctx;
      actual.globalAlpha = expected.globalAlpha = alpha;
      const args = [str, 90.4, -0.4, s, "#f2d43a", align, shadow];
      assert.equal(api.drawText(actual, ...args), reference(api, expected, ...args));
      assert.deepEqual(actual.pixels, expected.pixels, JSON.stringify(args) + " alpha " + alpha);
      assert.equal(actual.fillStyle, expected.fillStyle);
    }
  }
});

test("warm HUD labels submit two images without rasterizing pixels again", () => {
  const api = harness(), c = api.canvas().ctx;
  api.drawText(c, "PLAYER_12", 0, 0, 1, "#f2d43a");
  const before = api.stats();
  for (let i = 0; i < 180; i++) api.drawText(c, "player_12", 0, 0, 1, "#f2d43a");
  const after = api.stats();
  assert.ok(before.fills > 200);
  assert.equal(after.fills, before.fills);
  assert.equal(after.created, before.created);
  assert.equal(after.images - before.images, 360);
});

test("cache distinguishes text, size and colour; shadow is shared", () => {
  const api = harness();
  const first = api.textBitmap("A", 1, "#f2d43a");
  assert.equal(api.textBitmap("A", 1, "#f2d43a"), first);
  assert.notEqual(api.textBitmap("B", 1, "#f2d43a"), first);
  assert.notEqual(api.textBitmap("A", 2, "#f2d43a"), first);
  assert.notEqual(api.textBitmap("A", 1, "#112233"), first);
  const c = api.canvas().ctx, before = api.stats().created;
  api.drawText(c, "A", 0, 0, 1, "#f2d43a");
  api.drawText(c, "A", 0, 0, 1, "#112233");
  assert.equal(api.stats().created - before, 1);
});

test("changing counters and colours cannot grow the cache without a limit", () => {
  const api = harness();
  const first = api.textBitmap("0", 1, "#f2d43a");
  for (let i = 1; i <= api.TEXT_BITMAP_LIMIT; i++) api.textBitmap(String(i), 1, "#f2d43a");
  assert.equal(api.TEXT_BITMAPS.size, api.TEXT_BITMAP_LIMIT);
  assert.notEqual(api.textBitmap("0", 1, "#f2d43a"), first);
  assert.equal(api.TEXT_BITMAPS.size, api.TEXT_BITMAP_LIMIT);
});

test("layout boxes and empty strings keep the original API contract", () => {
  const api = harness(), c = api.canvas().ctx;
  api.TXT.on = true; api.TXT.tag = "hud";
  assert.equal(api.drawText(c, "abc", 50.4, 2.7, 2, "#f2d43a", 0.5, false), 34);
  assert.deepEqual(JSON.parse(JSON.stringify(api.TXT.boxes)), [{ x: 33, y: 3, w: 34, h: 14, t: "ABC", g: "hud" }]);
  const before = api.stats();
  assert.equal(api.drawText(c, "", 0, 0, 2, "#112233"), -2);
  api.drawText(c, "  ", 0, 0, 1, "#112233");
  assert.deepEqual(api.stats(), before);
  assert.equal(api.TXT.boxes.length, 1);
});
