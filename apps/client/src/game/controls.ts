import { ACTION } from '../../../../packages/shared/src/protocol.ts';
import type { Input } from '../../../../packages/shared/src/protocol.ts';
import { CAMERA, MOTION } from '../../../../packages/shared/src/tuning.ts';
import { angleDelta, clamp } from '../../../../packages/shared/src/world.ts';

export const bindings = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], flight: ['Space'], glide: ['KeyC'],
  breath: ['Mouse0'], melee: ['KeyV', 'Mouse2'], tail: ['KeyZ'], buffet: ['KeyB'], interact: ['KeyE'], map: ['KeyM'], evade: ['ControlLeft'], scent: ['KeyQ'], roar: ['KeyR'], carry: ['KeyG']
} as const;
export type ControlAction = keyof typeof bindings;
export type Bindings = Record<ControlAction, string[]>;
export function defaultBindings(): Bindings {
  return Object.fromEntries(Object.entries(bindings).map(([action, keys]) => [action, [...keys]])) as Bindings;
}
export function keyName(code: string) {
  if (code === 'ControlLeft' || code === 'ControlRight') return code === 'ControlLeft' ? 'Left Ctrl' : 'Right Ctrl';
  return code.replace(/^Shift(Left|Right)$/, 'Shift').replace(/^Key|^Digit/, '')
    .replace('Left', '←').replace('Right', '→').replace('Up', '↑').replace('Down', '↓').replace('Arrow', '').replace('Mouse0', 'LMB').replace('Mouse2', 'RMB');
}
export const canBind = (key: string) => /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|(Shift|Control)(Left|Right)|Backquote|Bracket(Left|Right))$/.test(key);
export function loadBindings(): Bindings {
  const result = defaultBindings();
  try {
    const current = localStorage.getItem('dragon-keymap-v2');
    const stored = JSON.parse(current ?? localStorage.getItem('dragon-keymap-v1') ?? '{}') as Partial<Record<ControlAction | 'rest', string>>;
    if (!current) {
      if (stored.breath === 'Space') delete stored.breath;
      const spaceTaken = Object.entries(stored).some(([action, key]) => action !== 'flight' && key === 'Space');
      if (spaceTaken) stored.flight ??= 'KeyF';
      else if (stored.flight === 'KeyF') delete stored.flight;
      if (stored.evade === 'KeyX') delete stored.evade;
      if (stored.rest === 'KeyX') delete stored.rest;
    }
    for (const action of Object.keys(bindings) as ControlAction[]) {
      const code = stored[action] ?? (action === 'evade' ? stored.rest : undefined);
      if (code && canBind(code)) {
        const alternatives: readonly string[] = action === 'breath' ? bindings.breath : result[action].slice(1);
        result[action] = [code, ...alternatives.filter(value => value !== code)];
      }
    }
  } catch { return defaultBindings(); }
  const established = new Set(Object.entries(result).filter(([key]) => key !== 'tail' && key !== 'buffet').flatMap(([, keys]) => keys));
  for (const action of ['tail', 'buffet'] as const) {
    if (established.has(result[action][0])) {
      result[action] = [['KeyJ', 'KeyK', 'BracketLeft', 'BracketRight'].find(key => !established.has(key)) ?? bindings[action][0]];
    }
    established.add(result[action][0]);
  }
  const codes = Object.values(result).flat();
  return new Set(codes).size === codes.length ? result : defaultBindings();
}

export interface Settings { sensitivity: number; fov: number; invert: boolean; shadows: boolean; resolution: 'auto' | 'native' | 'reduced'; volume: number; effects: number; damageNumbers: boolean }
export const defaults: Settings = { sensitivity: 1, fov: CAMERA.fieldOfView, invert: false, shadows: true, resolution: 'auto', volume: .55, effects: .7, damageNumbers: false };
export function loadSettings(): Settings {
  try {
    const value = JSON.parse(localStorage.getItem('dragon-controls-v1') ?? '{}');
    return {
      sensitivity: typeof value.sensitivity === 'number' ? clamp(value.sensitivity, .35, 2.5) : defaults.sensitivity,
      fov: typeof value.fov === 'number' ? clamp(value.fov, 50, 85) : defaults.fov,
      invert: value.invert === true,
      shadows: value.shadows !== false, damageNumbers: value.damageNumbers === true,
      resolution: value.resolution === 'native' || value.resolution === 'reduced' ? value.resolution : 'auto',
      volume: typeof value.volume === 'number' ? clamp(value.volume, 0, 1) : defaults.volume,
      effects: typeof value.effects === 'number' ? clamp(value.effects, 0, 1) : defaults.effects
    };
  } catch { return { ...defaults }; }
}

export class Controls {
  yaw = .0;
  pitch = .01;
  distance: number = CAMERA.distance;
  active = false;
  keys = loadBindings();
  private locked = false;
  private dragging = false;
  private queued = 0;
  private held = new Set<string>();

  constructor(private readonly canvas: HTMLCanvasElement, readonly settings: Settings,
    private readonly paused: () => void, private readonly released: () => void) {
    window.addEventListener('keydown', e => {
      if (!this.active) return;
      if (e.code === 'Escape') {
        this.pause();
        return;
      }
      const controlKey = e.code === 'ControlLeft' || e.code === 'ControlRight';
      const dodging = this.keys.evade.some(key => key.startsWith('Control') && this.held.has(key));
      const steering = (['forward', 'back', 'left', 'right', 'sprint'] as const).some(action => this.matches(action, e.code));
      if (e.metaKey || e.altKey || (e.ctrlKey && !controlKey && !(dodging && steering))
        || !Object.values(this.keys).some(codes => codes.includes(e.code))) return;
      e.preventDefault();
      if (!e.repeat) for (const action of ['flight', 'evade', 'scent', 'roar', 'carry', 'tail', 'buffet'] as const) {
        if (this.matches(action, e.code)) this.queued |= ACTION[action];
      }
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
    this.queued = 0;
    this.released();
  }

  pause() {
    this.active = false;
    this.clear();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.paused();
  }

  matches(action: ControlAction, code: string) { return this.keys[action].includes(code); }

  read(): Omit<Input, 'seq'> {
    const held = (action: keyof typeof bindings) => this.keys[action].some(key => this.held.has(key));
    let buttons = 0;
    for (const action of ['sprint', 'glide', 'breath', 'melee', 'tail', 'buffet', 'interact', 'flight', 'scent', 'roar', 'carry'] as const) {
      if (held(action)) buttons |= ACTION[action];
    }
    buttons |= this.queued;
    this.queued = 0;
    return { yaw: this.yaw, pitch: this.pitch, buttons,
      forward: Number(held('forward')) - Number(held('back')),
      side: Number(held('right')) - Number(held('left')) };
  }
}

