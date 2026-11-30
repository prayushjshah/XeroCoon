// XeroCoon museum, sketch variant (model_court/ga_sketch.json from scripts/xm_ga_sketch.py; constraints from xm_obstacles.py + xm_obst_export.py).
// Rules added on top of the courtyard variant: the existing structure is never cut (0.6 m clear of every wall, slab, dome and plinth);
// where a lobe or link meets standing fabric it lifts over it (a tube bridge, no ground contact); on open ground it may sink into the terrain;
// the four stair flights stay outside the cocoon with 3 m headroom, and are reached at their landings.
// (Original header of the courtyard variant follows.)
// Growth stages are the studio method unchanged: GA bodies grown out of each open courtyard, then connectors along the shadiest walks.
// Final form (this file): the grown voxels are read as a plan footprint and a storey height, both blurred into one continuous
// shell that sweeps down to meet the ground at its edges; each courtyard stays open as an oculus (the lightwell, R6) into which
// the roof funnels down; the skin carries round openings sized by the sun each panel faces (R4).
import * as THREE from 'three';
import { Field, blur3, surfaceNets, taubin, orient } from './xcmesh.js';
const wait = (f) => new Promise(r => { const t = setInterval(() => { if (f()) { clearInterval(t); r(); } }, 100); });
await wait(() => window.CAMPUS);
const C = window.CAMPUS, GA = await (await fetch('model_court/ga_sketch.json')).json(), P = GA.params;
const OB = await (await fetch('model_court/obst.json')).json();
const OBD = new Uint8Array(await (await fetch('model_court/obst_dist.bin')).arrayBuffer()), OBM = new Float32Array(await (await fetch('model_court/obst_maps.bin')).arrayBuffer());
const ONXZ = OB.NX * OB.NZ;
const ob2 = (k, x, z) => { const i = Math.floor((x - OB.X0) / OB.C), j = Math.floor((z - OB.Z0) / OB.C); if (i < 0 || j < 0 || i >= OB.NX || j >= OB.NZ) return k === 0 ? 0 : -99; return OBM[k * ONXZ + j * OB.NX + i]; };
const obGround = (x, z) => ob2(0, x, z), obTop = (x, z) => ob2(1, x, z), obStair = (x, z) => ob2(2, x, z), obPlinth = (x, z) => ob2(3, x, z) > 0.5;
const obDist = (x, y, z) => { const i = Math.floor((x - OB.X0) / OB.C), j = Math.floor((z - OB.Z0) / OB.C), k = Math.floor((y - OB.Y0) / OB.C);
  if (i < 0 || j < 0 || i >= OB.NX || j >= OB.NZ || k >= OB.NY) return 6; if (k < 0) return obTop(x, z) > -50 ? 0 : 6; return OBD[(k * OB.NZ + j) * OB.NX + i] / 10; };
const grp = new THREE.Group(); C.scene.add(grp);
const TERRA = new THREE.Color('#b8643c'), CLS = [new THREE.Color('#d8382b'), new THREE.Color('#f2c832'), new THREE.Color('#2f45b5')], BLUE = new THREE.Color('#5b6fd6');
const gnd = (a, b) => GA.ground[a + ',' + b] ?? 0;
const box = (a, b, k) => { const x0 = P.GX0 + a * P.MOD, z0 = P.GZ0 + b * P.MOD, y0 = gnd(a, b) + k * P.H; return [x0, y0, z0, x0 + P.MOD, y0 + P.H, z0 + P.MOD]; };
const sunDirs = (() => { const out = []; const lat = 22.9936 * Math.PI / 180;
  for (let h = 6.75; h <= 18.25; h += 0.5) { const ha = (h - 12.1) * 15 * Math.PI / 180, alt = Math.asin(Math.cos(lat) * Math.cos(ha)); if (alt < 0.035) continue;
    const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat)) + Math.PI; out.push([Math.cos(alt) * Math.sin(az), Math.sin(alt), -Math.cos(alt) * Math.cos(az)]); } return out; })();
function clear() { for (const o of [...grp.children]) { grp.remove(o); o.geometry?.dispose(); } }
function voxMesh(list) {
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(P.MOD * 0.96, P.H * 0.96, P.MOD * 0.96), new THREE.MeshLambertMaterial({ color: '#ffffff' }), Math.max(1, list.length));
  list.forEach(([a, b, k, c], n) => { const B = box(a, b, k); im.setMatrixAt(n, new THREE.Matrix4().makeTranslation((B[0] + B[3]) / 2, (B[1] + B[4]) / 2, (B[2] + B[5]) / 2)); im.setColorAt(n, c); });
  im.count = list.length; im.castShadow = im.receiveShadow = true; im.userData.museum = true; grp.add(im); return im;
}
function voxelsAt({ stage = 'final', gen = 4, reach = 1 } = {}) {
  const out = [];
  if (stage === 'gen') { for (const c of GA.centres) { const s = c.snaps[Math.min(gen, c.snaps.length - 1)]; if (s) for (const [a, b, k, cl] of s.vox) out.push([a, b, k, CLS[cl]]); } return out; }
  for (const c of GA.centres) for (const [a, b, k] of c.keep) out.push([a, b, k, CLS[2], 1.0]);
  for (const cn of GA.connectors) for (const [a, b, k, t] of cn.vox) if (t <= reach / 2 + 1e-6 || t >= 1 - reach / 2 - 1e-6) out.push([a, b, k, new THREE.Color('#7d8ad8'), 0.62]);
  return out;
}
// ---------- 2D plan maps (cell c): footprint weight, storey height, ground level, all blurred into smooth surfaces
function blur2(a, nx, nz, sig) { const r = Math.ceil(2.5 * sig), K = []; let s = 0; for (let i = -r; i <= r; i++) { K.push(Math.exp(-i * i / (2 * sig * sig))); s += K[K.length - 1]; } K.forEach((v, i) => K[i] = v / s);
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let acc = 0; for (let q = -r; q <= r; q++) { const ii = i + q; if (ii >= 0 && ii < nx) acc += a[j * nx + ii] * K[q + r]; } t[j * nx + i] = acc; }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let acc = 0; for (let q = -r; q <= r; q++) { const jj = j + q; if (jj >= 0 && jj < nz) acc += t[jj * nx + i] * K[q + r]; } o[j * nx + i] = acc; }
  return o; }
function h2(i, j) { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise2(x, z) { const xi = Math.floor(x), zi = Math.floor(z), u0 = x - xi, w0 = z - zi, u = u0 * u0 * (3 - 2 * u0), w = w0 * w0 * (3 - 2 * w0);
  return (h2(xi, zi) * (1 - u) + h2(xi + 1, zi) * u) * (1 - w) + (h2(xi, zi + 1) * (1 - u) + h2(xi + 1, zi + 1) * u) * w; }
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const OPT = { cell: 0.55, sigFoot: 2.5, sigH: 3.6, edge: 0.28, edgeW: 0.55, cap: 1.0, oculus: 4.2, oculusW: 8.5, lift: 1.0, hScale: 1.0, hMax: 16, prof: 1.0, canopy: 3.4, canopyShare: 0.42, pc: 1.55, ridge: 0.34 };
function plan(list, o = OPT) {
  const mods = new Map();   // module -> {top storey, weight}
  for (const [a, b, k, , w] of list) { const key = a + ',' + b, m = mods.get(key) || { a, b, k: 0, w: 0 }; m.k = Math.max(m.k, k + 1); m.w = Math.max(m.w, w ?? 1); mods.set(key, m); }
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const cn of GA.connectors) for (const [px, pz] of cn.path) { x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz); }
  for (const m of mods.values()) { x0 = Math.min(x0, P.GX0 + m.a * P.MOD); z0 = Math.min(z0, P.GZ0 + m.b * P.MOD); x1 = Math.max(x1, P.GX0 + (m.a + 1) * P.MOD); z1 = Math.max(z1, P.GZ0 + (m.b + 1) * P.MOD); }
  const pad = 10, c = o.cell; x0 -= pad; z0 -= pad; x1 += pad; z1 += pad; const nx = Math.ceil((x1 - x0) / c) + 1, nz = Math.ceil((z1 - z0) / c) + 1;
  const occ = new Float32Array(nx * nz), hs = new Float32Array(nx * nz), gs = new Float32Array(nx * nz), gw = new Float32Array(nx * nz);
  for (const m of mods.values()) { const i0 = Math.round((P.GX0 + m.a * P.MOD - x0) / c), i1 = Math.round((P.GX0 + (m.a + 1) * P.MOD - x0) / c), j0 = Math.round((P.GZ0 + m.b * P.MOD - z0) / c), j1 = Math.round((P.GZ0 + (m.b + 1) * P.MOD - z0) / c), g = gnd(m.a, m.b);
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const q = j * nx + i; occ[q] = 1; hs[q] = Math.max(hs[q], Math.min(o.hMax, m.k * P.H * (0.55 + 0.45 * m.w))); gs[q] = g; gw[q] = 1; } }
  // the sketch: every centre is an open courtyard (radius read off the sketch circle) wrapped by a band of building;
  // the network links are wings of building (WING.w wide, WING.storeys tall), not thin tubes
  const stamp = (px, pz, rad, hgt) => { const r2 = rad * rad, i0 = Math.max(0, Math.floor((px - rad - x0) / c)), i1 = Math.min(nx - 1, Math.ceil((px + rad - x0) / c)), j0 = Math.max(0, Math.floor((pz - rad - z0) / c)), j1 = Math.min(nz - 1, Math.ceil((pz + rad - z0) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = x0 + i * c - px, dz = z0 + j * c - pz; if (dx * dx + dz * dz <= r2) { const q = j * nx + i; occ[q] = 1; hs[q] = Math.max(hs[q], hgt); } } };
  for (const t of tubePaths()) for (let q = 0; q < t.pts.length; q += 1) stamp(t.pts[q][0], t.pts[q][1], WING.w / 2, WING.storeys * P.H);
  for (const cy of GA.courtyards || []) { const R = CY_R[cy.name] ?? 7; stamp(cy.seed[0], cy.seed[1], R + WING.band, Math.min(o.hMax, CY_H[cy.name] ?? 10)); }
  const D = blur2(occ, nx, nz, o.sigFoot / c), Hn = blur2(hs, nx, nz, o.sigH / c), Hd = blur2(occ, nx, nz, o.sigH / c), Gn = blur2(gs, nx, nz, 6 / c), Gd = blur2(gw, nx, nz, 6 / c);
  // courtyard oculi: the seed of every grown centre
  // oculus at each courtyard seed, sized from the body that grew there (lobe radius from its footprint), so the void never eats its own lobe
  const oc = (GA.courtyards || []).map((cy, q) => { const c = GA.centres[q]; if (!c || !c.keep.length) return null; const fp = new Set(c.keep.map(([a, b]) => a + ',' + b)).size;
    return { x: cy.seed[0], z: cy.seed[1], R0: CY_R[cy.name] ?? 7, W: 4.5 }; }).filter(Boolean);
  const GR = (() => { const g = new Float32Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) g[j * nx + i] = obGround(x0 + i * c, z0 + j * c); const one = new Float32Array(nx * nz).fill(1), a = blur2(g, nx, nz, 2.5 / c), b = blur2(one, nx, nz, 2.5 / c); return a.map((v, q) => v / b[q]); })();
  const roof = new Float32Array(nx * nz), G = new Float32Array(nx * nz), under = new Float32Array(nx * nz), HI = new Float32Array(nx * nz), ST = new Float32Array(nx * nz), E = new Float32Array(nx * nz);
  { // standing fabric top, spread 6 m and softened, so a lobe lifts over a colonnade in one smooth arch rather than notching around each wall
    const raw = new Float32Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { raw[j * nx + i] = obTop(x0 + i * c, z0 + j * c); ST[j * nx + i] = obStair(x0 + i * c, z0 + j * c); }
    const R = Math.round(4 / c), tmp = new Float32Array(nx * nz).fill(-99);   // within 6 m of standing fabric the museum is lifted: walkways along the ruin stay open below
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let m = -99; for (let q = -R; q <= R; q++) { const ii = i + q; if (ii >= 0 && ii < nx) m = Math.max(m, raw[j * nx + ii]); } tmp[j * nx + i] = m; }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let m = -99; for (let q = -R; q <= R; q++) { const jj = j + q; if (jj >= 0 && jj < nz) m = Math.max(m, tmp[jj * nx + i]); } HI[j * nx + i] = m; }
    const has = new Float32Array(nx * nz); for (let q = 0; q < nx * nz; q++) { has[q] = HI[q] > -50 ? 1 : 0; HI[q] = HI[q] > -50 ? HI[q] : 0; }
    const hn = blur2(HI.map((v, q) => v * has[q]), nx, nz, 1.2 / c), hd = blur2(has, nx, nz, 1.2 / c), hs2 = blur2(has, nx, nz, 2.5 / c);
    for (let q = 0; q < nx * nz; q++) HI[q] = hs2[q] > 0.5 && hd[q] > 1e-3 ? Math.max(hn[q] / hd[q], 0) : -99; }   // the square dilation is rounded off: the lift zone has soft, round edges
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i, x = x0 + i * c, z = z0 + j * c;
    G[q] = GR[q];
    let h = (Hd[q] > 1e-3 ? Hn[q] / Hd[q] : 0) * o.hScale; const e = sstep(o.edge, o.edge + o.edgeW, D[q]);   // 0 at the footprint edge, 1 inside
    let f = 1, rimUp = 0;
    for (const O of oc) { const r = Math.hypot(x - O.x, z - O.z);
      f = Math.min(f, sstep(O.R0, O.R0 + O.W, r)); rimUp = Math.max(rimUp, Math.exp(-((r - O.R0 - O.W) ** 2) / (2 * 5 * 5))); }
    h = h * (1 + o.lift * 0.25 * rimUp);                                   // the rim of each oculus rises: a crater, then the roof sweeps out
    const rg = 1 - Math.abs(2 * vnoise2(x / 8.5 + 3.1, z / 8.5 - 1.7) - 1), rg2 = 1 - Math.abs(2 * vnoise2(x / 4.3 - 7.2, z / 4.3 + 2.9) - 1);
    h = h * (1 - o.ridge * 0.5 + o.ridge * (0.7 * rg + 0.3 * rg2));          // ridges and saddles: the crease relief of the studio cocoon
    roof[q] = h * Math.pow(e, o.prof) * Math.pow(f, 1.25) + o.cap * e * f - 0.8;   // sweep down to the ground at the edge
    E[q] = e * f;
    // entrance canopies: along part of the perimeter (a slow noise band) the underside lifts, so the skin peels off the ground as a thin sheet
    const band = sstep(1 - o.canopyShare - 0.08, 1 - o.canopyShare + 0.08, vnoise2(x / 16, z / 16)), edgeZone = 1 - sstep(0.25, 0.75, e);
    under[q] = band * edgeZone * o.canopy;
  }
  const PL = new Float32Array(nx * nz).fill(-99);
  { const raw = new Float32Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * c, z = z0 + j * c; raw[j * nx + i] = obPlinth(x, z) ? obGround(x, z) : -99; }
    const R2 = Math.round(1.5 / c), t1 = new Float32Array(nx * nz).fill(-99), t2 = new Float32Array(nx * nz).fill(-99);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let m = -99; for (let q = -R2; q <= R2; q++) { const ii = i + q; if (ii >= 0 && ii < nx) m = Math.max(m, raw[j * nx + ii]); } t1[j * nx + i] = m; }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let m = -99; for (let q = -R2; q <= R2; q++) { const jj = j + q; if (jj >= 0 && jj < nz) m = Math.max(m, t1[jj * nx + i]); } t2[j * nx + i] = m; }
    const has = t2.map(v => v > -50 ? 1 : 0), hn = blur2(t2.map((v, q) => has[q] ? v : 0), nx, nz, 1.5 / c), hd = blur2(has, nx, nz, 1.5 / c);
    for (let q = 0; q < nx * nz; q++) if (has[q] && hd[q] > 0.35) PL[q] = Math.max(hn[q] / hd[q], raw[q]); }
  const DS = new Float32Array(nx * nz).fill(1e9), STN = new Float32Array(nx * nz).fill(-99);
  for (let q = 0; q < nx * nz; q++) if (ST[q] > -50) { DS[q] = 0; STN[q] = ST[q]; }
  const relax = (q, p, w) => { if (DS[p] + w < DS[q]) { DS[q] = DS[p] + w; STN[q] = STN[p]; } }, d1 = c, d2 = c * Math.SQRT2;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (i > 0) relax(q, q - 1, d1); if (j > 0) { relax(q, q - nx, d1); if (i > 0) relax(q, q - nx - 1, d2); if (i < nx - 1) relax(q, q - nx + 1, d2); } }
  for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { const q = j * nx + i; if (i < nx - 1) relax(q, q + 1, d1); if (j < nz - 1) { relax(q, q + nx, d1); if (i < nx - 1) relax(q, q + nx + 1, d2); if (i > 0) relax(q, q + nx - 1, d2); } }
  return { x0, z0, nx, nz, c, roof, G, D, oc, under, HI, ST, E, DS, STN, PL };
}
const at = (M, A, x, z) => { const fi = (x - M.x0) / M.c, fj = (z - M.z0) / M.c; if (fi < 0 || fj < 0 || fi >= M.nx - 1 || fj >= M.nz - 1) return A === M.roof ? -5 : 0;
  const i = fi | 0, j = fj | 0, u = fi - i, v = fj - j, q = j * M.nx + i; return (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + M.nx] * (1 - u) + A[q + M.nx + 1] * u) * v; };
// tubes along the network paths: an elliptical section (3.2 m across, 2.7 m up) whose floor follows the ground on open land and
// rises to clear every roof, wall, dome (0.9 m) and stair (3 m headroom) it crosses; the floor profile is smoothed into ramps (about 1:4)
const TUBE = { rh: 3.2, rv: 2.7, clear: 1.2, stairHead: 3.0, sink: 0.4 };
// courtyard radii (m) read off the sketch circles; wings and the band around each courtyard
const CY_R = { 'hall court': 6.0, 'west yard': 10.0, 'west link': 6.5, 'south-west': 10.0, 'central yard': 7.0, 'east': 8.5, 'south U-court': 7.5, 'south-east': 6.5 };
const WING = { w: 9, storeys: 1.6, band: 8 };
// hierarchy: peak height of the cocoon around each courtyard (m) - the hall court and the central yard lead, the outer centres sit lower
const CY_H = { 'hall court': 15.5, 'central yard': 14.5, 'west yard': 12, 'south U-court': 12, 'east': 11, 'south-west': 11, 'south-east': 9.5, 'west link': 8.5 };
// human-scale rules (museum): storey 3.5 m, at least 2.7 m clear inside; at walking height (< 3.2 m) the cocoon keeps 3 m off every colonnade,
// wall and column so the old fabric stays walkable; stairs keep a 3 m landing zone and 3 m headroom; bridges land on the same storey levels
const HUMAN = { clearIn: 2.7, walkH: 3.2, walkClear: 2.8, roofClear: 1.2, stairLanding: 3.0, slab: 0.35, coreR: 2.6 };
function tubePaths() {
  return GA.connectors.map(cn => { const raw = cn.path, pts = [];
    for (let q = 0; q < raw.length - 1; q++) { const [ax, az] = raw[q], [bx, bz] = raw[q + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L)); for (let t = 0; t < n; t++) pts.push([ax + (bx - ax) * t / n, az + (bz - az) * t / n]); }
    pts.push(raw[raw.length - 1]);
    for (let it = 0; it < 6; it++) { const cp = pts.map(p => p.slice()); for (let q = 1; q < pts.length - 1; q++) { let sx = 0, sz = 0, n = 0; for (let d = -4; d <= 4; d++) { const r = cp[Math.min(cp.length - 1, Math.max(0, q + d))]; sx += r[0]; sz += r[1]; n++; } pts[q] = [sx / n, sz / n]; } }
    const req = pts.map(([x, z]) => { let r = -1e9;
      for (let a = 0; a < 12; a++) for (const rr of [0, TUBE.rh * 0.6, TUBE.rh + 0.4]) { const px = x + Math.cos(a * Math.PI / 6) * rr, pz = z + Math.sin(a * Math.PI / 6) * rr;
        const g = obGround(px, pz), hi = obTop(px, pz), st = obStair(px, pz); r = Math.max(r, g - TUBE.sink); if (hi > -50) r = Math.max(r, hi + TUBE.clear); if (st > -50) r = Math.max(r, st + TUBE.stairHead); }
      return r; });
    const W = 7, mx = req.map((_, q) => { let m = -1e9; for (let d = -W; d <= W; d++) { const v = req[Math.min(req.length - 1, Math.max(0, q + d))]; m = Math.max(m, v - Math.abs(d) * 0.22); } return m; });
    const sm = mx.map((_, q) => { let s = 0, n = 0; for (let d = -5; d <= 5; d++) { s += mx[Math.min(mx.length - 1, Math.max(0, q + d))]; n++; } return s / n; });
    return { from: cn.from, to: cn.to, pts, floor: sm.map((v, q) => Math.max(v, req[q])) }; });
}
function shellField(M, cell = 0.55) {
  const T = tubePaths(); window.AMOEBA.tubes = T.map(t => ({ from: t.from, to: t.to, len: t.pts.length, maxLift: +Math.max(...t.floor.map((f, q) => f - obGround(...t.pts[q]))).toFixed(1) }));
  let gmin = 1e9, top = -1e9; for (let q = 0; q < M.roof.length; q++) if (M.roof[q] > 0) { gmin = Math.min(gmin, M.G[q]); top = Math.max(top, M.G[q] + M.roof[q], M.HI[q] + 6); }
  for (const t of T) for (const f of t.floor) top = Math.max(top, f + 2 * TUBE.rv + 1);
  const F = new Field(M.x0, gmin - 4, M.z0, cell, Math.ceil((M.nx - 1) * M.c / cell) + 1, Math.ceil((top - gmin + 6) / cell) + 1, Math.ceil((M.nz - 1) * M.c / cell) + 1);
  // lobes: inside between a bottom and a top surface. On open ground the bottom sinks 3 m into the terrain (or lifts as a canopy at the edge);
  // over standing fabric the bottom is the fabric top + 0.9 m and the lobe keeps at least one storey of body above it
  for (let k = 0; k < F.nz; k++) for (let i = 0; i < F.nx; i++) { const x = F.ox + i * cell, z = F.oz + k * cell, r = at(M, M.roof, x, z), g = at(M, M.G, x, z), hi = at(M, M.HI, x, z), e = at(M, M.E, x, z);
    let bot, topA = g + r;
    if (hi > 0.5 && r > -0.5) { const n = Math.ceil((hi + HUMAN.roofClear + HUMAN.slab - g) / P.H); bot = g + n * P.H - HUMAN.slab; topA = Math.max(topA, bot + (P.H + 1.0) * Math.min(1, e * 1.6)); }
    else { const un = at(M, M.under, x, z); bot = un > 0.05 ? g + Math.min(un, Math.max(0, r - 0.7)) : g - 1.5; }
    for (let j = 0; j < F.ny; j++) { const y = F.oy + j * cell, o = i + F.nx * (j + F.ny * k);
      F.d[o] = Math.max(0, Math.min(1, 0.5 + 0.5 * Math.min((topA - y) / 1.2, (y - bot) / 0.6))); } }
  // (thin tubes replaced by wings in the plan)
  if (false) for (const t of T) for (let q = 0; q < t.pts.length; q++) { const [px, pz] = t.pts[q], cy = t.floor[q] + TUBE.rv, R = TUBE.rh + 1;
    for (let k = Math.max(0, Math.floor((pz - R - F.oz) / cell)); k <= Math.min(F.nz - 1, Math.ceil((pz + R - F.oz) / cell)); k++)
      for (let i = Math.max(0, Math.floor((px - R - F.ox) / cell)); i <= Math.min(F.nx - 1, Math.ceil((px + R - F.ox) / cell)); i++)
        for (let j = Math.max(0, Math.floor((cy - TUBE.rv - 1 - F.oy) / cell)); j <= Math.min(F.ny - 1, Math.ceil((cy + TUBE.rv + 1 - F.oy) / cell)); j++) {
          const x = F.ox + i * cell, y = F.oy + j * cell, z = F.oz + k * cell, d = Math.sqrt(((x - px) ** 2 + (z - pz) ** 2) / TUBE.rh ** 2 + ((y - cy) / TUBE.rv) ** 2);
          const v = Math.max(0, Math.min(1, 0.5 + 0.5 * (1 - d) / 0.3)), o = i + F.nx * (j + F.ny * k); if (v > F.d[o]) F.d[o] = v; } }
  blur3(F, 0.45);
  // the existing structure is never cut: 0.8 m clear of all fabric; stairs keep 3 m of headroom
  let carved = 0; const LF = new Field(F.ox, F.oy, F.oz, F.c, F.nx, F.ny, F.nz); LF.d.fill(1);
  for (let k = 0; k < F.nz; k++) for (let i = 0; i < F.nx; i++) { const x = F.ox + i * cell, z = F.oz + k * cell, inPl = x > M.x0 && z > M.z0 && x < M.x0 + M.c * (M.nx - 1) && z < M.z0 + M.c * (M.nz - 1), ds = inPl ? at(M, M.DS, x, z) : 1e9, stn = inPl ? at(M, M.STN, x, z) : -99;
    const edge = Math.min(x - (-97.0), 60.3 - x, z - (-62.0), 98.3 - z), pl = obPlinth(x, z), gw = obGround(x, z);   // the site model ends here: the museum stays inside it
    for (let j = 0; j < F.ny; j++) { const y = F.oy + j * cell, o = i + F.nx * (j + F.ny * k); if (F.d[o] < 0.05) { LF.d[o] = 1; continue; }
      const req = (y < gw + HUMAN.walkH + 0.5 ? HUMAN.walkClear : 0.8) + 0.8; let lim = Math.max(0, Math.min(1, 0.5 + (obDist(x, y, z) - req) / 0.6)); lim = Math.min(lim, Math.max(0, Math.min(1, 0.5 + (edge - 1.5) / 2.0)));
      const plS = inPl ? at(M, M.PL, x, z) : -99; if (pl || plS > -50) { const top = Math.max(pl ? gw : -99, plS); lim = Math.min(lim, Math.max(0, Math.min(1, 0.5 + (y - top - 0.55) / 0.6))); }   // may rest on a built plinth, never sink into it
      if (ds < 6 && stn > -50) { const hz = Math.max(0, Math.min(1, 0.5 + (ds - HUMAN.stairLanding - 0.5) / 1.5)), vt = Math.max(0, Math.min(1, 0.5 + (y - stn - TUBE.stairHead - 1.0) / 1.5)); lim = Math.min(lim, Math.max(hz, vt)); }
      LF.d[o] = lim; } }
  blur3(LF, 1.5);
  for (let o = 0; o < F.d.length; o++) if (LF.d[o] < F.d[o]) { if (F.d[o] >= 0.5 && LF.d[o] < 0.5) carved++; F.d[o] = LF.d[o]; }
  window.AMOEBA.carvedVoxels = carved;
  return F;
}
function smoothNormals(M) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(M.pos, 3)); g.setIndex(new THREE.BufferAttribute(M.idx, 1)); g.computeVertexNormals(); return g.attributes.normal.array; }
function solid(M, color) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(M.pos, 3)); g.setIndex(new THREE.BufferAttribute(M.idx, 1)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; m.userData.museum = true; grp.add(m); return m; }
// skin: smooth-shaded shell, each panel (triangle) carries one round recessed opening sized by the sun on its face (R4)
// skin: the studio's own panel logic. Flat triangular panels (~1.55 m); every panel carries a faceted pocket, an inset triangle pushed into the
// body, whose size is set by the sun on that panel (R4): sun-struck panels stay almost closed, shaded ones open wide. Dark pocket walls give the relief.
function skin(F, M, pc = 1.55) {
  const Fc = new Field(F.ox, F.oy, F.oz, pc, Math.ceil((F.x1 - F.ox) / pc) + 1, Math.ceil((F.y1 - F.oy) / pc) + 1, Math.ceil((F.z1 - F.oz) / pc) + 1); Fc.forEach((x, y, z, o) => { Fc.d[o] = F.sample(x, y, z); });
  const S0 = orient(taubin(surfaceNets(Fc, 0.5), 3, F), F);
  { // keep only mesh pieces of real size
    const nv = S0.pos.length / 3, par = new Int32Array(nv).map((_, i) => i), fd = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    for (let t = 0; t < S0.idx.length; t += 3) { const a = fd(S0.idx[t]), b = fd(S0.idx[t + 1]), c = fd(S0.idx[t + 2]); par[a] = b; par[fd(c)] = fd(b); }
    const cnt = new Map(); for (let t = 0; t < S0.idx.length; t += 3) { const r = fd(S0.idx[t]); cnt.set(r, (cnt.get(r) || 0) + 1); }
    const big = Math.max(...cnt.values()), keep = []; for (let t = 0; t < S0.idx.length; t += 3) if (cnt.get(fd(S0.idx[t])) >= Math.max(60, 0.02 * big)) keep.push(S0.idx[t], S0.idx[t + 1], S0.idx[t + 2]); S0.idx = new Uint32Array(keep); }
  const p = S0.pos, I = S0.idx, nT = I.length / 3;
  const E = new Float32Array(nT), NN = new Float32Array(nT * 3);
  for (let t = 0; t < nT; t++) { const a = I[3 * t] * 3, b = I[3 * t + 1] * 3, c = I[3 * t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; NN[3 * t] = nx; NN[3 * t + 1] = ny; NN[3 * t + 2] = nz;
    let e = 0; for (const d of sunDirs) e += Math.max(0, d[0] * nx + d[1] * ny + d[2] * nz); E[t] = e / sunDirs.length; }
  const Es = Float32Array.from(E).sort(), eLo = Es[Math.floor(nT * 0.05)], eHi = Es[Math.floor(nT * 0.95)];
  const pos = [], col = [], lt = new THREE.Color('#c27a50'), lt2 = new THREE.Color('#b3683f'), dk = new THREE.Color('#3b2318'); let nOpen = 0, aOpen = 0, aAll = 0;
  const tri = (A, B, C, cl) => { pos.push(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2]); for (let k = 0; k < 3; k++) col.push(cl.r, cl.g, cl.b); };
  for (let t = 0; t < nT; t++) {
    const A = [p[I[3 * t] * 3], p[I[3 * t] * 3 + 1], p[I[3 * t] * 3 + 2]], B = [p[I[3 * t + 1] * 3], p[I[3 * t + 1] * 3 + 1], p[I[3 * t + 1] * 3 + 2]], Cc = [p[I[3 * t + 2] * 3], p[I[3 * t + 2] * 3 + 1], p[I[3 * t + 2] * 3 + 2]];
    const n = [NN[3 * t], NN[3 * t + 1], NN[3 * t + 2]], g = [(A[0] + B[0] + Cc[0]) / 3, (A[1] + B[1] + Cc[1]) / 3, (A[2] + B[2] + Cc[2]) / 3];
    const area = 0.5 * Math.hypot((B[1] - A[1]) * (Cc[2] - A[2]) - (B[2] - A[2]) * (Cc[1] - A[1]), (B[2] - A[2]) * (Cc[0] - A[0]) - (B[0] - A[0]) * (Cc[2] - A[2]), (B[0] - A[0]) * (Cc[1] - A[1]) - (B[1] - A[1]) * (Cc[0] - A[0])); aAll += area;
    const e = Math.min(1, Math.max(0, (E[t] - eLo) / (eHi - eLo || 1))), gr = obGround(g[0], g[2]), base = sstep(0.6, 2.2, g[1] - gr);
    const rho = (0.16 + 0.7 * Math.pow(1 - e, 1.1)) * base, face = (t * 2654435761 >>> 0) % 7 === 0 ? lt2 : lt;
    if (rho < 0.1) { tri(A, B, Cc, face); continue; }
    nOpen++; aOpen += area * rho * rho;
    const dep = 0.38 + 0.28 * (1 - e), H = (Q) => [g[0] + (Q[0] - g[0]) * rho - n[0] * dep, g[1] + (Q[1] - g[1]) * rho - n[1] * dep, g[2] + (Q[2] - g[2]) * rho - n[2] * dep];
    const Ha = H(A), Hb = H(B), Hc = H(Cc);
    tri(A, B, Hb, face); tri(A, Hb, Ha, face); tri(B, Cc, Hc, face); tri(B, Hc, Hb, face); tri(Cc, A, Ha, face); tri(Cc, Ha, Hc, face);   // the facets of the pocket
    // pocket walls are lit by the face colour near the rim and darken inward: the dark core is the opening itself
    // the pocket core is a real opening: sun passes through it and dapples the interior
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, side: THREE.DoubleSide, flatShading: true })); m.castShadow = m.receiveShadow = true; m.userData.museum = true; grp.add(m);
  window.AMOEBA.skin = { panels: nT, openings: nOpen, openShare: +(aOpen / aAll).toFixed(3), area: Math.round(aAll) }; return m;
}
let CORES = [];
function placeCores(F) {
  const cx = GA.courtyards.reduce((a, c) => a + c.seed[0], 0) / GA.courtyards.length, cz = GA.courtyards.reduce((a, c) => a + c.seed[1], 0) / GA.courtyards.length; CORES = [];
  for (const cy of GA.courtyards) { const R = CY_R[cy.name] ?? 7, a0 = Math.atan2(cz - cy.seed[1], cx - cy.seed[0]);
    for (const da of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.6, -2.6, 3.1]) { const a = a0 + da, x = cy.seed[0] + Math.cos(a) * (R + WING.band * 0.5), z = cy.seed[1] + Math.sin(a) * (R + WING.band * 0.5), g = obGround(x, z);
      if (obStair(x, z) > -50 || obDist(x, g + 1.5, z) < 1.5) continue;
      let top = -1; for (let y = g + 0.5; y < F.y1; y += 0.5) if (F.sample(x, y, z) >= 0.5) top = y;
      if (top - g < P.H) continue; CORES.push({ name: cy.name, x, z, g, top }); break; } }
  return CORES;
}
function coreMesh() {   // dark frame: four posts, a ring at every storey, a spiral stair (the lift rides the open centre)
  const B = []; for (const c of CORES) { const h = c.top - c.g + 1.4, s = HUMAN.coreR * 0.85, y0 = c.top - 1.2;
    for (const [dx, dz] of [[-s, -s], [s, -s], [-s, s], [s, s]]) B.push([c.x + dx, (y0 + c.g + h) / 2, c.z + dz, 0.3, c.g + h - y0, 0.3]);
    for (const y of [c.top + 0.2, c.g + h]) for (const [dx, dz, sx, sz] of [[0, -s, 2 * s, 0.22], [0, s, 2 * s, 0.22], [-s, 0, 0.22, 2 * s], [s, 0, 0.22, 2 * s]]) B.push([c.x + dx, y, c.z + dz, sx + 0.3, 0.25, sz + 0.3]);
    for (let k = Math.floor((y0 - c.g) / 0.18); k < Math.floor(h / 0.18); k++) { const ang = k * 0.32, y = c.g + k * 0.18; B.push([c.x + Math.cos(ang) * 1.45, y, c.z + Math.sin(ang) * 1.45, 1.1, 0.1, 0.32]); } }
  if (!B.length) return; const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: '#3b2f28' }), B.length);
  B.forEach((q, n) => im.setMatrixAt(n, new THREE.Matrix4().compose(new THREE.Vector3(q[0], q[1], q[2]), new THREE.Quaternion(), new THREE.Vector3(q[3], q[4], q[5])))); im.castShadow = true; im.userData.museum = true; grp.add(im);
}
function build(opt = {}) {
  clear(); const st = opt.stage || 'final';
  if (st === 'gen' || st === 'connect') { voxMesh(voxelsAt(opt)); return; }
  const list = voxelsAt({ stage: 'final', reach: 1 }).filter(v => v[4] === 1.0), o = Object.assign({}, OPT, opt.form || {}), M = plan(list, o), F = shellField(M, o.cell);
  window.AMOEBA.plan = M; window.AMOEBA.F = F;
  if (st === 'cocoon') { solid(orient(taubin(surfaceNets(F, 0.5), 6, F), F), BLUE); return; }
  placeCores(F); skin(F, M, o.pc); coreMesh();
  if (opt.floors !== false) floors(F, list);
  window.AMOEBA.audit = audit(F);
  if (opt.cut != null) cut(opt.cut);
}
const CUTP = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e4);
let FIRST = {};
function floors(F, list) { FIRST = {};   // a plate wherever the body holds a 2.1 m storey: scan each column bottom-up, stack levels 3.5 m apart
  const L = [], step = 0.92;
  for (let z = F.oz + 1; z < F.z1 - 1; z += step) for (let x = F.ox + 1; x < F.x1 - 1; x += step) { if (obStair(x, z) > -50) continue;
    let y = F.oy + 0.3, prevIn = false;
    while (y < F.y1 - 2.5) { const inn = F.sample(x, y, z) >= 0.5;
      if (inn && !prevIn) { const ok0 = (yy) => [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75], [0, 0]].every(([u, v]) => F.sample(x + u, yy, z + v) >= 0.55);
        let b0 = Math.max(y, obGround(x, z) + 0.06); while (!ok0(b0 + 0.15) && b0 < y + 1.8) b0 += 0.1; const base = 4.35 + Math.ceil((b0 - 4.35 - 0.05) / (P.H / 2)) * (P.H / 2);   // split levels on one half-storey grid: floors join into continuous platforms { const off = base - obGround(x, z), kb = Math.min(9, Math.max(-2, Math.floor(off / 0.5))) * 0.5; FIRST[kb] = (FIRST[kb] || 0) + 1; }   // the lowest floor: first level with solid footing, never below the ground
        for (let fy = base; fy < F.y1 - 2.2; fy += P.H) { const ok = (yy) => [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75], [0, 0]].every(([u, v]) => F.sample(x + u, yy, z + v) >= 0.55); if (CORES.some(cc => Math.hypot(x - cc.x, z - cc.z) < HUMAN.coreR + 0.4)) break; if (ok(fy + 0.15) && ok(fy + HUMAN.clearIn) && obDist(x, fy, z) > 0.5) L.push([x, fy, z]); else if (fy > base) break; }
        break; }
      prevIn = inn; y += 0.35; } }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(step, 0.22, step), new THREE.MeshLambertMaterial({ color: '#ddd3c4', clippingPlanes: [CUTP] }), Math.max(1, L.length));
  L.forEach((q, n) => im.setMatrixAt(n, new THREE.Matrix4().makeTranslation(q[0], q[1] - 0.11, q[2]))); im.count = L.length; im.castShadow = im.receiveShadow = true; im.userData.floor = true; grp.add(im);
  window.AMOEBA.floorArea = Math.round(L.length * step * step); window.AMOEBA.firstFloorOffset = FIRST; window.AMOEBA.floorPts = L; const lv = {}; for (const q of L) { const k = Math.round((q[1] - obGround(q[0], q[2])) / P.H); lv[k] = (lv[k] || 0) + 1; } window.AMOEBA.floorByLevel = Object.fromEntries(Object.entries(lv).map(([k, n]) => ['L' + k, Math.round(n * step * step)])); return im;
}
// check: shell vertices inside the fabric clearance, or over a stair below its headroom (should be none)
function audit(F) { const m = grp.children.find(o => o.userData.museum && o.geometry.attributes.color); if (!m) return null; const p = m.geometry.attributes.position.array; let bad = 0, st = 0, inPlinth = 0, plEdge = 0, plDeep = 0, walk = 0; const byF = {}, ys = {}, badAt = {}, smp = [];
  for (let v = 0; v < p.length; v += 3) { if (obPlinth(p[v], p[v + 2])) { const dep = obGround(p[v], p[v + 2]) - p[v + 1]; if (dep > 0.25) { inPlinth++; const nb = [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].some(([u, w]) => !obPlinth(p[v] + u, p[v + 2] + w) || Math.abs(obGround(p[v] + u, p[v + 2] + w) - obGround(p[v], p[v + 2])) > 0.5); if (nb) plEdge++; else { plDeep = Math.max(plDeep, dep); if (smp.length < 6) smp.push([+p[v].toFixed(1), +p[v + 1].toFixed(1), +p[v + 2].toFixed(1), +dep.toFixed(2)]); } } } const d = obDist(p[v], p[v + 1], p[v + 2]); if (p[v + 1] < obGround(p[v], p[v + 2]) + 2.4 && d < 2.0) walk++; if (d < 0.25) { bad++; const key0 = 0; const key = Math.round(p[v] / 4) * 4 + ',' + Math.round(p[v + 1]) + ',' + Math.round(p[v + 2] / 4) * 4; badAt[key] = (badAt[key] || 0) + 1; if (smp.length < 4 && p[v + 2] < -15) smp.push([+p[v].toFixed(2), +p[v + 1].toFixed(2), +p[v + 2].toFixed(2), d, +F.sample(p[v], p[v + 1], p[v + 2]).toFixed(3), obGround(p[v], p[v + 2]), obTop(p[v], p[v + 2]), obPlinth(p[v], p[v + 2]), +F.oy.toFixed(2), +F.z1.toFixed(2), +F.oz.toFixed(2)]); } const sIn = [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].map(([u, w]) => obStair(p[v] + u, p[v + 2] + w)); if (sIn.every(q => q > -50) && p[v + 1] < Math.min(...sIn) + 2.5) { st++; const f = OB.stairs.findIndex(f => p[v] >= f.bb[0] - 1.5 && p[v] <= f.bb[2] + 1.5 && p[v + 2] >= f.bb[1] - 1.5 && p[v + 2] <= f.bb[3] + 1.5); byF[f] = (byF[f] || 0) + 1; if (!ys[f]) ys[f] = [1e9, -1e9]; ys[f][0] = Math.min(ys[f][0], p[v + 1]); ys[f][1] = Math.max(ys[f][1], p[v + 1]); } }
  return { vertsTouchingFabric: bad, vertsBlockingWalkways: walk, cores: CORES.map(c => c.name + ' ' + Math.round(c.top - c.g) + 'm'), vertsInsidePlinth: inPlinth, plinthAtEdge: plEdge, plinthInteriorMaxDepth: +plDeep.toFixed(2), badAt, smp, vertsInStairHeadroom: st, byFlight: byF, yRange: ys, verts: p.length / 3 }; }
function cut(z) { C.renderer.localClippingEnabled = true; CUTP.normal.set(0, 0, -1); CUTP.constant = z;
  for (const o of grp.children) { const ms = [].concat(o.material); for (const m of ms) { m.clippingPlanes = [CUTP]; m.needsUpdate = true; } } }
window.AMOEBA = { GA, build, grp, voxelsAt, OPT, TUBE, WING, CY_R, CY_H };
console.log('amoeba_sketch ready', GA.centres.map(c => c.name + ':' + c.keep.length).join(' '));
