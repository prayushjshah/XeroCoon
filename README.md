# XeroCoon: web app

XeroCoon is a museum at Sarkhej Roza, Ahmedabad, that grows only where the ruin's shade allows. This repo holds two versions of its process app. Both compute the design live in the browser from sun, shade and the real site model, using three.js and WebGL.

<!-- demo-gif:start -->
<p align="center">
  <img src="docs/demo.gif" alt="XeroCoon: the museum grows on the Sarkhej Roza site step by step, from the sun-hours map through the evolving body plans and cocoon to the finished museum, then orbits" width="100%">
</p>
<!-- demo-gif:end -->

| Folder | Version | What it shows |
|---|---|---|
| [`portfolio/`](portfolio/) | **V1: portfolio** | The 26-step process used in the portfolio. Steps 1–13: the sun on the ground, the 4–8 h band, and GA growth on the column-hall grid. Step 14: the hand-drawn cocoon. Steps 15–26: panels, openings and floors on that body. |
| [`museum/`](museum/) | **V2: polycentric museum** | Eight open courtyards act as centres. Each one grows a GA body outward, shady walks connect them, and they merge into one cocoon. The cocoon bridges over the old roofs and sinks into the terrain. It keeps 2.8 m clear over walkways and 3 m over stairs, and holds split-level floors with 2.7 m clear height. |

The root `index.html` is a landing page that links to both versions.

## Run it locally

The pages load their model files with `fetch`, so they need a local server. Opening the HTML file directly (`file://`) will not work.

```
python -m http.server 8000
```

Then open http://localhost:8000/.

## Publish on GitHub Pages

1. Push this repo to GitHub.
2. Open **Settings → Pages**.
3. Set **Deploy from a branch** to `main` and the folder to `/ (root)`.
4. The site goes live at `https://<user>.github.io/<repo>/`.

`.nojekyll` is included, so GitHub serves the files as they are. The model files are 3–21 MB each, which is under GitHub's 100 MB per-file limit. Git LFS is not needed.

## Branches and tags

| Ref | Contents |
|---|---|
| `main` | Both versions plus the landing page. This is the one to publish. |
| `portfolio` / tag `v1-portfolio` | The portfolio version only. |
| `museum` / tag `v2-museum` | Adds the polycentric museum. Same as `main`. |

## Layout

```
index.html              landing page
portfolio/
  index.html            viewer: steps 1–26, orbit, section cut
  campus.js             site renderer (Rhino model → three.js)
  user.js               marks the author's cocoon and stair cores
  steps_pre.js          steps 1–13: sun, band, GA growth
  steps_user.js         steps 15–26: panels, openings, floors
  viewer_ui.js          step bar, captions, camera
  xcmesh.js             field, blur, surface nets, Taubin smoothing
  model_user/           site meshes, height maps and the cocoon field
museum/
  index.html            viewer: growth stages, section cut
  campus.js             site renderer
  amoeba_sketch.js      courtyard growth → field → skin, cores, floors, audit
  museum_ui.js          step bar, captions, numbers
  xcmesh.js
  model_base/           site meshes
  model_court/          GA result (ga_sketch.json) and the structure maps:
                        distance to standing fabric, ground, roof, stair and plinth heights
```

## Data and methods

- **Site model:** exported from the studio Rhino model. Geocoding and the landmark layout come from OpenStreetMap. SRTM shows the ground is flat to within noise.
- **Sun:** NOAA solar position, March 21 (equinox).
- **Growth:** the GA output is precomputed (`ga_sketch.json`). The field, skin, floors and audit are recomputed in your browser every time a page loads.

Three.js r160 loads from jsDelivr. Everything else is in this repo.
