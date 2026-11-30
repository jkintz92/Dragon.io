import * as T from 'three';
import type { Actor, Food } from '../../../../packages/shared/src/protocol.ts';
import type { Wildlife } from '../../../../packages/shared/src/survival.ts';
import { DragonView } from './dragon.ts';

const sphere = new T.SphereGeometry(1, 12, 8);
const cone = new T.ConeGeometry(1, 1, 10);
const horn = new T.TorusGeometry(.35, .12, 7, 15, Math.PI * 1.72);
const tuft = new T.IcosahedronGeometry(1, 1);
const skins = {
  rabbit: ['#82715d', '#cfb797', '#564636'],
  sheep: ['#bcb4a4', '#786a5b', '#8a7350'],
  cattle: ['#69503c', '#3b3328', '#dad0b2'],
  wolf: ['#695f55', '#9d9787', '#382f2a'],
  goat: ['#c3bbac', '#8b8172', '#5d5144'],
  deer: ['#9b603b', '#d1a77e', '#635040'],
  boar: ['#645448', '#402e28', '#dcccb0'],
  drake: ['#536944', '#ac9668', '#394b37'],
  wyvern: ['#68586e', '#aba18c', '#4d424b']
};
const wingOutline = new T.Shape();
wingOutline.moveTo(0, 0); wingOutline.lineTo(2.1, -1.0); wingOutline.lineTo(5.9, .28);
wingOutline.lineTo(4.58, .8); wingOutline.lineTo(4.36, 1.8); wingOutline.lineTo(2.61, 1.59);
wingOutline.lineTo(2.20, 2.54); wingOutline.lineTo(0, 1.45);
const wing = new T.ShapeGeometry(wingOutline).rotateX(Math.PI / 2);
const feather = new T.MeshStandardMaterial({ color: 0x81708a, side: T.DoubleSide, flatShading: true });
const mats = new Map<string, T.MeshStandardMaterial>();
function paint(color: string) {
  const cached = mats.get(color);
  if (cached) return cached;
  const mat = new T.MeshStandardMaterial({ color, roughness: .91 });
  mats.set(color, mat);
  return mat;
}
function piece(parent: T.Object3D, geo: T.BufferGeometry, color: string, x: number, y: number, z: number,
  sx: number, sy: number, sz: number) {
  const m = new T.Mesh(geo, paint(color));
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  parent.add(m);
  return m;
}

export class AnimalView {
  readonly root = new T.Group();
  private readonly body = new T.Group();
  private readonly head = new T.Group();
  private readonly legs: T.Group[] = [];
  private readonly wings: T.Mesh[] = [];
  private stride = 0;

  constructor(readonly kind: Wildlife) {
    const [coat, accent, detail] = skins[kind];
    const rabbit = kind === 'rabbit', cattle = kind === 'cattle', sheep = kind === 'sheep';
    const reptile = kind === 'drake' || kind === 'wyvern';
    const leg = rabbit ? .61 : kind === 'deer' ? 1.43 : reptile ? .65 : kind === 'wolf' ? .94 : 1.02;
    const height = leg + (rabbit ? .33 : .38);
    this.root.add(this.body);
    const profile = sheep ? tuft : sphere;
    piece(this.body, profile, coat, 0, height, .1, cattle ? .64 : .47, cattle ? .63 : .48, cattle || reptile || kind === 'boar' ? 1.11 : .86);
    piece(this.body, profile, coat, 0, height + .07, -.48, cattle ? .58 : .41, .49, .54);
    piece(this.body, sphere, accent, 0, height + .23, -.63, .36, .45, .50).rotation.x = -.36;
    this.body.add(this.head);
    this.head.position.set(0, height + .29, -.98);
    piece(this.head, sphere, coat, 0, .04, 0, .35, .29, .36);
    piece(this.head, sphere, accent, 0, -.08, -.28, cattle || kind === 'boar' ? .35 : .24, .17, reptile ? .49 : .35);
    piece(this.head, sphere, '#322d27', 0, -.055, -.57, .13, .08, .075);
    for (const side of [-1, 1]) {
      piece(this.head, sphere, '#221e19', side * .285, .13, -.13, .063, .074, .08);
      const ear = piece(this.head, rabbit || kind === 'wolf' ? cone : sphere, accent, side * .25,
        rabbit ? .52 : .24, .09, .13, rabbit ? .81 : .34, .10);
      ear.rotation.z = side * (rabbit || kind === 'wolf' ? -.29 : -1.05);
      ear.rotation.x = rabbit ? .27 : .05;
      if (cattle) {
        const tip = piece(this.head, cone, detail, side * .37, .32, .13, .14, .59, .12);
        tip.rotation.z = -side * .91;
      } else if (kind === 'goat' || kind === 'deer' || reptile) {
        const tip = piece(this.head, cone, detail, side * .26, .46, .18, .10, kind === 'deer' ? .85 : .48, .11);
        tip.rotation.x = .42;
        tip.rotation.z = -side * .33;
        if (kind === 'deer') {
          const branch = piece(this.head, cone, detail, side * .39, .61, .29, .073, .43, .08);
          branch.rotation.x = .68;
          branch.rotation.z = -side * .85;
        }
      } else if (kind === 'boar') {
        const tusk = piece(this.head, cone, detail, side * .27, -.05, -.45, .093, .33, .10);
        tusk.rotation.x = -.56;
      } else if (sheep) {
        piece(this.head, horn, detail, side * .32, .11, .14, .78, .95, .65).rotation.y = Math.PI / 2;
      }
      if (kind === 'wyvern') {
        const membrane = new T.Mesh(wing, feather);
        membrane.position.set(side * .24, height + .24, -.41);
        membrane.scale.x = side;
        this.body.add(membrane);
        this.wings.push(membrane);
      }
      for (const back of (kind === 'wyvern' ? [true] : [false, true])) {
        const joint = new T.Group();
        this.body.add(joint);
        joint.position.set(side * (back ? .35 : .31), height - .19, back ? .59 : -.49);
        this.legs.push(joint);
        piece(joint, sphere, coat, 0, -.23, back && rabbit ? .12 : 0,
          back && rabbit ? .245 : .17, .36, back && rabbit ? .30 : .16);
        piece(joint, sphere, accent, 0, -leg * .63, back && rabbit ? .20 : 0, .11, leg * .38, .085);
        piece(joint, sphere, detail, 0, -leg * .94, back && rabbit ? .1 : -.07, .125, .09, .166);
      }
    }
    const tail = piece(this.body, sphere, rabbit ? '#ded2b2' : coat, 0, height + .13, reptile ? 1.62 : .92, reptile ? .30 : .18, .19, reptile ? 1.28 : rabbit ? .23 : .57);
    if (!rabbit) tail.rotation.x = .56;
  }

  update(actor: Actor, dt: number, time: number) {
    const speed = Math.hypot(actor.vx, actor.vz);
    this.stride += speed * dt * (this.kind === 'rabbit' ? 4.1 : 2.8);
    this.root.position.set(actor.x, actor.y, actor.z);
    this.root.rotation.set(actor.pitch || 0, -actor.yaw, 0, 'YXZ');
    this.root.scale.setScalar(actor.scale);
    this.body.position.y = Math.abs(Math.sin(this.stride)) * Math.min(.16, speed * .025) + actor.hit * .11;
    this.head.rotation.x = actor.bite * -.37 + Math.sin(time * 2 + actor.x) * .075;
    this.wings.forEach((part, i) => { part.rotation.z = (i ? 1 : -1) * Math.sin(time * 8 + actor.x * .07) * .52; });
    this.legs.forEach((leg, i) => {
      const phase = this.kind === 'rabbit' ? i % 2 : i === 0 || i === 3;
      leg.rotation.x = this.kind === 'wyvern' ? .60 : Math.sin(this.stride + (phase ? Math.PI : 0)) * Math.min(.67, speed * .11);
    });
  }

  rest(food: Food) {
    this.root.position.set(food.x, food.y + food.scale * .41, food.z);
    this.root.rotation.set(.1, .8, 1.37);
    const fraction = food.initial > 0 ? food.amount / food.initial : 0;
    this.root.scale.setScalar(food.scale * (.72 + .28 * Math.sqrt(fraction)));
    this.head.rotation.x = -.2;
    for (const leg of this.legs) leg.rotation.x = .28;
  }

  dispose() { this.root.removeFromParent(); }
}

class ForageView {
  readonly root = new T.Group();
  constructor() {
    for (const [x, z, scale] of [[-.34, .17, .36], [.22, -.18, .42], [.38, .24, .26], [.00, .45, .24]]) {
      piece(this.root, tuft, '#697d42', x, .16, z, scale, .2, scale);
      piece(this.root, sphere, '#d4a168', x, .30, z, .10, .088, .10);
    }
  }
  rest(food: Food) {
    this.root.position.set(food.x, food.y, food.z);
    this.root.scale.setScalar(.64 + .36 * (food.amount / food.initial));
  }
  dispose() { this.root.removeFromParent(); }
}

export class RemainsView {
  readonly root: T.Group;
  private readonly model: AnimalView | DragonView | ForageView;
  private previous?: Food;

  constructor(food: Food) {
    this.model = food.kind === 'dragon' ? new DragonView(food.palette, 'dragon') : food.kind === 'forage' ? new ForageView() : new AnimalView(food.kind);
    this.root = this.model.root;
    this.update(food);
  }

  update(food: Food) {
    const prior = this.previous;
    if (prior && prior.amount === food.amount && prior.x === food.x && prior.y === food.y && prior.z === food.z) return;
    this.previous = food;
    if (!(this.model instanceof DragonView)) this.model.rest(food);
    else this.model.update({ ...food, yaw: -1.1, pitch: 0, bank: 0, mode: 'ground', vx: 0, vy: 0, vz: 0,
      kind: 'dragon', palette: food.palette, breath: false, breathPitch: 0, breathLength: 0,
      feeding: false, bite: 0, hit: 0, alive: false,
      scale: food.scale * (.84 + .16 * Math.sqrt(food.initial > 0 ? food.amount / food.initial : 0)) }, 0, 0);
  }

  dispose() { this.model.dispose(); }
}

