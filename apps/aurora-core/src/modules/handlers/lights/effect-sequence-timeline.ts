import { ColorEffects } from '../../lights/effects/color/color-effects';
import { LIGHTS_EFFECTS_MOVEMENT } from '../../lights/effects/movement';
import { LightsSequenceCue } from '../../lights/entities/sequences';
import Timeline, { TimelineCommand } from '../../lights/timeline';

export type SequenceLaneKind = 'color' | 'movement' | 'strobe';

/** Lights group ID and the kind of effect. Cues in the same lane never overlap */
export type SequenceLane = `${number}:${SequenceLaneKind}`;

interface SequenceCommand extends TimelineCommand<SequenceLane> {
  groupId: number;
  kind: SequenceLaneKind;
  /** Cue that starts, or null if the lane becomes empty */
  cue: LightsSequenceCue | null;
}

export function getLaneKind(effectName: string): SequenceLaneKind {
  if (effectName === ColorEffects.Strobe) return 'strobe';
  return LIGHTS_EFFECTS_MOVEMENT.some((e) => e.name === effectName) ? 'movement' : 'color';
}

export default class EffectSequenceTimeline extends Timeline<SequenceLane, SequenceCommand> {
  /** Time (in ms) at which the last cue is over */
  public get end(): number {
    return this.commands.at(-1)?.startTime ?? 0;
  }

  public static fromCues(cues: LightsSequenceCue[]): EffectSequenceTimeline {
    const commands = cues.flatMap((cue): SequenceCommand[] => {
      if (cue.duration <= 0) return [];

      const { groupId } = cue;
      const kind = getLaneKind(cue.effectName);
      const lanes = [`${groupId}:${kind}` as const];
      return [
        { groupId, kind, lanes, startTime: cue.timestamp, cue },
        { groupId, kind, lanes, startTime: cue.timestamp + cue.duration, cue: null },
      ];
    });

    return new EffectSequenceTimeline(
      commands.sort(
        (a, b) => a.startTime - b.startTime || Number(a.cue !== null) - Number(b.cue !== null),
      ),
    );
  }
}
