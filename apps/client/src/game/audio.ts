import type { SkyState } from '../../../../packages/shared/src/environment.ts';
import type { Attack } from '../../../../packages/shared/src/protocol.ts';
import type { Settings } from './controls.ts';

export class IslandAudio {
  private context?: AudioContext;
  private air?: GainNode;
  private mix?: GainNode;
  private lastImpact = 0;
  private lastMotion = -Infinity;
  private lastStrike = -Infinity;
  private level = -1;
  private airLevel = -1;

  start() {
    try {
      if (!this.context) {
        const context = new AudioContext();
        this.context = context;
        this.mix = context.createGain();
        this.mix.connect(context.destination);
        const source = context.createBufferSource();
        const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
        const samples = buffer.getChannelData(0);
        let drift = 0;
        for (let i = 0; i < samples.length; i++) {
          drift = (drift + (Math.random() * 2 - 1) * .08) * .94;
          samples[i] = drift;
        }
        source.buffer = buffer;
        source.loop = true;
        const low = context.createBiquadFilter();
        low.type = 'lowpass';
        low.frequency.value = 440;
        this.air = context.createGain();
        this.air.gain.value = 0;
        source.connect(low).connect(this.air).connect(this.mix);
        source.start();
      }
      void this.context.resume().catch(() => {});
    } catch { /* Sound is optional when Web Audio is unavailable. */ }
  }

  update(settings: Settings, flight: boolean, fire: boolean, sky?: SkyState) {
    if (!this.context || !this.air || !this.mix) return;
    const level = settings.volume * settings.effects;
    const weather = sky?.weather === 'rain' ? .12 : sky?.weather === 'gusts' ? .17 : sky ? .025 : 0;
    const air = fire ? .36 : flight ? .2 + weather * .45 : weather;
    if (level !== this.level) {
      this.mix.gain.setTargetAtTime(level, this.context.currentTime, .05);
      this.level = level;
    }
    if (air !== this.airLevel) {
      this.air.gain.setTargetAtTime(air, this.context.currentTime, .09);
      this.airLevel = air;
    }
  }

  roar(scale: number, distance: number, pan: number) {
    const context = this.context;
    if (!context || !this.mix || context.state !== 'running') return;
    const t = context.currentTime, pitch = 104 / Math.sqrt(scale);
    const space = context.createStereoPanner(), volume = context.createGain();
    space.pan.value = Math.max(-1, Math.min(1, pan));
    volume.gain.setValueAtTime(0, t);
    volume.gain.linearRampToValueAtTime(Math.max(.015, .26 - distance * .0033), t + .11);
    volume.gain.exponentialRampToValueAtTime(.001, t + .71);
    volume.connect(space).connect(this.mix);
    for (const frequency of [pitch, pitch * 1.52]) {
      const voice = context.createOscillator();
      voice.type = 'triangle';
      voice.frequency.setValueAtTime(frequency, t);
      voice.frequency.exponentialRampToValueAtTime(frequency * .68, t + .63);
      voice.connect(volume);
      voice.start();
      voice.stop(t + .75);
    }
  }

  action(kind: Attack | 'step' | 'flap' | 'sip', size: number, distance: number, pan: number) {
    const context = this.context;
    if (!context || !this.mix || context.state !== 'running' || distance > 38) return;
    const t = context.currentTime, foot = kind === 'step' || kind === 'flap' || kind === 'sip';
    if (foot ? t - this.lastMotion < .15 : t - this.lastStrike < .12) return;
    if (foot) this.lastMotion = t;
    else this.lastStrike = t;
    const voice = context.createOscillator(), gain = context.createGain(), position = context.createStereoPanner();
    const frequency = { step: 66, flap: 94, sip: 274, bite: 194, dive: 118, tail: 145, buffet: 106, breath: 136, impact: 82 }[kind]
      / Math.sqrt(Math.max(.4, size));
    const length = kind === 'flap' || kind === 'buffet' ? .30 : kind === 'step' ? .13 : .19;
    voice.type = kind === 'step' || kind === 'sip' ? 'sine' : 'triangle';
    voice.frequency.setValueAtTime(frequency, t);
    voice.frequency.exponentialRampToValueAtTime(frequency * .53, t + length);
    position.pan.value = Math.max(-1, Math.min(1, pan));
    gain.gain.setValueAtTime(.001, t);
    gain.gain.linearRampToValueAtTime((foot ? .072 : .137) * Math.max(.18, 1 - distance / 39), t + .032);
    gain.gain.exponentialRampToValueAtTime(.001, t + length);
    voice.connect(gain).connect(position).connect(this.mix);
    voice.start(t);
    voice.stop(t + length + .03);
  }

  impact(bite: boolean) {
    const context = this.context;
    if (!context || !this.mix || context.state !== 'running') return;
    const time = context.currentTime;
    if (time - this.lastImpact < .10) return;
    this.lastImpact = time;
    const tone = context.createOscillator(), gain = context.createGain();
    tone.type = bite ? 'triangle' : 'sine';
    tone.frequency.setValueAtTime(bite ? 280 : 166, time);
    tone.frequency.exponentialRampToValueAtTime(bite ? 81 : 59, time + .15);
    gain.gain.setValueAtTime(.14, time);
    gain.gain.exponentialRampToValueAtTime(.001, time + .16);
    tone.connect(gain).connect(this.mix);
    tone.start();
    tone.stop(time + .17);
  }
}
