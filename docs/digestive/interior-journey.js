import * as THREE from 'three';
import {
  BOWEL_IDS,
  bowelWallGeometry,
  bowelWarp,
  buildBowelDetails,
  renderBowel,
  bowelProcess,
} from './interior-bowel.js?v=1.4.0';

export const INSIDE_STOPS = [
  {
    id: 'mouth',
    name: 'Mouth',
    verb: 'Chew & soften',
    duration: 18,
    text: 'Teeth break food into smaller pieces. Saliva wets the food and starts digestion.',
    look: 'Look around: teeth above and below you, the tongue beneath you, and the throat ahead.',
  },
  {
    id: 'esophagus',
    name: 'Esophagus',
    verb: 'Squeeze & move',
    duration: 28,
    text: 'Muscles squeeze in waves. They push the food towards the stomach. This is peristalsis.',
    look: 'Watch a wave pass along the walls. The food moves forward; your head stays free to look.',
  },
  {
    id: 'stomach',
    name: 'Stomach',
    verb: 'Mix & break down',
    duration: 22,
    text: 'The stomach mixes food with digestive juices. Food becomes a soft mixture called chyme.',
    look: 'Look at the folded walls and the mixture below. Next in digestion: the small intestine.',
  },
  {
    id: 'small-intestine',
    name: 'Small intestine',
    verb: 'Digest & absorb',
    duration: 36,
    text: 'Digestive juices finish breaking down food. Tiny villi take nutrients into your body. The rest moves on.',
    look: 'Look for the finger-like villi. Nutrients cross this wall; the remaining material continues onwards.',
  },
  {
    id: 'large-intestine',
    name: 'Large intestine',
    verb: 'Take in water',
    duration: 30,
    text: 'The large intestine takes water into your body. The remaining material becomes more solid.',
    look: 'This wider, segmented tube has no villi. Watch the water leave the waste through the wall.',
  },
  {
    id: 'rectum',
    name: 'Rectum',
    verb: 'Store the waste',
    duration: 18,
    text: 'The rectum stores solid waste. Muscles move it towards the anus when your body is ready.',
    look: 'The waste is held in this wider space before moving into the anal canal.',
  },
  {
    id: 'anus',
    name: 'Anus',
    verb: 'Leave the body',
    duration: 24,
    text: 'Two rings of muscle control the opening. Solid waste leaves your body through the anus.',
    look: 'Move through the muscle rings towards the light. Nutrients and absorbed water stay in your body.',
  },
];

// Original, magnified teaching environments. The geometry represents the lumen,
// rather than turning the external atlas surfaces inside out.
function tissueTexture() {
  const size = 512,
    data = new Uint8Array(size * size * 4),
    height = new Uint8Array(size * size * 4);
  let seed = 94;
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2,
        v = (y / size) * Math.PI * 2;
      const broad = Math.sin(u * 4 + Math.sin(v * 3)) * Math.sin(v * 5 - Math.cos(u * 2));
      const grain = random() - 0.5;
      const pores = Math.pow(
        Math.max(0, Math.sin(u * 51 + Math.sin(v * 17)) * Math.sin(v * 39)),
        7,
      );
      const vessel =
        Math.exp(
          -Math.pow(Math.sin(u * 7 + 0.6 * Math.sin(v * 3) + 0.15 * Math.sin(v * 11)) * 25, 2),
        ) * 0.3;
      const i = (y * size + x) * 4,
        tone = broad * 10 + grain * 9 - pores * 13;
      data[i] = 211 + tone - vessel * 22;
      data[i + 1] = 137 + tone - vessel * 30;
      data[i + 2] = 121 + tone - vessel * 22;
      data[i + 3] = 255;
      const h = Math.round(135 + broad * 10 + grain * 24 - pores * 43);
      height[i] = height[i + 1] = height[i + 2] = h;
      height[i + 3] = 255;
    }
  const make = (array, color = false) => {
    const texture = new THREE.DataTexture(array, size, size);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.needsUpdate = true;
    return texture;
  };
  return { color: make(data, true), bump: make(height) };
}

function wallGeometry(kind) {
  if (BOWEL_IDS.has(kind)) return bowelWallGeometry(kind);
  if (kind === 'stomach') {
    const geometry = new THREE.SphereGeometry(1, 160, 112);
    const p = geometry.attributes.position,
      uv = geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const theta = Math.acos(THREE.MathUtils.clamp(y, -1, 1)),
        phi = Math.atan2(z, x);
      const phase = phi * 13 + 0.85 * Math.sin(theta * 9) + 0.3 * Math.sin(phi * 3 + theta * 13);
      const fold =
        1 + (0.06 * Math.cos(phase) + 0.018 * Math.cos(phase * 2 + theta * 4)) * Math.sin(theta);
      p.setXYZ(
        i,
        x * 4.3 * fold * (1 + 0.12 * y) - 0.5 * (1 - y * y),
        y * 3.35,
        z * 5.35 * fold - 3.6,
      );
      uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 3);
    }
    const indices = geometry.index;
    for (let i = 0; i < indices.count; i += 3) {
      const b = indices.getX(i + 1);
      indices.setX(i + 1, indices.getX(i + 2));
      indices.setX(i + 2, b);
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.boundingSphere.radius += 0.3;
    return geometry;
  }
  const sides = 112;
  const rings = 120;
  const vertices = [],
    uvs = [],
    indices = [];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      let radius,
        z,
        cy = 0,
        cx = 0,
        vertical = 1;
      if (kind === 'mouth') {
        z = 3.2 - t * 12;
        radius = 2.9 - 1.75 * THREE.MathUtils.smoothstep(t, 0.37, 0.91);
        vertical = 0.81;
        cy = 0.2;
        // Raised transverse folds on the front of the hard palate.
        const roof = Math.pow(Math.max(0, Math.sin(a)), 5);
        radius -= roof * 0.12 * Math.sin(t * 95 + Math.abs(Math.cos(a)) * 2) * (t < 0.45 ? 1 : 0);
      } else {
        z = 4 - t * 26;
        radius = 1.92 + 0.22 * Math.cos(a * 7 + Math.sin(t * 12) * 0.22);
        radius += 0.035 * Math.sin(a * 21 + t * 19);
        cx = 0.18 * Math.sin(t * Math.PI * 2);
        vertical = 0.92;
      }
      vertices.push(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius * vertical, z);
      uvs.push((i / sides) * 2, t * (kind === 'mouth' ? 3 : 7));
      if (j < rings && i < sides) {
        const a0 = j * (sides + 1) + i,
          b = a0 + sides + 1;
        // Winding faces into the cavity, including the computed normals.
        indices.push(a0, a0 + 1, b, b, a0 + 1, b + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 0.4;
  return geometry;
}

function label(text, position, parent) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 100;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#173a35e8';
  ctx.beginPath();
  ctx.roundRect(3, 3, 506, 94, 24);
  ctx.fill();
  ctx.strokeStyle = '#c9c0a5';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fff8e6';
  ctx.font = '600 38px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 52);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false }));
  sprite.position.fromArray(position);
  sprite.scale.set(0.78, 0.153, 1);
  parent.add(sprite);
  return sprite;
}

function sphere(parent, material, position, scale, segments = 48) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, segments, 32), material);
  mesh.position.fromArray(position);
  mesh.scale.fromArray(scale);
  parent.add(mesh);
  return mesh;
}

function toothGeometry() {
  const profile = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.14, 0, 0),
    new THREE.Vector3(0.19, 0.15, 0),
    new THREE.Vector3(0.22, 0.46, 0),
    new THREE.Vector3(0.21, 0.65, 0),
    new THREE.Vector3(0.16, 0.77, 0),
    new THREE.Vector3(0.07, 0.81, 0),
    new THREE.Vector3(0, 0.815, 0),
  ]);
  const geometry = new THREE.LatheGeometry(
    profile.getPoints(32).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)),
    32,
  );
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i),
      z = vertices.getZ(i),
      a = Math.atan2(z, x);
    const square = 1 + 0.07 * Math.cos(a * 4);
    vertices.setXYZ(i, x * square, vertices.getY(i), z * square * 0.83);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export class InteriorJourney {
  constructor(onChange = () => {}) {
    this.onChange = onChange;
    this.active = false;
    this.index = 0;
    this.progress = 0;
    this.running = false;
    this.finished = false;
    this.time = 0;
    this.signal = -1;
    this.transition = null;
    this.position = new THREE.Vector3();
    this.dummy = new THREE.Object3D();
    this.group = new THREE.Group();
    this.group.name = 'Magnified digestive lumen';
    this.group.visible = false;
    this.textures = tissueTexture();
    this.clockUniform = { value: 0 };
    this.scenes = INSIDE_STOPS.map((stop, i) => this.build(stop.id, i));
    this.setScene(0);
  }
  material(color, kind = 'plain') {
    const material = new THREE.MeshStandardMaterial({
      color,
      map: this.textures.color,
      bumpMap: this.textures.bump,
      bumpScale: 0.018,
      roughness: 0.49,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    if (kind !== 'plain') {
      material.onBeforeCompile = (shader) => {
        shader.uniforms.tissueTime = this.clockUniform;
        shader.vertexShader = 'uniform float tissueTime;\n' + shader.vertexShader;
        const movement = BOWEL_IDS.has(kind)
          ? bowelWarp(kind)
          : kind === 'esophagus'
            ? 'float waveZ = 3.0 - mod(tissueTime * 1.8, 23.0); float squeeze = 0.21 * exp(-pow((position.z-waveZ)/1.1, 2.0)); transformed.xy *= 1.0 - squeeze;'
            : kind === 'stomach'
              ? 'transformed.xy *= 1.0 + 0.017 * sin(tissueTime * 0.9 + position.z * 0.8);'
              : 'transformed.y += 0.025 * sin(tissueTime * 0.8) * smoothstep(-0.5, 1.5, position.y);';
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n' + movement,
        );
      };
      material.customProgramCacheKey = () => 'interior-' + kind;
    }
    return material;
  }
  build(kind, index) {
    const group = new THREE.Group();
    group.name = 'Lumen: ' + kind;
    this.group.add(group);
    const wall = new THREE.Mesh(
      wallGeometry(kind),
      this.material(
        kind === 'small-intestine'
          ? 0xffd2bb
          : kind === 'large-intestine'
            ? 0xf2c7c0
            : kind === 'rectum' || kind === 'anus'
              ? 0xe9b3ad
              : kind === 'esophagus'
                ? 0xf4c3b4
                : kind === 'stomach'
                  ? 0xe6a28e
                  : 0xe6a6a2,
        kind,
      ),
    );
    wall.name = kind + ' continuous folded mucosa';
    group.add(wall);
    const fill = new THREE.HemisphereLight(0xffeee7, 0x665053, 1.7);
    group.add(fill);
    group.add(new THREE.AmbientLight(0xfff7ef, 0.5));
    const near = new THREE.PointLight(0xfff6ef, 13, 15, 2);
    near.position.set(-0.6, 0.9, 0.8);
    group.add(near);
    const ahead = new THREE.PointLight(0xffe6db, kind === 'stomach' ? 18 : 13, 19, 2);
    ahead.position.set(0.2, 0.5, -7);
    group.add(ahead);
    const behind = new THREE.PointLight(0xf9c8b0, 12, 10, 2);
    behind.position.set(0, 0.2, 3);
    group.add(behind);
    const soft = this.material(0xeaa59f);
    const details = {};
    if (BOWEL_IDS.has(kind))
      Object.assign(
        details,
        buildBowelDetails(kind, group, (color) => this.material(color), label),
      );
    if (kind === 'mouth') {
      const tongue = sphere(group, this.material(0xf5bbb8), [0, -1.63, -2.0], [2.03, 0.66, 3.35]);
      tongue.name = 'Tongue';
      // A soft midline groove and the narrower tip of the tongue.
      const a = tongue.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const x = a.getX(i),
          y = a.getY(i),
          z = a.getZ(i);
        a.setY(i, y - 0.05 * Math.exp(-x * x * 150) * Math.max(0, y));
        a.setX(i, x * (1 - 0.12 * Math.max(0, z)));
      }
      tongue.geometry.computeVertexNormals();
      const enamel = new THREE.MeshStandardMaterial({
        color: 0xfff2d4,
        roughness: 0.28,
        metalness: 0,
      });
      const tooth = toothGeometry(),
        matrix = new THREE.Object3D();
      details.teeth = [];
      for (const upper of [false, true]) {
        const gumPath = new THREE.CatmullRomCurve3(
          Array.from({ length: 25 }, (_, i) => {
            const a = (i / 24 - 0.5) * 2.8;
            return new THREE.Vector3(
              Math.sin(a) * 2.13,
              upper ? 1.8 : -1.8,
              -2.36 + Math.cos(a) * 2.05,
            );
          }),
        );
        const gum = new THREE.Mesh(new THREE.TubeGeometry(gumPath, 64, 0.29, 12, false), soft);
        group.add(gum);
        const row = new THREE.InstancedMesh(tooth, enamel, 14);
        row.name = upper ? 'Upper teeth' : 'Lower teeth';
        for (let i = 0; i < 14; i++) {
          const angle = (i / 13 - 0.5) * 2.65;
          matrix.position.set(
            Math.sin(angle) * 2.13,
            upper ? 1.73 : -1.71,
            -2.36 + Math.cos(angle) * 2.05,
          );
          matrix.rotation.set(upper ? Math.PI : 0, -angle, 0);
          const incisor = Math.abs(angle) < 0.42;
          matrix.scale.set(incisor ? 0.92 : 1.12, incisor ? 1.05 : 0.84, incisor ? 0.68 : 1.2);
          matrix.updateMatrix();
          row.setMatrixAt(i, matrix.matrix);
        }
        group.add(row);
        details.teeth.push(row);
      }
      // Soft palate and uvula frame the throat, without a camera shake.
      sphere(group, soft, [0, 1.54, -4.35], [0.15, 0.36, 0.19]).name = 'Uvula';
      for (const side of [-1, 1]) {
        const arch = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.15, 1.84, -4.4),
          new THREE.Vector3(side * 1.03, 1.25, -4.5),
          new THREE.Vector3(side * 1.35, 0.15, -4.7),
          new THREE.Vector3(side * 1.2, -1.3, -4.7),
        ]);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(arch, 32, 0.13, 12, false), soft));
      }
      const throat = new THREE.Mesh(
        wallGeometry('esophagus'),
        this.material(0xf4c3b4, 'esophagus'),
      );
      throat.scale.set(0.66, 0.66, 1);
      throat.position.z = -12.5;
      group.add(throat);
      label('Tongue', [1.05, -0.85, -2.6], group);
      label('Teeth', [1.0, 0.8, -1.7], group);
      label('To the esophagus', [0, 0.0, -6.3], group);
    }
    if (kind === 'esophagus') label('Peristalsis', [0.8, 0.68, -3.8], group);
    if (kind === 'stomach') {
      label('Folded stomach wall', [-1.5, 1.0, -6.1], group);
      label('Digestive juices', [1.2, -1.3, -4.2], group);
      const outlet = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.1, 12, 48), soft);
      wall.updateMatrixWorld(true);
      const outletHit = new THREE.Raycaster(
        new THREE.Vector3(0, 0, -3.6),
        new THREE.Vector3(2.35, -0.9, -4).normalize(),
        0.01,
        15,
      ).intersectObject(wall)[0];
      outlet.position.copy(outletHit.point).addScaledVector(outletHit.face.normal, 0.12);
      outlet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), outletHit.face.normal);
      group.add(outlet);
      const opening = new THREE.Mesh(
        new THREE.CircleGeometry(0.3, 48),
        new THREE.MeshBasicMaterial({ color: 0x301812, side: THREE.DoubleSide }),
      );
      opening.position.copy(outlet.position);
      opening.quaternion.copy(outlet.quaternion);
      opening.translateZ(0.01);
      group.add(opening);
      label(
        'To the small intestine',
        outlet.position
          .clone()
          .add(new THREE.Vector3(0, 0.65, 0.2))
          .toArray(),
        group,
      );
      // A shallow, rippled surface below eye level; no fluid simulation pass.
      const liquidGeometry = new THREE.PlaneGeometry(6, 6, 48, 48);
      liquidGeometry.rotateX(-Math.PI / 2);
      const lp = liquidGeometry.attributes.position;
      for (let i = 0; i < lp.count; i++) {
        const x = lp.getX(i),
          z = lp.getZ(i);
        lp.setXYZ(i, x * Math.sqrt(1 - (z * z) / 18), 0, z * Math.sqrt(1 - (x * x) / 18) * 1.12);
      }
      liquidGeometry.computeVertexNormals();
      const liquidMaterial = new THREE.MeshStandardMaterial({
        color: 0xd2bd85,
        roughness: 0.21,
        metalness: 0.02,
        transparent: true,
        opacity: 0.74,
        side: THREE.DoubleSide,
      });
      liquidMaterial.onBeforeCompile = (shader) => {
        shader.uniforms.tissueTime = this.clockUniform;
        shader.vertexShader = 'uniform float tissueTime;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed.y += 0.035 * sin(position.x * 3.0 + tissueTime) * cos(position.z * 2.0 - tissueTime * 0.8);',
        );
        shader.vertexShader = shader.vertexShader.replace(
          '#include <beginnormal_vertex>',
          '#include <beginnormal_vertex>\nobjectNormal.x -= 0.105 * cos(position.x * 3.0 + tissueTime) * cos(position.z * 2.0 - tissueTime * 0.8); objectNormal.z += 0.07 * sin(position.x * 3.0 + tissueTime) * sin(position.z * 2.0 - tissueTime * 0.8);',
        );
      };
      liquidMaterial.customProgramCacheKey = () => 'gastric-surface';
      const liquid = new THREE.Mesh(liquidGeometry, liquidMaterial);
      liquid.position.set(-0.2, -2.5, -3.8);
      liquid.name = 'Gastric mixture';
      group.add(liquid);
    }
    const foodMaterial = new THREE.MeshStandardMaterial({
      color: index >= 4 ? 0x9b7650 : index === 3 ? 0xc4ac70 : index === 2 ? 0xcbae68 : 0xe2b672,
      roughness: 0.78,
      metalness: 0,
    });
    const foodGeometry =
      index >= 4 ? new THREE.SphereGeometry(0.085, 12, 8) : new THREE.IcosahedronGeometry(0.065, 1);
    const food = new THREE.InstancedMesh(foodGeometry, foodMaterial, 18);
    food.name = 'Food fragments';
    food.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    food.frustumCulled = false;
    group.add(food);
    const bubbles = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.033, 8, 6),
      new THREE.MeshStandardMaterial({
        color: 0xfce8ce,
        roughness: 0.18,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
      22,
    );
    bubbles.name = index === 2 ? 'Gastric bubbles' : 'Saliva droplets';
    bubbles.frustumCulled = false;
    group.add(bubbles);
    return { group, wall, food, bubbles, near, details };
  }
  get state() {
    return {
      ...INSIDE_STOPS[this.index],
      index: this.index,
      total: INSIDE_STOPS.length,
      progress: this.finished ? 1 : this.progress,
      running: this.running,
      finished: this.finished,
      transitioning: !!this.transition,
      canBack: this.index > 0 && !this.transition,
      canNext: !this.transition && !(this.index === INSIDE_STOPS.length - 1 && this.running),
      process: this.finished
        ? 'Nutrients and water have entered your body. The remaining waste is out.'
        : bowelProcess(INSIDE_STOPS[this.index].id, this.progress),
      next: this.finished
        ? 'Back to model'
        : this.index === INSIDE_STOPS.length - 1
          ? this.running
            ? 'Travelling to the exit…'
            : 'Travel to the exit'
          : 'Next: ' + INSIDE_STOPS[this.index + 1].name,
    };
  }
  open() {
    this.active = true;
    this.group.visible = true;
    this.index = 0;
    this.progress = 0;
    this.running = false;
    this.finished = false;
    this.transition = null;
    this.entryFade = 1;
    this.setScene(0);
    this.render();
    this.onChange(this.state);
  }
  close() {
    this.active = false;
    this.group.visible = false;
    this.running = false;
    this.transition = null;
  }
  setScene(index) {
    this.scenes.forEach((s, i) => (s.group.visible = i === index));
  }
  setStage(index, play = false) {
    if (this.transition) return;
    const target = THREE.MathUtils.clamp(index, 0, INSIDE_STOPS.length - 1);
    this.running = false;
    this.transition = { elapsed: 0, duration: 0.8, target, play, applied: false };
    this.onChange(this.state);
  }
  next() {
    if (this.transition || this.finished) return;
    if (this.index < INSIDE_STOPS.length - 1) this.setStage(this.index + 1);
    else {
      this.running = true;
      this.onChange(this.state);
    }
  }
  previous() {
    if (this.index > 0) this.setStage(this.index - 1);
  }
  restart() {
    this.setStage(0);
  }
  toggle() {
    if (this.finished) {
      this.restart();
      return;
    }
    if (this.transition) return;
    if (this.progress >= 1) this.setStage(this.index, true);
    else {
      this.running = !this.running;
      this.onChange(this.state);
    }
  }
  update(dt) {
    if (!this.active) return;
    this.time += dt;
    this.entryFade = Math.max(0, (this.entryFade || 0) - dt * 2.5);
    this.clockUniform.value = this.time;
    if (this.transition) {
      const t = this.transition;
      t.elapsed += dt;
      if (t.elapsed >= t.duration / 2 && !t.applied) {
        this.index = t.target;
        this.progress = 0;
        this.finished = false;
        t.applied = true;
        this.setScene(this.index);
        this.onChange(this.state);
      }
      if (t.elapsed >= t.duration) {
        this.running = t.play;
        this.transition = null;
        this.onChange(this.state);
      }
    } else if (this.running) {
      this.progress = Math.min(1, this.progress + dt / INSIDE_STOPS[this.index].duration);
      if (this.progress === 1) {
        this.running = false;
        if (this.index === INSIDE_STOPS.length - 1) this.finished = true;
        this.onChange(this.state);
      }
    }
    this.render();
    const signal = Math.floor(this.time * 3);
    if (signal !== this.signal) {
      this.signal = signal;
      this.onChange(this.state);
    }
  }
  get fade() {
    if (!this.transition) return this.entryFade || 0;
    const p = this.transition.elapsed / this.transition.duration;
    return Math.min(1, Math.min(p / 0.33, (1 - p) / 0.33));
  }
  render() {
    const s = this.scenes[this.index],
      p = this.progress;
    // Translation only. Head rotation always comes from the learner.
    this.position.set(
      0,
      0,
      this.index === 0
        ? 1.1 - p * 3.8
        : this.index === 2
          ? -0.8 - p * 3.6
          : this.index === 5
            ? -p * 8
            : this.index === 6
              ? -p * 10.4
              : -p * 10,
    );
    s.near.position.z = this.position.z + 0.6;
    if (BOWEL_IDS.has(INSIDE_STOPS[this.index].id)) {
      renderBowel(INSIDE_STOPS[this.index].id, s, p, this.time, this.position, this.dummy);
      return;
    }
    if (s.details.teeth)
      s.details.teeth.forEach(
        (row, i) => (row.position.y = (i === 0 ? 1 : -1) * 0.055 * (1 + Math.sin(this.time * 2.4))),
      );
    const dummy = this.dummy;
    for (let i = 0; i < s.food.count; i++) {
      const angle = i * 2.39996,
        phase = i / s.food.count;
      if (this.index === 2) {
        const a = angle + p * 5;
        dummy.position.set(
          Math.cos(a) * (0.5 + phase * 1.9),
          -1.5 - 0.5 * phase,
          -3.8 + Math.sin(a) * 2.0,
        );
      } else {
        dummy.position.set(
          Math.cos(angle) * (0.35 + phase * 0.44),
          -0.8 + Math.sin(angle) * 0.14,
          this.position.z - 1.8 - phase * 4,
        );
      }
      dummy.rotation.set(angle, angle * 0.3 + p * 2, angle * 0.7);
      const scale = this.index === 2 ? 0.5 + 0.7 * (1 - p) : 0.8 + (i % 4) * 0.16;
      dummy.scale.set(scale, scale * 0.66, scale * 1.2);
      dummy.updateMatrix();
      s.food.setMatrixAt(i, dummy.matrix);
    }
    s.food.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < s.bubbles.count; i++) {
      const phase = i / s.bubbles.count,
        angle = i * 2.39996;
      const travel = (phase + this.time * 0.025) % 1;
      dummy.position.set(
        Math.sin(angle) * (this.index === 2 ? 2.1 : 0.8),
        this.index === 2 ? -2.45 + travel * 0.5 : -0.8 + travel * 1.5,
        this.index === 2 ? -3.8 + Math.cos(angle) * 2.0 : this.position.z - 1.6 - phase * 4,
      );
      dummy.scale.setScalar(0.6 + phase);
      dummy.updateMatrix();
      s.bubbles.setMatrixAt(i, dummy.matrix);
    }
    s.bubbles.instanceMatrix.needsUpdate = true;
  }
}
