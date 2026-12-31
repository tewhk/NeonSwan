# Neon Swan Studio

A browser-local prototype of the Neon Swan layered equipment workflow. Upload an animated humanoid GLB, a neutral worn reference and either a transparent 4×2 eight-piece sheet or eight separate PNGs. The tool splits and assigns the board, segments the actual worn pixels and registers independently movable parts to joint motion. Preview five motions and export transparent atlases, frame timing, a common origin and optional registered layers. No uploaded images or models are sent to a server.

This is an independent tool, not the Unknown Design game or its native production renderer. The demo is an original synthetic rig. Version 0.2 uses projected skeletal joints, source-worn segmentation and piecewise 2D deformation. Original visible colors are retained in the neutral registration; separate donors supply some hidden surfaces. The auto-fit is a candidate, not a production-quality scene reconstruction: inspect missing surfaces, limb seams, source perspective, mask boundaries, contact and occlusion. It does not generate missing movement clips or true hidden-view artwork. Both facings use a mirror. Worn reference supplies the moving outfit, not a static overlay.

## Run locally

```sh
npm ci
npm run build
python3 -m http.server 8080 --directory dist
```

Open http://localhost:8080. Start with the built-in demo or load your own animated GLB. Add the matching transparent worn image and 4×2 equipment board in this order: helmet, chest, near arm, far arm; near greave, far greave, near boot, far boot. The three inputs automatically trigger auto-fit once ready. Authored idle, walk, run, jump and attack clips are mapped by name, and extra authored companion JSON tracks can be imported. Review motions and use the advanced controls if needed. Download the exported ZIP. Source art remains private on the device.

## Atlas format

`manifest.json` records frame width, height, origin, fps, named animation mappings, per-facing frame durations, cell rectangles, atlas paths and per-frame layer order. All independently equippable layers share the same frame rectangle. Right is the canonical camera angle; left is a horizontal mirror. Frame registration is consistent at the chosen cell size. `fit.json` saves joint mappings and fit settings, not source art.
