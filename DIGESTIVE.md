# INMERVIA · Digestive system

English vocabulary and elementary digestive functions for fifth-grade learners.

Published entry: https://jeckpep50-bit.github.io/inmervia-laboratorio/digestive/

## Experience

- Ten source-based, independent anatomical structures and a hideable semitransparent head/torso shell.
- Explore: trigger selects; locally generated English pronunciation accompanies selection. Near grabs preserve the point of contact. Far grabs bring the organ smoothly to a point about 7 cm from the grip pose, retaining its orientation; movement and wrist rotation transfer directly. The thumbstick changes size without introducing a distance offset.
- Desktop: Inspect up close, pointer drag, three rotation axes and magnification.
- Assessment: explicit Start, ten questions with one immutable first answer each, Next/Finish, and a visible final grade out of ten plus percentage. Wrong answers can advance after feedback. Hints are allowed and counted in the result. Gripping alone never submits an answer; trigger can confirm the held organ. No assessment audio. The assessment state and score live in `assessment.js` and stay in memory only.
- Simulation: food moves continuously through approximate atlas centerlines, with chewing/fragmentation, esophageal contractions, stomach mixing, bile and pancreatic-juice flows, nutrient/water absorption and waste exit. Eight stages, pause/resume, replay, 0.5–2× speed, timeline seeking and an inside view. Motion, particle size, fluid connections and time are educational approximations. Food never travels through liver, gallbladder or pancreas.
- Every learning activity works with a single left or right controller. The MR panel has reduced exploration controls and no organ-library, explicit size or rotation buttons. Simulation has one cycling speed control and no torso/help buttons. Trigger still operates the menu while grip holds an organ. A/X returns the selected organ; B/Y recalls the panel. Desktop inspection retains its rotation and scale tools.
- Assembly: detached organs show their anatomical silhouettes. When an organ approaches its own location, the silhouette turns green and a release-to-fit message appears. Release smoothly aligns position, orientation and size. A counter shows how many organs are assembled. Reset/Assemble all is also available.
- Living exploration: small breathing-related shifts and slow tissue contractions run during Explore, including in the held organ. Mesh pivots remain fixed for exact tracking and fitting. These illustrative motions pause outside Explore and reset before simulation/assessment. Surface updates are capped at 30 Hz and original geometry is cached once.

## Source and reproducibility

BodyParts3D 4.0, © DBCLS, CC BY-SA 2.1 Japan. Derived model retains this licence. Source archive: `https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/partof_BP3D_4.0_obj_99.zip`.

Extract the archive below `SOURCE/bp3d/` and use:

```text
blender --background --factory-startup --python-exit-code 1 --python tools/build_digestive.py -- --source SOURCE
powershell -File tools/digestive_audio.ps1
npm run test:digestive
npm run test:digestive:xr
```

`docs/digestive/assets/anatomy.json` maps source file IDs, centers and dimensions. `assets/src/digestive.blend` is the editable geometry. `assets/review/digestive-geometry-qa.json` retains raw geometry findings and separate mouth-component checks. Separate tongue and gum surfaces and open crop/teaching-region borders are intentional. Organs' ground offsets preserve anatomical positions. The mouth is a teaching region; the anus is marked using the source rectum's terminal region. Source data is an atlas, not a validation of a particular person's anatomy.

## Validation limits

`tests/assessment.test.mjs` checks start/advance guards, first-answer locking and exact 0/10, 7/10 and 10/10 results. `tests/digestive.mjs` checks the browser assessment through all ten questions, close/near grabs, one-to-one transforms, fitting, living motion, simulation and restoration. `tests/digestive-xr.mjs` opens complete immersive-ar sessions through Meta IWER 2.8.0, first with one right controller and then one left controller. It sends real WebXR gamepad events to the panel and model, checks natural grab offsets, fitting by moving the controller and releasing, and completes all ten questions to a visible 7/10 grade. IWER is a development-only dependency, never shipped in the experience. Comfort, perceived grab feel, tracking and frame rate still require physical Quest 2 testing.

Assessment, manipulation and ambient motion are independent modules. Obsolete practice scoring, removed MR menu pages/actions and duplicated global CSS were removed. Bulk restoration refreshes the UI once. Canvas panels skip identical redraws.

`tools/trace_digestive.py` reproduces the approximate flow paths from BodyParts3D segment surfaces using numpy/scipy, trimesh, scikit-image skeletonization and networkx. Small joins connect adjacent atlas segments; they are illustrative. Derived `flow-paths.json` retains CC BY-SA 2.1 Japan.

No student data, accounts, remote speech API or analytics are used.
