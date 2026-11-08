// ===== WebGL2 layer =====
let gl, canvas, HAS_FLOAT_RT = false;
const STRIDE = 18; // pos3 nrm3 uv2 col4 bake3 mat3
function initGL() {
  canvas = document.getElementById("view");
  // Playwright screenshots capture the composed page; keeping the drawing
  // buffer alive is unnecessary and is very expensive under SwiftShader.
  gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
  if (!gl) throw new Error("WebGL2 не поддерживается этим браузером");
  HAS_FLOAT_RT = !!gl.getExtension("EXT_color_buffer_float");
}
function compileShader(type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    console.error(log + "\n" + src.split("\n").map((l, i) => i + 1 + ": " + l).join("\n"));
    throw new Error("Shader compile error: " + log);
  }
  return s;
}
class Program {
  constructor(vs, fs, defs = "") {
    const pre = "#version 300 es\nprecision highp float;\nprecision highp int;\nprecision mediump sampler2DArray;\n" + defs + "\n";
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl.VERTEX_SHADER, pre + vs));
    gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, pre + fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("Link error: " + gl.getProgramInfoLog(p));
    this.p = p; this.u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); this.u[info.name.replace("[0]", "")] = gl.getUniformLocation(p, info.name); }
  }
  use() { gl.useProgram(this.p); return this; }
  f1(n, v) { const l = this.u[n]; if (l) gl.uniform1f(l, v); }
  f2(n, a, b) { const l = this.u[n]; if (l) gl.uniform2f(l, a, b); }
  f3(n, a, b, c) { const l = this.u[n]; if (l) gl.uniform3f(l, a, b, c); }
  v3(n, v) { const l = this.u[n]; if (l) gl.uniform3fv(l, v); }
  v4(n, v) { const l = this.u[n]; if (l) gl.uniform4fv(l, v); }
  i1(n, v) { const l = this.u[n]; if (l) gl.uniform1i(l, v); }
  m(n, v) { const l = this.u[n]; if (l) gl.uniformMatrix4fv(l, false, v); }
}
function makeRT(w, h, opt = {}) {
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  const fl = opt.float && HAS_FLOAT_RT;
  gl.texImage2D(gl.TEXTURE_2D, 0, fl ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, fl ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
  const f = opt.linear ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let rb = null;
  if (opt.depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fbo, rb, w, h };
}
function freeRT(rt) { if (!rt) return; gl.deleteTexture(rt.tex); gl.deleteFramebuffer(rt.fbo); if (rt.rb) gl.deleteRenderbuffer(rt.rb); }
function setupVertexAttribs() {
  const B = STRIDE * 4;
  const at = (loc, n, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, B, off * 4); };
  at(0, 3, 0); at(1, 3, 3); at(2, 2, 6); at(3, 4, 8); at(4, 3, 12); at(5, 3, 15);
}
function makeMesh(data) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  setupVertexAttribs(); gl.bindVertexArray(null);
  return { vao, vbo, count: data.length / STRIDE };
}
function freeMesh(m) { if (!m) return; gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vbo); }
function drawMesh(m) { if (!m || !m.count) return; gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.count); }
const INST = 24;
class Batch {
  constructor(geomData, cap) {
    this.cap = cap; this.n = 0; this.data = new Float32Array(cap * INST); this.vcount = geomData.length / STRIDE;
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    const g = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, g); gl.bufferData(gl.ARRAY_BUFFER, geomData, gl.STATIC_DRAW); setupVertexAttribs();
    this.ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.ib); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const B = INST * 4;
    for (let i = 0; i < 6; i++) { gl.enableVertexAttribArray(6 + i); gl.vertexAttribPointer(6 + i, 4, gl.FLOAT, false, B, i * 16); gl.vertexAttribDivisor(6 + i, 1); }
    gl.bindVertexArray(null);
  }
  clear() { this.n = 0; }
  push(m, r, g, b, em, lr, lg, lb, layer) {
    if (this.n >= this.cap) return; const d = this.data, o = this.n * INST; d.set(m, o);
    d[o + 16] = r; d[o + 17] = g; d[o + 18] = b; d[o + 19] = em || 0; d[o + 20] = lr; d[o + 21] = lg; d[o + 22] = lb; d[o + 23] = layer || 0; this.n++;
  }
  draw() {
    if (!this.n) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * INST);
    gl.bindVertexArray(this.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.vcount, this.n);
  }
}
let TEX_ARRAY = null;
function uploadTextures(size, layers, data) {
  TEX_ARRAY = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, TEX_ARRAY);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, size, size, layers, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
}

// ===== shaders =====
const WORLD_VS = `
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in vec2 a_uv;
layout(location=3) in vec4 a_col; layout(location=4) in vec3 a_bake; layout(location=5) in vec3 a_mat;
#ifdef INSTANCED
layout(location=6) in vec4 i_m0; layout(location=7) in vec4 i_m1; layout(location=8) in vec4 i_m2; layout(location=9) in vec4 i_m3;
layout(location=10) in vec4 i_col; layout(location=11) in vec4 i_light;
#endif
uniform mat4 u_vp; uniform mat4 u_model; uniform vec3 u_cam; uniform vec2 u_snap;
uniform vec3 u_ambSky; uniform vec3 u_ambGnd; uniform vec3 u_addLight;
uniform vec4 u_lpos[12]; uniform vec4 u_lcol[12]; uniform int u_nl;
uniform vec3 u_dirDir; uniform vec3 u_dirCol;
uniform vec2 u_fog; uniform float u_time; uniform float u_skyMode; uniform float u_bakeMul;
uniform vec4 u_flick; uniform vec2 u_uvScroll;
out vec2 v_uv; out vec3 v_aff; out vec3 v_alb; out vec3 v_light; out float v_em; out float v_fog; flat out float v_layer; out vec3 v_wp;
void main(){
  vec3 p = a_pos; vec3 n = a_nrm; vec4 col = a_col; vec3 bake = a_bake * u_bakeMul; float layer = a_mat.x; float gloss = a_mat.y; float sp = a_mat.z;
  if (sp > 8.5) { float h = max(p.y, 0.0); p.x += sin(u_time*1.3 + a_pos.z*0.7 + a_pos.x)*0.07*h; p.z += cos(u_time*1.1 + a_pos.x*0.9)*0.05*h; }
#ifdef INSTANCED
  mat4 im = mat4(i_m0, i_m1, i_m2, i_m3);
  vec3 wp = (im * vec4(p, 1.0)).xyz; vec3 wn = normalize(mat3(im) * n);
  col = vec4(col.rgb * i_col.rgb, col.a + i_col.a); bake = i_light.rgb; layer = i_light.w;
#else
  vec3 wp = (u_model * vec4(p, 1.0)).xyz; vec3 wn = normalize(mat3(u_model) * n);
#endif
#ifdef WAVE
  // parked cars (sp = 7 + encoded centre cell): when the tidal front reaches a car it is lifted, tipped over along the
  // travel direction, spun and shoved, then sinks out of sight under the floor (it used to stay parked under the flood)
  if (sp > 6.5 && sp < 7.5 && u_wv2.z > 0.5) {
    float code = floor((sp - 7.0) * 10000.0 + 0.5) - 1.0;
    if (code >= 0.0) {
      vec2 cc = vec2(floor(code / 64.0), code - floor(code / 64.0) * 64.0); float wd; wvH(cc, wd);
      float hs = fract(sin(dot(cc, vec2(12.9898, 78.233))) * 43758.5453), k = smoothstep(-0.5, 2.4, wd), ks = smoothstep(2.0, 11.0, wd);
      vec3 dir = vec3(u_wv.x, 0.0, u_wv.y), ax = vec3(dir.z, 0.0, -dir.x), pv = vec3(cc.x, 0.7, cc.y);
      float th = k * (0.45 + 0.6 * hs) + ks * 0.9, ps = (hs > 0.5 ? 1.0 : -1.0) * (0.3 + 0.7 * hs) * smoothstep(0.0, 6.0, wd);
      float c1 = cos(ps), s1 = sin(ps), c2 = cos(th), s2 = sin(th);
      vec3 q = wp - pv; q = vec3(c1 * q.x + s1 * q.z, q.y, -s1 * q.x + c1 * q.z); q = q * c2 + cross(ax, q) * s2 + ax * dot(ax, q) * (1.0 - c2);
      vec3 m = vec3(c1 * wn.x + s1 * wn.z, wn.y, -s1 * wn.x + c1 * wn.z); wn = normalize(m * c2 + cross(ax, m) * s2 + ax * dot(ax, m) * (1.0 - c2));
      wp = pv + q + dir * (1.3 * smoothstep(0.0, 5.0, wd)) + vec3(0.0, 0.8 * k * (1.0 - ks) - 3.4 * ks, 0.0);
    }
  }
#endif
  float em = col.a;
  if (sp > 0.5 && sp < 4.5) { em *= u_flick[int(sp + 0.5) - 1]; }
  vec3 L = mix(u_ambGnd, u_ambSky, wn.y * 0.5 + 0.5) + bake + u_addLight;
  vec3 V = normalize(u_cam - wp);
  for (int i = 0; i < 12; i++) {
    if (i >= u_nl) break;
    vec3 d = u_lpos[i].xyz - wp; float dist = length(d); float r = u_lpos[i].w;
    if (dist < r) {
      vec3 l = d / max(dist, 0.001); float att = 1.0 - dist / r; att *= att;
      L += u_lcol[i].rgb * att * (max(dot(wn, l), 0.0) * 0.8 + 0.2);
      if (gloss > 0.0) { vec3 h = normalize(l + V); L += u_lcol[i].rgb * att * pow(max(dot(wn, h), 0.0), 28.0) * gloss * 3.0; }
    }
  }
  L += u_dirCol * (max(dot(wn, -u_dirDir), 0.0) * 0.75 + 0.25);
  v_light = L; v_alb = col.rgb; v_em = em; v_layer = layer; v_wp = wp;
  vec4 cp = u_vp * vec4(wp, 1.0);
  if (u_snap.x > 0.0 && cp.w > 0.05) cp.xy = floor(cp.xy / cp.w * u_snap + 0.5) / u_snap * cp.w;
  gl_Position = cp;
  v_uv = a_uv + u_uvScroll; v_aff = vec3(v_uv * cp.w, cp.w);
  float dist = length(wp - u_cam);
  v_fog = clamp((dist - u_fog.x) / max(u_fog.y - u_fog.x, 0.001), 0.0, 1.0);
  if (u_skyMode > 0.5) v_fog = 1.0 - clamp(normalize(wp - u_cam).y * 2.2 + 0.05, 0.0, 1.0);
}`;
const WORLD_FS = `
uniform mediump sampler2DArray u_tex; uniform vec3 u_fogCol; uniform float u_affine; uniform float u_alpha; uniform float u_caustic;
uniform float u_time; uniform float u_emBoost; uniform vec3 u_tint;
in vec2 v_uv; in vec3 v_aff; in vec3 v_alb; in vec3 v_light; in float v_em; in float v_fog; flat in float v_layer; in vec3 v_wp;
out vec4 o;
void main(){
  vec2 uv = mix(v_uv, v_aff.xy / v_aff.z, u_affine);
  vec4 t = texture(u_tex, vec3(uv, v_layer));
#ifndef ADDITIVE
  if (t.a < 0.5) discard;
#endif
  vec3 base = t.rgb * v_alb * u_tint;
  vec3 c = base * v_light + base * v_em * u_emBoost;
  if (u_caustic > 0.0) {
    vec2 q = v_wp.xz * 0.55 + vec2(v_wp.y * 0.3);
    float k = sin(q.x * 2.3 + sin(q.y * 1.7 + u_time * 1.3)) * sin(q.y * 2.1 + sin(q.x * 1.5 - u_time * 1.1));
    c += base * pow(1.0 - abs(k), 8.0) * u_caustic;
  }
#if defined(WAVE) && !defined(ADDITIVE)
  if (u_wv2.z > 0.5) { // tidal wave (separate program variant: zero cost while no wave is running): submerged surfaces get an underwater tint + pixel caustics, passed area stays dark & wet
    float wd; float wh = wvH(v_wp.xz, wd); float dep = wh - v_wp.y;
    if (dep > 0.0 && !(u_wv2.x < 0.04 && wd < -0.9)) {
      vec2 q = floor(v_wp.xz * 6.0) / 6.0; float k = sin(q.x * 2.3 + sin(q.y * 1.7 + u_wv2.w * 1.6)) * sin(q.y * 2.1 + sin(q.x * 1.5 - u_wv2.w * 1.3));
      float m = clamp(dep * 2.2, 0.0, 1.0) * 0.8; c = mix(c, c * vec3(0.32, 0.68, 0.78) + vec3(0.01, 0.05, 0.07), m) + base * vec3(0.5, 0.85, 0.9) * pow(1.0 - abs(k), 9.0) * 0.7 * m;
    } else if (wd > 0.0) c *= 0.8;
  }
#endif
  float f = v_fog * (1.0 - clamp(v_em * 0.3, 0.0, 0.7));
#ifdef ADDITIVE
  o = vec4(base * v_em * u_emBoost * (1.0 - f) * u_alpha, 1.0);
#else
  o = vec4(mix(c, u_fogCol, f), u_alpha);
#endif
}`;
const POST_VS = `out vec2 v_uv; void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v_uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const BRIGHT_FS = `uniform sampler2D u_src; uniform vec2 u_texel; uniform float u_thr; in vec2 v_uv; out vec4 o;
void main(){ vec3 c = texture(u_src, v_uv + u_texel * vec2(-0.5,-0.5)).rgb + texture(u_src, v_uv + u_texel * vec2(0.5,-0.5)).rgb
 + texture(u_src, v_uv + u_texel * vec2(-0.5,0.5)).rgb + texture(u_src, v_uv + u_texel * vec2(0.5,0.5)).rgb; c *= 0.25;
 float l = max(c.r, max(c.g, c.b)); float k = max(l - u_thr, 0.0) / max(l, 0.0001); o = vec4(c * k, 1.0); }`;
const BLUR_FS = `uniform sampler2D u_src; uniform vec2 u_dir; in vec2 v_uv; out vec4 o;
void main(){ vec3 c = texture(u_src, v_uv).rgb * 0.227027;
 c += (texture(u_src, v_uv + u_dir * 1.3846).rgb + texture(u_src, v_uv - u_dir * 1.3846).rgb) * 0.3162162;
 c += (texture(u_src, v_uv + u_dir * 3.2307).rgb + texture(u_src, v_uv - u_dir * 3.2307).rgb) * 0.0702702; o = vec4(c, 1.0); }`;
const COMP_FS = `uniform sampler2D u_scene; uniform sampler2D u_bloom; uniform vec2 u_res; uniform vec2 u_out;
uniform float u_ca; uniform float u_bloomAmt; uniform float u_contrast; uniform float u_pivot; uniform float u_sat; uniform float u_expo; uniform float u_vig;
uniform float u_scan; uniform float u_hurt; uniform float u_flash; uniform float u_glitch; uniform float u_water; uniform float u_time; uniform float u_flood;
uniform vec3 u_tintCol; uniform vec3 u_flashCol; uniform vec4 u_wl; uniform vec2 u_floodDir;
uniform sampler2D u_ui; uniform vec2 u_uiRes; uniform float u_uiK; uniform float u_uiFx; uniform float u_vhs; uniform float u_menu; uniform float u_uiScan;
in vec2 v_uv; out vec4 o;
float hash(float n){ return fract(sin(n) * 43758.5453); }
void main(){
  vec2 uv = v_uv; vec2 ip = floor(v_uv * u_res);
  // VHS pause / tape-stop: rolling tracking band, per-row tearing, slight wobble (menus get a faint band)
  float vh = max(u_vhs, u_menu * 0.3), band = fract(u_time * 0.17), bd = abs(v_uv.y - band); bd = min(bd, 1.0 - bd);
  float bn = smoothstep(0.075, 0.0, bd) * vh;
  if (vh > 0.0) { float row = floor(v_uv.y * u_res.y); uv.x += (hash(row + floor(u_time * 30.0)) - 0.5) * 0.035 * bn + sin(v_uv.y * 47.0 + u_time * 6.0) * 0.0022 * u_vhs; }
  // tidal wave: water sheet sweeping over the camera (from the side the wave comes from) / draining when leaving
  float wm = 0.0, we = 9.0;
#ifdef WAVE
  wm = u_wl.x;
  if (u_wl.y >= 0.0) { vec2 sd = vec2(cos(u_wl.z), sin(u_wl.z)); float q = dot(v_uv - 0.5, sd) * 1.2 + 0.5, pq = dot(v_uv - 0.5, vec2(-sd.y, sd.x));
    float wob = sin(pq * 23.0 + u_time * 9.0) * 0.035 + sin(pq * 61.0 - u_time * 14.0) * 0.012; we = u_wl.y * 1.3 - 0.15 - q + wob; if (u_wl.w < 0.0) we = -we;
    wm = step(0.0, we); }
#endif
  float wwob = max(u_water, wm);
  if (wwob > 0.0) { uv.x += sin(uv.y * 17.0 + u_time * 2.2) * 0.005 * wwob; uv.y += cos(uv.x * 13.0 + u_time * 1.7) * 0.004 * wwob; }
  if (u_glitch > 0.0) { float row = floor(uv.y * u_res.y / 3.0); float tt = floor(u_time * 24.0);
    if (hash(row * 1.31 + tt) > 1.0 - u_glitch * 0.55) uv.x += (hash(row * 7.7 + tt) - 0.5) * 0.14 * u_glitch; }
  vec2 cd = uv - 0.5;
  vec2 off = cd * (u_ca + u_glitch * 1.5) * 8.0 / u_res;
  vec3 c = vec3(texture(u_scene, uv + off).r, texture(u_scene, uv).g, texture(u_scene, uv - off).b);
  c += texture(u_bloom, uv).rgb * u_bloomAmt;
  c *= u_expo;
  c = clamp((c - u_pivot) * u_contrast + u_pivot, 0.0, 1.25);
  float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, u_sat) * u_tintCol;
  float v = smoothstep(0.9, 0.25, length(cd * vec2(1.0, 0.8)));
  c *= mix(1.0 - u_vig, 1.0, v);
  c = mix(c, vec3(0.55, 0.0, 0.02), clamp(u_hurt * ((1.0 - v) * 0.9 + 0.12), 0.0, 0.9));
#ifdef WAVE
  if (wm > 0.0) { c = mix(c, vec3(0.02, 0.2, 0.3) + c * 0.45, 0.72 * wm); c += vec3(0.08, 0.2, 0.24) * pow(max(0.0, sin(v_uv.x * 19.0 + v_uv.y * 7.0 + u_time * 1.3)), 10.0) * v_uv.y * 0.6 * wm; }
  c += vec3(0.75, 0.95, 1.0) * smoothstep(0.03, 0.0, abs(we)) * 0.85;
#endif
  if (u_flood > 0.0) {
    float line = u_flood * 1.35 - 0.18 + (v_uv.x - 0.5) * u_floodDir.x * 0.22 * (1.0 - u_flood) + sin(v_uv.x * 11.0 + u_time * 6.0) * 0.035 + sin(v_uv.x * 29.0 - u_time * 9.0) * 0.012 + sin(v_uv.x * 4.0 - u_time * 3.0) * 0.03;
    float d = line - v_uv.y;
    if (d > 0.0) c = mix(c, vec3(0.02, 0.22, 0.32) + c * 0.35, 0.78);
    c += vec3(0.75, 0.95, 1.0) * smoothstep(0.035, 0.0, abs(d)) * 0.9;
  }
  c = mix(c, u_flashCol, clamp(u_flash, 0.0, 1.0));
  if (vh > 0.0) { float l2 = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(c, vec3(l2) * vec3(1.02, 0.98, 0.84), 0.5 * u_vhs); c *= 1.0 - 0.12 * u_vhs;
    c += (hash(floor(v_uv.y * u_res.y) * 3.1 + floor(v_uv.x * u_res.x * 0.25) + floor(u_time * 24.0)) - 0.5) * 0.45 * bn; }
  const float B[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
  ivec2 bp = ivec2(ip) & 3; float bt = B[bp.y * 4 + bp.x] / 16.0;
  float Lq = 31.0; c = floor(clamp(c + (bt - 0.5) / Lq, 0.0, 1.0) * Lq + 0.5) / Lq;
  float p = fract(gl_FragCoord.y / (u_out.y / u_res.y));
  c *= (1.0 - u_scan * (0.5 + 0.5 * cos(6.2831853 * p))) * (1.0 + u_scan * 0.5);
  // pixel UI layer (integer-scaled, top-left aligned): per-row VHS jitter, 1px chroma fringe, own scanline, grain
  vec2 fc = gl_FragCoord.xy; float dy = u_out.y - fc.y, ry = floor(dy / u_uiK), rx = floor(fc.x / u_uiK);
  if (rx < u_uiRes.x && ry < u_uiRes.y) {
    float jit = 0.0; if (u_uiFx > 0.0) { float h = hash(ry * 1.7 + floor(u_time * 13.0)); jit = h > 0.9965 ? 1.0 : h < 0.0015 ? -1.0 : 0.0; }
    vec2 tuv = vec2((rx + jit + 0.5) / u_uiRes.x, (ry + 0.5) / u_uiRes.y);
    vec4 ui = texture(u_ui, tuv); vec3 u = ui.rgb; float a = ui.a;
    if (u_uiFx > 0.0 && u_uiK >= 2.0) { float dx = 1.0 / (u_uiRes.x * u_uiK); vec4 uL = texture(u_ui, tuv + vec2(dx, 0.0)), uR = texture(u_ui, tuv - vec2(dx, 0.0));
      u = mix(u, vec3(uL.r, ui.g, uR.b), 0.55); a = mix(a, max(ui.a, max(uL.a, uR.a)), 0.55); }
    float j = dy - ry * u_uiK; if (u_uiScan > 0.0 && u_uiK >= 2.0 && j >= u_uiK - 1.0) u *= u_uiK >= 3.0 ? 0.68 : 0.82;
    u += (hash(fc.x * 0.37 + fc.y * 1.13 + floor(u_time * 30.0)) - 0.5) * 0.06 * a;
    c = c * (1.0 - a) + u;
  }
  o = vec4(c, 1.0);
}`;
// Cheap mobile composite: one scene fetch + one UI fetch, no CRT/VHS/water/bloom math. Used by the touch
// "light graphics" profile so a software or low-end WebGL driver does not spend its whole budget in COMP_FS.
const LITE_FS = `uniform sampler2D u_scene; uniform sampler2D u_ui; uniform vec2 u_uiRes; uniform float u_uiK; uniform vec2 u_out; in vec2 v_uv; out vec4 o;
void main(){ vec3 c = clamp(texture(u_scene, v_uv).rgb, 0.0, 1.0); vec2 fc = gl_FragCoord.xy;
  float ry = floor((u_out.y - fc.y) / u_uiK), rx = floor(fc.x / u_uiK);
  if (rx < u_uiRes.x && ry < u_uiRes.y) { vec4 ui = texture(u_ui, vec2((rx + 0.5) / u_uiRes.x, (ry + 0.5) / u_uiRes.y)); c = c * (1.0 - ui.a) + ui.rgb; }
  o = vec4(c, 1.0); }`;
