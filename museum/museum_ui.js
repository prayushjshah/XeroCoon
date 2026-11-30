// Viewer for the polycentric museum: orbit, step through the growth stages of amoeba_sketch.js, section cut, live numbers.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const $ = s => document.querySelector(s);
const until = f => new Promise(r => { const t = setInterval(() => { if (f()) { clearInterval(t); r(); } }, 100); });
await until(() => window.CAMPUS && window.AMOEBA);
const C = window.CAMPUS, A = window.AMOEBA, r = C.renderer, cam = C.camera;
C.sun.shadow.mapSize.set(4096, 4096); C.sun.shadow.map && (C.sun.shadow.map.dispose(), C.sun.shadow.map = null);
const T0 = [-2, 4, 36];
let pending = false; function draw() { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; r.render(C.scene, cam); }); }
function fit() {
  const W = innerWidth, H = innerHeight, w = cam.right - cam.left || 200;
  r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.setSize(W, H, false); r.domElement.style.width = W + 'px'; r.domElement.style.height = H + 'px';
  cam.left = -w / 2; cam.right = w / 2; cam.top = w * H / W / 2; cam.bottom = -w * H / W / 2; cam.updateProjectionMatrix(); draw();
}
C.aim({ t: T0, az: 215, el: 34, w: innerWidth < 760 ? 230 : 190, W: innerWidth, H: innerHeight });
const ctl = new OrbitControls(cam, r.domElement); ctl.target.set(...T0); ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI * 0.49; ctl.update();
ctl.addEventListener('change', draw); (function loop() { requestAnimationFrame(loop); ctl.update(); })();
addEventListener('resize', fit); fit();

const NG = Math.max(...A.GA.centres.map(c => c.snaps.length)), part = ['', 'a quarter', 'halfway', 'three quarters'];
const STEPS = [];
for (let g = 0; g < NG; g++) STEPS.push([`G${g + 1}`, g === NG - 1 ? 'Grown bodies' : 'Growth',
  g === 0 ? 'Every open courtyard is a seed. A genetic algorithm grows a body plan out from each one on ground that gets 4 to 8 hours of sun, scoring shade on every voxel.'
    : g === NG - 1 ? 'Best body plan of every centre at the end of the run, coloured fit (more than 3 h shade), transitional or unfit.'
      : `Best body plan of every centre ${part[g] || 'part'} of the way through the run; the reach widens each generation.`, { stage: 'gen', gen: g }]);
STEPS.push(['C', 'Connect', 'Neighbouring centres are joined along the shadiest walk between them (A* over the shade map).', { stage: 'connect', reach: 1 }]);
STEPS.push(['F', 'Cocoon field', 'The bodies become one field: courtyards stay open as oculi, wings follow the walks, the body lifts over old roofs as a bridge or sinks into the terrain, and is held clear of walkways, plinths and the four stairs.', { stage: 'cocoon' }]);
STEPS.push(['M', 'Museum', 'The field is skinned in flat panels, each opening by how little sun it gets. Lightwell cores rise at the courtyards, and floors sit wherever the body holds a storey with 2.7 m clear.', { stage: 'final' }]);

const bar = $('#steps'), btns = STEPS.map((s, i) => { const b = document.createElement('button'); b.innerHTML = `<b>${s[0]}</b><span>${s[1]}</span>`; b.onclick = () => go(i); bar.appendChild(b); return b; });
const PL = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e4);
function applyCut() {
  const on = $('#cut').checked; r.localClippingEnabled = on; PL.constant = on ? -10 + $('#cutv').value * 0.95 : 1e4;
  A.grp.traverse(o => { if (o.material) for (const m of [].concat(o.material)) { m.clippingPlanes = [PL]; m.needsUpdate = true; } }); draw();
}
$('#cut').onchange = applyCut; $('#cutv').oninput = applyCut;
const stat = (v, k) => `<div><b>${v}</b><span>${k}</span></div>`;
async function go(i) {
  btns.forEach((b, j) => { b.classList.toggle('on', j === i); b.disabled = true; });
  const s = STEPS[i]; $('#capt').innerHTML = `<span class="k">Step ${i + 1} of ${STEPS.length}</span>${s[1]}<p>${s[2]}</p>`;
  $('#log').textContent = 'Computing…'; await new Promise(q => setTimeout(q, 40));
  const t = performance.now(); A.build(s[3]); C.sun.shadow.needsUpdate = true; applyCut();
  $('#log').textContent = `Computed in ${((performance.now() - t) / 1000).toFixed(1)} s in your browser.`;
  const cy = A.GA.courtyards.length;
  let h = stat(cy, 'open courtyards (centres)') + stat(A.voxelsAt(s[3].stage === 'gen' ? s[3] : { stage: 'final', reach: 1 }).length, 'voxels in the growth');
  if (s[3].stage === 'final') {
    const a = A.audit || {};
    h = stat(cy, 'open courtyards (centres)') + stat((A.floorArea || 0).toLocaleString() + ' m²', 'floor area, ' + Object.keys(A.floorByLevel || {}).length + ' levels')
      + stat(Math.round((A.skin?.openShare || 0) * 100) + '%', 'of the skin open') + stat((a.vertsTouchingFabric ?? '–') + ' / ' + (a.vertsInStairHeadroom ?? '–'), 'skin points in old fabric / stair headroom');
  }
  $('#stats').innerHTML = h; btns.forEach(b => b.disabled = false); draw();
}
go(STEPS.length - 1);
