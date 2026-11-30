import * as THREE from 'three';

export const DURATIONS = [6, 7, 12, 9, 18, 12, 6, 5];
export const TOTAL_TIME = DURATIONS.reduce((a, b) => a + b, 0);
const STARTS = DURATIONS.map((_, i) => DURATIONS.slice(0, i).reduce((a, b) => a + b, 0));
export function phaseAt(time) {
  const elapsed = Math.max(0, Math.min(TOTAL_TIME, time));
  const index = Math.min(
    7,
    DURATIONS.findIndex((duration, i) => elapsed < STARTS[i] + duration),
  );
  const stage = index < 0 ? 7 : index;
  return {
    stage,
    progress: Math.min(1, (elapsed - STARTS[stage]) / DURATIONS[stage]),
    complete: elapsed >= TOTAL_TIME,
  };
}

const v = (a) => new THREE.Vector3(...a);
function curve(points) {
  const unique = points.filter((p, i) => !i || v(p).distanceTo(v(points[i - 1])) > 0.0001);
  return new THREE.CatmullRomCurve3(unique.map(v), false, 'centripetal');
}
function sprite(text, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#173c39';
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = color;
  ctx.font = 'bold 31px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(text, 256, 60);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(
    new THREE.SpriteMaterial({ map, depthTest: false, depthWrite: false }),
  );
  label.scale.set(0.27, 0.0506, 1);
  label.renderOrder = 35;
  return label;
}

// Qualitative teaching simulation. Atlas-derived centerlines and illustrative fluid connections.
export class DigestiveSimulation {
  constructor(actor, parts, paths, onChange = () => {}) {
    this.actor = actor;
    this.parts = parts;
    this.onChange = onChange;
    this.time = 0;
    this.running = true;
    this.speed = 1;
    this.active = false;
    this.inside = true;
    this.group = new THREE.Group();
    this.group.name = 'Digestive process simulation';
    actor.add(this.group);
    this.group.visible = false;
    this.paths = paths;
    this.small = curve(paths.smallIntestine);
    this.large = curve(paths.largeIntestine);
    this.rectum = curve(paths.rectum);
    this.mouth = parts.get('mouth').userData.home.position.clone();
    this.esophagus = curve([this.mouth.toArray(), [0, 0.68, 0.008], ...paths.esophagus]);
    this.stomach = parts.get('stomach').userData.home.position.clone();
    this.mixEnd = this.small.getPointAt(0);
    this.food = this.instances(36, 0xe7ab4b);
    this.nutrients = this.instances(20, 0xf8d66a);
    this.water = this.instances(16, 0x64d5ff);
    this.bile = this.instances(12, 0x96ca55);
    this.juice = this.instances(12, 0x8cdde7);
    this.links = new THREE.Group();
    this.group.add(this.links);
    const inlet = this.small.getPointAt(0.02);
    this.bilePath = curve([
      parts.get('liver').userData.home.position.toArray(),
      parts.get('gallbladder').userData.home.position.toArray(),
      [-0.03, 0.3, 0.015],
      inlet.toArray(),
    ]);
    this.juicePath = curve([
      parts.get('pancreas').userData.home.position.toArray(),
      [-0.03, 0.3, 0.012],
      inlet.toArray(),
    ]);
    for (const [path, color] of [
      [this.bilePath, 0x96ca55],
      [this.juicePath, 0x78b7d2],
    ]) {
      const duct = new THREE.Mesh(
        new THREE.TubeGeometry(path, 30, 0.0018, 6, false),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          depthTest: false,
        }),
      );
      duct.renderOrder = 20;
      this.links.add(duct);
    }
    this.labels = {
      food: sprite('Food → smaller pieces', '#f7cf81'),
      bile: sprite('Bile + digestive juices', '#b6df82'),
      nutrients: sprite('Nutrients → body', '#ffe09a'),
      water: sprite('Water → body', '#8fe6ff'),
      waste: sprite('Solid waste → out', '#efc7ac'),
    };
    for (const label of Object.values(this.labels)) this.group.add(label);
    this.base = new Map();
    for (const id of ['esophagus', 'stomach']) {
      parts.get(id).traverse((mesh) => {
        if (mesh.isMesh) this.base.set(mesh, mesh.geometry.attributes.position.array.slice());
      });
    }
    this.transform = new THREE.Object3D();
    this.lastStage = -1;
    this.lastSignal = -1;
    this.group.userData.foodPath = [
      'mouth',
      'esophagus',
      'stomach',
      'small-intestine',
      'large-intestine',
      'rectum',
      'anus',
    ];
  }
  instances(count, color) {
    const mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.65,
        emissive: color,
        emissiveIntensity: 0.25,
        depthTest: false,
        depthWrite: false,
      }),
      count,
    );
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 28;
    this.group.add(mesh);
    return mesh;
  }
  get state() {
    return {
      ...phaseAt(this.time),
      time: this.time,
      total: TOTAL_TIME,
      running: this.running,
      speed: this.speed,
      inside: this.inside,
    };
  }
  setActive(value) {
    this.active = value;
    this.group.visible = value;
    if (!value) this.restoreSurfaces();
    this.lastStage = -1;
    if (value) this.render();
  }
  setTime(value) {
    this.time = THREE.MathUtils.clamp(Number(value) || 0, 0, TOTAL_TIME);
    if (this.time === TOTAL_TIME) this.running = false;
    this.render();
    this.onChange(this.state);
  }
  setStage(index) {
    this.setTime(STARTS[THREE.MathUtils.clamp(index, 0, 7)]);
  }
  toggle() {
    if (this.time >= TOTAL_TIME) this.time = 0;
    this.running = !this.running;
    this.onChange(this.state);
  }
  restart() {
    this.running = true;
    this.setTime(0);
  }
  setSpeed(value) {
    this.speed = THREE.MathUtils.clamp(value, 0.5, 2);
    this.onChange(this.state);
  }
  toggleInside() {
    this.inside = !this.inside;
    this.onChange(this.state);
  }
  update(dt) {
    if (!this.active || !this.running) return;
    this.time = Math.min(TOTAL_TIME, this.time + dt * this.speed);
    if (this.time === TOTAL_TIME) this.running = false;
    this.render();
    const signal = Math.floor(this.time * 2);
    if (signal !== this.lastSignal) {
      this.lastSignal = signal;
      this.onChange(this.state);
    }
  }
  foodPosition(stage, t) {
    if (stage === 0)
      return this.mouth.clone().add(new THREE.Vector3(0.008 * Math.sin(t * 20), -0.004 * t, 0.003));
    if (stage === 1) return this.esophagus.getPointAt(t);
    if (stage === 2) {
      const swirl = this.stomach
        .clone()
        .add(
          new THREE.Vector3(
            0.03 * Math.sin(t * 24),
            0.024 * Math.cos(t * 24),
            0.02 * Math.sin(t * 13),
          ),
        );
      if (t < 0.15) return this.esophagus.getPointAt(1).lerp(swirl, t / 0.15);
      if (t > 0.85) return swirl.lerp(this.mixEnd, (t - 0.85) / 0.15);
      return swirl;
    }
    if (stage === 3) return this.small.getPointAt(t * 0.035);
    if (stage === 4) return this.small.getPointAt(0.035 + t * 0.965);
    if (stage === 5) return this.large.getPointAt(t);
    if (stage === 6) return this.rectum.getPointAt(t * 0.85);
    const start = this.rectum.getPointAt(0.85),
      end = this.rectum.getPointAt(1).add(new THREE.Vector3(0, -0.055, 0));
    return start.lerp(end, t);
  }
  put(mesh, i, position, radius, elongate = 1) {
    this.transform.position.copy(position);
    this.transform.scale.set(radius, radius * elongate, radius);
    this.transform.rotation.set(0, 0, 0);
    this.transform.updateMatrix();
    mesh.setMatrixAt(i, this.transform.matrix);
  }
  render() {
    if (!this.active) return;
    const { stage, progress: t } = this.state;
    const position = this.foodPosition(stage, t);
    this.position = position;
    const foodColor = new THREE.Color(stage >= 6 ? '#8d6342' : stage >= 2 ? '#dfb35c' : '#e7ab4b');
    for (let i = 0; i < this.food.count; i++) {
      const phase = i * 2.39996,
        spread =
          stage === 0 ? 0.012 * (1 - t * 0.55) : stage === 2 ? 0.015 : stage >= 6 ? 0.005 : 0.006;
      const local = position
        .clone()
        .add(
          new THREE.Vector3(
            Math.cos(phase) * spread * Math.sin(i + 1),
            Math.sin(phase) * spread,
            Math.cos(i * 1.3) * spread,
          ),
        );
      const radius =
        stage === 0
          ? 0.0035 * (1 - 0.55 * t)
          : stage === 2
            ? 0.0028 * (1 - 0.5 * t)
            : stage >= 6
              ? 0.0034
              : 0.0026;
      this.put(this.food, i, local, radius, stage >= 6 ? 1.4 : 1);
      this.food.setColorAt(i, foodColor);
    }
    this.food.instanceMatrix.needsUpdate = true;
    if (this.food.instanceColor) this.food.instanceColor.needsUpdate = true;
    this.nutrients.visible = stage === 4;
    this.water.visible = stage === 5;
    this.links.visible = stage === 3;
    this.bile.visible = stage === 3;
    this.juice.visible = stage === 3;
    for (const [mesh, path] of [
      [this.bile, this.bilePath],
      [this.juice, this.juicePath],
    ]) {
      if (!mesh.visible) continue;
      for (let i = 0; i < mesh.count; i++)
        this.put(mesh, i, path.getPointAt((t * 2 + i / mesh.count) % 1), 0.0026);
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const [mesh, direction] of [
      [this.nutrients, 1],
      [this.water, -1],
    ]) {
      if (!mesh.visible) continue;
      for (let i = 0; i < mesh.count; i++) {
        const phase = (this.time * 0.5 + i / mesh.count) % 1;
        const p = position
          .clone()
          .add(
            new THREE.Vector3(
              direction * 0.13 * phase,
              0.025 * Math.sin(i * 2.4) * phase,
              0.035 * phase,
            ),
          );
        this.put(mesh, i, p, 0.0028 * (1 - phase * 0.4));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const label of Object.values(this.labels)) label.visible = false;
    const labelKey =
      stage < 3
        ? 'food'
        : stage === 3
          ? 'bile'
          : stage === 4
            ? 'nutrients'
            : stage === 5
              ? 'water'
              : 'waste';
    const label = this.labels[labelKey];
    label.visible = true;
    label.position.copy(position).add(new THREE.Vector3(stage === 5 ? -0.19 : 0.19, 0.025, 0.06));
    this.deform(stage, t);
    if (stage !== this.lastStage) {
      this.lastStage = stage;
      this.onChange(this.state);
    }
  }
  deform(stage, t) {
    for (const [mesh, base] of this.base) {
      const attr = mesh.geometry.attributes.position,
        esophagus = mesh.userData.organRoot.userData.id === 'esophagus';
      const bounds =
        mesh.geometry.boundingBox ||
        (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox);
      const yMin = bounds.min.y,
        height = bounds.max.y - yMin;
      for (let i = 0; i < attr.count; i++) {
        const x = base[i * 3],
          y = base[i * 3 + 1],
          z = base[i * 3 + 2];
        let factor = 1;
        if (esophagus && stage === 1) {
          const dy = (y - yMin) / height - (1 - t);
          factor = 1 - 0.24 * Math.exp(-dy * dy * 170);
        } else if (!esophagus && stage === 2)
          factor = 1 + 0.055 * Math.sin(t * Math.PI * 14 + y * 30);
        attr.setXYZ(i, x * factor, y, z * factor);
      }
      attr.needsUpdate = true;
    }
  }
  restoreSurfaces() {
    for (const [mesh, base] of this.base) {
      mesh.geometry.attributes.position.array.set(base);
      mesh.geometry.attributes.position.needsUpdate = true;
    }
  }
}
