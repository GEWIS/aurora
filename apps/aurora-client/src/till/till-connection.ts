import { io, type Socket } from 'socket.io-client';
import { fetchTill } from './till-api';
import type { TillResult } from './till-view';

const RETRY_MS = 30_000;
const STATUS_MS = 5_000;

interface ReloadEvent {
  home: boolean;
  /** Current POS address. Empty if Aurora has no valid one. */
  posUrl: string;
}

interface Listeners {
  onResult: (result: TillResult, isFirstAttempt: boolean) => void;
  onReload: (event: ReloadEvent) => void;
}

/**
 * Keep this till logged in and connected to Aurora
 * @returns function that closes the connection
 */
export function connectTill(key: string, { onResult, onReload }: Listeners): () => void {
  const startTime = Date.now();
  let latencyMilliseconds = 0;
  let socket: Socket | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const closeSocket = () => {
    socket?.removeAllListeners();
    socket?.disconnect();
    socket = undefined;
  };

  const scheduleAttempt = () => {
    clearTimeout(retry);
    retry = setTimeout(() => void attempt(false), RETRY_MS);
  };

  // Socket.IO reconnects by itself after a lost connection, but not after a refusal or a
  // disconnect by the server. The login may then have expired, so start over.
  const retryIfFinal = () => {
    if (!socket?.active) scheduleAttempt();
  };

  const openSocket = () => {
    closeSocket();
    // The core reads the login only when a connection starts, so never reuse a connection
    socket = io('/till', { path: '/socket.io/', forceNew: true });
    socket.on('disconnect', retryIfFinal);
    socket.on('connect_error', retryIfFinal);
    socket.on('till:reload', (event: ReloadEvent, confirm: () => void) => {
      confirm();
      onReload(event);
    });
  };

  const attempt = async (isFirstAttempt: boolean) => {
    const result = await fetchTill(key);
    if (closed) return;

    onResult(result, isFirstAttempt);
    if (result.kind === 'ok' && !socket?.active) openSocket();
    if (result.kind !== 'ok' || !result.posUrl) scheduleAttempt();
  };

  const statusInterval = setInterval(() => {
    // Socket.IO would save up the updates of a lost connection
    if (!socket?.connected) return;
    const systemTimestamp = Date.now();
    const status = {
      uptimeSeconds: Math.floor((systemTimestamp - startTime) / 1000),
      systemTimestamp,
      latencyMilliseconds,
    };
    socket.emit('status:update', status, () => {
      latencyMilliseconds = Math.floor((Date.now() - systemTimestamp) / 2);
    });
  }, STATUS_MS);

  void attempt(true);

  return () => {
    closed = true;
    clearTimeout(retry);
    clearInterval(statusInterval);
    closeSocket();
  };
}
