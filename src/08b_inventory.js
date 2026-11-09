// LEVEL SHOP items (run only). wFull: nothing more of `k` can be carried. wGive: one purchase; returns false at the cap.
// NEON RAIL: the first one comes with a full magazine + `add` reserve, every further one adds `add` reserve (up to `cap`).
function wFull(w, k) {
  const I = BALANCE.items[k]; if (!I || !w) return true;
  switch (k) { case "shotgun": return !!w.own[1] && w.sres >= I.cap; case "rail": return !!w.own[2] && (w.rres | 0) >= I.cap; case "bazooka": return !!w.own[3] && (w.rres3 | 0) >= I.cap; case "ak": return !!w.own[4] && (w.ares | 0) >= I.cap; case "gren": return (w.gren | 0) >= I.cap; case "water": return (w.water | 0) >= I.cap;
    case "vest": return (w.armor || 0) >= I.cap - 0.5; case "take": return (w.take | 0) >= I.cap; case "soda": return (w.soda | 0) > 0 && (w.sodaZ | 0) > 0; case "token": return (w.tokV | 0) >= I.cap; } return true;
}
function wGive(w, k, sy) { // sy: syrup index of this shop visit (soda only)
  if (wFull(w, k)) return false; const I = BALANCE.items[k];
  switch (k) {
    case "shotgun": if (!w.own[1]) { w.own[1] = 1; w.mags[1] = I.mag; w.sres = I.add - I.mag; } else w.sres = Math.min(I.cap, w.sres + I.add); return true;
    case "rail": if (!w.own[2]) { w.own[2] = 1; w.mags[2] = I.mag; w.rres = Math.min(I.cap, I.add); } else w.rres = Math.min(I.cap, (w.rres | 0) + I.add); return true;
    case "bazooka": if (!w.own[3]) { w.own[3] = 1; w.mags[3] = I.mag; w.rres3 = Math.min(I.cap, I.add); } else w.rres3 = Math.min(I.cap, (w.rres3 | 0) + I.more); return true;
    case "ak": if (!w.own[4]) { w.own[4] = 1; w.mags[4] = I.mag; w.ares = Math.min(I.cap, I.add - I.mag); } else w.ares = Math.min(I.cap, (w.ares | 0) + I.more); return true;
    case "gren": w.gren = Math.min(I.cap, (w.gren | 0) + I.n); return true;
    case "water": w.water = Math.min(I.cap, (w.water | 0) + I.n); return true;
    case "vest": w.armor = Math.min(I.cap, (w.armor || 0) + I.n); return true;
    case "take": w.take = 1; return true;
    case "token": w.tokV = (w.tokV | 0) + 1; return true; // only the per-visit counter: the token itself goes to the permanent store of the buyer (client)
    case "soda": if (!(Number.isInteger(sy) && sy >= 0 && sy < I.syrups.length)) return false; w.soda = sy + 1; w.sodaZ = I.zones; return true;
  }
  return false;
}
// АВТОМАТ ГАЗВОДЫ: pseudo slot after the counters ({t:"buy", s: SODA_SLOT}); w.soda = syrup index + 1 (0 = none), w.sodaZ = zones left
const SODA_SLOT = BALANCE.shopSlots.length;
function shopSlotKey(slot) { return slot === SODA_SLOT ? "soda" : BALANCE.shopSlots[slot]; }
function sodaMul(w, k) { if (!w || !((w.soda | 0) > 0) || !((w.sodaZ | 0) > 0)) return 1; const s = BALANCE.items.soda.syrups[(w.soda | 0) - 1]; return s && s[0] === k ? s[1] : 1; }
// one survived zone (same rule as the zone coins): true when the glass has just worn off
function sodaZone(w) { if (!w || !((w.soda | 0) > 0)) return false; w.sodaZ = Math.max(0, (w.sodaZ | 0) - 1); if (w.sodaZ > 0) return false; w.soda = 0; return true; }
// УЦЕНКА: the marked-down counter `ds` of this visit sells for BALANCE.shop.sale less (whole coins); the machine is never marked down
function shopPrice(k, ds) { const I = BALANCE.items[k]; if (!I) return 0; return Number.isInteger(ds) && ds >= 0 && BALANCE.shopSlots[ds] === k ? Math.round(I.price * (1 - BALANCE.shop.sale)) : I.price; }
// per-visit offer: a random index in [0, n) that differs from the previous visit's (r in [0, 1))
function offerPick(prev, n, r) { if (n <= 1) return 0; if (!(Number.isInteger(prev) && prev >= 0 && prev < n)) return Math.min(n - 1, Math.floor(r * n));
  return (prev + 1 + Math.min(n - 2, Math.floor(r * (n - 1)))) % n; }
function wGiveRail(w) { return wGive(w, "rail"); }
function wGiveGren(w) { return wGive(w, "gren"); }
