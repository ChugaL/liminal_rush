// ===== renderer =====
const R = { lpos: new Float32Array(48), lcol: new Float32Array(48), nl: 0, view: m4.create(), proj: m4.create(), vp: m4.create(), camW: m4.create(), vmProj: m4.create(), vmVP: m4.create(), ident: m4.create(), tmp: m4.create() };
const SETTINGS = { lang: LANG_DEFAULT, fov: 95, sens: 1.0, touchSens: 1.0, touchScale: 1, touchFull: false, touchAssist: 2, mobileBloom: false, touchLite: true, touchPerf: false, autoQ: true, res: 240, scan: true, ca: true, shake: true, music: 0.6, sfx: 0.85, alarm: 0.6, sting: 0.7, invert: false, uiSize: 0, vhs: true, netDebug: false };
function loadSettings() { try { Object.assign(SETTINGS, JSON.parse(localStorage.getItem("lr_settings") || "{}")); } catch (e) {} SETTINGS.fov = clamp(+SETTINGS.fov || 95, 90, 100); if (![60, 120, 180, 240, 360].includes(+SETTINGS.res)) SETTINGS.res = 240; SETTINGS.uiSize = clamp(SETTINGS.uiSize | 0, 0, 2); SETTINGS.touchSens = clamp(+SETTINGS.touchSens || 1, 0.4, 2.5); SETTINGS.touchScale = [0.85, 1, 1.15].includes(+SETTINGS.touchScale) ? +SETTINGS.touchScale : 1; SETTINGS.touchFull = !!SETTINGS.touchFull; SETTINGS.touchAssist = clamp(SETTINGS.touchAssist | 0, 0, 2); SETTINGS.mobileBloom = !!SETTINGS.mobileBloom; SETTINGS.autoQ = SETTINGS.autoQ !== false; SETTINGS.touchLite = SETTINGS.touchLite !== false; SETTINGS.touchPerf = !!SETTINGS.touchPerf; for (const k of ["music", "sfx", "alarm", "sting"]) { const v = +SETTINGS[k]; SETTINGS[k] = isFinite(v) ? clamp(v, 0, 1) : 0.6; } if (!langUrl()) langSync(SETTINGS.lang); SETTINGS.lang = LANG; }
function saveSettings() { try { localStorage.setItem("lr_settings", JSON.stringify(SETTINGS)); } catch (e) {} }
function initRenderer() {
  const WFS = WAVE_GLSL + WORLD_FS; R.pW = new Program(WORLD_VS, WFS, ""); R.pI = new Program(WORLD_VS, WFS, "#define INSTANCED"); R.pA = new Program(WORLD_VS, WFS, "#define INSTANCED\n#define ADDITIVE");
  R.pWw = new Program(WAVE_GLSL + WORLD_VS, WFS, "#define WAVE"); R.pIw = new Program(WAVE_GLSL + WORLD_VS, WFS, "#define INSTANCED\n#define WAVE"); // world + underwater tint / wet trail
  R.pBright = new Program(POST_VS, BRIGHT_FS); R.pBlur = new Program(POST_VS, BLUR_FS); R.pComp = new Program(POST_VS, COMP_FS); R.pCompW = new Program(POST_VS, COMP_FS, "#define WAVE"); R.pLite = new Program(POST_VS, LITE_FS);
  R.cube = new Batch(unitCubeData(), 7000); R.add = new Batch(unitCubeData(), 4000); R.vmAdd = new Batch(unitQuadData(), 16);
  const sky = new MB(); sky.box(-1, -1, -1, 1, 1, 1, { layer: T.storm, uv: "local", ru: 2, rv: 2, em: 1 }); R.sky = makeMesh(sky.data());
  waterInit();
  R.weapons = [buildPistol(), buildShotgun(), buildRail(), buildRPG(), buildAK()];
  try { const ext = gl.getExtension("WEBGL_debug_renderer_info"); R.gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) { R.gpu = ""; }
  R.uiTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, R.uiTex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.bindTexture(gl.TEXTURE_2D, null);
  resize();
}
function resize(force) {
  const ow = Math.max(320, window.innerWidth), oh = Math.max(200, window.innerHeight);
  if (!force && R.rtS && ow === R.outW && oh === R.outH) { uiResize(); return; }
  R.outW = ow; R.outH = oh;
  // Software WebGL used by browser tests is CPU-bound.  Keep normal gameplay
  // untouched, but use a smaller internal scene target for ?test pages; CSS
  // still presents the same viewport and UI dimensions to the test.
  R.H = window.__TEST_FAST ? Math.min(SETTINGS.res, 180) : SETTINGS.res; R.W = Math.round((R.H * R.outW) / R.outH);
  const direct = typeof TOUCH !== "undefined" && TOUCH.on && SETTINGS.touchLite;
  canvas.width = direct ? R.W : R.outW; canvas.height = direct ? R.H : R.outH;
  freeRT(R.rtS); freeRT(R.rtA); freeRT(R.rtB);
  R.rtS = makeRT(R.W, R.H, { depth: true, float: true });
  R.bw = Math.max(2, R.W >> 1); R.bh = Math.max(2, R.H >> 1);
  R.rtA = makeRT(R.bw, R.bh, { float: true, linear: true }); R.rtB = makeRT(R.bw, R.bh, { float: true, linear: true });
  uiResize();
  gl.bindTexture(gl.TEXTURE_2D, null);
}
function vfovFromH(hdeg, asp) { const h = (hdeg * Math.PI) / 180; return 2 * Math.atan(Math.tan(h / 2) / asp); }
function setCommon(p, vp, env) {
  p.use(); p.m("u_vp", vp); p.m("u_model", R.ident); p.f3("u_cam", env.cx, env.cy, env.cz);
  p.f2("u_snap", env.snapX, env.snapY); p.v3("u_ambSky", env.ambSky); p.v3("u_ambGnd", env.ambGnd); p.f3("u_addLight", 0, 0, 0);
  p.v4("u_lpos", R.lpos); p.v4("u_lcol", R.lcol); p.i1("u_nl", R.nl); p.v3("u_dirDir", env.dirDir); p.v3("u_dirCol", env.dirCol);
  p.f2("u_fog", env.fog0, env.fog1); p.v3("u_fogCol", env.fogCol); p.f1("u_time", env.time); p.f1("u_skyMode", 0); p.f1("u_bakeMul", env.bakeMul);
  p.v4("u_flick", env.flick); p.f2("u_uvScroll", 0, 0); p.f1("u_affine", env.affine); p.f1("u_alpha", 1); p.f1("u_caustic", env.caustic); p.f1("u_emBoost", env.emBoost); p.f3("u_tint", 1, 1, 1);
  p.i1("u_tex", 0); p.v4("u_wv", WV.u1); p.v4("u_wv2", WV.u2);
}
// --- weapon models (local: x right, y up, -z forward)
function buildPistol() {
  const base = new MB(), A = new MB(), B = new MB(), SL = new MB(); const gm = O("gunmetal", { col: [0.75, 0.77, 0.85], gloss: 0.6 }), gv = O("glove");
  base.box(-0.03, 0.0, -0.22, 0.03, 0.065, 0.08, gm); base.box(-0.027, -0.03, -0.17, 0.027, 0.0, 0.06, gm);
  base.box(-0.02, 0.01, -0.262, 0.02, 0.05, -0.22, O("gunmetal", { col: [0.4, 0.4, 0.45] }));
  base.box(-0.02, 0.065, 0.05, 0.02, 0.08, 0.07, gm); base.box(-0.005, 0.065, -0.21, 0.005, 0.078, -0.19, gm);
  const g = m4.fromTY(m4.create(), 0, -0.02, 0.04, 0); m4.rotX(g, 0.3);
  base.withXf(g, () => { base.box(-0.026, -0.13, -0.03, 0.026, 0, 0.035, gm); base.box(-0.04, -0.12, -0.045, 0.04, -0.02, 0.05, gv); });
  SL.box(-0.05, -0.16, 0.06, 0.05, -0.06, 0.4, O("grain", { col: [0.6, 0.6, 0.6] })); // sleeve: tinted with the suit colour (part t:3)
  B.box(-0.052, -0.13, 0.07, 0.052, -0.118, 0.1, O("white", { em: 2.0 })); // cuff light: player glow (t:2)
  for (const sx of [-1, 1]) A.box(sx * 0.0305 - 0.002, 0.028, -0.2, sx * 0.0305 + 0.002, 0.042, 0.06, O("white", { em: 2.2 }));
  A.box(-0.024, 0.006, -0.266, 0.024, 0.054, -0.258, O("white", { em: 2.5 }));
  B.box(0.027, -0.026, -0.13, 0.034, -0.006, -0.02, O("white", { em: 2.2 })); B.box(-0.006, 0.066, -0.16, 0.006, 0.07, 0.03, O("white", { em: 2.2 }));
  return { parts: [{ m: makeMesh(base.data()), t: 0 }, { m: makeMesh(A.data()), t: 1 }, { m: makeMesh(B.data()), t: 2 }, { m: makeMesh(SL.data()), t: 3 }], off: [0.13, -0.13, -0.3], muzzle: [0, 0.03, -0.27] };
}
function buildShotgun() {
  const base = new MB(), A = new MB(), B = new MB(), pump = new MB(), SL = new MB(); const gm = O("gunmetal", { col: [0.7, 0.72, 0.8], gloss: 0.6 }), gv = O("glove");
  base.box(-0.045, -0.04, -0.15, 0.045, 0.065, 0.14, gm); base.box(-0.03, 0.0, -0.62, 0.03, 0.058, -0.15, gm); base.box(-0.025, -0.045, -0.55, 0.025, -0.005, -0.15, O("gunmetal", { col: [0.45, 0.45, 0.5] }));
  const s = m4.fromTY(m4.create(), 0, 0.0, 0.14, 0); m4.rotX(s, -0.18); base.withXf(s, () => base.box(-0.035, -0.08, 0, 0.035, 0.03, 0.26, O("gunmetal", { col: [0.35, 0.33, 0.35] })));
  base.box(-0.025, -0.12, 0.07, 0.025, -0.04, 0.13, gm); base.box(-0.042, -0.115, 0.05, 0.042, -0.03, 0.15, gv);
  SL.box(-0.055, -0.17, 0.14, 0.055, -0.07, 0.48, O("grain", { col: [0.6, 0.6, 0.6] })); B.box(-0.057, -0.14, 0.15, 0.057, -0.128, 0.18, O("white", { em: 2.0 }));
  pump.box(-0.042, -0.065, -0.46, 0.042, 0.002, -0.27, O("grain", { col: [0.18, 0.18, 0.2] })); pump.box(-0.06, -0.085, -0.43, 0.025, -0.015, -0.31, gv);
  for (const z of [-0.6, -0.52, -0.44]) A.box(-0.037, -0.007, z, 0.037, 0.065, z + 0.022, O("white", { em: 2.4 }));
  for (const sx of [-1, 1]) B.box(sx * 0.0465 - 0.002, 0.005, -0.13, sx * 0.0465 + 0.002, 0.03, 0.12, O("white", { em: 2.2 }));
  B.box(-0.006, 0.066, -0.6, 0.006, 0.07, -0.16, O("white", { em: 2.0 }));
  return { parts: [{ m: makeMesh(base.data()), t: 0 }, { m: makeMesh(A.data()), t: 1 }, { m: makeMesh(B.data()), t: 2 }, { m: makeMesh(pump.data()), t: 0, pump: 1 }, { m: makeMesh(SL.data()), t: 3 }], off: [0.15, -0.16, -0.28], muzzle: [0, 0.03, -0.64] };
}
// АВТОМАТ: compact rifle - receiver, wooden handguard and stock, long barrel with a lit front sight, curved magazine; the bolt
// (part bolt) snaps back on every shot. Same palette parts as the others: A = zone colour strip, B = player colour, SL = sleeve.
function buildAK() {
  const base = new MB(), A = new MB(), B = new MB(), bolt = new MB(), SL = new MB(); const gm = O("gunmetal", { col: [0.6, 0.62, 0.68], gloss: 0.55 }), furn = O("grain", { col: AK_FURN }), gv = O("glove");
  base.box(-0.04, -0.035, -0.2, 0.04, 0.058, 0.16, gm); base.box(-0.016, 0.012, -0.66, 0.016, 0.04, -0.2, O("gunmetal", { col: [0.35, 0.35, 0.4] }));
  base.box(-0.036, -0.03, -0.45, 0.036, 0.048, -0.2, furn); base.box(-0.011, 0.04, -0.645, 0.011, 0.072, -0.62, gm);
  const m = m4.fromTY(m4.create(), 0, -0.035, -0.11, 0); m4.rotX(m, 0.34); base.withXf(m, () => base.box(-0.026, -0.17, -0.05, 0.026, 0, 0.03, O("gunmetal", { col: [0.28, 0.26, 0.26] })));
  base.box(-0.022, -0.12, 0.05, 0.022, -0.035, 0.1, gm); base.box(-0.042, -0.115, 0.03, 0.042, -0.03, 0.12, gv); base.box(-0.03, -0.055, 0.16, 0.03, 0.04, 0.34, furn);
  base.box(-0.058, -0.07, -0.4, 0.024, -0.005, -0.29, gv);
  SL.box(-0.055, -0.17, 0.14, 0.055, -0.07, 0.48, O("grain", { col: [0.6, 0.6, 0.6] })); B.box(-0.057, -0.14, 0.15, 0.057, -0.128, 0.18, O("white", { em: 2.0 }));
  bolt.box(0.04, 0.018, -0.13, 0.054, 0.04, -0.05, gm); bolt.box(0.054, 0.022, -0.075, 0.074, 0.036, -0.06, gm);
  A.box(-0.006, 0.058, -0.19, 0.006, 0.062, 0.12, O("white", { em: 2.0 })); A.box(-0.014, 0.072, -0.642, 0.014, 0.077, -0.622, O("white", { em: 2.6 }));
  for (const sx of [-1, 1]) B.box(sx * 0.0415 - 0.002, -0.01, -0.18, sx * 0.0415 + 0.002, 0.012, 0.12, O("white", { em: 2.2 }));
  return { parts: [{ m: makeMesh(base.data()), t: 0 }, { m: makeMesh(A.data()), t: 1 }, { m: makeMesh(B.data()), t: 2 }, { m: makeMesh(bolt.data()), t: 0, bolt: 1 }, { m: makeMesh(SL.data()), t: 3 }], off: [0.15, -0.16, -0.28], muzzle: [0, 0.026, -0.68] };
}
// NEON RAIL: low-poly charge rifle - twin prongs around a cyan core, capacitor block, coils that glow with the charge (part t:4)
function buildRail() {
  const base = new MB(), A = new MB(), B = new MB(), C = new MB(), SL = new MB(); const gm = O("gunmetal", { col: [0.55, 0.6, 0.7], gloss: 0.6 }), dk = O("gunmetal", { col: [0.22, 0.23, 0.28] }), gv = O("glove");
  base.box(-0.05, -0.045, -0.2, 0.05, 0.06, 0.15, gm);                                   // receiver
  for (const sx of [-1, 1]) base.box(sx * 0.03 - 0.011, -0.02, -0.6, sx * 0.03 + 0.011, 0.04, -0.2, dk); // twin prongs
  base.box(-0.016, -0.045, -0.48, 0.016, -0.02, -0.2, dk);                               // spine under the prongs
  base.box(-0.042, 0.06, -0.12, 0.042, 0.1, 0.08, dk);                                    // capacitor block
  base.box(-0.025, -0.12, 0.07, 0.025, -0.04, 0.13, gm); base.box(-0.042, -0.115, 0.05, 0.042, -0.03, 0.15, gv); // grip + glove
  base.box(-0.055, -0.08, -0.36, 0.02, -0.035, -0.26, gv);                                // front glove
  for (const z of [-0.56, -0.47, -0.38]) C.box(-0.047, -0.026, z, 0.047, 0.046, z + 0.03, O("white", { em: 2.0 })); // coils
  C.box(-0.006, 0.0, -0.6, 0.006, 0.02, -0.2, O("white", { em: 2.6 }));                    // core line between the prongs
  for (const sx of [-1, 1]) B.box(sx * 0.0515 - 0.002, 0.0, -0.18, sx * 0.0515 + 0.002, 0.03, 0.13, O("white", { em: 2.2 })); // side strips (player glow)
  A.box(-0.03, 0.1, -0.06, 0.03, 0.106, 0.04, O("white", { em: 2.0 }));                     // capacitor sight (zone palette)
  SL.box(-0.055, -0.17, 0.14, 0.055, -0.07, 0.48, O("grain", { col: [0.6, 0.6, 0.6] })); B.box(-0.057, -0.14, 0.15, 0.057, -0.128, 0.18, O("white", { em: 2.0 }));
  return { parts: [{ m: makeMesh(base.data()), t: 0 }, { m: makeMesh(A.data()), t: 1 }, { m: makeMesh(B.data()), t: 2 }, { m: makeMesh(C.data()), t: 4 }, { m: makeMesh(SL.data()), t: 3 }], off: [0.15, -0.155, -0.29], muzzle: [0, 0.012, -0.64] };
}
// RPG / BAZOOKA: thick launcher tube, flared ends, gloved grips, offset sight and a player-colour strip
function buildRPG() {
  const base = new MB(), A = new MB(), B = new MB(), SL = new MB(), tube = O("gunmetal", { col: [0.32, 0.4, 0.19], gloss: 0.35 }), dk = O("gunmetal", { col: [0.16, 0.17, 0.14] });
  base.box(-0.065, -0.025, -0.64, 0.065, 0.105, 0.22, tube);
  for (const z of [-0.7, 0.2]) base.box(-0.09, -0.05, z, 0.09, 0.13, z + 0.06, dk);
  base.box(-0.065, -0.025, -0.705, 0.065, 0.105, -0.7, O("glove"));
  base.box(-0.03, -0.14, 0.01, 0.03, -0.025, 0.09, dk); base.box(-0.045, -0.13, -0.005, 0.045, -0.04, 0.1, O("glove"));
  base.box(-0.075, -0.08, -0.43, 0.025, -0.025, -0.29, O("glove"));
  base.box(-0.1, 0.08, -0.33, -0.06, 0.18, -0.19, dk);
  A.box(-0.095, 0.17, -0.3, -0.065, 0.183, -0.22, O("white", { em: 2 }));
  for (const z of [-0.57, -0.49]) A.box(-0.07, -0.03, z, 0.07, 0.11, z + 0.022, O("white", { em: 1.5 }));
  B.box(0.066, 0.025, -0.4, 0.07, 0.045, 0.15, O("white", { em: 2.2 }));
  B.box(-0.014, 0.106, -0.3, 0.014, 0.112, 0.04, O("white", { em: 2.2 })); // top strip
  B.box(-0.094, -0.054, 0.22, 0.094, 0.134, 0.238, O("white", { em: 1.8 })); // rear collar
  SL.box(-0.06, -0.18, 0.1, 0.06, -0.08, 0.46, O("grain", { col: [0.6, 0.6, 0.6] }));
  B.box(-0.062, -0.15, 0.11, 0.062, -0.138, 0.14, O("white", { em: 2 }));
  return { parts: [{ m: makeMesh(base.data()), t: 0 }, { m: makeMesh(A.data()), t: 1 }, { m: makeMesh(B.data()), t: 2 }, { m: makeMesh(SL.data()), t: 3 }], off: [0.2, -0.18, -0.3], muzzle: [0, 0.04, -0.71] };
}
// --- light selection: transient first, then nearest level lights
function selectLights(cx, cy, cz, level, trans, flick) {
  let n = 0; const P = R.lpos, C = R.lcol;
  const put = (x, y, z, range, r, g, b) => { if (n >= 12) return; P[n * 4] = x; P[n * 4 + 1] = y; P[n * 4 + 2] = z; P[n * 4 + 3] = range; C[n * 4] = r; C[n * 4 + 1] = g; C[n * 4 + 2] = b; C[n * 4 + 3] = 0; n++; };
  for (const l of trans) { if (n >= 6) break; const k = l.i * clamp(l.life / l.max, 0, 1); if (k > 0.01) put(l.x, l.y, l.z, l.range, l.r * k, l.g * k, l.b * k); }
  const cand = [];
  for (const l of level.dynLights) { const d = Math.hypot(l.x - cx, l.z - cz); if (d < 27) cand.push([d, l]); }
  cand.sort((a, b) => a[0] - b[0]);
  for (const [d, l] of cand) { if (n >= 12) break; const f = (1 - smoothstep(19, 27, d)) * l.i * (l.flick ? flick[l.flick - 1] : 1); if (f > 0.01) put(l.x, l.y, l.z, l.range, l.r * f, l.g * f, l.b * f); }
  R.nl = n;
}
