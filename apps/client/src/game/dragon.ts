import * as T from 'three';
import type { Actor } from '../../../../packages/shared/src/protocol.ts';
import type { Palette } from '../../../../packages/shared/src/tuning.ts';
import { COMBAT } from '../../../../packages/shared/src/tuning.ts';
import { clamp, lerp, randomFrom } from '../../../../packages/shared/src/world.ts';

export const looks = {
  ember: { body: '#914c37', shadow: '#472923', belly: '#bf9064', wing: '#a96647', eye: '#ffc66a', flame: '#ff9940' },
  jade: { body: '#5e794c', shadow: '#303b28', belly: '#b9a574', wing: '#a19a55', eye: '#edcb66', flame: '#ffc55f' },
  storm: { body: '#566c8b', shadow: '#282f48', belly: '#9fa8aa', wing: '#6b789e', eye: '#bde9fe', flame: '#83d7ff' },
  ash: { body: '#4b4d53', shadow: '#2a2e36', belly: '#81808c', wing: '#6f6071', eye: '#f3bb6a', flame: '#ffa45b' },
  frost: { body: '#b1c4c9', shadow: '#7a929d', belly: '#dae3e2', wing: '#9cabb6', eye: '#b2e9ff', flame: '#b9e8ff' }
};

const V = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
const up = V(0, 1, 0);
const cylinder = new T.CylinderGeometry(0.48, 0.62, 1, 8);
const ball = new T.SphereGeometry(1, 14, 10);
const fang = new T.ConeGeometry(1, 1, 7);
const spine = new T.ConeGeometry(1, 1, 3);
const materialCache = new Map<string, T.MeshStandardMaterial>();
function surface(color: string, texture = false, wing = false) {
  const key = color + '/' + texture + '/' + wing;
  const existing = materialCache.get(key);
  if (existing) return existing;
  const mat = new T.MeshStandardMaterial({ color, roughness: wing ? .72 : .9, side: wing ? T.DoubleSide : T.FrontSide,
    vertexColors: wing });
  if (texture) {
    mat.onBeforeCompile = shader => {
      shader.vertexShader = 'varying vec2 skinUV;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nskinUV=uv;');
      shader.fragmentShader = 'varying vec2 skinUV;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 g=skinUV*vec2(28.,16.);
        g.x+=mod(floor(g.y),2.)*.5;
        vec2 p=fract(g)-.5;
        float ridge=smoothstep(.37,.48,length(vec2(p.x,p.y*.85)));
        float variation=fract(sin(dot(floor(g),vec2(43.13,31.72)))*15418.285);
        diffuseColor.rgb*=.93+variation*.18-ridge*.21;`);
    };
    mat.customProgramCacheKey = () => 'dragon-scales';
  }
  materialCache.set(key, mat);
  return mat;
}

function mesh(parent: T.Object3D, geometry: T.BufferGeometry, mat: T.Material | T.Material[], at: T.Vector3, scale: T.Vector3) {
  const m = new T.Mesh(geometry, mat);
  m.position.copy(at);
  m.scale.copy(scale);
  m.castShadow = true;
  parent.add(m);
  return m;
}

function loft(parent: T.Object3D, mat: T.Material, rings: number, sides: number, twoTone?: T.Material) {
  const geo = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(rings * (sides + 1) * 3), 3).setUsage(T.DynamicDrawUsage);
  const uv: number[] = [], indices: number[] = [];
  for (let r = 0; r < rings; r++) {
    for (let k = 0; k <= sides; k++) {
      uv.push(k / sides, r / (rings - 1));
      if (r === rings - 1 || k === sides) continue;
      const i = r * (sides + 1) + k;
      const next = i + sides + 1;
      geo.addGroup(indices.length, 6, twoTone && Math.sin((k + 0.5) * Math.PI * 2 / sides) < -.45 ? 1 : 0);
      indices.push(i, next, i + 1, next, next + 1, i + 1);
    }
  }
  const end = (rings - 1) * (sides + 1);
  const caps = indices.length;
  for (let i = 1; i < sides - 1; i++) indices.push(0, i, i + 1, end, end + i + 1, end + i);
  geo.addGroup(caps, indices.length - caps, 0);
  // Merge adjacent material runs into a small number of draw calls.
  if (twoTone) {
    const sorted = [0, 1].map(i => geo.groups.filter(g => g.materialIndex === i)
      .flatMap(g => indices.slice(g.start, g.start + g.count)));
    geo.clearGroups();
    geo.addGroup(0, sorted[0].length, 0);
    geo.addGroup(sorted[0].length, sorted[1].length, 1);
    geo.setIndex(sorted.flat());
  } else {
    geo.clearGroups();
    geo.setIndex(indices);
  }
  geo.setAttribute('position', positions);
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  const model = mesh(parent, geo, twoTone ? [mat, twoTone] : mat, V(0, 0, 0), V(1, 1, 1));
  model.frustumCulled = false;
  const p = V(0, 0, 0), tangent = p.clone(), horizontal = p.clone(), vertical = p.clone();
  return (path: T.Vector3[], widths: number[], heights: number[]) => {
    const curve = new T.CatmullRomCurve3(path, false, 'catmullrom', .46);
    for (let r = 0; r < rings; r++) {
      const t = r / (rings - 1);
      curve.getPoint(t, p);
      curve.getTangent(t, tangent);
      horizontal.crossVectors(tangent, up).normalize();
      if (horizontal.lengthSq() < .001) horizontal.set(1, 0, 0);
      vertical.crossVectors(horizontal, tangent).normalize();
      const phase = t * (widths.length - 1), i = Math.min(widths.length - 2, Math.floor(phase));
      const x = lerp(widths[i], widths[i + 1], phase - i), y = lerp(heights[i], heights[i + 1], phase - i);
      for (let k = 0; k <= sides; k++) {
        const a = k / sides * Math.PI * 2;
        const dx = Math.cos(a) * x, dy = Math.sin(a) * y;
        positions.setXYZ(r * (sides + 1) + k, p.x + horizontal.x * dx + vertical.x * dy,
          p.y + horizontal.y * dx + vertical.y * dy, p.z + horizontal.z * dx + vertical.z * dy);
      }
    }
    positions.needsUpdate = true;
    geo.computeVertexNormals();
  };
}

function limb(parent: T.Group, side: number, front: boolean, skin: T.Material, nail: T.Material) {
  const joint = loft(parent, skin, 9, 9);
  const foot = new T.Group();
  parent.add(foot);
  mesh(foot, ball, skin, V(0, .035, -.08), V(.24, .16, .34));
  for (let i = -1; i <= 1; i++) {
    mesh(foot, ball, skin, V(i * .135, -.01, -.26), V(.077, .073, .17));
    const claw = mesh(foot, fang, nail, V(i * .135, -.035, -.43), V(.048, .19, .06));
    claw.rotation.x = -1.77;
  }
  return (stride: number, lift: number, tuck: number, yGround: number) => {
    const z = front ? -.82 : 1.05;
    const ankle = V(side * (front ? .73 : .83) * (1 - .28 * tuck),
      .14 + lift + lerp(yGround, .86, tuck), z + stride + tuck * (front ? .55 : .82));
    const hip = V(side * .48, 1.59, z);
    const knee = V(side * (front ? .81 : .98), .86 + tuck * .24, z + (front ? .21 : -.52) + stride * .42);
    const fore = V(ankle.x, ankle.y + .16, ankle.z + (front ? -.07 : .33));
    joint([hip, knee, fore, ankle], front ? [.31, .23, .13, .115] : [.46, .36, .18, .12],
      front ? [.36, .24, .16, .10] : [.43, .39, .19, .10]);
    foot.position.copy(ankle);
    foot.rotation.x = tuck * .65;
  };
}

function wing(parent: T.Group, side: number, skin: T.Material, membrane: T.Material, talon: T.Material) {
  const g = new T.Group();
  g.position.set(side * .41, 1.88, -.58);
  parent.add(g);
  const spars = Array.from({ length: 7 }, () => mesh(g, cylinder, skin, V(0, 0, 0), V(1, 1, 1)));
  const thumb = mesh(g, fang, talon, V(0, 0, 0), V(.08, .29, .09));
  const positions = new T.BufferAttribute(new Float32Array((4 * 10 + 3) * 9), 3).setUsage(T.DynamicDrawUsage);
  const colors: number[] = [];
  for (let patch = 0; patch < 4; patch++) {
    for (let i = 0; i < 10; i++) {
      const edge = i === 0 || i === 9;
      colors.push(1.05, .99, .86, edge ? .56 : .88, edge ? .48 : .76, edge ? .41 : .63,
        i === 9 ? .57 : .78, i === 9 ? .49 : .65, i === 9 ? .43 : .54);
    }
  }
  colors.push(.83, .7, .57, .99, .91, .77, .89, .78, .66,
    .83, .7, .57, .89, .78, .66, .74, .59, .44, .83, .7, .57, .74, .59, .44, .69, .56, .42);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const cloth = mesh(g, geometry, membrane, V(0, 0, 0), V(1, 1, 1));
  cloth.frustumCulled = false;
  const segment = (i: number, a: T.Vector3, b: T.Vector3, thickness: number) => {
    const bone = spars[i];
    bone.position.copy(a).lerp(b, .5);
    bone.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    bone.scale.set(thickness, a.distanceTo(b), thickness);
  };
  return (open: number, flap: number, time: number) => {
    g.rotation.z = side * (lerp(.89, .08, open) + flap);
    const root = V(0, -.25, .44);
    const elbow = V(side * lerp(.36, 1.25, open), lerp(.63, .32, open), lerp(.6, -.15, open));
    const wrist = V(side * lerp(.47, 2.55, open), lerp(1.12, .62, open), lerp(1.17, -.87, open));
    const tips = [
      V(side * lerp(.56, 5.8, open), lerp(.84, -.27, open), lerp(1.94, .62, open)),
      V(side * lerp(.35, 5.22, open), lerp(.38, -.36, open), lerp(2.47, 2.03, open)),
      V(side * lerp(.29, 3.93, open), lerp(.1, -.5, open), lerp(2.72, 2.75, open)),
      V(side * lerp(.16, 2.57, open), lerp(-.02, -.43, open), lerp(2.62, 2.82, open)),
      V(side * lerp(-.01, .2, open), -.45, 1.68)
    ];
    segment(0, root, elbow, .31);
    segment(1, elbow, wrist, .22);
    thumb.position.copy(wrist).add(V(side * .02, .085, -.06));
    thumb.rotation.x = -.68;
    for (let i = 0; i < tips.length; i++) segment(i + 2, wrist, tips[i], i === 0 ? .12 : .066);
    let index = 0;
    for (let i = 0; i < 4; i++) {
      const at = (k: number) => {
        const t = k / 10, curved = Math.sin(t * Math.PI);
        const vertex = tips[i].clone().lerp(tips[i + 1], t).lerp(wrist, (.18 + i * .024) * curved);
        vertex.y -= curved * (.08 + Math.sin(time * 7 - i) * .07) * open;
        return vertex;
      };
      for (let k = 0; k < 10; k++) {
        for (const p of [wrist, at(k), at(k + 1)]) positions.setXYZ(index++, p.x, p.y, p.z);
      }
    }
    const flank = V(side * .11, -.32, 1.3);
    for (const p of [root, elbow, wrist, root, wrist, tips[4], root, tips[4], flank]) {
      positions.setXYZ(index++, p.x, p.y, p.z);
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}

function embers(parent: T.Group, tint: string) {
  const count = 90, random = randomFrom(7107);
  const seeds = Array.from({ length: count }, () => [random(), random(), random(), random()]);
  const geo = new T.BufferGeometry();
  const points = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage);
  const sizes = new T.BufferAttribute(new Float32Array(count), 1).setUsage(T.DynamicDrawUsage);
  const opacity = new T.BufferAttribute(new Float32Array(count), 1).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position', points);
  geo.setAttribute('size', sizes);
  geo.setAttribute('alpha', opacity);
  const material = new T.ShaderMaterial({
    uniforms: { tint: { value: new T.Color(tint) } },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      attribute float size, alpha; varying float a;
      void main() {
        vec4 v=modelViewMatrix*vec4(position,1.); a=alpha;
        gl_PointSize=clamp(size*680./max(1.,-v.z),2.,104.);
        gl_Position=projectionMatrix*v;
      }
    `,
    fragmentShader: `
      uniform vec3 tint; varying float a;
      void main() {
        float r=length(gl_PointCoord-.5)*2.;
        float core=1.-smoothstep(.0,.56,r);
        float halo=1.-smoothstep(.13,1.,r);
        gl_FragColor=vec4(mix(tint,vec3(1.,.94,.72),core*.8),(core*.56+halo*.42)*a);
      }
    `
  });
  const fire = new T.Points(geo, material);
  fire.frustumCulled = false;
  parent.add(fire);
  return {
    update(time: number, length: number, pitch: number) {
      fire.visible = length > 0;
      if (!fire.visible) return;
      fire.rotation.x = pitch;
      seeds.forEach(([phase, angle, a, b], i) => {
        const t = (phase + time * (1.5 + a * .42)) % 1;
        const spread = (.06 + t * 1.75) * b;
        const azimuth = angle * Math.PI * 2 + t * 3;
        points.setXYZ(i, Math.cos(azimuth) * spread, Math.sin(azimuth) * spread + t * t * .3,
          -.08 - t * Math.min(length, COMBAT.breathRange) * .99);
        sizes.setX(i, .13 + t * (.7 + a * .9));
        opacity.setX(i, (1 - t) * (.34 + b * .39));
      });
      points.needsUpdate = sizes.needsUpdate = opacity.needsUpdate = true;
    },
    dispose() { geo.dispose(); material.dispose(); }
  };
}

export class DragonView {
  readonly root = new T.Group();
  private readonly body = new T.Group();
  private readonly head = new T.Group();
  private readonly jaw = new T.Group();
  private readonly tailDecor: T.Mesh[] = [];
  private readonly firePivot = new T.Group();
  private readonly neck;
  private readonly tail;
  private readonly legs;
  private readonly wings;
  private readonly fire;
  private readonly rune: T.Mesh<T.RingGeometry, T.MeshBasicMaterial> | null;
  private gait = 0;
  private loosen = 0;
  private open = .09;
  private wingPhase = 0;
  private lastEffigy: Actor | null = null;

  constructor(readonly palette: Palette, readonly kind: 'dragon' | 'effigy') {
    const look = looks[palette];
    const decorated = kind === 'dragon';
    const skin = surface(look.body, decorated);
    const dark = surface(look.shadow, decorated);
    const under = surface(look.belly, decorated);
    const horn = surface(decorated ? '#494033' : '#716958');
    const claw = surface(decorated ? '#c9aa78' : '#716958');
    this.root.add(this.body);
    this.body.rotation.order = 'YXZ';
    const torso = loft(this.body, skin, 16, 16, under);
    torso([V(0, 1.54, -1.17), V(0, 1.61, -.68), V(0, 1.5, .38), V(0, 1.38, 1.27), V(0, 1.34, 1.6)],
      [.34, .67, .79, .61, .31], [.35, .57, .56, .49, .31]);
    this.neck = loft(this.body, skin, 14, 13, under);
    this.tail = loft(this.body, skin, 18, 12, under);
    this.legs = [-1, 1].flatMap(side => [limb(this.body, side, true, skin, claw), limb(this.body, side, false, skin, claw)]);
    this.wings = [-1, 1].map(side => wing(this.body, side, dark, surface(look.wing, false, true), horn));
    this.body.add(this.head);
    const skull = loft(this.head, skin, 12, 14, under);
    skull([V(0, .015, .36), V(0, .08, .15), V(0, .045, -.29), V(0, -.015, -.65)],
      [.27, .416, .307, .225], [.27, .31, .193, .133]);
    this.head.add(this.jaw);
    mesh(this.jaw, ball, under, V(0, -.153, -.2), V(.267, .125, .55));
    mesh(this.head, ball, dark, V(0, -.091, -.39), V(.259, .074, .36));
    const eye = new T.MeshStandardMaterial({ color: look.eye, emissive: look.eye, emissiveIntensity: .65 });
    for (const side of [-1, 1]) {
      mesh(this.head, ball, dark, V(.358 * side, .12, -.107), V(.106, .091, .128));
      mesh(this.head, ball, eye, V(.416 * side, .122, -.115), V(.046, .047, .065));
      mesh(this.head, ball, surface('#201912'), V(.444 * side, .121, -.129), V(.017, .041, .014));
      mesh(this.head, ball, skin, V(.34 * side, .185, -.05), V(.137, .063, .232)).rotation.x = -.16;
      mesh(this.head, ball, dark, V(.175 * side, .057, -.568), V(.052, .027, .065));
      const h = loft(this.head, horn, 9, 10);
      h([V(.273 * side, .213, .17), V(.41 * side, .38, .37), V(.51 * side, .57, .67),
        V(.46 * side, .78, .86)], [.122, .13, .077, .007], [.12, .112, .069, .007]);
      const cheek = mesh(this.head, spine, skin, V(.37 * side, -.08, .228), V(.145, .42, .145));
      cheek.rotation.set(.77, 0, -.63 * side);
      for (let k = 0; k < 3; k++) {
        const tooth = mesh(this.head, fang, claw, V(side * (.245 - k * .013), -.146, -.25 - k * .119),
          V(.033, .11 - k * .011, .031));
        tooth.rotation.z = Math.PI;
      }
    }
    for (let i = 0; i < 8; i++) {
      const z = -.99 + i * .31;
      const m = mesh(this.body, spine, dark, V(0, 2.16 - .10 * (z + .5) ** 2, z), V(.135, .3 - i * .019, .22));
      m.rotation.x = .42;
    }
    for (let i = 0; i < 7; i++) this.tailDecor.push(mesh(this.body, spine, dark, V(0, 0, 0), V(.1, .25, .17)));
    this.body.add(this.firePivot);
    this.fire = embers(this.firePivot, look.flame);
    this.rune = kind === 'effigy'
      ? new T.Mesh(new T.RingGeometry(1.8, 1.85, 40), new T.MeshBasicMaterial({ color: 0xc69d5f,
          side: T.DoubleSide, transparent: true, opacity: .58 })) : null;
    if (this.rune) {
      this.rune.rotation.x = -Math.PI / 2;
      this.rune.position.y = .036;
      this.root.add(this.rune);
    }
    this.update({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, bank: 0, mode: 'ground',
      scale: 1, breath: false, breathLength: 0, breathPitch: 0, bite: 0, hit: 0, alive: true } as Actor, 0, 0);
  }

  update(a: Actor, dt: number, time: number, footHeight?: (x: number, z: number) => number) {
    if (this.kind === 'effigy' && this.lastEffigy?.x === a.x && this.lastEffigy.y === a.y
      && this.lastEffigy.z === a.z && this.lastEffigy.scale === a.scale && this.lastEffigy.yaw === a.yaw
      && this.lastEffigy.hit === a.hit && this.lastEffigy.alive === a.alive && Math.abs(this.open - .21) < .002) return;
    if (this.kind === 'effigy') this.lastEffigy = a;
    const ease = 1 - Math.exp(-dt * 8);
    const flying = a.mode !== 'ground', effigy = this.kind === 'effigy';
    const speed = Math.hypot(a.vx, a.vz);
    this.gait += dt * speed * 2.7 / Math.sqrt(a.scale);
    this.loosen = lerp(this.loosen, flying ? 1 : 0, ease);
    this.open = lerp(this.open, flying ? 1 : effigy ? .21 : .075, ease);
    this.wingPhase += dt * (a.mode === 'flight' ? 8.5 : 3.2);
    this.root.position.set(a.x, a.y, a.z);
    this.root.rotation.y = -a.yaw;
    this.root.scale.setScalar(a.scale);
    this.body.position.y = (effigy ? 0 : Math.sin(time * 3.7) * .023 + Math.sin(this.gait * 2) * .045 * clamp(speed / 5, 0, 1))
      - (a.alive ? 0 : .56);
    this.body.rotation.set(a.pitch * .77, 0, a.alive ? a.bank * .78 : 1.16, 'YXZ');
    const reach = a.bite > 0 ? Math.sin(a.bite * Math.PI) * .37 : a.breath ? .12 : 0;
    const dipping = a.feeding ? .99 : 0;
    const headY = 2.47 - dipping + (effigy ? 0 : Math.sin(time * 2.4) * .043) + a.pitch * .15;
    this.head.position.set(0, headY, -1.88 - reach);
    this.head.rotation.x = a.breath ? clamp(a.breathPitch - a.pitch * .77, -.58, .58) * .56
      : -.08 + this.loosen * .11 - dipping * .55;
    this.jaw.rotation.x = a.breath ? -.29 : a.feeding ? -.14 - Math.sin(time * 12) * .09 : -reach * 1.23;
    this.neck([V(0, 1.65, -.7), V(0, 1.93, -1.07), V(0, headY - .15, -1.53),
      this.head.position.clone().add(V(0, 0, .2))], [.45, .39, .285, .269], [.44, .405, .325, .243]);
    const wave = (s: number) => effigy ? Math.sin(s * .5) * .22
      : Math.sin(time * 3.5 - s * .86) * s * .105 + a.bank * s * .42;
    const tailPath = [V(0, 1.36, .98), V(wave(.7), 1.26, 1.8),
      V(wave(2), .94 + this.loosen * .42, 2.87), V(wave(3.1), .64 + this.loosen * .72, 3.98),
      V(wave(4.2), .61 + this.loosen * .86, 4.95), V(wave(5), .77 + this.loosen * .84, 5.98)];
    this.tail(tailPath, [.44, .33, .234, .151, .087, .012], [.42, .3, .21, .127, .077, .012]);
    const curve = new T.CatmullRomCurve3(tailPath);
    this.tailDecor.forEach((plate, i) => {
      plate.position.copy(curve.getPoint((i + .8) / 8.6));
      plate.position.y += .34 - i * .046;
      plate.scale.set(.12 - i * .013, .27 - i * .032, .205 - i * .02);
      plate.rotation.x = .52;
    });
    this.legs.forEach((animate, i) => {
      const amplitude = flying ? 0 : clamp(speed / 5, 0, 1);
      const phase = this.gait + (i === 0 || i === 3 ? 0 : Math.PI) + (i % 2 ? .46 : 0);
      const stride = Math.cos(phase) * .56 * amplitude;
      const lift = Math.max(0, Math.sin(phase)) * .32 * amplitude;
      const x = (i < 2 ? -.75 : .75) * a.scale, z = ((i % 2 ? 1.05 : -.82) + stride) * a.scale;
      const offset = !flying && footHeight ? clamp((footHeight(a.x + x * Math.cos(a.yaw) - z * Math.sin(a.yaw),
        a.z + z * Math.cos(a.yaw) + x * Math.sin(a.yaw)) - a.y) / a.scale, -.37, .43) : 0;
      animate(stride, lift, this.loosen, offset);
    });
    const flightFlap = a.mode === 'flight' ? .44 : a.mode === 'landing' ? .13 : .055;
    this.wings.forEach((animate, i) => animate(this.open,
      Math.sin(this.wingPhase + i * .12) * this.loosen * flightFlap - a.bank * (i ? -.24 : .24), time));
    this.firePivot.position.copy(this.head.position).add(V(0, -.077, -.64));
    this.fire.update(time, a.breath ? a.breathLength / a.scale : 0, a.breathPitch - a.pitch * .77);
    if (this.rune) this.rune.material.opacity = a.hit > 0 ? .55 + a.hit * .45 : a.alive ? .48 : .14;
    // Pose plus a light flash makes authoritative contact visible on any palette.
    this.body.position.y += a.hit * .075;
  }

  dispose() {
    this.root.removeFromParent();
    this.fire.dispose();
    this.root.traverse(o => {
      if (!(o instanceof T.Mesh)) return;
      if (![ball, cylinder, fang, spine].includes(o.geometry)) o.geometry.dispose();
    });
    this.rune?.material.dispose();
    this.head.traverse(o => {
      if (o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial && o.material.emissiveIntensity === .65) o.material.dispose();
    });
  }
}

