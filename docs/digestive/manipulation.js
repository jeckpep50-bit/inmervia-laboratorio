import * as THREE from 'three';

export const SPREAD_POSITIONS = {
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
export class Manipulation {
  constructor(actor, ghosts, holds, onFit, onGuide = () => {}) {
    Object.assign(this, { actor, ghosts, holds, onFit, onGuide });
    this.transitions = new Map();
  }
  release(part) {
    this.transitions.delete(part);
    for (const [index, held] of this.holds)
      if (held === part) {
        this.actor.attach(part);
        this.holds.delete(index);
      }
  }
  resetPart(part) {
    this.release(part);
    this.actor.attach(part);
    const home = part.userData.home;
    part.position.copy(home.position);
    part.quaternion.copy(home.quaternion);
    part.scale.copy(home.scale);
    part.userData.assembled = true;
    this.ghosts.get(part.userData.id).visible = false;
    this.guide(part, false);
  }
  pickup(part, grip, index, hitPoint, hand) {
    if (this.holds.has(index)) this.release(this.holds.get(index));
    this.release(part);
    const near = grip.getWorldPosition(new THREE.Vector3()).distanceTo(hitPoint) < 0.14;
    grip.attach(part);
    this.holds.set(index, part);
    part.userData.assembled = false;
    this.ghosts.get(part.userData.id).visible = true;
    if (!near)
      this.transitions.set(part, {
        type: 'pickup',
        elapsed: 0,
        duration: 0.18,
        from: part.position.clone(),
        to: new THREE.Vector3(hand === 'left' ? 0.025 : -0.025, 0.045, -0.05),
      });
    return near;
  }
  fitDistance(part) {
    const homeWorld = this.actor.localToWorld(part.userData.home.position.clone());
    return part.getWorldPosition(new THREE.Vector3()).distanceTo(homeWorld);
  }
  fitRange(part) {
    return THREE.MathUtils.clamp(part.userData.radius * 0.45, 0.035, 0.08);
  }
  guide(part, ready) {
    if (part.userData.fitReady === ready) return false;
    const ghost = this.ghosts.get(part.userData.id);
    ghost.traverse((mesh) => {
      if (mesh.isMesh) {
        mesh.material.color.set(ready ? 0x55bc8a : 0x83a396);
        mesh.material.opacity = ready ? 0.36 : 0.1;
      }
    });
    part.userData.fitReady = ready;
    return true;
  }
  trySnap(part, index = null) {
    if (this.fitDistance(part) > this.fitRange(part)) {
      this.guide(part, false);
      return false;
    }
    this.release(part);
    this.actor.attach(part);
    const home = part.userData.home;
    this.transitions.set(part, {
      type: 'snap',
      elapsed: 0,
      duration: 0.18,
      index,
      from: part.position.clone(),
      to: home.position.clone(),
      fromQuaternion: part.quaternion.clone(),
      fromScale: part.scale.clone(),
    });
    this.guide(part, true);
    return true;
  }
  update(dt) {
    for (const [part, transition] of this.transitions) {
      transition.elapsed += dt;
      const progress = Math.min(1, transition.elapsed / transition.duration);
      const t = 1 - Math.pow(1 - progress, 3);
      part.position.lerpVectors(transition.from, transition.to, t);
      if (transition.type === 'snap') {
        part.quaternion.slerpQuaternions(
          transition.fromQuaternion,
          part.userData.home.quaternion,
          t,
        );
        part.scale.lerpVectors(transition.fromScale, part.userData.home.scale, t);
      }
      if (progress === 1) {
        this.transitions.delete(part);
        if (transition.type === 'snap') {
          this.resetPart(part);
          this.onFit(part.userData.id, transition.index);
        }
      }
    }
    for (const [index, part] of this.holds) {
      if (this.transitions.get(part)?.type === 'pickup') continue;
      const ready = this.fitDistance(part) <= this.fitRange(part);
      if (this.guide(part, ready) && ready) this.onGuide(part.userData.id, index);
    }
  }
}
