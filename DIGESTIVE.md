# INMERVIA · Digestive system

English vocabulary and elementary digestive functions for fifth-grade learners.

Published entry: https://jeckpep50-bit.github.io/inmervia-laboratorio/digestive/

Short direct journey entry: https://jeckpep50-bit.github.io/inmervia-laboratorio/digestive/3.0/

The short entry stays at its own URL and loads the shared lab assets through a relative base URL. It starts inside via `data-entry="inside"`. After changing the main HTML, run `npm run sync:digestive-entry` to regenerate the static entry. The older query-string links remain supported.

## Experience

- Ten source-based, independent anatomical structures and a hideable semitransparent head/torso shell.
- Explore: trigger selects; locally generated English pronunciation accompanies selection. Near grabs preserve the point of contact. Far grabs bring the organ smoothly to a point about 7 cm from the grip pose, retaining its orientation; movement and wrist rotation transfer directly. The thumbstick changes size without introducing a distance offset.
- Desktop: Inspect up close, pointer drag, three rotation axes and magnification.
- Simulation: food moves continuously through approximate atlas centerlines, with chewing/fragmentation, esophageal contractions, stomach mixing, bile and pancreatic-juice flows, nutrient/water absorption and waste exit. Eight stages, pause/resume, replay, 0.5–2× speed, timeline seeking and an inside view. Motion, particle size, fluid connections and time are educational approximations. Food never travels through liver, gallbladder or pancreas.
- Travel inside: a magnified first-person journey through Mouth → Esophagus → Stomach, entered from Simulation. The three original lumen environments have oral structures, folded mucosa, tissue motion, food fragments and gastric mixture. Each stop starts paused; Start moving advances in a straight line, stops at the end, and never changes head rotation. Next/Previous use a brief black transition. The final stop explains that digestion continues in the small intestine and links back to the full external process. This first journey ends in the stomach.
- Direct entry uses `?view=inside` and offers an `immersive-vr` session. Entry from an existing MR session retains `immersive-ar` but renders an opaque background and enclosing virtual tissue. Returning from that interior restores MR without another session request. Returning to the outside model from opaque VR ends the VR session; MR can then be entered from the browser. Capabilities are detected through `isSessionSupported`.
- Head, controllers, grips and menus share an unscaled tracking rig. Only the rig translates for travel; head orientation remains tracked. Menus remain at the same distance during travel. A/X pauses/resumes travel; B/Y recalls controls. Visibility changes pause travel. Desktop drag looks around; Space pauses and Escape returns to the model.
- Explore and Simulation work with a single left or right controller. The MR panel has reduced exploration controls and no organ-library, explicit size or rotation buttons. Simulation has one cycling speed control and no torso/help buttons. Trigger still operates the menu while grip holds an organ. A/X returns the selected organ; B/Y recalls the panel. Desktop inspection retains its rotation and scale tools.
- Assembly: detached organs show their anatomical silhouettes. When an organ approaches its own location, the silhouette turns green and a release-to-fit message appears. Release smoothly aligns position, orientation and size. A counter shows how many organs are assembled. Reset/Assemble all is also available.
- Living exploration: small breathing-related shifts and slow tissue contractions run during Explore, including in the held organ. Mesh pivots remain fixed for exact tracking and fitting. These illustrative motions pause outside Explore and reset before simulation. Surface updates are capped at 30 Hz and original geometry is cached once.

## Source and reproducibility

BodyParts3D 4.0, © DBCLS, CC BY-SA 2.1 Japan. Derived model retains this licence. Source archive: `https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/partof_BP3D_4.0_obj_99.zip`.

Extract the archive below `SOURCE/bp3d/` and use:

```text
blender --background --factory-startup --python-exit-code 1 --python tools/build_digestive.py -- --source SOURCE
powershell -File tools/digestive_audio.ps1
npm run test:digestive
npm run test:interior
npm run test:interior:entry
npm run test:digestive:xr
```

`docs/digestive/assets/anatomy.json` maps source file IDs, centers and dimensions. `assets/src/digestive.blend` is the editable geometry. `assets/review/digestive-geometry-qa.json` retains raw geometry findings and separate mouth-component checks. Separate tongue and gum surfaces and open crop/teaching-region borders are intentional. Organs' ground offsets preserve anatomical positions. The mouth is a teaching region; the anus is marked using the source rectum's terminal region. Source data is an atlas, not a validation of a particular person's anatomy.

## Validation limits

`tests/digestive.mjs` checks that only Explore and Simulation remain, with no practice UI or grading state, plus close/near grabs, one-to-one transforms, fitting, living motion, simulation and restoration. `tests/digestive-xr.mjs` opens immersive-ar sessions through Meta IWER 2.8.0, first with one right controller and then one left controller. It sends WebXR gamepad events to the panel and model, checks close grab offsets, fitting by moving the controller and releasing, the two remaining mode tabs and simulation controls. IWER is a development-only dependency, never shipped in the experience. Comfort, perceived grab feel, tracking and frame rate still require physical Quest 2 testing.

`tests/interior.mjs` covers interior entry, pause, straight translation and independent look, three environments, finite positions/inward normals, chapter transitions, completion/restart, rendering budget, mobile layout, shader errors and outside restoration. XR tests also drive the interior from an AR session, then enter opaque VR directly, using each single controller. They check tracked origin, head rotation, menu reach, A/X, chapter controls and clean exit. Emulation cannot establish real headset comfort or frame rate.

`tests/interior-entry.mjs` independently starts VR from fresh pages with stereo, native Quest 2 IPD, nonzero initial head positions/yaw and seated/standing heights. Its known fixture head is within 3.2 cm of the food viewpoint (the left-eye origin offset), with tracking scale unchanged at one metre per metre.

`interior-journey.js` builds the original interior geometry and tissue textures at runtime. The stomach is an enclosed asymmetric cavity with rugae; the esophagus is a folded tube; oral crowns and gums frame the tongue and soft palate. Dimensions, lumen distension, lighting, particles, movements and travel timing are enlarged/simplified for learning, not clinical reconstructions. Texture data is deterministic and shared. Only one environment renders at a time; food and bubbles are instanced, tissue deformation runs in vertex shaders, and progress panels update at most three times per second plus user actions. No external model download or paid generation service is needed for these interiors.

Manipulation and ambient motion are independent modules. The practice/evaluation activity, grading module, question data, menus, handlers, styles and dedicated tests have been removed. Bulk restoration refreshes the UI once. Canvas panels skip identical redraws.

`tools/trace_digestive.py` reproduces the approximate flow paths from BodyParts3D segment surfaces using numpy/scipy, trimesh, scikit-image skeletonization and networkx. Small joins connect adjacent atlas segments; they are illustrative. Derived `flow-paths.json` retains CC BY-SA 2.1 Japan.

No student data, accounts, remote speech API or analytics are used.
