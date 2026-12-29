import { beforeEach, expect, it, vi } from 'vitest';
import { authKey, getOwnTill } from '@gewis/aurora-api-client';
import { fetchTill } from './till-api';

vi.mock('@gewis/aurora-api-client', () => ({ authKey: vi.fn(), getOwnTill: vi.fn() }));

const answer = (status: number, data?: unknown) =>
  ({ data, response: { ok: status < 300, status } }) as never;
const noResponse = { error: new TypeError('Failed to fetch') } as never;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authKey).mockResolvedValue(answer(200, {}));
});

it('logs in with the key before asking for the till', async () => {
  vi.mocked(getOwnTill).mockResolvedValue(
    answer(200, { id: 1, name: 'Bar', posUrl: 'https://pos.test/' }),
  );

  expect(await fetchTill('abc')).toEqual({ kind: 'ok', posUrl: 'https://pos.test/' });

  expect(authKey).toHaveBeenCalledWith(expect.objectContaining({ body: { key: 'abc' } }));
  expect(vi.mocked(authKey).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(getOwnTill).mock.invocationCallOrder[0],
  );
});

it.each([
  [404, 'unregistered'],
  [500, 'unreachable'],
  [502, 'unreachable'],
])('reads a login answer %s as %s', async (status, kind) => {
  vi.mocked(authKey).mockResolvedValue(answer(status));
  expect(await fetchTill('abc')).toEqual({ kind });
  expect(getOwnTill).not.toHaveBeenCalled();
});

it.each([
  [404, 'unregistered'],
  [409, 'disabled'],
  [401, 'unreachable'],
  [500, 'unreachable'],
])('reads a till answer %s as %s', async (status, kind) => {
  vi.mocked(getOwnTill).mockResolvedValue(answer(status));
  expect(await fetchTill('abc')).toEqual({ kind });
});

it('reads a missing answer as unreachable', async () => {
  vi.mocked(authKey).mockResolvedValueOnce(noResponse);
  expect(await fetchTill('abc')).toEqual({ kind: 'unreachable' });

  vi.mocked(getOwnTill).mockResolvedValueOnce(noResponse);
  expect(await fetchTill('abc')).toEqual({ kind: 'unreachable' });

  vi.mocked(authKey).mockRejectedValueOnce(new Error('offline'));
  expect(await fetchTill('abc')).toEqual({ kind: 'unreachable' });
});

it('gives up on a request that never ends', async () => {
  vi.mocked(getOwnTill).mockResolvedValue(answer(200, { posUrl: '' }));
  await fetchTill('abc');
  expect(vi.mocked(authKey).mock.calls[0][0]!.signal).toBeInstanceOf(AbortSignal);
  expect(vi.mocked(getOwnTill).mock.calls[0][0]!.signal).toBeInstanceOf(AbortSignal);
});
