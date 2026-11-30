import * as T from 'three';
import type { IslandView } from '../../../../packages/shared/src/protocol.ts';
import { terrainHeight } from '../../../../packages/shared/src/world.ts';

const count = 36;
export class FieldView {
  private readonly prints;
  private readonly ripple;
  private readonly matrix = new T.Object3D();
  private readonly color = new T.Color();

  constructor(scene: T.Scene) {
    const shape = new T.Shape();
    shape.moveTo(0, -.53);
    shape.lineTo(.24, -.30);
    shape.lineTo(.14, .41);
    shape.lineTo(-.04, .48);
    shape.lineTo(-.22, .21);
    shape.lineTo(-.21, -.25);
    shape.closePath();
    this.prints = new T.InstancedMesh(new T.ShapeGeometry(shape).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ transparent: true, opacity: .55, depthWrite: false, polygonOffset: true,
        polygonOffsetFactor: -1, side: T.DoubleSide }), count * 2);
    this.prints.count = 0;
    this.prints.frustumCulled = false;
    scene.add(this.prints);
    const buffer = new T.BufferGeometry();
    const positions = new T.Float32BufferAttribute(new Float32Array(8 * 32 * 6), 3);
    buffer.setAttribute('position', positions.setUsage(T.DynamicDrawUsage));
    this.ripple = new T.LineSegments(buffer, new T.LineBasicMaterial({ color: 0xe3d7a1,
      transparent: true, opacity: .28, depthWrite: false }));
    this.ripple.frustumCulled = false;
    scene.add(this.ripple);
  }

  update(field?: IslandView) {
    const tracks = field?.tracks.slice(-count) ?? [];
    this.prints.count = tracks.length * 2;
    tracks.forEach((mark, i) => {
      const s = mark.weight * .53, fade = Math.max(.08, 1 - mark.age / 24);
      for (let side = 0; side < 2; side++) {
        const dx = Math.cos(mark.yaw) * s * (side ? .32 : -.32), dz = Math.sin(mark.yaw) * s * (side ? .32 : -.32);
        this.matrix.position.set(mark.x + dx, terrainHeight(mark.x + dx, mark.z + dz) + .045, mark.z + dz);
        this.matrix.rotation.set(0, -mark.yaw, 0);
        this.matrix.scale.set(s, s, s * (side ? .65 : 1));
        this.matrix.updateMatrix();
        this.prints.setMatrixAt(i * 2 + side, this.matrix.matrix);
        this.prints.setColorAt(i * 2 + side, this.color.setHSL(.118, .35, .46 - fade * .33));
      }
    });
    if (tracks.length) {
      this.prints.instanceMatrix.needsUpdate = true;
      if (this.prints.instanceColor) this.prints.instanceColor.needsUpdate = true;
    }
    const lines = this.ripple.geometry.getAttribute('position');
    let index = 0;
    for (const event of field?.roars.slice(-8) ?? []) {
      if (event.age > 1.9) continue;
      const radius = 1.8 + event.age * (12 + Math.sqrt(event.scale) * 7);
      for (let i = 0; i < 32; i++) for (const p of [i, i + .72]) {
        const angle = p * Math.PI * 2 / 32;
        lines.setXYZ(index++, event.x + Math.sin(angle) * radius, event.y + 1.1 + event.age * .45,
          event.z + Math.cos(angle) * radius);
      }
    }
    lines.needsUpdate = true;
    this.ripple.geometry.setDrawRange(0, index);
  }
}
