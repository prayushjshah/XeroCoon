// Viewer for the single-file XeroCoon page: orbit, run the web app's steps 15-26 on the author's massing, step through them.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const $ = s => document.querySelector(s);
const until = f => new Promise(r => { const t = setInterval(() => { if (f()) { clearInterval(t); r(); } }, 100); });
await until(() => window.CAMPUS && window.STEPS_USER && window.STEPS_PRE && window.USER_READY);
const C = window.CAMPUS, SU = window.STEPS_USER, PRE = window.STEPS_PRE, r = C.renderer, cam = C.camera;
C.sun.shadow.mapSize.set(4096, 4096); C.sun.shadow.map && (C.sun.shadow.map.dispose(), C.sun.shadow.map = null);
const T0 = [-18, 5, 40];
function fit() {
  const W = innerWidth, H = innerHeight, w = cam.right - cam.left || 200;
  r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.setSize(W, H, false); r.domElement.style.width = W + 'px'; r.domElement.style.height = H + 'px';
  cam.left = -w / 2; cam.right = w / 2; cam.top = w * H / W / 2; cam.bottom = -w * H / W / 2; cam.updateProjectionMatrix(); draw();
}
C.aim({ t: T0, az: 215, el: 34, w: 190, W: innerWidth, H: innerHeight });
const ctl = new OrbitControls(cam, r.domElement); ctl.target.set(...T0); ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI * 0.49; ctl.update();
let pending = false; function draw() { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; r.render(C.scene, cam); }); }
ctl.addEventListener('change', draw); (function loop() { requestAnimationFrame(loop); ctl.update(); })();
addEventListener('resize', fit); fit();

const STEPS = [
  [1, 'Sun on the ground', 'Hours of direct sun on every open ground cell of the enclosure on 21 March, each ray-cast against the terrain, the ruins and the columns.', 'ramp', 'least', 'most'],
  [2, 'The 4–8 h band', 'Only ground with 4 to 8 hours of direct sun may be grown on (R1): hot enough to need shade, shaded enough to grow.', 'sel'],
  [3, 'The primitive', 'One voxel fills one bay of the column hall’s own grid (2.77 m, from the 92 real columns), one storey (3.75 m) tall, standing on the real ground.'],
  [4, 'Body plan', 'The genome places small polyomino pieces. Each lands on the selected ground or on pieces already placed.', 'pieces'],
  [5, 'Shade fitness', 'Each voxel is ray-cast against the site and the other voxels: fit with more than 3 h of shade, transitional just below, unfit otherwise. Shown on a test extrusion.', 'cls'],
  [6, 'Growth · G1.01', 'A genetic algorithm evolves body plans: score = fit + ½ transitional − ¾ unfit, scaled by connectedness and size. Best of the first generation.', 'cls'],
  [7, 'G1.02', 'Best body plan a quarter of the way through.', 'cls'],
  [8, 'G1.03', 'Best body plan halfway through.', 'cls'],
  [9, 'G1.04', 'Best body plan three quarters through.', 'cls'],
  [10, 'G1.05', 'Best body plan of the final generation. Its fit voxels go forward.', 'cls'],
  [11, 'Weaving', 'Unfit voxels dropped, the largest connected group kept, blurred into a field and meshed: the boxes fuse into one body.'],
  [12, 'Cocoon', 'A wider blur, a lower skin level and soft bulges turn the woven voxels into a rounded cocoon.'],
  [13, 'Column modifier', 'Each real column is tested: at 50% or more inside the form, the form swells to take it in; below that it pulls back.', 'cols'],
  [14, 'The massing, by hand', 'From the generated cocoon to one drawn body across the campus, joined at the old columns, with eight stair cores. From here the steps run on this form.'],
  [15, 'Planar panels', 'The form cut into planar triangles of 1.8 m.'],
  [16, 'Sun on each panel', 'Each panel ray-cast against the form and the ruin every half hour of 21 March: hours of direct sun.', 'ramp', '0 h', '11.5 h'],
  [18, 'Openings and pockets', 'Most sun gives the smallest opening and the deepest pocket (300 mm); least sun the largest opening and a 50 mm pocket.'],
  [19, 'Radiation through the skin', 'Radiation read again, through the new skin.', 'ramp', 'least', 'most'],
  [21, 'Floors under 3 kWh/m²', 'Storeys of 3.75 m, the rise of the cores. A floor only where radiation through the skin stays under 3 kWh/m².'],
  [22, 'Radiation on the floors', 'Tested again with the floors shading each other.', 'ramp', 'least', 'most'],
  [23, 'Uses by heat', 'The coolest quarter becomes archive, then gallery, café and, warmest, performance.', 'fn'],
  [24, 'Lightwells at the cores', 'The eight cores cut the floors and open the skin as lightwells and stairs.', 'fn'],
  [26, 'The museum', 'The finished skin and floors.'],
];
const bar = $('#steps'), cap = $('#capt'), leg = $('#legend');
let cur = 14, ready = false;
STEPS.forEach(([n, t]) => { const b = document.createElement('button'); b.dataset.n = n; b.innerHTML = `<b>${String(n).padStart(2, '0')}</b><span>${t}</span>`; b.disabled = n !== 14; b.onclick = () => go(n); bar.appendChild(b); });
function go(n) {
  cur = n; const s = STEPS.find(x => x[0] === n), cut = $('#cut').checked ? +$('#cutv').value : null;
  if (n <= 13) { SU.show(13); PRE.show(n); }
  else { PRE.clear(); if (n === 14) { SU.R.pan ? SU.show(14) : (C.G.cocoon.visible = true, C.G.stairs.visible = true); } else SU.show(n, cut == null ? {} : { cut }); }
  bar.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.n === n));
  cap.innerHTML = `<span class="k">Step ${n}</span> ${s[1]}<p>${s[2]}</p>`;
  const sw = (c, t) => `<em style="background:${c}"></em>${t}`;
  leg.innerHTML = s[3] === 'ramp' ? `<i class="ramp"></i><span>${s[4]}</span><span>${s[5]}</span>`
    : s[3] === 'fn' ? ['archive', 'gallery', 'café', 'performance'].map((t, i) => sw(['#2f45b5', '#6f82dc', '#f2c832', '#d8382b'][i], t)).join(' ')
    : s[3] === 'sel' ? sw('#2f45b5', '4–8 h of sun') + ' ' + sw('#e3e0da', 'outside the band')
    : s[3] === 'pieces' ? sw('#d8382b', '1×1') + ' ' + sw('#f2c832', '1×2, 1×3, L3, S') + ' ' + sw('#2f45b5', 'T, L4, 2×2')
    : s[3] === 'cls' ? sw('#2f45b5', 'fit: > 3 h shade') + ' ' + sw('#f2c832', 'transitional') + ' ' + sw('#d8382b', 'unfit')
    : s[3] === 'cols' ? sw('#1d2c7a', 'taken in') + ' ' + sw('#d8382b', 'pushed out') + ' ' + sw('#7d8ad8', 'already inside') : '';
  draw();
}
$('#cut').onchange = $('#cutv').oninput = () => { if (cur !== 14) go(cur); };
go(14);
const log = $('#log'), say = (...a) => { log.textContent = a.join(' '); };
say('Running steps 1 to 13 on the real site in your browser…');
await new Promise(r => setTimeout(r, 300));
const pre = await PRE.run((k, t) => say(k === 'ga' ? 'Step 6–10, evolving body plans: ' + t : 'Running steps 1 to 13… ' + k.replace('s', 'step ') + ' done in ' + t));
const pct = Math.round(100 * pre.sel / pre.open), S_ = n => STEPS.find(x => x[0] === n);
S_(2)[2] = `Only ground with 4 to 8 hours of direct sun may be grown on (R1). On this site that is ${pre.sel} of ${pre.open} open cells, ${pct}%: most of the enclosure is either too hot or already shaded.`;
S_(10)[2] = `Best body plan of the final generation: ${pre.finalVox} voxels, ${pre.fit} fit, ${pre.tr} transitional, ${pre.un} unfit. Its fit voxels go forward.`;
S_(13)[2] = pre.colIn + pre.colOut ? `Each of the 92 real columns is tested: at 50% or more inside, the form swells to take it in (${pre.colIn}); below that it pulls back (${pre.colOut}).` : `Each of the 92 real columns is tested: at 50% or more inside, the form would swell to take it in; below, pull back. None reaches this cocoon: R1 kept the growth away from the ruin.`;
S_(14)[2] = `R1 left ${pct}% of the ground to grow on, so the grown cocoon stays small and away from the ruin, while the shade is needed most where R1 forbids growth. Here R2 wins: the form is drawn by hand as one body across the campus, joined at the old columns, with eight stair cores. From here the studio's steps run on this form.`;
STEPS.forEach(([n]) => { if (n <= 13) bar.querySelector(`[data-n="${n}"]`).disabled = false; }); if (cur <= 14) go(cur);
say('Running steps 15 to 26 on the massing…');
const st = await SU.run((k, t) => say('Running steps 15 to 26… ' + k.replace('s', 'step ') + ' done in ' + t));
console.log('pre stats', pre);
ready = true; bar.querySelectorAll('button').forEach(b => b.disabled = false);
const f = n => n.toLocaleString('en-IN');
$('#stats').innerHTML = [[f(st.panels), 'panels, each with its own opening'], [st.mean_open_pct + '%', 'of the skin open, on average'], [f(st.floor_after_wells_m2) + ' m²', 'of floor under 3 kWh/m²'], ['8', 'cores: stairs and lightwells']].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('');
say('All steps computed. Play the process, or pick a step; drag to orbit, scroll to zoom.'); go(1);
const pb = $('#play'); pb.hidden = false; let timer = null;
const stop = () => { clearTimeout(timer); timer = null; pb.textContent = '▶ Play the process'; };
const ORDER = STEPS.map(x => x[0]);
pb.onclick = () => { if (timer) return stop(); pb.textContent = '❚❚ Pause'; let i = cur === 26 ? 0 : ORDER.indexOf(cur) + 1; const tick = () => { if (i >= ORDER.length) return stop(); go(ORDER[i++]); timer = setTimeout(tick, 2600); }; tick(); };
bar.addEventListener('click', e => { if (e.isTrusted && timer) stop(); }, true);
