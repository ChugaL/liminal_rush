// prints the co-op scaling table for 1..5 players straight from the shared BALANCE config
import { createRequire } from "module"; const require = createRequire(import.meta.url); const G = require("../server/shared.js");
const B = G.BALANCE, ok = (c, m) => console.log((c ? "PASS " : "FAIL ") + m);
const baseEnemyHp = G.KINDS.map((k) => k.hp), baseCount = 6;
console.log("players | enemy HP x | enemy count + | enemy dmg x | boss HP x | boss HP (loop1) | spawn rate x | extra summons | e.g. crawler HP");
for (let p = 1; p <= 5; p++) {
  const s = G.coopScale(p);
  console.log(`   ${p}    |   ${s.hp.toFixed(2)}     |      +${s.count}       |    ${s.dmg.toFixed(2)}     |   ${s.boss.toFixed(2)}    |     ${Math.round(B.baseBossHealth * s.boss)}       |     ${s.spawn.toFixed(2)}     |      +${s.summon}       |  ${Math.round(baseEnemyHp[0] * s.hp)}`);
  const k = p - 1, k1 = Math.min(k, 1), k2 = Math.max(0, k - 1);
  ok(Math.abs(s.hp - (1 + 0.45 * k1 + 0.36 * k2)) < 1e-9 && s.count === Math.floor(0.75 * k) && Math.abs(s.dmg - (1 + 0.15 * k1 + 0.11 * k2)) < 1e-9 && Math.abs(s.boss - (1 + 0.6 * k)) < 1e-9, "formulas match spec for " + p + " player(s)");
  // v1.3: 3-5 players are cheaper than the old linear v1.2 scaling (HP 1+0.45k, dmg 1+0.15k, boss 4000*(1+0.65k)), 1-2 players unchanged
  if (p >= 3) ok(s.hp < 1 + 0.45 * k && s.dmg < 1 + 0.15 * k && B.baseBossHealth * s.boss < 4000 * (1 + 0.65 * k), p + " players: enemy HP/dmg and boss HP below v1.2");
}
console.log("RUSH: max " + B.rush.max + ", duration " + B.rush.duration + "s, fire x" + B.rush.fireRate + ", move x" + B.rush.moveSpeed + ", enemies x" + B.rush.enemySpeed);
console.log("DOWNED: bleed " + B.bleedOut + "s, revive hold " + B.reviveHold + "s, revive HP " + B.reviveHp * 100 + "%, invuln " + B.reviveInvuln + "s");
