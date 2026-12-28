import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LightsGroup } from '../../entities';
import ZigZag, { ZigZagProps } from './zig-zag';

/** Every [pan, tilt] the moving head is sent to during one cycle */
const getPositions = (props: ZigZagProps): [number, number][] => {
  const setPositionRel = vi.fn<(pan: number, tilt: number) => void>();
  const lightsGroup = {
    movingHeadWheels: [],
    movingHeadRgbs: [{ fixture: { setPositionRel } }],
  } as unknown as LightsGroup;

  const effect = ZigZag.build({ cycleTime: 10000, ...props })(lightsGroup);
  for (let i = 0; i < 100; i++) {
    effect.tick();
    vi.advanceTimersByTime(99);
  }
  return setPositionRel.mock.calls;
};

const getRange = (values: number[]) => Math.max(...values) - Math.min(...values);

describe('ZigZag', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('only tilts when the horizontal radius is 0', () => {
    const positions = getPositions({ horizontalRadius: 0 });

    expect(getRange(positions.map(([pan]) => pan))).toBe(0);
    expect(getRange(positions.map(([, tilt]) => tilt))).toBeGreaterThan(0.5);
  });

  it('only pans when the vertical radius is 0', () => {
    const positions = getPositions({ verticalRadius: 0 });

    expect(getRange(positions.map(([pan]) => pan))).toBeGreaterThan(0.2);
    expect(getRange(positions.map(([, tilt]) => tilt))).toBe(0);
  });
});
