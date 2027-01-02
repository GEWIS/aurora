import { ColorEffects } from '../../lights/effects/color/color-effects';
import { LIGHTS_EFFECTS_MOVEMENT } from '../../lights/effects/movement';
import { LightsSequenceCue } from '../../lights/entities/sequences';
import { SequenceTempo } from '../../lights/entities/sequences/lights-sequence';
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

export interface SequenceBeat {
  /** Position in the song (in ms) */
  position: number;
  lengthMs: number;
}

export function getLaneKind(effectName: string): SequenceLaneKind {
  if (effectName === ColorEffects.Strobe) return 'strobe';
  return LIGHTS_EFFECTS_MOVEMENT.some((e) => e.name === effectName) ? 'movement' : 'color';
}

export default class EffectSequenceTimeline extends Timeline<SequenceLane, SequenceCommand> {
  /** Beats until the last cue is over */
  public readonly beats: SequenceBeat[];

  private constructor(
    commands: SequenceCommand[],
    /** Sorted by timestamp */
    public readonly tempos: SequenceTempo[],
  ) {
    super(commands);
    this.beats = tempos.flatMap(({ timestamp, bpm }, i) => {
      const lengthMs = 60_000 / bpm;
      const next = tempos[i + 1];
      // Every tempo starts with a beat, so leave out a beat that is just before the next tempo
      const nrBeats = next
        ? Math.max(1, Math.round((next.timestamp - timestamp) / lengthMs))
        : Math.max(0, Math.floor((this.end - timestamp) / lengthMs) + 1);
      return Array.from({ length: nrBeats }, (_, j) => ({
        position: Math.round(timestamp + j * lengthMs),
        lengthMs,
      }));
    });
  }

  public get groupIds(): number[] {
    return [...new Set(this.commands.map((c) => c.groupId))];
  }

  /** Time (in ms) at which the last cue is over */
  public get end(): number {
    return this.commands.at(-1)?.startTime ?? 0;
  }

  /**
   * Get the number of beats at or before the given position
   * @param position
   */
  public countBeats(position: number): number {
    return this.beats.findLastIndex((b) => b.position <= position) + 1;
  }

  public static fromCues(
    cues: LightsSequenceCue[],
    tempos: SequenceTempo[],
  ): EffectSequenceTimeline {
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
      [...tempos].sort((a, b) => a.timestamp - b.timestamp),
    );
  }
}
