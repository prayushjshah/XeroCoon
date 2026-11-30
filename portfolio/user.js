// Marks the author's cocoon and stair cores as the museum (coloured in the hero style) once the campus has loaded.
const wait = () => new Promise(r => { const t = setInterval(() => { if (window.CAMPUS && window.CAMPUS.G.cocoon && window.CAMPUS.G.stairs) { clearInterval(t); r(window.CAMPUS); } }, 100); });
const C = await wait(), T = C.THREE;
C.G.cocoon.material = new T.MeshLambertMaterial({ color: '#c98a64', side: T.DoubleSide }); C.G.cocoon.userData.museum = true;
C.G.stairs.material = new T.MeshLambertMaterial({ color: '#3b2f28', side: T.DoubleSide }); C.G.stairs.userData.museum = true;
window.USER_READY = true; console.log('user design ready');
