import { ACTION } from '../../../../packages/shared/src/protocol.ts';
import type { Input } from '../../../../packages/shared/src/protocol.ts';
import { CAMERA, MOTION } from '../../../../packages/shared/src/tuning.ts';
import { angleDelta, clamp } from '../../../../packages/shared/src/world.ts';

export const bindings = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], flight: ['KeyF'], glide: ['KeyC'],
  breath: ['Space', 'Mouse0'], melee: ['Mouse2', 'KeyV'], interact: ['KeyE']
} as const;
const codes: Set<string> = new Set(Object.values(bindings).flat());

export interface Settings { sensitivity: number; fov: number; invert: boolean; shadows: boolean; resolution: 'auto' | 'native' | 'reduced' }
export const defaults: Settings = { sensitivity: 1, fov: CAMERA.fieldOfView, invert: false, shadows: true, resolution: 'auto' };
export function loadSettings(): Settings {
  try {
    const value = JSON.parse(localStorage.getItem('dragon-controls-v1') ?? '{}');
    return {
      sensitivity: typeof value.sensitivity === 'number' ? clamp(value.sensitivity, .35, 2.5) : defaults.sensitivity,
      fov: typeof value.fov === 'number' ? clamp(value.fov, 50, 85) : defaults.fov,
      invert: value.invert === true,
      shadows: value.shadows !== false,
      resolution: value.resolution === 'native' || value.resolution === 'reduced' ? value.resolution : 'auto'
    };
  } catch { return { ...defaults }; }
}

export class Controls {
  yaw = .0;
  pitch = .01;
  distance: number = CAMERA.distance;
  active = false;
  private locked = false;
  private dragging = false;
  private flightTap = false;
  private held = new Set<string>();

  constructor(private readonly canvas: HTMLCanvasElement, readonly settings: Settings,
    private readonly paused: () => void, private readonly released: () => void) {
    window.addEventListener('keydown', e => {
      if (!this.active) return;
      if (e.code === 'Escape') {
        this.pause();
        return;
      }
      if (!codes.has(e.code)) return;
      e.preventDefault();
      if (e.code === 'KeyF' && !e.repeat) this.flightTap = true;
      this.held.add(e.code);
    });
    window.addEventListener('keyup', e => this.held.delete(e.code));
    window.addEventListener('blur', () => { if (this.active) this.clear(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.active) this.clear(); });
    document.addEventListener('pointerlockchange', () => {
      const now = document.pointerLockElement === canvas;
      if (this.locked && !now && this.active) this.pause();
      this.locked = now;
      canvas.dataset.pointer = now ? 'locked' : 'drag';
    });
    canvas.addEventListener('mousedown', e => {
      if (!this.active) return;
      e.preventDefault();
      if (e.button === 1) this.dragging = true;
      else this.held.add('Mouse' + e.button);
    });
    window.addEventListener('mouseup', e => {
      if (e.button === 1) this.dragging = false;
      this.held.delete('Mouse' + e.button);
    });
    document.addEventListener('mousemove', e => {
      if (!this.active || (!this.locked && !this.dragging)) return;
      const gain = this.settings.sensitivity * .00225;
      this.yaw = angleDelta(0, this.yaw + e.movementX * gain);
      this.pitch = clamp(this.pitch - e.movementY * gain * (this.settings.invert ? -1 : 1),
        -MOTION.maxAimPitch, MOTION.maxAimPitch);
    });
    canvas.addEventListener('contextmenu', e => { if (this.active) e.preventDefault(); });
    canvas.addEventListener('wheel', e => {
      if (!this.active) return;
      e.preventDefault();
      this.distance = clamp(this.distance + Math.sign(e.deltaY) * 1.25, CAMERA.min, CAMERA.max);
    }, { passive: false });
  }

  enable() {
    this.active = true;
    this.canvas.focus();
    try {
      const pending = this.canvas.requestPointerLock?.();
      if (pending) void pending.catch(() => {});
    } catch { /* Middle-mouse drag remains available where pointer lock is blocked. */ }
  }

  clear() {
    this.held.clear();
    this.dragging = false;
    this.flightTap = false;
    this.released();
  }

  pause() {
    this.active = false;
    this.clear();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.paused();
  }

  read(): Omit<Input, 'seq'> {
    const held = (action: keyof typeof bindings) => bindings[action].some(key => this.held.has(key));
    let buttons = 0;
    for (const action of ['sprint', 'glide', 'breath', 'melee', 'interact'] as const) {
      if (held(action)) buttons |= ACTION[action];
    }
    if (this.flightTap || held('flight')) buttons |= ACTION.flight;
    this.flightTap = false;
    return { yaw: this.yaw, pitch: this.pitch, buttons,
      forward: Number(held('forward')) - Number(held('back')),
      side: Number(held('right')) - Number(held('left')) };
  }
}

