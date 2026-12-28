import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { io } from 'socket.io-client';
import { fetchTill } from './till-api';
import TillApp from './TillApp';

vi.mock('./till-api', () => ({ fetchTill: vi.fn() }));
vi.mock('socket.io-client', () => ({ io: vi.fn() }));

const POS = 'https://pos.test/';

type Listener = (...args: unknown[]) => void;

class FakeSocket {
  connected = true;
  active = true;
  emit = vi.fn();
  disconnect = vi.fn();
  private listeners = new Map<string, Listener>();

  on(event: string, listener: Listener) {
    this.listeners.set(event, listener);
    return this;
  }

  removeAllListeners() {
    this.listeners.clear();
    return this;
  }

  receive(event: string, ...args: unknown[]) {
    act(() => this.listeners.get(event)?.(...args));
  }
}

let sockets: FakeSocket[];

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  localStorage.clear();
  localStorage.setItem('aurora_till_key', 'abc');
  window.history.replaceState(null, '', '/till');
  sockets = [];
  vi.mocked(io).mockImplementation(() => {
    const socket = new FakeSocket();
    sockets.push(socket);
    return socket as never;
  });
  vi.mocked(fetchTill).mockResolvedValue({ kind: 'ok', posUrl: POS });
});

afterEach(() => {
  vi.useRealTimers();
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const savedUrl = () => localStorage.getItem('aurora_till_pos_url');
const frame = () => screen.getByTitle('SudoSOS');
const saveUrl = () => localStorage.setItem('aurora_till_pos_url', POS);

async function start() {
  const result = render(<TillApp />);
  await wait();
  return result;
}

describe('starting', () => {
  it('shows the saved POS without waiting for Aurora', () => {
    saveUrl();
    vi.mocked(fetchTill).mockReturnValue(new Promise(() => {}));
    render(<TillApp />);
    expect(frame()).toHaveAttribute('src', POS);
  });

  it('keeps the saved POS when Aurora is down', async () => {
    saveUrl();
    vi.mocked(fetchTill).mockResolvedValue({ kind: 'unreachable' });
    await start();
    expect(frame()).toHaveAttribute('src', POS);
    expect(savedUrl()).toBe(POS);
  });

  it('needs a key', async () => {
    localStorage.clear();
    await start();
    expect(screen.getByText(/This till is not registered/)).toBeVisible();
    await wait(60_000);
    expect(fetchTill).not.toHaveBeenCalled();
  });

  it('keeps trying until Aurora answers', async () => {
    vi.mocked(fetchTill).mockResolvedValueOnce({ kind: 'unreachable' });
    await start();
    expect(screen.getByText(/Can't reach Aurora/)).toBeVisible();

    await wait(30_000);
    expect(frame()).toHaveAttribute('src', POS);
    expect(savedUrl()).toBe(POS);
  });

  it.each([
    [{ kind: 'disabled' } as const, /Tills are disabled/],
    [{ kind: 'unregistered' } as const, /This till is not registered/],
    [{ kind: 'ok', posUrl: '' } as const, /No POS address is set in Aurora/],
  ])('follows the first answer %o and forgets the POS', async (result, text) => {
    saveUrl();
    vi.mocked(fetchTill).mockResolvedValue(result);
    await start();
    expect(screen.getByText(text)).toBeVisible();
    expect(screen.queryByTitle('SudoSOS')).toBeNull();
    expect(savedUrl()).toBeNull();
  });

  it('shows the POS once an address is set, without losing its connection', async () => {
    vi.mocked(fetchTill).mockResolvedValueOnce({ kind: 'ok', posUrl: '' });
    await start();
    await wait(30_000);
    expect(frame()).toHaveAttribute('src', POS);
    expect(sockets).toHaveLength(1);

    await wait(60_000);
    expect(fetchTill).toHaveBeenCalledTimes(2);
  });
});

describe('connection', () => {
  it('connects and reports its status every 5 seconds', async () => {
    await start();
    expect(io).toHaveBeenCalledExactlyOnceWith(
      '/till',
      expect.objectContaining({ forceNew: true }),
    );

    await wait(10_000);
    const updates = sockets[0].emit.mock.calls.filter(([event]) => event === 'status:update');
    expect(updates).toHaveLength(2);
    expect(updates[1][1]).toMatchObject({ uptimeSeconds: 10, latencyMilliseconds: 0 });
  });

  it('does not queue status updates while disconnected', async () => {
    await start();
    sockets[0].connected = false;
    await wait(20_000);
    expect(sockets[0].emit).not.toHaveBeenCalled();
  });

  it('leaves the POS alone when the core restarts', async () => {
    await start();
    const before = frame();

    sockets[0].receive('disconnect');
    sockets[0].receive('connect_error');
    sockets[0].receive('connect');
    await wait(60_000);

    expect(fetchTill).toHaveBeenCalledTimes(1);
    expect(frame()).toBe(before);
  });

  it.each(['disconnect', 'connect_error'])('logs in again after a final %s', async (event) => {
    await start();
    const before = frame();
    sockets[0].active = false;
    sockets[0].receive(event);

    await wait(29_000);
    expect(fetchTill).toHaveBeenCalledTimes(1);
    await wait(1_000);

    expect(fetchTill).toHaveBeenCalledTimes(2);
    expect(fetchTill).toHaveBeenLastCalledWith('abc');
    expect(sockets).toHaveLength(2);
    expect(sockets[0].disconnect).toHaveBeenCalled();
    expect(frame()).toBe(before);
  });

  it('keeps the POS when a later login is refused', async () => {
    await start();
    const before = frame();
    vi.mocked(fetchTill).mockResolvedValue({ kind: 'disabled' });
    sockets[0].active = false;
    sockets[0].receive('disconnect');
    await wait(30_000);

    expect(fetchTill).toHaveBeenCalledTimes(2);
    expect(frame()).toBe(before);
    expect(savedUrl()).toBe(POS);
  });

  it('stops when the page closes', async () => {
    const { unmount } = await start();
    sockets[0].active = false;
    sockets[0].receive('disconnect');
    unmount();
    await wait(60_000);

    expect(sockets[0].disconnect).toHaveBeenCalled();
    expect(sockets[0].emit).not.toHaveBeenCalled();
    expect(fetchTill).toHaveBeenCalledTimes(1);
  });
});

describe('till:reload', () => {
  it.each([
    [true, `${POS}?home=1`],
    [false, POS],
  ])('loads the POS again, with home=%s', async (home, src) => {
    await start();
    const before = frame();
    const confirm = vi.fn();

    sockets[0].receive('till:reload', { home, posUrl: POS }, confirm);

    expect(confirm).toHaveBeenCalledOnce();
    expect(frame()).not.toBe(before);
    expect(frame()).toHaveAttribute('src', src);
  });

  it('uses and saves the address that comes with the reload', async () => {
    await start();
    const payload = { home: true, posUrl: 'https://corrected.test/' };
    sockets[0].receive('till:reload', payload, vi.fn());
    expect(frame()).toHaveAttribute('src', 'https://corrected.test/?home=1');
    expect(savedUrl()).toBe('https://corrected.test/');
  });

  it('keeps the known address if the reload comes without one', async () => {
    await start();
    sockets[0].receive('till:reload', { home: false, posUrl: '' }, vi.fn());
    expect(frame()).toHaveAttribute('src', POS);
    expect(savedUrl()).toBe(POS);
  });

  it('uses the address of a later login', async () => {
    await start();
    vi.mocked(fetchTill).mockResolvedValue({ kind: 'ok', posUrl: 'https://new.test/' });
    sockets[0].active = false;
    sockets[0].receive('disconnect');
    await wait(30_000);
    expect(frame()).toHaveAttribute('src', POS);

    sockets[1].receive('till:reload', { home: false, posUrl: '' }, vi.fn());
    expect(frame()).toHaveAttribute('src', 'https://new.test/');
  });

  it('keeps showing a message', async () => {
    vi.mocked(fetchTill).mockResolvedValue({ kind: 'ok', posUrl: '' });
    await start();
    const confirm = vi.fn();
    sockets[0].receive('till:reload', { home: true, posUrl: '' }, confirm);

    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.getByText(/No POS address is set in Aurora/)).toBeVisible();
  });
});
