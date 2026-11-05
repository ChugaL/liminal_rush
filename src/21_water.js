// ===== TIDAL WAVE + FLOOD water (solo + co-op) =====
// One deterministic world-space wave per event: its travel direction is fixed in the world (solo: towards where the
// player was looking when it was announced; co-op: hashed from the server's wave start step, so every client sees the
// same wave) and its front sweeps across the whole zone during the same 32 steps as before (crash/flood timings unchanged).
// The water is a displaced grid laid out in "wave space" (fine rows at the front), shaded with a PS1-style program:
// sum-of-sines swell, flat (dFdx) facets with snapped vertices, curling foam crest, pixel caustics, lamp glints,
// foam against walls (level occupancy texture), player ripples/wakes; floors/walls below the surface get an underwater
// tint + caustics and stay dark & wet where the wave has passed; the post pass draws the water sheet sweeping over the
// camera when the front hits it and the rising waterline on the final crash.
const WV = { on: false, dx: 0, dz: 1, front: -99, crest: 3, deep: 1.2, base: 0, tw: 0, p: 0, uc: 28, uh: 46, under: false, sw: -1, swIn: 1, swA: 0, camD: -99, myD: -99,
  u1: new Float32Array(4), u2: new Float32Array(4), u3: new Float32Array(4), off: new Float32Array(4), rip: new Float32Array(32), ripI: 0, ripT: 0, rT: new Map(), sprayT: 0, occL: null, occTex: null, mesh: null, prog: null, buf: null };
const WAVE_GLSL = `
uniform vec4 u_wv;  // travel dir xz, front position along dir, crest height
uniform vec4 u_wv2; // water ahead of the front (seep), water behind it (flood), on, synced wave time
float wvFront(float u) { float t = u_wv2.w; return u_wv.z + 1.4 * sin(u * 0.19 + t * 0.9) + 0.7 * sin(u * 0.53 - t * 1.6) + 2.0 * sin(u * 0.071 + 1.3); }
float wvCrest(float u) { float t = u_wv2.w; return u_wv.w * (0.86 + 0.09 * sin(u * 0.33 + t * 1.2) + 0.05 * sin(u * 1.07 - t * 2.6)); }
float wvH(vec2 xz, out float d) {
  vec2 dir = u_wv.xy; float s = dot(xz, dir), u = dot(xz, vec2(-dir.y, dir.x)), t = u_wv2.w;
  d = wvFront(u) - s; // > 0: the front already passed this point
  float hc = wvCrest(u), face = smoothstep(-0.9, 0.0, d), dp = max(d, 0.0);
  float tail = u_wv2.y + (hc - u_wv2.y) * exp(-dp * 0.42) + 0.16 * sin(dp * 0.8 - t * 3.2) * exp(-dp * 0.12);
  float h = mix(u_wv2.x, tail, face);
  float sw = sin(dot(xz, vec2(0.83, 0.31)) + t * 1.7) + 0.6 * sin(dot(xz, vec2(-0.37, 1.13)) - t * 2.3) + 0.35 * sin(dot(xz, vec2(1.9, -1.4)) + t * 3.1);
  return h + sw * mix(min(u_wv2.x * 0.25, 0.02), 0.06, face);
}`;
// JS mirrors of the GLSL (camera under water, bubbles, splashes, front-pass detection)
function wvFront(u) { const t = WV.tw; return WV.front + 1.4 * Math.sin(u * 0.19 + t * 0.9) + 0.7 * Math.sin(u * 0.53 - t * 1.6) + 2.0 * Math.sin(u * 0.071 + 1.3); }
function wvCrest(u) { const t = WV.tw; return WV.crest * (0.86 + 0.09 * Math.sin(u * 0.33 + t * 1.2) + 0.05 * Math.sin(u * 1.07 - t * 2.6)); }
function wvD(x, z) { return wvFront(-x * WV.dz + z * WV.dx) - (x * WV.dx + z * WV.dz); }
function wvH(x, z) {
  const t = WV.tw, u = -x * WV.dz + z * WV.dx, d = wvFront(u) - (x * WV.dx + z * WV.dz), hc = wvCrest(u), face = smoothstep(-0.9, 0, d), dp = Math.max(d, 0);
  const tail = WV.deep + (hc - WV.deep) * Math.exp(-dp * 0.42) + 0.16 * Math.sin(dp * 0.8 - t * 3.2) * Math.exp(-dp * 0.12);
  const sw = Math.sin(x * 0.83 + z * 0.31 + t * 1.7) + 0.6 * Math.sin(-x * 0.37 + z * 1.13 - t * 2.3) + 0.35 * Math.sin(x * 1.9 - z * 1.4 + t * 3.1);
  return lerp(WV.base, tail, face) + sw * lerp(Math.min(WV.base * 0.25, 0.02), 0.06, face);
}
// co-op: same direction on every client (only depends on the server's wave start step)
function waveYawFor(start) { const h = Math.sin(start * 12.9898 + 78.233) * 43758.5453; return (h - Math.floor(h)) * TAU; }
// per-frame wave state from S.wave (shared by solo updateWave and co-op coopZone)
function waveUpdate(dt) {
  const w = S.wave, L = S.L; if (!w || w.phase !== 0 || !L) { waveOff(); return; }
  const n = L.N, dx = Math.sin(w.yaw), dz = Math.cos(w.yaw); WV.dx = dx; WV.dz = dz;
  let s0 = 1e9, s1 = -1e9, u0 = 1e9, u1 = -1e9; for (const [cx, cz] of [[0, 0], [n, 0], [0, n], [n, n]]) { const s = cx * dx + cz * dz, u = -cx * dz + cz * dx; s0 = Math.min(s0, s); s1 = Math.max(s1, s); u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
  const p = w.p, pp = clamp(p / 0.92, 0, 1), hm = L.hasCeil ? Math.min(L.ceilH - 0.1, 4.4) : 4.2, fl = S.flood || 0;
  WV.p = p; WV.tw = Math.max(0, (S.steps - w.start) * STEP_DUR); WV.front = lerp(s0 - 3, s1 + 3, pp); WV.crest = hm * (0.75 + 0.25 * smoothstep(0, 0.35, pp));
  WV.deep = lerp(1.15 + 0.1 * p, hm + 0.6, fl); WV.base = p < 0.3 ? 0 : 0.18 * smoothstep(0.3, 0.9, p); WV.uc = (u0 + u1) / 2; WV.uh = (u1 - u0) / 2 + 5; WV.on = true;
  WV.u1[0] = dx; WV.u1[1] = dz; WV.u1[2] = WV.front; WV.u1[3] = WV.crest; WV.u2[0] = WV.base; WV.u2[1] = WV.deep; WV.u2[2] = 1; WV.u2[3] = WV.tw;
  // local player: water height (bubbles), front passing over me (splash + whoosh), ripples while wading
  const d = wvD(P.x, P.z), h = wvH(P.x, P.z); S.floodY = d > -0.9 ? h : WV.base;
  if (WV.myD < 0 && d >= 0 && WV.myD > -50) { AUDIO.whoosh(); AUDIO.rumble(0.6, 0.7); addTrauma(0.55); S.flash = Math.max(S.flash, 0.25); S.flashCol = [0.6, 0.9, 1];
    for (let i = 0; i < 28; i++) { const a = rand(0, TAU), r = rand(1.2, 3.2); addPart(P.x + Math.cos(a) * r, rand(0.4, 2.4), P.z + Math.sin(a) * r, dx * rand(2, 7) + rand(-1.5, 1.5), rand(1, 5), dz * rand(2, 7) + rand(-1.5, 1.5), rand(0.4, 0.9), rand(0.03, 0.06), 0.75, 0.92, 1, 0.35, 1 | 32); }
    waveRipple(P.x, P.z, 1); }
  WV.myD = d;
  if (d > 0 && Math.random() < dt * 26) spawnBubbles(P.x + rand(-3, 3), rand(0.1, Math.max(0.2, S.floodY - 0.2)), P.z + rand(-3, 3), 1);
  WV.ripT -= dt; if (WV.ripT <= 0) { WV.ripT = 0.07; waveRipples(); }
  // spray where the front slams into walls near me
  WV.sprayT -= dt; if (WV.sprayT <= 0 && p > 0.02 && p < 0.97) { WV.sprayT = 0.05; const pu = -P.x * dz + P.z * dx;
    for (let k = 0; k < 10; k++) { const u = pu + rand(-16, 16), s = wvFront(u), x = dx * s - dz * u, z = dz * s + dx * u;
      if (Math.hypot(x - P.x, z - P.z) > 18 || cellH(L, Math.floor(x), Math.floor(z)) > 1.3 || cellH(L, Math.floor(x + dx * 0.8), Math.floor(z + dz * 0.8)) < 1.3) continue;
      const hc = wvCrest(u); for (let j = 0; j < 4; j++) addPart(x + rand(-0.3, 0.3), rand(0.3, hc), z + rand(-0.3, 0.3), -dx * rand(0.5, 3) + rand(-2, 2), rand(2, 7), -dz * rand(0.5, 3) + rand(-2, 2), rand(0.35, 0.8), rand(0.04, 0.1), 0.78, 0.93, 1, 0.5, 1 | 32); } }
}
function waveOff() { if (!WV.on) return; WV.on = false; WV.u2[2] = 0; WV.myD = -99; WV.camD = -99; if (WV.under) { WV.under = false; WV.sw = -1; AUDIO.setUnderwater(S.L && S.L.ti === 6); } }
// ripple sources (ring buffer of 8): players wading leave expanding rings = wakes/trails
function waveRipple(x, z, a) { const i = WV.ripI; WV.ripI = (i + 1) % 8; WV.rip[i * 4] = x; WV.rip[i * 4 + 1] = z; WV.rip[i * 4 + 2] = S.time; WV.rip[i * 4 + 3] = a; }
function waveRipples() {
  const tryP = (key, x, y, z, spd) => { const d = wvD(x, z); if (d < -0.9 && WV.base < 0.04) return; const h = wvH(x, z); if (h < y + 0.05 || h > y + 2.6 || spd < 1.2) return;
    const last = WV.rT.get(key) || 0; if (S.time - last < 0.3) return; WV.rT.set(key, S.time); waveRipple(x, z, clamp(spd / 9, 0.25, 0.8)); };
  tryP(-1, P.x, P.y, P.z, Math.hypot(P.vx, P.vz));
  if (NET.run) for (const r of CR.rp.values()) if (r.alive !== false) tryP(r.id, r.x, r.y, r.z, r.spd || 0);
}
// ---------- GL ----------
const WATER_VS = WAVE_GLSL + `
layout(location=0) in vec2 a_g; // x: -1..1 along the front, y: metres behind the front
uniform mat4 u_vp; uniform vec3 u_cam; uniform vec2 u_snap; uniform vec2 u_fog; uniform vec2 u_uc; uniform sampler2D u_occ; uniform float u_N;
out vec3 v_wp; out float v_d; out float v_fog;
void main(){
  vec2 dir = u_wv.xy, pr = vec2(-dir.y, dir.x); float u = u_uc.x + a_g.x * u_uc.y, d = a_g.y;
  vec2 xz = dir * (wvFront(u) - d) + pr * u; float dd; float h = wvH(xz, dd);
  float hc = wvCrest(u), curl = exp(-pow((d - 0.25) / 0.42, 2.0)) * clamp(hc / 3.0, 0.0, 1.4);
  xz += dir * curl * 0.9; h += curl * 0.12; // curling lip leans over the face
  float occ = texture(u_occ, xz / u_N).r; h += occ * exp(-d * d * 0.35) * 0.6 * step(-1.0, d); // water piles up against walls at the front
  vec3 wp = vec3(xz.x, h, xz.y); v_wp = wp; v_d = d;
  vec4 cp = u_vp * vec4(wp, 1.0);
  if (u_snap.x > 0.0 && cp.w > 0.05) cp.xy = floor(cp.xy / cp.w * u_snap + 0.5) / u_snap * cp.w;
  gl_Position = cp; v_fog = clamp((length(wp - u_cam) - u_fog.x) / max(u_fog.y - u_fog.x, 0.001), 0.0, 1.0);
}`;
const WATER_FS = WAVE_GLSL + `
uniform sampler2D u_occ; uniform float u_N; uniform vec3 u_cam; uniform vec3 u_fogCol; uniform vec3 u_ambSky; uniform vec3 u_ambGnd; uniform float u_time;
uniform vec4 u_lpos[12]; uniform vec4 u_lcol[12]; uniform int u_nl; uniform vec4 u_rip[8]; uniform float u_bakeMul;
in vec3 v_wp; in float v_d; in float v_fog; out vec4 o;
float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec2 xz = v_wp.xz; if (xz.x < 0.0 || xz.y < 0.0 || xz.x > u_N || xz.y > u_N) discard;
  if (u_wv2.x < 0.04 && (v_d < -0.9 || v_wp.y < 0.035)) discard;
  vec3 n = normalize(cross(dFdx(v_wp), dFdy(v_wp))); vec3 V = normalize(u_cam - v_wp); if (dot(n, V) < 0.0) n = -n;
  vec2 q = floor(xz * 6.0) / 6.0; float t = u_wv2.w, face = smoothstep(-0.9, 0.0, v_d), dp = max(v_d, 0.0);
  float rp = 0.0;
  for (int i = 0; i < 8; i++) { vec4 r = u_rip[i]; float age = u_time - r.z; if (r.w <= 0.0 || age < 0.0 || age > 2.4) continue;
    float dist = length(q - r.xy), c = 0.35 + age * 1.8; rp += r.w * exp(-age * 1.5) * sin((dist - c) * 10.0) * exp(-(dist - c) * (dist - c) * 5.0); }
  float under = step(v_wp.y, u_cam.y) < 0.5 ? 1.0 : 0.0; // seen from below
  float fres = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0);
  vec3 amb = mix(u_ambGnd, u_ambSky, 0.75) * u_bakeMul + 0.16;
  float u = dot(xz, vec2(-u_wv.y, u_wv.x)), hc = wvCrest(u), hk = clamp(v_wp.y / max(hc, 0.5), 0.0, 1.3);
  vec3 col = mix(vec3(0.03, 0.15, 0.19), vec3(0.08, 0.37, 0.42), clamp(v_wp.y / 1.6, 0.0, 1.0)) * (amb * 1.3 + 0.32);
  float wf = smoothstep(-1.2, -0.2, v_d) * (1.0 - smoothstep(0.5, 2.2, v_d)); // the wave face: light shines through its thin upper part
  col = mix(col, vec3(0.34, 0.74, 0.76) * (amb * 0.6 + 0.6), wf * smoothstep(0.2, 0.95, hk) * 0.85);
  float k = sin(q.x * 2.3 + sin(q.y * 1.7 + t * 1.6)) * sin(q.y * 2.1 + sin(q.x * 1.5 - t * 1.3));
  col += vec3(0.25, 0.55, 0.6) * pow(1.0 - abs(k), 10.0) * 0.55 * amb * (1.0 - wf) + rp * vec3(0.18, 0.3, 0.32);
  for (int i = 0; i < 12; i++) { if (i >= u_nl) break; vec3 l = u_lpos[i].xyz - v_wp; float dist = length(l), r = u_lpos[i].w * 1.6; if (dist >= r) continue;
    float att = 1.0 - dist / r; vec3 hv = normalize(l / max(dist, 0.001) + V); float sp = pow(max(dot(n, hv), 0.0), 48.0);
    col += u_lcol[i].rgb * att * att * (0.18 + sp * (hsh(q + floor(t * 7.0)) > 0.55 ? 3.2 : 1.2)); }
  col += fres * (u_ambSky * 0.6 + vec3(0.18, 0.26, 0.28)) * (1.0 - under);
  if (under > 0.5) col = mix(col, vec3(0.16, 0.45, 0.5) * (amb * 0.8 + 0.45), 0.55);
  vec3 fq = floor(v_wp * 9.0); float occ = texture(u_occ, xz / u_N).r, nz = hsh(fq.xz * 1.7 + fq.y * 0.61 + floor(t * 9.0) * 0.13);
  float crest = exp(-pow((v_d - 0.3) / 0.75, 2.0)) * smoothstep(0.45, 0.9, hk), streak = hsh(floor(vec2(u * 1.5, (v_d - t * 0.5) * 0.35))) * exp(-dp * 0.25) * face;
  float foam = crest * 1.1 + exp(-pow((v_d + 0.45) / 0.45, 2.0)) * smoothstep(0.45, 0.05, hk) * 0.9 * step(0.04, u_wv2.x + 0.04) + smoothstep(0.2, 0.5, occ) * (0.45 + 0.35 * face) + streak * 0.4 + max(rp, 0.0) * 1.4;
  foam = step(nz * 0.75 + 0.18, foam); // dithered pixel foam
  col = mix(col, vec3(0.84, 0.95, 1.0) * (amb * 0.6 + 0.55), foam);
  float a = mix(0.62, 0.92, fres); a = mix(a, 0.93, max(crest, wf * 0.8)); a = max(a, foam * 0.95); a *= mix(0.6, 1.0, face); if (under > 0.5) a = max(a * 0.8, 0.7);
  o = vec4(mix(col, u_fogCol, v_fog), a);
}`;
function waterInit() {
  WV.prog = new Program(WATER_VS, WATER_FS);
  // wave-space grid: columns along the front, rows (metres behind the front) dense around the face, coarse far away
  const rows = []; for (let d = -80; d < -6; d += 3) rows.push(d); for (let d = -6; d < -1.2; d += 0.6) rows.push(d); for (let d = -1.2; d < 1.5; d += 0.12) rows.push(d); for (let d = 1.5; d < 6; d += 0.4) rows.push(d); for (let d = 6; d <= 82; d += 2.5) rows.push(d);
  const nc = 112, nr = rows.length, v = new Float32Array(nc * nr * 2); let o = 0; for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) { v[o++] = (c / (nc - 1)) * 2 - 1; v[o++] = rows[r]; }
  const idx = new Uint16Array((nc - 1) * (nr - 1) * 6); o = 0; for (let r = 0; r < nr - 1; r++) for (let c = 0; c < nc - 1; c++) { const a = r * nc + c, b = a + 1, e = a + nc, f = e + 1; idx[o++] = a; idx[o++] = e; idx[o++] = b; idx[o++] = b; idx[o++] = e; idx[o++] = f; }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null); WV.mesh = { vao, n: idx.length };
  WV.occTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, WV.occTex); for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
  gl.bindTexture(gl.TEXTURE_2D, null);
}
function waterOcc(L) { // 1 where a cell is solid above the flood line (walls, pillars, tall crates)
  const n = L.N, b = WV.buf && WV.buf.length === n * n ? WV.buf : (WV.buf = new Uint8Array(n * n)); for (let i = 0; i < n * n; i++) b[i] = L.topH[i] > 1.3 ? 255 : 0;
  gl.bindTexture(gl.TEXTURE_2D, WV.occTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, b); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); WV.occL = L;
}
// draw the wave/flood water (inside the transparent pass) + camera-in-water state for the post pass
function waterDraw(ex, ey, ez, rdt) {
  if (!S.wave || S.wave.phase !== 0) waveOff();
  if (!WV.on) return;
  if (WV.occL !== S.L) waterOcc(S.L);
  const p = WV.prog; p.use(); p.m("u_vp", R.vp); p.f3("u_cam", ex, ey, ez); p.f2("u_snap", ENV.snapX, ENV.snapY); p.f2("u_fog", ENV.fog0, ENV.fog1); p.v3("u_fogCol", ENV.fogCol);
  p.v3("u_ambSky", ENV.ambSky); p.v3("u_ambGnd", ENV.ambGnd); p.f1("u_bakeMul", ENV.bakeMul); p.v4("u_lpos", R.lpos); p.v4("u_lcol", R.lcol); p.i1("u_nl", R.nl); p.f1("u_time", S.time);
  p.v4("u_wv", WV.u1); p.v4("u_wv2", WV.u2); p.f2("u_uc", WV.uc, WV.uh); p.f1("u_N", S.L.N); p.v4("u_rip", WV.rip);
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, WV.occTex); p.i1("u_occ", 4); gl.activeTexture(gl.TEXTURE0);
  gl.bindVertexArray(WV.mesh.vao); gl.drawElements(gl.TRIANGLES, WV.mesh.n, gl.UNSIGNED_SHORT, 0); gl.bindVertexArray(null);
  // camera inside the water? -> a water sheet sweeps over the screen from the side the wave comes from, drains downwards when leaving
  WV.camD = wvD(ex, ez); const under = S.flood <= 0 && !(WV.base < 0.04 && WV.camD < -0.9) && wvH(ex, ez) > ey + 0.02;
  if (under !== WV.under) {
    WV.under = under; WV.sw = 0; WV.swT = S.real; WV.swIn = under ? 1 : -1; AUDIO.setUnderwater(under || S.L.ti === 6);
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw), sx = -(WV.dx * rx + WV.dz * rz), sf = -(WV.dx * fx + WV.dz * fz);
    WV.swA = under ? Math.atan2(-(0.55 + 0.45 * Math.max(0, sf)), -sx) : -Math.PI / 2; // direction the sheet travels across the screen (uv space)
  }
  if (WV.sw >= 0) { WV.sw = (S.real - WV.swT) / 0.17; if (WV.sw >= 1) WV.sw = -1; }
}
function waterPost(p) { // COMP uniforms: x full cover, y sweep 0..1 (-1 none), z sweep angle, w +1 entering / -1 leaving
  const on = WV.on && S.flood <= 0; WV.u3[0] = on && WV.under && WV.sw < 0 ? 1 : 0; WV.u3[1] = on ? WV.sw : -1; WV.u3[2] = WV.swA; WV.u3[3] = WV.swIn; p.v4("u_wl", WV.u3);
  p.f2("u_floodDir", WV.on ? Math.sin(P.yaw - Math.atan2(WV.dx, WV.dz)) : 0, 0);
}
