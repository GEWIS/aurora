const KEY = 'aurora_till_key';
const POS_URL = 'aurora_till_pos_url';

// Storage can be blocked by the browser. The till then still works until it is reloaded.
function read(name: string): string | null {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
}

function write(name: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(name);
    else localStorage.setItem(name, value);
  } catch (e) {
    console.error(e);
  }
}

/**
 * Get the key of this till. A key in the address is saved and removed from the address,
 * such that it does not stay visible on the till.
 */
export function takeTillKey(): string | null {
  const url = new URL(window.location.href);
  const key = url.searchParams.get('key');
  if (!key) return read(KEY);

  write(KEY, key);
  url.searchParams.delete('key');
  window.history.replaceState(null, '', url);
  return key;
}

export function readPosUrl(): string | null {
  return read(POS_URL);
}

export function savePosUrl(posUrl: string): void {
  write(POS_URL, posUrl);
}

export function clearPosUrl(): void {
  write(POS_URL, null);
}
