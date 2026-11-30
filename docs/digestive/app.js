import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ORGANS, BY_ID, JOURNEY, makePractice, answerPractice, nextPractice } from './content.js';
import { DigestiveSimulation } from './simulation.js?v=1.1.0';
import { paintControls, paintTask } from './mr-ui.js?v=1.1.0';

const $ = (id) => document.getElementById(id);
const viewer = $('viewer');
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.setClearColor(0x000000, 0);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
viewer.append(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.025, 40);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 0.35;
controls.maxDistance = 4;
controls.maxPolarAngle = Math.PI * 0.86;
const pmrem = new THREE.PMREMGenerator(renderer),
  room = new RoomEnvironment();
const env = pmrem.fromScene(room, 0.04);
scene.environment = env.texture;
scene.environmentIntensity = 0.55;
room.dispose();
pmrem.dispose();
scene.add(new THREE.HemisphereLight(0xfff7ee, 0x93aab2, 0.75));
const key = new THREE.DirectionalLight(0xffeee1, 1.65);
key.position.set(-1, 2, 3);
scene.add(key);
const rim = new THREE.DirectionalLight(0xb2d4dc, 0.7);
rim.position.set(2, 1, -2);
scene.add(rim);
const actor = new THREE.Group();
actor.name = 'Digestive anatomy';
scene.add(actor);
const parts = new Map(),
  pickables = [],
  ghosts = new Map(),
  labels = new Map();
let torso,
  ready = false,
  selected = null,
  mode = 'explore',
  names = false,
  spread = false,
  inspecting = false;
let practice = makePractice(),
  feedback = '',
  hintShown = false,
  journeyIndex = 0,
  simulation = null,
  panelPage = 'tools',
  activeHand = 'right',
  xrNotice = '',
  hoveredButton = null;
let activeAudio = null,
  statusTimer = null,
  desktopDrag = null,
  mouseDown = null,
  hovered = null;
const holds = new Map(),
  controllers = [],
  grips = [];
const raycaster = new THREE.Raycaster(),
  pointer = new THREE.Vector2(),
  tempMatrix = new THREE.Matrix4();
const clock = new THREE.Clock();

const audio = new Map(ORGANS.map((o) => [o.id, new Audio(`assets/audio/${o.id}.mp3`)]));
for (const a of audio.values()) a.preload = 'none';
function silence() {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
  }
  activeAudio = null;
}
function pronounce() {
  if (mode !== 'explore' || !selected) return;
  silence();
  activeAudio = audio.get(selected);
  activeAudio.play().catch(() => toast('Audio is unavailable. You can still read the organ name.'));
}
function toast(message) {
  $('status').textContent = message;
  xrNotice = message;
  drawPanel();
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    $('status').textContent = '';
    xrNotice = '';
    drawPanel();
  }, 5000);
}
function configureDesktop() {
  actor.position.set(0, 0, 0);
  actor.quaternion.identity();
  actor.scale.setScalar(1);
  camera.position.set(0.28, mode === 'explore' ? 0.54 : 0.67, mode === 'explore' ? 1.85 : 2.15);
  controls.target.set(0, mode === 'explore' ? 0.45 : mode === 'journey' ? 0.5 : 0.62, 0);
  controls.update();
}
configureDesktop();
new ResizeObserver(() => {
  const r = viewer.getBoundingClientRect();
  if (r.width && r.height) {
    camera.aspect = r.width / r.height;
    camera.updateProjectionMatrix();
    renderer.setSize(r.width, r.height);
  }
}).observe(viewer);

function makeTextSprite(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f9fcf0';
  ctx.beginPath();
  ctx.roundRect(4, 4, 760, 120, 24);
  ctx.fill();
  ctx.strokeStyle = '#a3bfa6';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#1c4540';
  ctx.font = '600 45px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 384, 67);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthTest: false, depthWrite: false }),
  );
  sprite.scale.set(0.225, 0.0375, 1);
  sprite.renderOrder = 30;
  return sprite;
}
function tissueMaterial(o) {
  return new THREE.MeshStandardMaterial({
    color: o.color,
    roughness: o.id === 'liver' ? 0.33 : 0.46,
    metalness: 0,
    vertexColors: false,
    side: THREE.DoubleSide,
  });
}
async function load() {
  ready = false;
  $('load-state').hidden = false;
  $('retry-load').hidden = true;
  $('load-message').textContent = 'Preparing your anatomy lab…';
  try {
    const [gltf, flowPaths] = await Promise.all([
      new GLTFLoader().loadAsync('assets/digestive.glb'),
      fetch('assets/flow-paths.json?v=1.1.0').then((r) => {
        if (!r.ok) throw new Error('Flow paths could not load');
        return r.json();
      }),
    ]);
    actor.add(gltf.scene);
    gltf.scene.updateMatrixWorld(true);
    const nodes = [];
    gltf.scene.traverse((n) => {
      if (n.name.startsWith('organ__')) nodes.push(n);
      if (n.name === 'context__torso') torso = n;
    });
    for (const o of ORGANS) {
      const part =
        nodes.find(
          (n) => n.userData.organ_id === o.id || n.name === 'organ__' + o.id.replaceAll('-', ''),
        ) ||
        nodes.find(
          (n) =>
            n.name.replaceAll('_', '').replaceAll('-', '') === ('organ' + o.id).replaceAll('-', ''),
        );
      if (!part) throw new Error('Missing anatomy structure: ' + o.name);
      actor.attach(part);
      part.userData.id = o.id;
      const ghost = part.clone(true);
      part.traverse((n) => {
        if (n.isMesh) {
          n.material = tissueMaterial(o);
          n.userData.organRoot = part;
          pickables.push(n);
        }
      });
      part.userData.home = {
        position: part.position.clone(),
        quaternion: part.quaternion.clone(),
        scale: part.scale.clone(),
      };
      part.userData.radius =
        new THREE.Box3().setFromObject(part).getSize(new THREE.Vector3()).length() / 2;
      parts.set(o.id, part);
      ghost.traverse((n) => {
        if (n.isMesh) {
          n.material = new THREE.MeshBasicMaterial({
            color: 0x83a396,
            transparent: true,
            opacity: 0.1,
            wireframe: false,
            depthWrite: false,
          });
          n.userData.organRoot = null;
        }
      });
      ghost.visible = false;
      ghost.name = 'home_ghost_' + o.id;
      actor.add(ghost);
      ghosts.set(o.id, ghost);
      const label = makeTextSprite(o.name);
      label.visible = false;
      scene.add(label);
      labels.set(o.id, label);
    }
    if (!torso) throw new Error('Missing torso shell');
    torso.traverse((n) => {
      if (n.isMesh) {
        n.material = new THREE.MeshStandardMaterial({
          color: 0x77a8a0,
          transparent: true,
          opacity: 0.115,
          roughness: 0.55,
          metalness: 0,
          side: THREE.FrontSide,
          depthWrite: false,
        });
        n.renderOrder = 10;
      }
    });
    simulation = new DigestiveSimulation(actor, parts, flowPaths, updateJourney);
    ready = true;
    $('load-state').hidden = true;
    updateVisuals();
    drawPanel();
  } catch (error) {
    console.error(error);
    $('load-message').textContent =
      'We could not load the anatomy model. Check your connection and try again.';
    $('retry-load').hidden = false;
  }
}
$('retry-load').onclick = load;
for (const o of ORGANS) {
  const b = document.createElement('button');
  b.dataset.organ = o.id;
  b.innerHTML = `<span class="dot" style="background:${o.color}"></span>${o.name}`;
  b.onclick = () => {
    if (mode === 'practice') return;
    select(o.id);
  };
  $('organ-list').append(b);
}

function select(id, { sound = true, quiz = true } = {}) {
  if (!ready || !parts.has(id)) return;
  selected = id;
  const o = BY_ID[id];
  $('organ-kicker').textContent = o.kind.toUpperCase();
  $('organ-name').textContent = o.name;
  $('organ-function').textContent = o.function;
  $('organ-location').textContent = o.location;
  $('organ-dot').style.display = 'block';
  $('organ-dot').style.background = o.color;
  $('pronounce').disabled = mode !== 'explore';
  $('inspect').disabled = mode === 'journey';
  $('selection-label-text').textContent = o.name;
  document
    .querySelectorAll('[data-organ]')
    .forEach((b) => b.classList.toggle('active', b.dataset.organ === id));
  if (mode === 'practice' && quiz) {
    const answer = answerPractice(practice, id);
    if (answer !== null) {
      if (answer) {
        feedback = 'Correct! ' + o.function;
        toast('Correct! ' + o.name);
      } else feedback = 'Try again. Read the name and look for the organ.';
      updateChallenge();
    }
  }
  if (mode === 'explore' && sound) pronounce();
  updateVisuals();
  updateInspectUI();
  drawPanel();
}
function release(part) {
  for (const [index, held] of holds)
    if (held === part) {
      actor.attach(part);
      holds.delete(index);
    }
}
function releaseAll() {
  for (const p of [...holds.values()]) release(p);
  desktopDrag = null;
  controls.enabled = !renderer.xr.isPresenting;
}
function restore(id) {
  const p = parts.get(id);
  if (!p) return;
  release(p);
  actor.attach(p);
  p.position.copy(p.userData.home.position);
  p.quaternion.copy(p.userData.home.quaternion);
  p.scale.copy(p.userData.home.scale);
  ghosts.get(id).visible = false;
  if (id === selected) inspecting = false;
  updateVisuals();
  updateInspectUI();
  drawPanel();
}
function restoreAll() {
  releaseAll();
  for (const id of parts.keys()) restore(id);
  spread = false;
  $('spread').setAttribute('aria-pressed', 'false');
  $('spread').textContent = '↔ Separate organs';
}
function inspect() {
  if (!selected || !ready || mode === 'journey') return;
  const p = parts.get(selected);
  release(p);
  actor.attach(p);
  ghosts.get(selected).visible = true;
  inspecting = true;
  const view = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  const target = new THREE.Vector3(0, -0.13, -0.58)
    .applyQuaternion(view.getWorldQuaternion(new THREE.Quaternion()))
    .add(view.getWorldPosition(new THREE.Vector3()));
  p.position.copy(actor.worldToLocal(target));
  p.quaternion.copy(
    actor
      .getWorldQuaternion(new THREE.Quaternion())
      .invert()
      .multiply(view.getWorldQuaternion(new THREE.Quaternion())),
  );
  p.scale
    .copy(p.userData.home.scale)
    .multiplyScalar(Math.min(2.6, 0.25 / Math.max(0.04, p.userData.radius * 2)));
  updateInspectUI();
  drawPanel();
  toast(
    renderer.xr.isPresenting
      ? 'Hold grip to pick up. Use this controller to turn and move it.'
      : 'Drag to move. Use Tilt, Turn and Roll to rotate.',
  );
}
function updateInspectUI() {
  $('inspection-tools').hidden = !selected || !ghosts.get(selected)?.visible;
  if (selected) {
    const p = parts.get(selected);
    const scale = p.scale.x / p.userData.home.scale.x;
    $('organ-scale').value = scale;
    $('scale-value').textContent = scale.toFixed(1) + '×';
  }
}
function rotateSelected(axis) {
  if (!selected || mode === 'journey') return;
  const p = parts.get(selected);
  release(p);
  actor.attach(p);
  p.rotateOnAxis(
    new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0),
    Math.PI / 6,
  );
  ghosts.get(selected).visible = true;
  updateInspectUI();
}
function magnify(value) {
  if (!selected || mode === 'journey') return;
  const p = parts.get(selected);
  p.scale.copy(p.userData.home.scale).multiplyScalar(THREE.MathUtils.clamp(Number(value), 0.5, 3));
  ghosts.get(selected).visible = true;
  updateInspectUI();
  drawPanel();
}
function toggleSpread() {
  if (!ready || mode === 'journey') return;
  const next = !spread;
  restoreAll();
  spread = next;
  if (spread) {
    const positions = {
      mouth: [-0.31, 0.77, 0.11],
      esophagus: [0.27, 0.68, 0.13],
      stomach: [0.29, 0.43, 0.18],
      liver: [-0.28, 0.48, 0.13],
      gallbladder: [-0.37, 0.3, 0.2],
      pancreas: [0.32, 0.29, 0.22],
      'small-intestine': [0, 0.23, 0.28],
      'large-intestine': [0, 0.27, -0.04],
      rectum: [-0.24, 0.1, 0.24],
      anus: [0.24, 0.09, 0.23],
    };
    for (const [id, p] of parts) {
      p.position.fromArray(positions[id]);
      ghosts.get(id).visible = true;
    }
  }
  $('spread').setAttribute('aria-pressed', String(spread));
  $('spread').textContent = spread ? '↔ Assemble organs' : '↔ Separate organs';
  updateInspectUI();
  drawPanel();
}
function toggleTorso() {
  if (!torso) return;
  torso.visible = !torso.visible;
  $('torso').setAttribute('aria-pressed', String(torso.visible));
  $('torso').textContent = torso.visible ? '◉ Torso on' : '◌ Torso off';
  drawPanel();
}
function toggleNames() {
  if (mode === 'practice') {
    toast('Names stay hidden during practice.');
    return;
  }
  names = !names;
  $('labels').setAttribute('aria-pressed', String(names));
  $('labels').textContent = names ? 'Aa Names on' : 'Aa Names off';
  drawPanel();
}
function updateVisuals() {
  const stage = JOURNEY[journeyIndex];
  for (const [id, p] of parts) {
    p.traverse((n) => {
      if (n.isMesh) {
        const previousTransparent = n.material.transparent;
        const previousSide = n.material.side;
        const highlighted =
          mode === 'journey'
            ? stage.id === id || stage.helpers?.includes(id)
            : id === selected || id === hovered;
        n.material.emissive.set(highlighted ? 0x4f7743 : 0);
        n.material.emissiveIntensity = highlighted ? 0.19 : 0;
        if (mode === 'journey') {
          n.material.transparent = true;
          n.material.opacity = simulation?.inside
            ? highlighted
              ? 0.72
              : 0.25
            : highlighted
              ? 1
              : 0.28;
          n.material.depthWrite = !simulation?.inside && highlighted;
          n.material.forceSinglePass = true;
          n.material.side = THREE.FrontSide;
        } else {
          n.material.transparent = false;
          n.material.opacity = 1;
          n.material.depthWrite = true;
          n.material.side = THREE.DoubleSide;
        }
        if (previousTransparent !== n.material.transparent || previousSide !== n.material.side)
          n.material.needsUpdate = true;
      }
    });
  }
}
function setMode(next) {
  if (!['explore', 'practice', 'journey'].includes(next)) return;
  silence();
  simulation?.setActive(false);
  restoreAll();
  mode = next;
  panelPage = 'tools';
  document.body.dataset.mode = next;
  document.querySelectorAll('[data-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  });
  $('challenge').hidden = mode !== 'practice';
  $('journey').hidden = mode !== 'journey';
  $('selection-label').hidden = true;
  $('labels').disabled = mode === 'practice';
  $('spread').disabled = mode === 'journey';
  document.querySelectorAll('[data-organ]').forEach((b) => (b.disabled = mode === 'practice'));
  $('pronounce').disabled = mode !== 'explore' || !selected;
  if (mode === 'practice') {
    practice = makePractice();
    feedback = '';
    hintShown = false;
    names = false;
    $('labels').setAttribute('aria-pressed', 'false');
    $('labels').textContent = 'Aa Names off';
    updateChallenge();
  }
  if (mode === 'journey') {
    simulation?.setActive(true);
    simulation?.restart();
    updateJourney();
  }
  if (!renderer.xr.isPresenting) configureDesktop();
  $('stage-state').textContent =
    mode === 'practice'
      ? 'Read. Find. Select.'
      : mode === 'journey'
        ? 'Digestion in motion'
        : 'Explore in 3D';
  updateVisuals();
  drawPanel();
}
function updateChallenge() {
  const complete = practice.complete,
    o = BY_ID[practice.order[practice.index]];
  $('challenge').classList.toggle('correct', practice.solved || complete);
  $('challenge-count').textContent = complete
    ? '10 / 10 ORGANS FOUND'
    : `CHALLENGE ${String(practice.index + 1).padStart(2, '0')} / 10`;
  $('challenge-title').textContent = complete
    ? 'You know your organs!'
    : practice.solved
      ? '✓ ' + o.name
      : 'Find the ' + o.name.toLowerCase();
  $('challenge-message').textContent = complete
    ? 'Great exploring! Try a new round to keep practising.'
    : feedback || 'Point to the organ on the model and select it.';
  $('hint').disabled = complete || practice.solved;
  $('hint').textContent = hintShown ? 'Hint shown' : 'Show a hint';
  $('next-question').disabled = !practice.solved && !complete;
  $('next-question').textContent = complete
    ? 'Play again →'
    : practice.index === 9 && practice.solved
      ? 'Finish →'
      : 'Next challenge →';
  drawPanel();
}
function nextQuestion() {
  if (practice.complete) {
    practice = makePractice();
  } else if (!nextPractice(practice)) return;
  feedback = '';
  hintShown = false;
  selected = null;
  $('selection-label').hidden = true;
  updateVisuals();
  updateChallenge();
}
function hint() {
  if (practice.complete || practice.solved) return;
  hintShown = true;
  feedback = BY_ID[practice.order[practice.index]].hint;
  updateChallenge();
}
function updateJourney() {
  if (!simulation) return;
  const state = simulation.state;
  journeyIndex = state.stage;
  const step = JOURNEY[journeyIndex];
  $('journey-count').textContent = `THE FOOD JOURNEY · ${journeyIndex + 1} / ${JOURNEY.length}`;
  $('journey-name').textContent = step.title;
  $('journey-text').textContent = step.text;
  $('journey-back').disabled = journeyIndex === 0;
  $('journey-next').disabled = journeyIndex === JOURNEY.length - 1;
  $('journey-play').textContent = state.complete ? 'Replay' : state.running ? 'Pause' : 'Play';
  $('journey-progress').value = state.time;
  $('journey-progress').max = state.total;
  $('journey-speed').value = state.speed;
  $('journey-clock').textContent = `${Math.floor(state.time)} / ${state.total} s · ${state.speed}×`;
  $('inside-view').setAttribute('aria-pressed', String(state.inside));
  $('inside-view').textContent = state.inside ? 'Inside view on' : 'Inside view off';
  if (mode !== 'journey') return;
  if (selected !== step.id) select(step.id, { sound: false, quiz: false });
  updateVisuals();
  drawPanel();
}
function stepJourney(delta) {
  if (simulation) simulation.setStage(simulation.state.stage + delta);
}
function updateJourneyAnimation(dt) {
  if (mode === 'journey' && ready) simulation?.update(dt);
}

function pointerRay(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, (-(e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster;
}
function organHit(ray) {
  return ray
    .intersectObjects(pickables, false)
    .find((h) => h.object.visible && h.object.userData.organRoot?.visible);
}
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !ready || renderer.xr.isPresenting) return;
  mouseDown = { x: e.clientX, y: e.clientY, id: e.pointerId };
  const ray = pointerRay(e),
    hit = organHit(ray);
  if (hit) {
    const p = hit.object.userData.organRoot;
    if (ghosts.get(p.userData.id).visible && mode !== 'journey') {
      select(p.userData.id, { sound: false });
      release(p);
      actor.attach(p);
      controls.enabled = false;
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
        camera.getWorldDirection(new THREE.Vector3()),
        hit.point,
      );
      const point = p.getWorldPosition(new THREE.Vector3());
      desktopDrag = { part: p, plane, offset: point.sub(hit.point) };
      renderer.domElement.setPointerCapture(e.pointerId);
    }
  }
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!ready || renderer.xr.isPresenting) return;
  const ray = pointerRay(e);
  if (desktopDrag) {
    const point = ray.ray.intersectPlane(desktopDrag.plane, new THREE.Vector3());
    if (point) desktopDrag.part.position.copy(actor.worldToLocal(point.add(desktopDrag.offset)));
    return;
  }
  const hit = organHit(ray);
  const next = hit?.object.userData.organRoot.userData.id || null;
  if (hovered !== next) {
    hovered = next;
    renderer.domElement.style.cursor = next ? 'pointer' : 'grab';
    updateVisuals();
  }
});
function pointerUp(e) {
  if (!mouseDown) return;
  const moved = Math.hypot(e.clientX - mouseDown.x, e.clientY - mouseDown.y);
  if (!desktopDrag && moved < 6) {
    const hit = organHit(pointerRay(e));
    if (hit) select(hit.object.userData.organRoot.userData.id);
  }
  if (desktopDrag) {
    trySnap(desktopDrag.part);
    desktopDrag = null;
    controls.enabled = true;
    updateInspectUI();
  }
  mouseDown = null;
}
renderer.domElement.addEventListener('pointerup', pointerUp);
renderer.domElement.addEventListener('pointercancel', () => {
  desktopDrag = null;
  mouseDown = null;
  controls.enabled = !renderer.xr.isPresenting;
});
function trySnap(p) {
  const h = p.userData.home;
  if (
    p.position.distanceTo(h.position) < 0.065 &&
    p.quaternion.angleTo(h.quaternion) < 0.5 &&
    Math.abs(p.scale.x - h.scale.x) < 0.2
  ) {
    restore(p.userData.id);
    return true;
  }
  return false;
}

// The in-headset interface is rendered in 3D; it does not depend on DOM overlay support.
function canvasPanel(width, height, meters) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(meters, (meters * height) / width),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: false,
      side: THREE.DoubleSide,
      depthTest: false,
    }),
  );
  mesh.renderOrder = 50;
  mesh.visible = false;
  scene.add(mesh);
  return { canvas, texture, mesh, buttons: [], width, height };
}
const panel = canvasPanel(900, 1320, 0.58),
  taskPanel = canvasPanel(1200, 450, 1.05);
function drawPanel() {
  const state = simulation?.state;
  const chosen = selected ? BY_ID[selected] : null;
  let heading = chosen?.name || 'Choose an organ';
  let body =
    chosen?.function ||
    'Point and trigger to select. Hold grip to pick up, move and turn. Either controller works alone.';
  let buttons = [];
  const item = (id, label, enabled = true) => ({ id, label, enabled });
  if (panelPage === 'help') {
    heading = 'One controller. All controls.';
    body =
      'Trigger selects. Grip picks up and turns. Release to let go. Stick up/down changes size; left/right changes distance. A/X returns the organ. B/Y recalls the panel.';
    buttons = [
      item('tools', 'Back to controls'),
      item('library', 'Organ library', mode === 'explore'),
      item('help-more', 'More guidance'),
    ];
    if (xrNotice === 'help-more')
      body =
        'Practice: read the yellow task. Select the organ on the body. A hint helps you find it. Simulation: Play or pause, change speed, move between stages, and replay the full process.';
  } else if (panelPage === 'organs' && mode !== 'practice' && mode !== 'journey') {
    heading = 'Organ library';
    body = 'Select a name to find an organ, including those hidden behind others.';
    buttons = ORGANS.map((o) => item('organ:' + o.id, o.name));
    buttons.push(item('tools', 'Back to controls'), item('help', 'How to use'));
  } else if (mode === 'journey') {
    heading = JOURNEY[journeyIndex].title;
    body = `${state?.speed || 1}× speed · ${Math.floor(state?.time || 0)} / ${state?.total || 75} s. Yellow: food / nutrients. Green: bile. Blue: juices / water.`;
    buttons = [
      item(
        'pause',
        state?.complete
          ? 'Replay simulation'
          : state?.running
            ? 'Pause simulation'
            : 'Play simulation',
      ),
      item('restart', 'Restart simulation'),
      item('back-stage', 'Previous stage', journeyIndex > 0),
      item('next-stage', 'Next stage', journeyIndex < 7),
      item('slower', 'Slower', state?.speed > 0.5),
      item('faster', 'Faster', state?.speed < 2),
      item('inside', state?.inside ? 'Inside view on' : 'Inside view off'),
      item('torso', torso?.visible ? 'Hide torso' : 'Show torso'),
      item('names', names ? 'Hide names' : 'Show names'),
      item('help', 'How to use'),
      item('rewind', 'Back 5 seconds', state?.time > 0),
      item('forward', 'Forward 5 seconds', !state?.complete),
    ];
  } else {
    buttons = [
      item('inspect', 'Inspect up close', !!chosen),
      item('return', 'Return selected', !!chosen),
      item('smaller', 'Make smaller', !!chosen),
      item('larger', 'Make larger', !!chosen),
      item('tilt', 'Tilt organ', !!chosen),
      item('turn', 'Turn organ', !!chosen),
      item('roll', 'Roll organ', !!chosen),
      item('torso', torso?.visible ? 'Hide torso' : 'Show torso'),
      item('spread', spread ? 'Assemble organs' : 'Separate organs'),
    ];
    if (mode === 'practice')
      buttons.push(
        item('hint', 'Show a hint', !practice.solved && !practice.complete),
        item(
          'next',
          practice.complete ? 'Play again' : 'Next challenge',
          practice.solved || practice.complete,
        ),
        item('help', 'How to use'),
      );
    else
      buttons.push(
        item('names', names ? 'Hide names' : 'Show names'),
        item('hear', 'Hear the name', !!chosen),
        item('library', 'Organ library'),
      );
  }
  paintControls(panel, {
    mode,
    heading,
    body,
    buttons,
    notice: xrNotice === 'help-more' ? '' : xrNotice,
    hover: hoveredButton,
  });
  if (mode === 'practice')
    paintTask(taskPanel, {
      kicker: $('challenge-count').textContent,
      heading: $('challenge-title').textContent,
      body: $('challenge-message').textContent,
      solved: practice.solved || practice.complete,
      hover: hoveredButton,
      buttons: [
        item('hint', 'Show a hint', !practice.solved && !practice.complete),
        item(
          'next',
          practice.complete ? 'Play again' : 'Next challenge',
          practice.solved || practice.complete,
        ),
      ],
    });
  else
    paintTask(taskPanel, {
      kicker: `SIMULATION · ${state?.speed || 1}× · ${Math.floor(state?.time || 0)} / ${state?.total || 75} s`,
      heading: JOURNEY[journeyIndex].title,
      body: JOURNEY[journeyIndex].text,
      progress: (state?.time || 0) / (state?.total || 75),
      hover: hoveredButton,
      buttons: [
        item('pause', state?.complete ? 'Replay' : state?.running ? 'Pause' : 'Play'),
        item('restart', 'Restart simulation'),
      ],
    });
}
function resetBody() {
  restoreAll();
  if (renderer.xr.isPresenting) needsPlacement = true;
  else configureDesktop();
}
function dispatchMR(id) {
  if (['explore', 'practice', 'journey'].includes(id)) return setMode(id);
  if (id.startsWith('organ:')) {
    if (mode === 'explore') {
      select(id.slice(6));
      panelPage = 'tools';
    }
    drawPanel();
    return;
  }
  if (id === 'library') {
    if (mode === 'explore') panelPage = 'organs';
    drawPanel();
    return;
  }
  if (id === 'help' || id === 'tools') {
    panelPage = id;
    drawPanel();
    return;
  }
  const actions = {
    inspect,
    return: () => selected && restore(selected),
    smaller: () =>
      selected &&
      magnify(parts.get(selected).scale.x / parts.get(selected).userData.home.scale.x - 0.2),
    larger: () =>
      selected &&
      magnify(parts.get(selected).scale.x / parts.get(selected).userData.home.scale.x + 0.2),
    tilt: () => rotateSelected('x'),
    turn: () => rotateSelected('y'),
    roll: () => rotateSelected('z'),
    torso: toggleTorso,
    spread: toggleSpread,
    names: toggleNames,
    hear: pronounce,
    hint,
    next: nextQuestion,
    pause: () => simulation?.toggle(),
    restart: () => simulation?.restart(),
    'back-stage': () => stepJourney(-1),
    'next-stage': () => stepJourney(1),
    slower: () => simulation?.setSpeed(simulation.speed - 0.5),
    faster: () => simulation?.setSpeed(simulation.speed + 0.5),
    inside: () => simulation?.toggleInside(),
    rewind: () => simulation?.setTime(simulation.time - 5),
    forward: () => simulation?.setTime(simulation.time + 5),
    reset: resetBody,
    recenter: positionPanels,
    exit: () => renderer.xr.getSession()?.end(),
    'help-more': () => {
      xrNotice = 'help-more';
    },
  };
  actions[id]?.();
  drawPanel();
}
function positionPanels() {
  const view = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera,
    q = view.getWorldQuaternion(new THREE.Quaternion()),
    pos = view.getWorldPosition(new THREE.Vector3());
  panel.mesh.position.copy(
    new THREE.Vector3(activeHand === 'left' ? -0.67 : 0.67, -0.09, -1.18)
      .applyQuaternion(q)
      .add(pos),
  );
  panel.mesh.quaternion.copy(q);
  taskPanel.mesh.position.copy(new THREE.Vector3(0, 0.39, -1.5).applyQuaternion(q).add(pos));
  taskPanel.mesh.quaternion.copy(q);
}
function xrRay(controller) {
  controller.updateWorldMatrix(true, false);
  tempMatrix.identity().extractRotation(controller.matrixWorld);
  raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
  raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);
  raycaster.far = 5;
  return raycaster;
}
function uiHit(ray) {
  const hits = [];
  for (const target of [panel, taskPanel]) {
    if (!target.mesh.visible) continue;
    target.mesh.updateWorldMatrix(true, false);
    const hit = ray.intersectObject(target.mesh, false)[0];
    if (!hit) continue;
    const x = hit.uv.x * target.width,
      y = (1 - hit.uv.y) * target.height;
    const button = target.buttons.find(
      (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h,
    );
    hits.push({ hit, button, target });
  }
  return hits.sort((a, b) => a.hit.distance - b.hit.distance)[0] || null;
}
function panelClick(ray) {
  const result = uiHit(ray);
  if (!result) return false;
  if (result.button?.enabled) dispatchMR(result.button.id);
  return true;
}
function grab(index) {
  if (!ready || mode === 'journey' || holds.has(index)) return;
  if (uiHit(xrRay(controllers[index]))) return;
  const hit = organHit(xrRay(controllers[index]));
  if (!hit) return;
  const part = hit.object.userData.organRoot;
  release(part);
  select(part.userData.id, { sound: false });
  grips[index].attach(part);
  part.position.set(0, 0.015, -0.33);
  holds.set(index, part);
  ghosts.get(part.userData.id).visible = true;
  inspecting = true;
  updateInspectUI();
  drawPanel();
}
function drop(index) {
  const part = holds.get(index);
  if (!part) return;
  actor.attach(part);
  holds.delete(index);
  trySnap(part);
  updateInspectUI();
  drawPanel();
}
for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i),
    g = renderer.xr.getControllerGrip(i);
  controllers.push(c);
  grips.push(g);
  scene.add(c, g);
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
    new THREE.LineBasicMaterial({ color: 0x61d7c7, transparent: true, opacity: 0.8 }),
  );
  line.scale.z = 2;
  c.add(line);
  c.userData.laser = line;
  const cursor = new THREE.Mesh(
    new THREE.SphereGeometry(0.0045, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0x64dcc5, depthTest: false }),
  );
  cursor.renderOrder = 70;
  cursor.visible = false;
  scene.add(cursor);
  c.userData.cursor = cursor;
  const tip = new THREE.Mesh(
    new THREE.SphereGeometry(0.008, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xb5f4da }),
  );
  tip.position.z = -0.04;
  g.add(tip);
  c.addEventListener('selectstart', () => {
    const ray = xrRay(c);
    if (panelClick(ray)) return;
    if (holds.has(i)) return;
    const hit = organHit(ray);
    if (hit) select(hit.object.userData.organRoot.userData.id);
  });
  c.addEventListener('squeezestart', () => grab(i));
  c.addEventListener('squeezeend', () => drop(i));
  c.addEventListener('connected', (e) => {
    c.userData.source = e.data;
    if (e.data.handedness === 'left' || e.data.handedness === 'right')
      activeHand = e.data.handedness;
    if (renderer.xr.isPresenting) positionPanels();
  });
  c.addEventListener('disconnected', () => {
    drop(i);
    c.userData.source = null;
    c.userData.cursor.visible = false;
  });
}
async function enterMR() {
  if (!ready) {
    toast('Wait for the anatomy model to load.');
    return;
  }
  if (renderer.xr.isPresenting) {
    await renderer.xr.getSession().end();
    return;
  }
  if (!navigator.xr) {
    toast('Open this HTTPS link in Meta Quest Browser to enter mixed reality.');
    return;
  }
  try {
    const session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['local-floor'],
    });
    try {
      await renderer.xr.setSession(session);
    } catch (error) {
      await session.end().catch(() => {});
      throw error;
    }
  } catch (error) {
    console.error(error);
    toast(
      'Mixed reality could not start: ' +
        (error.message || error.name) +
        '. Open this page directly in Meta Quest Browser and allow access.',
    );
  }
}
let needsPlacement = false;
renderer.xr.addEventListener('sessionstart', () => {
  silence();
  restoreAll();
  controls.enabled = false;
  needsPlacement = true;
  panel.mesh.visible = true;
  taskPanel.mesh.visible = mode !== 'explore';
  $('enter-mr').textContent = 'Exit mixed reality';
  const session = renderer.xr.getSession();
  session.addEventListener('visibilitychange', () => {
    if (session.visibilityState === 'visible') return;
    silence();
    releaseAll();
    if (simulation) {
      simulation.running = false;
      updateJourney();
    }
  });
});
renderer.xr.addEventListener('sessionend', () => {
  silence();
  if (simulation) {
    simulation.running = false;
    updateJourney();
  }
  releaseAll();
  restoreAll();
  panel.mesh.visible = false;
  taskPanel.mesh.visible = false;
  controls.enabled = true;
  configureDesktop();
  $('enter-mr').textContent = 'Enter mixed reality ↗';
  for (const c of controllers) c.userData.cursor.visible = false;
});
function placeMR() {
  const view = renderer.xr.getCamera(),
    pos = view.getWorldPosition(new THREE.Vector3()),
    forward = new THREE.Vector3(0, 0, -1).applyQuaternion(
      view.getWorldQuaternion(new THREE.Quaternion()),
    );
  forward.y = 0;
  forward.normalize();
  actor.position.copy(pos).addScaledVector(forward, 1.35);
  actor.position.y = Math.max(0.35, pos.y - 0.87);
  actor.scale.setScalar(1.05);
  actor.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-forward.x, -forward.z));
  actor.updateMatrixWorld(true);
  positionPanels();
  needsPlacement = false;
  drawPanel();
}
function updateXR(dt) {
  if (needsPlacement) placeMR();
  taskPanel.mesh.visible = mode === 'practice' || mode === 'journey';
  // Keep the written task conspicuous above the model as the learner turns.
  if (taskPanel.mesh.visible) {
    const view = renderer.xr.getCamera(),
      q = view.getWorldQuaternion(new THREE.Quaternion()),
      pos = view.getWorldPosition(new THREE.Vector3()),
      target = new THREE.Vector3(0, 0.39, -1.5).applyQuaternion(q).add(pos);
    taskPanel.mesh.position.lerp(target, 1 - Math.exp(-dt * 4));
    taskPanel.mesh.quaternion.slerp(q, 1 - Math.exp(-dt * 4));
  }
  let hover = null;
  for (const c of controllers) {
    if (c.userData.source && c.visible) {
      const ui = uiHit(xrRay(c));
      c.userData.cursor.visible = !!ui;
      if (ui) {
        c.userData.cursor.position.copy(ui.hit.point);
        c.userData.laser.scale.z = ui.hit.distance;
        hover = ui.button?.enabled ? ui.button.id : null;
      } else c.userData.laser.scale.z = 2;
    } else c.userData.cursor.visible = false;
    const gamepad = c.userData.source?.gamepad;
    if (!gamepad) continue;
    const recenter = !!gamepad.buttons[5]?.pressed;
    if (recenter && !c.userData.recenter) positionPanels();
    c.userData.recenter = recenter;
    const returnPressed = !!gamepad.buttons[4]?.pressed;
    if (returnPressed && !c.userData.returnPressed && selected && mode !== 'journey')
      restore(selected);
    c.userData.returnPressed = returnPressed;
    const index = controllers.indexOf(c),
      held = holds.get(index);
    if (held) {
      const stick = gamepad.axes[3] || 0;
      if (Math.abs(stick) > 0.25) {
        const s = THREE.MathUtils.clamp(held.scale.x * (1 - stick * dt), 0.5, 3);
        held.scale.setScalar(s);
      }
      const distanceAxis = gamepad.axes[2] || 0;
      if (Math.abs(distanceAxis) > 0.25)
        held.position.z = THREE.MathUtils.clamp(
          held.position.z - distanceAxis * dt * 0.3,
          -0.8,
          -0.18,
        );
    }
  }
  if (hover !== hoveredButton) {
    hoveredButton = hover;
    drawPanel();
  }
}

$('enter-mr').onclick = enterMR;
$('pronounce').onclick = pronounce;
$('inspect').onclick = inspect;
$('return-organ').onclick = () => selected && restore(selected);
$('organ-scale').oninput = (e) => magnify(e.target.value);
document
  .querySelectorAll('[data-rotate]')
  .forEach((b) => (b.onclick = () => rotateSelected(b.dataset.rotate)));
document
  .querySelectorAll('[data-mode]')
  .forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
$('torso').onclick = toggleTorso;
$('labels').onclick = toggleNames;
$('spread').onclick = toggleSpread;
$('reset').onclick = resetBody;
$('hint').onclick = hint;
$('next-question').onclick = nextQuestion;
$('journey-back').onclick = () => stepJourney(-1);
$('journey-next').onclick = () => stepJourney(1);
$('journey-play').onclick = () => {
  simulation?.toggle();
};
$('journey-restart').onclick = () => simulation?.restart();
$('journey-progress').oninput = (e) => simulation?.setTime(e.target.value);
$('journey-speed').onchange = (e) => simulation?.setSpeed(Number(e.target.value));
$('inside-view').onclick = () => simulation?.toggleInside();
$('help').onclick = () => $('help-dialog').showModal();
$('close-help').onclick = $('help-done').onclick = () => $('help-dialog').close();
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !renderer.xr.isPresenting) {
    silence();
    releaseAll();
  }
});
viewer.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && selected) restore(selected);
  if (e.key.toLowerCase() === 'r' && selected) rotateSelected(e.shiftKey ? 'x' : 'y');
});

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (renderer.xr.isPresenting) updateXR(dt);
  else controls.update();
  updateJourneyAnimation(dt);
  for (const [id, label] of labels) {
    const part = parts.get(id);
    label.visible = ready && names && mode !== 'practice';
    if (label.visible) {
      const box = new THREE.Box3().setFromObject(part),
        p = box.getCenter(new THREE.Vector3());
      p.x += id === 'liver' || id === 'gallbladder' || id === 'esophagus' ? -0.21 : 0.21;
      p.z = box.max.z + 0.025;
      label.position.copy(p);
    }
  }
  const show = selected && mode === 'explore' && ready && !renderer.xr.isPresenting;
  if (show) {
    const p = parts.get(selected).getWorldPosition(new THREE.Vector3()).project(camera);
    $('selection-label').hidden = p.z > 1 || p.z < 0;
    $('selection-label').style.left = (p.x * 0.5 + 0.5) * viewer.clientWidth + 'px';
    $('selection-label').style.top = (-p.y * 0.5 + 0.5) * viewer.clientHeight - 20 + 'px';
  } else $('selection-label').hidden = true;
  renderer.render(scene, camera);
});
// Read-only state plus the same user actions support regression and XR input tests.
window.digestive = {
  get ready() {
    return ready;
  },
  get mode() {
    return mode;
  },
  get selected() {
    return selected;
  },
  get practice() {
    return practice;
  },
  get parts() {
    return parts;
  },
  get torso() {
    return torso;
  },
  get holds() {
    return holds;
  },
  get panel() {
    return panel;
  },
  get taskPanel() {
    return taskPanel;
  },
  get audio() {
    return audio;
  },
  get audioPlaying() {
    return !!activeAudio && !activeAudio.paused;
  },
  get journeyIndex() {
    return journeyIndex;
  },
  get simulation() {
    return simulation;
  },
  get panelPage() {
    return panelPage;
  },
  get activeHand() {
    return activeHand;
  },
  renderer,
  scene,
  camera,
  actor,
  controllers,
  grips,
  select,
  setMode,
  inspect,
  restore,
  restoreAll,
  toggleSpread,
  toggleNames,
  toggleTorso,
  nextQuestion,
  hint,
  grab,
  drop,
  rotateSelected,
  magnify,
  stepJourney,
};
drawPanel();
load();
