// ===== shared config: client + server (server loads this file too) =====
// Network protocol version. Bump on any incompatible message change.
const NET_PROTO = 11; // v11: enemy kinds 3–6 (snapshot state 4 = watched МАНЕКЕН, 5 = ГЛЮК charge, "eb" blink event); v10: АВТОМАТ (weapon 4, key 5, snapshot w[27..29]); v9: shop-only shotgun, ownership and finite reserve in the weapon snapshot
// Which boss ends a loop: "archon" (BONE ARCHON), "cassette" (КАССЕТНИК) or "alt" (loop 0 archon, loop 1 cassette, ...).
const BOSS_KIND = "alt";
function bossKindFor(loop) { return BOSS_KIND === "alt" ? ((loop | 0) % 2 ? "cassette" : "archon") : BOSS_KIND === "cassette" ? "cassette" : "archon"; }
const STEP_DUR = 60 / 140 / 4; // one 16th note at 140 BPM — the global music/game clock unit
const NETCFG = {
  maxPlayers: 5, port: 8080, path: "/ws",
  tickHz: 30,            // fixed server simulation tick
  snapHz: 15,            // personalised snapshots per second
  cmdHz: 60,             // client input commands per second (fixed step, same physics as server)
  sendHz: 30,            // client -> server command batches per second
  interpDelay: 0.11,     // s, render remote entities this far in the past
  reconnectGrace: 15,    // s, character is kept for this long after a disconnect
  maxCmdsPerMsg: 16, cmdBudgetMax: 0.25, cmdQueueMax: 40,
  msgRate: 90, msgBurst: 160, maxMsgBytes: 8192, // per-socket token bucket
  lagCompMax: 0.35,      // s, max hit-scan rewind
  countdownSteps: 28,    // ~3 s shared 3-2-1 countdown before every zone change
  keepLeadSteps: 5,      // zone seed/keeps are sent this many steps before the swap
  resultsTime: 25, defeatTime: 10, startDelay: 1.2, lostWarnMs: 1600,
  nameMax: 12,
};
// ---- co-op balance: every tunable lives here ----
const BALANCE = {
  // diminishing per-player scaling: the 2nd player adds the full step, every further player a smaller one
  // (v1.2 was linear and too spongy at 3-5 players; now 1 / 1.45 / 1.81 / 2.17 / 2.53 enemy HP, 1 / 1.15 / 1.26 / 1.37 / 1.48 enemy damage)
  enemyHealthPerPlayer: 0.45, enemyHealthPerPlayerExtra: 0.36,  // enemyHealth = base * (1 + 0.45 * min(k, 1) + 0.36 * max(0, k - 1)), k = players - 1
  enemyCountPerPlayer: 0.75,    // enemyCount  = base + floor(0.75 * (players - 1))
  enemyDamagePerPlayer: 0.15, enemyDamagePerPlayerExtra: 0.11,  // enemyDamage = base * (1 + 0.15 * min(k, 1) + 0.11 * max(0, k - 1))
  bossHealthPerPlayer: 0.6,     // bossHealth  = baseBossHealth * (1 + 0.6 * (players - 1))
  spawnRatePerPlayer: 0.15,     // spawn cooldown divided by (1 + 0.15 * (players - 1))
  summonPerPlayer: 0.5,         // boss summons base + floor(0.5 * (players - 1)) extra minions
  baseBossHealth: 3800, bossLoopHealth: 0.5,  // BONE ARCHON (solo uses the same base), +50 % per finished loop
  bleedOut: 30, reviveHold: 2, reviveRadius: 2.3, reviveHp: 0.35, reviveInvuln: 2.5, crawlSpeed: 1.6, respawnHp: 60, spawnInvuln: 2,
  rush: { max: 100, kill: 4, assist: 1.5, revive: 15, streak: 1, streakCap: 5, bossDmgPer: 150, duration: 8, fireRate: 1.15, moveSpeed: 1.1, enemySpeed: 0.8 },
  medkit: { heal: 20, chance: 0.11, lowHpChance: 0.25, life: 16 },
  assistMinFrac: 0.15, pingLife: 4, pingCooldown: 0.5,
  aggroSpread: 4.5,             // metres of "virtual distance" added per enemy already chasing a player
  spawnMinDist: 11, spawnMaxDist: 30, spawnViewCos: 0.55,
  // LOST TAPE: a VHS cassette sometimes appears in a normal zone (0-5). Whoever grabs it "pauses the tape":
  // every regular enemy freezes for `freeze` seconds (same for solo and the whole co-op team).
  tape: { chance: 0.45, delay: [1.6, 3.6], minDist: 8, maxDist: 19, radius: 1.35, freeze: 3, score: 150 },
  // coins: personal, earned during ONE run only (kill reward by enemy kind STALKER / RUNNER / BRUTE / МАНЕКЕН / ГЛЮК / РАСКОЛ / ОСКОЛОК). Never saved: a new run,
  // solo death, leaving to the lobby or a co-op wipe start again from 0. In co-op every player has an own balance on the server.
  coins: { kill: [2, 2, 5, 4, 3, 4, 1], assist: 1, tape: 15, zone: 8, boss: 40, max: 9999 },
  // LEVEL SHOP: an in-run shop zone that replaces a normal zone change roughly every 5 changes (first after `first`, then
  // every `every[0]..every[1]`), never instead of a wave / boss. Lasts `steps` music steps (280 * STEP_DUR = 30 s), then the
  // run continues with the next zone. `useDist`: aim + E range for goods and the LOST TAPE.
  // `sale` (УЦЕНКА, v2.1): every visit one counter (never the same as last visit) sells for 20% less, so the best buy changes.
  shop: { first: 5, every: [4, 6], steps: 280, useDist: 2.6, intro: 2.8, sale: 0.2 },
  // shop goods (per run, lost on death / run end): price in coins, what one purchase gives and the carry cap
  items: {
    shotgun: { price: 45, mag: 6, add: 24, cap: 96 }, // four magazines per purchase, including the loaded magazine
    rail: { price: 70, mag: 4, add: 8, cap: 16 },             // NEON RAIL: charged piercing beam; mag 4, reserve up to `cap`
    vest: { price: 45, n: 50, cap: 100, absorb: 0.5 },       // БРОНЕЖИЛЕТ: armour points, takes `absorb` of every hit
    take: { price: 65, cap: 1, hp: 40, inv: 1.5 },           // ВТОРОЙ ДУБЛЬ: one-time save from a lethal hit / DOWNED
    gren: { price: 35, n: 3, cap: 6 },                       // STATIC GRENADE: area damage and slow
    water: { price: 30, n: 1, cap: 2, at: 35, heal: 40 },    // МИНДАЛЬНАЯ ВОДА: drunk automatically below `at` HP
    bazooka: { price: 80, mag: 1, add: 6, more: 12, cap: 18 }, // БАЗУКА: 1 loaded + 6 reserve, each later purchase adds 12 reserve (cap 18)
    ak: { price: 60, mag: 30, add: 120, more: 60, cap: 180 }, // АВТОМАТ: 30 loaded + 90 reserve, each later purchase adds 60 reserve (cap 180)
    // АВТОМАТ ГАЗВОДЫ (v2.1, not a counter): one glass per visit; this visit's syrup [upMul key, multiplier] boosts one stat for
    // the next `zones` survived zones (shops are >= 4 zones apart, so a glass never reaches the next shop). Stacks with upgrades.
    token: { price: 40, cap: 1 }, // ЖЕТОН УЛУЧШЕНИЯ: only sold here (a death / wipe never grants one), permanent (lr_prog, 12_game), at most cap per shop visit; spent on the УЛУЧШЕНИЯ screen at the end of a run
    soda: { price: 25, zones: 3, syrups: [["rate", 1.15], ["spd", 1.12], ["dmg", 1.12], ["resist", 1.2]] },
  },
  shopSlots: ["rail", "vest", "take", "gren", "water", "bazooka", "shotgun", "ak", "token"],
  // BONE ARCHON eye lasers (solo + co-op): damage per second per beam hit, beam time (normal / enraged), pause before the next
  // laser may be chosen (normal / enraged). v1.2: 42 dps, 2.5 / 3.0 s, no pause. Telegraph, tracking speed and width unchanged.
  bossLaser: { dps: 33, dur: 2.2, durEnr: 2.6, cd: 6, cdEnr: 4.5 },
  // КАССЕТНИК: FSM phase lengths (s), rage attacks, VHS rewind. Telegraphs are never shorter than 0.7 s.
  cassette: { hp: 3400, hold: 2.2, insert: 1.6, rage: 9, rageEnr: 10, eject: 1.1, pull: 1.4, ret: 1.0,
    rewind: { dur: 3, speed: 2, window: 7, hz: 15 }, // rewinds speed * dur seconds of history (bounded by window); ring buffer of window * hz frames
    cd: [1.0, 1.5], cdEnr: [0.6, 1.0],               // pause between rage attacks
    pause: { tele: 1.1, dur: 1.6, durEnr: 2.2, dps: 34, spd: 2.2 }, // STOP FRAME: horizontal speed above spd = damage
    ff: { tele: 0.85, out: 0.4, outEnr: 0.3, hold: 0.3, back: 0.55, len: 18, r: 1.8, dmg: 26 }, // ▶▶ dash out and back
    lash: { tele: 0.9, dur: 1.8, durEnr: 1.4, r: 13, h: 0.55, dmg: 22 } }, // tape ribbon sweep, jump above h
  grenade: { fuse: 1.0, speed: 13, up: 3.5, radius: 5, dmg: 150, slow: 2.5, slowMul: 0.45, bossMul: 0.5, bossSlow: 0.8, bossSlowMul: 0.85, cooldown: 0.6 },
};
function coopScale(players) {
  const k = Math.max(0, Math.min(NETCFG.maxPlayers, players | 0 || 1) - 1), B = BALANCE, k1 = Math.min(k, 1), k2 = Math.max(0, k - 1);
  return { hp: 1 + B.enemyHealthPerPlayer * k1 + B.enemyHealthPerPlayerExtra * k2, count: Math.floor(B.enemyCountPerPlayer * k),
    dmg: 1 + B.enemyDamagePerPlayer * k1 + B.enemyDamagePerPlayerExtra * k2,
    boss: 1 + B.bossHealthPerPlayer * k, spawn: 1 + B.spawnRatePerPlayer * k, summon: Math.floor(B.summonPerPlayer * k) };
}
// ---- permanent progression: +4% levels bought with shop tokens on the УЛУЧШЕНИЯ screen at the end of a run ----
const UPGRADE_STEP = 0.04, UPGRADE_MAX = 10; // each level is +4%; 10 levels cap (= +40% damage / speed / rate, ~29% damage taken)
const UPGRADE_KEYS = ["dmg", "spd", "resist", "rate", "regen", "jump", "luck", "med"];
function upClean(u) {
  u = u && typeof u === "object" ? u : {}; const o = {};
  for (const k of UPGRADE_KEYS) { const v = +u[k]; o[k] = Number.isFinite(v) ? Math.max(0, Math.min(UPGRADE_MAX, Math.floor(v))) : 0; }
  return o;
}
// ЖЕТОНЫ УЛУЧШЕНИЯ: a level costs 1 + floor(level / 4) tokens (levels 1-4: 1, 5-8: 2, 9-10: 3; 18 per upgrade); a profile holds at most TOKEN_MAX
const TOKEN_MAX = 99;
function upCost(lv) { return 1 + Math.floor(Math.max(0, lv | 0) / 4); }
function upMul(u, k) { const v = u && u[k]; return 1 + UPGRADE_STEP * (Number.isFinite(+v) ? Math.max(0, Math.min(UPGRADE_MAX, Math.floor(+v))) : 0); }
// ---- player looks: glow colour (= `c`, unique per room) + body colour + head variant ----
// Glow/eye colours: a limited PS1/VHS palette. Picked so every pair is far apart (OKLab dE >= 0.14) and none of them
// collides with enemy eye colours, the DOWNED red or the medkit green (see lookDist / tests/look.mjs).
const PCOLORS = [[0.95, 0.83, 0.23], [0.40, 0.86, 0.22], [0.98, 0.52, 0.10], [0.26, 0.52, 1.0], [0.68, 0.36, 1.0], [0.10, 0.78, 0.72], [1.0, 0.48, 0.62]];
const PCOLOR_NAMES = ["YELLOW", "PHOSPHOR", "AMBER", "COBALT", "VIOLET", "TEAL", "ROSE"];
const PCOLOR_RU = ["ЖЁЛТЫЙ", "ФОСФОР", "ЯНТАРЬ", "КОБАЛЬТ", "ФИАЛКА", "БИРЮЗА", "РОЗА"];
// suit (body) colours: muted, never as dark as the shadow enemies
const BODY_COLORS = [[0.72, 0.62, 0.22], [0.40, 0.44, 0.24], [0.60, 0.30, 0.17], [0.20, 0.27, 0.50], [0.74, 0.70, 0.58], [0.36, 0.42, 0.48], [0.46, 0.17, 0.22], [0.15, 0.40, 0.40]];
const BODY_NAMES = ["ХИМЗАЩИТА", "ОЛИВА", "РЖАВЧИНА", "НОЧЬ", "КОСТЬ", "ГРАФИТ", "БОРДО", "МОРЕ"];
const HEAD_NAMES = ["ШЛЕМ", "КАПЮШОН", "ПРОТИВОГАЗ"];
// colours the player glow must never be confused with (enemy eyes per zone, DOWNED beacon, medkit)
const DANGER_COLORS = [[1, 0.95, 0.7], [1, 1, 1], [0.85, 1, 0.8], [1, 0.3, 0.9], [0.5, 1, 1], [1, 0.15, 0.1], [0.4, 1, 0.55]];
function oklab(c) {
  const f = (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)), r = f(c[0]), g = f(c[1]), b = f(c[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function lookDist(a, b) { const A = oklab(a), B = oklab(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); }
const lookOk = (v, n) => Number.isInteger(v) && v >= 0 && v < n;
// sanitise a look coming from the network/localStorage: invalid parts become -1 ("no preference")
function lookClean(l) { l = l && typeof l === "object" ? l : {}; return { b: lookOk(l.b, BODY_COLORS.length) ? l.b : -1, g: lookOk(l.g, PCOLORS.length) ? l.g : -1, v: lookOk(l.v, HEAD_NAMES.length) ? l.v : -1 }; }
// Resolve a wanted look against the looks already taken in the room. Glow colour is unique per room (two players can
// never look the same); a taken glow falls back to the perceptually nearest free one. A missing preference gets the
// lowest free index, so default players still get distinct suits and glows.
function lookAssign(want, others) {
  const w = lookClean(want), usedG = new Set(), usedB = new Set(); for (const o of others || []) { usedG.add(o.g); usedB.add(o.b); }
  let g = w.g;
  if (g < 0 || usedG.has(g)) {
    let best = -1, bd = 1e9;
    for (let i = 0; i < PCOLORS.length; i++) { if (usedG.has(i)) continue; const d = g < 0 ? i : lookDist(PCOLORS[g], PCOLORS[i]); if (d < bd) { bd = d; best = i; } }
    g = best < 0 ? Math.max(0, w.g) : best;
  }
  let b = w.b; if (b < 0) { b = 0; while (usedB.has(b) && b < BODY_COLORS.length - 1) b++; }
  const v = w.v < 0 ? others ? others.length % HEAD_NAMES.length : 0 : w.v;
  return { b, g, v };
}
// input command bits (client intent)
// W2 = NEON RAIL (key 3), W3 = BAZOOKA (key 4), GREN = throw a STATIC GRENADE (key G), WN / WPV = next / previous owned weapon (mouse wheel)
const IB = { F: 1, B: 2, L: 4, R: 8, JUMP: 16, JHIT: 32, SHIT: 64, FIRE: 128, RL: 256, W0: 512, W1: 1024, WQ: 2048, USE: 4096, W2: 8192, GREN: 16384, WN: 32768, WPV: 65536, W3: 131072, W4: 262144 };
const IB_ALL = 524287;
// coin balance from the network
const coinClean = (v) => (Number.isFinite(+v) ? Math.max(0, Math.min(BALANCE.coins.max, Math.floor(+v))) : 0);
const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
