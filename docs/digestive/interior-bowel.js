import * as THREE from 'three';

export const BOWEL_IDS = new Set(['small-intestine', 'large-intestine', 'rectum', 'anus']);
const particleStart = new THREE.Vector3(),
  particleEnd = new THREE.Vector3(),
  mixingPoint = new THREE.Vector3(0.15, -0.65, -4.1);

// Magnified lumen profiles. Circular folds/villi belong to the small intestine;
// haustral bulges belong to the colon, not the rectum or the anal canal.
export function bowelSurface(kind, t, a, target = new THREE.Vector3()) {
  let r,
    z,
    cx = 0,
    cy = 0,
    vertical = 0.93;
  if (kind === 'small-intestine') {
    z = 4 - t * 26;
    const circularFold = Math.pow(
      0.5 + 0.5 * Math.cos(t * Math.PI * 26 + Math.sin(a * 3) * 0.18),
      5,
    );
    r = 2.48 - circularFold * 0.33 + Math.sin(a * 9 + t * 22) * 0.035;
    cx = 0.12 * Math.sin(t * 7);
  } else if (kind === 'large-intestine') {
    z = 4 - t * 25;
    const segment = Math.sin(t * Math.PI * 8);
    r = 2.45 + 0.52 * segment * segment - 0.16 * Math.cos(a * 3);
    r -= 0.14 * Math.pow(Math.cos(t * Math.PI * 8), 12) * (0.6 + 0.4 * Math.cos(a * 3));
    cx = 0.2 * Math.sin(t * Math.PI * 2);
    vertical = 0.96;
  } else if (kind === 'rectum') {
    z = 4 - t * 22;
    r = 1.9 + 1.05 * Math.exp(-Math.pow((t - 0.4) / 0.24, 2)) + 0.05 * Math.cos(a * 6 + t * 6);
    cy = -0.12 * Math.sin(t * Math.PI);
  } else {
    z = 3.6 - t * 10.6;
    r = 1.78 - 0.12 * t + Math.cos(a * 6 + t * 5) * 0.045;
    vertical = 0.98;
  }
  return target.set(cx + Math.cos(a) * r, cy + Math.sin(a) * r * vertical, z);
}

function inward(kind, t, a) {
  const around = bowelSurface(kind, t, a + 0.001).sub(bowelSurface(kind, t, a - 0.001));
  const along = bowelSurface(kind, t + 0.001, a).sub(bowelSurface(kind, t - 0.001, a));
  return around.cross(along).normalize();
}

export function bowelWallGeometry(kind) {
  const sides = kind === 'small-intestine' ? 128 : 112;
  const rings = kind === 'small-intestine' ? 156 : 128;
  const positions = [],
    uv = [],
    indices = [];
  for (let j = 0; j <= rings; j++)
    for (let i = 0; i <= sides; i++) {
      const p = bowelSurface(kind, j / rings, (i / sides) * Math.PI * 2);
      positions.push(p.x, p.y, p.z);
      uv.push((i / sides) * 3, (j / rings) * 7);
      if (j < rings && i < sides) {
        const a = j * (sides + 1) + i,
          b = a + sides + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 0.4;
  return geometry;
}

export function bowelScale(kind, z, time) {
  if (kind === 'anus') return 1 + 0.008 * Math.sin(time * 0.7 + z);
  const waveZ = 3 - ((time * 1.35) % 25);
  const amplitude = kind === 'small-intestine' ? 0.065 : kind === 'large-intestine' ? 0.045 : 0.035;
  return 1 - amplitude * Math.exp(-Math.pow((z - waveZ) / 1.3, 2));
}

export function bowelWarp(kind) {
  if (kind === 'anus') return 'transformed.xy *= 1.0 + 0.008 * sin(tissueTime * 0.7 + position.z);';
  const amplitude = kind === 'small-intestine' ? 0.065 : kind === 'large-intestine' ? 0.045 : 0.035;
  return `float bowelWave = 3.0 - mod(tissueTime * 1.35, 25.0); transformed.xy *= 1.0 - ${amplitude} * exp(-pow((position.z - bowelWave) / 1.3, 2.0));`;
}

function particles(parent, count, color, radius = 0.045) {
  const mesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(radius, 8, 6),
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.48,
      emissive: color,
      emissiveIntensity: 0.15,
    }),
    count,
  );
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

export function buildBowelDetails(kind, group, material, makeLabel) {
  const details = {};
  if (kind === 'small-intestine') {
    const geometry = new THREE.CapsuleGeometry(0.044, 0.22, 3, 5);
    const vertices = geometry.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const h = (vertices.getY(i) + 0.154) / 0.308,
        taper = 1.15 - h * 0.4;
      vertices.setXYZ(
        i,
        vertices.getX(i) * taper + 0.01 * Math.sin(h * Math.PI),
        vertices.getY(i),
        vertices.getZ(i) * taper,
      );
    }
    geometry.computeVertexNormals();
    const villi = new THREE.InstancedMesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: 0xdfa096, roughness: 0.58 }),
      28 * 56,
    );
    villi.name = 'Absorbing villi';
    villi.frustumCulled = false;
    villi.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const dummy = new THREE.Object3D(),
      color = new THREE.Color();
    let index = 0;
    for (let row = 0; row < 28; row++)
      for (let col = 0; col < 56; col++) {
        const t = 0.09 + ((row + 0.22 * Math.sin(index * 1.97)) / 27) * 0.72,
          angle = ((col + (row % 2) * 0.5 + 0.3 * Math.sin(index * 3.7)) / 56) * Math.PI * 2;
        const normal = inward(kind, t, angle),
          height = 0.85 + 0.35 * (0.5 + 0.5 * Math.sin(index * 12.9898));
        dummy.position.copy(bowelSurface(kind, t, angle)).addScaledVector(normal, 0.12 * height);
        dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
        dummy.scale.set(1, height, 1);
        dummy.updateMatrix();
        villi.setMatrixAt(index, dummy.matrix);
        color.setHSL(0.045, 0.28, 0.67 + 0.05 * Math.sin(index * 1.7));
        villi.setColorAt(index, color);
        index++;
      }
    group.add(villi);
    details.villi = villi;
    details.villiBase = villi.instanceMatrix.array.slice();
    details.nutrients = particles(group, 56, 0xf4d179);
    details.nutrients.name = 'Nutrients absorbed through the wall';
    details.bile = particles(group, 16, 0xa6ce78, 0.037);
    details.bile.name = 'Bile entering the intestine';
    details.juices = particles(group, 16, 0xc5e7e6, 0.037);
    details.juices.name = 'Pancreatic juices entering the intestine';
    const inlet = bowelSurface(kind, 0.27, 0.33),
      inletNormal = inward(kind, 0.27, 0.33);
    details.inlet = inlet.clone().addScaledVector(inletNormal, 0.06);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.045, 8, 32), material(0xf1b9a6));
    rim.position.copy(details.inlet);
    rim.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), inletNormal);
    group.add(rim);
    makeLabel('Villi', [-1.25, 0.75, -4], group);
    makeLabel('Nutrients → body', [1.2, -0.2, -5.2], group);
    makeLabel(
      'Digestive juices',
      details.inlet
        .clone()
        .add(new THREE.Vector3(-0.25, 0.45, 0.3))
        .toArray(),
      group,
    );
  } else if (kind === 'large-intestine') {
    details.water = particles(group, 56, 0x83d9ed);
    details.water.name = 'Water absorbed through the colon wall';
    makeLabel('Water → body', [1.2, 0.25, -4.8], group);
    makeLabel('Segmented wall', [-1.4, 0.9, -5.2], group);
  } else if (kind === 'rectum') {
    makeLabel('Stored waste', [0.9, -0.7, -3.2], group);
    makeLabel('To the anus', [0.15, 0.1, -10.4], group);
  } else {
    details.rings = [];
    for (const z of [-3.7, -6.45]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.27, 16, 96), material(0xf0baa9));
      ring.position.z = z;
      ring.name = z > -4 ? 'Internal anal sphincter' : 'External anal sphincter';
      group.add(ring);
      details.rings.push(ring);
    }
    makeLabel('Muscle rings', [0.9, 0.6, -3.1], group);
    const beyond = new THREE.Mesh(
      new THREE.SphereGeometry(40, 32, 20),
      new THREE.MeshBasicMaterial({
        color: 0xdde9e1,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    );
    beyond.position.z = -11;
    beyond.renderOrder = -2;
    beyond.name = 'Outside the body';
    group.add(beyond);
    details.beyond = beyond;
    details.exitCaption = makeLabel('You are outside the body', [0, 0.2, -14], group);
    details.exitCaption.scale.set(2.4, 0.47, 1);
    details.exitCaption.visible = false;
  }
  return details;
}

function absorb(mesh, kind, p, time, cameraZ, dummy) {
  for (let i = 0; i < mesh.count; i++) {
    const phase = (i / mesh.count + time * 0.11) % 1,
      angle = i * 2.399963;
    const z = cameraZ - 2.3 - (i % 6) * 0.22;
    const t = THREE.MathUtils.clamp((4 - z) / (kind === 'small-intestine' ? 26 : 25), 0.08, 0.83);
    const end = bowelSurface(kind, t, angle, particleEnd),
      factor = bowelScale(kind, end.z, time);
    end.x *= factor;
    end.y *= factor;
    const start = particleStart.set(0.2 * Math.cos(angle), -0.75 + 0.1 * Math.sin(angle), z);
    dummy.position.lerpVectors(start, end, phase);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(Math.max(0.001, 0.9 * Math.sin(Math.PI * phase)));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.visible = kind === 'large-intestine' || p > 0.15;
}

export function renderBowel(kind, s, p, time, position, dummy) {
  const d = s.details;
  if (d.villi && d.villiSignal !== Math.floor(time * 30)) {
    d.villiSignal = Math.floor(time * 30);
    const base = d.villiBase,
      a = d.villi.instanceMatrix.array;
    for (let i = 0; i < base.length; i += 16) {
      const scale = bowelScale(kind, base[i + 14], time);
      for (let j = 0; j < 16; j++) a[i + j] = base[i + j] * (j % 4 < 2 ? scale : 1);
    }
    d.villi.instanceMatrix.needsUpdate = true;
  }
  if (d.nutrients) absorb(d.nutrients, kind, p, time, position.z, dummy);
  if (d.water) absorb(d.water, kind, p, time, position.z, dummy);
  if (d.bile)
    for (const [mesh, offset] of [
      [d.bile, 0],
      [d.juices, 0.25],
    ]) {
      mesh.visible = p < 0.36;
      for (let i = 0; i < mesh.count; i++) {
        const t = (i / mesh.count + time * 0.16 + offset) % 1;
        dummy.position.copy(d.inlet).lerp(mixingPoint, t);
        dummy.position.y += Math.sin(t * Math.PI) * 0.1;
        dummy.scale.setScalar(0.75);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  if (d.rings) {
    for (let i = 0; i < d.rings.length; i++) {
      const open = THREE.MathUtils.smoothstep(p, i === 0 ? 0.12 : 0.34, i === 0 ? 0.45 : 0.7);
      d.rings[i].scale.set(1 + open * 0.12, 0.98 + open * 0.12, 1);
    }
    d.exitCaption.visible = p > 0.85;
  }
  const solid = kind === 'large-intestine' || kind === 'rectum' || kind === 'anus';
  s.food.visible = kind !== 'anus' || p < 0.9;
  for (let i = 0; i < s.food.count; i++) {
    const angle = i * 2.399963,
      f = i / s.food.count;
    const compact = kind === 'large-intestine' ? 1 - p * 0.7 : 0.3;
    dummy.position.set(
      Math.cos(angle) * (solid ? 0.36 * compact : 0.35),
      -0.8 + Math.sin(angle) * (solid ? 0.15 * compact : 0.16),
      position.z - 1.9 - f * (solid ? 0.65 + compact : 3),
    );
    dummy.rotation.set(solid ? 0 : angle, 0.2 * Math.sin(angle), angle * 0.1);
    const scale = solid ? 1.2 + (kind === 'large-intestine' ? p * 0.9 : 0.8) : 0.75 * (1 - p * 0.4);
    dummy.scale.set(scale, scale * 0.75, solid ? scale * 1.9 : scale);
    dummy.updateMatrix();
    s.food.setMatrixAt(i, dummy.matrix);
  }
  s.food.instanceMatrix.needsUpdate = true;
  s.bubbles.visible = !solid;
  if (!solid) {
    for (let i = 0; i < s.bubbles.count; i++) {
      const phase = (i / s.bubbles.count + time * 0.025) % 1;
      dummy.position.set(
        Math.sin(i * 2.4) * 0.65,
        -0.95 + phase * 0.65,
        position.z - 1.5 - (i % 6) * 0.5,
      );
      dummy.scale.setScalar(0.5 + phase * 0.3);
      dummy.updateMatrix();
      s.bubbles.setMatrixAt(i, dummy.matrix);
    }
    s.bubbles.instanceMatrix.needsUpdate = true;
  }
}

export function bowelProcess(kind, p) {
  if (kind === 'small-intestine')
    return p < 0.2
      ? 'Bile and pancreatic juices mix with the food.'
      : 'Gold particles: nutrients pass through the villi into your body.';
  if (kind === 'large-intestine')
    return 'Blue particles: water passes into your body. Waste becomes firmer.';
  if (kind === 'rectum')
    return p < 0.5
      ? 'Solid waste is stored here.'
      : 'Muscles move the waste towards the anal canal.';
  if (kind === 'anus')
    return p < 0.75
      ? 'The muscle rings open as the waste approaches the exit.'
      : 'You are leaving the body with the remaining waste.';
  return '';
}
