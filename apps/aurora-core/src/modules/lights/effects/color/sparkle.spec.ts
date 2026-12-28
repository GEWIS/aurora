import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LightsGroup } from '../../entities';
import { RgbColor } from '../../color-definitions';
import Sparkle from './sparkle';

describe('Sparkle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not fall behind its cycle time', () => {
    const setBrightness = vi.fn<(brightness: number) => void>();
    const lightsGroup = {
      pars: [{ fixture: { setBrightness, setColor: vi.fn() } }],
      movingHeadRgbs: [],
    } as unknown as LightsGroup;

    const effect = Sparkle.build({
      colors: [RgbColor.RED],
      ratio: 1,
      dimDuration: 1,
      cycleTime: 500,
    })(lightsGroup);
    for (let ms = 0; ms < 60_500; ms += 29) {
      effect.tick();
      vi.advanceTimersByTime(29);
    }

    const flashes = setBrightness.mock.calls.filter(([brightness]) => brightness === 1);
    expect(flashes).toHaveLength(120);
  });
});
