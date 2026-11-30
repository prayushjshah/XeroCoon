// XeroCoon campus renderer: the original Rhino model (model/*.bin, exported by xm_export.py) under a hard low sun, for portfolio captures.
import * as THREE from 'three';
const view = document.getElementById('v');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.outputColorSpace = THREE.SRGBColorSpace;
view.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#ffffff');
const camera = new THREE.OrthographicCamera(-50, 50, 50, -50, -2000, 4000);
const hemi = new THREE.HemisphereLight(0xffffff, 0x9a958c, 1.0); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.6); sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 1, far: 900 }); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
const G = {};
async function load(name, info) {
  const buf = await (await fetch((window.MODEL_DIR||'model_base') + '/' + (name === 'con' ? 'fabric' : name) + '.bin'   /* con.bin is a reserved name on Windows */)).arrayBuffer();
  const pos = new Float32Array(buf, 0, info.verts * 3), idx = new Uint32Array(buf, info.verts * 12, info.tris * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#dddddd', side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; m.name = name; scene.add(m); G[name] = m; return m;
}
function setSun(azDeg, altDeg, d = 400) { const a = azDeg * Math.PI / 180, b = altDeg * Math.PI / 180; sun.position.set(Math.sin(a) * Math.cos(b) * d, Math.sin(b) * d, -Math.cos(a) * Math.cos(b) * d); sun.target.position.set(-18, 0, 18); }
// camera: direction from target (azimuth from north, clockwise; elevation), ortho width w
function aim({ t = [-18, 5, 18], az = 225, el = 33, w = 200, W = 2400, H = 1500 } = {}) {
  const a = az * Math.PI / 180, b = el * Math.PI / 180, d = new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b));
  camera.position.set(...t).addScaledVector(d, 900); camera.up.set(0, 1, 0); camera.lookAt(new THREE.Vector3(...t));
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); camera.left = -w / 2; camera.right = w / 2; camera.top = w * H / W / 2; camera.bottom = -w * H / W / 2; camera.updateProjectionMatrix();
}
async function cap(name, opt = {}, bgs = [['w', '#ffffff'], ['k', '#000000']]) {
  aim(opt); for (const [k, c] of bgs) { scene.background = new THREE.Color(c); renderer.render(scene, camera); await fetch('/save/' + name + '_' + k, { method: 'POST', body: renderer.domElement.toDataURL('image/png') }); }
  scene.background = new THREE.Color('#ffffff'); return name;
}
const man = await (await fetch((window.MODEL_DIR||'model_base') + '/manifest.json')).json();
for (const [k, v] of Object.entries(man)) await load(k, v);
setSun(240, 28);
window.CAMPUS = { THREE, scene, camera, renderer, sun, hemi, G, man, setSun, aim, cap, load };
console.log('campus ready', Object.keys(G));
// ---- render passes for the hero style: beauty (hard sun), museum mask, terrain mask, normals (for etched edges)
async function passes(name, opt) {
  const T = THREE, saved = new Map(); const all = []; scene.traverse(o => { if (o.isMesh || o.isInstancedMesh) all.push(o); });
  const isMuseum = (o) => { let p = o; while (p) { if (p.userData && p.userData.museum) return true; p = p.parent; } return o.material && o.material.vertexColors; };
  const swap = (fn) => { for (const o of all) { saved.set(o, o.material); o.material = fn(o); } }, restore = () => { for (const o of all) o.material = saved.get(o); };
  await cap(name + '_beauty', opt, [['w', '#ffffff']]);
  const bg = [['w', '#000000']], blk = new T.MeshBasicMaterial({ color: '#000000', side: T.DoubleSide }), wht = new T.MeshBasicMaterial({ color: '#ffffff', side: T.DoubleSide });
  const sh = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
  swap(o => isMuseum(o) ? wht : blk); await cap(name + '_mmus', opt, bg); restore();
  swap(o => o.name === 'cliff' ? wht : blk); await cap(name + '_mter', opt, bg); restore();
  const nm = new T.MeshNormalMaterial({ side: T.DoubleSide, flatShading: true }); swap(o => nm); await cap(name + '_norm', opt, bg); restore();
  renderer.shadowMap.enabled = sh; return name;
}
window.CAMPUS.passes = passes;
