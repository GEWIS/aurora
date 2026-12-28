import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LightsGroup } from '../../entities';
import { RgbColor } from '../../color-definitions';
import BackgroundPulse from './background-pulse';

/** Number of different colors a single par shows over a few cycles */
const countShownColors = (ratio?: number): number => {
  const setCustomColor = vi.fn();
  const lightsGroup = {
    pars: [{ fixture: { setCustomColor, color: { canShowFullColor: () => true } } }],
    movingHeadRgbs: [],
  } as unknown as LightsGroup;

  const effect = BackgroundPulse.build({
    colors: [RgbColor.RED, RgbColor.BLUE],
    ratio,
  })(lightsGroup);
  for (let i = 0; i < 50; i++) {
    effect.tick();
    vi.advanceTimersByTime(100);
  }
  return new Set(setCustomColor.mock.calls.map(([color]) => JSON.stringify(color))).size;
};

describe('BackgroundPulse', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('pulses when no ratio is given', () => {
    expect(countShownColors()).toBeGreaterThan(1);
  });

  it('only shows the background color when the ratio is 0', () => {
    expect(countShownColors(0)).toBe(1);
  });

  it('does not fall behind its cycle time', () => {
    const setCustomColor = vi.fn<(color: { blueChannel: number }) => void>();
    const lightsGroup = {
      pars: [{ fixture: { setCustomColor, color: { canShowFullColor: () => true } } }],
      movingHeadRgbs: [],
    } as unknown as LightsGroup;

    const effect = BackgroundPulse.build({
      colors: [RgbColor.RED, RgbColor.BLUE],
      ratio: 1,
      cycleTime: 500,
      pulseDuration: 58,
    })(lightsGroup);
    for (let ms = 0; ms < 60_500; ms += 29) {
      effect.tick();
      vi.advanceTimersByTime(29);
    }

    const pulses = setCustomColor.mock.calls.filter(([color]) => color.blueChannel > 0);
    expect(pulses).toHaveLength(120);
  });
});
