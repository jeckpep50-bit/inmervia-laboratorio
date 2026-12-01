import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ORGANS, BY_ID, JOURNEY } from './content.js';
import { Manipulation, SPREAD_POSITIONS } from './manipulation.js?v=1.3.0';
import { OrganMotion } from './organ-motion.js?v=1.3.0';
import { DigestiveSimulation } from './simulation.js?v=1.3.0';
import { paintControls, paintTask } from './mr-ui.js?v=1.3.0';
import { InteriorJourney, INSIDE_STOPS } from './interior-journey.js?v=1.4.0';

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
const camera = new THREE.PerspectiveCamera(35, 1, 0.025, 60);
const xrRig = new THREE.Group();
xrRig.name = 'Tracked viewer rig';
scene.add(xrRig);
xrRig.add(camera);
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
  names = false;
let journeyIndex = 0,
  simulation = null,
  manipulation = null,
  motion = null,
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
let interior = null,
  xrOrigin = null,
  lookDrag = null,
  lookYaw = 0,
  lookPitch = 0;
let placementDelay = 0;
const externalLights = scene.children.filter((child) => child.isLight);
const fadeMesh = new THREE.Mesh(
  new THREE.SphereGeometry(0.18, 16, 12),
  new THREE.MeshBasicMaterial({
    color: 0x000000,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
  }),
);
fadeMesh.name = 'Comfort transition';
fadeMesh.renderOrder = 1000;
fadeMesh.visible = false;
camera.add(fadeMesh);
function updateXRLabel() {
  $('enter-mr').textContent = renderer.xr.isPresenting
    ? 'Exit immersive view'
    : interior?.active
      ? 'Enter immersive journey ↗'
      : 'Enter mixed reality ↗';
}
function openInterior() {
  if (!ready || interior?.active) return;
  if (mode !== 'journey') setMode('journey');
  if (!interior) {
    interior = new InteriorJourney(updateInteriorUI);
    scene.add(interior.group);
  }
  silence();
  releaseAll();
  motion?.reset();
  simulation.running = false;
  simulation.setActive(false);
  actor.visible = false;
  scene.environment = null;
  scene.background = new THREE.Color(0x190d0b);
  scene.fog = new THREE.FogExp2(0x190d0b, 0.046);
  externalLights.forEach((light) => (light.visible = false));
  controls.enabled = false;
  lookYaw = lookPitch = 0;
  document.body.dataset.view = 'interior';
  $('journey').hidden = true;
  $('interior-hud').hidden = false;
  camera.fov = 68;
  camera.updateProjectionMatrix();
  interior.open();
  fadeMesh.visible = true;
  fadeMesh.material.opacity = 1;
  if (renderer.xr.isPresenting) beginInteriorXR();
  else {
    camera.position.copy(interior.position);
    camera.rotation.set(0, 0, 0);
  }
  updateXRLabel();
  updateInteriorUI();
}
function beginInteriorXR() {
  // The tracked pose remains in metres. Translate its parent, never the XR eyes.
  const head = viewerPose();
  positionPanels(head);
  xrOrigin = xrRig.worldToLocal(head.position.clone());
  const yaw = new THREE.Euler().setFromQuaternion(head.quaternion, 'YXZ').y;
  xrRig.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
  moveInteriorRig();
}
function moveInteriorRig() {
  if (!xrOrigin) return;
  const origin = xrOrigin.clone().applyQuaternion(xrRig.quaternion);
  xrRig.position.copy(interior.position).sub(origin);
  xrRig.updateMatrixWorld(true);
}
function closeInterior() {
  if (!interior?.active) return;
  interior.close();
  xrOrigin = null;
  lookDrag = null;
  xrRig.position.set(0, 0, 0);
  xrRig.quaternion.identity();
  xrRig.updateMatrixWorld(true);
  fadeMesh.visible = false;
  fadeMesh.material.opacity = 0;
  actor.visible = true;
  scene.environment = env.texture;
  scene.background = null;
  scene.fog = null;
  externalLights.forEach((light) => (light.visible = true));
  document.body.dataset.view = 'external';
  $('interior-hud').hidden = true;
  $('journey').hidden = mode !== 'journey';
  camera.fov = 35;
  camera.updateProjectionMatrix();
  simulation?.setActive(mode === 'journey');
  if (renderer.xr.isPresenting) {
    if (renderer.xr.getSession().environmentBlendMode === 'opaque') {
      renderer.xr
        .getSession()
        .end()
        .catch(() => toast('Use the headset menu to leave immersive view.'));
    } else {
      needsPlacement = true;
      placementDelay = 1;
    }
  } else {
    configureDesktop();
    controls.enabled = true;
  }
  updateXRLabel();
  updateAssemblyUI();
  drawPanel();
}
function updateInteriorUI() {
  if (!interior?.active) return;
  const s = interior.state;
  $('interior-kicker').textContent = s.finished ? 'JOURNEY COMPLETE' : 'YOU ARE THE FOOD';
  $('interior-name').textContent = s.finished ? 'The journey is complete.' : s.name;
  $('interior-verb').textContent = s.finished ? 'Nutrients in. Waste out.' : s.verb;
  $('interior-text').textContent = s.finished
    ? 'Your body has taken in nutrients and water. The remaining waste has left through the anus. You have completed the digestive journey.'
    : s.text;
  $('interior-look').textContent = s.look;
  $('interior-process').textContent = s.process;
  $('interior-process').hidden = !s.process;
  $('interior-progress').value = s.progress;
  $('interior-play').textContent = s.finished
    ? 'Restart journey'
    : s.running
      ? 'Pause travel'
      : s.progress === 1
        ? 'Replay this stop'
        : 'Start moving';
  $('interior-play').disabled = s.transitioning;
  $('interior-back').disabled = !s.canBack;
  $('interior-next').disabled = !s.canNext;
  $('interior-next').textContent = s.next;
  $('interior-step').textContent = `${s.index + 1} / ${s.total}`;
  document.querySelectorAll('[data-stop]').forEach((button) => {
    button.classList.toggle('active', Number(button.dataset.stop) === s.index);
    button.setAttribute('aria-pressed', String(Number(button.dataset.stop) === s.index));
    button.disabled = s.transitioning;
  });
  const nav = $('interior-stops');
  if (nav.dataset.active !== String(s.index)) {
    nav.dataset.active = s.index;
    const button = nav.querySelector(`[data-stop="${s.index}"]`);
    const left =
      nav.scrollLeft +
      button.getBoundingClientRect().left -
      nav.getBoundingClientRect().left -
      nav.clientWidth / 2 +
      button.clientWidth / 2;
    nav.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }
  drawPanel();
}
function interiorNext() {
  if (interior?.finished) closeInterior();
  else interior?.next();
}
function updateInterior(dt) {
  if (!interior?.active) return;
  interior.update(dt);
  fadeMesh.visible = interior.fade > 0;
  fadeMesh.material.opacity = interior.fade;
  if (renderer.xr.isPresenting) moveInteriorRig();
  else camera.position.copy(interior.position);
}

function configureDesktop() {
  actor.position.set(0, 0, 0);
  actor.quaternion.identity();
  actor.scale.setScalar(1);
  camera.position.set(0.28, mode === 'explore' ? 0.54 : 0.67, mode === 'explore' ? 1.85 : 2.15);
  controls.target.set(0, mode === 'explore' ? 0.45 : 0.5, 0);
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
      fetch('assets/flow-paths.json?v=1.3.0').then((r) => {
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
      part.userData.assembled = true;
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
    motion = new OrganMotion(parts);
    manipulation = new Manipulation(
      actor,
      ghosts,
      holds,
      (id, index) => {
        toast(`${BY_ID[id].name} fitted into place.`);
        updateAssemblyUI();
        pulseController(index);
      },
      (id, index) => {
        toast(`Release to fit ${BY_ID[id].name} into its outline.`);
        pulseController(index);
      },
    );
    ready = true;
    $('enter-inside').disabled = false;
    $('load-state').hidden = true;
    updateVisuals();
    updateAssemblyUI();
    drawPanel();
    if (
      document.body.dataset.entry === 'inside' ||
      new URLSearchParams(location.search).get('view') === 'inside'
    )
      openInterior();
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
  b.onclick = () => select(o.id);
  $('organ-list').append(b);
}

function select(id, { sound = true, render = true } = {}) {
  if (!ready || interior?.active || !parts.has(id)) return;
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
  if (mode === 'explore' && sound) pronounce();
  updateVisuals();
  updateInspectUI();
  updateAssemblyUI();
  if (render) drawPanel();
}
function release(part) {
  manipulation?.release(part);
}
function releaseAll() {
  for (const part of [...holds.values()]) release(part);
  desktopDrag = null;
  controls.enabled = !renderer.xr.isPresenting && !interior?.active;
}
function hasDetachedParts() {
  return [...parts.values()].some((part) => !part.userData.assembled);
}
function updateAssemblyUI() {
  const assembled = [...parts.values()].filter((part) => part.userData.assembled).length;
  $('assembly-status').hidden = !ready || mode === 'journey';
  $('assembly-status').textContent = `${assembled} / ${parts.size} organs in place`;
  $('assembly-help').hidden = !ready || mode === 'journey' || !hasDetachedParts();
  $('spread').setAttribute('aria-pressed', String(hasDetachedParts()));
  $('spread').textContent = hasDetachedParts() ? 'Assemble all organs' : 'Separate organs';
}
function refreshManipulationUI() {
  updateVisuals();
  updateInspectUI();
  updateAssemblyUI();
  drawPanel();
}
function restore(id, { refresh = true } = {}) {
  const part = parts.get(id);
  if (!part) return;
  manipulation.resetPart(part);
  if (refresh) refreshManipulationUI();
}
function restoreAll({ refresh = true } = {}) {
  releaseAll();
  for (const part of parts.values()) manipulation?.resetPart(part);
  if (refresh) refreshManipulationUI();
}

function inspect() {
  if (!selected || !ready || mode === 'journey') return;
  const p = parts.get(selected);
  release(p);
  actor.attach(p);
  ghosts.get(selected).visible = true;
  p.userData.assembled = false;
  const view = viewerPose();
  const target = new THREE.Vector3(0, -0.13, -0.58)
    .applyQuaternion(view.quaternion)
    .add(view.position);
  p.position.copy(actor.worldToLocal(target));
  p.quaternion.copy(
    actor.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(view.quaternion),
  );
  p.scale
    .copy(p.userData.home.scale)
    .multiplyScalar(Math.min(2.6, 0.25 / Math.max(0.04, p.userData.radius * 2)));
  refreshManipulationUI();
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
  p.userData.assembled = false;
  refreshManipulationUI();
}
function magnify(value) {
  if (!selected || mode === 'journey') return;
  const p = parts.get(selected);
  p.scale.copy(p.userData.home.scale).multiplyScalar(THREE.MathUtils.clamp(Number(value), 0.5, 3));
  ghosts.get(selected).visible = true;
  p.userData.assembled = false;
  refreshManipulationUI();
}
function toggleSpread() {
  if (!ready || mode === 'journey') return;
  if (hasDetachedParts()) {
    restoreAll();
    return;
  }
  releaseAll();
  for (const [id, part] of parts) {
    manipulation.resetPart(part);
    part.position.fromArray(SPREAD_POSITIONS[id]);
    part.userData.assembled = false;
    ghosts.get(id).visible = true;
  }
  refreshManipulationUI();
}

function toggleTorso() {
  if (!torso) return;
  torso.visible = !torso.visible;
  $('torso').setAttribute('aria-pressed', String(torso.visible));
  $('torso').textContent = torso.visible ? '◉ Torso on' : '◌ Torso off';
  drawPanel();
}
function toggleNames() {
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
  if (interior?.active) closeInterior();
  if (!['explore', 'journey'].includes(next) || next === mode) return;
  silence();
  motion?.reset();
  simulation?.setActive(false);
  restoreAll({ refresh: false });
  mode = next;
  document.body.dataset.mode = next;
  document.querySelectorAll('[data-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  });
  $('journey').hidden = mode !== 'journey';
  $('selection-label').hidden = true;
  $('spread').disabled = mode === 'journey';
  $('pronounce').disabled = mode !== 'explore' || !selected;
  $('inspect').disabled = mode === 'journey' || !selected;
  if (mode === 'journey') {
    simulation?.setActive(true);
    simulation?.restart();
    updateJourney();
  } else if (selected) select(selected, { sound: false, render: false });
  if (!renderer.xr.isPresenting) configureDesktop();
  $('stage-state').textContent = mode === 'journey' ? 'Digestion in motion' : 'Explore in 3D';
  updateVisuals();
  updateAssemblyUI();
  updateInspectUI();
  drawPanel();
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
  $('inside-view').textContent = state.inside
    ? 'See through organs: on'
    : 'See through organs: off';
  if (mode !== 'journey') return;
  if (selected !== step.id) select(step.id, { sound: false, render: false });
  updateVisuals();
  drawPanel();
}
function stepJourney(delta) {
  if (simulation) simulation.setStage(simulation.state.stage + delta);
}
function updateJourneyAnimation(dt) {
  if (mode === 'journey' && ready && !interior?.active) simulation?.update(dt);
}

function pointerRay(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, (-(e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster;
}
function organHit(ray) {
  if (interior?.active) return null;
  return ray
    .intersectObjects(pickables, false)
    .find((h) => h.object.visible && h.object.userData.organRoot?.visible);
}
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !ready || renderer.xr.isPresenting) return;
  if (interior?.active) {
    lookDrag = { x: e.clientX, y: e.clientY, yaw: lookYaw, pitch: lookPitch };
    renderer.domElement.setPointerCapture(e.pointerId);
    return;
  }
  mouseDown = { x: e.clientX, y: e.clientY, id: e.pointerId };
  const ray = pointerRay(e),
    hit = organHit(ray);
  if (hit) {
    const p = hit.object.userData.organRoot;
    if (ghosts.get(p.userData.id).visible && mode !== 'journey') {
      select(p.userData.id, { sound: false });
      release(p);
      p.userData.assembled = false;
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
  if (interior?.active) {
    if (lookDrag) {
      lookYaw = lookDrag.yaw - (e.clientX - lookDrag.x) * 0.0035;
      lookPitch = THREE.MathUtils.clamp(
        lookDrag.pitch - (e.clientY - lookDrag.y) * 0.0035,
        -1.1,
        1.1,
      );
      camera.quaternion.setFromEuler(new THREE.Euler(lookPitch, lookYaw, 0, 'YXZ'));
    }
    return;
  }
  const ray = pointerRay(e);
  if (desktopDrag) {
    const point = ray.ray.intersectPlane(desktopDrag.plane, new THREE.Vector3());
    if (point) desktopDrag.part.position.copy(actor.worldToLocal(point.add(desktopDrag.offset)));
    manipulation.guide(
      desktopDrag.part,
      manipulation.fitDistance(desktopDrag.part) <= manipulation.fitRange(desktopDrag.part),
    );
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
  if (interior?.active) {
    lookDrag = null;
    return;
  }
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
    refreshManipulationUI();
  }
  mouseDown = null;
}
renderer.domElement.addEventListener('pointerup', pointerUp);
renderer.domElement.addEventListener('pointercancel', () => {
  lookDrag = null;
  desktopDrag = null;
  mouseDown = null;
  controls.enabled = !renderer.xr.isPresenting && !interior?.active;
});
function trySnap(part, index = null) {
  return manipulation.trySnap(part, index);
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
  xrRig.add(mesh);
  return { canvas, texture, mesh, buttons: [], width, height };
}
const panel = canvasPanel(900, 1320, 0.58),
  taskPanel = canvasPanel(1200, 450, 1.05);
function drawPanel() {
  const state = simulation?.state;
  const chosen = selected ? BY_ID[selected] : null;
  const item = (id, label, enabled = true) => ({ id, label, enabled });
  let heading = chosen?.name || 'Choose an organ';
  let body =
    chosen?.function ||
    'Point and trigger to select. Hold grip to bring an organ to your hand, move it and turn your wrist.';
  let buttons;
  if (interior?.active) {
    const stop = interior.state;
    heading = stop.finished ? 'Journey complete' : stop.name + ' · ' + stop.verb;
    body = stop.finished
      ? 'Nutrients and water have entered your body. Waste has left through the anus. The digestive journey is complete.'
      : stop.text + (stop.process ? ' ' + stop.process : '');
    buttons = [
      item(
        'travel-play',
        stop.finished ? 'Restart journey' : stop.running ? 'Pause travel' : 'Start moving',
        !stop.transitioning,
      ),
      item('travel-next', stop.next, stop.canNext),
      item('travel-back', 'Previous stop', stop.canBack),
      item('travel-restart', 'Restart journey', !stop.transitioning),
      item('travel-exit', 'Back to outside view'),
    ];
    paintTask(taskPanel, {
      kicker: stop.finished
        ? 'JOURNEY COMPLETE'
        : `YOU ARE THE FOOD · ${stop.index + 1} / ${stop.total}`,
      heading: stop.finished ? 'The journey is complete.' : stop.name,
      body,
      progress: stop.progress,
      hover: hoveredButton,
      buttons: buttons.slice(0, 2),
    });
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
      item('speed', `Speed: ${state?.speed || 1}×`),
      item('inside', state?.inside ? 'See through organs: on' : 'See through organs: off'),
      item('travel-enter', 'Travel inside →'),
      item('names', names ? 'Hide names' : 'Show names'),
      item('rewind', 'Back 5 seconds', (state?.time || 0) > 0),
      item('forward', 'Forward 5 seconds', !state?.complete),
    ];
    paintTask(taskPanel, {
      kicker: `SIMULATION · ${state?.speed || 1}× · ${Math.floor(state?.time || 0)} / ${state?.total || 75} s`,
      heading,
      body: JOURNEY[journeyIndex].text,
      progress: (state?.time || 0) / (state?.total || 75),
      hover: hoveredButton,
      buttons: [
        item('pause', state?.complete ? 'Replay' : state?.running ? 'Pause' : 'Play'),
        item('restart', 'Restart simulation'),
      ],
    });
  } else {
    buttons = [
      item('inspect', 'Inspect up close', !!chosen),
      item('return', 'Return selected', !!chosen),
      item('torso', torso?.visible ? 'Hide torso' : 'Show torso'),
      item('spread', hasDetachedParts() ? 'Assemble all organs' : 'Separate organs'),
      item('names', names ? 'Hide names' : 'Show names'),
      item('hear', 'Hear the name', !!chosen),
    ];
  }
  paintControls(panel, {
    interior: !!interior?.active,
    mode,
    heading,
    body,
    buttons,
    notice:
      xrNotice ||
      (interior?.active ? 'Trigger: choose · A/X: pause travel · B/Y: recall controls' : ''),
    hover: hoveredButton,
  });
}
function resetBody() {
  if (interior?.active) {
    interior.restart();
    return;
  }
  restoreAll();
  if (renderer.xr.isPresenting) needsPlacement = true;
  else configureDesktop();
}
const MR_ACTIONS = {
  'travel-enter': openInterior,
  'travel-play': () => interior?.toggle(),
  'travel-next': interiorNext,
  'travel-back': () => interior?.previous(),
  'travel-restart': () => interior?.restart(),
  'travel-exit': closeInterior,
  inspect,
  return: () => selected && restore(selected),
  torso: toggleTorso,
  spread: toggleSpread,
  names: toggleNames,
  hear: pronounce,
  pause: () => simulation?.toggle(),
  restart: () => simulation?.restart(),
  'back-stage': () => stepJourney(-1),
  'next-stage': () => stepJourney(1),
  speed: () => {
    if (simulation) {
      const speeds = [0.5, 1, 1.5, 2];
      simulation.setSpeed(speeds[(speeds.indexOf(simulation.speed) + 1) % speeds.length]);
    }
  },
  inside: () => simulation?.toggleInside(),
  rewind: () => simulation?.setTime(simulation.time - 5),
  forward: () => simulation?.setTime(simulation.time + 5),
  reset: resetBody,
  recenter: positionPanels,
  exit: () => renderer.xr.getSession()?.end(),
};
function dispatchMR(id) {
  if (['explore', 'journey'].includes(id)) setMode(id);
  else MR_ACTIONS[id]?.();
  drawPanel();
}

function viewerPose() {
  if (renderer.xr.isPresenting) {
    try {
      const frame = renderer.xr.getFrame(),
        reference = renderer.xr.getReferenceSpace();
      const pose = frame && reference ? frame.getViewerPose(reference) : null;
      if (pose) {
        const p = pose.transform.position,
          q = pose.transform.orientation;
        return {
          position: xrRig.localToWorld(new THREE.Vector3(p.x, p.y, p.z)),
          quaternion: xrRig
            .getWorldQuaternion(new THREE.Quaternion())
            .multiply(new THREE.Quaternion(q.x, q.y, q.z, q.w)),
        };
      }
    } catch {
      // Input can arrive between XR frames; retain the last rendered pose then.
    }
  }
  return {
    position: camera.getWorldPosition(new THREE.Vector3()),
    quaternion: camera.getWorldQuaternion(new THREE.Quaternion()),
  };
}
function positionPanels(view = viewerPose()) {
  const q = view.quaternion,
    pos = view.position,
    localQ = xrRig.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q);
  panel.mesh.position.copy(
    xrRig.worldToLocal(
      new THREE.Vector3(activeHand === 'left' ? -0.67 : 0.67, -0.09, -1.18)
        .applyQuaternion(q)
        .add(pos),
    ),
  );
  panel.mesh.quaternion.copy(localQ);
  taskPanel.mesh.position.copy(
    xrRig.worldToLocal(new THREE.Vector3(0, 0.39, -1.5).applyQuaternion(q).add(pos)),
  );
  taskPanel.mesh.quaternion.copy(localQ);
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
  select(part.userData.id, { sound: false });
  manipulation.pickup(
    part,
    grips[index],
    index,
    hit.point,
    controllers[index].userData.source?.handedness,
  );
  pulseController(index);
  refreshManipulationUI();
}
function drop(index) {
  const part = holds.get(index);
  if (!part) return;
  manipulation.release(part);
  trySnap(part, index);
  refreshManipulationUI();
}
function pulseController(index) {
  const actuator = controllers[index]?.userData.source?.gamepad?.hapticActuators?.[0];
  if (actuator?.pulse) Promise.resolve(actuator.pulse(0.3, 50)).catch(() => {});
}
for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i),
    g = renderer.xr.getControllerGrip(i);
  controllers.push(c);
  grips.push(g);
  xrRig.add(c, g);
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
    const sessionMode = interior?.active ? 'immersive-vr' : 'immersive-ar';
    if (!(await navigator.xr.isSessionSupported(sessionMode))) {
      toast(
        'This browser does not support this immersive view. Open it directly in Meta Quest Browser.',
      );
      return;
    }
    const session = await navigator.xr.requestSession(sessionMode, {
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
  updateXRLabel();
  const session = renderer.xr.getSession();
  session.addEventListener('visibilitychange', () => {
    if (session.visibilityState === 'visible') return;
    silence();
    releaseAll();
    if (interior?.active) {
      interior.running = false;
      updateInteriorUI();
    }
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
  xrOrigin = null;
  xrRig.position.set(0, 0, 0);
  xrRig.quaternion.identity();
  if (interior?.active) {
    interior.running = false;
    controls.enabled = false;
    camera.position.copy(interior.position);
    camera.rotation.set(0, 0, 0);
    camera.fov = 68;
    camera.updateProjectionMatrix();
    updateInteriorUI();
  } else {
    controls.enabled = true;
    configureDesktop();
  }
  updateXRLabel();
  for (const c of controllers) c.userData.cursor.visible = false;
});
function placeMR() {
  if (interior?.active) {
    if (!xrOrigin) beginInteriorXR();
    needsPlacement = false;
    drawPanel();
    return;
  }
  const view = viewerPose(),
    pos = view.position,
    forward = new THREE.Vector3(0, 0, -1).applyQuaternion(view.quaternion);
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
  if (needsPlacement) {
    if (placementDelay > 0) placementDelay--;
    else placeMR();
  }
  taskPanel.mesh.visible = mode === 'journey';
  // Keep the written task conspicuous above the model as the learner turns.
  if (taskPanel.mesh.visible) {
    const view = viewerPose(),
      q = view.quaternion,
      pos = view.position,
      target = xrRig.worldToLocal(new THREE.Vector3(0, 0.39, -1.5).applyQuaternion(q).add(pos)),
      localQ = xrRig.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q);
    taskPanel.mesh.position.lerp(target, 1 - Math.exp(-dt * 4));
    taskPanel.mesh.quaternion.slerp(localQ, 1 - Math.exp(-dt * 4));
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
    if (returnPressed && !c.userData.returnPressed) {
      if (interior?.active) interior.toggle();
      else if (selected && mode !== 'journey') restore(selected);
    }
    c.userData.returnPressed = returnPressed;
    const index = controllers.indexOf(c),
      held = holds.get(index);
    if (held) {
      const stick = gamepad.axes[3] || 0;
      if (Math.abs(stick) > 0.25) {
        const s = THREE.MathUtils.clamp(held.scale.x * (1 - stick * dt), 0.5, 3);
        held.scale.setScalar(s);
      }
    }
  }
  if (hover !== hoveredButton) {
    hoveredButton = hover;
    drawPanel();
  }
}

$('enter-mr').onclick = enterMR;
$('enter-inside').onclick = openInterior;
$('interior-exit').onclick = closeInterior;
$('interior-play').onclick = () => interior?.toggle();
$('interior-back').onclick = () => interior?.previous();
$('interior-next').onclick = interiorNext;
$('interior-restart').onclick = () => interior?.restart();
const stopNavigation = $('interior-stops');
INSIDE_STOPS.forEach((stop, index) => {
  const button = document.createElement('button');
  button.dataset.stop = index;
  button.textContent = stop.name;
  button.onclick = () => interior?.setStage(index);
  stopNavigation.insertBefore(button, $('interior-step'));
  if (index < INSIDE_STOPS.length - 1) {
    const arrow = document.createElement('i');
    arrow.textContent = '→';
    arrow.setAttribute('aria-hidden', 'true');
    stopNavigation.insertBefore(arrow, $('interior-step'));
  }
});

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
    if (interior?.active) {
      interior.running = false;
      updateInteriorUI();
    }
  }
});
viewer.addEventListener('keydown', (e) => {
  if (interior?.active) {
    if (e.key === 'Escape') closeInterior();
    if (e.code === 'Space') {
      e.preventDefault();
      interior.toggle();
    }
    return;
  }
  if (e.key === 'Escape' && selected) restore(selected);
  if (e.key.toLowerCase() === 'r' && selected) rotateSelected(e.shiftKey ? 'x' : 'y');
});

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (renderer.xr.isPresenting) updateXR(dt);
  else if (!interior?.active) controls.update();
  updateInterior(dt);
  manipulation?.update(dt);
  motion?.update(dt, ready && mode === 'explore' && !interior?.active);
  updateJourneyAnimation(dt);
  for (const [id, label] of labels) {
    const part = parts.get(id);
    label.visible = ready && names && !interior?.active;
    if (label.visible) {
      const box = new THREE.Box3().setFromObject(part),
        p = box.getCenter(new THREE.Vector3());
      p.x += id === 'liver' || id === 'gallbladder' || id === 'esophagus' ? -0.21 : 0.21;
      p.z = box.max.z + 0.025;
      label.position.copy(p);
    }
  }
  const show =
    selected && mode === 'explore' && ready && !interior?.active && !renderer.xr.isPresenting;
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
  get interior() {
    return interior;
  },
  xrRig,
  openInterior,
  closeInterior,
  get mode() {
    return mode;
  },
  get selected() {
    return selected;
  },
  get manipulation() {
    return manipulation;
  },
  get motion() {
    return motion;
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
  grab,
  drop,
  rotateSelected,
  magnify,
  stepJourney,
};
drawPanel();
load();
