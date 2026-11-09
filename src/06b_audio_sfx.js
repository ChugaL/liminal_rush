// ===== WebAudio sound effects (AudioEngine = AudioBase from 06_audio.js + sfx)
class AudioEngine extends AudioBase {
  // ---- sfx routing
  listener(x, z, rx, rz) { this.lx = x; this.lz = z; this.rx = rx; this.rz = rz; }
  out(vol, x, z, rev = 0.2) {
    const t = this.ctx.currentTime; let pan = 0;
    if (x !== undefined) { const dx = x - this.lx, dz = z - this.lz, d = Math.hypot(dx, dz); pan = clamp((dx * this.rx + dz * this.rz) / Math.max(d, 1), -1, 1) * 0.75; vol = vol / (1 + d * 0.13); }
    const g = this.gain(vol, t); const p = this.ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(this.sfx); if (rev) { const r = this.gain(rev, t); g.connect(r).connect(this.rv); } return g;
  }
  ok() { return this.ctx && this.ctx.state === "running"; }
  shotgun() { if (!this.ok()) return; const t = this.now, o = this.out(1.0, undefined, undefined, 0.35);
    const n = this.noise(t, 0.45), lp = this.filt("lowpass", 5000, 0.8, t), g = this.gain(1.1, t); lp.frequency.exponentialRampToValueAtTime(400, t + 0.35); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42); n.connect(lp).connect(this.shaper()).connect(g).connect(o);
    const s = this.osc("sine", 120, t), g2 = this.gain(1.2, t); s.frequency.exponentialRampToValueAtTime(36, t + 0.22); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.3); s.connect(g2).connect(o); s.start(t); s.stop(t + 0.32);
    this.click(t + 0.27, 2300, 0.5); this.click(t + 0.36, 1500, 0.6); }
  // АВТОМАТ: dry mid crack + short low thump (no waveshaper: it fires 12 times a second); x/z/v for remote shots
  rifle(x, z, v = 0.5) { if (!this.ok()) return; const t = this.now, o = this.out(v, x, z, 0.26);
    const n = this.noise(t, 0.08), bp = this.filt("bandpass", 1700, 0.9, t), g = this.gain(0.8, t); bp.frequency.exponentialRampToValueAtTime(650, t + 0.07); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08); n.connect(bp).connect(g).connect(o);
    const s = this.osc("sine", 135, t), g2 = this.gain(0.85, t); s.frequency.exponentialRampToValueAtTime(46, t + 0.08); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.1); s.connect(g2).connect(o); s.start(t); s.stop(t + 0.11);
    const q = this.osc("square", 820, t), g3 = this.gain(0.16, t); q.frequency.exponentialRampToValueAtTime(170, t + 0.045); g3.gain.exponentialRampToValueAtTime(0.001, t + 0.05); q.connect(g3).connect(o); q.start(t); q.stop(t + 0.06); }
  pistol() { if (!this.ok()) return; const t = this.now, o = this.out(0.55, undefined, undefined, 0.22);
    const q = this.osc("square", 1700, t), g = this.gain(0.3, t); q.frequency.exponentialRampToValueAtTime(260, t + 0.09); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1); q.connect(g).connect(o); q.start(t); q.stop(t + 0.11);
    const n = this.noise(t, 0.06), bp = this.filt("bandpass", 2600, 0.8, t), g2 = this.gain(0.6, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.06); n.connect(bp).connect(g2).connect(o);
    const s = this.osc("sine", 170, t), g3 = this.gain(0.8, t); s.frequency.exponentialRampToValueAtTime(55, t + 0.08); g3.gain.exponentialRampToValueAtTime(0.001, t + 0.1); s.connect(g3).connect(o); s.start(t); s.stop(t + 0.12); }
  click(t, f, v) { if (!this.ok()) return; t = t || this.now; const o = this.out(v, undefined, undefined, 0.15); const n = this.noise(t, 0.05), bp = this.filt("bandpass", f, 9, t), g = this.gain(0, t); this.env(g, t, 0.001, 1.2, 0.05); n.connect(bp).connect(g).connect(o);
    const r = this.osc("sine", f * 1.73, t), g2 = this.gain(0, t); this.env(g2, t, 0.001, 0.18, 0.09); r.connect(g2).connect(o); r.start(t); r.stop(t + 0.12); }
  reload(kind, dur) { if (!this.ok()) return; const t = this.now;
    if (kind === 2) { // NEON RAIL: cell eject hiss, new cell slides in, capacitor whine up, lock
      const n = this.noise(t + 0.05, 0.25), hp = this.filt("highpass", 2500, 0.7, t), gn = this.gain(0, t + 0.05), o = this.out(0.35); this.env(gn, t + 0.05, 0.01, 0.35, 0.22); n.connect(hp).connect(gn).connect(o);
      this.click(t + 0.32, 700, 0.6); this.click(t + dur * 0.5, 1400, 0.6);
      const w = this.osc("sine", 300, t + dur * 0.55), gw = this.gain(0, t + dur * 0.55); w.frequency.exponentialRampToValueAtTime(2400, t + dur - 0.08); this.env(gw, t + dur * 0.55, 0.05, 0.08, dur * 0.4); w.connect(gw).connect(o); w.start(t + dur * 0.55); w.stop(t + dur);
      this.click(t + dur - 0.06, 2600, 0.7); return; }
    if (kind === 1) { const n = 4; for (let i = 0; i < n; i++) this.click(t + 0.12 + i * (dur - 0.45) / n, 3100 - i * 120, 0.45); this.click(t + dur - 0.25, 2200, 0.7); this.click(t + dur - 0.13, 1500, 0.8); }
    else { this.click(t + 0.05, 1200, 0.5); this.click(t + dur * 0.55, 900, 0.7); this.click(t + dur - 0.12, 2400, 0.55); this.click(t + dur - 0.05, 1700, 0.5); } }
  rocketFire(x, z) { this.note("rocket"); if (!this.ok()) return; const t = this.now, o = this.out(0.8, x, z, 0.35);
    const n = this.noise(t, 0.55), bp = this.filt("bandpass", 450, 0.7, t), g = this.gain(0.0001, t); bp.frequency.exponentialRampToValueAtTime(2200, t + 0.12); bp.frequency.exponentialRampToValueAtTime(180, t + 0.5); this.env(g, t, 0.008, 1, 0.5); n.connect(bp).connect(this.shaper()).connect(g).connect(o);
    const s = this.osc("sine", 110, t), gs = this.gain(0.9, t); s.frequency.exponentialRampToValueAtTime(35, t + 0.25); gs.gain.exponentialRampToValueAtTime(0.001, t + 0.3); s.connect(gs).connect(o); s.start(t); s.stop(t + 0.32); }
  empty() { this.click(this.now, 3500, 0.3); }
  swap() { this.click(this.now, 1400, 0.35); this.click(this.now + 0.08, 900, 0.35); }
  hit(kill) { if (!this.ok()) return; const t = this.now, o = this.out(kill ? 0.25 : 0.14); const s = this.osc("sine", kill ? 1300 : 2000, t), g = this.gain(0, t); this.env(g, t, 0.001, 1, kill ? 0.12 : 0.04); s.connect(g).connect(o); s.start(t); s.stop(t + 0.15); }
  shatter(x, z, weapon) { if (!this.ok()) return; const t = this.now, o = this.out(weapon ? 0.8 : 0.9, x, z, 0.3);
    if (weapon) {
      for (let i = 0; i < 7; i++) { const tt = t + i * 0.055, s = this.osc("square", i % 2 ? 1180 : 760, tt), g = this.gain(0, tt), bp = this.filt("bandpass", 1800 + i * 260, 5, tt); this.env(g, tt, 0.001, 0.42 - i * 0.035, 0.045); s.connect(bp).connect(g).connect(o); s.frequency.exponentialRampToValueAtTime((i % 2 ? 520 : 360), tt + 0.05); s.start(tt); s.stop(tt + 0.065); }
      const n2 = this.noise(t + 0.08, 0.18), hp2 = this.filt("highpass", 2400, 2, t + 0.08), g2 = this.gain(0, t + 0.08); this.env(g2, t + 0.08, 0.001, 0.3, 0.16); n2.connect(hp2).connect(g2).connect(o); return;
    }
    for (let i = 0; i < 7; i++) { const tt = t + Math.random() * 0.14, d = 0.03 + Math.random() * 0.06, n = this.noise(tt, d), bp = this.filt("bandpass", 1500 + Math.random() * 5000, 3, tt), g = this.gain(0, tt); this.env(g, tt, 0.001, 0.5, d); n.connect(bp).connect(g).connect(o); }
    const n = this.noise(t, 0.2), lp = this.filt("lowpass", 700, 1, t), g = this.gain(0, t); this.env(g, t, 0.002, 0.7, 0.18); n.connect(lp).connect(g).connect(o); }
  // attack telegraph cry: stalker = rising shriek, runner = short high chirp, brute = low distorted roar
  screech(x, z, v = 0.16, kind = 0) { if (!this.ok()) return; const kb = KINDS[kind] && KINDS[kind].base; if (kb !== undefined) kind = kb; const t = this.now, o = this.out(v, x, z, 0.4), P = kind === 1 ? [400, 2.6, 0.36, 2300, 3] : kind === 2 ? [105, 2.2, 0.62, 650, 1.4] : [220, 3.5, 0.5, 1300, 2], f0 = P[0] * (1 + Math.random() * 0.5), d = P[2];
    const s = this.osc("sawtooth", f0, t); s.frequency.linearRampToValueAtTime(f0 * P[1], t + d * 0.36); s.frequency.linearRampToValueAtTime(f0 * 1.6, t + d);
    const lfo = this.osc("sine", kind === 2 ? 17 : 28, t), lg = this.gain(kind === 2 ? 25 : 60, t); lfo.connect(lg).connect(s.frequency);
    const bp = this.filt("bandpass", P[3], P[4], t), g = this.gain(0, t); this.env(g, t, 0.03, 1, d); (kind === 2 ? s.connect(this.shaper()) : s).connect(bp).connect(g).connect(o); s.start(t); lfo.start(t); s.stop(t + d + 0.1); lfo.stop(t + d + 0.1); }
  // МАНЕКЕН: dry plastic creak while it moves unseen (positional: it tells you where to look)
  creak(x, z, v = 1) { this.note("creak"); if (!this.ok()) return; const t = this.now, o = this.out(0.24 * clamp(v, 0.15, 1), x, z, 0.3);
    for (let i = 0; i < 3; i++) { const tt = t + i * (0.035 + Math.random() * 0.03), n = this.noise(tt, 0.03), bp = this.filt("bandpass", 700 + Math.random() * 900, 9, tt), g = this.gain(0, tt); this.env(g, tt, 0.002, 0.8, 0.03); n.connect(bp).connect(g).connect(o); } }
  // ГЛЮК: stepped square burst + hiss (charge / blink)
  glitch(x, z, v = 0.6) { this.note("glitch"); if (!this.ok()) return; const t = this.now, o = this.out(0.1 + 0.3 * v, x, z, 0.3);
    const s = this.osc("square", 90 + Math.random() * 60, t), g = this.gain(0, t), bp = this.filt("bandpass", 2400, 1.5, t); this.env(g, t, 0.005, 0.5, 0.4);
    s.frequency.setValueAtTime(180, t + 0.12); s.frequency.setValueAtTime(70, t + 0.24); s.frequency.setValueAtTime(300, t + 0.33); s.connect(bp).connect(g).connect(o); s.start(t); s.stop(t + 0.45);
    const n = this.noise(t, 0.4), ng = this.gain(0, t), hp = this.filt("highpass", 3000, 0.7, t); this.env(ng, t, 0.01, 0.35, 0.4); n.connect(hp).connect(ng).connect(o); }
  growl(x, z) { if (!this.ok()) return; const t = this.now, o = this.out(0.3, x, z, 0.2); const s = this.osc("sawtooth", 95, t), g = this.gain(0, t); s.frequency.linearRampToValueAtTime(70, t + 0.25); this.env(g, t, 0.01, 0.8, 0.25); s.connect(this.shaper()).connect(g).connect(o); s.start(t); s.stop(t + 0.3); }
  hurt() { if (!this.ok()) return; const t = this.now, o = this.out(0.7); const s = this.osc("sine", 150, t), g = this.gain(0, t); s.frequency.exponentialRampToValueAtTime(60, t + 0.2); this.env(g, t, 0.002, 1, 0.22); s.connect(g).connect(o); s.start(t); s.stop(t + 0.25);
    const n = this.noise(t, 0.15), lp = this.filt("lowpass", 900, 1, t), g2 = this.gain(0, t); this.env(g2, t, 0.002, 0.6, 0.14); n.connect(lp).connect(g2).connect(o); }
  thud(v = 0.4, f = 90) { if (!this.ok()) return; const t = this.now, o = this.out(v); const s = this.osc("sine", f, t), g = this.gain(0, t); s.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.12); this.env(g, t, 0.002, 1, 0.14); s.connect(g).connect(o); s.start(t); s.stop(t + 0.18); }
  foot(splash) { if (!this.ok()) return; const t = this.now, o = this.out(0.14); const n = this.noise(t, 0.06), f = this.filt(splash ? "bandpass" : "lowpass", splash ? 2400 : 380, splash ? 1.5 : 1, t), g = this.gain(0, t); this.env(g, t, 0.002, splash ? 0.9 : 1, splash ? 0.12 : 0.05); n.connect(f).connect(g).connect(o); }
  slide() { if (!this.ok()) return; const t = this.now, o = this.out(0.35); const n = this.noise(t, 0.6), bp = this.filt("bandpass", 1400, 1, t), g = this.gain(0, t); bp.frequency.exponentialRampToValueAtTime(350, t + 0.55); this.env(g, t, 0.02, 0.7, 0.5); n.connect(bp).connect(g).connect(o); }
  whoosh() { if (!this.ok()) return; const t = this.now, o = this.out(0.6, undefined, undefined, 0.5); const n = this.noise(t, 0.8), bp = this.filt("bandpass", 300, 1.5, t), g = this.gain(0, t); bp.frequency.exponentialRampToValueAtTime(5000, t + 0.4); bp.frequency.exponentialRampToValueAtTime(800, t + 0.75); this.env(g, t, 0.05, 0.9, 0.7); n.connect(bp).connect(g).connect(o);
    const s = this.osc("sine", 140, t), g2 = this.gain(0, t); s.frequency.exponentialRampToValueAtTime(28, t + 0.7); this.env(g2, t, 0.005, 0.9, 0.7); s.connect(g2).connect(o); s.start(t); s.stop(t + 0.8); }
  rumble(dur, v = 0.8) { if (!this.ok()) return; const t = this.now, o = this.out(v, undefined, undefined, 0.3); const n = this.noise(t, dur + 0.2), lp = this.filt("lowpass", 120, 1.5, t), g = this.gain(0.0001, t); lp.frequency.exponentialRampToValueAtTime(1800, t + dur); g.gain.exponentialRampToValueAtTime(1, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.15); n.connect(lp).connect(g).connect(o);
    const s = this.osc("sawtooth", 38, t), sl = this.filt("lowpass", 160, 1, t), g2 = this.gain(0.0001, t); g2.gain.exponentialRampToValueAtTime(0.5, t + dur); g2.gain.linearRampToValueAtTime(0.0001, t + dur + 0.1); s.connect(sl).connect(g2).connect(o); s.start(t); s.stop(t + dur + 0.2); }
  crash(v = 1) { if (!this.ok()) return; const t = this.now, o = this.out(v, undefined, undefined, 0.6); const n = this.noise(t, 1.8), lp = this.filt("lowpass", 4000, 0.8, t), g = this.gain(0, t); lp.frequency.exponentialRampToValueAtTime(300, t + 1.6); this.env(g, t, 0.005, 1.2, 1.7); n.connect(lp).connect(this.shaper()).connect(g).connect(o);
    const s = this.osc("sine", 70, t), g2 = this.gain(0, t); s.frequency.exponentialRampToValueAtTime(25, t + 0.8); this.env(g2, t, 0.003, 1.2, 0.8); s.connect(g2).connect(o); s.start(t); s.stop(t + 0.9); }
  explode(x, z, v = 0.9) { if (!this.ok()) return; const t = this.now, o = this.out(v, x, z, 0.4); const n = this.noise(t, 1), lp = this.filt("lowpass", 2200, 1, t), g = this.gain(0, t); lp.frequency.exponentialRampToValueAtTime(180, t + 0.9); this.env(g, t, 0.003, 1, 0.9); n.connect(lp).connect(g).connect(o);
    const s = this.osc("sine", 80, t), g2 = this.gain(0, t); s.frequency.exponentialRampToValueAtTime(28, t + 0.5); this.env(g2, t, 0.002, 1, 0.5); s.connect(g2).connect(o); s.start(t); s.stop(t + 0.6); }
  roar(x, z, dur = 2.4) { if (!this.ok()) return; const t = this.now, o = this.out(1.1, x, z, 0.6); const bp = this.filt("bandpass", 400, 3, t); bp.frequency.linearRampToValueAtTime(1300, t + dur * 0.35); bp.frequency.linearRampToValueAtTime(260, t + dur);
    const g = this.gain(0.0001, t); g.gain.linearRampToValueAtTime(1, t + 0.25); g.gain.setValueAtTime(1, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur); const sh = this.shaper(); sh.connect(bp).connect(g).connect(o);
    for (const f of [68, 71.5, 103, 137]) { const s = this.osc("sawtooth", f * 1.35, t); s.frequency.linearRampToValueAtTime(f * 0.8, t + dur); s.connect(sh); s.start(t); s.stop(t + dur + 0.05); }
    const n = this.noise(t, dur), lp = this.filt("lowpass", 900, 1, t), g2 = this.gain(0, t); this.env(g2, t, 0.2, 0.35, dur - 0.2); n.connect(lp).connect(g2).connect(o); }
  charge() { if (!this.ok()) return; const t = this.now, o = this.out(0.25, undefined, undefined, 0.3); const s = this.osc("sawtooth", 180, t), g = this.gain(0, t); s.frequency.exponentialRampToValueAtTime(1400, t + 0.8); this.env(g, t, 0.6, 0.6, 0.25); s.connect(this.filt("lowpass", 2500, 4, t)).connect(g).connect(o); s.start(t); s.stop(t + 0.9); }
  // BONE ARCHON eye-laser hum; `lasers` = hums currently playing (tests: must drop back to 0 when the beam ends / the boss or player dies)
  laserStart() { if (!this.ok()) return null; this.note("laserOn"); this.lasers = (this.lasers || 0) + 1; let live = true; const t = this.now, o = this.out(0.32, undefined, undefined, 0.3); const g = this.gain(0.0001, t); g.gain.linearRampToValueAtTime(1, t + 0.05); const lp = this.filt("lowpass", 2400, 2, t); const trem = this.osc("sine", 22, t), tg = this.gain(0.4, t); trem.connect(tg).connect(g.gain);
    const os = [this.osc("sawtooth", 110, t), this.osc("sawtooth", 221, t), this.osc("square", 55, t)]; os.forEach((x) => { x.connect(lp); x.start(t); }); trem.start(t); lp.connect(this.shaper()).connect(g).connect(o);
    return { stop: () => { if (!live) return; live = false; this.lasers--; this.note("laserOff"); const tt = this.now; g.gain.cancelScheduledValues(tt); g.gain.setValueAtTime(g.gain.value, tt); g.gain.linearRampToValueAtTime(0.0001, tt + 0.15); os.forEach((x) => x.stop(tt + 0.2)); trem.stop(tt + 0.2); } }; }
  // ---- shop items: NEON RAIL charge hum + beam, STATIC GRENADE throw / bounce / blast
  railCharge(dur) { this.note("railCharge"); if (!this.ok()) return null; const D = dur || 0.42, t = this.now, o = this.out(0.3, undefined, undefined, 0.25), g = this.gain(0.0001, t), lp = this.filt("lowpass", 600, 6, t);
    const a = this.osc("sawtooth", 140, t), b = this.osc("square", 211, t), lfo = this.osc("sine", 9, t), lg = this.gain(0.25, t); g.gain.linearRampToValueAtTime(0.7, t + 0.08);
    a.frequency.exponentialRampToValueAtTime(820, t + D); b.frequency.exponentialRampToValueAtTime(1235, t + D); lp.frequency.exponentialRampToValueAtTime(4200, t + D); lfo.frequency.linearRampToValueAtTime(26, t + D);
    lfo.connect(lg).connect(g.gain); a.connect(lp); b.connect(lp); lp.connect(g).connect(o); for (const x of [a, b, lfo]) x.start(t);
    return { stop: () => { const tt = this.now; g.gain.cancelScheduledValues(tt); g.gain.setValueAtTime(g.gain.value, tt); g.gain.linearRampToValueAtTime(0.0001, tt + 0.05); for (const x of [a, b, lfo]) x.stop(tt + 0.08); } }; }
  railFire(x, z, v = 1) { this.note("rail", v); if (!this.ok()) return; const t = this.now, o = this.out(0.75 * v, x, z, 0.45);
    const s = this.osc("sawtooth", 2400, t), g = this.gain(0.5, t); s.frequency.exponentialRampToValueAtTime(90, t + 0.32); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34); s.connect(this.filt("lowpass", 6000, 3, t)).connect(g).connect(o); s.start(t); s.stop(t + 0.36);
    const q = this.osc("square", 3300, t), gq = this.gain(0.18, t); q.frequency.exponentialRampToValueAtTime(700, t + 0.12); gq.gain.exponentialRampToValueAtTime(0.001, t + 0.13); q.connect(gq).connect(o); q.start(t); q.stop(t + 0.15);
    const n = this.noise(t, 0.4), hp = this.filt("highpass", 1800, 0.7, t), gn = this.gain(0.55, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.38); n.connect(hp).connect(gn).connect(o);
    const k = this.osc("sine", 95, t), gk = this.gain(0.9, t); k.frequency.exponentialRampToValueAtTime(34, t + 0.25); gk.gain.exponentialRampToValueAtTime(0.001, t + 0.3); k.connect(gk).connect(o); k.start(t); k.stop(t + 0.32);
    // v1.4: ringing plasma tail (detuned pair with vibrato) + crackle, so the long beam is heard as long as it is seen
    const r1 = this.osc("sine", 1760, t), r2 = this.osc("sine", 1795, t), vib = this.osc("sine", 23, t), vg = this.gain(40, t), gr = this.gain(0.0001, t);
    vib.connect(vg); vg.connect(r1.frequency); vg.connect(r2.frequency); r1.frequency.exponentialRampToValueAtTime(880, t + 0.55); r2.frequency.exponentialRampToValueAtTime(900, t + 0.55);
    gr.gain.exponentialRampToValueAtTime(0.16, t + 0.03); gr.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); r1.connect(gr); r2.connect(gr); gr.connect(o); for (const x of [r1, r2, vib]) { x.start(t); x.stop(t + 0.62); }
    const cr = this.noise(t + 0.05, 0.5), cb = this.filt("bandpass", 5200, 3, t), cg = this.gain(0.0001, t + 0.05), am = this.osc("square", 37, t), ag = this.gain(0.12, t);
    am.connect(ag).connect(cg.gain); cg.gain.exponentialRampToValueAtTime(0.14, t + 0.08); cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.52); cr.connect(cb).connect(cg).connect(o); am.start(t); am.stop(t + 0.55); }
  grenThrow(x, z) { this.note("grenThrow"); if (!this.ok()) return; const t = this.now, o = this.out(x === undefined ? 0.35 : 0.28, x, z, 0.3); const n = this.noise(t, 0.2), bp = this.filt("bandpass", 700, 1.2, t), g = this.gain(0, t); bp.frequency.exponentialRampToValueAtTime(2400, t + 0.18); this.env(g, t, 0.02, 0.6, 0.17); n.connect(bp).connect(g).connect(o);
    this.click(t, 2900, 0.35); const s = this.osc("square", 1500, t + 0.03), gs = this.gain(0, t); this.env(gs, t + 0.03, 0.002, 0.12, 0.05); s.connect(gs).connect(o); s.start(t + 0.03); s.stop(t + 0.1); }
  grenBounce(x, z) { if (!this.ok()) return; const t = this.now, o = this.out(0.3, x, z, 0.2); const n = this.noise(t, 0.05), bp = this.filt("bandpass", 1900, 5, t), g = this.gain(0, t); this.env(g, t, 0.001, 1, 0.05); n.connect(bp).connect(g).connect(o); }
  grenBlast(x, z) { this.note("grenBlast"); if (!this.ok()) return; const t = this.now, o = this.out(0.85, x, z, 0.5);
    for (let i = 0; i < 7; i++) { const tt = t + i * 0.045 + Math.random() * 0.02, n = this.noise(tt, 0.06), bp = this.filt("bandpass", 2500 + Math.random() * 4500, 3, tt), g = this.gain(0, tt); this.env(g, tt, 0.001, 0.7 * (1 - i / 9), 0.05); n.connect(bp).connect(g).connect(o); }
    const s = this.osc("sawtooth", 60, t), lp = this.filt("lowpass", 900, 4, t), gs = this.gain(0, t); lp.frequency.exponentialRampToValueAtTime(150, t + 0.5); this.env(gs, t, 0.004, 0.7, 0.5); s.connect(lp).connect(this.shaper()).connect(gs).connect(o); s.start(t); s.stop(t + 0.55);
    const z2 = this.osc("square", 1200, t), gz = this.gain(0, t), tr = this.osc("square", 31, t), tg = this.gain(0.06, t); tr.connect(tg).connect(gz.gain); z2.frequency.exponentialRampToValueAtTime(300, t + 0.45); this.env(gz, t, 0.003, 0.1, 0.45); z2.connect(gz).connect(o); z2.start(t); tr.start(t); z2.stop(t + 0.5); tr.stop(t + 0.5); }
  thunder() { if (!this.ok()) return; const t = this.now + 0.2 + Math.random() * 0.8, o = this.out(0.9, undefined, undefined, 0.6); const n = this.noise(t, 2.5), lp = this.filt("lowpass", 500, 0.8, t), g = this.gain(0, t); lp.frequency.exponentialRampToValueAtTime(120, t + 2.3); this.env(g, t, 0.02, 1, 2.3); n.connect(lp).connect(g).connect(o);
    const n2 = this.noise(t, 0.3), hp = this.filt("highpass", 2000, 0.8, t), g2 = this.gain(0, t); this.env(g2, t, 0.001, 0.35, 0.25); n2.connect(hp).connect(g2).connect(o); }
  pickup() { if (!this.ok()) return; const t = this.now, o = this.out(0.22); [660, 880, 1320].forEach((f, i) => { const s = this.osc("square", f, t + i * 0.05), g = this.gain(0, t); this.env(g, t + i * 0.05, 0.002, 0.5, 0.08); s.connect(g).connect(o); s.start(t + i * 0.05); s.stop(t + i * 0.05 + 0.1); }); }
  // ---- КАССЕТНИК: VHS deck sounds (minimal set, all one-shots except the rewind loop)
  cassInsert(x, z) { this.note("cassIn"); if (!this.ok()) return; const t = this.now, o = this.out(0.6, x, z, 0.25);
    const n = this.noise(t, 0.35), bp = this.filt("bandpass", 1800, 1.5, t), g = this.gain(0, t); bp.frequency.linearRampToValueAtTime(700, t + 0.3); this.env(g, t, 0.02, 0.5, 0.3); n.connect(bp).connect(g).connect(o);
    this.click(t + 0.36, 420, 0.9); this.click(t + 0.48, 1300, 0.6);
    const m = this.osc("sawtooth", 55, t + 0.5), lp = this.filt("lowpass", 380, 1, t), mg = this.gain(0, t + 0.5); m.frequency.linearRampToValueAtTime(92, t + 0.9); this.env(mg, t + 0.5, 0.05, 0.4, 0.5); m.connect(lp).connect(mg).connect(o); m.start(t + 0.5); m.stop(t + 1.1); }
  cassEject(x, z) { this.note("cassOut"); if (!this.ok()) return; const t = this.now, o = this.out(0.7, x, z, 0.25); this.click(t, 260, 1); this.click(t + 0.05, 1900, 0.7);
    const q = this.osc("square", 320, t), g = this.gain(0, t); q.frequency.exponentialRampToValueAtTime(110, t + 0.12); this.env(g, t, 0.003, 0.25, 0.12); q.connect(this.filt("lowpass", 1200, 1, t)).connect(g).connect(o); q.start(t); q.stop(t + 0.16); }
  capstan(x, z) { this.note("capstan"); if (!this.ok()) return; const t = this.now, o = this.out(0.35, x, z, 0.2);
    const s = this.osc("sine", 180, t), w = this.osc("sine", 7, t), wg = this.gain(14, t), g = this.gain(0, t); w.connect(wg).connect(s.frequency); s.frequency.linearRampToValueAtTime(330, t + 1.2); this.env(g, t, 0.15, 0.5, 1.1); s.connect(g).connect(o); s.start(t); w.start(t); s.stop(t + 1.35); w.stop(t + 1.35); }
  tapeSqueal(x, z) { this.note("squeal"); if (!this.ok()) return; const t = this.now, o = this.out(0.3, x, z, 0.3);
    const s = this.osc("sawtooth", 2600, t), bp = this.filt("bandpass", 2200, 6, t), g = this.gain(0, t); s.frequency.exponentialRampToValueAtTime(420, t + 0.55); bp.frequency.exponentialRampToValueAtTime(600, t + 0.55); this.env(g, t, 0.02, 0.6, 0.5); s.connect(bp).connect(g).connect(o); s.start(t); s.stop(t + 0.6); }
  // reverse VHS rewind: fast chirping tape + high hiss, runs until stop()
  vhsRewind() { if (!this.ok()) return null; this.note("rewOn"); const t = this.now, o = this.out(0.28, undefined, undefined, 0.3), g = this.gain(0.0001, t); g.gain.linearRampToValueAtTime(1, t + 0.15);
    const s = this.osc("sawtooth", 900, t), lfo = this.osc("square", 11, t), lg = this.gain(500, t), bp = this.filt("bandpass", 1700, 3, t); lfo.connect(lg).connect(s.frequency); s.connect(bp).connect(g);
    const n = this.ctx.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true; const hp = this.filt("highpass", 3500, 0.7, t), ng = this.gain(0.35, t); n.connect(hp).connect(ng).connect(g); g.connect(o);
    s.start(t); lfo.start(t); n.start(t); let live = true;
    return { stop: () => { if (!live) return; live = false; this.note("rewOff"); const e = this.now; g.gain.setTargetAtTime(0.0001, e, 0.05); for (const x of [s, lfo, n]) try { x.stop(e + 0.3); } catch (er) {} } }; }
  rageAlarm() { this.note("rage"); if (!this.ok()) return; const t = this.now, o = this.out(0.3, undefined, undefined, 0.2);
    for (let i = 0; i < 3; i++) { const q = this.osc("square", i % 2 ? 660 : 880, t + i * 0.16), g = this.gain(0, t + i * 0.16); this.env(g, t + i * 0.16, 0.005, 0.5, 0.13); q.connect(g).connect(o); q.start(t + i * 0.16); q.stop(t + i * 0.16 + 0.15); } }
  // tape stop: the whole deck winds down (STOP FRAME)
  tapeStop() { this.note("tapeStop"); if (!this.ok()) return; const t = this.now, o = this.out(0.45, undefined, undefined, 0.2);
    const s = this.osc("sawtooth", 420, t), lp = this.filt("lowpass", 2400, 1, t), g = this.gain(0, t); s.frequency.exponentialRampToValueAtTime(38, t + 0.7); lp.frequency.exponentialRampToValueAtTime(200, t + 0.7);
    this.env(g, t, 0.01, 0.6, 0.75); s.connect(lp).connect(g).connect(o); s.start(t); s.stop(t + 0.8); this.click(t, 300, 0.8); }
  // ▶▶ fast forward whir (dash)
  ffWhir(x, z) { this.note("ff"); if (!this.ok()) return; const t = this.now, o = this.out(0.55, x, z, 0.2);
    const s = this.osc("square", 300, t), bp = this.filt("bandpass", 1400, 3, t), g = this.gain(0, t); s.frequency.exponentialRampToValueAtTime(2200, t + 0.45); this.env(g, t, 0.01, 0.5, 0.5);
    s.connect(bp).connect(g).connect(o); s.start(t); s.stop(t + 0.55); }
  tapeLash(x, z) { this.note("lash"); if (!this.ok()) return; const t = this.now, o = this.out(0.8, x, z, 0.35);
    const n = this.noise(t, 0.3), hp = this.filt("highpass", 2400, 4, t), g = this.gain(0, t); hp.frequency.exponentialRampToValueAtTime(5200, t + 0.25); this.env(g, t, 0.005, 0.7, 0.28); n.connect(hp).connect(g).connect(o);
    const s = this.osc("sine", 90, t), g2 = this.gain(1, t); s.frequency.exponentialRampToValueAtTime(32, t + 0.3); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.35); s.connect(g2).connect(o); s.start(t); s.stop(t + 0.36); }
  staticShot(x, z, tele) { this.note(tele ? "staticTele" : "static"); if (!this.ok()) return; const t = this.now, o = this.out(tele ? 0.35 : 0.25, x, z, 0.25), d = tele ? 0.5 : 0.12;
    const n = this.noise(t, d), bp = this.filt("bandpass", 1200 + Math.random() * 2400, 1.2, t), g = this.gain(0, t); this.env(g, t, 0.003, 0.9, d); n.connect(bp).connect(g).connect(o);
    const q = this.osc("square", tele ? 140 : 1250, t), g2 = this.gain(0, t); this.env(g2, t, 0.002, 0.25, d * 0.7); q.connect(g2).connect(o); q.start(t); q.stop(t + d); }
  blip(f, v = 0.06, x, z) { if (!this.ok()) return; const t = this.now, o = this.out(v, x, z, 0.4); const s = this.osc("square", f, t), g = this.gain(0, t); s.frequency.setValueAtTime(f * 1.5, t + 0.06); this.env(g, t, 0.002, 1, 0.12); s.connect(g).connect(o); s.start(t); s.stop(t + 0.15); }
  // ---- co-op sfx
  revive() { if (!this.ok()) return; const t = this.now, o = this.out(0.3, undefined, undefined, 0.6); [523, 659, 784, 1047].forEach((f, i) => { const s = this.osc("triangle", f, t + i * 0.07), g = this.gain(0, t); this.env(g, t + i * 0.07, 0.004, 0.6, 0.35); s.connect(g).connect(o); s.start(t + i * 0.07); s.stop(t + i * 0.07 + 0.4); });
    const n = this.noise(t, 0.5), bp = this.filt("bandpass", 3000, 1, t), g = this.gain(0, t); bp.frequency.exponentialRampToValueAtTime(9000, t + 0.45); this.env(g, t, 0.05, 0.25, 0.4); n.connect(bp).connect(g).connect(o); }
  downed(x, z) { if (!this.ok()) return; const t = this.now, o = this.out(0.5, x, z, 0.5); const s = this.osc("sawtooth", 440, t), lp = this.filt("lowpass", 1800, 4, t), g = this.gain(0, t); s.frequency.exponentialRampToValueAtTime(90, t + 0.7); this.env(g, t, 0.01, 0.5, 0.7); s.connect(lp).connect(g).connect(o); s.start(t); s.stop(t + 0.8);
    [0, 0.18].forEach((d) => { const b = this.osc("square", 880, t + d), g2 = this.gain(0, t); this.env(g2, t + d, 0.002, 0.25, 0.1); b.connect(g2).connect(o); b.start(t + d); b.stop(t + d + 0.12); }); }
  rushOn() { if (!this.ok()) return; const t = this.now, o = this.out(0.55, undefined, undefined, 0.5); const s = this.osc("sawtooth", 110, t), s2 = this.osc("square", 220.5, t), lp = this.filt("lowpass", 400, 8, t), g = this.gain(0, t);
    lp.frequency.exponentialRampToValueAtTime(7000, t + 0.5); s.frequency.exponentialRampToValueAtTime(440, t + 0.5); s2.frequency.exponentialRampToValueAtTime(882, t + 0.5); this.env(g, t, 0.02, 0.6, 0.7); s.connect(lp); s2.connect(lp); lp.connect(g).connect(o); s.start(t); s2.start(t); s.stop(t + 0.8); s2.stop(t + 0.8); this.kick(t, 1); }
  ping(x, z, mine) { if (!this.ok()) return; const t = this.now, o = this.out(mine ? 0.18 : 0.26, mine ? undefined : x, mine ? undefined : z, 0.5); [1568, 2093].forEach((f, i) => { const s = this.osc("sine", f, t + i * 0.09), g = this.gain(0, t); this.env(g, t + i * 0.09, 0.002, 0.8, 0.18); s.connect(g).connect(o); s.start(t + i * 0.09); s.stop(t + i * 0.09 + 0.22); }); }
  remoteShot(wi, x, z) { if (wi === 2) { this.railFire(x, z, 0.6); return; } if (wi === 4) { this.rifle(x, z, 0.3); return; } wi = wi === 1 ? 1 : 0; if (!this.ok()) return; const t = this.now, o = this.out(wi ? 0.6 : 0.32, x, z, 0.3);
    const n = this.noise(t, wi ? 0.3 : 0.06), f = this.filt(wi ? "lowpass" : "bandpass", wi ? 3500 : 2400, 0.8, t), g = this.gain(wi ? 0.9 : 0.6, t); if (wi) f.frequency.exponentialRampToValueAtTime(350, t + 0.25); g.gain.exponentialRampToValueAtTime(0.001, t + (wi ? 0.28 : 0.07)); n.connect(f).connect(g).connect(o);
    const s = this.osc("sine", wi ? 110 : 160, t), g2 = this.gain(wi ? 0.9 : 0.5, t); s.frequency.exponentialRampToValueAtTime(40, t + 0.12); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.14); s.connect(g2).connect(o); s.start(t); s.stop(t + 0.16); }
  drip(x, z) { if (!this.ok()) return; const t = this.now, o = this.out(0.12, x, z, 0.8); const s = this.osc("sine", 1400 + Math.random() * 900, t), g = this.gain(0, t); s.frequency.exponentialRampToValueAtTime(500, t + 0.07); this.env(g, t, 0.001, 1, 0.08); s.connect(g).connect(o); s.start(t); s.stop(t + 0.1); }
  chime() { if (!this.ok()) return; const t = this.now, o = this.out(0.1, undefined, undefined, 0.8); [784, 622].forEach((f, i) => { const s = this.osc("sine", f, t + i * 0.45), g = this.gain(0, t); this.env(g, t + i * 0.45, 0.005, 1, 0.9); s.connect(g).connect(o); s.start(t + i * 0.45); s.stop(t + i * 0.45 + 1); }); }
  // ---- LEVEL SHOP (v1.4) ----
  // entry: door chime "ding-dong" through a small speaker + soft air whoosh (separate from the register)
  shopEnter() { this.note("shopEnter"); if (!this.ok()) return; const t = this.now, o = this.out(0.42, undefined, undefined, 0.7);
    [[1318.5, 0], [1046.5, 0.34]].forEach(([f, d]) => { const a = this.osc("sine", f, t + d), b = this.osc("sine", f * 2.01, t + d), g = this.gain(0, t + d), g2 = this.gain(0.2, t + d), bp = this.filt("bandpass", 1800, 0.9, t + d);
      this.env(g, t + d, 0.004, 0.32, 1.3); a.connect(g); b.connect(g2).connect(g); g.connect(bp).connect(o); for (const x of [a, b]) { x.start(t + d); x.stop(t + d + 1.4); } });
    const n = this.noise(t, 1.1), lp = this.filt("lowpass", 500, 0.8, t), gn = this.gain(0.0001, t); lp.frequency.exponentialRampToValueAtTime(1800, t + 0.5); lp.frequency.exponentialRampToValueAtTime(300, t + 1.05);
    gn.gain.exponentialRampToValueAtTime(0.25, t + 0.4); gn.gain.exponentialRampToValueAtTime(0.0001, t + 1.1); n.connect(lp).connect(gn).connect(o); }
  // cash register "ka-ching": key clatter, drawer slide + thunk, bell, coins (entry + every purchase; quieter for teammates)
  register(v = 1, x, z) { this.note("register", v); if (!this.ok()) return; const t = this.now, o = this.out(0.6 * v, x, z, 0.35);
    for (let i = 0; i < 3; i++) this.click(t + i * 0.045, 2600 - i * 300, 0.35 * v);
    const n = this.noise(t + 0.13, 0.16), bp = this.filt("bandpass", 900, 1.5, t + 0.13), gn = this.gain(0, t + 0.13); bp.frequency.exponentialRampToValueAtTime(380, t + 0.28); this.env(gn, t + 0.13, 0.01, 0.4, 0.15); n.connect(bp).connect(gn).connect(o);
    const k = this.osc("sine", 140, t + 0.28), gk = this.gain(0, t + 0.28); k.frequency.exponentialRampToValueAtTime(60, t + 0.38); this.env(gk, t + 0.28, 0.002, 0.5, 0.12); k.connect(gk).connect(o); k.start(t + 0.28); k.stop(t + 0.45);
    [2093, 2637, 3136].forEach((f, i) => { const b = this.osc("sine", f, t + 0.3), g = this.gain(0, t + 0.3); this.env(g, t + 0.3, 0.002, [0.22, 0.12, 0.08][i], 0.9); b.connect(g).connect(o); b.start(t + 0.3); b.stop(t + 1.25); });
    for (let i = 0; i < 5; i++) { const tt = t + 0.36 + i * 0.05 + Math.random() * 0.03, c = this.osc("square", 4200 + Math.random() * 1800, tt), g = this.gain(0, tt), hp = this.filt("highpass", 3000, 1, tt); this.env(g, tt, 0.001, 0.05, 0.05); c.connect(hp).connect(g).connect(o); c.start(tt); c.stop(tt + 0.08); } }
  // shop timer: soft tick every second in the last 5 s, a lower double tone when it closes
  shopTick(last) { this.note("shopTick", last ? 1 : 0); if (!this.ok()) return; const t = this.now, o = this.uiG;
    const f = last ? 520 : 1180, s1 = this.osc("triangle", f, t), g = this.gain(0, t); this.env(g, t, 0.002, last ? 0.09 : 0.06, last ? 0.4 : 0.08); s1.connect(g).connect(o); s1.start(t); s1.stop(t + 0.5);
    if (last) { const s2 = this.osc("triangle", 390, t + 0.16), g2 = this.gain(0, t + 0.16); this.env(g2, t + 0.16, 0.002, 0.09, 0.5); s2.connect(g2).connect(o); s2.start(t + 0.16); s2.stop(t + 0.7); } }
  // LEVEL SHOP items: water = gulps + glass clink, vest = velcro rip + strap, take = tape rewind squeal + REC beep,
  // vh = armour soaked a hit (dull plate knock), vx = armour broke, buy* = item specific flourish after the register
  item(kind, x, z) { this.note("item:" + kind); if (!this.ok()) return; const t = this.now, o = this.out(kind === "vh" ? 0.3 : 0.5, x, z, 0.3);
    if (kind === "water") { for (let i = 0; i < 3; i++) { const tt = t + i * 0.16, s1 = this.osc("sine", 380, tt), g = this.gain(0, tt); s1.frequency.exponentialRampToValueAtTime(190, tt + 0.1); this.env(g, tt, 0.01, 0.35, 0.1); s1.connect(g).connect(o); s1.start(tt); s1.stop(tt + 0.14); }
      const c = this.osc("sine", 2900, t + 0.55), gc = this.gain(0, t + 0.55); this.env(gc, t + 0.55, 0.002, 0.12, 0.4); c.connect(gc).connect(o); c.start(t + 0.55); c.stop(t + 1); }
    else if (kind === "vest") { const n = this.noise(t, 0.35), bp = this.filt("bandpass", 2400, 0.8, t), g = this.gain(0, t); this.env(g, t, 0.01, 0.4, 0.3); n.connect(bp).connect(g).connect(o); this.click(t + 0.38, 900, 0.6); this.click(t + 0.46, 1300, 0.5); }
    else if (kind === "take") { const s1 = this.osc("sawtooth", 300, t), lp = this.filt("lowpass", 2400, 4, t), g = this.gain(0, t); s1.frequency.exponentialRampToValueAtTime(2600, t + 0.55); this.env(g, t, 0.02, 0.22, 0.6); s1.connect(lp).connect(g).connect(o); s1.start(t); s1.stop(t + 0.7);
      const b = this.osc("square", 1760, t + 0.65), gb = this.gain(0, t + 0.65); this.env(gb, t + 0.65, 0.002, 0.08, 0.2); b.connect(gb).connect(o); b.start(t + 0.65); b.stop(t + 0.9); }
    else if (kind === "vh") { const k = this.osc("square", 210, t), g = this.gain(0, t), lp = this.filt("lowpass", 900, 2, t); k.frequency.exponentialRampToValueAtTime(120, t + 0.08); this.env(g, t, 0.001, 0.25, 0.08); k.connect(lp).connect(g).connect(o); k.start(t); k.stop(t + 0.12); }
    else if (kind === "vx") { const n = this.noise(t, 0.4), hp = this.filt("bandpass", 1500, 0.6, t), g = this.gain(0, t); this.env(g, t, 0.002, 0.5, 0.35); n.connect(hp).connect(g).connect(o); this.click(t + 0.05, 600, 0.8); }
    else if (kind === "soda") { const n = this.noise(t, 0.7), bp = this.filt("bandpass", 4200, 0.7, t), g = this.gain(0, t); this.env(g, t, 0.03, 0.3, 0.55); n.connect(bp).connect(g).connect(o); this.click(t, 700, 0.6); this.click(t + 0.1, 1050, 0.4); } // coin + fizz
    else if (kind === "token") { this.click(t, 1500, 0.7); this.click(t + 0.07, 2300, 0.5); const s1 = this.osc("sine", 1760, t + 0.12), g = this.gain(0, t + 0.12); this.env(g, t + 0.12, 0.004, 0.25, 0.5); s1.connect(g).connect(o); s1.start(t + 0.12); s1.stop(t + 0.7); } // brass clink + chime
    else if (kind === "sx") { const n = this.noise(t, 0.5), bp = this.filt("bandpass", 900, 0.5, t), g = this.gain(0, t); this.env(g, t, 0.05, 0.18, 0.4); n.connect(bp).connect(g).connect(o); } // flat: soda wore off
    else if (kind === "rail" || kind === "gren" || kind === "bazooka") { const f0 = kind === "rail" ? 330 : kind === "bazooka" ? 180 : 520, s1 = this.osc("sawtooth", f0, t), lp = this.filt("lowpass", 1200, 6, t), g = this.gain(0, t); s1.frequency.exponentialRampToValueAtTime(f0 * 3, t + 0.3); lp.frequency.exponentialRampToValueAtTime(5000, t + 0.3); this.env(g, t, 0.01, 0.18, 0.35); s1.connect(lp).connect(g).connect(o); s1.start(t); s1.stop(t + 0.42); } }
  setUnderwater(on) { this.uw = !!on; this.applyLP(); }
  setAmbience(type) {
    if (!this.ctx || type === this.ambType) return; this.ambType = type; const t = this.now;
    for (const a of this.amb) { try { a.g.gain.setTargetAtTime(0.0001, t, 0.2); a.nodes.forEach((n) => n.stop(t + 1)); } catch (e) {} } this.amb = [];
    const add = (nodes, g) => { nodes.forEach((n) => n.start(t)); this.amb.push({ nodes, g }); };
    const loopNoise = () => { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; return s; };
    if (type === "hum" || type === "buzz") { const g = this.gain(0.0001, t); g.gain.setTargetAtTime(type === "hum" ? 0.05 : 0.035, t, 0.5); const a = this.osc("sawtooth", 60, t), b = this.osc("sine", 120, t), c = this.osc("square", 120, t), lp = this.filt("lowpass", 320, 1, t), bp = this.filt("bandpass", 2400, 12, t), cg = this.gain(0.12, t);
      a.connect(lp); b.connect(lp); c.connect(bp).connect(cg).connect(g); lp.connect(g); g.connect(this.ambG); add([a, b, c], g); }
    if (type === "shop") { // LEVEL SHOP: fridge compressor hum (slow wobble) + thin fluorescent buzz
      const g = this.gain(0.0001, t); g.gain.setTargetAtTime(0.06, t, 0.8); const a = this.osc("sine", 50, t), b = this.osc("triangle", 100, t), c = this.osc("sawtooth", 120, t), lp = this.filt("lowpass", 260, 1, t), bp = this.filt("bandpass", 3100, 14, t), cg = this.gain(0.08, t);
      const wob = this.osc("sine", 0.23, t), wg = this.gain(0.35, t), mg = this.gain(0.65, t); wob.connect(wg).connect(mg.gain); a.connect(lp); b.connect(lp); lp.connect(mg).connect(g); c.connect(bp).connect(cg).connect(g); g.connect(this.ambG); add([a, b, c, wob], g); }
    if (type === "under") { const g = this.gain(0.0001, t); g.gain.setTargetAtTime(0.25, t, 0.5); const n = loopNoise(), lp = this.filt("lowpass", 220, 1, t); n.connect(lp).connect(g).connect(this.ambG); add([n], g); }
    if (type === "storm") { const g = this.gain(0.0001, t); g.gain.setTargetAtTime(0.14, t, 0.5); const n = loopNoise(), hp = this.filt("bandpass", 3000, 0.5, t); n.connect(hp).connect(g).connect(this.ambG); const n2 = loopNoise(), lp = this.filt("lowpass", 260, 1, t), g2 = this.gain(1.4, t); n2.connect(lp).connect(g2).connect(g); add([n, n2], g); }
  }
}
const AUDIO = new AudioEngine();
