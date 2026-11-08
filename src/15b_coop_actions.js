// RUSH and world pings have independent inputs and cooldowns.
function coopActions(rdt) {
  if (S.mode !== "play") return;
  CR.pingCd -= rdt;
  if (CR.spec) return;
  if (kh("KeyV") && CR.ru[0] >= BALANCE.rush.max && !rushOn() && !CR.downed && !CR.dead) netSend({ t: "ru" });
  if (!kh("Mouse1") || CR.pingCd > 0) return;
  CR.pingCd = BALANCE.pingCooldown;
  camBasis(CB);
  const ey = P.cy + P.eyeCur, h = traceShot(P.x, ey, P.z, CB.fx, CB.fy, CB.fz, 90);
  const d = Math.max(0, h.t - 0.15);
  netSend({
    t: "pi",
    x: Math.round((P.x + CB.fx * d) * 100) / 100,
    y: Math.round((ey + CB.fy * d) * 100) / 100,
    z: Math.round((P.z + CB.fz * d) * 100) / 100,
    k: h.kind === 1 || h.kind === 2 ? 1 : 0,
  });
}
