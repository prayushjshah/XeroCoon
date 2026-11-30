// XeroCoon, steps 15-26 of the web app (app.js) run on the author's own step-14 massing (LXSF_TLM(1) for_claude.3dm, cocoon_network),
// on the real Sarkhej Roza model (campus.js). The algorithms are app.js's, unchanged in logic; what differs is the site:
//  - the form is model_user/field.bin (xm_user_field.py: the massing made solid, surface kept on the skin)
//  - site shading is the 1 m height map of terrain, ruins and columns (model_user/top.bin), not the app's box context
//  - floor levels follow the author's stair cores: datum = each core's base (+6.0 m on the plinth, -5.7 m below it), storey 3.75 m
//    (a core rises 15.1 m = 4 storeys); the 8 cores are the lightwells (step 24) and their stairs (step 25)
//  - functions (step 23) are the museum's, by radiation: archive, gallery, café, performance (R5)
import * as THREE from 'three';
import { Field, surfaceNets, taubin, orient } from './xcmesh.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const frame = () => new Promise(r => setTimeout(r, 0));
const RAMPC = [[0, '#2b3a9b'], [0.22, '#3d86cc'], [0.45, '#79c6a0'], [0.62, '#f2d43c'], [0.8, '#f08a2c'], [1, '#d4301f']].map(([t, h]) => [t, new THREE.Color(h)]);
function ramp(t, out) { t = clamp(t, 0, 1); for (let i = 1; i < RAMPC.length; i++) if (t <= RAMPC[i][0]) { const [t0, c0] = RAMPC[i - 1], [t1, c1] = RAMPC[i]; return out.copy(c0).lerp(c1, (t - t0) / (t1 - t0)); } return out.copy(RAMPC[RAMPC.length - 1][1]); }
function hash(i, j, k, s) { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177) ^ Math.imul(s + 17, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }

const P = { doy: 80, dt: 30, panel: 1.8, rMin: 0.09, rMax: 0.9, dMin: 50, dMax: 300, diffuse: 0.12, radT: 3.0, floorCell: 0.9, minIsland: 6, H: 3.75, L: 5 };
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
function dniOf(alt) { const zd = 90 - alt * 180 / Math.PI; if (zd >= 89.5) return 0; const am = 1 / (Math.cos(zd * Math.PI / 180) + 0.50572 * Math.pow(96.07995 - zd, -1.6364)); return 1353 * Math.pow(0.7, Math.pow(am, 0.678)); }
const SKY = []; { const N = 12; for (let i = 0; i < N; i++) { const r = Math.sqrt((i + 0.5) / N), ph = i * 2.39996; SKY.push([r * Math.cos(ph), Math.sqrt(1 - r * r), r * Math.sin(ph)]); } }

// the author's 8 stair cores (cocoon_stairs block instances), three.js coords: centre x, z, base y
const CORES = [[-35.8, 19.75, 6.0], [-10.8, 25.75, 5.4], [-45.8, 30.75, 6.0], [-43.8, 56.75, 5.0], [18.2, 47.75, 4.3], [8.1, 73.65, 4.4], [-39.8, 81.75, -5.7], [4.2, 92.25, -5.7]];
const CORE_W = 3.6;

const R = {};
async function loadBin(url, Ctor) { return new Ctor(await (await fetch(url)).arrayBuffer()); }
async function load() {
  const fj = await (await fetch('model_user/field.json')).json();
  const F = new Field(fj.ox, fj.oy, fj.oz, fj.c, fj.nx, fj.ny, fj.nz); F.d = await loadBin('model_user/field.bin', Float32Array); R.F = F;
  R.dsm = await (await fetch('model_user/dsm.json')).json(); R.top = await loadBin('model_user/top.bin', Float32Array); R.gnd = await loadBin('model_user/ground.bin', Float32Array);
  R.sun = []; for (let m = P.dt / 2; m < 1440; m += P.dt) { const h = m / 60, s = sunAt(P.doy, h); if (s.alt > 0.035) R.sun.push({ ...s, hour: h, w: P.dt / 60, dni: dniOf(s.alt) }); }
  R.DH = 0; for (const s of R.sun) R.DH += P.diffuse * s.dni * s.w;
}
const dsmAt = (arr, x, z) => { const D = R.dsm, i = Math.floor((x - D.x0) / D.C), j = Math.floor((z - D.z0) / D.C); if (i < 0 || j < 0 || i >= D.nx || j >= D.nz) return -1e9; return arr[i + D.nx * j]; };
const groundAt = (x, z) => dsmAt(R.gnd, x, z);
function ctxBlocked(px, py, pz, dx, dy, dz) {   // ray march over the height map of terrain, ruins and columns
  const D = R.dsm; if (dy <= 0) return true;
  for (let t = 0.6; t < 260; t += 0.5) { const y = py + dy * t; if (y > D.topMax) return false; const h = dsmAt(R.top, px + dx * t, pz + dz * t); if (h === -1e9) return false; if (h > y) return true; }
  return false;
}
function formBlocked(F, px, py, pz, dx, dy, dz) { const tm = F.exit(px, py, pz, dx, dy, dz); for (let t = 0.25; t < tm; t += 0.5) if (F.sample(px + dx * t, py + dy * t, pz + dz * t) >= 0.5) return true; return false; }
const hkey = (a, b, c) => ((a + 512) * 1024 + (b + 512)) * 1024 + (c + 512);

// level datum of a floor cell: the base of the nearest core (plinth group or lower group), so floors meet the author's stairs
function datumAt(x, z) { let best = 6.0, bd = 1e9; for (const [cx, cz, b] of CORES) { const d = (cx - x) ** 2 + (cz - z) ** 2; if (d < bd) { bd = d; best = b; } } return best; }

const S = {
  async s15() {   // panelling: re-mesh at panel size, every quad into two planar triangles
    const F = R.F, c = P.panel;
    const Fc = new Field(F.ox, F.oy, F.oz, c, Math.ceil((F.x1 - F.ox) / c) + 1, Math.ceil((F.y1 - F.oy) / c) + 1, Math.ceil((F.z1 - F.oz) / c) + 1);
    Fc.forEach((x, y, z, o) => Fc.d[o] = F.sample(x, y, z));
    const M = orient(taubin(surfaceNets(Fc, 0.5), 3, F), F), p = M.pos, I = M.idx, keep = [];
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, cc = I[t + 2] * 3, cx = (p[a] + p[b] + p[cc]) / 3, cy = (p[a + 1] + p[b + 1] + p[cc + 1]) / 3, cz = (p[a + 2] + p[b + 2] + p[cc + 2]) / 3;
      if (cy < groundAt(cx, cz) + 0.15) continue;
      keep.push(p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], p[cc], p[cc + 1], p[cc + 2]);
    }
    const nP = keep.length / 9, V = new Float32Array(keep), Pn = { n: nP, V, cen: new Float32Array(nP * 3), nrm: new Float32Array(nP * 3), area: new Float32Array(nP), rin: new Float32Array(nP), hash: new Map() };
    for (let q = 0; q < nP; q++) {
      const o = q * 9, ux = V[o + 3] - V[o], uy = V[o + 4] - V[o + 1], uz = V[o + 5] - V[o + 2], vx = V[o + 6] - V[o], vy = V[o + 7] - V[o + 1], vz = V[o + 8] - V[o + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1e-9; nx /= l; ny /= l; nz /= l;
      const A = l / 2, per = Math.hypot(ux, uy, uz) + Math.hypot(vx, vy, vz) + Math.hypot(V[o + 6] - V[o + 3], V[o + 7] - V[o + 4], V[o + 8] - V[o + 5]);
      Pn.cen.set([(V[o] + V[o + 3] + V[o + 6]) / 3, (V[o + 1] + V[o + 4] + V[o + 7]) / 3, (V[o + 2] + V[o + 5] + V[o + 8]) / 3], q * 3); Pn.nrm.set([nx, ny, nz], q * 3); Pn.area[q] = A; Pn.rin[q] = 2 * A / per;
      const key = hkey(Math.floor(Pn.cen[q * 3] / 2.5), Math.floor(Pn.cen[q * 3 + 1] / 2.5), Math.floor(Pn.cen[q * 3 + 2] / 2.5)); if (!Pn.hash.has(key)) Pn.hash.set(key, []); Pn.hash.get(key).push(q);
    }
    R.pan = Pn;
  },
  async s16() {   // direct sun on each panel: self-shading by the form and shading by the site
    const Pn = R.pan, ns = R.sun.length, F = R.F; Pn.vis = new Uint8Array(Pn.n * ns); Pn.sunH = new Float32Array(Pn.n);
    for (let q = 0; q < Pn.n; q++) {
      const nx = Pn.nrm[q * 3], ny = Pn.nrm[q * 3 + 1], nz = Pn.nrm[q * 3 + 2], px = Pn.cen[q * 3] + nx * 0.3, py = Pn.cen[q * 3 + 1] + ny * 0.3, pz = Pn.cen[q * 3 + 2] + nz * 0.3;
      for (let s = 0; s < ns; s++) { const [dx, dy, dz] = R.sun[s].dir; if (dx * nx + dy * ny + dz * nz <= 0) continue; if (formBlocked(F, px, py, pz, dx, dy, dz) || ctxBlocked(px, py, pz, dx, dy, dz)) continue; Pn.vis[q * ns + s] = 1; Pn.sunH[q] += R.sun[s].w; }
      if (q % 500 === 499) await frame();
    }
    let mn = 1e9, mx = -1e9; for (let q = 0; q < Pn.n; q++) { mn = Math.min(mn, Pn.sunH[q]); mx = Math.max(mx, Pn.sunH[q]); } Pn.hMin = mn; Pn.hMax = mx;
  },
  async s17() {   // opening and pocket per panel, scaled by its sun (R4)
    const Pn = R.pan, span = Math.max(1e-6, Pn.hMax - Pn.hMin); Pn.rho = new Float32Array(Pn.n); Pn.depth = new Float32Array(Pn.n); Pn.open = new Float32Array(Pn.n);
    for (let q = 0; q < Pn.n; q++) { const t = (Pn.sunH[q] - Pn.hMin) / span; Pn.rho[q] = lerp(P.rMax, P.rMin, t); Pn.depth[q] = lerp(P.dMin, P.dMax, t); Pn.open[q] = Math.min(1, Math.PI * (Pn.rho[q] * Pn.rin[q]) ** 2 / Pn.area[q]); }
  },
  async s19() {   // incident radiation on each panel
    const Pn = R.pan, ns = R.sun.length; Pn.rad = new Float32Array(Pn.n);
    for (let q = 0; q < Pn.n; q++) { const nx = Pn.nrm[q * 3], ny = Pn.nrm[q * 3 + 1], nz = Pn.nrm[q * 3 + 2]; let e = 0; for (let s = 0; s < ns; s++) if (Pn.vis[q * ns + s]) { const [dx, dy, dz] = R.sun[s].dir; e += R.sun[s].dni * (dx * nx + dy * ny + dz * nz) * R.sun[s].w; } Pn.rad[q] = (e + R.DH * (1 + ny) / 2) / 1000; }
    let mn = 1e9, mx = -1e9; for (let q = 0; q < Pn.n; q++) { mn = Math.min(mn, Pn.rad[q]); mx = Math.max(mx, Pn.rad[q]); } Pn.rMinV = mn; Pn.rMaxV = mx;
  },
  async s21() {   // floors where the radiation reaching a point through the skin is under radT (R3)
    const F = R.F, fc = P.floorCell; R.wellOpen = null;
    const FL = { fc, x0: F.ox, z0: F.oz, nx: Math.floor((F.x1 - F.ox) / fc), nz: Math.floor((F.z1 - F.oz) / fc), L: P.L, occ: [], rad21: [], y: [], cand: 0 };
    for (let l = 0; l < P.L; l++) { FL.occ.push(new Uint8Array(FL.nx * FL.nz)); FL.rad21.push(new Float32Array(FL.nx * FL.nz).fill(NaN)); FL.y.push(new Float32Array(FL.nx * FL.nz).fill(NaN)); }
    for (let iz = 0; iz < FL.nz; iz++) {
      for (let ix = 0; ix < FL.nx; ix++) {
        const x = FL.x0 + (ix + 0.5) * fc, z = FL.z0 + (iz + 0.5) * fc, g = groundAt(x, z), d0 = datumAt(x, z);
        for (let l = 1; l < P.L; l++) {
          const y = d0 + l * P.H; if (y < g + 2.4) continue;                                   // a floor above the ground, with headroom under it
          if (F.sample(x, y + 0.15, z) < 0.5 || F.sample(x, y + 2.1, z) < 0.5) continue;
          let edge = false; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (F.sample(x + a * (fc / 2 + 0.35), y - 0.3, z + b * (fc / 2 + 0.35)) < 0.5 || F.sample(x + a * (fc / 2 + 0.35), y + 0.3, z + b * (fc / 2 + 0.35)) < 0.5) edge = true;
          if (edge) continue;                                                                     // the whole slab, with its edge, stays inside the skin
          FL.cand++; const id = ix + FL.nx * iz, r = radPoint(x, y + 0.12, z, null); FL.rad21[l][id] = r; FL.y[l][id] = y; if (r < P.radT) FL.occ[l][id] = 1;
        }
      }
      if (iz % 4 === 3) await frame();
    }
    for (let l = 0; l < P.L; l++) dropIslands(FL.occ[l], FL.nx, FL.nz, Math.round(P.minIsland / (fc * fc)));
    R.FL = FL;
  },
  async s22() {   // again, with the floor plates shading the floors below
    const FL = R.FL; FL.rad22 = []; let mn = 1e9, mx = -1e9;
    for (let l = 0; l < FL.L; l++) { const rad = new Float32Array(FL.nx * FL.nz).fill(NaN), occ = FL.occ[l]; for (let c = 0; c < occ.length; c++) { if (!occ[c]) continue; const x = FL.x0 + (c % FL.nx + 0.5) * FL.fc, z = FL.z0 + (Math.floor(c / FL.nx) + 0.5) * FL.fc; const r = radPoint(x, FL.y[l][c] + 0.12, z, FL); rad[c] = r; mn = Math.min(mn, r); mx = Math.max(mx, r); } FL.rad22.push(rad); await frame(); }
    FL.r22min = mn; FL.r22max = mx;
  },
  async s23() {   // museum uses by radiation (R5): archive < gallery < café < performance, split at the quartiles
    const FL = R.FL, vals = [];
    FL.radS = FL.rad22.map((rad, l) => { const occ = FL.occ[l], out = new Float32Array(rad.length).fill(NaN); for (let c = 0; c < rad.length; c++) { if (!occ[c]) continue; const x = c % FL.nx, z = Math.floor(c / FL.nx); let s2 = 0, n = 0; for (let b2 = -2; b2 <= 2; b2++) for (let a2 = -2; a2 <= 2; a2++) { const xx = x + a2, zz = z + b2; if (xx < 0 || zz < 0 || xx >= FL.nx || zz >= FL.nz) continue; const w = xx + FL.nx * zz; if (occ[w]) { s2 += rad[w]; n++; } } out[c] = s2 / n; } return out; });
    for (let l = 0; l < FL.L; l++) FL.occ[l].forEach((o, c) => { if (o) vals.push(FL.radS[l][c]); }); vals.sort((a, b) => a - b);
    FL.q = [0.25, 0.5, 0.75].map(f => vals[Math.floor(vals.length * f)]);
    FL.fn = FL.radS.map((rad, l) => { const f = new Int8Array(rad.length).fill(-1); FL.occ[l].forEach((o, c) => { if (o) f[c] = rad[c] < FL.q[0] ? 0 : rad[c] < FL.q[1] ? 1 : rad[c] < FL.q[2] ? 2 : 3; }); return f; });
  },
  async s24() {   // lightwells = the author's 8 stair cores: floors cut there, the skin opened above the top floor
    const FL = R.FL; FL.cut = FL.occ.map(o => o.slice()); R.wellOpen = new Uint8Array(R.pan.n); R.wells = [];
    for (const [cx, cz, base] of CORES) {
      const h = CORE_W / 2; let topL = 0;
      for (let l = 0; l < FL.L; l++) for (let iz = 0; iz < FL.nz; iz++) for (let ix = 0; ix < FL.nx; ix++) { const x = FL.x0 + (ix + 0.5) * FL.fc, z = FL.z0 + (iz + 0.5) * FL.fc; if (Math.abs(x - cx) < h && Math.abs(z - cz) < h) { if (FL.occ[l][ix + FL.nx * iz]) topL = Math.max(topL, l); FL.cut[l][ix + FL.nx * iz] = 0; } }
      const yTop = base + Math.max(topL, 1) * P.H + 1.0;
      for (let q = 0; q < R.pan.n; q++) { const x = R.pan.cen[q * 3], y = R.pan.cen[q * 3 + 1], z = R.pan.cen[q * 3 + 2]; if (Math.abs(x - cx) < h - 0.2 && Math.abs(z - cz) < h - 0.2 && y > yTop) R.wellOpen[q] = 1; }
      R.wells.push({ cx, cz, base, topL });
    }
  },
};
function dropIslands(occ, nx, nz, minCells) {
  const seen = new Uint8Array(occ.length);
  for (let c = 0; c < occ.length; c++) { if (!occ[c] || seen[c]) continue; const st = [c], comp = []; seen[c] = 1; while (st.length) { const u = st.pop(); comp.push(u); const x = u % nx, z = Math.floor(u / nx); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + a, zz = z + b; if (xx < 0 || zz < 0 || xx >= nx || zz >= nz) continue; const w = xx + nx * zz; if (occ[w] && !seen[w]) { seen[w] = 1; st.push(w); } } } if (comp.length < minCells) for (const u of comp) occ[u] = 0; }
}
function openAt(x, y, z) {
  const Pn = R.pan, bx = Math.floor(x / 2.5), by = Math.floor(y / 2.5), bz = Math.floor(z / 2.5); let best = -1, bd = 1e9;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const L2 = Pn.hash.get(hkey(bx + a, by + b, bz + c)); if (!L2) continue; for (const q of L2) { const d = (Pn.cen[q * 3] - x) ** 2 + (Pn.cen[q * 3 + 1] - y) ** 2 + (Pn.cen[q * 3 + 2] - z) ** 2; if (d < bd) { bd = d; best = q; } } }
  if (best < 0) return 1; if (R.wellOpen && R.wellOpen[best]) return 1; return Pn.open[best];
}
function transmit(px, py, pz, dx, dy, dz, FL) {
  const F = R.F, tm = F.exit(px, py, pz, dx, dy, dz); let inside = F.sample(px, py, pz) >= 0.5, T = 1;
  for (let t = 0.3; t < tm; t += 0.45) {
    const x = px + dx * t, y = py + dy * t, z = pz + dz * t, ins = F.sample(x, y, z) >= 0.5;
    if (ins !== inside) { T *= openAt(x, y, z); inside = ins; if (T < 1e-4) return 0; }
    if (FL && inside) { const ix = Math.floor((x - FL.x0) / FL.fc), iz = Math.floor((z - FL.z0) / FL.fc); if (ix >= 0 && iz >= 0 && ix < FL.nx && iz < FL.nz) { const id = ix + FL.nx * iz; for (let l = 1; l < FL.L; l++) if (FL.occ[l][id]) { const r = y - FL.y[l][id]; if (r > -0.3 && r < 0.02) return 0; } } }
  }
  if (ctxBlocked(px, py, pz, dx, dy, dz)) return 0;
  return T;
}
function radPoint(x, y, z, FL) {
  let e = 0; for (const s of R.sun) { const T2 = transmit(x, y, z, ...s.dir, FL); if (T2 > 0) e += s.dni * s.dir[1] * T2 * s.w; }
  let ts = 0; for (const d of SKY) ts += transmit(x, y, z, d[0], d[1], d[2], FL); ts /= SKY.length;
  return (e + R.DH * ts) / 1000;
}

// ---------------- geometry (app.js panelGeo / floorMesh, unchanged in shape)
function panelGeo(colorOf, perforate) {
  const Pn = R.pan, pos = [], col = [], c = new THREE.Color(), dk = new THREE.Color();
  for (let q = 0; q < Pn.n; q++) {
    if (perforate && R.wellOpen && R.wellOpen[q]) continue;
    colorOf(q, c); const o = q * 9, V = Pn.V;
    const A = [V[o], V[o + 1], V[o + 2]], B = [V[o + 3], V[o + 4], V[o + 5]], Cc = [V[o + 6], V[o + 7], V[o + 8]];
    if (!perforate) { pos.push(...A, ...B, ...Cc); for (let e = 0; e < 3; e++) col.push(c.r, c.g, c.b); continue; }
    const n = [Pn.nrm[q * 3], Pn.nrm[q * 3 + 1], Pn.nrm[q * 3 + 2]], rho = Pn.rho[q], dep = Pn.depth[q] / 1000;
    const la = Math.hypot(B[0] - Cc[0], B[1] - Cc[1], B[2] - Cc[2]), lb = Math.hypot(Cc[0] - A[0], Cc[1] - A[1], Cc[2] - A[2]), lc = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]), ls = la + lb + lc;
    const I = [0, 1, 2].map(e => (A[e] * la + B[e] * lb + Cc[e] * lc) / ls);
    const ex = [A[0] - I[0], A[1] - I[1], A[2] - I[2]], el = Math.hypot(...ex) || 1; ex[0] /= el; ex[1] /= el; ex[2] /= el;
    const ey = [n[1] * ex[2] - n[2] * ex[1], n[2] * ex[0] - n[0] * ex[2], n[0] * ex[1] - n[1] * ex[0]];
    const rr = rho * Pn.rin[q], NS = 12, ring = [], owner = [], O = [A, B, Cc];
    const ang = X => Math.atan2((X[0] - I[0]) * ey[0] + (X[1] - I[1]) * ey[1] + (X[2] - I[2]) * ey[2], (X[0] - I[0]) * ex[0] + (X[1] - I[1]) * ex[1] + (X[2] - I[2]) * ex[2]);
    const oa = O.map(ang);
    for (let k = 0; k < NS; k++) {
      const t = k / NS * Math.PI * 2, ct = Math.cos(t) * rr, st2 = Math.sin(t) * rr;
      ring.push([I[0] + ex[0] * ct + ey[0] * st2 - n[0] * dep, I[1] + ex[1] * ct + ey[1] * st2 - n[1] * dep, I[2] + ex[2] * ct + ey[2] * st2 - n[2] * dep]);
      let best = 0, bd = 9; for (let e = 0; e < 3; e++) { const d = Math.abs(((t - oa[e]) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); if (d < bd) { bd = d; best = e; } } owner.push(best);
    }
    dk.copy(c).multiplyScalar(0.74);
    const tri = (p1, p2, p3, cc) => { pos.push(...p1, ...p2, ...p3); for (let e = 0; e < 3; e++) col.push(cc.r, cc.g, cc.b); };
    for (let k = 0; k < NS; k++) { const k2 = (k + 1) % NS, a1 = owner[k], a2 = owner[k2]; tri(O[a1], ring[k], ring[k2], (k & 1) ? c : dk); if (a1 !== a2) tri(O[a1], ring[k2], O[a2], c); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals(); return geo;
}
function floorGeo(cells, colorOf) {
  const FL = R.FL, pos = [], col = [], c = new THREE.Color();
  for (let l = 0; l < FL.L; l++) {
    const occ = cells[l];
    for (let iz = 0; iz < FL.nz; iz++) for (let ix = 0; ix < FL.nx; ix++) {
      const id = ix + FL.nx * iz; if (!occ[id] || !colorOf(l, id, c)) continue;
      const yt = FL.y[l][id] + 0.02, yb = yt - 0.3, x0 = FL.x0 + ix * FL.fc, x1 = x0 + FL.fc, z0 = FL.z0 + iz * FL.fc, z1 = z0 + FL.fc;
      const quad = (a, b, cc, d) => { pos.push(...a, ...b, ...cc, ...a, ...cc, ...d); for (let e = 0; e < 6; e++) col.push(c.r, c.g, c.b); };
      quad([x0, yt, z0], [x0, yt, z1], [x1, yt, z1], [x1, yt, z0]); quad([x0, yb, z0], [x1, yb, z0], [x1, yb, z1], [x0, yb, z1]);
      const nb = (a, b) => { const xx = ix + a, zz = iz + b; return xx >= 0 && zz >= 0 && xx < FL.nx && zz < FL.nz && occ[xx + FL.nx * zz]; };
      if (!nb(-1, 0)) quad([x0, yb, z0], [x0, yb, z1], [x0, yt, z1], [x0, yt, z0]); if (!nb(1, 0)) quad([x1, yb, z0], [x1, yt, z0], [x1, yt, z1], [x1, yb, z1]);
      if (!nb(0, -1)) quad([x0, yb, z0], [x0, yt, z0], [x1, yt, z0], [x1, yb, z0]); if (!nb(0, 1)) quad([x0, yb, z1], [x1, yb, z1], [x1, yt, z1], [x0, yt, z1]);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
const FN_COL = ['#2f45b5', '#6f82dc', '#f2c832', '#d8382b'].map(h => new THREE.Color(h)), FN_NAME = ['archive', 'gallery', 'café', 'performance'];
const TERRA = new THREE.Color('#bd6a40');

// ---------------- driver: run all steps, then show any step as the museum group
const wait = () => new Promise(r => { const t = setInterval(() => { if (window.CAMPUS && window.CAMPUS.G.cocoon && window.CAMPUS.G.stairs) { clearInterval(t); r(window.CAMPUS); } }, 100); });
const CC = await wait(); const grp = new THREE.Group(); CC.scene.add(grp); const clip = new THREE.Plane(new THREE.Vector3(0, 0, 1), 1e4);
function clear() { for (const o of [...grp.children]) { grp.remove(o); o.geometry && o.geometry.dispose(); } }
function addMesh(geo, mat, museum = true) { mat.clippingPlanes = [clip]; const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; m.userData.museum = museum; grp.add(m); return m; }
const lam = (o = {}) => new THREE.MeshLambertMaterial(Object.assign({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }, o));
function show(step, opt = {}) {
  clear(); CC.G.cocoon.visible = step === 14; CC.renderer.localClippingEnabled = true; clip.constant = opt.cut == null ? 1e4 : -opt.cut;   // keep z < cut
  if (opt.cut != null) { clip.normal.set(0, 0, -1); clip.constant = opt.cut; } else { clip.normal.set(0, 0, 1); clip.constant = 1e4; }
  const Pn = R.pan, c = new THREE.Color();
  if (step === 15) addMesh(panelGeo((q, c2) => c2.set('#dfe3f6'), false), lam());
  if (step === 16) addMesh(panelGeo((q, c2) => ramp((Pn.sunH[q] - Pn.hMin) / Math.max(1e-6, Pn.hMax - Pn.hMin), c2), false), lam());
  if (step === 18) addMesh(panelGeo((q, c2) => c2.set('#6f82dc'), true), lam());
  if (step === 19) addMesh(panelGeo((q, c2) => ramp((Pn.rad[q] - Pn.rMinV) / Math.max(1e-6, Pn.rMaxV - Pn.rMinV), c2), true), lam());
  if (step >= 21 && step <= 25) { addMesh(panelGeo((q, c2) => c2.set('#c9cff0'), true), lam({ transparent: true, opacity: 0.16, depthWrite: false })).castShadow = false; }
  if (step === 21) addMesh(floorGeo(R.FL.occ, (l, id, c2) => c2.set('#3e54c4')), lam());
  if (step === 22) addMesh(floorGeo(R.FL.occ, (l, id, c2) => ramp((R.FL.rad22[l][id] - R.FL.r22min) / Math.max(1e-6, R.FL.r22max - R.FL.r22min), c2)), lam());
  if (step === 23 || step === 24) addMesh(floorGeo(step === 23 ? R.FL.occ : R.FL.cut, (l, id, c2) => (c2.copy(FN_COL[R.FL.fn[l][id]]), true)), lam());
  if (step === 26) {
    addMesh(panelGeo((q, c2) => { c2.copy(TERRA); c2.offsetHSL(0, 0, (hash(q, 3, 5, 1) - 0.5) * 0.06); }, true), lam({ flatShading: true }));
    addMesh(floorGeo(R.FL.cut, (l, id, c2) => (c2.set('#e9e5dd'), true)), lam(), true);
  }
  CC.G.stairs.visible = step >= 24 || step === 14;
}
function stats() {
  const Pn = R.pan, FL = R.FL, area = a => { let n = 0; for (const o of a) for (const v of o) n += v; return n * FL.fc * FL.fc; };
  const fnA = [0, 0, 0, 0]; FL.cut.forEach((o, l) => o.forEach((v, c) => { if (v) fnA[FL.fn[l][c]] += FL.fc ** 2; }));
  let skin = 0, openA = 0; for (let q = 0; q < Pn.n; q++) { skin += Pn.area[q]; openA += Pn.open[q] * Pn.area[q]; }
  const r = { panels: Pn.n, skin_m2: Math.round(skin), mean_open_pct: +(100 * openA / skin).toFixed(1), panel_sun_h: [+Pn.hMin.toFixed(1), +Pn.hMax.toFixed(1)], panel_rad_kwh: [+Pn.rMinV.toFixed(2), +Pn.rMaxV.toFixed(2)],
    floor_candidates: FL.cand, floor_m2: Math.round(area(FL.occ)), floor_after_wells_m2: Math.round(area(FL.cut)), floor_rad22_kwh: [+FL.r22min.toFixed(2), +FL.r22max.toFixed(2)], fn_split_kwh: FL.q.map(v => +v.toFixed(2)),
    fn_m2: Object.fromEntries(FN_NAME.map((n, i) => [n, Math.round(fnA[i])])), levels_with_floor: FL.occ.map(o => o.reduce((a, b) => a + b, 0) * FL.fc ** 2).map(Math.round), storey_m: P.H, panel_m: P.panel, radT: P.radT };
  return r;
}
async function run(log = console.log) {
  await load(); const t0 = performance.now();
  for (const k of ['s15', 's16', 's17', 's19', 's21', 's22', 's23', 's24']) { const t = performance.now(); await S[k](); log(k, ((performance.now() - t) / 1000).toFixed(1) + ' s'); }
  log('total', ((performance.now() - t0) / 1000).toFixed(1) + ' s'); return stats();
}
window.STEPS_USER = { P, R, run, show, stats, CORES };
console.log('steps_user ready');
// export the generated museum for the drawings (xm_user_draw2.py): final skin triangles, floor cells, stats
async function exportAll() {
  const post = async (name, buf) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); await fetch('/save/' + name, { method: 'POST', body: 'data:application/octet-stream;base64,' + btoa(s) }); };
  const g = panelGeo((q, c) => c.set('#bd6a40'), true); await post('ux_skin', g.attributes.position.array.buffer);
  const FL = R.FL, n = FL.nx * FL.nz, L = FL.L, cut = new Int8Array(L * n).fill(-1), ys = new Float32Array(L * n).fill(NaN);
  for (let l = 0; l < L; l++) for (let c = 0; c < n; c++) { if (FL.cut[l][c]) cut[l * n + c] = FL.fn[l][c]; ys[l * n + c] = FL.y[l][c]; }
  await post('ux_floor_fn', cut.buffer); await post('ux_floor_y', ys.buffer);
  const meta = { x0: FL.x0, z0: FL.z0, fc: FL.fc, nx: FL.nx, nz: FL.nz, L, cores: CORES, stats: stats() };
  await post('ux_meta', new TextEncoder().encode(JSON.stringify(meta)).buffer);
  return meta.stats;
}
window.STEPS_USER.exportAll = exportAll;
// direct sun on the ground (21 March), before and after, by the app's own transmission: each skin crossing lets through its panel's open share,
// floor plates block, the site shades. 1 m cells under the museum's footprint. -> stats for the pages
async function groundSun() {
  const F = R.F, D = R.dsm, out = { cells: 0, before: 0, after: 0, shade3_before: 0, shade3_after: 0, band_before: 0 }, day = R.sun.reduce((a, s) => a + s.w, 0);
  for (let j = 0; j < D.nz; j++) {
    for (let i = 0; i < D.nx; i++) {
      const x = D.x0 + (i + 0.5) * D.C, z = D.z0 + (j + 0.5) * D.C, g = R.gnd[i + D.nx * j], y = g + 0.3;
      if (x < F.ox || x > F.x1 || z < F.oz || z > F.z1) continue;
      let cover = false; for (let yy = y + 0.5; yy < F.y1; yy += 0.5) if (F.sample(x, yy, z) >= 0.5) { cover = true; break; }
      if (!cover || R.top[i + D.nx * j] > g + 0.5) continue;                       // under the museum, on open ground (not on a ruin)
      let b = 0, a = 0; for (const s of R.sun) { if (ctxBlocked(x, y, z, ...s.dir)) continue; b += s.w; a += s.w * transmit(x, y, z, ...s.dir, R.FL); }
      out.cells++; out.before += b; out.after += a; if (day - b >= 3) out.shade3_before++; if (day - a >= 3) out.shade3_after++; if (b >= 4 && b <= 8) out.band_before++;
    }
    if (j % 8 === 7) await frame();
  }
  const n = Math.max(1, out.cells);
  return { day_h: +day.toFixed(1), cells_m2: out.cells, sun_before_h: +(out.before / n).toFixed(1), sun_after_h: +(out.after / n).toFixed(1), share_3h_shade_before: +(out.shade3_before / n).toFixed(2), share_3h_shade_after: +(out.shade3_after / n).toFixed(2), share_R1_band_before: +(out.band_before / n).toFixed(2) };
}
window.STEPS_USER.groundSun = groundSun;
// hours of direct sun on every open 1 m ground cell, after the museum (transmission through the skin's openings, floors block, site shades)
async function sunAfterMap() {
  const D = R.dsm, out = new Float32Array(D.nx * D.nz).fill(NaN);
  for (let j = 0; j < D.nz; j++) { for (let i = 0; i < D.nx; i++) { const x = D.x0 + (i + 0.5) * D.C, z = D.z0 + (j + 0.5) * D.C, g = R.gnd[i + D.nx * j], y = g + 0.3; if (R.top[i + D.nx * j] > g + 0.5) continue; let a = 0; for (const s of R.sun) a += s.w * transmit(x, y, z, ...s.dir, R.FL); out[i + D.nx * j] = a; } if (j % 6 === 5) await frame(); }
  let s = ''; const u = new Uint8Array(out.buffer); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
  await fetch('/save/ux_sun_after', { method: 'POST', body: 'data:application/octet-stream;base64,' + btoa(s) }); return D.nx * D.nz;
}
window.STEPS_USER.sunAfterMap = sunAfterMap;
