// Shared debug policy: hold automatic scene changes without stopping combat.
function sceneHold(state, on) {
  const c = state.cyc;
  if (!c) return false;
  sceneHoldStep(state);
  if (on) {
    if (!c.hold) c.hold = { step: state.steps, last: state.steps, shop: state.shop, next: c.next, waveAt: c.waveAt, bossAt: c.bossAt };
    c.next = c.waveAt = c.bossAt = 1e9;
  } else if (c.hold) {
    const saved = c.hold, elapsed = state.steps - saved.step;
    c.next = saved.next + elapsed / 16;
    c.waveAt = saved.waveAt; c.bossAt = saved.bossAt;
    delete c.hold;
  }
  return true;
}

function sceneHoldStep(state) {
  const held = state.cyc && state.cyc.hold;
  if (!held) return;
  if (state.shop) {
    const previous = held.shop === state.shop ? held.last : state.steps;
    const elapsed = Math.max(0, state.steps - previous);
    state.shop.at += elapsed; state.shop.end += elapsed;
    held.shop = state.shop;
  }
  held.last = state.steps;
}
