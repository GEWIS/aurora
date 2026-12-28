import { authKey, getOwnTill } from '@gewis/aurora-api-client';
import type { TillResult } from './till-view';

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Log in with the key of this till and ask Aurora what to show
 */
export async function fetchTill(key: string): Promise<TillResult> {
  try {
    const login = await authKey({
      body: { key },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!login.response?.ok) return refusal(login.response?.status);

    const till = await getOwnTill({ signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!till.response?.ok || !till.data) return refusal(till.response?.status);
    return { kind: 'ok', posUrl: till.data.posUrl };
  } catch (e) {
    console.error(e);
    return { kind: 'unreachable' };
  }
}

function refusal(status: number | undefined): TillResult {
  if (status === 404) return { kind: 'unregistered' };
  if (status === 409) return { kind: 'disabled' };
  return { kind: 'unreachable' };
}
