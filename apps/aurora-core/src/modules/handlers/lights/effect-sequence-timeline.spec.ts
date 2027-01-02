import { describe, expect, it } from 'vitest';
import EffectSequenceTimeline from './effect-sequence-timeline';
import { LightsSequenceCue } from '../../lights/entities/sequences';
import { SequenceTempo } from '../../lights/entities/sequences/lights-sequence';

/** Get the positions (in ms) of the beats when the last cue ends at the given position */
function beatsUntil(end: number, tempos: SequenceTempo[]): number[] {
  const cue = Object.assign(new LightsSequenceCue(), {
    groupId: 1,
    timestamp: 0,
    duration: end,
    effectName: 'StaticColor',
  });
  return EffectSequenceTimeline.fromCues([cue], tempos).beats.map((b) => b.position);
}

describe('EffectSequenceTimeline', () => {
  it('should have no beats without a tempo', () => {
    expect(beatsUntil(5000, [])).toEqual([]);
  });

  it('should have a beat at the start of the tempo and none before it', () => {
    expect(beatsUntil(1800, [{ timestamp: 200, bpm: 120 }])).toEqual([200, 700, 1200, 1700]);
    expect(beatsUntil(1800, [{ timestamp: 2000, bpm: 120 }])).toEqual([]);
  });

  it('should not drift when a beat is not a whole number of ms', () => {
    const beats = beatsUntil(300_000, [{ timestamp: 200, bpm: 130 }]);

    expect(beats).toHaveLength(650);
    expect(beats.at(-1)).toBe(Math.round(200 + (649 * 60_000) / 130));
  });

  it('should have a beat at every tempo change, and not just before it', () => {
    const tempos = [
      { timestamp: 2100, bpm: 60 },
      { timestamp: 0, bpm: 120 },
    ];

    // The beat at 2000 is left out
    expect(beatsUntil(4200, tempos)).toEqual([0, 500, 1000, 1500, 2100, 3100, 4100]);
  });

  it('should keep a beat that is more than half a beat before a change', () => {
    const tempos = [
      { timestamp: 0, bpm: 120 },
      { timestamp: 1300, bpm: 60 },
    ];

    expect(beatsUntil(2400, tempos)).toEqual([0, 500, 1000, 1300, 2300]);
  });

  it('should count a beat from its own position', () => {
    const cue = Object.assign(new LightsSequenceCue(), { timestamp: 0, duration: 5000 });
    const timeline = EffectSequenceTimeline.fromCues([cue], [{ timestamp: 200, bpm: 120 }]);

    expect([0, 199, 200, 699, 700].map((p) => timeline.countBeats(p))).toEqual([0, 0, 1, 1, 2]);
  });
});
