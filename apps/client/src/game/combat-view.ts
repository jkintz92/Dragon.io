import * as T from 'three';
import type { Actor, AttackGuide, CombatHit, FightReadout, Own } from '../../../../packages/shared/src/protocol.ts';
import { clamp, lineClear, terrainHeight, waterLevel } from '../../../../packages/shared/src/world.ts';
import type { Point } from '../../../../packages/shared/src/world.ts';

const slots = 12;
const fireColor = 0xffae65, biteColor = 0x8ad8ff, contactColor = 0xd7ff91;
function volume() {
  const material = new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .6, depthWrite: false });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(new Float32Array((slots * 4 + 8) * 3), 3).setUsage(T.DynamicDrawUsage));
  const line = new T.LineSegments(geometry, material);
  line.frustumCulled = false;
  line.visible = false;
  return line;
}

interface Bar {
  element: HTMLElement; fill: number; trail: number; changed: number; number: HTMLElement;
  damage: number; damageUntil: number; window: number;
}

export class CombatView {
  private readonly volumes = [volume(), volume()];
  private readonly markers = ['breath-marker', 'bite-marker'].map(id => document.getElementById(id)!);
  private readonly impact = document.getElementById('impact')!;
  private readonly barLayer = document.getElementById('creature-bars')!;
  private readonly contacts = [document.createElement('span'), document.createElement('span')];
  private readonly bars = new Map<string, Bar>();
  private readonly projection = new T.Vector3();
  private readonly prior: (AttackGuide | undefined)[] = [];
  private readonly water = new T.Mesh(new T.RingGeometry(.86, 1, 44).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x95edf7, transparent: true, opacity: .55, depthWrite: false, side: T.DoubleSide }));
  private latest: CombatHit | undefined;
  private seenHit = -1;
  private until = 0;
  private lastTrigger = -Infinity;

  constructor(scene: T.Scene) {
    this.water.visible = false;
    scene.add(...this.volumes, this.water);
    this.contacts.forEach((marker, i) => {
      marker.className = 'attack-contact ' + (i === 0 ? 'breath-contact' : 'strike-contact');
      marker.hidden = true;
      marker.setAttribute('aria-hidden', 'true');
      this.barLayer.append(marker);
    });
  }

  reset() {
    this.seenHit = -1;
    this.latest = undefined;
    this.impact.hidden = true;
    for (const bar of this.bars.values()) bar.element.remove();
    this.bars.clear();
  }

  draw(camera: T.Camera, now: number, dt: number, actors: Actor[], own: Own | null, fight?: FightReadout,
    firing = false, damageNumbers = false, gone?: ReadonlySet<number>) {
    for (const [i, model] of this.volumes.entries()) {
      const breath = i === 0;
      const guide = breath ? fight?.breath : fight?.bite;
      const marker = this.markers[i];
      model.visible = Boolean(guide && guide.range > 0 && (guide.reach > .12 || guide.edge.length));
      marker.hidden = !guide || guide.range === 0;
      if (!guide || marker.hidden || !fight) continue;
      if (model.visible && this.prior[i] !== guide) this.updateVolume(model, guide, breath, own?.motion.mode === 'ground');
      this.prior[i] = guide;
      const ready = breath ? fight.breathReady : fight.biteReady || fight.biteState === 'windup' || fight.biteState === 'snap';
      model.material.color.setHex(guide.target && ready ? contactColor : breath ? fireColor : biteColor);
      model.material.opacity = breath ? firing ? .34 : ready ? .72 : .23
        : fight.biteState === 'windup' ? .92 : fight.biteState === 'snap' ? .95 : ready ? .68 : .20;
      this.place(marker, guide.end, camera);
      marker.classList.toggle('target-in-range', Boolean(guide.target && ready));
      marker.classList.toggle('blocked', guide.reach < guide.range - .6 && !guide.target);
      marker.classList.toggle('charging', !breath && fight.biteState === 'windup');
      marker.classList.toggle('recovering', !breath && fight.biteState === 'recovery');
      marker.classList.toggle('exhausted', !ready);
      if (!breath) {
        marker.dataset.strike = fight.strike;
        marker.style.setProperty('--bite-fill', fight.biteRecovery * 100 + '%');
      }
    }
    this.updateBars(camera, actors, own, fight, now, dt, damageNumbers, gone);
    const drink = own?.interaction?.kind === 'drink' ? own.interaction.at : undefined;
    this.water.visible = Boolean(drink);
    if (drink) {
      this.water.position.set(drink.x, drink.y, drink.z);
      const swim = own?.motion.mode === 'swim';
      const radius = swim ? (own?.scale ?? 1) * 1.51 : .56;
      this.water.scale.setScalar(radius + (own?.drinking ? .22 : .11) * (1 + Math.sin(now * 6)));
      this.water.material.opacity = own?.drinking ? .91 : .71;
    }
    if (fight && this.latest && now < this.until) {
      const point = this.latest.point;
      if (lineClear(camera.position, point, .065, true, gone)) {
        this.place(this.impact, point, camera);
        this.impact.style.opacity = String(Math.min(1, (this.until - now) * 8));
      } else this.impact.hidden = true;
    } else this.impact.hidden = true;
  }

  private updateBars(camera: T.Camera, actors: Actor[], own: Own | null, fight: FightReadout | undefined, now: number,
    dt: number, damageNumbers: boolean, gone?: ReadonlySet<number>) {
    const hits = (fight?.hits ?? []).filter(hit => hit.id > this.seenHit);
    const touched = new Set<string>();
    const highlight = fight?.breath.targetId ?? fight?.bite.targetId;
    const damageTarget = hits.find(hit => hit.victim === highlight)?.victim ?? hits.at(-1)?.victim;
    for (const hit of hits) this.seenHit = Math.max(this.seenHit, hit.id);
    const last = hits.findLast(hit => hit.victim === damageTarget);
    if (last) {
      this.latest = last;
      this.until = now + .29;
      this.impact.dataset.attack = last.attack;
      if (now - this.lastTrigger > .17 || last.attack !== 'breath') {
        this.impact.getAnimations().forEach(animation => animation.cancel());
        this.impact.animate([{ scale: '.64' }, { scale: '1.12', offset: .36 }, { scale: '1' }], { duration: 255 });
        this.lastTrigger = now;
      }
    }
    if (own) for (const actor of actors) {
      if (actor.id === own.id || actor.hp === undefined || !actor.alive) continue;
      const distance = Math.hypot(actor.x - camera.position.x, actor.y - camera.position.y, actor.z - camera.position.z);
      if (distance > 125) continue;
      const dragon = actor.kind === 'dragon' || actor.kind === 'effigy';
      const low = actor.mode === 'swim' ? 1.3 : actor.resting || actor.crouched ? .5 : 0;
      const point = { x: actor.x, y: actor.y + Math.max(.55, actor.scale * ((dragon ? 3.43 : 1.95) - low)) + .14, z: actor.z };
      this.projection.set(point.x, point.y, point.z).project(camera);
      if (!this.inView()) continue;
      const center = { ...point, y: actor.y + actor.scale * (dragon ? 1.42 : 1.32) };
      if (!lineClear(camera.position, center, .065, true, gone)) continue;
      touched.add(actor.id);
      let bar = this.bars.get(actor.id);
      if (!bar) {
        const element = document.createElement('div');
        element.className = 'creature-health';
        element.dataset.kind = actor.kind;
        element.dataset.actor = actor.id;
        element.setAttribute('role', 'meter');
        element.setAttribute('aria-label', 'Creature health');
        element.setAttribute('aria-valuemin', '0');
        element.setAttribute('aria-valuemax', '100');
        const number = document.createElement('span');
        number.className = 'floating-damage';
        number.hidden = true;
        number.setAttribute('aria-hidden', 'true');
        element.append(number);
        this.barLayer.append(element);
        bar = { element, fill: actor.hp, trail: actor.hp, changed: 0, number, damage: 0, damageUntil: 0, window: 0 };
        this.bars.set(actor.id, bar);
      }
      if (actor.hp < bar.fill) {
        bar.trail = Math.max(bar.trail, bar.fill);
        bar.changed = now;
      }
      bar.fill = actor.hp;
      if (now - bar.changed > .19) bar.trail += (bar.fill - bar.trail) * (1 - Math.exp(-dt * 5.5));
      if (bar.trail < bar.fill) bar.trail = bar.fill;
      if (damageNumbers && damageTarget === actor.id && last) {
        if (now > bar.window || last.attack !== 'breath') { bar.damage = 0; bar.window = now + .5; }
        bar.damage += hits.filter(hit => hit.victim === actor.id).reduce((sum, hit) => sum + hit.amount, 0);
        if (bar.damage >= 1) {
          bar.damageUntil = now + .55;
          bar.number.textContent = String(Math.round(bar.damage));
        }
      }
      bar.number.hidden = !damageNumbers || now >= bar.damageUntil;
      if (!bar.number.hidden) bar.number.style.opacity = String(clamp((bar.damageUntil - now) * 5, 0, 1));
      bar.element.hidden = false;
      bar.element.classList.toggle('is-target', actor.id === fight?.breath.targetId || actor.id === fight?.bite.targetId);
      bar.element.classList.toggle('recent', now - bar.changed < .38);
      bar.element.style.setProperty('--hp', (bar.fill * 100).toFixed(2) + '%');
      bar.element.style.setProperty('--trail', (bar.trail * 100).toFixed(2) + '%');
      bar.element.style.width = clamp(53 + actor.scale * 8 - distance * .61, 19, 76) + 'px';
      bar.element.setAttribute('aria-valuenow', String(Math.round(bar.fill * 100)));
      this.position(bar.element);
    }
    this.contacts.forEach((marker, i) => {
      const guide = i === 0 ? fight?.breath : fight?.bite;
      const ready = i === 0 ? fight?.breathReady : fight?.biteReady || fight?.biteState === 'windup';
      marker.hidden = true;
      if (ready && guide?.target && guide.targetId && touched.has(guide.targetId)) this.place(marker, guide.target, camera);
    });
    for (const [id, bar] of this.bars) if (!touched.has(id)) {
      bar.element.remove();
      this.bars.delete(id);
    }
  }

  private inView() {
    return this.projection.z > -1 && this.projection.z < 1 && Math.abs(this.projection.x) < 1 && Math.abs(this.projection.y) < 1;
  }

  private position(element: HTMLElement) {
    element.style.left = (this.projection.x * .5 + .5) * 100 + '%';
    element.style.top = (.5 - this.projection.y * .5) * 100 + '%';
  }

  private place(element: HTMLElement, point: Point, camera: T.Camera) {
    this.projection.set(point.x, point.y, point.z).project(camera);
    element.hidden = !this.inView();
    if (!element.hidden) this.position(element);
  }

  private updateVolume(model: ReturnType<typeof volume>, guide: AttackGuide, fire: boolean, grounded: boolean) {
    const buffer = model.geometry.getAttribute('position');
    let i = 0;
    const write = (p: Point) => buffer.setXYZ(i++, p.x, p.y, p.z);
    const between = (a: Point, b: Point, t: number) => ({
      x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t
    });
    const dim = (point: Point): Point => grounded
      ? { ...point, y: Math.max(terrainHeight(point.x, point.z), waterLevel(point.x, point.z)) + .11 }
      : { ...point, y: point.y - Math.min(.7, guide.range * .055) };
    const left = guide.edge[6], right = guide.edge[0];
    if (fire) {
      for (const mark of [.37, .56, .73, .87]) {
        write(between(guide.origin, guide.end, mark));
        write(between(guide.origin, guide.end, mark + .09));
      }
      for (const edge of [left, right]) if (edge) {
        write(between(guide.origin, edge, .44));
        write(edge);
        write(edge);
        write(between(edge, guide.end, .25));
      }
    } else if (left && right) {
      const front = dim(guide.end), outer = [left, right].map(dim);
      for (const edge of outer) {
        for (let segment = 0; segment < 4; segment++) {
          write(dim(between(front, edge, segment / 4)));
          write(dim(between(front, edge, (segment + .85) / 4)));
        }
        write(dim(between(guide.origin, edge, .49)));
        write(edge);
      }
    }
    buffer.needsUpdate = true;
    model.geometry.setDrawRange(0, i);
  }
}
