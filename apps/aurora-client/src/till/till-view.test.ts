import { describe, expect, it } from 'vitest';
import { homeUrl, nextView, type TillResult, type TillView } from './till-view';

const A = 'https://pos.test/';
const B = 'https://other.test/';
const frameA: TillView = { kind: 'frame', posUrl: A };
const failures = ['unreachable', 'disabled', 'unregistered'] as const;

describe('nextView', () => {
  it.each<TillResult>([
    { kind: 'ok', posUrl: A },
    { kind: 'ok', posUrl: B },
    { kind: 'ok', posUrl: '' },
    { kind: 'disabled' },
    { kind: 'unregistered' },
    { kind: 'unreachable' },
  ])('keeps the same frame after the first attempt, whatever happens: %o', (result) => {
    expect(nextView(frameA, result, false)).toBe(frameA);
  });

  it('keeps the frame if the first attempt confirms it or fails', () => {
    expect(nextView(frameA, { kind: 'ok', posUrl: A }, true)).toBe(frameA);
    expect(nextView(frameA, { kind: 'unreachable' }, true)).toBe(frameA);
  });

  it('follows the first answer of Aurora', () => {
    expect(nextView(frameA, { kind: 'ok', posUrl: B }, true)).toEqual({ kind: 'frame', posUrl: B });
    expect(nextView(frameA, { kind: 'ok', posUrl: '' }, true)).toEqual({
      kind: 'message',
      message: 'no-address',
    });
    expect(nextView(frameA, { kind: 'disabled' }, true)).toEqual({
      kind: 'message',
      message: 'disabled',
    });
    expect(nextView(frameA, { kind: 'unregistered' }, true)).toEqual({
      kind: 'message',
      message: 'unregistered',
    });
  });

  describe.each<TillView>([{ kind: 'starting' }, { kind: 'message', message: 'unreachable' }])(
    'without a frame (%o)',
    (current) => {
      it.each([true, false])('shows the answer, with isFirstAttempt=%s', (first) => {
        expect(nextView(current, { kind: 'ok', posUrl: A }, first)).toEqual(frameA);
        expect(nextView(current, { kind: 'ok', posUrl: '' }, first)).toEqual({
          kind: 'message',
          message: 'no-address',
        });
        failures.forEach((kind) => {
          expect(nextView(current, { kind }, first)).toEqual({ kind: 'message', message: kind });
        });
      });
    },
  );
});

describe('homeUrl', () => {
  it('adds the home flag and keeps the path and query', () => {
    expect(homeUrl('https://pos.test/')).toBe('https://pos.test/?home=1');
    expect(homeUrl('https://pos.test/app?x=1')).toBe('https://pos.test/app?x=1&home=1');
  });
});
