// ===== mesh builder =====
const LEVEL_N = 56;
class MB {
  constructor() { this.a = []; this.cell = []; this.xf = null; this.sp = 0; } // sp: default vertex flag for a whole prop (7 = sinks under the tidal wave)
  _emit(p, n, uv, o, cellIdx) {
    let x = p[0], y = p[1], z = p[2], nx = n[0], ny = n[1], nz = n[2];
    if (this.xf) {
      const m = this.xf;
      const X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], Z = m[2] * x + m[6] * y + m[10] * z + m[14];
      x = X; y = Y; z = Z;
      const NX = m[0] * nx + m[4] * ny + m[8] * nz, NY = m[1] * nx + m[5] * ny + m[9] * nz, NZ = m[2] * nx + m[6] * ny + m[10] * nz; const l = Math.hypot(NX, NY, NZ) || 1;
      nx = NX / l; ny = NY / l; nz = NZ / l;
    }
    const c = o.col || [1, 1, 1];
    this.a.push(x, y, z, nx, ny, nz, uv[0], uv[1], c[0], c[1], c[2], o.em || 0, 0, 0, 0, o.layer || 0, o.gloss || 0, o.sp || this.sp || 0);
    this.cell.push(cellIdx);
  }
  // P bottom-left, U right edge, V up edge, n normal
  quad(P, U, V, n, o) {
    const lu = Math.hypot(U[0], U[1], U[2]), lv = Math.hypot(V[0], V[1], V[2]);
    const sub = o.sub || 0;
    const nu = sub ? Math.max(1, Math.ceil(lu / sub - 0.001)) : 1, nv = sub ? Math.max(1, Math.ceil(lv / (o.subV || sub) - 0.001)) : 1;
    const ud = [U[0] / lu, U[1] / lu, U[2] / lu], vd = [V[0] / lv, V[1] / lv, V[2] / lv];
    const su = o.su || 1, sv = o.sv || o.su || 1, mode = o.uv || "world";
    const pt = (i, j) => [P[0] + U[0] * i / nu + V[0] * j / nv, P[1] + U[1] * i / nu + V[1] * j / nv, P[2] + U[2] * i / nu + V[2] * j / nv];
    const uvf = (p, i, j) => {
      let u, v;
      if (mode === "local") { u = (i / nu) * (o.ru || 1); v = (1 - j / nv) * (o.rv || 1); }
      else if (mode === "wu_lv") { u = (ud[0] * p[0] + ud[1] * p[1] + ud[2] * p[2]) / su; v = 1 - j / nv; }
      else { u = (ud[0] * p[0] + ud[1] * p[1] + ud[2] * p[2]) / su; v = -(vd[0] * p[0] + vd[1] * p[1] + vd[2] * p[2]) / sv; }
      return [u + (o.uo || 0), v + (o.vo || 0)];
    };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const p0 = pt(i, j), p1 = pt(i + 1, j), p2 = pt(i + 1, j + 1), p3 = pt(i, j + 1);
      const t0 = uvf(p0, i, j), t1 = uvf(p1, i + 1, j), t2 = uvf(p2, i + 1, j + 1), t3 = uvf(p3, i, j + 1);
      let cx = (p0[0] + p2[0]) / 2 + n[0] * 0.3, cz = (p0[2] + p2[2]) / 2 + n[2] * 0.3;
      if (this.xf) { const m = this.xf, X = m[0] * cx + m[8] * cz + m[12], Z = m[2] * cx + m[10] * cz + m[14]; cx = X; cz = Z; }
      const ci = clamp(Math.floor(cz), 0, LEVEL_N - 1) * LEVEL_N + clamp(Math.floor(cx), 0, LEVEL_N - 1);
      this._emit(p0, n, t0, o, ci); this._emit(p1, n, t1, o, ci); this._emit(p2, n, t2, o, ci);
      this._emit(p0, n, t0, o, ci); this._emit(p2, n, t2, o, ci); this._emit(p3, n, t3, o, ci);
    }
  }
  // faces: string containing any of "px nx py ny pz nz" ; per-face override via o.faces = {py:{...}}
  box(x0, y0, z0, x1, y1, z1, o, faces = "px nx py ny pz nz") {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, F = o.faces || {};
    const f = (k) => faces.indexOf(k) >= 0;
    const oo = (k) => (F[k] ? Object.assign({}, o, F[k]) : o);
    if (f("px")) this.quad([x1, y0, z1], [0, 0, -dz], [0, dy, 0], [1, 0, 0], oo("px"));
    if (f("nx")) this.quad([x0, y0, z0], [0, 0, dz], [0, dy, 0], [-1, 0, 0], oo("nx"));
    if (f("pz")) this.quad([x0, y0, z1], [dx, 0, 0], [0, dy, 0], [0, 0, 1], oo("pz"));
    if (f("nz")) this.quad([x1, y0, z0], [-dx, 0, 0], [0, dy, 0], [0, 0, -1], oo("nz"));
    if (f("py")) this.quad([x0, y1, z1], [dx, 0, 0], [0, 0, -dz], [0, 1, 0], oo("py"));
    if (f("ny")) this.quad([x0, y0, z0], [dx, 0, 0], [0, 0, dz], [0, -1, 0], oo("ny"));
  }
  // box centered with size, using local uv
  cbox(cx, cy, cz, sx, sy, sz, o, faces) { this.box(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, o, faces); }
  withXf(m, fn) { const prev = this.xf; if (prev) { const t = m4.create(); m4.mul(t, prev, m); this.xf = t; } else this.xf = m; fn(); this.xf = prev; }
  // tube through points (array of [x,y,z]), radius r, segs
  tube(pts, r, segs, o) {
    const rings = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
      let ux = 0, uy = 1, uz = 0; if (Math.abs(ty) > 0.9) { ux = 1; uy = 0; }
      let sx = ty * uz - tz * uy, sy = tz * ux - tx * uz, sz = tx * uy - ty * ux; const sl = Math.hypot(sx, sy, sz); sx /= sl; sy /= sl; sz /= sl;
      const qx = sy * tz - sz * ty, qy = sz * tx - sx * tz, qz = sx * ty - sy * tx;
      const ring = [];
      for (let k = 0; k <= segs; k++) { const t = (k / segs) * TAU, c = Math.cos(t), s = Math.sin(t); const nx = sx * c + qx * s, ny = sy * c + qy * s, nz = sz * c + qz * s; ring.push([pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r, nx, ny, nz]); }
      rings.push(ring);
    }
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < segs; k++) {
      const A = rings[i][k], B = rings[i][k + 1], C = rings[i + 1][k + 1], D = rings[i + 1][k];
      const ci = clamp(Math.floor(A[2]), 0, LEVEL_N - 1) * LEVEL_N + clamp(Math.floor(A[0]), 0, LEVEL_N - 1);
      const uv = (kk, ii) => [kk / segs * 2, ii * 0.5];
      const e = (P, kk, ii) => this._emit([P[0], P[1], P[2]], [P[3], P[4], P[5]], uv(kk, ii), o, ci);
      e(A, k, i); e(D, k, i + 1); e(C, k + 1, i + 1); e(A, k, i); e(C, k + 1, i + 1); e(B, k + 1, i);
    }
  }
  data() { return new Float32Array(this.a); }
}
function unitCubeData() { const b = new MB(); b.box(-0.5, -0.5, -0.5, 0.5, 0.5, 0.5, { uv: "local" }); return b.data(); }
function unitQuadData() { const b = new MB(); b.quad([-0.5, -0.5, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], { uv: "local" }); return b.data(); }
