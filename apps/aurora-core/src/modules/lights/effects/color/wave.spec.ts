import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LightsGroup } from '../../entities';
import { RgbColor } from '../../color-definitions';
import Wave from './wave';

const getBrightnesses = (cycleTime?: number): number[] => {
  const setBrightness = vi.fn<(brightness: number) => void>();
  const lightsGroup = {
    gridSizeX: 4,
    pars: [{ positionX: 0, fixture: { setBrightness, setColor: vi.fn() } }],
    movingHeadRgbs: [],
  } as unknown as LightsGroup;

  const effect = Wave.build({ colors: [RgbColor.RED], cycleTime })(lightsGroup);
  for (let i = 0; i < 40; i++) {
    effect.tick();
    vi.advanceTimersByTime(100);
  }
  return setBrightness.mock.calls.map(([brightness]) => brightness);
};

describe('Wave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the default cycle time when it is 0', () => {
    const brightnesses = getBrightnesses(0);

    expect(Math.max(...brightnesses)).toBeCloseTo(1);
    expect(brightnesses).toEqual(getBrightnesses());
  });
});
