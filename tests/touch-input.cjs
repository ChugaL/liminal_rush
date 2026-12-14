const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function api(over = {}) {
  const ctx = {
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    TAU: Math.PI * 2,
    U_M: 6,
    SETTINGS: { touchSens: over.touchSens || 1, touchScale: over.scale || 1 },
    TOUCH: { safe: over.safe || { l: 0, r: 0, t: 0, b: 0 } },
    UI: { W: over.W || 422, H: over.H || 195 },
    LOC: { touch: { fire: "FIRE", jump: "JUMP", slide: "SLIDE", swap: "SWAP", gren: "GREN", auto: "AUTO" } },
  };
  vm.createContext(ctx);
  const src = fs.readFileSync(path.join(__dirname, "../src/26_touch.js"), "utf8");
  vm.runInContext(src + "\nthis.api = { touchStickDirs, touchLookStep, touchZones, touchButtonAt, touchZoneAt };", ctx);
  return ctx.api;
}

function inside(b, W, H) {
  if (b.rect) return b.x - b.w / 2 >= 0 && b.x + b.w / 2 <= W && b.y - b.h / 2 >= 0 && b.y + b.h / 2 <= H;
  return b.x - b.r >= 0 && b.x + b.r <= W && b.y - b.r >= 0 && b.y + b.r <= H;
}

test("stick deadzone and eight directions", () => {
  const { touchStickDirs } = api();
  assert.equal(touchStickDirs(0, 0, 30, ""), "");
  assert.equal(touchStickDirs(0, -5, 30, ""), "");
  assert.equal(touchStickDirs(0, -12, 30, ""), "U");
  assert.equal(touchStickDirs(0, 12, 30, ""), "D");
  assert.equal(touchStickDirs(-12, 0, 30, ""), "L");
  assert.equal(touchStickDirs(12, 0, 30, ""), "R");
  assert.equal(touchStickDirs(12, -12, 30, ""), "UR");
  assert.equal(touchStickDirs(-12, 12, 30, ""), "DL");
});

test("stick keeps a held direction with a lower release threshold", () => {
  const { touchStickDirs } = api();
  assert.equal(touchStickDirs(10, -25, 30, ""), "U");
  assert.equal(touchStickDirs(10, -25, 30, "UR"), "UR");
  assert.equal(touchStickDirs(2, -29, 30, "UR"), "U");
});

test("touch look scales pixels and clamps a single event", () => {
  const { touchLookStep } = api();
  assert.equal(touchLookStep(10, -5).join(), "20,-10");
  assert.equal(touchLookStep(1000, -1000).join(), "64,-64");
  const fast = api({ touchSens: 2 });
  assert.equal(fast.touchLookStep(10, 0).join(), "40,0");
});

test("zones stay inside the phone viewports and do not overlap", () => {
  for (const scale of [0.85, 1, 1.15]) for (const [W, H] of [[320, 180], [422, 195], [333, 187], [341, 256]]) {
    const { touchZones } = api({ W, H, scale });
    const z = touchZones(W, H), tag = `${W}x${H} x${scale}`;
    for (const b of z.buttons) assert.ok(inside(b, W, H), `${tag}: ${b.id} inside`);
    assert.ok(inside(z.stick, W, H), `${tag}: stick inside`);
    const circles = z.buttons.filter((b) => !b.rect).concat([z.stick]);
    for (let i = 0; i < circles.length; i++) for (let j = i + 1; j < circles.length; j++) {
      const a = circles[i], b = circles[j];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r, `${tag}: ${a.id || "stick"} / ${b.id} overlap`);
    }
    const pause = z.pause;
    for (const b of circles) {
      const dx = Math.max(pause.x - pause.w / 2, Math.min(b.x, pause.x + pause.w / 2)) - b.x;
      const dy = Math.max(pause.y - pause.h / 2, Math.min(b.y, pause.y + pause.h / 2)) - b.y;
      assert.ok(Math.hypot(dx, dy) > b.r, `${tag}: pause / ${b.id || "stick"} overlap`);
    }
  }
});

test("hit testing routes thumbs to controls, look and stick", () => {
  const W = 422, H = 195, { touchZones, touchButtonAt, touchZoneAt } = api({ W, H });
  const z = touchZones(W, H);
  assert.equal(touchButtonAt(z.fire.x, z.fire.y).id, "fire");
  assert.equal(touchButtonAt(z.auto.x, z.auto.y).id, "auto");
  assert.equal(touchButtonAt(z.pause.x, z.pause.y).id, "pause");
  assert.equal(touchZoneAt(z.stick.x, z.stick.y), "stick");
  assert.equal(touchZoneAt(W * 0.55, H * 0.25), "look");
  assert.equal(touchZoneAt(W * 0.2, H * 0.1), "");
});
