// Loads the game's shared simulation sources (config, math, level generator, movement, weapons,
// enemy/boss geometry) from ../src into a sandboxed VM context so the authoritative server runs
// exactly the same code as the browser client. Rendering/audio code is never executed here.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const SRC = path.join(__dirname, "..", "src");
const FILES = ["00_config.js", "00d_scene_hold.js", "01_util.js", "03_textures.js", "04_mesh.js", "05_levels.js", "08_player.js", "08a_rockets.js", "08b_inventory.js", "10_enemies.js", "11_boss.js", "11b_cassette.js"];
const noop = () => {};
const AUDIO_STUB = new Proxy({}, { get: (t, k) => (k === "ok" ? () => false : noop) });
const ctx = vm.createContext({ console, Math, performance: require("perf_hooks").performance, Float32Array, Float64Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Map, Set, Array, Object, JSON,
  S: { boss: null, ltK: 0, L: null, time: 0, diff: 1, picks: [], pops: [] }, AUDIO: AUDIO_STUB, window: {}, addEventListener: noop });
const code = FILES.map((f) => fs.readFileSync(path.join(SRC, f), "utf8")).join("\n;\n");
vm.runInContext(code, ctx, { filename: "shared-src.js" });
const EXPORTS = ["sceneHold", "sceneHoldStep", "NET_PROTO", "STEP_DUR", "NETCFG", "BALANCE", "coopScale", "PCOLORS", "PCOLOR_NAMES", "BODY_COLORS", "HEAD_NAMES", "DANGER_COLORS", "lookDist", "lookClean", "lookAssign", "IB", "IB_ALL", "coinClean", "ROOM_ALPHABET", "TAU", "clamp", "lerp", "mulberry32", "hash2",
  "THEMES", "LEVEL_N", "buildGrid", "gridHash", "losCells", "rayLevel", "RAYHIT", "cellH", "pushOut", "groundH", "_push", "PR", "STEP", "moveCore", "wpnStep", "netStep", "pelletDirs", "shotSeed", "shotFall", "grenStep", "newWeapons", "wGiveRail", "wGiveGren", "wClearItems", "wFull", "wGive", "armorAbsorb", "itemsAfterHit", "SHOP_TI", "SHOP_ROOM", "SHOP_SLOTS", "SHOP_BOX", "SODA_BOX", "shopSpawnPos", "SODA_SLOT", "shopSlotKey", "sodaMul", "sodaZone", "shopPrice", "offerPick", "UPGRADE_STEP", "UPGRADE_MAX", "UPGRADE_KEYS", "upClean", "upMul",
  "WEAPONS", "KINDS", "ENEMY_CAP", "kindCounts", "pickEnemyKind", "gazeSeen", "glitchDest", "raySphere", "rayCylY", "enemyRayT", "RHEAD", "grenNew", "segDist", "poseBoss", "relocateBody", "bossSolid", "BOSS_R", "rocketNew", "rocketStep", "rocketDamage",
  "bossKindFor", "CASS_PH", "CASS_ATK", "cassNew", "CASS_KEEPS", "cassStep", "cassJump", "cassDur", "cassIs", "cassRewinding", "cassInvuln", "rwNew", "rwReset", "rwRecord", "rwApply", "rwTruncate", "rwSpan"];
const G = vm.runInContext("({" + EXPORTS.join(",") + "})", ctx);
G.ctx = ctx; G.S = ctx.S;
module.exports = G;
