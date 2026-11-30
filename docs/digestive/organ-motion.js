// Small breathing-related shifts and slow tissue contractions, for exploration only.
// Mesh pivots stay fixed so controller tracking and anatomical snap targets remain exact.
export class OrganMotion {
  constructor(parts) {
    this.surfaces = [];
    this.active = false;
    this.time = 0;
    this.accumulator = 0;
    for (const [id, part] of parts) {
      if (['mouth', 'rectum', 'anus'].includes(id)) continue;
      part.traverse((mesh) => {
        if (!mesh.isMesh) return;
        mesh.geometry.computeBoundingBox();
        this.surfaces.push({
          id,
          mesh,
          base: mesh.geometry.attributes.position.array.slice(),
          bounds: mesh.geometry.boundingBox.clone(),
        });
      });
    }
  }
  update(dt, enabled) {
    if (!enabled) {
      if (this.active) this.reset();
      return;
    }
    this.active = true;
    this.time += dt;
    this.accumulator += dt;
    if (this.accumulator < 1 / 30) return;
    this.accumulator = 0;
    const breathing = Math.sin((this.time * Math.PI * 2) / 5);
    for (const { id, mesh, base, bounds } of this.surfaces) {
      const position = mesh.geometry.attributes.position;
      const height = Math.max(0.01, bounds.max.y - bounds.min.y);
      for (let i = 0; i < position.count; i++) {
        const x = base[i * 3],
          y = base[i * 3 + 1],
          z = base[i * 3 + 2];
        let factor = 1,
          lift = breathing * 0.0009;
        if (id === 'stomach') factor += 0.018 * Math.sin(this.time * 0.9 + y * 28);
        else if (id.includes('intestine'))
          factor += 0.017 * Math.sin(this.time * 0.7 + y * 32 + x * 20);
        else if (id === 'esophagus') {
          const wave = (this.time % 9) / 2.5;
          if (wave < 1)
            factor -=
              0.045 * Math.exp(-Math.pow((y - bounds.min.y) / height - (1 - wave), 2) * 120);
          lift *= 0.4;
        }
        position.setXYZ(i, x * factor, y + lift, z * factor);
      }
      position.needsUpdate = true;
    }
  }
  reset() {
    for (const { mesh, base } of this.surfaces) {
      mesh.geometry.attributes.position.array.set(base);
      mesh.geometry.attributes.position.needsUpdate = true;
    }
    this.active = false;
    this.accumulator = 0;
  }
}
