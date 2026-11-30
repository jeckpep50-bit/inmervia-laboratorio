# INMERVIA · Digestive system

English vocabulary and elementary digestive functions for fifth-grade learners.

Published entry: https://jeckpep50-bit.github.io/inmervia-laboratorio/digestive/

## Experience

- Ten source-based, independent anatomical structures and a hideable semitransparent head/torso shell.
- Explore: trigger selects; locally generated English pronunciation accompanies selection. Grip brings an organ into the controller's hand, preserving rotation tracking. Release leaves it available to inspect; Return selected or Reset body restores the source arrangement.
- Desktop: Inspect up close, pointer drag, three rotation axes and magnification.
- Practice: large written task in the page and a separate 3D panel in MR. No practice audio. Questions require selecting the model, not a name from the library. Hints, persistent feedback, explicit Next and a complete ten-organ round.
- Simulation: food moves continuously through approximate atlas centerlines, with chewing/fragmentation, esophageal contractions, stomach mixing, bile and pancreatic-juice flows, nutrient/water absorption and waste exit. Eight stages, pause/resume, replay, 0.5–2× speed, timeline seeking and an inside view. Motion, particle size, fluid connections and time are educational approximations. Food never travels through liver, gallbladder or pancreas.
- Every learning activity can be operated with a single left or right controller. The floating panel includes selection/library, three rotation axes, size, torso, separation, names, pronunciation, reset/placement, help and exit. Tasks have clickable Hint/Next controls inside MR. Simulation controls also exist inside MR. Trigger still operates the menu while grip holds an organ. A/X returns the selected organ; B/Y recalls the panel; thumbstick adjusts size and distance while held. A second controller is optional.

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

`tests/digestive.mjs` checks browser interactions, quiz, simulation motion/processes, pause/replay and restoration. `tests/digestive-xr.mjs` uses Meta IWER 2.8.0 and the Quest 2 profile to open complete immersive-ar sessions with exactly one connected right controller and then exactly one connected left controller. It sends gamepad inputs through WebXR and raycasts the rendered panel controls, tests holding while using the menu, tasks, simulation, visibility interruption and exit. IWER is a development-only dependency and is never loaded by the published experience. These checks do not claim physical Quest 2 validation; headset comfort, tracking and frame rate remain hardware checks.

`tools/trace_digestive.py` reproduces the approximate flow paths from BodyParts3D segment surfaces using numpy/scipy, trimesh, scikit-image skeletonization and networkx. Small joins connect adjacent atlas segments; they are illustrative. Derived `flow-paths.json` retains CC BY-SA 2.1 Japan.

No student data, accounts, remote speech API or analytics are used.
