import { useEffect, useRef, useState } from 'react';
import { connectTill } from './till-connection';
import { clearPosUrl, readPosUrl, savePosUrl, takeTillKey } from './till-storage';
import { homeUrl, nextView, type TillMessage, type TillView } from './till-view';
import TillFrame from './TillFrame';

const MESSAGES: Record<TillMessage, string> = {
  unreachable: "Can't reach Aurora. Trying again…",
  disabled: 'Tills are disabled in Aurora.',
  unregistered: 'This till is not registered. Open the setup address from Aurora on this machine.',
  'no-address': 'No POS address is set in Aurora.',
};

function initialView(key: string | null): TillView {
  if (!key) return { kind: 'message', message: 'unregistered' };
  const posUrl = readPosUrl();
  return posUrl ? { kind: 'frame', posUrl } : { kind: 'starting' };
}

/**
 * Page for SudoSOS tills. It shows the POS in a frame and keeps working when the core is down.
 */
export default function TillApp() {
  const [key] = useState(takeTillKey);
  const [view, setView] = useState(() => initialView(key));
  // Frames with another load number are new elements, so the POS loads again
  const [load, setLoad] = useState({ number: 0, home: false });
  const currentView = useRef(view);

  useEffect(() => {
    if (!key) return undefined;
    let latestPosUrl = '';

    const remember = (posUrl: string) => {
      latestPosUrl = posUrl;
      savePosUrl(posUrl);
    };

    const show = (next: TillView, home: boolean) => {
      currentView.current = next;
      setView(next);
      setLoad(({ number }) => ({ number: number + 1, home }));
    };

    return connectTill(key, {
      onResult: (result, isFirstAttempt) => {
        if (result.kind === 'ok' && result.posUrl) remember(result.posUrl);

        const next = nextView(currentView.current, result, isFirstAttempt);
        if (next === currentView.current) return;
        if (next.kind === 'message' && next.message !== 'unreachable') clearPosUrl();
        show(next, false);
      },
      onReload: ({ home, posUrl }) => {
        if (currentView.current.kind !== 'frame') return;
        if (posUrl) remember(posUrl);
        show({ kind: 'frame', posUrl: latestPosUrl || currentView.current.posUrl }, home);
      },
    });
  }, [key]);

  if (view.kind === 'frame') {
    return <TillFrame key={load.number} src={load.home ? homeUrl(view.posUrl) : view.posUrl} />;
  }

  return (
    <main className="fixed inset-0 flex items-center justify-center bg-black p-16 text-center text-4xl text-white">
      {view.kind === 'message' && <p role="alert">{MESSAGES[view.message]}</p>}
    </main>
  );
}
