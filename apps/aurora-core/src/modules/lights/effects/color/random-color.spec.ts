import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LightsGroup } from '../../entities';
import { RgbColor } from '../../color-definitions';
import RandomColor from './random-color';

describe('RandomColor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Alternating values swap the two pars on every new permutation
    let random = 0;
    vi.spyOn(Math, 'random').mockImplementation(() => {
      random = random === 0 ? 0.9 : 0;
      return random;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('does not fall behind its cycle time', () => {
    const setColor = vi.fn<(color: RgbColor) => void>();
    const lightsGroup = {
      pars: [{ fixture: { setColor } }, { fixture: { setColor: vi.fn() } }],
      movingHeadRgbs: [],
    } as unknown as LightsGroup;

    const effect = RandomColor.build({
      colors: [RgbColor.RED, RgbColor.BLUE],
      customCycleTime: 500,
    })(lightsGroup);
    for (let ms = 0; ms < 60_500; ms += 29) {
      effect.tick();
      vi.advanceTimersByTime(29);
    }

    const colors = setColor.mock.calls.map(([color]) => color);
    const switches = colors.filter((color, i) => i > 0 && color !== colors[i - 1]);
    expect(switches).toHaveLength(120);
  });

  it('switches at the same moments when joined halfway', () => {
    const setColor = vi.fn<(color: RgbColor) => void>();
    const lightsGroup = {
      pars: [{ fixture: { setColor } }, { fixture: { setColor: vi.fn() } }],
      movingHeadRgbs: [],
    } as unknown as LightsGroup;
    const effect = RandomColor.build({
      colors: [RgbColor.RED, RgbColor.BLUE],
      customCycleTime: 500,
    })(lightsGroup);

    effect.startAt(new Date(Date.now() - 1300));
    effect.tick();
    vi.advanceTimersByTime(199);
    effect.tick();
    vi.advanceTimersByTime(1);
    effect.tick();

    const [joined, before, after] = setColor.mock.calls.map(([color]) => color);
    expect(before).toBe(joined);
    expect(after).not.toBe(joined);
  });
});
