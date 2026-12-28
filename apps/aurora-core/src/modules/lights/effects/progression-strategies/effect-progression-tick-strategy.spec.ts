import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EffectProgressionTickStrategy from './effect-progression-tick-strategy';

const getProgressions = (strategy: EffectProgressionTickStrategy, duration: number): number[] => {
  const progressions: number[] = [];
  for (let ms = 0; ms < duration; ms += 29) {
    strategy.tick();
    progressions.push(strategy.getProgression(new Date()));
    vi.advanceTimersByTime(29);
  }
  return progressions;
};

describe('EffectProgressionTickStrategy', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    [425, 141],
    [500, 120],
    [1000, 60],
  ])('does not fall behind a cycle time of %i ms', (cycleTime, expectedCycles) => {
    const progressions = getProgressions(new EffectProgressionTickStrategy(cycleTime), 60_100);

    const restarts = progressions.filter((p, i) => i > 0 && p < progressions[i - 1]);
    expect(restarts).toHaveLength(expectedCycles);
  });

  it('stays finished after a single cycle', () => {
    const progressions = getProgressions(new EffectProgressionTickStrategy(500, true), 2000);

    expect(progressions.filter((p) => p < 1)).toHaveLength(18);
    expect(progressions.at(-1)).toBe(1);
  });
});
