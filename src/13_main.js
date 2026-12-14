// ===== rendering =====
const ENV = { cx: 0, cy: 0, cz: 0, snapX: 0, snapY: 0, ambSky: new Float32Array(3), ambGnd: new Float32Array(3), dirDir: new Float32Array([0.32, -0.9, 0.28]), dirCol: new Float32Array(3), fog0: 2, fog1: 30,
  fogCol: new Float32Array(3), time: 0, bakeMul: 1, flick: new Float32Array(4), affine: 1, caustic: 0, emBoost: 1 };
const _vmw = m4.create(), _tm = m4.create(), _tm2 = m4.create(), _clip = [0, 0, 0, 0];
let KICK = 0;
function setupEnv(ex, ey, ez) {
  const L = S.L, th = L.th, t = S.time, lt = S.ltK;
  ENV.cx = ex; ENV.cy = ey; ENV.cz = ez; ENV.snapX = R.W * 0.42; ENV.snapY = R.H * 0.42; ENV.time = t;
  for (let i = 0; i < 3; i++) { ENV.ambSky[i] = th.ambSkyRGB[i] * (1 + lt * 2.2); ENV.ambGnd[i] = th.ambGndRGB[i] * (1 + lt * 1.2); ENV.fogCol[i] = th.fogRGB[i] * (1 + lt * 1.6); }
  ENV.fog0 = th.fog[0]; ENV.fog1 = th.fog[1];
  if (L.ti === 6) ENV.dirCol.set([0.05, 0.16, 0.2]); else if (L.ti === 7) ENV.dirCol.set([0.9 * lt * 1.4, 0.95 * lt * 1.4, 1.0 * lt * 1.6]); else ENV.dirCol.set([0, 0, 0]);
  const f1 = vnoise(t * 9, 3.7, 11, 0) > 0.74 ? 0.12 : 0.93 + 0.07 * Math.sin(t * 110), f2 = 0.88 + 0.12 * Math.sin(t * 31) * Math.sin(t * 3.1), f3 = 0.5 + 0.95 * KICK, f4 = vnoise(t * 6, 9.1, 5, 0) > 0.47 ? 0.05 : 1;
  ENV.flick[0] = f1; ENV.flick[1] = f2; ENV.flick[2] = f3; ENV.flick[3] = f4; ENV.bakeMul = 1;
  if (S.lightsOut) { const k = vnoise(t * 14, 1.3, 3, 0) > 0.5 ? 1 : 0.15; ENV.bakeMul = k; for (let i = 0; i < 4; i++) ENV.flick[i] *= k; }
  ENV.caustic = th.caustic || 0; ENV.emBoost = 1; ENV.affine = 1;
  cassEnvApply(); // КАССЕТНИК VHS scenes (stateless override, nothing to reset)
}
let _uiTickN = 0, _uiFull = false;
function uiThrottle() {
  // The mobile HUD is a 2D canvas; its JS calls are cheap, but the actual rasterization/compositing is not
  // captured by renderMs. Keep input/3D at frame rate; on slow devices repaint the HUD at ~15 Hz, on fast
  // ones every frame. The 40/50 Hz band is hysteresis so the mode does not flip back and forth.
  if (!TOUCH.on || !SETTINGS.touchLite || S.mode !== "play" || UI.scr) { uiFrame(); return; }
  if (S.fps >= 50) _uiFull = true; else if (S.fps > 0 && S.fps < 40) _uiFull = false;
  if (_uiFull || (_uiTickN++ & 3) === 0) uiFrame();
}
function render() {
  const L = S.L; if (!L) return; const t = S.time; const direct = !!(TOUCH.on && SETTINGS.touchLite);
  if (S.noScene) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); uiThrottle(); return; } // ?noscene: isolate UI/browser cost from the 3D scene
  KICK = AUDIO.ok() && AUDIO.playing ? AUDIO.kickEnv() : Math.exp(-(S.steps % 4) * STEP_DUR * 7);
  const sh = SETTINGS.shake ? S.trauma * S.trauma : 0, nt = S.real * 22, dk = P.dead ? Math.min(1, S.deadT * 1.5) : 0;
  const ex = P.x + CAM.ox + CAM.ix, ez = P.z + CAM.oz + CAM.iz, ey = P.cy + CAM.oy + CAM.iy + P.eyeCur - dk * 1.25 - P.land * 0.5 + (Math.abs(Math.sin(P.bob)) * 0.045 - 0.02) * P.bobAmp + noise1(nt, 4) * 0.06 * sh;
  const cw = R.camW; m4.fromTY(cw, ex, ey, ez, P.yaw + noise1(nt, 1) * 0.05 * sh); m4.rotX(cw, P.pitch + noise1(nt, 2) * 0.045 * sh); m4.rotZ(cw, P.roll + noise1(nt, 3) * 0.055 * sh + dk * 0.6);
  m4.invRigid(R.view, cw);
  const asp = R.W / R.H, fovH = Math.min(100, SETTINGS.fov + clamp((P.speed - 9) * 0.7, 0, 5)), vf = vfovFromH(fovH, asp);
  m4.perspective(R.proj, vf, asp, 0.05, 150); m4.mul(R.vp, R.proj, R.view); m4.perspective(R.vmProj, vf, asp, 0.01, 20); m4.mul(R.vmVP, R.vmProj, R.view);
  setupEnv(ex, ey, ez); selectLights(ex, ey, ez, L, S.trans, ENV.flick);
  // fill batches
  R.cube.clear(); R.add.clear();
  for (const e of EN) drawEnemy(e);
  if (NET.run) drawCoop();
  if (S.boss && !S.boss.gone) poseBoss(1);
  drawVoxels(); drawPicks(); drawTape(); drawShopAim(); if (L.ti === 6) drawFauna(); drawParts(); drawTracers(); drawBeams(); drawGrens(); drawRockets(); drawStatics(); drawBossFX(); if (L.ti === 7) drawRain();
  // scene; the light mobile path draws straight to the (small) canvas, while the full path renders HDR into rtS and composites
  gl.bindFramebuffer(gl.FRAMEBUFFER, direct ? null : R.rtS.fbo); gl.viewport(0, 0, R.W, R.H);
  gl.clearColor(ENV.fogCol[0], ENV.fogCol[1], ENV.fogCol[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, TEX_ARRAY);
  const pW = WV.on ? R.pWw : R.pW, pI = WV.on ? R.pIw : R.pI;
  if (L.ti === 7 || L.open) { gl.depthMask(false); setCommon(pW, R.vp, ENV); m4.fromTY(_tm, ex, ey, ez, t * 0.004); m4.scale(_tm, 70, 70, 70); pW.m("u_model", _tm); pW.f1("u_skyMode", 1); pW.f1("u_emBoost", 1.25 + S.ltK * 4); pW.f2("u_uvScroll", t * 0.006, t * 0.002); if (L.open) pW.f3("u_tint", 0.6, 0.35, 0.75); else pW.f3("u_tint", 0.7, 0.62, 0.55); drawMesh(R.sky); gl.depthMask(true); }
  setCommon(pW, R.vp, ENV); drawMesh(L.mesh);
  setCommon(pI, R.vp, ENV); R.cube.draw();
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  setCommon(pW, R.vp, ENV);
  if (L.waterMesh) { pW.f1("u_alpha", L.water.alpha); pW.f2("u_uvScroll", t * 0.03, t * 0.017); drawMesh(L.waterMesh); }
  waterDraw(ex, ey, ez, Math.min(0.05, S.rawDt || 0.016));
  gl.blendFunc(gl.ONE, gl.ONE); setCommon(R.pA, R.vp, ENV); R.add.draw();
  gl.disable(gl.BLEND); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
  lookPreviewRender();
  if ((S.mode === "play" || S.mode === "pause") && !P.dead && !S.hideVM) drawViewModel();
  uiThrottle();
  if (!direct) postProcess();
}
function drawViewModel() {
  const breaking = WP.breakT > 0 && WP.breakWi !== undefined, vi = breaking ? WP.breakWi : WP.cur, w = R.weapons[vi], pW = R.pW; vmMatrix(_vm); m4.mul(_vmw, R.camW, _vm);
  setCommon(pW, R.vmVP, ENV); probeAt(S.L, P.x, P.z, _probe); pW.f3("u_addLight", _probe[0] * 0.5 + 0.1, _probe[1] * 0.5 + 0.1, _probe[2] * 0.5 + 0.11); pW.f2("u_fog", 60, 80);
  const ts = S.time - WP.lastShot, lk = myLook();
  const bp = breaking ? 1 - WP.breakT / WEAPON_BREAK_DUR : 0;
  for (let pi = 0; pi < w.parts.length; pi++) {
    const part = w.parts[pi];
    let M = _vmw;
    if (breaking) {
      const q = pi - (w.parts.length - 1) * 0.5, f = smoothstep(0, 1, bp), fall = f * f;
      _tm.set(_vmw); m4.translate(_tm, q * 0.38 * f, -(0.06 + (pi % 3) * 0.06) * fall, (pi % 2 ? 0.18 : -0.12) * f);
      m4.rotX(_tm, (pi % 2 ? 1 : -1) * 1.8 * f); m4.rotZ(_tm, (q % 2 ? -1 : 1) * 2.2 * f);
      const s = 1 - smoothstep(0.15, 0.72, bp) * 0.8; m4.scale(_tm, s, s, s); M = _tm;
    } else if (part.pump) { let k = WP.cur === 1 && ts > 0.22 && ts < 0.46 ? Math.sin((Math.PI * (ts - 0.22)) / 0.24) : 0; if (WP.rel > 0) k = Math.max(k, Math.abs(Math.sin((1 - WP.rel / WP.relDur) * Math.PI * 4)) * 0.5); _tm.set(_vmw); m4.translate(_tm, 0, 0, 0.09 * k); M = _tm; }
    else if (part.bolt) { let k = WP.cur === 4 && ts < 0.07 ? 1 - ts / 0.07 : 0; if (WP.rel > 0) { const q = 1 - WP.rel / WP.relDur; k = Math.max(k, q > 0.62 && q < 0.86 ? Math.sin((Math.PI * (q - 0.62)) / 0.24) : 0); } _tm.set(_vmw); m4.translate(_tm, 0, 0, 0.07 * k); M = _tm; }
    pW.m("u_model", M); const c = part.t === 1 ? S.pal[0] : part.t === 2 ? PCOLORS[lk.g] || S.pal[1] : null;
    if (part.t === 3) { const b = BODY_COLORS[lk.b] || BODY_COLORS[0]; pW.f3("u_tint", b[0] * 1.45, b[1] * 1.45, b[2] * 1.45); pW.f1("u_emBoost", 1); }
    else if (part.t === 4) { pW.f3("u_tint", RAIL_COL[0], RAIL_COL[1], RAIL_COL[2]); pW.f1("u_emBoost", 1 + WP.chg * 2.5 + KICK * 0.3 + (S.time - WP.lastShot < 0.15 ? 2 : 0)); } // NEON RAIL coils: brighter with the charge
    else if (c) { pW.f3("u_tint", c[0], c[1], c[2]); pW.f1("u_emBoost", 1 + KICK * 0.5); } else { pW.f3("u_tint", 1, 1, 1); pW.f1("u_emBoost", 1); }
    drawMesh(part.m);
  }
  const glow = WP.cur === 2 && WP.chg > 0;
  if (WP.flashes.length || glow) {
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); R.vmAdd.clear();
    const m = w.muzzle, mx = _vm[0] * m[0] + _vm[4] * m[1] + _vm[8] * m[2] + _vm[12], my = _vm[1] * m[0] + _vm[5] * m[1] + _vm[9] * m[2] + _vm[13], mz = _vm[2] * m[0] + _vm[6] * m[1] + _vm[10] * m[2] + _vm[14];
    const rail = WP.cur === 2, p0 = rail ? RAIL_COL : S.pal[0], p1 = rail ? RAIL_COL : S.pal[1];
    if (glow) { const k = WP.chg; for (let j = 0; j < 2; j++) { const s = (0.03 + k * 0.09) * (j ? 1.8 : 1); m4.fromTY(_tm2, mx, my, mz - 0.01, 0); m4.rotZ(_tm2, S.time * (j ? -9 : 14)); m4.scale(_tm2, s, s, 1); m4.mul(_tm, R.camW, _tm2);
      R.vmAdd.push(_tm, j ? RAIL_COL[0] : 1, j ? RAIL_COL[1] : 1, j ? RAIL_COL[2] : 1, (j ? 1.2 : 2.4) * (0.4 + 0.6 * k), 0, 0, 0, T.flash); } }
    for (const f of WP.flashes) {
      const k = f.t / f.max, s = f.s * (0.7 + 0.5 * k);
      for (let j = 0; j < 2; j++) { m4.fromTY(_tm2, mx, my, mz - 0.02, 0); m4.rotZ(_tm2, f.rot + j * 0.785); m4.scale(_tm2, s * (j ? 1.5 : 1), s * (j ? 0.35 : 1), 1); m4.mul(_tm, R.camW, _tm2);
        R.vmAdd.push(_tm, j ? p1[0] : 1, j ? p1[1] : 1, j ? p1[2] : 1, (j ? 2.2 : 3.2) * k, 0, 0, 0, T.flash); }
      m4.fromTY(_tm2, mx, my, mz - 0.03, 0); m4.scale(_tm2, s * 2.6, s * 2.6, 1); m4.mul(_tm, R.camW, _tm2); R.vmAdd.push(_tm, p0[0], p0[1], p0[2], 0.9 * k, 0, 0, 0, T.flash);
    }
    setCommon(R.pA, R.vmVP, ENV); R.pA.f2("u_fog", 60, 80); R.vmAdd.draw(); gl.disable(gl.BLEND); gl.depthMask(true);
  }
  pW.use(); pW.f3("u_addLight", 0, 0, 0); pW.f3("u_tint", 1, 1, 1); pW.f1("u_emBoost", 1); pW.m("u_model", R.ident);
}
function uploadUI() {
  if (!UI.cv) return;
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, R.uiTex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, UI.cv); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
}
function postProcess() {
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  // Light touch profile: one scene + UI fetch, no bloom/CRT/VHS/water. This is the difference between a
  // software WebGL driver spending its frame in COMP_FS and staying playable; effects stay one switch away.
  if (TOUCH.on && SETTINGS.touchLite) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, R.outW, R.outH);
    const p = R.pLite; p.use(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, R.rtS.tex); p.i1("u_scene", 1);
    uploadUI(); p.i1("u_ui", 3); p.f2("u_uiRes", UI.W, UI.H); p.f1("u_uiK", UI.k); p.f2("u_out", R.outW, R.outH);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0); return;
  }
  const th = S.L.th;
  gl.bindFramebuffer(gl.FRAMEBUFFER, R.rtA.fbo); gl.viewport(0, 0, R.bw, R.bh);
  if (TOUCH.on && !SETTINGS.mobileBloom) { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
  else {
    R.pBright.use(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, R.rtS.tex); R.pBright.i1("u_src", 1); R.pBright.f2("u_texel", 1 / R.W, 1 / R.H); R.pBright.f1("u_thr", 0.7); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!window.__TEST_FAST) {
      R.pBlur.use(); R.pBlur.i1("u_src", 1);
      for (let i = 0; i < 2; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, R.rtB.fbo); gl.bindTexture(gl.TEXTURE_2D, R.rtA.tex); R.pBlur.f2("u_dir", (1 + i * 1.5) / R.bw, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, R.rtA.fbo); gl.bindTexture(gl.TEXTURE_2D, R.rtB.tex); R.pBlur.f2("u_dir", 0, (1 + i * 1.5) / R.bh); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, R.outW, R.outH);
  const p = WV.on ? R.pCompW : R.pComp; p.use(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, R.rtS.tex); p.i1("u_scene", 1); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, R.rtA.tex); p.i1("u_bloom", 2);
  p.f2("u_res", R.W, R.H); p.f2("u_out", R.outW, R.outH);
  const rk = NET.run ? coopRushK() : 0, rp = rk * (0.6 + 0.4 * KICK); // RUSH: neon pulse + heavier CRT
  const cp = cassPost();
  p.f1("u_ca", SETTINGS.ca ? 0.55 + KICK * 0.5 + S.hurt * 1.5 + rp * 1.6 + cp.ca : 0); p.f1("u_bloomAmt", th.bloom * (1 + KICK * 0.25 + rp * 0.9)); p.f1("u_contrast", th.contrast * (1 + rk * 0.08)); p.f1("u_pivot", th.pivot || 0.42); p.f1("u_sat", th.sat * (1 + rk * 0.45) * cp.s); p.f1("u_expo", 1 + KICK * 0.06 + S.ltK * 0.3 + rp * 0.12);
  p.f1("u_vig", 0.5 + rk * 0.25); p.f1("u_scan", SETTINGS.scan ? 0.16 + rk * 0.14 : rk * 0.1); p.f1("u_hurt", S.hurt * 0.85 + (P.hp < 30 && !CR.downed && S.mode === "play" ? 0.12 + 0.08 * Math.sin(S.real * 6) : 0)); p.f1("u_flash", S.flash * 0.7);
  p.v3("u_flashCol", S.flashCol); p.f1("u_glitch", Math.max(S.glitch, cp.g)); p.f1("u_water", S.L.ti === 6 ? 1 : 0); p.f1("u_time", S.real); p.f1("u_flood", S.flood); waterPost(p); p.v3("u_tintCol", th.tintRGB);
  // pixel UI layer
  uploadUI(); p.i1("u_ui", 3); p.f2("u_uiRes", UI.W, UI.H); p.f1("u_uiK", UI.k); p.f1("u_uiFx", SETTINGS.vhs ? 1 : 0); p.f1("u_uiScan", SETTINGS.scan ? 1 : 0);
  const vhs = UI.scr === "pause" || UI.scr === "net" || ((UI.scr === "settings" || UI.scr === "controls") && S.mode === "pause") ? (NET.run ? 0.22 : 0.6) : UI.scr === "over" ? 0.45 : 0;
  const vk = Math.max(vhs, tapeK() * 0.85, cp.v); p.f1("u_vhs", SETTINGS.vhs ? vk : vk * 0.35); p.f1("u_menu", SETTINGS.vhs && (S.mode === "menu" || S.mode === "lobby") ? 1 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0);
}
// instance statistics of a batch range (tests: silhouettes, glow parts, colours)
function batchShape(B, n0) {
  const d = B.data, bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], cols = [], ctr = []; let eyes = 0, glow = 0, bone = 0;
  for (let i = n0; i < B.n; i++) { const o = i * INST, em = d[o + 19];
    for (let a = 0; a < 3; a++) { const e = (Math.abs(d[o + a]) + Math.abs(d[o + 4 + a]) + Math.abs(d[o + 8 + a])) / 2, c = d[o + 12 + a]; bb[a] = Math.min(bb[a], c - e); bb[a + 3] = Math.max(bb[a + 3], c + e); }
    if (em >= 4) eyes++; else if (em > 0) glow++; if (d[o + 23] === T.bone) bone++; cols.push([+d[o + 16].toFixed(3), +d[o + 17].toFixed(3), +d[o + 18].toFixed(3), +em.toFixed(2)]); ctr.push([+d[o + 12].toFixed(3), +d[o + 13].toFixed(3), +d[o + 14].toFixed(3)]); }
  return { n: B.n - n0, eyes, glow, bone, bb: bb.map((v) => +v.toFixed(3)), cols, ctr };
}
// ===== HUD helpers (the HUD itself lives in 18_hud.js and is drawn on the UI canvas) =====
const css = (c, a = 1) => `rgba(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0},${a})`;
function project(x, y, z, out) { const m = R.vp; const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15]; if (cw < 0.1) return false; out[0] = (cx / cw * 0.5 + 0.5) * R.W; out[1] = (1 - (cy / cw * 0.5 + 0.5)) * R.H; return true; }
// ===== game flow <-> screens =====
function lockPointer() {
  if (TOUCH.on || window.__TEST || document.pointerLockElement === canvas || UI.capture.pending) return;
  const id = ++UI.capture.id;
  UI.capture.pending = true;
  const failed = (error) => { if (id !== UI.capture.id) return; UI.capture.pending = false; if (error) UI.capture.failT = performance.now(); uiSyncFocus(); };
  const request = (raw) => {
    if (id !== UI.capture.id || S.mode !== "play" || UI.scr) { failed(); return; }
    try {
      const result = raw ? canvas.requestPointerLock({ unadjustedMovement: true }) : canvas.requestPointerLock();
      UI.capture.promised = !!(result && result.then);
      if (UI.capture.promised) result.then(() => { if (id === UI.capture.id) { UI.capture.pending = false; uiSyncFocus(); } }).catch((error) => {
        if (id !== UI.capture.id) return;
        if (raw && error.name === "NotSupportedError") { UI.capture.raw = false; request(false); } else failed(error);
      });
    } catch (error) {
      if (raw && error.name === "NotSupportedError") { UI.capture.raw = false; request(false); } else failed(error);
    }
  };
  // Chromium rate-limits pointer lock requests: once raw input is known to be unsupported, ask only once per capture
  request(UI.capture.raw !== false);
}
// in co-op the world keeps running while the menu is open (it is only an overlay)
function pauseGame() { if (S.mode !== "play") return; S.mode = "pause"; uiClearInput(); uiGo("pause"); if (!NET.run) AUDIO.pauseFx(true); if (document.pointerLockElement) document.exitPointerLock(); }
function resumeGame() { if (S.mode !== "pause") return; AUDIO.pauseFx(false); S.mode = "play"; uiClearInput(); uiGo(null); lockPointer(); }
// back to the main menu (solo quit or leaving a co-op room)
function toMenu() {
  upReset();
  if (document.pointerLockElement) document.exitPointerLock();
  if (NET.run) coopEndRun(); else bossLaserOff(); railChargeSnd(false); S.mode = "menu"; EN.length = 0; S.boss = null; S.bossSeq = null; S.wave = null; S.flood = 0; S.floodY = 0; S.hideVM = false; S.lightsOut = 0; S.victory = null; tapeReset();
  coinsReset(); S.shop = null; wClearItems(WP); S.rockets.length = 0; SHOP.aim = null; SHOP.wasIn = false; // run-only economy: nothing survives the run
  if (AUDIO.ctx) { AUDIO.pauseFx(false); AUDIO.stopMusic(); AUDIO.rush = false; AUDIO.setUnderwater(false); AUDIO.setAmbience("none"); }
  resetPlayer(28, 28, 0); changeLevel(0, { keep: { x: 28, z: 28 }, quiet: true }); uiGo("main");
}
function applySettings(key) { if (key === "lang") langSet(SETTINGS.lang); if (key === "res") resize(true); if (key === "uiSize") uiResize(); if (key === "touchFull") touchFullscreen(!!SETTINGS.touchFull); if (key === "mobileBloom" && SETTINGS.mobileBloom) { SETTINGS.touchLite = false; if (typeof touchLiteMode === "function") touchLiteMode(); resize(true); } if (key === "touchLite") { if (SETTINGS.touchLite) SETTINGS.mobileBloom = false; if (typeof touchLiteMode === "function") touchLiteMode(); resize(true); } if (key === "music" || key === "sfx" || key === "alarm" || key === "sting") { applyVolumes(); if (key === "alarm" && AUDIO.ctx) AUDIO.lowHpPreview(); if (key === "sting" && AUDIO.ctx) AUDIO.stingPreview(); } saveSettings(); }
// debug mutes are session-only: SETTINGS (and the saved volumes) stay untouched
function applyVolumes() { const m = DEBUG_MENU.mute; AUDIO.setVolumes(m.music ? 0 : SETTINGS.music, m.sfx ? 0 : SETTINGS.sfx, SETTINGS.alarm, SETTINGS.sting); }
// ===== boot =====
let lastT = 0, fpsAcc = 0, fpsN = 0;
// frame trace for smoothness tests / net debug: preallocated ring, no per-frame allocations
const TRACE = { on: false, n: 0, cap: 0, w: 16, buf: null, rid: 0, noRender: false, pressAt: -1, key: "KeyW" };
function traceFrame(now, f0) {
  if (TRACE.n >= TRACE.cap) return; const b = TRACE.buf, o = TRACE.n++ * TRACE.w, cw = R.camW;
  let r = NET.run ? CR.rp.get(TRACE.rid) : null; if (NET.run && !r) for (const q of CR.rp.values()) { r = q; break; }
  b[o] = now; b[o + 1] = f0; b[o + 2] = performance.now() - f0; b[o + 3] = P.x + CAM.ox + (CAM.ix || 0); b[o + 4] = cw[13]; b[o + 5] = P.z + CAM.oz + (CAM.iz || 0); b[o + 6] = P.yaw;
  b[o + 7] = NET.run ? CR.rtv || 0 : 0; b[o + 8] = r ? r.x : 0; b[o + 9] = r ? r.z : 0; b[o + 10] = NET.run ? CR.err : 0;
  b[o + 11] = performance.memory ? performance.memory.usedJSHeapSize : 0; b[o + 12] = NET.run ? CR.snapN : 0; b[o + 13] = NET.run ? sNow() : now; b[o + 14] = IN.keys.has("KeyW") ? 1 : 0; b[o + 15] = P.x;
}
function frame(now) {
  requestAnimationFrame(frame); const f0 = performance.now();
  const raw = Math.max(0.0001, (now - lastT) / 1000 || 0.016), rdt = Math.min(0.05, raw); lastT = now; S.rawDt = Math.min(0.25, raw);
  fpsAcc += raw; fpsN++; if (fpsAcc > 0.5) { S.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  netUpdate();
  if (typeof autoQuality === "function") autoQuality(rdt);
  if (S.manual) return;
  if (TRACE.on && TRACE.n === TRACE.pressAt) { IN.keys.add(TRACE.key); IN.hit.add(TRACE.key); } // input-latency probe: key goes down exactly at a frame start
  const t0 = performance.now(); tick(rdt); const t1 = performance.now(); if (!TRACE.noRender) render(); const t2 = performance.now(); S.tickMs = t1 - t0; S.renderMs = t2 - t1;
  if (SETTINGS.touchPerf) { const g0 = performance.now(); try { gl.finish(); } catch (e) {} S.gpuMs = performance.now() - g0; }
  if (TRACE.on) traceFrame(now, f0);
}
const BUILD = (document.querySelector('meta[name="lr-build"]') || {}).content || "";
let buildChecked = -1e9;
function checkBuild(force) {
  if (!BUILD || NET.run || S.mode === "play" || S.mode === "pause" || location.protocol === "file:") return; // file:// solo has no /version endpoint (fetch would be a CORS error)
  const now = performance.now(); if (!force && now - buildChecked < 60000) return; buildChecked = now;
  fetch("version?t=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).then((v) => {
    v = (v || "").trim(); if (v && v !== BUILD) { const u = new URL(location.href); u.searchParams.set("v", v); location.replace(u.href); }
  }).catch(() => {});
}
function boot() {
  window.__TEST = /[?&]test/.test(location.search); S.noScene = /[?&]noscene(?:[=&]|$)/.test(location.search);
  // ?test is intentionally a fast software-rendering profile.  Add &full to
  // request the expensive production bloom/resolution path for visual checks.
  window.__TEST_FAST = window.__TEST && !/[?&]full(?:[=&]|$)/.test(location.search);
  loadSettings(); lookLoad(); try { document.documentElement.lang = LANG; } catch (e) {} initGL(); touchInit(); buildTextures(); initRenderer();
  f11Bind(); bindInput(); uiBind(); addEventListener("resize", () => resize(false));
  try { UI.f.name = localStorage.getItem("lr_name") || ""; UI.f.server = localStorage.getItem("lr_server") || ""; } catch (e) {}
  resetPlayer(28, 28, 0); changeLevel(0, { keep: { x: 28, z: 28 }, quiet: true }); S.pal = S.palT.map((c) => c.slice()); S.menuShift = 0;
  const qs = /[?&]room=([A-Za-z0-9]{5,6})/.exec(location.search); if (qs) { UI.f.code = qs[1].toUpperCase(); uiGo("join"); } else uiGo("main");
  requestAnimationFrame(frame);
  console.log("LIMINAL//RUSH build", BUILD || "dev");
  setInterval(checkBuild, 60000); checkBuild();
  window.G = { S, P, EN, WP, R, ENV, THEMES, AUDIO, LOC, BALANCE, FEED, SHOP, PAL, feed: (t, col) => hudFeed(t, col), menu: () => toMenu(), cy: () => uiCY(), start: () => startGame(), setLevel: (ti) => changeLevel(ti), wave: () => startWave(), boss: (kind) => { S.bossForce = kind || null; S.cyc.count = S.cyc.bossAt - 1; doShift(); },
    // КАССЕТНИК: info / jump to a phase (solo) / model statistics of the current pose
    cass: { X: CASS_X, info: () => cassInfo(), phase: (ph) => (NET.run ? false : cassJump(S.boss, ph, CASS_X)), rw: () => (CASS_H ? { count: CASS_H.count, n: CASS_H.n, span: rwSpan(CASS_H) } : null),
      shape: () => { const b = S.boss; if (!cassIs(b)) return null; const n0 = R.cube.n; poseBoss(1); const r = batchShape(R.cube, n0); r.n = R.cube.n - n0; R.cube.n = n0; return r; },
      post: () => Object.assign({}, cassPost()), env: () => ({ amb: Array.from(ENV.ambSky), fog: Array.from(ENV.fogCol), f1: ENV.fog1 }) },
    build: BUILD, checkBuild: () => checkBuild(true), debug: () => debugToggle(), cheats: netCheats,
    lang: { get: langGet, set: langSet, keys: LANG_KEYS.slice(), labels: Object.assign({}, LANG_LABELS) }, font: () => Object.keys(FONT),
    step: (sec, dt = 1 / 30) => { S.manual = true; const n = Math.round(sec / dt); for (let i = 0; i < n; i++) tick(dt); render(); return G.info(); },
    ticks: (sec, fn, dt = 1 / 30) => { S.manual = true; const n = Math.round(sec / dt); for (let i = 0; i < n; i++) { tick(dt); if (fn) fn(i); } }, // no render: long simulations
    renderNow: () => { render(); }, auto: () => { S.manual = false; },
    look: (yaw, pitch) => { P.yaw = yaw; P.pitch = pitch || 0; }, fire: (on) => { IN.mouse = on; }, key: (code, on) => { if (on) { IN.keys.add(code); IN.hit.add(code); } else IN.keys.delete(code); },
    god: (on) => { S.god = on; }, noSpawn: (on) => { S.noSpawn = on; }, hold: (on) => { if (NET.run) return netSend({ t: "dbg", cmd: "hold", on: !!on }); return sceneHold(S, !!on); }, clear: () => { EN.length = 0; }, spawn: (n, d = 6) => { for (let i = 0; i < n; i++) { const a = P.yaw + rand(-0.5, 0.5); const x = P.x - Math.sin(a) * d, z = P.z - Math.cos(a) * d; if (S.L.free(Math.floor(x), Math.floor(z))) spawnEnemy(0, x, z, false); } },
    net: { NET, CR, CAM,
      aim: () => { let best = null, bd = 1e9; for (const e of EN) { const d = Math.hypot(e.x - P.x, e.z - P.z); if (d < bd) { bd = d; best = e; } } if (!best) return false; const hy = best.hy || best.y + 1.2;
        P.yaw = Math.atan2(-(best.x - P.x), -(best.z - P.z)); P.pitch = Math.atan2(hy - 0.25 - (P.cy + P.eyeCur), bd); return true; },
      freeYaw: () => { let by = P.yaw, bt = -1; for (let i = 0; i < 16; i++) { const y = (i / 16) * TAU, h = traceShot(P.x, P.cy + 1, P.z, -Math.sin(y), 0, -Math.cos(y), 40); if (h.t > bt) { bt = h.t; by = y; } } P.yaw = by; P.pitch = 0; return bt; },
      dbg: (cmd, a) => netSend(Object.assign({ t: "dbg", cmd }, a || {})), send: (m) => netSend(m), info: () => ({ id: NET.id, code: NET.code, state: NET.state, host: NET.host, run: NET.run, rtt: Math.round(NET.rtt), age: Math.round(CR.age), err: +CR.err.toFixed(3),
      ti: S.L && S.L.ti, hashOk: S.L && S.L.hashOk, steps: +S.steps.toFixed(1), pos: [+P.x.toFixed(2), +P.y.toFixed(2), +P.z.toFixed(2)], hp: P.hp, downed: CR.downed, dead: CR.dead, spec: CR.spec, rp: [...CR.rp.values()].map((r) => ({ id: r.id, x: +r.x.toFixed(2), z: +r.z.toFixed(2), fl: r.fl })),
      en: EN.length, ne: CR.ne, boss: S.boss ? { st: S.boss.state, hp: S.boss.hp, max: S.boss.max, enr: !!S.boss.enraged, kind: S.boss.kind || "archon", ph: S.boss.phase, scr: S.boss.screenMode, slot: S.boss.cassetteSlot, atk: S.boss.attack, ti: S.L ? S.L.ti : -1, pms: S.boss.pms, pend: S.boss.pend } : null, rw: !!CR.cassRw, rwWin: CR.rwWin || null, ms: CR.ms, ru: CR.ru, sf: CR.sf, res: !!CR.results, def: !!CR.defeat, loop: CR.loop, pend: CR.pend ? CR.pend.ti : -1, wave: S.wave ? S.wave.phase : -1, votes: CR.votes.size, pings: CR.pings.length, swaps: CR.swaps, feed: FEED.map((f) => f.txt), tape: TAPE.on, frz: +tapeFreezeLeft().toFixed(2), mode: S.mode, recon: !!NET.recon }) },
    ui: { UI, get scr() { return UI.scr; }, items: () => UI.last.items, press: (id) => { UI.q.push({ t: "press", id }); }, key: (code, key) => { UI.q.push({ t: "key", code, key: key || "", ctrl: false, shift: false }); },
      set: (k, v) => { UI.f[k] = String(v); }, status: () => UI.status, check: () => uiCheck(), go: (s) => uiGo(s), texts: () => UI.last.boxes.map((b) => b.t), lobby: () => NET.room },
    trace: { start: (cap = 4000, rid = 0, noRender = false, pressAt = -1) => { TRACE.cap = cap; TRACE.n = 0; TRACE.rid = rid; TRACE.noRender = !!noRender; TRACE.pressAt = pressAt; if (!TRACE.buf || TRACE.buf.length < cap * TRACE.w) TRACE.buf = new Float64Array(cap * TRACE.w); TRACE.on = true; },
      stop: () => { TRACE.on = false; TRACE.noRender = false; return TRACE.n; }, get: () => ({ w: TRACE.w, n: TRACE.n, d: Array.from(TRACE.buf.subarray(0, TRACE.n * TRACE.w)) }) },
    water: { info: () => ({ on: WV.on, dx: +WV.dx.toFixed(4), dz: +WV.dz.toFixed(4), front: +WV.front.toFixed(2), crest: +WV.crest.toFixed(2), deep: +WV.deep.toFixed(2), base: +WV.base.toFixed(3), p: +WV.p.toFixed(3), tw: +WV.tw.toFixed(3), under: WV.under, camD: +WV.camD.toFixed(2), myD: +WV.myD.toFixed(2), floodY: +S.floodY.toFixed(2), flood: S.flood, ph: S.wave ? S.wave.phase : -9, yaw: S.wave ? S.wave.yaw : 0 }), h: (x, z) => wvH(x, z), d: (x, z) => wvD(x, z) },
    char: { get: () => ({ b: LOOK.b, g: LOOK.g, v: LOOK.v, set: LOOK.set, pose: LOOK.pose, bg: LOOK.bg, wpn: LOOK.wpn, cur: lookCur(), my: Object.assign({}, myLook()), pv: LOOK.pv, note: LOOK.note && LOOK.note.txt }),
      set: (o) => { for (const k of ["b", "g", "v"]) if (o[k] !== undefined) lookSetPart(k, o[k]); for (const k of ["pose", "bg", "wpn", "rot", "spin"]) if (o[k] !== undefined) LOOK[k] = o[k]; return lookCur(); }, load: () => { lookLoad(); return lookWant(); },
      stats: () => ({ cube: R.cube.n, pv: R.pv ? R.pv.n : 0 }),
      shape: (b, g, v, o) => { const n0 = R.cube.n; drawPlayerModel(R.cube, 0, 0, 0, 0, b, g, v, Object.assign({ ph: 0, spd: 0, pitch: 0, w: 1, slide: 0, downed: 0, swim: 0, hit: 0, em: 1.05, dc: 0, lr: 0.2, lg: 0.2, lb: 0.2, t: 1, fire: 0, pump: 0, under: false }, o || {})); const r = batchShape(R.cube, n0); R.cube.n = n0; return r; } },
    enemyShape: (k, st = 1, t = 0.25, strike = 0, x = 0, z = 0) => { const e = { kind: k, x, y: 0, z, yaw: 0, state: st, t, ph: 0, sw: 0, flash: 0, twA: 0, bob: 0, strike, hx: 0, hy: 0, hz: 0 }, n0 = R.cube.n, a0 = R.add.n; drawEnemy(e); const r = batchShape(R.cube, n0); R.cube.n = n0; R.add.n = a0; return r; },
    spawnK: (k, d = 6, side = 0) => { const a = P.yaw + side, x = P.x - Math.sin(a) * d, z = P.z - Math.cos(a) * d; const e = S.L.free(Math.floor(x), Math.floor(z)) ? spawnEnemy(k, x, z, false) : null; if (e) { e.state = 1; e.t = 0; e.atkCd = 99; } return !!e; },
    audio: { zone: (s) => AUDIO.zoneInfo(s), set: (k, at, inst) => { AUDIO.setZone(k, at, inst); return AUDIO.zoneInfo(); }, clock: () => ({ step: AUDIO.step, t0: AUDIO.t0, sd: AUDIO.stepDur, playing: AUDIO.playing, steps: S.steps, sp: AUDIO.songPos(), srv: NET.run ? (sNow() - CR.t0) / (AUDIO.stepDur * 1000) : null }),
      arr: () => { const o = {}; for (const k in ARR) o[k] = { lp: ARR[k].lp, trim: ARR[k].trim, rv: ARR[k].rv, dl: ARR[k].dl, voices: Object.keys(ARR[k]).filter((v) => !['lp', 'rv', 'dl', 'trim', 'kick', 'hv', 'av', 'drive', 'glide'].includes(v) && ARR[k][v]), kick: ARR[k].kick.reduce((a, b) => a + b, 0) }; return o; }, log: (on) => { AUDIO.log = on ? [] : null; AUDIO.clock = () => S.time; return true; }, get: () => (AUDIO.log || []).slice(), meter: () => AUDIO.meter(), vols: () => ({ music: AUDIO.musicVol, sfx: AUDIO.sfxVol, alarm: AUDIO.alarmVol, sting: AUDIO.stingVol, k: MUSIC_K, duck: AUDIO.ctx ? AUDIO.duck.gain.value : 1, trk: !!AUDIO.trk, hp: SND.hp, frz: tapeFreezeLeft(), was: TAPE.was }), sting: (k) => AUDIO.sting(k) },
    shop: { info: () => { const a = shopActive(); return { active: !!a, at: a ? a.at : -1, end: a ? a.end : -1, left: +shopLeft().toFixed(2), ti: S.L && S.L.ti, slots: S.L && S.L.shop ? S.L.shop.map((q) => ({ k: q.k, i: q.i, x: q.x, z: q.z })) : [],
        shopIn: S.cyc ? S.cyc.shopIn : -1, shops: S.cyc ? S.cyc.shops : 0, sp: NET.run ? CR.sp : S.shop, next: NET.run ? null : soloNextKind() }; },
      aim: () => { useScan(); return SHOP.aim && Object.assign({}, SHOP.aim); }, buy: (slot) => shopBuy(slot), offer: () => shopOffer(), use: () => { useScan(); return usePress(); },
      // look at a counter (slot) or a world point from where the player stands
      lookAt: (x, y, z) => { const ex = P.x, ey = (P.cy || P.y) + P.eyeCur, ez = P.z, d = Math.hypot(x - ex, z - ez); P.yaw = Math.atan2(-(x - ex), -(z - ez)); P.pitch = Math.atan2(y - ey, d); render(); return useScan(); },
      force: (now) => { if (NET.run) return false; if (now) { shopEnterSP(S.steps); return true; } S.cyc.shopIn = 1; return true; }, exit: () => { if (S.shop) { S.shop.end = S.steps; return true; } return false; },
      msg: () => SHOP.aim, intro: () => !!shopIntroMsg(), S: SHOP },
    coins: { get: () => coinsGet(), set: (v) => { S.coins = coinClean(v); return S.coins; }, run: () => S.runCoins, reset: () => coinsReset(), ls: () => Object.keys(localStorage).filter((k) => /coin|wallet|shop/i.test(k)) },
    give: (k) => wGive(WP, k),
    up: () => Object.assign({}, UPG), upOpen: (f) => upOpen(f), upPick: (k) => pickUpgrade(k), prog: () => ({ tok: PROG.tok, up: Object.assign({}, UPG), raw: (() => { try { return localStorage.getItem(PROG_KEY); } catch (e) { return null; } })() }), progSet: (p) => { progWrite(progClean(p)); progLoad(); },
    hurt: (a) => { const inv = P.inv; P.inv = 0; damagePlayer(a, P.x + 1, P.z, false); if (!P.dead && P.inv <= 0) P.inv = inv; return { hp: +P.hp.toFixed(1), dead: P.dead, armor: +(WP.armor || 0).toFixed(2), water: WP.water, take: WP.take, soda: WP.soda | 0, sodaZ: WP.sodaZ | 0, inv: +(P.inv || 0).toFixed(2) }; },
    items: () => ({ cur: WP.cur, next: WP.next, own: WP.own.slice(), mags: WP.mags.slice(), gren: WP.gren, rres: WP.rres, rres3: WP.rres3, sres: WP.sres, ares: WP.ares | 0, water: WP.water, armor: +(WP.armor || 0).toFixed(2), take: WP.take, soda: WP.soda | 0, sodaZ: WP.sodaZ | 0, inv: +(P.inv || 0).toFixed(2), rel: +WP.rel.toFixed(2), chg: +WP.chg.toFixed(3), gn: WP.gn, gcd: +WP.gcd.toFixed(2), grens: S.grens.length, rockets: S.rockets.length, beams: BEAMS.length, statics: STATICS.length,
      slowed: EN.filter((e) => e.slowT > 0).length, bslow: S.boss ? +(S.boss.slowT || 0).toFixed(2) : 0 }),
    wheel: (d) => { IN.wheel += d; },
    touch: { info: () => touchInfo(), on: (v) => touchSetMode(v ? "on" : "off"), auto: () => touchSetMode("auto"), clear: () => touchClear(),
      fullscreen: (on) => touchFullscreen(!!on), portrait: () => touchPortrait(), orient: () => touchOrient(), assist: (m) => autoAimSet(m) },
    tracers: () => TR.map((t) => [t.ax + t.dx * t.len, t.ay + t.dy * t.len, t.az + t.dz * t.len]), lasers: () => AUDIO.lasers || 0,
    grenAt: (x, y, z) => { const g = grenNew(x, y, z, 0, 0); g.x = x; g.y = y; g.z = z; g.vx = g.vy = g.vz = 0; S.grens.push(g); return S.grens.length; },
    f11: { info: () => ({ st: F11.st, why: F11.why, x: F11.x, y: F11.y, w: F11.w, h: F11.h, compact: F11.compact, shown: F11.shown, how: F11.how, moves: F11.moves, fs: isFullscreen(), seen: f11Seen() }), arm: (why) => f11Arm(why || "test") },
    tape: { TAPE, info: () => ({ on: TAPE.on, x: +TAPE.x.toFixed(2), z: +TAPE.z.toFixed(2), sig: +TAPE.sig.toFixed(2), frz: +tapeFreezeLeft().toFixed(2), at: TAPE.at }), force: (on) => { TAPE.force = !!on; },
      spawn: (d = 4) => { const x = P.x - Math.sin(P.yaw) * d, z = P.z - Math.cos(P.yaw) * d; tapeSet(0, x, 0, z); },
      // v1.4: no auto pickup - walk next to the cassette, look at it and press E
      grab: () => { if (!TAPE.on) return false; const a = Math.atan2(P.x - TAPE.x, P.z - TAPE.z) || 0; const nx = TAPE.x + Math.sin(a) * 1.3, nz = TAPE.z + Math.cos(a) * 1.3;
        if (S.L.free(Math.floor(nx), Math.floor(nz))) { P.x = nx; P.z = nz; } else { P.x = TAPE.x + 0.01; P.z = TAPE.z + 1.2; } G.shop.lookAt(TAPE.x, TAPE.y + 0.42, TAPE.z); return usePress(); },
      aim: () => { const t = G.shop.lookAt(TAPE.x, TAPE.y + 0.42, TAPE.z); return t && t.kind; } },
    info: () => ({ mode: S.mode, ti: S.ti, enemies: EN.length, voxels: VX.n, parts: PT.n, steps: Math.round(S.steps), hp: Math.round(P.hp), score: S.score, boss: S.boss ? { st: S.boss.state, hp: Math.round(S.boss.hp) } : null, wave: S.wave ? S.wave.phase : -1, fps: S.fps, cpu: [+(S.tickMs || 0).toFixed(1), +(S.renderMs || 0).toFixed(1)], gpuMs: +(S.gpuMs || 0).toFixed(1), gpu: R.gpu || "", res: R.H, out: [R.outW, R.outH], lite: !!SETTINGS.touchLite, build: Math.round(S.L.buildMs), verts: S.L.vcount, pos: [P.x.toFixed(1), P.y.toFixed(1), P.z.toFixed(1)] }) };
}
window.addEventListener("load", () => { try { boot(); } catch (e) { const el = document.getElementById("err"); if (el) { el.style.display = "block"; el.textContent = LOC.boot.start + e.message; } console.error(e); } });
window.addEventListener("error", (e) => { const el = document.getElementById("err"); if (el && S.mode !== "play") { el.style.display = "block"; el.textContent = LOC.boot.error + e.message; } });
