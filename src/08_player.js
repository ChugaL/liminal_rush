// ===== input =====
const IN = { keys: new Set(), hit: new Set(), dx: 0, dy: 0, mouse: false, wheel: 0, locked: false };
const kd = (c) => IN.keys.has(c), kh = (c) => IN.hit.has(c);
function bindInput() {
  addEventListener("keydown", (e) => {
    if (!IN.keys.has(e.code)) IN.hit.add(e.code); IN.keys.add(e.code);
    if (S.mode === "play" && ["Space", "Tab", "ShiftLeft", "ControlLeft", "KeyQ", "Digit1", "Digit2", "Digit3", "KeyG", "KeyV", "KeyE"].includes(e.code)) e.preventDefault();
  });
  addEventListener("keyup", (e) => IN.keys.delete(e.code));
  addEventListener("blur", () => { IN.keys.clear(); IN.mouse = false; });
  addEventListener("mousemove", (e) => { if (IN.locked || window.__TEST) { IN.dx += e.movementX || 0; IN.dy += e.movementY || 0; } });
  addEventListener("mousedown", (e) => { if (S.mode === "play" && e.button === 0) IN.mouse = true; if (S.mode === "play" && e.button === 2) IN.hit.add("Mouse2"); if (S.mode === "play" && e.button === 1) { IN.hit.add("Mouse1"); e.preventDefault(); } });
  addEventListener("mouseup", (e) => { if (e.button === 0) IN.mouse = false; });
  addEventListener("contextmenu", (e) => e.preventDefault());
  addEventListener("wheel", (e) => { if (S.mode === "play") IN.wheel += Math.sign(e.deltaY); }, { passive: true });
}

// ===== player =====
const P = { x: 28, y: 0, z: 28, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: true, coyote: 0, jbuf: 0, slideT: 0, slideCd: 0, sbuf: 0, eyeCur: 1.62, cy: 0,
  hp: 100, regenT: 0, inv: 0, bob: 0, bobAmp: 0, land: 0, roll: 0, dead: false, speed: 0, airT: 0, lastStep: 0, swim: 0 };
const PR = 0.35, STEP = 0.45, _push = [0, 0];
function resetPlayer(x, z, yaw) { Object.assign(P, { x, y: 0, z, vx: 0, vy: 0, vz: 0, yaw: yaw || 0, pitch: 0, ground: true, slideT: 0, slideCd: 0, sbuf: 0, jbuf: 0, hp: 100, regenT: 0, inv: 1.5, dead: false, cy: 0, land: 0, roll: 0, eyeCur: 1.62 }); }
function cellH(L, cx, cz) { return cx < 0 || cz < 0 || cx >= L.N || cz >= L.N ? 99 : L.topH[cz * L.N + cx]; }
// push a circle (o.x,o.z) out of blocking cells (topH > y+step)
function pushOut(L, o, y, r, step) {
  let px = 0, pz = 0;
  for (let it = 0; it < 3; it++) {
    let any = false; const x0 = Math.floor(o.x - r), x1 = Math.floor(o.x + r), z0 = Math.floor(o.z - r), z1 = Math.floor(o.z + r);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      if (cellH(L, cx, cz) <= y + step) continue;
      const qx = clamp(o.x, cx, cx + 1), qz = clamp(o.z, cz, cz + 1), dx = o.x - qx, dz = o.z - qz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r - 1e-7) continue;
      let mx = 0, mz = 0;
      if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (r - d) / d; mx = dx * k; mz = dz * k; }
      else { const l = o.x - cx, rr = cx + 1 - o.x, b = o.z - cz, t = cz + 1 - o.z, m = Math.min(l, rr, b, t); if (m === l) mx = -(l + r); else if (m === rr) mx = rr + r; else if (m === b) mz = -(b + r); else mz = t + r; }
      o.x += mx; o.z += mz; px += mx; pz += mz; any = true;
    }
    if (!any) break;
  }
  _push[0] = px; _push[1] = pz; return px !== 0 || pz !== 0;
}
function groundH(L, x, z, r, y, step) {
  let g = 0; const x0 = Math.floor(x - r), x1 = Math.floor(x + r), z0 = Math.floor(z - r), z1 = Math.floor(z + r);
  for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
    const h = cellH(L, cx, cz); if (h <= g || h > y + step) continue;
    const qx = clamp(x, cx, cx + 1), qz = clamp(z, cz, cz + 1); if ((x - qx) * (x - qx) + (z - qz) * (z - qz) < r * r) g = h;
  }
  return g;
}
// after a zone swap: move a body out of solid geometry to the nearest free floor cell (shared client/server)
function relocateBody(L, p) {
  const n = L.N, cx = clamp(Math.floor(p.x), 0, n - 1), cz = clamp(Math.floor(p.z), 0, n - 1); let moved = false;
  if (L.hasCeil && p.y + 1.8 > L.ceilH) p.y = Math.max(0, L.ceilH - 1.8);
  if (L.ti !== 6 && p.y > 4) p.y = 0;
  if (!L.inner(cx, cz) || L.topH[cz * n + cx] > p.y + STEP) {
    let best = null;
    for (let r = 1; r < n && !best; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue; const x = cx + dx, z = cz + dz; if (!L.inner(x, z) || L.topH[z * n + x] !== 0) continue;
      const d = dx * dx + dz * dz; if (!best || d < best.d) best = { x, z, d };
    }
    if (best) { p.x = best.x + 0.5; p.z = best.z + 0.5; p.y = 0; moved = true; }
  }
  if (pushOut(L, p, p.y, PR, STEP)) moved = true;
  const gh = groundH(L, p.x, p.z, PR * 0.85, p.y + 1, 0); if (p.y < gh) p.y = gh;
  return moved;
}
function accelerate(p, wx, wz, wish, accel, dt, cap) {
  const cs = p.vx * wx + p.vz * wz; const add = (cap !== undefined ? Math.min(wish, cap) : wish) - cs; if (add <= 0) return;
  const a = Math.min(accel * wish * dt, add); p.vx += wx * a; p.vz += wz * a;
}
function playerInputBuffers() {
  if (kh("Space")) P.jbuf = 0.14;
  if (kh("ShiftLeft") || kh("ShiftRight") || kh("KeyC") || kh("ControlLeft")) P.sbuf = 0.22;
}
// ---- shared movement core (identical on client prediction, solo and authoritative server) ----
// p: body state; fi/si: forward/strafe intent (-1..1); mods: {spd, crawl}; fx: optional cosmetic callbacks
// boss body radius for player movement (solo, co-op prediction and the server use the same value)
const BOSS_R = 1.9;
function bossSolid(b) { return !!b && !b.gone && b.y < (b.state === "descend" ? 3.2 : 4); } // feet reach the eye height near the end of the descent
function moveCore(p, fi, si, jumpHeld, dt, L, mods, fx) {
  const under = L.ti === 6, crawl = !!(mods && mods.crawl), sm = mods && mods.spd ? mods.spd : 1;
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
  let wx = -sy * fi + cy * si, wz = -cy * fi - sy * si; const wl = Math.hypot(wx, wz); if (wl > 0) { wx /= wl; wz /= wl; }
  const maxS = crawl ? BALANCE.crawlSpeed : (under ? 0.85 : 1) * 8.6 * sm;
  p.coyote -= dt; p.jbuf -= dt; p.slideCd -= dt; p.sbuf -= dt;
  if (crawl) { p.jbuf = 0; p.sbuf = 0; p.slideT = 0; }
  let hs = Math.hypot(p.vx, p.vz);
  // slide
  if (p.sbuf > 0 && p.ground && p.slideCd <= 0 && p.slideT <= 0) {
    let dx = wx, dz = wz; if (wl === 0) { if (hs > 1) { dx = p.vx / hs; dz = p.vz / hs; } else { dx = -sy; dz = -cy; } }
    const sp = Math.max(hs + 2.5, 13.5 * (under ? 0.8 : 1)); p.vx = dx * sp; p.vz = dz * sp; p.slideT = 0.72; p.slideCd = 0.9; p.sbuf = 0;
    if (fx && fx.slide) fx.slide(p);
  }
  if (p.slideT > 0) p.slideT -= dt;
  const sliding = p.slideT > 0;
  // jump
  if (p.jbuf > 0 && (p.ground || p.coyote > 0)) {
    p.vy = (under ? 6.2 : 7.4) * (mods && mods.jump ? mods.jump : 1); p.ground = false; p.coyote = 0; p.jbuf = 0; p.y += 0.01;
    if (sliding) { p.slideT = 0; p.vx *= 1.06; p.vz *= 1.06; }
    if (fx && fx.jump) fx.jump(p, under);
  }
  hs = Math.hypot(p.vx, p.vz);
  if (p.ground) {
    const fr = sliding ? 0.75 : 9; if (hs > 1e-4) { const drop = Math.max(hs, sliding ? 0 : 3) * fr * dt, k = Math.max(0, hs - drop) / hs; p.vx *= k; p.vz *= k; }
    if (wl > 0) { if (!sliding) accelerate(p, wx, wz, maxS, 14, dt); else accelerate(p, wx, wz, maxS * 0.35, 5, dt); }
  } else {
    if (under) { const k = Math.max(0, 1 - 0.6 * dt); p.vx *= k; p.vz *= k; }
    if (wl > 0) accelerate(p, wx, wz, maxS, 10, dt, under ? 3.2 : 1.25);
  }
  hs = Math.hypot(p.vx, p.vz); if (hs > 22) { p.vx *= 22 / hs; p.vz *= 22 / hs; }
  // vertical
  p.vy -= L.gravity * dt;
  if (under) { if (jumpHeld && !p.ground && !crawl) { p.vy += 11 * dt; p.swim += dt; } p.vy *= 1 - 0.7 * dt; p.vy = clamp(p.vy, -7, 6); }
  // horizontal move with substeps
  const dist = hs * dt, n = Math.max(1, Math.ceil(dist / 0.2));
  for (let i = 0; i < n; i++) {
    p.x += (p.vx * dt) / n; p.z += (p.vz * dt) / n;
    if (pushOut(L, p, p.y, PR, p.ground ? STEP : 0.08)) {
      const pl = Math.hypot(_push[0], _push[1]); if (pl > 1e-6) { const nx = _push[0] / pl, nz = _push[1] / pl, vn = p.vx * nx + p.vz * nz; if (vn < 0) { p.vx -= nx * vn; p.vz -= nz * vn; } }
    }
  }
  // the landed boss is solid (mods.bx/bz): walking into it used to put the camera inside its bones
  if (mods && mods.bx !== undefined) { const dx = p.x - mods.bx, dz = p.z - mods.bz, d = Math.hypot(dx, dz);
    if (d < BOSS_R) { const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, vn = p.vx * nx + p.vz * nz; p.x = mods.bx + nx * BOSS_R; p.z = mods.bz + nz * BOSS_R; if (vn < 0) { p.vx -= nx * vn; p.vz -= nz * vn; } pushOut(L, p, p.y, PR, p.ground ? STEP : 0.08); } }
  const prevY = p.y; p.y += p.vy * dt;
  const gh = groundH(L, p.x, p.z, PR * 0.85, Math.max(prevY, p.y), p.ground ? STEP : 0.12);
  const wasG = p.ground;
  if (p.y <= gh) {
    if (!wasG && fx && fx.land) { const iv = -p.vy; if (iv > 6.5) fx.land(p, iv, gh); }
    p.y = gh; p.vy = 0; p.ground = true;
  } else if (wasG && p.vy <= 0 && p.y - gh < STEP) { p.y = gh; p.vy = 0; p.ground = true; }
  else p.ground = false;
  if (p.ground) { p.coyote = 0.1; p.airT = 0; } else p.airT += dt;
  if (L.hasCeil && p.y + 1.8 > L.ceilH) { p.y = L.ceilH - 1.8; if (p.vy > 0) p.vy = 0; }
  if (under && p.y > 9.2) { p.y = 9.2; if (p.vy > 0) p.vy = 0; }
  return sliding;
}
// cosmetic first-person state (camera smoothing, bob, footsteps) — client only
function playerVisuals(p, dt, si, sliding, L, eyeT) {
  if (p.ground && Math.abs(p.y - p.cy) < 0.6) p.cy += (p.y - p.cy) * Math.min(1, dt * 16); else p.cy = p.y;
  p.eyeCur += ((eyeT !== undefined ? eyeT : sliding ? 0.86 : 1.62) - p.eyeCur) * Math.min(1, dt * 14);
  p.roll += ((sliding ? 0.085 : -si * 0.014) - p.roll) * Math.min(1, dt * 9);
  p.land *= Math.exp(-dt * 7);
  p.speed = Math.hypot(p.vx, p.vz);
  if (p.ground && !sliding) {
    p.bob += p.speed * dt * 1.25; p.bobAmp += (Math.min(1, p.speed / 8) - p.bobAmp) * Math.min(1, dt * 8);
    const st = Math.floor(p.bob / Math.PI); if (st !== p.lastStep) { p.lastStep = st; if (p.speed > 2) AUDIO.foot(L.ti === 4); }
  } else p.bobAmp *= Math.exp(-dt * 6);
  if (L.ti === 6 && Math.random() < dt * 2.5) spawnBubbles(p.x, p.y + p.eyeCur - 0.1, p.z, 1);
}
const MOVEFX = {
  slide(p) { AUDIO.slide(); addTrauma(0.1); spawnDust(p.x, 0.05, p.z, 10); },
  jump(p, under) { AUDIO.thud(0.12, 170); if (under) spawnBubbles(p.x, p.y + 0.3, p.z, 6); },
  land(p, iv, gh) { p.land = Math.min(0.28, iv * 0.022); AUDIO.thud(Math.min(0.6, iv * 0.04), 80); addTrauma(Math.min(0.25, iv * 0.012)); spawnDust(p.x, gh + 0.05, p.z, 6); },
};
function updatePlayer(dt) {
  const L = S.L;
  const fi = (kd("KeyW") || kd("ArrowUp") ? 1 : 0) - (kd("KeyS") || kd("ArrowDown") ? 1 : 0), si = (kd("KeyD") || kd("ArrowRight") ? 1 : 0) - (kd("KeyA") || kd("ArrowLeft") ? 1 : 0);
  P.inv -= dt;
  const sliding = moveCore(P, fi, si, kd("Space"), dt, L, Object.assign({ spd: upMul(UPG, "spd"), jump: upMul(UPG, "jump") }, bossSolid(S.boss) ? { bx: S.boss.x, bz: S.boss.z } : {}), MOVEFX);
  playerVisuals(P, dt, si, sliding, L);
  // regen
  P.regenT -= dt; if (P.regenT <= 0 && P.hp < 100 && !P.dead) P.hp = Math.min(100, P.hp + 6 * upMul(UPG, "regen") * dt);
}
function damagePlayer(amount, sx, sz, cont) {
  if (P.dead || P.inv > 0 || S.god || S.mode !== "play") return;
  amount /= upMul(UPG, "resist"); // meta progression: -4% damage taken per level
  const raw = amount, a0 = WP.armor; amount = armorAbsorb(WP, amount); if (a0 > 0) itemFx(WP.armor > 0 ? "vh" : "vx", raw);
  P.hp -= amount; P.regenT = 4.5; S.hurt = Math.min(1, S.hurt + amount / 28);
  const fresh = !cont || S.time - (S.lastHurtFx || -9) > 0.22;
  if (fresh) { S.lastHurtFx = S.time; addTrauma(cont ? 0.1 : Math.min(0.45, 0.12 + amount / 60)); AUDIO.hurt(); if (sx !== undefined) S.hurtDirs.push({ x: sx, z: sz, t: 0.9 }); if (!cont) S.combo = Math.max(0, S.combo - 2); }
  const used = itemsAfterHit(WP, P); if (used === "take") P.inv = Math.max(P.inv, BALANCE.items.take.inv); if (used) itemFx(used);
  if (P.hp <= 0) { P.hp = 0; playerDie(); }
}

// ===== weapons =====
const WEAPONS = [
  { name: "PISTOL", rate: 0.1, mag: 18, reload: 1.0, dmg: 17, pellets: 1, spread: 0.008, heat: 0.0022, kb: 0.5, shake: 0.06, recoil: 0.55, light: 4.2, range: 8.5, tw: 0.022 },
  { name: "SHOTGUN", rate: 0.5, mag: 6, reload: 1.45, dmg: 13, pellets: 10, spread: 0.085, heat: 0, kb: 1.7, shake: 0.34, recoil: 1.0, light: 7.5, range: 12, tw: 0.026 },
  // NEON RAIL (LEVEL SHOP item, current run only): hold fire to charge for `charge` s, then one wide piercing beam (`fat` m
  // thicker than a bullet, hits up to `pierce` enemies on the line, headshot x headMul). BONE ARCHON blocks the beam and takes
  // only bossMul. Magazine `mag` charges + reserve w.rres (BALANCE.items.rail), normal reload; the rail is gone when both are empty.
  // v1.3: 210 dmg, 0.6 s charge, 0.9 s cooldown, thin ray (pierce 6), boss x0.6, no reload.
  { name: "NEON RAIL", rate: 0.55, mag: BALANCE.items.rail.mag, reload: 1.6, dmg: 250, pellets: 1, spread: 0, heat: 0, kb: 2.8, shake: 0.45, recoil: 1.35, light: 11, range: 16, tw: 0.05,
    charge: 0.42, rail: true, pierce: 10, fat: 0.3, headMul: 1.5, bossMul: 0.35 },
  // БАЗУКА (LEVEL SHOP item, current run only): 1 rocket loaded + reserve (BALANCE.items.bazooka), normal reload; gone when empty.
  { name: "BAZOOKA", rate: 0.8, mag: 1, reload: 2.1, dmg: 180, pellets: 1, spread: 0, heat: 0, kb: 3, shake: 0.4, recoil: 1.2, light: 8, range: 12, tw: 0.04,
    rocket: true, speed: 24, life: 4.5, radius: 4.5, bossMul: 0.6 },
];
// weapon state (solo WP, client prediction, server p.w): own = weapons in the inventory (pistol + shotgun always, rail / bazooka when
// bought), rres = rail reserve, gren = STATIC GRENADE charges, chg = rail charge 0..1, prev = previous weapon (Q),
// gn = grenades thrown (sequence). LEVEL SHOP items: water = МИНДАЛЬНАЯ ВОДА bottles, armor = БРОНЕЖИЛЕТ points, take = ВТОРОЙ ДУБЛЬ
function newWeapons() { return { cur: 1, next: -1, sw: 0, cd: 0, mags: [WEAPONS[0].mag, WEAPONS[1].mag, 0, 0], own: [1, 1, 0, 0], rel: 0, relDur: 0, heat: 0, shotHeat: 0, chg: 0, gren: 0, gcd: 0, prev: 0, gn: 0,
  rres: 0, rres3: 0, water: 0, armor: 0, take: 0 }; }
const WP = Object.assign(newWeapons(), { recoil: 0, swayX: 0, swayY: 0, lastShot: -9, flashes: [], shots: 0 });
function resetWeapons() { Object.assign(WP, newWeapons(), { recoil: 0, lastShot: -9, flashes: [] }); }
// LEVEL SHOP items (run only). wFull: nothing more of `k` can be carried. wGive: one purchase; returns false at the cap.
// NEON RAIL: the first one comes with a full magazine + `add` reserve, every further one adds `add` reserve (up to `cap`).
function wFull(w, k) {
  const I = BALANCE.items[k]; if (!I || !w) return true;
  switch (k) { case "rail": return !!w.own[2] && (w.rres | 0) >= I.cap; case "bazooka": return !!w.own[3] && (w.rres3 | 0) >= I.cap; case "gren": return (w.gren | 0) >= I.cap; case "water": return (w.water | 0) >= I.cap;
    case "vest": return (w.armor || 0) >= I.cap - 0.5; case "take": return (w.take | 0) >= I.cap; } return true;
}
function wGive(w, k) {
  if (wFull(w, k)) return false; const I = BALANCE.items[k];
  switch (k) {
    case "rail": if (!w.own[2]) { w.own[2] = 1; w.mags[2] = I.mag; w.rres = Math.min(I.cap, I.add); } else w.rres = Math.min(I.cap, (w.rres | 0) + I.add); return true;
    case "bazooka": if (!w.own[3]) { w.own[3] = 1; w.mags[3] = I.mag; w.rres3 = Math.min(I.cap, I.add); } else w.rres3 = Math.min(I.cap, (w.rres3 | 0) + I.more); return true;
    case "gren": w.gren = Math.min(I.cap, (w.gren | 0) + I.n); return true;
    case "water": w.water = Math.min(I.cap, (w.water | 0) + I.n); return true;
    case "vest": w.armor = Math.min(I.cap, (w.armor || 0) + I.n); return true;
    case "take": w.take = 1; return true;
  }
  return false;
}
function wGiveRail(w) { return wGive(w, "rail"); }
function wGiveGren(w) { return wGive(w, "gren"); }
// end of run (death / wipe / new run / lobby): temporary equipment is gone
function wClearItems(w) { w.own[2] = 0; w.mags[2] = 0; w.own[3] = 0; w.mags[3] = 0; w.rres = 0; w.rres3 = 0; w.chg = 0; w.gren = 0; w.gcd = 0; w.water = 0; w.armor = 0; w.take = 0;
  if (w.cur === 2 || w.cur === 3) { w.cur = 1; w.sw = 0; w.rel = 0; } if (w.next === 2 || w.next === 3) w.next = -1; if (w.prev === 2 || w.prev === 3) w.prev = 0; }
// БРОНЕЖИЛЕТ (solo + server): the vest takes `absorb` of every hit until its points are gone; returns the damage left for HP
function armorAbsorb(w, amount) {
  if (!w || !(w.armor > 0) || !(amount > 0)) return amount; const a = Math.min(w.armor, amount * BALANCE.items.vest.absorb);
  w.armor = w.armor - a < 0.05 ? 0 : w.armor - a; return amount - a;
}
// after a hit lowered o.hp (solo P / server player): ВТОРОЙ ДУБЛЬ turns a lethal hit (or DOWNED) into `hp` HP + `inv` s
// invulnerability, МИНДАЛЬНАЯ ВОДА is drunk automatically below `at` HP. Returns "take" / "water" / "".
function itemsAfterHit(w, o) {
  const I = BALANCE.items; if (!w) return "";
  if (o.hp <= 0 && w.take > 0) { w.take = 0; o.hp = I.take.hp; return "take"; }
  if (o.hp > 0 && o.hp < I.water.at && w.water > 0) { w.water--; o.hp = Math.min(100, o.hp + I.water.heal); return "water"; }
  return "";
}
// ---- shared weapon state machine (solo, client prediction and server use the same rules) ----
function wSwitch(w, i) { if (!w.own[i]) return; if (i === w.cur && w.next < 0) return; if (w.next === i) return; w.next = i; w.rel = 0; w.chg = 0; }
function wReload(w, fx) { const d = WEAPONS[w.cur]; if (w.rel > 0 || w.mags[w.cur] >= d.mag || w.next >= 0 || (d.rail && !(w.rres > 0)) || (d.rocket && !(w.rres3 > 0))) return; w.rel = w.relDur = d.reload; w.chg = 0; if (fx && fx.reload) fx.reload(w.cur, d.reload); }
// b: IB bits for this step. returns index of the weapon that fired, or -1. A thrown grenade bumps w.gn and calls fx.gren(w).
function wpnStep(w, b, dt, rateMul, canFire, fx) {
  const chg0 = w.chg;
  if (b & IB.W0) wSwitch(w, 0); if (b & IB.W1) wSwitch(w, 1); if (b & IB.W2) wSwitch(w, 2); if (b & IB.W3) wSwitch(w, 3);
  if (b & (IB.WQ | IB.WN | IB.WPV)) { const tg = w.next >= 0 ? w.next : w.cur;
    if (b & IB.WQ) { const bk = w.next >= 0 ? w.cur : w.prev; wSwitch(w, bk !== tg && w.own[bk] ? bk : tg === 0 ? 1 : 0); } // Q: last weapon, else pistol <-> shotgun
    else { const st = b & IB.WN ? 1 : -1; let i = tg; for (let k = 0; k < 4; k++) { i = (i + st + 4) % 4; if (w.own[i]) break; } wSwitch(w, i); } } // wheel: next / previous owned
  if (b & IB.RL) wReload(w, fx);
  w.cd -= dt; w.heat = Math.max(0, w.heat - dt * 0.06); w.gcd = Math.max(0, w.gcd - dt);
  if (w.next >= 0) { w.sw += dt / 0.15; if (w.sw >= 1) { w.sw = 1; if (w.next !== w.cur) w.prev = w.cur; w.cur = w.next; w.next = -1; if (fx && fx.swap) fx.swap(); w.cd = Math.max(w.cd, 0.05); } }
  else if (w.sw > 0) w.sw = Math.max(0, w.sw - dt / 0.15);
  if (w.rel > 0) { w.rel -= dt; if (w.rel <= 0) { w.rel = 0; const dm = WEAPONS[w.cur];
    if (dm.rail) { const n = Math.max(0, Math.min(dm.mag - w.mags[2], w.rres | 0)); w.mags[2] += n; w.rres -= n; } else if (dm.rocket) { const n = Math.max(0, Math.min(dm.mag - w.mags[3], w.rres3 | 0)); w.mags[3] += n; w.rres3 -= n; } else w.mags[w.cur] = dm.mag; } }
  const d = WEAPONS[w.cur]; let fired = -1;
  const ready = canFire && w.cd <= 0 && w.rel <= 0 && w.next < 0 && w.sw < 0.3;
  if (d.rail) { // hold to charge, the beam leaves automatically at full charge; releasing early cancels
    if ((b & IB.FIRE) && ready && w.mags[2] > 0) {
      w.chg += dt / d.charge;
      if (w.chg >= 1) {
        w.chg = 0; w.mags[2]--; w.cd = d.rate / (rateMul || 1); w.shotHeat = 0; fired = 2;
        if (fx && fx.fire) fx.fire(w, 2);
        if (w.mags[2] <= 0 && !(w.rres > 0)) { w.own[2] = 0; w.next = w.own[w.prev] && w.prev !== 2 ? w.prev : 1; w.rel = 0; if (fx && fx.railOut) fx.railOut(); } // out of rail ammo: the rail is gone
      }
    } else { if ((b & IB.FIRE) && ready && w.mags[2] <= 0) { if (fx && fx.empty) fx.empty(); w.cd = 0.3; wReload(w, fx); } w.chg = 0; }
  } else if ((b & IB.FIRE) && ready) {
    if (w.mags[w.cur] <= 0) { if (fx && fx.empty) fx.empty(); w.cd = 0.3; wReload(w, fx); }
    else {
      w.mags[w.cur]--; w.cd = d.rate / (rateMul || 1); w.shotHeat = w.heat; fired = w.cur;
      w.heat = Math.min(0.03, w.heat + d.heat); if (w.mags[w.cur] === 0) w.cd = Math.max(w.cd, 0.12);
      if (fx && fx.fire) fx.fire(w, fired);
      if (d.rocket && w.mags[3] <= 0 && !(w.rres3 > 0)) { w.own[3] = 0; w.next = w.own[w.prev] && w.prev !== 3 ? w.prev : 1; w.rel = 0; if (fx && fx.rocketOut) fx.rocketOut(); } // last rocket: the launcher is gone
    }
  }
  if (w.mags[w.cur] <= 0 && w.rel <= 0 && w.next < 0 && w.cd <= 0 && (!d.rail || w.rres > 0) && (!d.rocket || w.rres3 > 0)) wReload(w, fx);
  if ((chg0 > 0) !== (w.chg > 0) && fx && fx.charge) fx.charge(w.chg > 0);
  // STATIC GRENADE: own key, works with any weapon (also while reloading / switching), not while DOWNED
  if ((b & IB.GREN) && w.gren > 0 && w.gcd <= 0 && canFire) { w.gren--; w.gcd = BALANCE.grenade.cooldown; w.gn = (w.gn + 1) | 0; if (fx && fx.gren) fx.gren(w); }
  return fired;
}
// BAZOOKA: swept flight and occluded splash are shared by solo and the authoritative server.
function rocketNew(x, y, z, yaw, pitch) {
  const w = WEAPONS[3], cp = Math.cos(pitch);
  return { x, y, z, vx: -Math.sin(yaw) * cp * w.speed, vy: Math.sin(pitch) * w.speed, vz: -Math.cos(yaw) * cp * w.speed, t: 0 };
}
function rocketStep(g, dt, L, enemies, boss, sharks) {
  const w = WEAPONS[3], speed = w.speed, len = speed * Math.min(dt, Math.max(0, w.life - g.t)), dx = g.vx / speed, dy = g.vy / speed, dz = g.vz / speed;
  let end = rayLevel(L, g.x, g.y, g.z, dx, dy, dz, len), hit = end < len;
  if (g.y <= 0 || cellH(L, Math.floor(g.x), Math.floor(g.z)) > g.y || (L.hasCeil && g.y >= L.ceilH)) { end = 0; hit = true; }
  for (const e of enemies || []) { if (e.dead) continue;
    const em = e.state === 0 ? smoothstep(0, 0.8, e.t) : 1, t = enemyRayT(e.kind, e.x, e.y, e.z, e.hx, e.hy, e.hz, em, g.x, g.y, g.z, dx, dy, dz, 0.08);
    if (t <= end) { end = t; hit = true; } }
  if (boss && !boss.gone) for (const s of boss.sph) { const t = raySphere(g.x, g.y, g.z, dx, dy, dz, s.x, s.y, s.z, s.r + 0.08); if (t <= end) { end = t; hit = true; } }
  for (const s of sharks || []) { if (s.dead) continue; const t = raySphere(g.x, g.y, g.z, dx, dy, dz, s.x, s.y, s.z, 0.88); if (t <= end) { end = t; hit = true; } }
  // keep the blast just outside the hit surface, so its visibility rays never start inside a wall
  const move = hit ? Math.max(0, end - 0.025) : end; g.x += dx * move; g.y += dy * move; g.z += dz * move; g.t += dt;
  return hit || g.t >= w.life;
}
function rocketDamage(L, g, x, y, z, r = 0) {
  const w = WEAPONS[3], dx = x - g.x, dy = y - g.y, dz = z - g.z, d = Math.hypot(dx, dy, dz), near = Math.max(0, d - r);
  if (near > w.radius || (near > 0.03 && rayLevel(L, g.x, g.y, g.z, dx / d, dy / d, dz / d, near) < near - 0.02)) return 0;
  return w.dmg * (1 - near / w.radius * 0.7);
}
// STATIC GRENADE flight (solo, co-op prediction and server): gravity (lighter in THE DEEP), bounces off floor, props, walls and
// ceiling, loses speed on every bounce. g: {x,y,z,vx,vy,vz,t}. Returns true when it bounced this step.
function grenNew(x, y, z, yaw, pitch) {
  const G = BALANCE.grenade, cp = Math.cos(pitch), fx = -Math.sin(yaw) * cp, fy = Math.sin(pitch), fz = -Math.cos(yaw) * cp;
  return { x: x + fx * 0.5, y: y + fy * 0.5 - 0.15, z: z + fz * 0.5, vx: fx * G.speed, vy: fy * G.speed + G.up, vz: fz * G.speed, t: 0, b: 0 };
}
function grenStep(g, dt, L) {
  const th = THEMES[L.ti], grav = th && th.gravity ? th.gravity : 18, n = Math.max(1, Math.ceil((Math.abs(g.vx) + Math.abs(g.vy) + Math.abs(g.vz)) * dt / 0.12)), h = dt / n, r = 0.09;
  let hit = false;
  for (let k = 0; k < n; k++) {
    g.vy -= grav * h; if (L.ti === 6) { const dr = Math.exp(-h * 1.2); g.vx *= dr; g.vz *= dr; g.vy *= dr; }
    let nx = g.x + g.vx * h; if (cellH(L, Math.floor(nx + Math.sign(g.vx) * r), Math.floor(g.z)) > g.y || !L.inb(Math.floor(nx), Math.floor(g.z))) { g.vx *= -0.45; nx = g.x; hit = true; }
    g.x = nx;
    let nz = g.z + g.vz * h; if (cellH(L, Math.floor(g.x), Math.floor(nz + Math.sign(g.vz) * r)) > g.y || !L.inb(Math.floor(g.x), Math.floor(nz))) { g.vz *= -0.45; nz = g.z; hit = true; }
    g.z = nz;
    const gh = Math.max(0, cellH(L, Math.floor(g.x), Math.floor(g.z))) + r;
    g.y += g.vy * h;
    if (g.y < gh) { g.y = gh; if (g.vy < -1) hit = true; g.vy = Math.abs(g.vy) * 0.38; g.vx *= 0.62; g.vz *= 0.62; if (g.vy < 0.6) g.vy = 0; }
    if (L.hasCeil && g.y > L.ceilH - r) { g.y = L.ceilH - r; g.vy = -Math.abs(g.vy) * 0.4; hit = true; }
  }
  g.t += dt; if (hit) g.b++; return hit;
}
// one fixed network step: movement + weapon + shotgun self-knockback (client prediction == server)
function netStep(p, w, b, dt, L, mods, fx) {
  if (b & IB.JHIT) p.jbuf = 0.14; if (b & IB.SHIT) p.sbuf = 0.22;
  const fi = (b & IB.F ? 1 : 0) - (b & IB.B ? 1 : 0), si = (b & IB.R ? 1 : 0) - (b & IB.L ? 1 : 0);
  const sliding = moveCore(p, fi, si, !!(b & IB.JUMP), dt, L, mods, fx);
  const fired = wpnStep(w, b, dt, mods.rate, !mods.crawl && mods.canFire, fx);
  if (fired === 1) { const cp = Math.cos(p.pitch), fxx = -Math.sin(p.yaw) * cp, fzz = -Math.cos(p.yaw) * cp; p.vx -= fxx * 1.2; p.vz -= fzz * 1.2; if (!p.ground && Math.sin(p.pitch) < -0.6) p.vy += 2.5; }
  p.sliding = sliding; return fired;
}
// deterministic pellet directions (seeded) — the server re-traces exactly the rays the client drew
// shotgun pattern: the pellets fill a cone of radius `sp` evenly (sunflower disc with jitter, random rotation per shot),
// so they never bunch up into one point and never leave big holes; a bit wider than tall. Pistol keeps its tiny jitter.
const _pxy = [0, 0];
function pelletXY(k, n, sp, r, rot, o) {
  const rad = sp * Math.sqrt((k + 0.2 + 0.6 * r()) / n), a = rot + k * 2.39996 + (r() - 0.5) * 0.7;
  o[0] = Math.cos(a) * rad; o[1] = Math.sin(a) * rad * 0.8; return o;
}
function pelletDirs(yaw, pitch, wi, heat, seed, out) {
  const w = WEAPONS[wi], r = mulberry32(seed), sp = w.spread + heat, n = w.pellets, rot = n > 1 ? r() * TAU : 0;
  const sy = Math.sin(yaw), cy = Math.cos(yaw), spp = Math.sin(pitch), cp = Math.cos(pitch);
  const fx = -sy * cp, fy = spp, fz = -cy * cp, rx = cy, rz = -sy, ux = sy * spp, uy = cp, uz = cy * spp;
  for (let k = 0; k < n; k++) {
    let gx, gy; if (n > 1) { pelletXY(k, n, sp, r, rot, _pxy); gx = _pxy[0]; gy = _pxy[1]; } else { gx = (r() + r() + r() - 1.5) * 0.8 * sp; gy = (r() + r() + r() - 1.5) * 0.8 * sp; }
    let dx = fx + rx * gx + ux * gy, dy = fy + uy * gy, dz = fz + rz * gx + uz * gy; const dl = Math.hypot(dx, dy, dz);
    out[k * 3] = dx / dl; out[k * 3 + 1] = dy / dl; out[k * 3 + 2] = dz / dl;
  }
  return w.pellets;
}
function shotSeed(pid, seq, salt) { return (Math.imul(pid + 1, 0x9e3779b1) ^ Math.imul(seq + 7, 0x85ebca6b) ^ (salt | 0)) | 0; }
function switchTo(i) { wSwitch(WP, i); }
function startReload() { wReload(WP, WFX); }
const WFX = { reload(cur, dur) { AUDIO.reload(cur, dur); }, swap() { AUDIO.swap(); }, empty() { AUDIO.empty(); }, fire(w, wi) { fireWeapon(WEAPONS[wi]); },
  charge(on) { railChargeSnd(on); }, gren(w) { grenThrowSP(); }, railOut() { hudFeed(LOC.used.railOut, "#5af2ff"); }, rocketOut() { hudFeed(LOC.used.bazookaOut, PAL.amb); } };
// rail charge hum (solo + co-op prediction): one looping voice while charging
let _railSnd = null;
function railChargeSnd(on) { if (_railSnd) { try { _railSnd.stop(); } catch (e) {} _railSnd = null; } if (on) _railSnd = AUDIO.railCharge(WEAPONS[2].charge); }
function camBasis(out) {
  const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw), sp = Math.sin(P.pitch), cp = Math.cos(P.pitch);
  out.fx = -sy * cp; out.fy = sp; out.fz = -cy * cp; out.rx = cy; out.ry = 0; out.rz = -sy; out.ux = sy * sp; out.uy = cp; out.uz = cy * sp; return out;
}
const CB = {}, _vm = m4.create(), _mz = [0, 0, 0];
function gaussR() { return (Math.random() + Math.random() + Math.random() - 1.5) * 0.8; }
function updateWeapons(dt) {
  let b = 0;
  b |= weaponKeys(); IN.wheel = 0;
  if (IN.mouse && !P.dead) b |= IB.FIRE;
  WP.recoil *= Math.exp(-dt * 11);
  wpnStep(WP, b, dt, upMul(UPG, "rate"), !P.dead, WFX);
  weaponVisuals(dt);
}
// 1 / 2 / 3 / 4 = pistol / shotgun / NEON RAIL / BAZOOKA, Q = last weapon, wheel = next / previous owned weapon, G = STATIC GRENADE, R = reload
function weaponKeys() {
  let b = 0; if (kh("Digit1")) b |= IB.W0; if (kh("Digit2")) b |= IB.W1; if (kh("Digit3")) b |= IB.W2; if (kh("Digit4")) b |= IB.W3; if (kh("KeyQ")) b |= IB.WQ;
  if (IN.wheel > 0) b |= IB.WN; else if (IN.wheel < 0) b |= IB.WPV; if (kh("KeyG")) b |= IB.GREN; if (kh("KeyR")) b |= IB.RL; return b;
}
function weaponVisuals(dt) {
  WP.swayX += (clamp(-IN.dx * 0.0009, -0.05, 0.05) - WP.swayX) * Math.min(1, dt * 10); WP.swayY += (clamp(-IN.dy * 0.0009, -0.04, 0.04) - WP.swayY) * Math.min(1, dt * 10);
  for (let i = WP.flashes.length - 1; i >= 0; i--) { WP.flashes[i].t -= dt; if (WP.flashes[i].t <= 0) WP.flashes.splice(i, 1); }
}
// view-model local matrix (camera space); recoil push-back / kick per weapon
const VM_RECOIL = [[0.045, 0.09], [0.09, 0.2], [0.11, 0.16], [0.12, 0.18]];
function vmMatrix(out) {
  const w = R.weapons[WP.cur], t = S.time; const bob = P.bobAmp, ph = P.bob;
  const rk = VM_RECOIL[WP.cur], ch = WP.cur === 2 ? WP.chg : 0, jit = ch > 0 ? (Math.random() - 0.5) * 0.004 * ch : 0;
  let ox = w.off[0] + Math.sin(ph) * 0.011 * bob + WP.swayX * 0.6 + jit, oy = w.off[1] - Math.abs(Math.cos(ph)) * 0.013 * bob + WP.swayY * 0.6 - P.land * 0.25 + Math.sin(t * 1.7) * 0.003 + jit, oz = w.off[2] + WP.recoil * rk[0] + ch * 0.025;
  let rx = WP.recoil * rk[1] - WP.sw * 0.9, rz = 0, ry = WP.swayX * 1.2;
  oy -= WP.sw * 0.25;
  if (WP.rel > 0) { const r = 1 - WP.rel / WP.relDur, k = Math.sin(Math.PI * clamp(r * 1.15, 0, 1)); rz += 0.55 * k; rx -= 0.25 * k; oy -= 0.07 * k; ox -= 0.03 * k;
    if (WP.cur === 1) oy += Math.abs(Math.sin(r * Math.PI * 8)) * 0.012 * k; }
  if (P.slideT > 0) { rz += 0.18; ox -= 0.02; }
  rz += -P.roll * 0.5;
  m4.fromTY(out, ox, oy, oz, ry); m4.rotX(out, rx); m4.rotZ(out, rz); return out;
}
function muzzleWorld(out) {
  const w = R.weapons[WP.cur]; vmMatrix(_vm); const m = w.muzzle;
  const lx = _vm[0] * m[0] + _vm[4] * m[1] + _vm[8] * m[2] + _vm[12], ly = _vm[1] * m[0] + _vm[5] * m[1] + _vm[9] * m[2] + _vm[13], lz = _vm[2] * m[0] + _vm[6] * m[1] + _vm[10] * m[2] + _vm[14];
  const c = R.camW; out[0] = c[0] * lx + c[4] * ly + c[8] * lz + c[12]; out[1] = c[1] * lx + c[5] * ly + c[9] * lz + c[13]; out[2] = c[2] * lx + c[6] * ly + c[10] * lz + c[14];
  out[3] = lx; out[4] = ly; out[5] = lz; return out;
}
const _mw = [0, 0, 0, 0, 0, 0];
function fireWeapon(w) {
  if (w.rail) { railFireSP(w); return; }
  if (w.rocket) { rocketFireSP(); return; }
  WP.lastShot = S.time; WP.shots++;
  camBasis(CB); muzzleWorld(_mw);
  const ex = P.x, ey = P.cy + P.eyeCur, ez = P.z; const pal = S.pal[0], dm = upMul(UPG, "dmg");
  let anyHit = false, anyKill = false; const n = w.pellets, pr = n > 1 ? mulberry32((Math.random() * 4294967296) | 0) : null, rot = pr ? pr() * TAU : 0;
  for (let k = 0; k < n; k++) {
    const sp = w.spread + WP.shotHeat; let gx, gy; if (pr) { pelletXY(k, n, sp, pr, rot, _pxy); gx = _pxy[0]; gy = _pxy[1]; } else { gx = gaussR() * sp; gy = gaussR() * sp; }
    let dx = CB.fx + CB.rx * gx + CB.ux * gy, dy = CB.fy + CB.ry * gx + CB.uy * gy, dz = CB.fz + CB.rz * gx + CB.uz * gy; const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
    const h = traceShot(ex, ey, ez, dx, dy, dz, 90);
    const hx = ex + dx * h.t, hy = ey + dy * h.t, hz = ez + dz * h.t;
    addTracer(_mw[0], _mw[1], _mw[2], hx, hy, hz, w.tw, k === 0 ? 1 : 0.7);
    if (h.kind === 1) { const r = hitEnemy(h.ent, w.dmg * dm * (h.head ? 2.2 : 1), dx, dz, w.kb, h.head, hx, hy, hz); anyHit = true; if (r) anyKill = true; }
    else if (h.kind === 2) { hitBoss(w.dmg * dm * (h.head ? 2.5 : 1), hx, hy, hz, h.head); anyHit = true; }
    else if (h.kind === 3) { hitFish(h.ent, w.dmg * dm, dx, dy, dz, hx, hy, hz); anyHit = true; }
    else if (h.t < 89) impactFX(hx, hy, hz, RAYHIT_SAVE.nx, RAYHIT_SAVE.ny, RAYHIT_SAVE.nz, k === 0 || Math.random() < 0.4);
  }
  if (anyHit) { S.hitT = 0.12; if (!anyKill) AUDIO.hit(false); }
  if (anyKill) S.killT = 0.18;
  WP.recoil = Math.min(1.6, WP.recoil + w.recoil);
  P.pitch = clamp(P.pitch + (WP.cur === 1 ? 0.018 : 0.006), -1.5, 1.5);
  addTrauma(w.shake);
  addLight(_mw[0] + CB.fx * 0.4, _mw[1] + CB.fy * 0.4, _mw[2] + CB.fz * 0.4, pal[0], pal[1], pal[2], w.light * rand(0.85, 1.15), w.range, 0.065, true);
  WP.flashes.push({ t: 0.05, max: 0.05, rot: Math.random() * TAU, s: (WP.cur === 1 ? 0.3 : 0.17) * rand(0.85, 1.2) });
  if (WP.cur === 1) { AUDIO.shotgun(); P.vx -= CB.fx * 1.2; P.vz -= CB.fz * 1.2; if (!P.ground && CB.fy < -0.6) P.vy += 2.5; } else AUDIO.pistol();
  for (let i = 0; i < (WP.cur === 1 ? 6 : 2); i++) spawnSpark(_mw[0], _mw[1], _mw[2], CB.fx * rand(3, 9) + rand(-1, 1), CB.fy * rand(3, 9) + rand(-0.5, 1.5), CB.fz * rand(3, 9) + rand(-1, 1), pal, 0.12, 0.02);
  S.shotsFired++;
}
