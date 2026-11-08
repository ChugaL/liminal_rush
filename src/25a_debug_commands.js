// Existing developer commands use the same menu lifecycle and paged layout.
const DEBUG_RUN_ONLY = new Set(["hold", "release", "clear", "kill", "spawn", "skip", "wave", "boss", "bosshp", "cycle", "shop", "shopend", "tape", "tapeforce", "coins", "kit", "hurt", "down", "downall", "bleed", "results", "rush", "level0", "level6", "level7"]);

function debugLegacyCanAct(key) {
  if (!debugAvailable() || P.dead || ((NET.on || NET.run) && !NET.run)) return false;
  return !DEBUG_RUN_ONLY.has(key) || debugCanAct();
}

// Each entry defines its multiplayer packet and equivalent solo operation once.
const DEBUG_COMMANDS = [
  ["godOn", "GOD ON", "god", { on: true }, () => { S.god = true; }],
  ["godOff", "GOD OFF", "god", { on: false }, () => { S.god = false; }],
  ["godAllOn", "GOD ALL ON", "godall", { on: true }, () => { S.god = true; }],
  ["godAllOff", "GOD ALL OFF", "godall", { on: false }, () => { S.god = false; }],
  ["spawnOn", "SPAWN ON", "nospawn", { on: false }, () => { S.noSpawn = false; }],
  ["spawnOff", "SPAWN OFF", "nospawn", { on: true }, () => { S.noSpawn = true; }],
  ["hold", "HOLD SCENE", "hold", { on: true }, () => G.hold(true)],
  ["release", "RELEASE SCENE", "hold", { on: false }, () => G.hold(false)],
  ["clear", "CLEAR ENEMIES", "killall", {}, () => { EN.length = 0; }],
  ["kill", "KILL ALL", "killall", {}, () => { for (const enemy of EN.slice()) killEnemy(enemy, 0, 0, false); }],
  ["spawn", "SPAWN 3", "spawn", { n: 3, d: 6 }, () => G.spawn(3)],
  ["skip", "NEXT ZONE", "skip", {}, () => { if (S.cyc) { S.cyc.next = bar() + 1; doShift(); } }],
  ["wave", "WAVE NOW", "wave", {}, () => G.wave()],
  ["boss", "BOSS NOW", "boss", {}, () => G.boss()],
  ["bosshp", "BOSS HP 50%", "bosshp", { f: 0.5 }, () => {
    if (S.boss) S.boss.hp = Math.max(1, S.boss.max * 0.5); else toast("NO BOSS", PAL.amb);
  }],
  ["cycle", "RESET CYCLE", "cycle", {}, () => { if (S.cyc) { S.cyc.count = 0; S.cyc.waveAt = 90; S.cyc.bossAt = 99; } }],
  ["shop", "SHOP NOW", "shop", { now: 1 }, () => G.shop.force(true)],
  ["shopend", "END SHOP", "shopend", {}, () => G.shop.exit()],
  ["tape", "SPAWN TAPE", "tape", { d: 4 }, () => G.tape.spawn(4)],
  ["tapeforce", "FORCE TAPE", "tapeforce", { on: true }, () => G.tape.force(true)],
  ["coins", "+100 COINS", "coins", { d: 100 }, () => G.coins.set((S.coins | 0) + 100)],
  ["kit", "FULL KIT", "items", null, () => { for (const item of DEBUG_KIT) G.give(item); }],
  ["hurt", "HURT 10", "hurt", { a: 10 }, () => G.hurt(10)],
  ["down", "DOWN PLAYER", "down", {}, () => G.hurt(999)],
  ["downall", "DOWN ALL", "downall", {}, () => G.hurt(999)],
  ["bleed", "FAST BLEED", "bleed", { t: 0.2 }, () => toast("CO-OP ONLY", PAL.amb)],
  ["results", "RESULTS NOW", "results", {}, () => toast("CO-OP ONLY", PAL.amb)],
  ["rush", "RUSH", "rush", {}, () => toast("CO-OP ONLY", PAL.amb)],
  ["aim", "AIM ENEMY", null, {}, () => G.net.aim()],
  ["yaw", "FREE YAW", null, {}, () => G.net.freeYaw()],
  ["level0", "LEVEL 0", "zone", { ti: 0 }, () => G.setLevel(0)],
  ["level6", "LEVEL 6", "zone", { ti: 6 }, () => G.setLevel(6)],
  ["level7", "LEVEL 7", "zone", { ti: 7 }, () => G.setLevel(7)],
  ["info", "SHOW INFO", null, {}, () => toast((NET.run ? "COOP" : "SOLO") + "  ZONE " + S.ti + "  EN " + EN.length + "  FPS " + S.fps, PAL.grnL)],
];
const DEBUG_KIT = ["shotgun", "rail", "gren", "vest", "water", "take"];

function debugLegacyAction(key) {
  const command = DEBUG_COMMANDS.find(([id]) => id === key);
  if (!command || !debugLegacyCanAct(key)) return false;
  const [, , cmd, args, solo] = command;
  if (!NET.run || !cmd) { solo(); return true; }
  if (key === "kit") {
    for (const item of DEBUG_KIT) netSend({ t: "dbg", cmd: "items", k: item });
  } else netSend({ ...args, t: "dbg", cmd });
  return true;
}

// Keep the twelve original quick actions first for predictable keyboard access.
DEBUG_ACTIONS.push(...DEBUG_COMMANDS.map(([id, label]) => [
  "legacy_" + id, label, null, {}, () => debugLegacyAction(id), () => debugLegacyCanAct(id),
]));
