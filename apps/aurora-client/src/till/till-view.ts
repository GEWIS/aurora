/** What Aurora answered when the till asked for its details */
export type TillResult =
  | { kind: 'ok'; posUrl: string }
  | { kind: 'disabled' }
  | { kind: 'unregistered' }
  | { kind: 'unreachable' };

export type TillMessage = 'unreachable' | 'disabled' | 'unregistered' | 'no-address';

export type TillView =
  | { kind: 'starting' }
  | { kind: 'frame'; posUrl: string }
  | { kind: 'message'; message: TillMessage };

/**
 * Decide what the till shows after an answer from Aurora. Once the POS may be in use, i.e.
 * after the first attempt, no answer replaces it: that could interrupt a sale.
 */
export function nextView(current: TillView, result: TillResult, isFirstAttempt: boolean): TillView {
  if (current.kind === 'frame') {
    if (!isFirstAttempt || result.kind === 'unreachable') return current;
    if (result.kind === 'ok' && result.posUrl === current.posUrl) return current;
  }

  if (result.kind !== 'ok') return { kind: 'message', message: result.kind };
  if (!result.posUrl) return { kind: 'message', message: 'no-address' };
  return { kind: 'frame', posUrl: result.posUrl };
}

/**
 * Address that makes the POS return to its home POS
 */
export function homeUrl(posUrl: string): string {
  const url = new URL(posUrl);
  url.searchParams.set('home', '1');
  return url.href;
}
