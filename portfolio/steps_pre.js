// XeroCoon, steps 01-13 of the web app (app.js), run on the real Sarkhej Roza model (campus.js) instead of the app's idealised
// column grid. The algorithms are app.js's, unchanged in logic (sun hours, 4-8 h band, voxel primitive, polyomino body plans,
// shade fitness, genetic algorithm, weaving, cocoon, column modifier). What differs is the site:
//  - the grid is the column hall's own bay (2.77 m, aligned to the 92 real columns in model_user/columns.json), extended over
//    the enclosure the museum covers; each cell stands on the real ground (model_user/ground.bin)
//  - voxels sit in absolute storeys of 3.75 m from the lower court (-5.7 m), so a body plan steps up onto the plinth
//  - site shading is the 1 m height map of terrain, ruins and columns (model_user/top.bin)
//  - the modifier (step 13) tests the real columns
// Step 14 is the author's massing, drawn by hand from here; steps 15-26 are steps_user.js.
import * as THREE from 'three';
import { Field, blur3, surfaceNets, taubin, orient } from './xcmesh.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const frame = () => new Promise(r => setTimeout(r, 0));
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash(i, j, k, s) { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177) ^ Math.imul(s + 17, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise3(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf), c = (a, b, d) => hash(xi + a, yi + b, zi + d, s);
  const x00 = lerp(c(0, 0, 0), c(1, 0, 0), u), x10 = lerp(c(0, 1, 0), c(1, 1, 0), u), x01 = lerp(c(0, 0, 1), c(1, 0, 1), u), x11 = lerp(c(0, 1, 1), c(1, 1, 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}
const RAMPC = [[0, '#2b3a9b'], [0.22, '#3d86cc'], [0.45, '#79c6a0'], [0.62, '#f2d43c'], [0.8, '#f08a2c'], [1, '#d4301f']].map(([t, h]) => [t, new THREE.Color(h)]);
function ramp(t, out) { t = clamp(t, 0, 1); for (let i = 1; i < RAMPC.length; i++) if (t <= RAMPC[i][0]) { const [t0, c0] = RAMPC[i - 1], [t1, c1] = RAMPC[i]; return out.copy(c0).lerp(c1, (t - t0) / (t1 - t0)); } return out.copy(RAMPC[RAMPC.length - 1][1]); }
const C = { blue: new THREE.Color('#2f45b5'), red: new THREE.Color('#d8382b'), yellow: new THREE.Color('#f2c832'), pale: new THREE.Color('#9fabea'), grey: new THREE.Color('#e3e0da'), dark: new THREE.Color('#1d2c7a'), mid: new THREE.Color('#7d8ad8'), white: new THREE.Color('#f4f3ef') };

// the app's parameters (app.js P), same values; H is the cores' storey
const P = { doy: 80, dt: 30, sub: 2, bandLo: 4, bandHi: 8, H: 3.75, L: 5, shadeT: 3, transB: 1.5, pop: 24, gens: 40, mut: 0.15, seed: 7,
  keepTrans: true, blend: 0.5, res: 0.6, cocoonSigma: 1.5, inflate: 0.33, bulge: 0.06, relax: 6, colThr: 50, colRad: 1.0 };
const PIECES = [
  { n: '1×1', c: [[0, 0]] }, { n: '1×2', c: [[0, 0], [1, 0]] }, { n: '1×3', c: [[0, 0], [1, 0], [2, 0]] }, { n: 'L3', c: [[0, 0], [1, 0], [0, 1]] },
  { n: 'T', c: [[0, 0], [1, 0], [2, 0], [1, 1]] }, { n: 'L4', c: [[0, 0], [1, 0], [2, 0], [0, 1]] }, { n: '2×2', c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { n: 'S', c: [[0, 0], [1, 0], [1, 1], [2, 1]] }];
for (const p of PIECES) { p.rots = []; let c = p.c; for (let r = 0; r < 4; r++) { p.rots.push(c); c = c.map(([a, b]) => [-b, a]); } }
const PIECE_COL = [C.red, C.yellow, C.yellow, C.yellow, C.blue, C.blue, C.blue, C.yellow];

const LAT0 = 22.99355, LON0 = 72.5054, TZ = 5.5;
function sunAt(doy, hour) {
  const g = 2 * Math.PI / 365 * (doy - 1 + (hour - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const de = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = ((hour * 60 + eq + 4 * LON0 - 60 * TZ) / 4 - 180) * Math.PI / 180, ph = LAT0 * Math.PI / 180;
  const cz = Math.sin(ph) * Math.sin(de) + Math.cos(ph) * Math.cos(de) * Math.cos(ha), alt = Math.PI / 2 - Math.acos(clamp(cz, -1, 1));
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(ph) - Math.tan(de) * Math.cos(ph)) + Math.PI, ca = Math.cos(alt);
  return { alt, az, dir: [ca * Math.sin(az), Math.sin(alt), -ca * Math.cos(az)] };
}

const R = {};
let S, NX, NZ, GX0, GZ0, NCELL, YB, NL, COLS;
const dsmAt = (arr, x, z) => { const D = R.dsm, i = Math.floor((x - D.x0) / D.C), j = Math.floor((z - D.z0) / D.C); if (i < 0 || j < 0 || i >= D.nx || j >= D.nz) return -1e9; return arr[i + D.nx * j]; };
function ctxBlocked(px, py, pz, dx, dy, dz) {   // ray march over the height map of terrain, ruins and columns
  const D = R.dsm; if (dy <= 0) return true;
  for (let t = 0.6; t < 260; t += 0.5) { const y = py + dy * t; if (y > D.topMax) return false; const h = dsmAt(R.top, px + dx * t, pz + dz * t); if (h === -1e9) return false; if (h > y) return true; }
  return false;
}
const voxIdx = (i, j, k) => i + NX * (j + NZ * k);
const cellCenter = (i, j) => [GX0 + (i + 0.5) * S, GZ0 + (j + 0.5) * S];

async function load() {
  const bin = async (u) => new Float32Array(await (await fetch(u)).arrayBuffer());
  R.dsm = await (await fetch('model_user/dsm.json')).json(); R.top = await bin('model_user/top.bin'); R.gnd = await bin('model_user/ground.bin');
  const cj = await (await fetch('model_user/columns.json')).json();
  COLS = cj.cols.map(([x, z], n) => ({ x, z, b: cj.base[n], t: cj.top[n] }));
  // the column hall's bay, from the real columns: median spacing, grid lines through the columns
  S = 2.77; const ax = -10.4, az = -11.5;
  const X0 = -76, X1 = 48, Z0 = -30, Z1 = 103;
  GX0 = ax - Math.ceil((ax - X0) / S) * S; GZ0 = az - Math.ceil((az - Z0) / S) * S;
  NX = Math.ceil((X1 - GX0) / S); NZ = Math.ceil((Z1 - GZ0) / S); NCELL = NX * NZ;
  YB = -5.7; NL = 8;                       // storeys from the lower court; the plinth (+6.0) starts at storey 3
  R.gc = new Float32Array(NCELL); R.base = new Int8Array(NCELL); R.open = new Uint8Array(NCELL);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const [x, z] = cellCenter(i, j), c = i + NX * j; let g = -1e9, t = -1e9, ok = true;
    for (const [a, b] of [[-.3, -.3], [.3, -.3], [-.3, .3], [.3, .3], [0, 0]]) { const gx = dsmAt(R.gnd, x + a * S, z + b * S), tx = dsmAt(R.top, x + a * S, z + b * S); if (gx === -1e9) ok = false; g = Math.max(g, gx); t = Math.max(t, tx); if (tx - gx > 0.6) ok = false; }
    R.gc[c] = g; const k = Math.round((g - YB) / P.H); R.base[c] = clamp(k, 0, NL - 1);
    R.open[c] = ok && g > YB - 1 && g < YB + (NL - P.L) * P.H + 1 ? 1 : 0;   // open ground, no ruin standing on it
  }
  R.sun = []; R.dayHours = 0;
  for (let m = P.dt / 2; m < 1440; m += P.dt) { const h = m / 60, s = sunAt(P.doy, h); if (s.alt > 0.035) { R.sun.push({ ...s, hour: h, w: P.dt / 60 }); R.dayHours += P.dt / 60; } }
}

const STEP = {
  async s01() {   // hours of direct sun on every open ground cell
    const n = P.sub; R.ground = new Float32Array(NCELL).fill(-1);
    for (let j = 0; j < NZ; j++) { for (let i = 0; i < NX; i++) {
      const c = i + NX * j; if (!R.open[c]) continue; let hrs = 0;
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
        const x = GX0 + (i + (a + 0.5) / n) * S, z = GZ0 + (j + (b + 0.5) / n) * S, y = dsmAt(R.top, x, z) + 0.1;
        for (const s of R.sun) if (!ctxBlocked(x, y, z, ...s.dir)) hrs += s.w;
      }
      R.ground[c] = hrs / (n * n);
    } if (j % 6 === 0) await frame(); }
  },
  async s02() { R.sel = new Uint8Array(NCELL); R.selList = []; for (let c = 0; c < NCELL; c++) if (R.ground[c] >= P.bandLo && R.ground[c] <= P.bandHi) { R.sel[c] = 1; R.selList.push(c); } },
  async s03() {   // site visibility of every voxel slot for every sun step; DDA constants; the primitive
    const ns = R.sun.length; R.ns = ns; R.ctxVis = new Uint8Array(NCELL * NL * ns);
    for (const c of R.selList) { const i = c % NX, j = Math.floor(c / NX), [x, z] = cellCenter(i, j);
      for (let k = R.base[c]; k < NL; k++) { const y = YB + k * P.H + P.H / 2, v = voxIdx(i, j, k); for (let s = 0; s < ns; s++) R.ctxVis[v * ns + s] = ctxBlocked(x, y, z, ...R.sun[s].dir) ? 0 : 1; } }
    R.dda = R.sun.map(s => { const [dx, dy, dz] = s.dir, u = dx / S, w = dy / P.H, v = dz / S, td = a => Math.abs(a) < 1e-9 ? 1e9 : 1 / Math.abs(a); return { si: Math.sign(u), sj: Math.sign(v), tdi: td(u), tdj: td(v), tdk: td(w) }; });
    let best = -1, bd = 1e9; const cx = R.selList.reduce((a, c) => a + c % NX, 0) / R.selList.length, cz = R.selList.reduce((a, c) => a + Math.floor(c / NX), 0) / R.selList.length;
    for (const c of R.selList) { const d = (c % NX - cx) ** 2 + (Math.floor(c / NX) - cz) ** 2; if (d < bd) { bd = d; best = c; } }
    R.prim = best; R.target = clamp(Math.round(R.selList.length * 1.1), 120, 700);
  },
  async s04() { R.pieceIdx = PIECES.map((p, i) => i); },
  async s05() {   // fitness on a test extrusion: three storeys on every selected cell
    const occ = new Uint8Array(NCELL * NL), vox = [];
    for (const c of R.selList) for (let k = R.base[c]; k < Math.min(NL, R.base[c] + 3); k++) { const v = c + NCELL * k; occ[v] = 1; vox.push(v); }
    R.test = { occ, vox, ...classify(occ, vox) };
  },
  async ga(log) { await runGA(log); },
  async s11() {
    const fin = R.snaps[4], keep = new Uint8Array(NCELL * NL);
    fin.vox.forEach((v, n) => { if (fin.cls[n] === 2 || (P.keepTrans && fin.cls[n] === 1)) keep[v] = 1; });
    largestComponent(keep); R.keep = keep; R.occF = rasterOcc(keep);
    const F = cloneField(R.occF); blur3(F, P.blend); R.M11 = orient(surfaceNets(F, 0.5), F);
  },
  async s12() {
    const F = cloneField(R.occF); blur3(F, P.cocoonSigma); const sd = P.seed * 7 + 3;
    F.forEach((x, y, z, o) => { F.d[o] = F.d[o] - P.inflate + 0.5 + P.bulge * (vnoise3(x * 0.22, y * 0.22, z * 0.22, sd) - 0.5) * 2; });
    R.F12 = F; R.M12 = orient(taubin(surfaceNets(F, 0.5), P.relax), F);
  },
  async s13() {   // the modifier, on the real columns: take in at >= 50 % inside, push out below
    const F = cloneField(R.F12); R.colState = []; const sig = P.colRad, a = 0.65, thr = P.colThr / 100;
    for (const c of COLS) {
      let inn = 0, tot = 0; const h0 = c.b, hh = c.t - c.b;
      for (let a1 = 0; a1 < 4; a1++) for (let b1 = 0; b1 < 4; b1++) for (let h = 0; h < 4; h++) { tot++; if (R.F12.sample(c.x - 0.22 + a1 * 0.147, h0 + 0.3 + h * (hh - 0.6) / 3, c.z - 0.22 + b1 * 0.147) >= 0.5) inn++; }
      const frac = inn / tot; let st = 'free'; if (frac >= 1) st = 'inside'; else if (frac >= thr) st = 'in'; else if (frac > 0) st = 'out';
      R.colState.push({ st, frac }); if (st !== 'in' && st !== 'out') continue;
      const sgn = st === 'in' ? 1 : -1, rr = 3 * sig;
      const i0 = Math.max(0, Math.floor((c.x - rr - F.ox) / F.c)), i1 = Math.min(F.nx - 1, Math.ceil((c.x + rr - F.ox) / F.c)), k0 = Math.max(0, Math.floor((c.z - rr - F.oz) / F.c)), k1 = Math.min(F.nz - 1, Math.ceil((c.z + rr - F.oz) / F.c));
      for (let k = k0; k <= k1; k++) for (let j = 0; j < F.ny; j++) for (let i = i0; i <= i1; i++) {
        const x = F.ox + i * F.c, y = F.oy + j * F.c, z = F.oz + k * F.c, r2 = (x - c.x) ** 2 + (z - c.z) ** 2, yy = y > c.t + 0.3 ? Math.exp(-((y - c.t - 0.3) ** 2) / (2 * 0.8 * 0.8)) : y < c.b ? 0 : 1;
        F.d[i + F.nx * (j + F.ny * k)] += sgn * a * Math.exp(-r2 / (2 * sig * sig)) * yy;
      }
    }
    R.F13 = F; R.M13 = orient(taubin(surfaceNets(F, 0.5), P.relax), F);
  },
};
function cloneField(F) { const G2 = new Field(F.ox, F.oy, F.oz, F.c, F.nx, F.ny, F.nz); G2.d.set(F.d); return G2; }
function rasterOcc(occ) {
  const c = P.res, ox = GX0 - 3, oz = GZ0 - 3, oy = YB - 2;
  const F = new Field(ox, oy, oz, c, Math.ceil((NX * S + 6) / c) + 1, Math.ceil((NL * P.H + 6) / c) + 1, Math.ceil((NZ * S + 6) / c) + 1);
  F.forEach((x, y, z, o) => {
    const i = Math.floor((x - GX0) / S), j = Math.floor((z - GZ0) / S); if (i < 0 || j < 0 || i >= NX || j >= NZ) return;
    const cell = i + NX * j, k = Math.floor((y - YB) / P.H), kb = R.base[cell];
    if (k >= kb && k < NL && occ[voxIdx(i, j, k)]) F.d[o] = 1;
    else if (k < kb && y > R.gc[cell] - 1.0 && occ[voxIdx(i, j, kb)]) F.d[o] = 1;   // a voxel on the ground reaches down into it
  });
  return F;
}
function largestComponent(occ) {
  const seen = new Int32Array(occ.length).fill(-1); let best = -1, bestN = 0, id = 0;
  for (let v = 0; v < occ.length; v++) {
    if (!occ[v] || seen[v] >= 0) continue; const st = [v]; seen[v] = id; let n = 0;
    while (st.length) { const u = st.pop(); n++; const i = u % NX, j = Math.floor(u / NX) % NZ, k = Math.floor(u / NCELL); for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const ii = i + a, jj = j + b, kk = k + c; if (ii < 0 || jj < 0 || kk < 0 || ii >= NX || jj >= NZ || kk >= NL) continue; const w = voxIdx(ii, jj, kk); if (occ[w] && seen[w] < 0) { seen[w] = id; st.push(w); } } }
    if (n > bestN) { bestN = n; best = id; } id++;
  }
  for (let v = 0; v < occ.length; v++) if (occ[v] && seen[v] !== best) occ[v] = 0;
  return bestN;
}
function classify(occ, vox) {
  const ns = R.ns, cls = new Uint8Array(vox.length); let fit = 0, tr = 0, un = 0;
  for (let n = 0; n < vox.length; n++) {
    const v = vox[n], i = v % NX, j = Math.floor(v / NX) % NZ, k = Math.floor(v / NCELL); let sun = 0;
    for (let s = 0; s < ns; s++) {
      if (!R.ctxVis[v * ns + s]) continue;
      const D = R.dda[s]; let ci = i, cj = j, ck = k, ti = 0.5 * D.tdi, tj = 0.5 * D.tdj, tk = 0.5 * D.tdk, hit = false;
      for (;;) {
        if (ti < tj && ti < tk) { ci += D.si; ti += D.tdi; } else if (tj < tk) { cj += D.sj; tj += D.tdj; } else { ck++; tk += D.tdk; }
        if (ck >= NL || ci < 0 || cj < 0 || ci >= NX || cj >= NZ) break;
        if (occ[ci + NX * (cj + NZ * ck)]) { hit = true; break; }
      }
      if (!hit) sun += R.sun[s].w;
    }
    const shade = R.dayHours - sun;
    if (shade > P.shadeT) { cls[n] = 2; fit++; } else if (shade > P.shadeT - P.transB) { cls[n] = 1; tr++; } else { cls[n] = 0; un++; }
  }
  return { cls, fit, tr, un };
}
function decode(gen) {   // pieces land on the selected ground (at its own storey) or on pieces already placed
  const hgt = new Int8Array(NCELL).fill(-1), occ = new Uint8Array(NCELL * NL), vox = [], pc = [];
  for (const g of gen) {
    const cells = PIECES[g.p].rots[g.r]; let lay = 0, ok = true;
    for (const [a, b] of cells) { const i = g.i + a, j = g.j + b; if (i < 0 || j < 0 || i >= NX || j >= NZ || !R.sel[i + NX * j]) { ok = false; break; } const c = i + NX * j; lay = Math.max(lay, hgt[c] < 0 ? R.base[c] : hgt[c]); }
    if (!ok || lay >= NL) continue;
    for (const [a, b] of cells) { const c = g.i + a + NX * (g.j + b), v = c + NCELL * lay; if (occ[v]) continue; occ[v] = 1; vox.push(v); pc.push(g.p); hgt[c] = lay + 1; }
  }
  return { occ, vox, pc };
}
function evaluate(gen) {
  const { occ, vox, pc } = decode(gen); if (!vox.length) return { occ, vox, pc, cls: new Uint8Array(0), fit: 0, tr: 0, un: 0, score: -1, conn: 0 };
  const c = classify(occ, vox), tmp = occ.slice(), big = largestComponent(tmp), conn = big / vox.length, tg = R.target;
  return { occ, vox, pc, ...c, conn, score: conn * (c.fit + 0.5 * c.tr - 0.75 * c.un) / tg - 0.6 * Math.abs(vox.length - tg) / tg };
}
async function runGA(log) {
  const rnd = mulberry32(P.seed * 9973 + 11), sel = R.selList, K = Math.max(6, Math.round(R.target / 2.6));
  const randGene = () => { const c = sel[Math.floor(rnd() * sel.length)]; return { p: R.pieceIdx[Math.floor(rnd() * R.pieceIdx.length)], r: Math.floor(rnd() * 4), i: c % NX, j: Math.floor(c / NX) }; };
  let pop = Array.from({ length: P.pop }, () => Array.from({ length: K }, randGene));
  const G2 = P.gens, snapAt = [0, Math.round(G2 / 4), Math.round(G2 / 2), Math.round(G2 * 3 / 4), G2]; R.snaps = []; R.hist = [];
  for (let gen = 0; gen <= G2; gen++) {
    const ev = pop.map(evaluate), order = ev.map((e, i) => i).sort((a, b) => ev[b].score - ev[a].score), best = ev[order[0]];
    R.hist.push({ best: best.score, mean: ev.reduce((a, e) => a + e.score, 0) / ev.length });
    snapAt.forEach((g, q) => { if (g === gen) R.snaps[q] = { ...best, gen }; });
    if (gen === G2) break;
    const tour = () => { let b = Math.floor(rnd() * pop.length); for (let t = 0; t < 2; t++) { const c = Math.floor(rnd() * pop.length); if (ev[c].score > ev[b].score) b = c; } return pop[b]; };
    const next = [pop[order[0]], pop[order[1]]].map(g => g.map(x => ({ ...x })));
    while (next.length < P.pop) {
      const A = tour(), B = tour(); let child;
      if (rnd() < 0.85) { const a = Math.floor(rnd() * K), b = a + Math.floor(rnd() * (K - a)); child = A.map((g, n) => ({ ...(n >= a && n <= b ? B[n] : g) })); } else child = A.map(g => ({ ...g }));
      for (const g of child) if (rnd() < P.mut) { const m = rnd(); if (m < 0.4) { g.i += Math.round((rnd() - 0.5) * 4); g.j += Math.round((rnd() - 0.5) * 4); } else if (m < 0.6) g.r = Math.floor(rnd() * 4); else if (m < 0.8) g.p = R.pieceIdx[Math.floor(rnd() * R.pieceIdx.length)]; else Object.assign(g, randGene()); }
      next.push(child);
    }
    pop = next; if (gen % 2 === 1) { log && log('ga', `generation ${gen + 1} of ${G2}`); await frame(); }
  }
}

// ---------------- display
const until = f => new Promise(r => { const t = setInterval(() => { if (f()) { clearInterval(t); r(); } }, 100); });
await until(() => window.CAMPUS && window.CAMPUS.G.cocoon && window.CAMPUS.G.column);
const CC = window.CAMPUS, grp = new THREE.Group(); CC.scene.add(grp);
function clear() { for (const o of [...grp.children]) { grp.remove(o); o.geometry && o.geometry.dispose(); } }
const lam = (o = {}) => new THREE.MeshLambertMaterial(Object.assign({ side: THREE.DoubleSide }, o));
function boxes(list, colorOf, opts = {}) {   // list of [x,y,z,sx,sy,sz]
  if (!list.length) return; const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lam(opts), list.length), M = new THREE.Matrix4(), c = new THREE.Color();
  list.forEach((b, n) => { M.makeScale(b[3], b[4], b[5]).setPosition(b[0], b[1], b[2]); m.setMatrixAt(n, M); m.setColorAt(n, colorOf(n, c)); });
  m.castShadow = m.receiveShadow = !opts.transparent; m.userData.museum = true; grp.add(m); return m;
}
function tiles(colorOf, only = null) {   // the ground cells, laid on the real ground
  const L = [], ids = []; for (let c = 0; c < NCELL; c++) if (R.open[c] && (!only || only[c])) { const [x, z] = cellCenter(c % NX, Math.floor(c / NX)); L.push([x, R.gc[c] + 0.08, z, S - 0.12, 0.12, S - 0.12]); ids.push(c); }
  boxes(L, (n, c) => colorOf(ids[n], c));
}
function voxBoxes(vox, colorOf, opts) { boxes(vox.map(v => { const i = v % NX, j = Math.floor(v / NX) % NZ, k = Math.floor(v / NCELL), [x, z] = cellCenter(i, j); return [x, YB + k * P.H + P.H / 2, z, S - 0.08, P.H - 0.08, S - 0.08]; }), colorOf, opts); }
function form(M, color, o = {}) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(M.pos, 3)); g.setIndex(new THREE.BufferAttribute(M.idx, 1)); g.computeVertexNormals(); const m = new THREE.Mesh(g, lam(Object.assign({ color }, o))); m.castShadow = m.receiveShadow = !o.transparent; m.userData.museum = true; grp.add(m); return m; }
const CLS = [C.red, C.yellow, C.blue];
function show(step) {
  clear(); CC.G.cocoon.visible = false; CC.G.stairs.visible = false;
  const lo = R.gLo, hi = R.gHi;
  if (step === 1) tiles((c, o) => ramp((R.ground[c] - lo) / Math.max(1e-6, hi - lo), o));
  if (step === 2) tiles((c, o) => o.copy(R.sel[c] ? C.blue : C.grey));
  if (step === 3) { tiles((c, o) => o.copy(C.pale), R.sel); voxBoxes([R.prim + NCELL * R.base[R.prim]], (n, o) => o.copy(C.blue)); }
  if (step === 4) { const s = R.snaps[0]; tiles((c, o) => o.copy(C.pale), R.sel); voxBoxes(s.vox, (n, o) => o.copy(PIECE_COL[s.pc[n]])); }
  if (step === 5) voxBoxes(R.test.vox, (n, o) => o.copy(CLS[R.test.cls[n]]));
  if (step >= 6 && step <= 10) { const s = R.snaps[step - 6]; tiles((c, o) => o.copy(C.pale), R.sel); voxBoxes(s.vox, (n, o) => o.copy(CLS[s.cls[n]])); }
  if (step === 11) form(R.M11, '#5b6fd6');
  if (step === 12) form(R.M12, '#5b6fd6');
  if (step === 13) {
    form(R.M13, '#3e54c4', { transparent: true, opacity: 0.55, depthWrite: false });
    const col = { in: C.dark, out: C.red, inside: C.mid, free: C.white };
    boxes(COLS.map(c => [c.x, (c.b + c.t) / 2, c.z, 0.75, c.t - c.b + 0.1, 0.75]), (n, o) => o.copy(col[R.colState[n].st]));
  }
}
function stats() {
  const fin = R.snaps[4], n = s => R.colState.filter(c => c.st === s).length;
  return { open: R.open.reduce((a, b) => a + b, 0), sel: R.selList.length, target: R.target, finalVox: fin.vox.length, fit: fin.fit, tr: fin.tr, un: fin.un, colIn: n('in'), colOut: n('out'), bay: S, gLo: R.gLo, gHi: R.gHi };
}
async function run(log = console.log) {
  await load();
  for (const k of ['s01', 's02', 's03', 's04', 's05', 'ga', 's11', 's12', 's13']) {
    const t = performance.now(); await STEP[k](log); await frame(); log(k, ((performance.now() - t) / 1000).toFixed(1) + ' s');
    if (k === 's01') { let lo = 1e9, hi = -1e9; for (const v of R.ground) if (v >= 0) { lo = Math.min(lo, v); hi = Math.max(hi, v); } R.gLo = lo; R.gHi = hi; }
  }
  return stats();
}
window.STEPS_PRE = { P, R, run, show, clear, stats };
console.log('steps_pre ready');
