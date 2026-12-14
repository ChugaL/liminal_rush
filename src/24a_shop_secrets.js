// Cosmetic shop curiosities. State belongs to this visit and this client, including in co-op.
// copy comes from LOC.secrets (getters: switching the language updates the hint mid-visit)
const SHOP_SECRETS = {
  bell: { get name() { return LOC.secrets.bell.name; }, get short() { return LOC.secrets.bell.short; }, get action() { return LOC.secrets.bell.action; }, get desc() { return LOC.secrets.bell.desc; },
    x: 28.425, y: 1.06, z: SHOP_ROOM.z0 + 1.625, hx: 0.16, hy: 0.15, hz: 0.16, cooldown: 0.65,
    get lines() { return LOC.secrets.bell.lines; }, col: [1, 0.8, 0.25] },
  crt: { get name() { return LOC.secrets.crt.name; }, get short() { return LOC.secrets.crt.short; }, get action() { return LOC.secrets.crt.action; }, get desc() { return LOC.secrets.crt.desc; },
    x: 29.6, y: 1.3, z: SHOP_ROOM.z0 + 1.45, hx: 0.38, hy: 0.3, hz: 0.3, cooldown: 0.8,
    get lines() { return LOC.secrets.crt.lines; }, col: [0.35, 0.8, 1] },
};
const SHOP_SECRET_STATE = { visit: null, uses: {}, last: {}, bellRun: 0 };
function shopSecretsReset() {
  const s = SHOP_SECRET_STATE;
  s.visit = S.L;
  s.uses = {}; s.last = {}; s.bellRun = 0;
}
function shopSecretScan(eye, limit) {
  const active = shopActive(); if (!active || shopLeft() <= 0) return null;
  const state = SHOP_SECRET_STATE;
  if (state.visit !== S.L) shopSecretsReset();
  const [ox, oy, oz, dx, dy, dz] = eye; let best = null, distance = limit;
  for (const [key, secret] of Object.entries(SHOP_SECRETS)) {
    const t = rayBox(ox, oy, oz, dx, dy, dz, secret.x - secret.hx, secret.y - secret.hy, secret.z - secret.hz,
      secret.x + secret.hx, secret.y + secret.hy, secret.z + secret.hz);
    if (t >= distance || rayLevel(S.L, ox, oy, oz, dx, dy, dz, t) < t - 0.06) continue;
    distance = t; best = { kind: "secret", key, x: secret.x, z: secret.z, distance: t };
  }
  return best;
}
function shopSecretUse(aim) {
  if (!shopCanAct() || S.hideVM || reviveNear()) return false;
  const current = useScan();
  if (!current || current.kind !== "secret" || current.key !== aim.key) return false;
  const secret = SHOP_SECRETS[aim.key], state = SHOP_SECRET_STATE, last = state.last[aim.key];
  if (last !== undefined && S.real - last < secret.cooldown) return false;
  const count = state.uses[aim.key] || 0;
  state.uses[aim.key] = count + 1;
  if (aim.key === "bell") state.bellRun = last !== undefined && S.real - last <= 2.5 ? state.bellRun + 1 : 1;
  state.last[aim.key] = S.real;
  const message = aim.key === "bell" && state.bellRun >= 3 ? LOC.secrets.bell.fourth : secret.lines[count % secret.lines.length];
  hudFeed(message, aim.key === "bell" ? PAL.yel : PAL.amb);
  if (aim.key === "bell") AUDIO.register(0.55, secret.x, secret.z); else AUDIO.ui("select");
  const col = aim.key === "crt" && count % 2 ? [0.9, 0.25, 0.6] : secret.col;
  addLight(secret.x, secret.y + 0.1, secret.z + 0.3, col[0], col[1], col[2], 1.8, 3, 0.45);
  for (let i = 0; i < 6; i++) spawnSpark(secret.x, secret.y + 0.15, secret.z + 0.32, rand(-0.5, 0.5), rand(0.3, 1), rand(0.1, 0.5), col, 0.3, 0.018);
  return true;
}
