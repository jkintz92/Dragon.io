import { COMBAT as C } from '../../../../packages/shared/src/tuning.ts';
import type { Attack, InjuryDisplay } from '../../../../packages/shared/src/protocol.ts';
import type { Palette } from '../../../../packages/shared/src/tuning.ts';
import { clamp } from '../../../../packages/shared/src/world.ts';
import type { HitZone } from './combat.ts';

interface Wound { dps: number; until: number; source: string; name: string }
export interface InjuryState { left: number; right: number; burn?: Wound; bleed?: Wound; chill?: number; shock?: number }
type Source = { id: string; name: string; palette: Palette };
export const freshInjuries = (): InjuryState => ({ left: 0, right: 0 });
export const severity = (injury?: InjuryState) => Math.max(injury?.left ?? 0, injury?.right ?? 0);
export function injuryDisplay(injury: InjuryState | undefined, time: number): InjuryDisplay {
  const round = (value: number) => Math.round(value * 20) / 20;
  return { left: round(injury?.left ?? 0), right: round(injury?.right ?? 0), burn: (injury?.burn?.until ?? 0) > time,
    bleed: (injury?.bleed?.until ?? 0) > time, chill: (injury?.chill ?? 0) > time ? .14 : 0 };
}

export function wound(injury: InjuryState, zone: HitZone, attack: Attack, amount: number, maximum: number, time: number, source: Source) {
  const fraction = amount / maximum;
  if (zone !== 'body' && fraction >= .035) {
    injury[zone] = clamp(injury[zone] + fraction * (attack === 'impact' ? 2.0 : 2.5), 0, C.wingLimit);
  }
  if (attack === 'breath') {
    if (source.palette === 'storm') injury.shock = Math.max(injury.shock ?? 0, time + .38);
    else if (source.palette === 'frost') injury.chill = Math.max(injury.chill ?? 0, time + .75);
    else if (source.palette === 'jade' || fraction > .0045) {
      const dps = (source.palette === 'ember' ? .021 : source.palette === 'ash' ? .017 : .010) * maximum;
      injury.burn = { dps: Math.max(dps, injury.burn?.dps ?? 0), until: time + C.burnSeconds, source: source.id, name: source.name };
    }
  } else if (attack !== 'buffet' && fraction > .065) {
    injury.bleed = { dps: Math.min(maximum * .023, Math.max(amount * .105, injury.bleed?.dps ?? 0)),
      until: time + C.bleedSeconds, source: source.id, name: source.name };
  }
}
