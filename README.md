# Neon Swan Studio

A browser-local prototype of the Neon Swan layered equipment workflow. Upload an animated humanoid GLB, load individual transparent pixels, map each image to a joint or a two-segment chain, preview the animation, and export a ZIP with transparent atlases, a common origin, frame timings and optional registered per-piece layers. No uploaded images or models are sent to a server.

This is an independent tool, not the Unknown Design game or its native production renderer. The demo is an original synthetic rig. The first implementation uses projected skeletal joints and piecewise 2D deformation; manually review hidden surfaces, source perspective, attachment masks, contact and occlusion. It does not generate missing movement clips or infer art from a worn reference. The worn reference is a preview overlay, not a baked sprite.

## Run locally

```sh
npm ci
npm run build
python3 -m http.server 8080 --directory dist
```

Open http://localhost:8080. Start with the built-in demo, or upload your own animated GLB, eight separate PNGs and optional worn reference. Map idle, walk, run, jump and attack to clips. Download the exported ZIP. Source art remains private on the device.

## Atlas format

`manifest.json` records frame width, height, origin, fps, named animation mappings, per-facing frame durations, cell rectangles, atlas paths and per-frame layer order. All independently equippable layers share the same frame rectangle. Right is the canonical camera angle; left is a horizontal mirror. Frame registration is consistent at the chosen cell size. `fit.json` saves joint mappings and fit settings, not source art.
