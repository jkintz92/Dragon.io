import * as T from 'three';
import type { Actor, Food, IslandView, Own } from '../../../../packages/shared/src/protocol.ts';
import type { Point } from '../../../../packages/shared/src/world.ts';
import { clamp, heading, lerp, lineClear, terrainHeight, waterLevel } from '../../../../packages/shared/src/world.ts';
import type { Controls } from './controls.ts';
import { blendActor } from '../net/world-client.ts';
import { CombatView } from './combat-view.ts';
import { DragonView } from './dragon.ts';
import { island } from './island.ts';
import { DistantDragon } from './distant-dragon.ts';
import { FieldView } from './field-view.ts';
import { AnimalView, RemainsView } from './wildlife.ts';

export class View {
  readonly renderer;
  readonly scene = new T.Scene();
  private readonly camera = new T.PerspectiveCamera(65, 1, .13, 1750);
  private readonly actors = new Map<string, DragonView | AnimalView | DistantDragon>();
  private readonly frustum = new T.Frustum();
  private readonly frustumTransform = new T.Matrix4();
  private readonly actorBounds = new T.Sphere();
  readonly combat: CombatView;
  private readonly field: FieldView;
  private readonly remains = new Map<string, RemainsView>();
  private readonly updateIsland;
  private readonly pivot = new T.Vector3();
  private readonly offset = new T.Vector3();
  private readonly camTarget = new T.Vector3();
  private readonly camLook = new T.Vector3();
  private ownDisplay: Actor | null = null;
  lookout?: Point;
  private follow = false;
  private cameraRange = 0;
  private readonly software: boolean;
  private previousEnvironment?: IslandView;
  private gone = new Set<number>();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.software = info ? /swiftshader|software|llvmpipe|basic render/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : false;
    this.renderer.setPixelRatio(this.software ? .52 : Math.min(1.5, devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.updateIsland = island(this.scene);
    this.combat = new CombatView(this.scene);
    this.field = new FieldView(this.scene);
    const resize = () => {
      this.renderer.setSize(innerWidth, innerHeight, false);
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', resize);
    resize();
  }

  draw(actors: Actor[], food: Food[], ownId: string | undefined, input: Controls, dt: number, time: number, own: Own | null, environment?: IslandView) {
    if (environment !== this.previousEnvironment) {
      this.previousEnvironment = environment;
      this.gone = new Set(environment?.vegetation.filter(plant => plant.phase !== 'scorched').map(plant => plant.id));
    }
    const local = actors.find(actor => actor.id === ownId);
    const resolution = input.settings.resolution;
    const ratio = resolution === 'reduced' || (resolution === 'auto' && this.software) ? .52 : Math.min(1.5, devicePixelRatio);
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    if (this.camera.fov !== input.settings.fov) {
      this.camera.fov = input.settings.fov;
      this.camera.updateProjectionMatrix();
    }
    if (this.renderer.shadowMap.enabled !== input.settings.shadows) {
      this.renderer.shadowMap.enabled = input.settings.shadows;
      this.scene.traverse(object => {
        if (!(object instanceof T.Mesh)) return;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.needsUpdate = true;
      });
    }
    if (local) {
      const previous = this.ownDisplay;
      this.ownDisplay = previous && previous.id === local.id && Math.hypot(previous.x - local.x, previous.z - local.z) < 7
        ? { ...local, ...blendActor(previous, local, 1 - Math.exp(-dt * 24)),
          mode: local.mode, breath: local.breath, breathLength: local.breathLength } : local;
      if (this.ownDisplay.mode === 'ground') {
        this.ownDisplay.y = terrainHeight(this.ownDisplay.x, this.ownDisplay.z);
      }
      this.chase(this.ownDisplay, input, dt);
    } else {
      this.ownDisplay = null;
      this.follow = false;
      if (this.lookout) {
        const { x, y, z } = this.lookout;
        this.pivot.set(x, y, z);
        this.camera.position.set(x + Math.cos(time * .13) * 18, y + 16, z + Math.sin(time * .13) * 18);
        this.camera.lookAt(x, y + 1, z);
      } else {
        this.pivot.set(-32, 13, 28);
        this.camera.position.set(91 + Math.sin(time * .07) * 22, 54, 147);
        this.camera.lookAt(-28, 23, -74);
      }
    }

    this.camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.frustumTransform.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    const seen = new Set<string>();
    for (const actor of actors) {
      seen.add(actor.id);
      let model = this.actors.get(actor.id);
      const frame = actor.id === this.ownDisplay?.id ? this.ownDisplay : actor;
      const d = (this.camera.position.x - frame.x) ** 2 + (this.camera.position.z - frame.z) ** 2;
      const dragon = actor.kind === 'dragon' || actor.kind === 'effigy';
      this.actorBounds.center.set(frame.x, frame.y + frame.scale * 1.4, frame.z);
      this.actorBounds.radius = frame.scale * (dragon ? 6.5 : 2.25);
      const visible = actor === local || d < (dragon ? 220 : 108) ** 2 && this.frustum.intersectsSphere(this.actorBounds);
      if (!visible) {
        if (model) model.root.visible = false;
        continue;
      }
      const low = actor.kind === 'dragon' && actor !== local && d > (model instanceof DistantDragon ? 60 : 72) ** 2;
      if (!model || dragon && (model instanceof DistantDragon) !== low) {
        model?.dispose();
        model = low ? new DistantDragon(actor.palette) : actor.kind === 'dragon' || actor.kind === 'effigy'
          ? new DragonView(actor.palette, actor.kind) : new AnimalView(actor.kind);
        this.scene.add(model.root);
        this.actors.set(actor.id, model);
      }
      model.root.visible = true;
      model.update(frame, dt, time, d < 75 ** 2 ? terrainHeight : undefined);
    }
    for (const [id, model] of this.actors) {
      if (seen.has(id)) continue;
      model.dispose();
      this.actors.delete(id);
    }
    const activeFood = new Set<string>();
    const carriers = new Map(actors.filter(a => a.carrying).map(a => [a.id, a.id === this.ownDisplay?.id ? this.ownDisplay : a]));
    for (const source of food) {
      const carrier = source.carrier ? carriers.get(source.carrier) : undefined;
      const dir = carrier ? heading(carrier.yaw, carrier.pitch * .77) : undefined;
      const item = carrier && dir ? { ...source, x: carrier.x + dir.x * carrier.scale * 2.59,
        y: carrier.y + (2.12 + dir.y * 2.59) * carrier.scale, z: carrier.z + dir.z * carrier.scale * 2.59 } : source;
      if (Math.hypot(this.camera.position.x - item.x, this.camera.position.z - item.z) > 112) continue;
      activeFood.add(item.id);
      let model = this.remains.get(item.id);
      if (!model) {
        model = new RemainsView(item);
        this.remains.set(item.id, model);
        this.scene.add(model.root);
      } else model.update(item);
    }
    for (const [id, model] of this.remains) {
      if (activeFood.has(id)) continue;
      model.dispose();
      this.remains.delete(id);
    }
    this.combat.draw(this.camera, time, dt, actors, own, local && input.active ? own?.fight : undefined,
      local?.breath, input.settings.damageNumbers, this.gone);
    this.field.update(environment);
    this.updateIsland(time, this.pivot, this.camera, environment?.sky, environment?.vegetation);
    this.renderer.render(this.scene, this.camera);
  }

  private chase(a: Actor, input: Controls, dt: number) {
    const flying = a.mode !== 'ground' && a.mode !== 'swim';
    const scale = a.scale;
    const shoulder = heading(input.yaw + Math.PI / 2);
    const eyeHeight = a.resting || a.crouched ? 1.39 : a.mode === 'swim' ? 1.9 : flying ? 2.7 : 2.45;
    this.camTarget.set(a.x + shoulder.x * scale * .96, a.y + scale * eyeHeight,
      a.z + shoulder.z * scale * .96);
    if (!this.follow) this.pivot.copy(this.camTarget);
    else this.pivot.lerp(this.camTarget, 1 - Math.exp(-dt * 13));
    const distance = input.distance * Math.max(.57, scale * .86) + clamp(Math.hypot(a.vx, a.vz) - 14, 0, 20) * .095;
    const view = heading(input.yaw, clamp(input.pitch - .29, -1.17, .77));
    this.offset.set(-view.x, -view.y, -view.z);
    let safe = distance;
    for (let trial = .9; trial <= distance; trial += .65) {
      this.camTarget.copy(this.pivot).addScaledVector(this.offset, trial);
      if (lineClear(this.pivot, this.camTarget, .36, true, this.gone)) continue;
      safe = Math.max(.53, trial - .62);
      break;
    }
    this.cameraRange = !this.follow || safe < this.cameraRange ? safe
      : lerp(this.cameraRange, safe, 1 - Math.exp(-dt * 6));
    this.camera.position.copy(this.pivot).addScaledVector(this.offset, this.cameraRange);
    this.camera.position.y = Math.max(this.camera.position.y,
      Math.max(waterLevel(this.camera.position.x, this.camera.position.z), terrainHeight(this.camera.position.x, this.camera.position.z)) + .36);
    const aim = heading(input.yaw, input.pitch);
    const face = heading(a.yaw);
    this.camLook.set(a.x + a.scale * face.x * 2.24, a.y + a.scale * eyeHeight, a.z + a.scale * face.z * 2.24)
      .addScaledVector(new T.Vector3(aim.x, aim.y, aim.z), 21);
    this.camera.lookAt(this.camLook);
    this.follow = true;
  }
}

