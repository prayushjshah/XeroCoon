// Meshing functions copied from app.js (scalar field, blur, surface nets, Taubin smoothing, orientation) for the campus renderer.
import * as THREE from 'three';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const GX0 = 0, GZ0 = 0, NX = 1, NZ = 1, S = 1;
class Field {
  constructor(ox, oy, oz, c, nx, ny, nz) { Object.assign(this, { ox, oy, oz, c, nx, ny, nz }); this.d = new Float32Array(nx * ny * nz); this.x1 = ox + (nx - 1) * c; this.y1 = oy + (ny - 1) * c; this.z1 = oz + (nz - 1) * c; }
  static over(c, L, H) { const ox = GX0 - 3.6, oz = GZ0 - 3.6, oy = -1.8; return new Field(ox, oy, oz, c, Math.ceil((NX * S + 7.2) / c) + 1, Math.ceil((L * H + 1.8 + 4) / c) + 1, Math.ceil((NZ * S + 7.2) / c) + 1); }
  sample(x, y, z) {
    const fx = (x - this.ox) / this.c, fy = (y - this.oy) / this.c, fz = (z - this.oz) / this.c;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= this.nx - 1 || fy >= this.ny - 1 || fz >= this.nz - 1) return 0;
    const i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k, nx = this.nx, nxy = nx * this.ny, d = this.d, o = i + nx * j + nxy * k;
    const a = d[o] + (d[o + 1] - d[o]) * u, b = d[o + nx] + (d[o + nx + 1] - d[o + nx]) * u;
    const c2 = d[o + nxy] + (d[o + nxy + 1] - d[o + nxy]) * u, e = d[o + nxy + nx] + (d[o + nxy + nx + 1] - d[o + nxy + nx]) * u;
    const ab = a + (b - a) * v, ce = c2 + (e - c2) * v; return ab + (ce - ab) * w;
  }
  grad(x, y, z, out) { const h = this.c * 0.5; out[0] = this.sample(x + h, y, z) - this.sample(x - h, y, z); out[1] = this.sample(x, y + h, z) - this.sample(x, y - h, z); out[2] = this.sample(x, y, z + h) - this.sample(x, y, z - h); const s = 1 / (2 * h); out[0] *= s; out[1] *= s; out[2] *= s; return out; }
  exit(px, py, pz, dx, dy, dz) {
    let tmax = 1e9;
    const f = (p, d, lo, hi) => { if (d > 1e-9) tmax = Math.min(tmax, (hi - p) / d); else if (d < -1e-9) tmax = Math.min(tmax, (lo - p) / d); };
    f(px, dx, this.ox, this.x1); f(py, dy, this.oy, this.y1); f(pz, dz, this.oz, this.z1); return Math.max(0, tmax);
  }
  forEach(fn) { let o = 0; for (let k = 0; k < this.nz; k++) for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++, o++) fn(this.ox + i * this.c, this.oy + j * this.c, this.oz + k * this.c, o); }
}
function blur3(F, sigma) {
  const sc = sigma / F.c; if (sc < 0.05) return;
  const r = Math.ceil(2.5 * sc), K = new Float32Array(2 * r + 1); let s = 0;
  for (let i = -r; i <= r; i++) { K[i + r] = Math.exp(-i * i / (2 * sc * sc)); s += K[i + r]; } for (let i = 0; i < K.length; i++) K[i] /= s;
  const { nx, ny, nz } = F; let a = F.d, b = new Float32Array(a.length);
  const pass = (n, stride, outer) => {
    for (const base of outer) for (let x = 0; x < n; x++) { let acc = 0; for (let q = -r; q <= r; q++) { const xx = x + q; if (xx < 0 || xx >= n) continue; acc += a[base + xx * stride] * K[q + r]; } b[base + x * stride] = acc; }
    const t = a; a = b; b = t;
  };
  const bx = [], by = [], bz = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) bx.push(nx * (j + ny * k));
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) by.push(i + nx * ny * k);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) bz.push(i + nx * j);
  pass(nx, 1, bx); pass(ny, nx, by); pass(nz, nx * ny, bz);
  F.d = a;
}
const EDGES = []; for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) { const x = a ^ b; if (x === 1 || x === 2 || x === 4) EDGES.push([a, b]); }
function surfaceNets(F, iso) {
  const { nx, ny, nz, d, c, ox, oy, oz } = F, cnx = nx - 1, cny = ny - 1, cnz = nz - 1;
  const vid = new Int32Array(cnx * cny * cnz).fill(-1), pos = [], cv = new Float32Array(8);
  for (let k = 0; k < cnz; k++) for (let j = 0; j < cny; j++) for (let i = 0; i < cnx; i++) {
    let mask = 0;
    for (let b = 0; b < 8; b++) { const v = d[(i + (b & 1)) + nx * ((j + ((b >> 1) & 1)) + ny * (k + ((b >> 2) & 1)))]; cv[b] = v; if (v >= iso) mask |= 1 << b; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of EDGES) {
      if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
      const t = (iso - cv[a]) / (cv[b] - cv[a]);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t; n++;
    }
    vid[i + cnx * (j + cny * k)] = pos.length / 3;
    pos.push(ox + (i + sx / n) * c, oy + (j + sy / n) * c, oz + (k + sz / n) * c);
  }
  const idx = [], cell = (i, j, k) => vid[i + cnx * (j + cny * k)];
  const P3 = (v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
  const quad = (a, b, c2, e) => {
    if (a < 0 || b < 0 || c2 < 0 || e < 0) return;
    const A = P3(a), Cc = P3(c2), B = P3(b), E = P3(e);
    const d1 = (A[0] - Cc[0]) ** 2 + (A[1] - Cc[1]) ** 2 + (A[2] - Cc[2]) ** 2, d2 = (B[0] - E[0]) ** 2 + (B[1] - E[1]) ** 2 + (B[2] - E[2]) ** 2;
    if (d1 <= d2) idx.push(a, b, c2, a, c2, e); else idx.push(a, b, e, b, c2, e);
  };
  const ins = (i, j, k) => d[i + nx * (j + ny * k)] >= iso;
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) if (ins(i, j, k) !== ins(i + 1, j, k)) quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k));
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) if (ins(i, j, k) !== ins(i, j + 1, k)) quad(cell(i - 1, j, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i - 1, j, k));
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) if (ins(i, j, k) !== ins(i, j, k + 1)) quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k));
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
function taubin(M, iters, F = null) {
  if (iters <= 0 && !F) return M;
  const nv = M.pos.length / 3, nb = Array.from({ length: nv }, () => new Set());
  for (let t = 0; t < M.idx.length; t += 3) { const a = M.idx[t], b = M.idx[t + 1], c = M.idx[t + 2]; nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); }
  const p = M.pos, tmp = new Float32Array(p.length);
  const step = (f) => {
    for (let v = 0; v < nv; v++) { let sx = 0, sy = 0, sz = 0, n = 0; for (const u of nb[v]) { sx += p[u * 3]; sy += p[u * 3 + 1]; sz += p[u * 3 + 2]; n++; } if (!n) { tmp[v * 3] = p[v * 3]; tmp[v * 3 + 1] = p[v * 3 + 1]; tmp[v * 3 + 2] = p[v * 3 + 2]; continue; } tmp[v * 3] = p[v * 3] + f * (sx / n - p[v * 3]); tmp[v * 3 + 1] = p[v * 3 + 1] + f * (sy / n - p[v * 3 + 1]); tmp[v * 3 + 2] = p[v * 3 + 2] + f * (sz / n - p[v * 3 + 2]); }
    p.set(tmp);
  };
  for (let i = 0; i < iters; i++) { step(0.5); step(-0.53); }
  if (F) { const g = [0, 0, 0]; for (let v = 0; v < nv; v++) for (let it = 0; it < 3; it++) { const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2]; const f = F.sample(x, y, z) - 0.5; F.grad(x, y, z, g); const gg = g[0] * g[0] + g[1] * g[1] + g[2] * g[2]; if (gg < 1e-6) break; const s = clamp(f / gg, -0.6, 0.6); p[v * 3] -= g[0] * s; p[v * 3 + 1] -= g[1] * s; p[v * 3 + 2] -= g[2] * s; } }
  return M;
}
function orient(M, F) { // make every triangle face outward (against the field gradient)
  const p = M.pos, I = M.idx, g = [0, 0, 0];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    F.grad((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3, g);
    if (nx * g[0] + ny * g[1] + nz * g[2] > 0) { const s = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = s; }
  }
  return M;
}
function meshGeo(M) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(M.pos, 3)); g.setIndex(new THREE.BufferAttribute(M.idx, 1)); g.computeVertexNormals(); return g; }
function meshArea(M) { let A = 0; const p = M.pos, I = M.idx; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; if ((p[a + 1] + p[b + 1] + p[c + 1]) / 3 < 0) continue; const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]; A += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); } return A; }
export { Field, blur3, surfaceNets, taubin, orient, meshGeo };
