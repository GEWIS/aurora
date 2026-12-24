import { useCallback, useEffect, useRef, useState } from 'react';
import { authKey, type AuthUser, getInformation } from '@gewis/aurora-api-client';

export interface ControllerAuthState {
  user: AuthUser | null;
  loading: boolean;
  submitting: boolean;
  error: string | null;
  loginWithKey: (key: string) => Promise<void>;
}

const UNREACHABLE_MESSAGE = 'Could not reach Aurora Core to authenticate.';

/** The dev server proxy answers with a 5xx when Aurora Core itself is down. */
function isCoreUnreachable(response: Response | undefined): boolean {
  return !response || response.status >= 500;
}

function stripKeyFromUrl(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('key')) return;
  url.searchParams.delete('key');
  const next = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(null, '', next);
}

function validateControllerUser(user: AuthUser | undefined): string | null {
  if (!user) return 'Authentication failed.';
  if (user.lightsControllerId == null) {
    return `Authenticated as "${user.name}", which is not a lights controller (no lightsControllerId).`;
  }
  return null;
}

export function useControllerAuth(): ControllerAuthState {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initialKeyRef = useRef<string | null>(
    new URLSearchParams(window.location.search).get('key'),
  );

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const urlKey = initialKeyRef.current;

      if (urlKey) {
        try {
          const res = await authKey({ body: { key: urlKey } });
          if (cancelled) return;
          if (!res.response?.ok || !res.data) {
            setError(
              isCoreUnreachable(res.response)
                ? UNREACHABLE_MESSAGE
                : 'Failed to authenticate with the provided API key.',
            );
            return;
          }
          const validationError = validateControllerUser(res.data);
          if (validationError) {
            setError(validationError);
            return;
          }
          stripKeyFromUrl();
          setUser(res.data);
          setError(null);
        } catch {
          if (!cancelled) setError(UNREACHABLE_MESSAGE);
        }
        return;
      }

      try {
        const res = await getInformation();
        if (cancelled) return;
        if (res.response?.ok && res.data) {
          const validationError = validateControllerUser(res.data);
          if (validationError) {
            setError(validationError);
            return;
          }
          setUser(res.data);
          setError(null);
        } else if (isCoreUnreachable(res.response)) {
          setError(UNREACHABLE_MESSAGE);
        }
      } catch {
        if (!cancelled) setError(UNREACHABLE_MESSAGE);
      }
    }

    void bootstrap().finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const loginWithKey = useCallback(async (rawKey: string) => {
    const key = rawKey.trim();
    if (!key) {
      setError('Please enter a lights controller API key.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const res = await authKey({ body: { key } });
      if (!res.response?.ok || !res.data) {
        setError(
          isCoreUnreachable(res.response)
            ? UNREACHABLE_MESSAGE
            : 'Invalid API key or authentication rejected by Aurora Core.',
        );
        return;
      }
      const validationError = validateControllerUser(res.data);
      if (validationError) {
        setError(validationError);
        return;
      }
      stripKeyFromUrl();
      setUser(res.data);
    } catch {
      setError(UNREACHABLE_MESSAGE);
    } finally {
      setSubmitting(false);
    }
  }, []);

  return { user, loading, submitting, error, loginWithKey };
}

interface LoginFormProps {
  submitting: boolean;
  error: string | null;
  onSubmit: (key: string) => Promise<void>;
}

export function KeyLoginForm({ submitting, error, onSubmit }: LoginFormProps) {
  const [keyInput, setKeyInput] = useState('');

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void onSubmit(keyInput);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#090c10] p-6 text-slate-200">
      <form
        className="flex w-full max-w-md flex-col gap-4 rounded-xl border border-slate-800 bg-[#111620] p-6 shadow-xl"
        onSubmit={handleSubmit}
      >
        <h1 className="text-xl font-bold text-slate-100">Aurora Lights Simulator</h1>
        <p className="text-sm text-slate-400">
          Sign in with a lights controller API key (or open with{' '}
          <code className="font-mono text-xs text-slate-300">?key=…</code>).
        </p>
        {error && (
          <div className="rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-200">
            {error}
          </div>
        )}
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-slate-300">Controller API key</span>
          <input
            type="password"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="Paste lights controller API key"
            disabled={submitting}
            className="rounded-md border border-slate-700 bg-[#0b0e14] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none disabled:opacity-60"
          />
        </label>
        <button
          type="submit"
          disabled={submitting}
          className="cursor-pointer rounded-md border border-blue-500 bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Connecting…' : 'Connect'}
        </button>
      </form>
    </div>
  );
}
