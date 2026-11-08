// LEVEL SHOP items (run only). wFull: nothing more of `k` can be carried. wGive: one purchase; returns false at the cap.
// NEON RAIL: the first one comes with a full magazine + `add` reserve, every further one adds `add` reserve (up to `cap`).
function wFull(w, k) {
  const I = BALANCE.items[k]; if (!I || !w) return true;
  switch (k) { case "shotgun": return !!w.own[1] && w.sres >= I.cap; case "rail": return !!w.own[2] && (w.rres | 0) >= I.cap; case "bazooka": return !!w.own[3] && (w.rres3 | 0) >= I.cap; case "gren": return (w.gren | 0) >= I.cap; case "water": return (w.water | 0) >= I.cap;
    case "vest": return (w.armor || 0) >= I.cap - 0.5; case "take": return (w.take | 0) >= I.cap; } return true;
}
function wGive(w, k) {
  if (wFull(w, k)) return false; const I = BALANCE.items[k];
  switch (k) {
    case "shotgun": if (!w.own[1]) { w.own[1] = 1; w.mags[1] = I.mag; w.sres = I.add - I.mag; } else w.sres = Math.min(I.cap, w.sres + I.add); return true;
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
