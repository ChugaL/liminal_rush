// ===== WebAudio: procedural phonk/synthwave + SFX =====
const F1 = 43.65, F3 = 174.61, F4 = 349.23;
const CHORDS = [{ root: 0, tones: [0, 3, 7] }, { root: -4, tones: [-4, 0, 3] }, { root: 3, tones: [3, 7, 10] }, { root: -2, tones: [-2, 2, 5] }];
const K_CALM = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0], K_DRIVE = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1], K_BOSS = [1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1];
const COW = [12, null, 15, null, 19, null, 15, 12, null, 22, null, 19, 17, null, 15, null];
const LEAD = [0, null, 3, 7, null, 10, null, 7, 12, null, 10, null, 7, 5, 3, null];
const K_HALF = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0];
// LEVEL SHOP music box (2 bars, null = rest): a slow, slightly detuned lullaby over the chord loop
const MBOX = [0, null, null, 7, null, null, 12, null, 10, null, 7, null, null, null, 3, null, 5, null, null, 7, null, null, 3, null, 2, null, null, null, 0, null, null, null];
const K_SHOP = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const DRIP = [0, 0, 0, 7, 0, 0, 12, 0, 0, 0, 0, 0, 19, 0, 0, 0, 0, 0, 0, 0, 0, 12, 0, 0, 0, 0, 7, 0, 0, 0, 24, 0]; // pool water-drop plucks (2 bars, 0 = rest)
const st = (s) => Math.pow(2, s / 12);
// ---- adaptive zone music ----
// One shared song (140 BPM, same key and chord loop everywhere); every zone is an ARRANGEMENT of it: which voices play,
// how hard, plus music-bus filter / reverb / echo and a loudness trim. Zone changes crossfade arrangements step by step
// on the shared step clock (deterministic: co-op clients with the same server steps hear the same blend), starting on a
// beat right at the zone change (bar boundary for shifts), with a fill + riser in the bar before a known change.
const ZONE_KEYS = ["backrooms", "parking", "office", "arcade", "pool", "market", "under", "boss", "shop"];
const ARR = {
  // hum of fluorescent lights: calm phonk, warm filter, cowbell + pad + buzzing drone
  backrooms: { kick: K_CALM, sn: 0.8, hats: 8, bass: 1, drive: 0.9, cow: 1, pad: 1, drone: 1, lp: 4600, rv: 0.9, dl: 0.12, trim: 1.0 },
  // concrete garage: driving drift phonk, 808 glides, cowbell lead, big reverb
  parking: { kick: K_DRIVE, sn: 0.85, hats: 16, bass: 1, drive: 1.4, glide: 1, cow: 2, lp: 9000, rv: 1.25, dl: 0, trim: 0.9 },
  // clean synthwave: arpeggio always on, pad, dotted echo
  office: { kick: K_DRIVE, sn: 0.75, hats: 8, bass: 1, drive: 0.9, arp: 2, pad: 1, lp: 7200, rv: 0.6, dl: 0.32, trim: 0.95 },
  // neon arcade: bright, chip arpeggio, lead in the second half of every phrase
  arcade: { kick: K_DRIVE, sn: 0.8, hats: 16, bass: 1, drive: 1.1, cow: 1, arp: 1, chip: 1, lead: 1, lp: 12000, rv: 0.7, dl: 0.15, trim: 0.82 },
  // poolrooms: dreamy, soft hats, wet echo, water-drop plucks
  pool: { kick: K_CALM, sn: 0.5, hats: 8, hv: 0.6, bass: 0.8, drive: 0.6, arp: 2, av: 0.7, pad: 1, drip: 1, lp: 3400, rv: 1.5, dl: 0.45, trim: 1.08 },
  // supermarket: muzak e-piano stabs over a phonk beat
  market: { kick: K_DRIVE, sn: 0.7, hats: 8, bass: 1, drive: 1.0, cow: 1, keys: 1, lp: 6600, rv: 0.8, dl: 0.2, trim: 0.95 },
  // underwater: half-time pulse, no hats, pad + sonar pings, very dark
  under: { kick: K_HALF, sn: 0, hats: 0, bass: 0.75, drive: 0.4, pad: 1, sonar: 1, lp: 1900, rv: 1.6, dl: 0.5, trim: 1.25 },
  // BONE ARCHON: everything, boss kick, rolls, distorted bass, lead always
  boss: { kick: K_BOSS, sn: 1, roll: 1, hats: 16, bass: 1, drive: 1.5, cow: 1, arp: 1, pad: 1, lead: 2, lp: 14000, rv: 0.8, dl: 0.1, trim: 0.8 },
  // LEVEL SHOP: the same song slowed to a muffled store lullaby - one soft kick per bar, no snare / hats, warm pad,
  // detuned music box, old e-piano, dark filter and a long reverb (eerie, calm; same key so the crossfades stay smooth)
  shop: { kick: K_SHOP, kv: 0.45, sn: 0, hats: 0, bass: 0.45, drive: 0.25, pad: 1, mbox: 1, keys: 0.5, kh: 1, lp: 2900, rv: 1.7, dl: 0.42, trim: 1.12 },
  // after the boss / results: the storm arrangement without the boss lead
  victory: { kick: K_DRIVE, sn: 0.8, hats: 16, bass: 1, drive: 1.0, cow: 1, arp: 1, pad: 1, lp: 9000, rv: 1.0, dl: 0.2, trim: 0.9 },
};
const ZONE_FADE = 32; // steps (2 bars) of crossfade between arrangements
const MUSIC_K = 0.36; // music bus scale (was 0.55): music sits ~4 dB lower under the game, the slider still goes 0..1
const AMB_K = 1.4; // zone ambience trim: keeps its old loudness at the default music 0.6 (it now follows the music slider)
class AudioBase { // engine core + music (sfx: 06b_audio_sfx.js; split so no source file exceeds 64 KB)
  constructor() { this.ctx = null; this.musicVol = 0.6; this.sfxVol = 0.85; this.alarmVol = 0.6; this.stingVol = 0.7; this.trk = null; this.hpNext = 0; this.log = null; this.zl = [{ k: "backrooms", s0: -1e9, len: 0 }]; this.prep = -1; this.mix = ARR.backrooms; this.rage = false; this.rageOn = false; this.zp = null; this.intensity = 0; this.kicks = []; this.amb = []; this.ambType = ""; this.lx = 0; this.lz = 0; this.rx = 1; this.rz = 0; this.playing = false; }
  init() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const ctx = (this.ctx = new C());
    this.comp = ctx.createDynamicsCompressor(); this.comp.threshold.value = -10; this.comp.ratio.value = 4; this.comp.attack.value = 0.003; this.comp.release.value = 0.2;
    // final brick-wall limiter: whatever stacks up (cues + shots + explosions) never clips
    this.lim = ctx.createDynamicsCompressor(); this.lim.threshold.value = -2; this.lim.knee.value = 0; this.lim.ratio.value = 20; this.lim.attack.value = 0.001; this.lim.release.value = 0.12;
    // + safety clipper after it: transparent below 0.8, soft knee above, hard ceiling 0.945 (the compressor alone can overshoot on fast transients)
    const cc = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = (i / 1024) - 1, a = Math.abs(x); cc[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18)); }
    this.clip = ctx.createWaveShaper(); this.clip.curve = cc; this.clip.oversample = "none"; this.lim.connect(this.clip).connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.comp.connect(this.master).connect(this.lim);
    this.an = ctx.createAnalyser(); this.an.fftSize = 2048; this.clip.connect(this.an); // meter tap (tests / debug)
    this.lp = ctx.createBiquadFilter(); this.lp.type = "lowpass"; this.lp.frequency.value = 20000; this.lp.Q.value = 1.2; this.lp.connect(this.comp);
    // music -> duck (tape freeze) -> lp; the duck gain is separate from the user's music volume
    this.music = ctx.createGain(); this.music.gain.value = this.musicVol * MUSIC_K; this.duck = ctx.createGain(); this.duck.gain.value = 1;
    // zone colour of the music bus: loudness trim -> lowpass (both crossfaded per step by the zone director)
    this.mz = ctx.createGain(); this.mlp = ctx.createBiquadFilter(); this.mlp.type = "lowpass"; this.mlp.frequency.value = ARR.backrooms.lp; this.mlp.Q.value = 0.7;
    this.music.connect(this.mz).connect(this.mlp).connect(this.duck).connect(this.lp);
    this.musicW = ctx.createGain(); this.musicW.gain.value = this.musicVol * MUSIC_K; // send bus of the melodic voices (reverb + dotted echo amounts per zone)
    this.musAn = ctx.createAnalyser(); this.musAn.fftSize = 2048; this.duck.connect(this.musAn);
    // cue bus (LOST TAPE tracking/pickup/play): after the main compressor, so gunfire never pumps or muffles it
    this.cue = ctx.createGain(); this.cue.gain.value = this.sfxVol; this.cue.connect(this.lim);
    // the two new sounds have their own volume settings: low-HP alarm (cue-like, clear) and atmospheric stingers (in the world mix)
    this.alarmG = ctx.createGain(); this.alarmG.gain.value = this.alarmVol; this.alarmG.connect(this.lim);
    this.stingG = ctx.createGain(); this.stingG.gain.value = this.stingVol * 0.9;
    const tap = (node) => { const a = ctx.createAnalyser(); a.fftSize = 2048; node.connect(a); return a; }; this.cueAn = tap(this.cue); this.alAn = tap(this.alarmG); this.stAn = tap(this.stingG);
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.sfxVol; this.sfx.connect(this.lp);
    // zone ambience (lamp hum, shop fridge, underwater, storm) follows the music slider too: at МУЗЫКА 0 the background is silent
    this.ambG = ctx.createGain(); this.ambG.gain.value = this.musicVol * AMB_K; this.ambG.connect(this.sfx);
    const len = ctx.sampleRate * 2; this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate); const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const ir = ctx.createBuffer(2, ctx.sampleRate * 2.2, ctx.sampleRate); for (let c = 0; c < 2; c++) { const b = ir.getChannelData(c); for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / b.length, 3.2); }
    this.verb = ctx.createConvolver(); this.verb.buffer = ir; this.verbGain = ctx.createGain(); this.verbGain.gain.value = 0.5; this.verb.connect(this.verbGain).connect(this.lp);
    this.rv = ctx.createGain(); this.rv.gain.value = 1; this.rv.connect(this.verb); this.stingG.connect(this.lp); this.stingRv = ctx.createGain(); this.stingRv.gain.value = 0.6; this.stingG.connect(this.stingRv).connect(this.rv);
    this.distCurve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; this.distCurve[i] = Math.tanh(x * 3.2); }
    this.stepDur = 60 / 140 / 4;
    this.uiG = ctx.createGain(); this.uiG.gain.value = this.sfxVol * 0.9; this.uiG.connect(this.comp); this.uiT = {};
    this.mrvG = ctx.createGain(); this.mrvG.gain.value = ARR.backrooms.rv * 0.5; this.musicW.connect(this.mrvG).connect(this.rv);
    this.mdl = ctx.createDelay(1); this.mdl.delayTime.value = this.stepDur * 3; this.mdlFb = ctx.createGain(); this.mdlFb.gain.value = 0.36; this.mdlLp = ctx.createBiquadFilter(); this.mdlLp.type = "lowpass"; this.mdlLp.frequency.value = 2400;
    this.mdlG = ctx.createGain(); this.mdlG.gain.value = ARR.backrooms.dl; this.musicW.connect(this.mdlG).connect(this.mdl).connect(this.mdlLp).connect(this.mdlFb).connect(this.mdl); this.mdlLp.connect(this.mz);
  }
  get now() { return this.ctx ? this.ctx.currentTime : performance.now() / 1000; }
  setVolumes(m, s, a, sg) {
    this.musicVol = m; this.sfxVol = s; if (a !== undefined) this.alarmVol = a; if (sg !== undefined) this.stingVol = sg;
    if (this.ctx) { const p = this.paused; this.music.gain.value = p ? 0 : m * MUSIC_K; this.musicW.gain.value = p ? 0 : m * MUSIC_K; this.sfx.gain.value = p ? 0 : s; this.ambG.gain.value = m * AMB_K; this.uiG.gain.value = s * 0.9; this.cue.gain.value = p ? 0 : s; this.alarmG.gain.value = p ? 0 : this.alarmVol; this.stingG.gain.value = p ? 0 : this.stingVol * 0.9; }
  }
  // solo pause: mute the game (UI sounds keep working through their own bus)
  pauseFx(on) { this.paused = !!on; if (!this.ctx) return; const t = this.now, k = on ? 0 : 1; this.music.gain.setTargetAtTime(k * this.musicVol * MUSIC_K, t, 0.05); this.musicW.gain.setTargetAtTime(k * this.musicVol * MUSIC_K, t, 0.05); this.sfx.gain.setTargetAtTime(k * this.sfxVol, t, 0.05);
    this.cue.gain.setTargetAtTime(k * this.sfxVol, t, 0.05); this.alarmG.gain.setTargetAtTime(k * this.alarmVol, t, 0.05); this.stingG.gain.setTargetAtTime(k * this.stingVol * 0.9, t, 0.05); }
  // test/debug log of high-level sound events (only when a test asks for it)
  note(k, v) { if (this.log) { this.log.push({ k, v: v === undefined ? 0 : +(+v).toFixed(3), t: Math.round(performance.now()), g: this.clock ? +this.clock().toFixed(3) : 0 }); if (this.log.length > 600) this.log.splice(0, 100); } }
  meter() { // current peak/RMS of the final output and of the music bus (after duck)
    if (!this.ctx) return null; const b = this._mb || (this._mb = new Float32Array(2048)), r = (an) => { an.getFloatTimeDomainData(b); let pk = 0, s = 0; for (let i = 0; i < b.length; i++) { const v = Math.abs(b[i]); if (v > pk) pk = v; s += b[i] * b[i]; } return [pk, Math.sqrt(s / b.length)]; };
    const o = r(this.an), m = r(this.musAn), c = r(this.cueAn), a = r(this.alAn), g = r(this.stAn);
    return { peak: o[0], rms: o[1], mPeak: m[0], mRms: m[1], cPeak: c[0], cRms: c[1], aPeak: a[0], aRms: a[1], sPeak: g[0], sRms: g[1], duck: this.duck.gain.value, lp: this.lp.frequency.value };
  }
  // short PS1-style menu sounds
  ui(kind) {
    if (kind === "buy" || kind === "deny" || kind === "coin") this.note(kind);
    if (!this.ok()) return; const t = this.now; if (this.uiT[kind] && t - this.uiT[kind] < 0.03) return; this.uiT[kind] = t; const o = this.uiG;
    const tone = (type, f0, f1, at, dur, v) => { const s = this.osc(type, f0, t + at), g = this.gain(0, t + at); if (f1) s.frequency.exponentialRampToValueAtTime(f1, t + at + dur); this.env(g, t + at, 0.002, v, dur); s.connect(g).connect(o); s.start(t + at); s.stop(t + at + dur + 0.05); };
    const clk = (f, v, d = 0.03) => { const n = this.noise(t, d), bp = this.filt("bandpass", f, 6, t), g = this.gain(0, t); this.env(g, t, 0.001, v, d); n.connect(bp).connect(g).connect(o); };
    switch (kind) {
      case "move": tone("square", 1250, 0, 0, 0.025, 0.05); break;
      case "tick": tone("square", 1900, 0, 0, 0.012, 0.035); break;
      case "ok": tone("square", 880, 0, 0, 0.04, 0.07); tone("square", 1320, 0, 0.045, 0.06, 0.07); break;
      case "back": tone("square", 700, 0, 0, 0.04, 0.06); tone("square", 470, 0, 0.045, 0.06, 0.06); break;
      case "tog": clk(2600, 0.5); tone("triangle", 1100, 0, 0, 0.03, 0.06); break;
      case "type": clk(3600, 0.35, 0.02); break;
      case "err": tone("square", 150, 110, 0, 0.16, 0.07); break;
      case "open": tone("sawtooth", 160, 900, 0, 0.08, 0.035); clk(1800, 0.25, 0.06); break;
      // shop: purchase = rising chime + coin clink, refused = low double buzz, coin = short blip
      case "buy": tone("square", 660, 0, 0, 0.05, 0.07); tone("square", 990, 0, 0.055, 0.05, 0.07); tone("triangle", 1980, 2640, 0.11, 0.14, 0.08); clk(5200, 0.4, 0.04); break;
      case "deny": tone("square", 140, 120, 0, 0.09, 0.08); tone("square", 140, 110, 0.11, 0.12, 0.08); break;
      case "coin": tone("square", 1580, 2100, 0, 0.05, 0.04); break;
    }
  }
  // LOST TAPE: tracking beep, tape-stop, play click, muffled music while frozen
  // stereo-panned output on the cue bus, with only mild distance attenuation (a tracking cue must be heard without looking)
  cueOut(vol, x, z, bus) {
    const t = this.ctx.currentTime, g = this.gain(vol, t), p = this.ctx.createStereoPanner(); p.pan.value = x === undefined ? 0 : this.panOf(x, z); g.connect(p).connect(bus || this.cue); return g;
  }
  panOf(x, z) { const dx = x - this.lx, dz = z - this.lz, d = Math.hypot(dx, dz); return d < 0.6 ? 0 : clamp((dx * this.rx + dz * this.rz) / d, -1, 1) * 0.85; }
  // LOST TAPE: continuous tracking hum (pitch, brightness, flutter and loudness rise with the signal) + beeps
  tapeTrack(on, sig, x, z) {
    if (!this.ok()) return; const t = this.now;
    if (!on) { const k = this.trk; if (!k) return; this.trk = null; k.g.gain.setTargetAtTime(0.0001, t, 0.06); for (const n of k.src) try { n.stop(t + 0.4); } catch (e) {} this.note("trackOff"); return; }
    let k = this.trk;
    if (!k) {
      const g = this.gain(0.0001, t), pan = this.ctx.createStereoPanner(), am = this.gain(0.5, t), bp = this.filt("bandpass", 700, 3, t), lp = this.filt("lowpass", 1200, 0.8, t);
      const a = this.osc("square", 180, t), b = this.osc("sawtooth", 182, t), n = this.ctx.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true; const ng = this.gain(0.35, t);
      const lfo = this.osc("sine", 3, t), lg = this.gain(0.45, t); lfo.connect(lg).connect(am.gain);
      a.connect(bp); b.connect(bp); bp.connect(am); n.connect(ng).connect(lp).connect(am); am.connect(g).connect(pan).connect(this.cue);
      for (const o of [a, b, n, lfo]) o.start(t); k = this.trk = { g, pan, bp, lp, a, b, lfo, src: [a, b, n, lfo] }; this.note("trackOn", sig);
    }
    const s2 = sig * sig; k.g.gain.setTargetAtTime(0.03 + 0.13 * s2, t, 0.12); k.a.frequency.setTargetAtTime(150 + 230 * sig, t, 0.15); k.b.frequency.setTargetAtTime((150 + 230 * sig) * 1.013, t, 0.15);
    k.bp.frequency.setTargetAtTime(450 + 1900 * s2, t, 0.15); k.lp.frequency.setTargetAtTime(700 + 2600 * s2, t, 0.15); k.lfo.frequency.setTargetAtTime(1.5 + 11 * s2, t, 0.2); k.pan.pan.setTargetAtTime(this.panOf(x, z), t, 0.05);
  }
  tapeBeep(sig, x, z) {
    if (!this.ok()) return; const t = this.now, o = this.cueOut(0.11 + 0.16 * sig, x, z), f = 700 + sig * 1100, n = sig > 0.78 ? 2 : 1; this.note("beep", sig);
    for (let i = 0; i < n; i++) { const t0 = t + i * 0.07, s = this.osc("square", f * (i ? 1.26 : 1), t0), g = this.gain(0, t0); this.env(g, t0, 0.002, 0.5, 0.05); s.connect(this.filt("lowpass", 3200, 1, t0)).connect(g).connect(o); s.start(t0); s.stop(t0 + 0.08); }
  }
  // pickup: VCR eject clunk (thump + latch clicks + rattle), everyone hears it
  tapeGrab(x, z) {
    if (!this.ok()) return; const t = this.now, o = this.cueOut(0.7, x, z); this.note("grab");
    const th = this.osc("sine", 150, t), tg = this.gain(0, t); th.frequency.exponentialRampToValueAtTime(46, t + 0.12); this.env(tg, t, 0.002, 0.9, 0.14); th.connect(tg).connect(o); th.start(t); th.stop(t + 0.18);
    for (const [dt, f, v] of [[0, 3200, 0.9], [0.055, 2400, 0.7], [0.12, 4100, 0.35]]) { const n = this.noise(t + dt, 0.02), bp = this.filt("bandpass", f, 8, t + dt), g = this.gain(0, t + dt); this.env(g, t + dt, 0.001, v * 1.6, 0.025); n.connect(bp).connect(g).connect(o); }
    const r = this.noise(t + 0.02, 0.09), rb = this.filt("bandpass", 650, 2, t), rg = this.gain(0, t + 0.02); this.env(rg, t + 0.02, 0.004, 0.45, 0.08); r.connect(rb).connect(rg).connect(o);
  }
  // freeze becomes visible: tape-stop (motor winds down, pitch drop) + music ducks under the muffle
  tapeStop(d) { if (!this.ok()) return; const t = this.now + (d === undefined ? 0.03 : d), o = this.cueOut(0.55); this.note("stop");
    const s = this.osc("sawtooth", 520, t), lp = this.filt("lowpass", 1600, 2, t), g = this.gain(0, t); s.frequency.exponentialRampToValueAtTime(38, t + 0.55); lp.frequency.exponentialRampToValueAtTime(160, t + 0.55); this.env(g, t, 0.005, 0.5, 0.55); s.connect(lp).connect(g).connect(o); s.start(t); s.stop(t + 0.62);
    const w = this.noise(t, 0.5), wl = this.filt("lowpass", 1400, 1, t), wg = this.gain(0, t); wl.frequency.exponentialRampToValueAtTime(120, t + 0.5); this.env(wg, t, 0.01, 0.25, 0.48); w.connect(wl).connect(wg).connect(o); }
  // freeze ends: PLAY key click, short rewind chirp, then the capstan motor spins up
  tapePlay() { if (!this.ok()) return; const t = this.now, o = this.cueOut(0.42); this.note("play");
    for (const [dt, f] of [[0, 2600], [0.035, 1700]]) { const n = this.noise(t + dt, 0.02), bp = this.filt("bandpass", f, 7, t + dt), g = this.gain(0, t + dt); this.env(g, t + dt, 0.001, 1.4, 0.03); n.connect(bp).connect(g).connect(o); }
    const rw = this.osc("sawtooth", 380, t + 0.04), vib = this.osc("square", 38, t + 0.04), vg = this.gain(160, t), rb = this.filt("bandpass", 1600, 2.5, t), rg = this.gain(0, t + 0.04);
    vib.connect(vg).connect(rw.frequency); rw.frequency.exponentialRampToValueAtTime(2600, t + 0.3); this.env(rg, t + 0.04, 0.01, 0.16, 0.26); rw.connect(rb).connect(rg).connect(o); rw.start(t + 0.04); vib.start(t + 0.04); rw.stop(t + 0.34); vib.stop(t + 0.34);
    const s = this.osc("sawtooth", 60, t + 0.26), lp = this.filt("lowpass", 900, 2, t), g = this.gain(0, t + 0.26); s.frequency.exponentialRampToValueAtTime(520, t + 0.5); this.env(g, t + 0.26, 0.01, 0.35, 0.24); s.connect(lp).connect(g).connect(o); s.start(t + 0.26); s.stop(t + 0.55); }
  tapeFx(on) { this.tapeOn = !!on; this.applyLP(); if (this.ctx) this.duck.gain.setTargetAtTime(on ? 0.3 : 1, this.now, on ? 0.05 : 0.3); }
  // NEW SOUND 1 — critical low HP: soft heartbeat (lub-dub) with a quiet VHS warble swell, faster as HP drops; k = 0 off .. 1 critical
  lowHp(k) {
    if (!this.ok() || this.paused) return; const t = this.now;
    if (k <= 0) { this.hpNext = 0; return; } if (this.hpNext && t < this.hpNext) return; if (!this.hpNext) { this.hpNext = t + 0.15; return; }
    this.hpNext = t + 1.08 - 0.46 * k; this.note("alarm", k); this.hpBeat(k, this.alarmG);
  }
  // settings preview (works in the pause menu too: own gain straight to the limiter)
  lowHpPreview() { if (!this.ok()) return; const t = this.now; if (this._pvA && t - this._pvA < 0.7) return; this._pvA = t; this.hpBeat(0.7, this.cueOut(this.alarmVol, undefined, undefined, this.lim)); }
  stingPreview() { if (!this.ok()) return; const t = this.now; if (this._pvS && t - this._pvS < 1.2) return; this._pvS = t; const g = this.gain(this.stingVol * 0.9, t); g.connect(this.lp); this.sting("shift", g); }
  hpBeat(k, o) {
    const t = this.now, v = 0.38 + 0.3 * k;
    for (const [dt, f, a] of [[0, 64, 1], [0.17, 56, 0.7]]) { const s = this.osc("sine", f, t + dt), g = this.gain(0, t + dt); s.frequency.exponentialRampToValueAtTime(f * 0.62, t + dt + 0.12); this.env(g, t + dt, 0.006, v * a, 0.15); s.connect(g).connect(o); s.start(t + dt); s.stop(t + dt + 0.2);
      const n = this.noise(t + dt, 0.04), lp = this.filt("lowpass", 260, 1, t + dt), ng = this.gain(0, t + dt); this.env(ng, t + dt, 0.002, v * a * 0.5, 0.04); n.connect(lp).connect(ng).connect(o); }
    const w = this.osc("triangle", 330, t + 0.05), wob = this.osc("sine", 5.5, t), wg = this.gain(7, t), bp = this.filt("bandpass", 700, 1.2, t), g = this.gain(0.0001, t + 0.05);
    wob.connect(wg).connect(w.frequency); w.frequency.linearRampToValueAtTime(300, t + 0.5); g.gain.linearRampToValueAtTime(0.035 + 0.03 * k, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55); w.connect(bp).connect(g).connect(o); w.start(t + 0.05); wob.start(t); w.stop(t + 0.6); wob.stop(t + 0.6);
  }
  // NEW SOUND 2 — atmospheric stinger: "shift" = subtle reverse swell + muted pad stab; "danger" = sub drop, metallic hit, dissonant brass swell
  sting(kind, out) {
    if (!this.ok()) return; const t = this.now, o = out || this.stingG; if (!out) this.note("sting:" + kind);
    if (kind === "danger") {
      const sub = this.osc("sine", 92, t), sg = this.gain(0, t); sub.frequency.exponentialRampToValueAtTime(27, t + 1.3); this.env(sg, t, 0.01, 0.75, 1.35); sub.connect(sg).connect(o); sub.start(t); sub.stop(t + 1.45);
      for (const [r, v] of [[1, 0.16], [2.76, 0.1], [5.4, 0.06], [8.93, 0.035]]) { const s = this.osc("sine", 196 * r, t), g = this.gain(0, t); this.env(g, t, 0.002, v, 1.1); s.connect(g).connect(o); s.start(t); s.stop(t + 1.2); }
      const n = this.noise(t, 0.7), nl = this.filt("lowpass", 900, 1, t), ng = this.gain(0, t); nl.frequency.exponentialRampToValueAtTime(200, t + 0.6); this.env(ng, t, 0.003, 0.35, 0.6); n.connect(nl).connect(this.shaper()).connect(ng).connect(o);
      const bl = this.filt("lowpass", 300, 3, t), bg = this.gain(0.0001, t); bl.frequency.exponentialRampToValueAtTime(1900, t + 0.55); bl.frequency.exponentialRampToValueAtTime(380, t + 1.6);
      bg.gain.exponentialRampToValueAtTime(0.2, t + 0.45); bg.gain.exponentialRampToValueAtTime(0.0001, t + 1.75); bl.connect(bg).connect(o);
      for (const f of [110, 116.54, 164.81]) { const s = this.osc("sawtooth", f, t); s.detune.value = (Math.random() - 0.5) * 14; s.connect(bl); s.start(t); s.stop(t + 1.8); }
    } else {
      const n = this.noise(t, 0.6), bp = this.filt("bandpass", 300, 1.6, t), g = this.gain(0.0001, t); bp.frequency.exponentialRampToValueAtTime(2600, t + 0.5);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.48); g.gain.linearRampToValueAtTime(0.0001, t + 0.56); n.connect(bp).connect(g).connect(o);
      const lp = this.filt("lowpass", 1300, 1, t + 0.5), pg = this.gain(0, t + 0.5); lp.frequency.exponentialRampToValueAtTime(380, t + 1.4); this.env(pg, t + 0.5, 0.01, 0.07, 0.95); lp.connect(pg).connect(o);
      for (const f of [220, 261.63, 329.63, 493.88]) for (const d of [-7, 7]) { const s = this.osc("sawtooth", f, t + 0.5); s.detune.value = d; s.connect(lp); s.start(t + 0.5); s.stop(t + 1.5); }
    }
  }
  applyLP() { if (!this.ctx) return; this.lp.frequency.setTargetAtTime(this.uw ? 620 : this.tapeOn ? 1000 : 20000, this.now, this.uw || this.tapeOn ? 0.08 : 0.25); }
  startMusic() { if (!this.ctx) return; this.stopMusic(); this.zoneSnap(); this.t0 = this.ctx.currentTime + 0.12; this.nextStep = this.t0; this.step = 0; this.playing = true; this.timer = setInterval(() => this.tick(), 25); this.tick(); }
  stopMusic() { this.playing = false; if (this.timer) clearInterval(this.timer); this.timer = null; }
  songPos() { if (!this.ctx || !this.playing) return (performance.now() / 1000) / this.stepDurF(); return (this.ctx.currentTime - this.t0) / this.stepDur; }
  stepDurF() { return 60 / 140 / 4; }
  tick() { if (!this.playing) return; const now = this.ctx.currentTime;
    // a background/throttled tab (or a long frame hitch) must drop missed steps, not schedule the whole backlog at once
    if (this.nextStep < now - 0.25) { const skip = Math.ceil((now - this.nextStep) / this.stepDur); this.step += skip; this.nextStep += skip * this.stepDur; }
    while (this.nextStep < now + 0.15) { this.schedule(this.step, this.nextStep); this.step++; this.nextStep += this.stepDur; } }
  kickEnv() { const n = this.now; let best = -1; for (const k of this.kicks) if (k <= n && k > best) best = k; if (this.kicks.length > 12) this.kicks.splice(0, this.kicks.length - 12); return best < 0 ? 0 : Math.exp(-(n - best) * 7); }
  // ---- helpers
  osc(type, f, t) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); return o; }
  gain(v, t) { const g = this.ctx.createGain(); g.gain.setValueAtTime(v, t); return g; }
  noise(t, dur) { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.start(t, Math.random() * 1.5, dur + 0.05); return s; }
  filt(type, f, q, t) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); b.Q.value = q || 0.7; return b; }
  env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  shaper() { const w = this.ctx.createWaveShaper(); w.curve = this.distCurve; return w; }
  // ---- instruments
  kick(t, v = 1) { const o = this.osc("sine", 170, t), g = this.gain(v, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.11); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42); o.connect(g).connect(this.music); o.start(t); o.stop(t + 0.45);
    const n = this.noise(t, 0.02), f = this.filt("highpass", 2500, 0.7, t), g2 = this.gain(0.25 * v, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.02); n.connect(f).connect(g2).connect(this.music); this.kicks.push(t); }
  snare(t, v = 0.8) { const n = this.noise(t, 0.22), f = this.filt("bandpass", 1900, 0.6, t), g = this.gain(0, t); this.env(g, t, 0.002, 0.5 * v, 0.2); n.connect(f).connect(g).connect(this.music); g.connect(this.musicW);
    const o = this.osc("triangle", 210, t), g2 = this.gain(0, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.1); this.env(g2, t, 0.002, 0.35 * v, 0.1); o.connect(g2).connect(this.music); o.start(t); o.stop(t + 0.15);
    for (let k = 1; k < 3; k++) { const c = this.noise(t + k * 0.011, 0.03), cf = this.filt("bandpass", 1300, 1.2, t), cg = this.gain(0, t); this.env(cg, t + k * 0.011, 0.001, 0.3 * v, 0.03); c.connect(cf).connect(cg).connect(this.music); } }
  hat(t, v, open) { const d = open ? 0.16 : 0.035, n = this.noise(t, d), f = this.filt("highpass", 7800, 0.7, t), g = this.gain(0, t); this.env(g, t, 0.001, v * 0.16, d); n.connect(f).connect(g).connect(this.music); }
  bass(t, f, dur, drive, v = 1, glide = 0) { const o = this.osc("sine", f * 1.06, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); const o2 = this.osc("triangle", f * 2, t); const g = this.gain(0, t), g2 = this.gain(0.25, t), sh = this.shaper(), pre = this.gain(0.9 + drive * 0.6, t);
    if (glide) { o.frequency.setValueAtTime(f, t + dur * 0.35); o.frequency.exponentialRampToValueAtTime(f * st(glide), t + dur * 0.9); o2.frequency.setValueAtTime(f * 2, t + dur * 0.35); o2.frequency.exponentialRampToValueAtTime(f * 2 * st(glide), t + dur * 0.9); } // 808 slide
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.55 * v, t + 0.006); g.gain.setValueAtTime(0.5 * v, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(pre); o2.connect(g2).connect(pre); pre.connect(sh).connect(g).connect(this.music); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05); }
  cowbell(t, f, v = 1) { const a = this.osc("square", f, t), b = this.osc("square", f * 1.5, t), bp = this.filt("bandpass", f * 1.35, 2.5, t), g = this.gain(0, t); this.env(g, t, 0.002, 0.16 * v, 0.26);
    a.connect(bp); b.connect(bp); bp.connect(g).connect(this.music); g.connect(this.musicW); a.start(t); b.start(t); a.stop(t + 0.3); b.stop(t + 0.3); }
  arp(t, f, v = 1) { const o = this.osc("sawtooth", f, t), lp = this.filt("lowpass", 2600, 5, t), g = this.gain(0, t); lp.frequency.exponentialRampToValueAtTime(700, t + 0.12); this.env(g, t, 0.002, 0.065 * v, 0.13); o.connect(lp).connect(g).connect(this.music); g.connect(this.musicW); o.start(t); o.stop(t + 0.18); }
  pad(t, freqs, dur, v = 1) { for (const f of freqs) for (const det of [-9, 9]) { const o = this.osc("sawtooth", f, t); o.detune.value = det; const lp = this.filt("lowpass", 700, 1, t), g = this.gain(0.0001, t);
    lp.frequency.linearRampToValueAtTime(1400, t + dur * 0.5); lp.frequency.linearRampToValueAtTime(700, t + dur); g.gain.linearRampToValueAtTime(0.022 * v, t + 0.35); g.gain.setValueAtTime(0.022 * v, t + dur - 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(this.music); g.connect(this.musicW); o.start(t); o.stop(t + dur + 0.05); } }
  lead(t, f, dur, v = 1) { const o = this.osc("square", f, t), o2 = this.osc("sawtooth", f * 1.005, t), lp = this.filt("lowpass", 3200, 3, t), g = this.gain(0, t); lp.frequency.exponentialRampToValueAtTime(900, t + dur); this.env(g, t, 0.005, 0.05 * v, dur);
    o.connect(lp); o2.connect(lp); lp.connect(g).connect(this.music); g.connect(this.musicW); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05); }
  // zone signature voices
  drone(t, f, dur, v = 1) { const lp = this.filt("lowpass", 520, 2, t), g = this.gain(0.0001, t), trem = this.osc("sine", 7.5, t), tg = this.gain(0.012 * v, t); trem.connect(tg).connect(g.gain);
    g.gain.linearRampToValueAtTime(0.03 * v, t + 0.6); g.gain.setValueAtTime(0.03 * v, t + dur - 0.4); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    for (const d of [-14, 0, 11]) { const o = this.osc("sawtooth", f, t); o.detune.value = d; o.connect(lp); o.start(t); o.stop(t + dur + 0.05); } lp.connect(g).connect(this.music); trem.start(t); trem.stop(t + dur + 0.05); }
  chip(t, f, v = 1) { const o = this.osc("square", f, t), g = this.gain(0, t); this.env(g, t, 0.001, 0.035 * v, 0.07); o.connect(g).connect(this.music); g.connect(this.musicW); o.start(t); o.stop(t + 0.1); }
  drip(t, f, v = 1) { const o = this.osc("sine", f * 1.6, t), g = this.gain(0, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.04); this.env(g, t, 0.002, 0.07 * v, 0.22); o.connect(g).connect(this.music); g.connect(this.musicW); o.start(t); o.stop(t + 0.28); }
  keys(t, freqs, v = 1) { for (const f of freqs) { const o = this.osc("triangle", f, t), o2 = this.osc("sine", f * 2, t), g = this.gain(0, t), g2 = this.gain(0.3, t); this.env(g, t, 0.003, 0.03 * v, 0.32); o.connect(g); o2.connect(g2).connect(g); g.connect(this.music); g.connect(this.musicW); o.start(t); o2.start(t); o.stop(t + 0.4); o2.stop(t + 0.4); } }
  sonar(t, f, v = 1) { const o = this.osc("sine", f, t), g = this.gain(0, t); o.frequency.exponentialRampToValueAtTime(f * 0.97, t + 1.1); this.env(g, t, 0.004, 0.06 * v, 1.1); o.connect(g).connect(this.music); g.connect(this.musicW); o.start(t); o.stop(t + 1.2); }
  // music box tine: sine + inharmonic bell partial, slow "worn tape" wow on the pitch
  mbox(t, f, v = 1) { const o = this.osc("sine", f, t), o2 = this.osc("sine", f * 2.76, t), o3 = this.osc("triangle", f * 0.5, t), g = this.gain(0, t), g2 = this.gain(0.22, t), g3 = this.gain(0.25, t), w = this.osc("sine", 0.7, t), wg = this.gain(9, t);
    w.connect(wg); wg.connect(o.detune); wg.connect(o2.detune); this.env(g, t, 0.003, 0.055 * v, 1.5); o.connect(g); o2.connect(g2).connect(g); o3.connect(g3).connect(g); g.connect(this.music); g.connect(this.musicW);
    for (const x of [o, o2, o3, w]) { x.start(t); x.stop(t + 1.7); } }
  // transition fill: one-bar riser into a zone change + crash on the downbeat of the new zone
  riser(t, dur, v = 1) { const n = this.noise(t, dur), bp = this.filt("bandpass", 260, 1.4, t), g = this.gain(0.0001, t); bp.frequency.exponentialRampToValueAtTime(4800, t + dur); g.gain.exponentialRampToValueAtTime(0.11 * v, t + dur * 0.95); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.03); n.connect(bp).connect(g).connect(this.music); }
  crashCym(t, v = 1) { const n = this.noise(t, 1.3), hp = this.filt("highpass", 4200, 0.6, t), g = this.gain(0, t); this.env(g, t, 0.002, 0.13 * v, 1.25); n.connect(hp).connect(g).connect(this.music); g.connect(this.musicW); }
  // ---- zone director (all decisions are pure functions of the step index -> identical on every co-op client)
  // set the zone arrangement: the crossfade starts on the first beat >= `at` (default: now) and lasts `len` steps; instant = no fade
  setZone(key, at, instant) {
    if (!ARR[key]) key = "backrooms"; const L = this.zl, last = L[L.length - 1];
    if (instant || !this.playing) { this.zl = [{ k: key, s0: -1e9, len: 0 }]; this.mix = ARR[key]; this.note("zone:" + key, -1); this.zp = null; return; }
    if (last.k === key) return;
    // a known step (`at`: bar line of a shift, server step in co-op) is kept even if the scheduler's lookahead already passed it
    // by a step or two (the new layer's weight there is ~0), so every client lands the change on the same beat
    const now = Math.ceil(this.step); let s0 = at === undefined || !isFinite(at) ? now : Math.round(at); if (s0 < now - 6) s0 = now; s0 = Math.ceil(s0 / 4) * 4;
    L.push({ k: key, s0, len: key === "boss" || key === "under" ? 16 : ZONE_FADE }); if (L.length > 4) L.splice(0, L.length - 4); this.mix = ARR[key]; this.note("zone:" + key, s0);
  }
  zoneSnap() { const l = this.zl[this.zl.length - 1]; this.zl = [{ k: l.k, s0: -1e9, len: 0 }]; this.zp = null; }
  // a zone change is coming at step `at` (known in advance: solo cycle target / co-op countdown): fill + riser in the bar before it
  prepZone(at) { at = Math.ceil(Math.round(at) / 4) * 4; if (this.prep !== at) { this.prep = at; this.note("prep", at); } }
  // weights of the arrangement layers at step s (sum = 1): each layer fades in over [s0, s0+len] and fades out everything before it
  zoneWeights(s, out, prune) {
    const L = this.zl; out.length = 0; let rest = 1;
    for (let i = L.length - 1; i >= 0 && rest > 1e-4; i--) { const l = L[i], f = i === 0 ? 1 : l.len <= 0 ? (s >= l.s0 ? 1 : 0) : smoothstep(l.s0, l.s0 + l.len, s); if (f <= 0) continue; out.push(l.k, rest * f); rest *= 1 - f; }
    if (prune && L.length > 1 && s >= L[L.length - 1].s0 + L[L.length - 1].len + 1) this.zl = [L[L.length - 1]]; // finished: drop the old layers
    return out;
  }
  zoneInfo(s) { s = s === undefined ? this.step : s; const w = this.zoneWeights(s, []), o = {}; for (let i = 0; i < w.length; i += 2) o[w[i]] = +(o[w[i]] || 0) + +w[i + 1].toFixed(3);
    return { step: Math.round(this.step), playing: this.playing, k: this.zl[this.zl.length - 1].k, layers: this.zl.map((l) => ({ k: l.k, s0: l.s0, len: l.len })), w: o, prep: this.prep, lp: this.ctx ? Math.round(this.mlp.frequency.value) : 0, trim: this.ctx ? +this.mz.gain.value.toFixed(3) : 1, rage: this.rageOn }; }
  // one arrangement's notes for this step, scaled by its weight; voices shared by two arrangements merge (no doubling)
  pattern(A, step, w, E) {
    const s = step % 16, bar = Math.floor(step / 16), ch = CHORDS[bar % 4], inten = this.intensity, br = ((ch.root % 12) + 12) % 12;
    if (A.kick[s]) E("kick", 0, w * (A.kv || 1));
    if (A.sn && (s === 4 || s === 12)) E("snare", 0, w * A.sn);
    if (A.roll && bar % 2 === 1 && s >= 13) E("snare", 1, w * 0.35);
    const hv = A.hv || 1;
    if (A.hats === 16 || (A.hats && inten > 0.6)) E(s % 4 === 2 ? "hatO" : "hat", 0, w * hv * (s % 2 ? 0.22 : 0.4));
    else if (A.hats === 8 && s % 2 === 0) E(s % 4 === 2 ? "hatO" : "hat", 0, w * hv * 0.35);
    if (A.bass && (A.kick[s] || (s === 14 && bar % 2))) E("bass", br, w * A.bass, s === 0 ? 3.5 : 2, A.drive, A.glide && s === 14 ? -5 : 0);
    if (A.cow && COW[s] !== null && (inten > 0.25 || A.cow > 1 || bar % 2 === 0)) E("cow", COW[s], w);
    if (A.arp && (inten > 0.15 || A.arp > 1)) E("arp", ch.tones[step % 3] + (s % 8 >= 4 ? 12 : 0), w * (A.av || 1));
    if (A.pad && s === 0) E("pad", 0, w * A.pad);
    if (A.lead && LEAD[s] !== null && (A.lead > 1 || (bar % 4 >= 2 && inten > 0.4))) E("lead", ch.root + LEAD[s], w);
    if (A.drone && s === 0) E("drone", br, w);
    if (A.chip && s % 2 === 1) E("chip", ch.tones[(step >> 1) % 3] + 24, w);
    if (A.drip) { const d = DRIP[s + (bar % 2) * 16]; if (d) E("drip", ch.root + d + 12, w); }
    if (A.keys && (A.kh ? s === 8 && bar % 2 === 1 : (s === 2 || s === 6 || s === 10 || s === 14) && (s !== 14 || bar % 2 === 0))) E("keys", 0, w * A.keys);
    if (A.mbox) { const d = MBOX[s + (bar % 2) * 16]; if (d !== null) E("mbox", ch.root + d + 12, w * A.mbox); }
    if (A.sonar && s === 0 && bar % 2 === 0) E("sonar", ch.root + 24, w);
  }
  schedule(step, t) {
    const s = step % 16, bar = Math.floor(step / 16), ch = CHORDS[bar % 4], W = this.zoneWeights(step, this._zw || (this._zw = []), true);
    const ev = this._ev || (this._ev = new Map()); ev.clear();
    const E = (voice, n, v, a, b, c) => { if (v < 0.02) return; const k = voice + ":" + n, o = ev.get(k); if (o) { o.v += v; o.bw += (b || 0) * v; if (c) o.c = c; return; } ev.set(k, { voice, n, v, a, bw: (b || 0) * v, c }); };
    // continuous zone colour (lowpass in log space, trim, sends), applied on the step's audio time
    let lp = 0, trim = 0, rv = 0, dl = 0;
    for (let i = 0; i < W.length; i += 2) { const A = ARR[W[i]], w = W[i + 1]; this.pattern(A, step, w, E); lp += Math.log(A.lp) * w; trim += A.trim * w; rv += A.rv * w; dl += A.dl * w; }
    if (this.ctx) { const z = this.zp || (this.zp = { lp: 0, trim: 0, rv: 0, dl: 0 }); lp = Math.exp(lp);
      if (Math.abs(z.lp - lp) > 1 || Math.abs(z.trim - trim) > 0.003 || Math.abs(z.rv - rv) > 0.005 || Math.abs(z.dl - dl) > 0.005) { const tc = this.zl.length > 1 ? 0.06 : 0.02;
        this.mlp.frequency.setTargetAtTime(lp, t, tc); this.mz.gain.setTargetAtTime(trim, t, tc); this.mrvG.gain.setTargetAtTime(rv * 0.5, t, tc); this.mdlG.gain.setTargetAtTime(dl, t, tc); z.lp = lp; z.trim = trim; z.rv = rv; z.dl = dl; } }
    // known zone change ahead: snare fill + riser in the last bar, crash on the change downbeat
    const pd = this.prep - step;
    if (this.prep >= 0) {
      if (pd === 16) this.riser(t, this.stepDur * 16);
      if (pd > 0 && pd <= 4) E("snare", 2, 0.22 + 0.11 * (4 - pd)); else if (pd > 4 && pd <= 8 && pd % 2 === 0) E("snare", 2, 0.2);
      if (pd === 0) this.crashCym(t); if (pd < -1) this.prep = -1;
    }
    if (s === 0) this.rageOn = this.rage; // boss enrage layer switches on bar lines
    if (this.rageOn) { if (s % 2) E("hat", 0, 0.2); if (bar % 2 === 1 && s >= 12) E("snare", 1, 0.3); if (s % 4 === 3) E("arp", ch.tones[(step + 2) % 3] + 24, 0.7); }
    // co-op RUSH layer: 16th hats, octave arp and a stab lead on top of whatever the zone plays
    if (this.rush) { E(s % 8 === 6 ? "hatO" : "hat", 1, s % 2 ? 0.2 : 0.32); E("arp", ch.tones[(step + 1) % 3] + 12, 1); if (s % 4 === 2) E("cow", ch.root + 7, 1);
      if (s % 8 === 0) E("lead", ch.root + 12, 1); if (s === 0) E("snare", 1, 0.5); }
    for (const o of ev.values()) {
      const v = Math.min(1.25, o.v), sd = this.stepDur;
      switch (o.voice) {
        case "kick": this.kick(t, Math.min(1, v)); break;
        case "snare": this.snare(t, v); break;
        case "hat": case "hatO": this.hat(t, v, o.voice === "hatO"); break;
        case "bass": this.bass(t, F1 * st(o.n), sd * o.a, o.bw / o.v, Math.min(1, v), o.c); break;
        case "cow": this.cowbell(t, F4 * st(o.n), Math.min(1, v)); break;
        case "arp": this.arp(t, F4 * st(o.n), Math.min(1, v)); break;
        case "pad": this.pad(t, ch.tones.map((x) => F3 * st(x)), sd * 16, Math.min(1, v)); break;
        case "lead": this.lead(t, F4 * st(o.n), sd * 1.6, Math.min(1, v)); break;
        case "drone": this.drone(t, F1 * 2 * st(o.n), sd * 16, Math.min(1, v)); break;
        case "chip": this.chip(t, F4 * st(o.n), Math.min(1, v)); break;
        case "drip": this.drip(t, F4 * st(o.n), Math.min(1, v)); break;
        case "keys": this.keys(t, ch.tones.map((x) => F3 * st(x + 12)), Math.min(1, v)); break;
        case "sonar": this.sonar(t, F4 * st(o.n), Math.min(1, v)); break;
        case "mbox": this.mbox(t, F4 * st(o.n), Math.min(1, v)); break;
      }
    }
  }
}
