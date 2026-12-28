import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LightsGroup } from '../../entities';
import { RgbColor } from '../../color-definitions';
import { BeatEvent } from '../../../events/music-emitter-events';
import { LightsEffectDirection, LightsEffectPattern } from '../lights-effect-pattern';
import BeatFadeOut, { BeatFadeOutProps } from './beat-fade-out';

const setup = (props: Partial<BeatFadeOutProps>) => {
  const setBrightness = vi.fn<(brightness: number) => void>();
  const setColor = vi.fn<(color: RgbColor) => void>();
  const lightsGroup = {
    gridSizeX: 2,
    gridSizeY: 1,
    pars: [{ positionX: 0, positionY: 0, fixture: { setBrightness, setColor } }],
    movingHeadRgbs: [],
    movingHeadWheels: [],
  } as unknown as LightsGroup;

  const effect = BeatFadeOut.build({
    colors: [RgbColor.RED, RgbColor.BLUE],
    enableFade: true,
    ...props,
  })(lightsGroup);
  return { effect, setBrightness, setColor };
};

describe('BeatFadeOut', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // The cycle times give steps of 500 ms: 4 steps horizontally, 3 diagonally
  it.each([
    [LightsEffectPattern.HORIZONTAL, LightsEffectDirection.FORWARDS, 2000],
    [LightsEffectPattern.HORIZONTAL, LightsEffectDirection.BACKWARDS, 2000],
    [LightsEffectPattern.DIAGONAL_TOP_LEFT_TO_BOTTOM_RIGHT, LightsEffectDirection.FORWARDS, 1500],
    [LightsEffectPattern.DIAGONAL_TOP_LEFT_TO_BOTTOM_RIGHT, LightsEffectDirection.BACKWARDS, 1500],
  ])('fades every step of a custom cycle (%s, %s)', (pattern, direction, customCycleTime) => {
    const { effect, setBrightness, setColor } = setup({ pattern, direction, customCycleTime });
    for (let ms = 0; ms < 10_000; ms += 29) {
      effect.tick();
      vi.advanceTimersByTime(29);
    }

    const brightnesses = setBrightness.mock.calls.map(([brightness]) => brightness);
    const colors = setColor.mock.calls.map(([color]) => color);
    const ticks = brightnesses.map((_, i) => i).slice(1);
    const fadeStarts = ticks.filter((i) => brightnesses[i] > brightnesses[i - 1]);
    const colorSwitches = ticks.filter((i) => colors[i] !== colors[i - 1]);

    expect(fadeStarts).toHaveLength(20);
    fadeStarts.forEach((i) => expect(brightnesses[i]).toBeGreaterThan(0.9));
    expect(Math.min(...brightnesses)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...brightnesses)).toBeLessThanOrEqual(1);
    expect(colorSwitches.length).toBeGreaterThan(0);
    expect(fadeStarts).toEqual(expect.arrayContaining(colorSwitches));
  });

  it('stays at full brightness during a custom cycle without fade', () => {
    const { effect, setBrightness } = setup({ enableFade: false, customCycleTime: 2000 });
    for (let ms = 0; ms < 4000; ms += 29) {
      effect.tick();
      vi.advanceTimersByTime(29);
    }

    expect(new Set(setBrightness.mock.calls.flat())).toEqual(new Set([1]));
  });

  it('restarts the fade on every beat without a custom cycle time', () => {
    const { effect, setBrightness } = setup({});
    for (let i = 0; i < 2; i++) {
      effect.beat({ beat: { duration: 0.5 } } as BeatEvent);
      effect.tick();
      vi.advanceTimersByTime(250);
      effect.tick();
      vi.advanceTimersByTime(250);
      effect.tick();
    }

    expect(setBrightness.mock.calls.flat()).toEqual([1, 0.5, 0, 1, 0.5, 0]);
  });
});
