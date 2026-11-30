import * as T from 'three';
import type { Actor } from '../../../../packages/shared/src/protocol.ts';
import type { Palette } from '../../../../packages/shared/src/tuning.ts';
import { anatomy, looks } from './dragon.ts';

const sphere = new T.SphereGeometry(1, 10, 7);
const wingShape = new T.Shape();
wingShape.moveTo(0, 0);
wingShape.lineTo(2.2, -.85);
wingShape.lineTo(5.9, .60);
wingShape.lineTo(4.25, 1.42);
wingShape.lineTo(4.4, 2.26);
wingShape.lineTo(2.71, 2.05);
wingShape.lineTo(2.32, 2.83);
wingShape.lineTo(0, 1.70);
wingShape.closePath();
const wingMesh = new T.ShapeGeometry(wingShape).rotateX(Math.PI / 2);
const materials = new Map<string, T.MeshStandardMaterial>();
function tint(hex: string) {
  let mat = materials.get(hex);
  if (!mat) {
    mat = new T.MeshStandardMaterial({ color: hex, roughness: .86, side: T.DoubleSide });
    materials.set(hex, mat);
  }
  return mat;
}

export class DistantDragon {
  readonly root = new T.Group();
  private readonly wings: T.Mesh[];
  private readonly legs: T.Mesh[];
  private readonly shape;

  constructor(palette: Palette) {
    const look = looks[palette];
    this.shape = anatomy[palette];
    const body = tint(look.body);
    const part = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
      const model = new T.Mesh(sphere, body);
      model.position.set(x, y, z);
      model.scale.set(sx, sy, sz);
      this.root.add(model);
      return model;
    };
    part(0, 1.39, .13, .72 * this.shape.ribs, .53, 1.54);
    part(0, 1.84, -1, .35, .81, .40).rotation.x = -.65;
    part(0, 2.23, -1.88, .37 * this.shape.jaw, .31, .67);
    part(0, 1.04, 2.32, .31, .30, 1.61 * this.shape.tail).rotation.x = .22;
    this.legs = [-1, 1].flatMap(side => [-.64, .82].map(z => part(side * .54, .74, z, .26, .71, .33)));
    this.wings = [-1, 1].map(side => {
      const wing = new T.Mesh(wingMesh, tint(look.wing));
      wing.scale.x = side;
      wing.position.set(side * .24, 1.7, -.3);
      this.root.add(wing);
      return wing;
    });
  }
  update(a: Actor, _dt: number, time: number) {
    const flying = a.mode !== 'ground' && a.mode !== 'swim';
    this.root.position.set(a.x, a.y, a.z);
    this.root.rotation.set(a.pitch * .45, -a.yaw, a.bank * .55, 'YXZ');
    this.root.scale.setScalar(a.scale);
    const flap = flying && a.mode === 'flight' ? Math.sin(time * 9 + a.x * .15) * .43 : .06;
    this.wings.forEach((wing, i) => {
      wing.scale.x = (i ? 1 : -1) * (flying ? 1 : .25) * this.shape.span * (1 - (i ? a.injuries?.right ?? 0 : a.injuries?.left ?? 0) * .42);
      wing.rotation.z = (i ? 1 : -1) * (flying ? flap : .95);
    });
    this.legs.forEach((leg, i) => {
      leg.rotation.x = flying ? .82 : Math.sin(time * Math.max(1, Math.hypot(a.vx, a.vz)) + i * Math.PI * .8) * .24;
    });
  }
  dispose() { this.root.removeFromParent(); }
}
