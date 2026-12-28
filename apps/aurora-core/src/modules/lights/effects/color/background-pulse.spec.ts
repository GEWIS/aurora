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

  it('looks the same when joined halfway', () => {
    const build = () => {
      const setCustomColor = vi.fn();
      const fixture = { setCustomColor, color: { canShowFullColor: () => true } };
      const lightsGroup = {
        pars: [{ fixture }, { fixture }, { fixture }, { fixture }],
        movingHeadRgbs: [],
      } as unknown as LightsGroup;
      const effect = BackgroundPulse.build({
        colors: [RgbColor.RED, RgbColor.GREEN, RgbColor.BLUE],
        ratio: 0.25,
        cycleTime: 500,
        pulseDuration: 1600,
      })(lightsGroup);
      return { effect, setCustomColor };
    };
    const startTime = new Date();
    const running = build();
    for (let ms = 0; ms < 5300; ms += 100) {
      running.effect.tick();
      vi.advanceTimersByTime(100);
    }
    running.setCustomColor.mockClear();

    const joined = build();
    joined.effect.startAt(startTime);
    for (let ms = 0; ms < 2000; ms += 100) {
      running.effect.tick();
      joined.effect.tick();
      vi.advanceTimersByTime(100);
    }

    expect(joined.setCustomColor.mock.calls).toEqual(running.setCustomColor.mock.calls);
  });
});
