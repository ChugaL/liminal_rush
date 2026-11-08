// BAZOOKA: swept flight and occluded splash are shared by solo and the authoritative server.
function rocketNew(x, y, z, yaw, pitch) {
  const w = WEAPONS[3], cp = Math.cos(pitch);
  return { x, y, z, vx: -Math.sin(yaw) * cp * w.speed, vy: Math.sin(pitch) * w.speed, vz: -Math.cos(yaw) * cp * w.speed, t: 0 };
}
function rocketStep(g, dt, L, enemies, boss, sharks) {
  const w = WEAPONS[3], speed = w.speed, len = speed * Math.min(dt, Math.max(0, w.life - g.t)), dx = g.vx / speed, dy = g.vy / speed, dz = g.vz / speed;
  let end = rayLevel(L, g.x, g.y, g.z, dx, dy, dz, len), hit = end < len;
  g.target = null;
  if (g.y <= 0 || cellH(L, Math.floor(g.x), Math.floor(g.z)) > g.y || (L.hasCeil && g.y >= L.ceilH)) { end = 0; hit = true; }
  for (const e of enemies || []) { if (e.dead) continue;
    const em = e.state === 0 ? smoothstep(0, 0.8, e.t) : 1, t = enemyRayT(e.kind, e.x, e.y, e.z, e.hx, e.hy, e.hz, em, g.x, g.y, g.z, dx, dy, dz, 0.08);
    if (t <= end) { end = t; hit = true; g.target = e; } }
  if (boss && !boss.gone) for (const s of boss.sph) { const t = raySphere(g.x, g.y, g.z, dx, dy, dz, s.x, s.y, s.z, s.r + 0.08); if (t <= end) { end = t; hit = true; g.target = boss; } }
  for (const s of sharks || []) { if (s.dead) continue; const t = raySphere(g.x, g.y, g.z, dx, dy, dz, s.x, s.y, s.z, 0.88); if (t <= end) { end = t; hit = true; g.target = s; } }
  // keep the blast just outside the hit surface, so its visibility rays never start inside a wall
  const move = hit ? Math.max(0, end - 0.025) : end; g.x += dx * move; g.y += dy * move; g.z += dz * move; g.t += dt;
  return hit || g.t >= w.life;
}
function rocketDamage(L, g, x, y, z, r = 0, target = null) {
  if (target && g.target === target) return WEAPONS[3].dmg;
  const w = WEAPONS[3], dx = x - g.x, dy = y - g.y, dz = z - g.z, d = Math.hypot(dx, dy, dz), near = Math.max(0, d - r);
  if (near > w.radius || (near > 0.03 && rayLevel(L, g.x, g.y, g.z, dx / d, dy / d, dz / d, near) < near - 0.02)) return 0;
  return w.splashDmg * (1 - near / w.radius * 0.7);
}
