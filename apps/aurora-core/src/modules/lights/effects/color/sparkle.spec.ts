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

  it('looks the same when joined halfway', () => {
    const build = () => {
      const output: unknown[] = [];
      const fixture = {
        setBrightness: (brightness: number) => output.push(brightness),
        setColor: (color: RgbColor) => output.push(color),
      };
      const lightsGroup = { pars: [{ fixture }], movingHeadRgbs: [] } as unknown as LightsGroup;
      const effect = Sparkle.build({
        colors: [RgbColor.RED, RgbColor.GREEN, RgbColor.BLUE],
        ratio: 1,
        dimDuration: 800,
        cycleTime: 500,
      })(lightsGroup);
      return { effect, output };
    };
    const startTime = new Date();
    const running = build();
    for (let ms = 0; ms < 2300; ms += 100) {
      running.effect.tick();
      vi.advanceTimersByTime(100);
    }
    running.output.length = 0;

    const joined = build();
    joined.effect.startAt(startTime);
    for (let ms = 0; ms < 1000; ms += 100) {
      running.effect.tick();
      joined.effect.tick();
      vi.advanceTimersByTime(100);
    }

    expect(joined.output.slice(0, 2)).toEqual([RgbColor.GREEN, 0.625]);
    expect(joined.output).toEqual(running.output);
  });

  it('does not enable lights when joined halfway if it follows the beat', () => {
    const setBrightness = vi.fn<(brightness: number) => void>();
    const lightsGroup = {
      pars: [{ fixture: { setBrightness, setColor: vi.fn() } }],
      movingHeadRgbs: [],
    } as unknown as LightsGroup;
    const effect = Sparkle.build({ colors: [RgbColor.RED], ratio: 1 })(lightsGroup);

    effect.startAt(new Date(Date.now() - 2300));
    effect.tick();

    expect(setBrightness).toHaveBeenLastCalledWith(0);
  });
});
