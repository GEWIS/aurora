import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuroraSocket } from './aurora-socket';
import type { ChannelSocket } from './aurora-socket';
import { decodeDmxFrame, DMX_FRAME_LENGTH } from './protocol';

type Listener = (event: { data?: unknown }) => void;

interface Frame {
  id?: string;
  ev?: string;
  ch?: string;
  channels?: string[];
  payload?: unknown;
  ok?: boolean;
  error?: string;
}

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];

  readonly url: string;

  binaryType = 'blob';

  readyState = 0;

  sent: string[] = [];

  private listeners = new Map<string, Listener[]>();

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, listener: Listener): void {
    const listeners = this.listeners.get(type);
    if (listeners) {
      listeners.push(listener);
    } else {
      this.listeners.set(type, [listener]);
    }
  }

  removeEventListener(type: string, listener: Listener): void {
    const listeners = this.listeners.get(type);
    if (!listeners) return;
    this.listeners.set(
      type,
      listeners.filter((l) => l !== listener),
    );
  }

  send(data: string): void {
    if (this.readyState !== 1) throw new Error('WebSocket is not open');
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3;
    this.dispatch('close', {});
  }

  open(): void {
    this.readyState = 1;
    this.dispatch('open', {});
  }

  serverClose(): void {
    this.readyState = 3;
    this.dispatch('close', {});
  }

  receive(data: unknown): void {
    this.dispatch('message', { data });
  }

  private dispatch(type: string, event: { data?: unknown }): void {
    (this.listeners.get(type) ?? []).slice().forEach((listener) => listener(event));
  }
}

function frames(ws: FakeWebSocket): Frame[] {
  return ws.sent.map((data) => JSON.parse(data) as Frame);
}

function lastSocket(): FakeWebSocket {
  const ws = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
  expect(ws).toBeDefined();
  return ws;
}

function receive(ws: FakeWebSocket, frame: unknown): void {
  ws.receive(JSON.stringify(frame));
}

function openSocket(socket: AuroraSocket): FakeWebSocket {
  socket.connect();
  const ws = lastSocket();
  ws.open();
  return ws;
}

function ackLatestHello(ws: FakeWebSocket): Frame {
  const hello = frames(ws)
    .filter((frame) => frame.ev === 'hello')
    .pop();
  expect(hello).toBeDefined();
  receive(ws, { id: hello!.id, ok: true });
  return hello!;
}

function connectBase(socket: AuroraSocket): { ws: FakeWebSocket; base: ChannelSocket } {
  const base = socket.join('base');
  const ws = openSocket(socket);
  ackLatestHello(ws);
  return { ws, base };
}

function dmxFrame(values: Uint8Array, header: number[] = [3, 1]): ArrayBuffer {
  const buffer = new ArrayBuffer(DMX_FRAME_LENGTH);
  const bytes = new Uint8Array(buffer);
  bytes.set(header, 0);
  bytes.set(values, 2);
  return buffer;
}

describe('AuroraSocket', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    FakeWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('connects after the hello is acknowledged, also after a reconnect', () => {
    const socket = new AuroraSocket('ws://example.test/api/ws');
    const onConnect = vi.fn();
    const onDisconnect = vi.fn();
    const base = socket.join('base');
    base.on('connect', onConnect);
    base.on('disconnect', onDisconnect);

    socket.connect();
    socket.connect();
    expect(FakeWebSocket.instances).toHaveLength(1);

    const ws = lastSocket();
    expect(ws.url).toBe('ws://example.test/api/ws');
    expect(ws.binaryType).toBe('arraybuffer');

    ws.open();
    expect(frames(ws)).toEqual([{ id: '1', ev: 'hello', channels: ['base'] }]);
    expect(onConnect).not.toHaveBeenCalled();

    receive(ws, { id: '1', ok: true });
    expect(onConnect).toHaveBeenCalledTimes(1);

    ws.serverClose();
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    expect(onConnect).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);

    const ws2 = lastSocket();
    ws2.open();
    const hello2 = frames(ws2)[0];
    expect(hello2.channels).toEqual(['base']);
    expect(onConnect).toHaveBeenCalledTimes(1);

    receive(ws2, { id: hello2.id, ok: true });
    expect(onConnect).toHaveBeenCalledTimes(2);
  });

  it('re-sends the full channel set on join and fires connect only on the new channel', () => {
    const socket = new AuroraSocket('ws://example.test/api/ws');
    const base = socket.join('base');
    const baseConnect = vi.fn();
    base.on('connect', baseConnect);
    const ws = openSocket(socket);
    ackLatestHello(ws);
    expect(baseConnect).toHaveBeenCalledTimes(1);

    const screen = socket.join('screen');
    const screenConnect = vi.fn();
    screen.on('connect', screenConnect);

    expect(socket.join('screen')).toBe(screen);
    expect(socket.join('base')).toBe(base);

    const hellos = frames(ws).filter((frame) => frame.ev === 'hello');
    expect(hellos).toHaveLength(4);
    hellos.slice(1).forEach((hello) => expect(hello.channels).toEqual(['base', 'screen']));
    expect(screenConnect).not.toHaveBeenCalled();

    receive(ws, { id: hellos[3].id, ok: true });
    expect(screenConnect).toHaveBeenCalledTimes(1);
    expect(baseConnect).toHaveBeenCalledTimes(1);
  });

  it('leave clears listeners and forgets the channel socket', () => {
    const socket = new AuroraSocket('ws://example.test/api/ws');
    const base = socket.join('base');
    const screen = socket.join('screen');
    const ws = openSocket(socket);
    ackLatestHello(ws);

    const onBeat = vi.fn();
    const onConnect = vi.fn();
    screen.on('beat', onBeat);
    screen.on('connect', onConnect);

    socket.leave('screen');
    const hellos = frames(ws).filter((frame) => frame.ev === 'hello');
    expect(hellos[hellos.length - 1].channels).toEqual(['base']);

    const countBefore = ws.sent.length;
    socket.leave('screen');
    expect(ws.sent).toHaveLength(countBefore);

    receive(ws, { ch: 'screen', ev: 'beat', payload: [1] });
    expect(onBeat).not.toHaveBeenCalled();
    expect(onConnect).not.toHaveBeenCalled();

    const screenAgain = socket.join('screen');
    expect(screenAgain).not.toBe(screen);
    expect(socket.join('base')).toBe(base);
  });

  it('resolves requests on ok and rejects on refusal or connection loss', async () => {
    const socket = new AuroraSocket('ws://example.test/api/ws');
    const { ws, base } = connectBase(socket);

    const request = base.request('status:update', { uptimeSeconds: 5 });
    const frame = frames(ws).find((f) => f.ev === 'status:update');
    expect(frame).toMatchObject({
      ch: 'base',
      ev: 'status:update',
      payload: { uptimeSeconds: 5 },
    });
    expect(typeof frame!.id).toBe('string');
    receive(ws, { id: frame!.id, ok: true });
    await expect(request).resolves.toBeUndefined();

    const refused = base.request('status:update', {});
    const refusedFrame = frames(ws)
      .filter((f) => f.ev === 'status:update')
      .pop();
    receive(ws, { id: refusedFrame!.id, ok: false, error: 'Refused' });
    await expect(refused).rejects.toThrow('Refused');

    const unjoined = socket.join('screen');
    await expect(unjoined.request('sync_audio_timings', {})).rejects.toThrow('not joined');

    const pending = base.request('status:update', {});
    ws.serverClose();
    await expect(pending).rejects.toThrow('Connection lost');
  });

  it('reconnects when a ping is not answered', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const socket = new AuroraSocket('ws://example.test/api/ws');
    const { ws, base } = connectBase(socket);
    const onDisconnect = vi.fn();
    base.on('disconnect', onDisconnect);

    vi.advanceTimersByTime(10_000);
    const ping = frames(ws).find((frame) => frame.ev === 'ping');
    expect(ping).toBeDefined();
    expect(ws.readyState).toBe(1);

    vi.advanceTimersByTime(4999);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(onDisconnect).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(ws.readyState).toBe(3);
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    expect(consoleError).not.toHaveBeenCalled();

    vi.advanceTimersByTime(999);
    expect(FakeWebSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.instances).toHaveLength(2);
  });

  it('stays connected when a ping is answered', () => {
    const socket = new AuroraSocket('ws://example.test/api/ws');
    const { ws, base } = connectBase(socket);
    const onDisconnect = vi.fn();
    base.on('disconnect', onDisconnect);

    vi.advanceTimersByTime(10_000);
    const ping = frames(ws).find((frame) => frame.ev === 'ping');
    receive(ws, { id: ping!.id, ok: true });
    vi.advanceTimersByTime(5000);

    expect(onDisconnect).not.toHaveBeenCalled();
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('does not reconnect after close, and can connect again', () => {
    const socket = new AuroraSocket('ws://example.test/api/ws');
    const base = socket.join('base');
    const onConnect = vi.fn();
    base.on('connect', onConnect);
    const ws = openSocket(socket);
    ackLatestHello(ws);
    expect(onConnect).toHaveBeenCalledTimes(1);

    socket.close();
    expect(ws.readyState).toBe(3);
    vi.advanceTimersByTime(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);

    socket.connect();
    expect(FakeWebSocket.instances).toHaveLength(2);
    const ws2 = lastSocket();
    ws2.open();
    const hello2 = frames(ws2)[0];
    receive(ws2, { id: hello2.id, ok: true });
    expect(onConnect).toHaveBeenCalledTimes(2);
  });

  it('is safe to close while connecting and works on a later connect', () => {
    const socket = new AuroraSocket('ws://example.test/api/ws');
    socket.join('base');
    socket.connect();
    const ws = lastSocket();

    socket.close();
    ws.open();
    expect(ws.sent).toHaveLength(0);
    vi.advanceTimersByTime(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);

    socket.connect();
    expect(FakeWebSocket.instances).toHaveLength(2);
  });

  it('ignores events and close from an old socket', () => {
    const socket = new AuroraSocket('ws://example.test/api/ws');
    const { ws, base } = connectBase(socket);
    const onBeat = vi.fn();
    const onDisconnect = vi.fn();
    base.on('beat', onBeat);
    base.on('disconnect', onDisconnect);

    ws.serverClose();
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    const ws2 = lastSocket();
    ws2.open();
    const hello2 = frames(ws2)[0];
    receive(ws2, { id: hello2.id, ok: true });
    expect(onDisconnect).toHaveBeenCalledTimes(1);

    receive(ws, { ch: 'base', ev: 'beat', payload: {} });
    ws.serverClose();
    expect(onBeat).not.toHaveBeenCalled();
    expect(onDisconnect).toHaveBeenCalledTimes(1);

    receive(ws2, { ch: 'base', ev: 'beat', payload: {} });
    expect(onBeat).toHaveBeenCalledTimes(1);
  });

  it('keeps serving after a refused hello without looping', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const socket = new AuroraSocket('ws://example.test/api/ws');
    const base = socket.join('base');
    const onConnect = vi.fn();
    base.on('connect', onConnect);
    const ws = openSocket(socket);
    const hello = frames(ws)[0];

    receive(ws, { id: hello.id, ok: false, error: 'Forbidden channel' });
    expect(consoleError).toHaveBeenCalled();
    expect(onConnect).not.toHaveBeenCalled();
    expect(ws.sent.filter((data) => JSON.parse(data).ev === 'hello')).toHaveLength(1);

    vi.advanceTimersByTime(10_000);
    expect(ws.sent.filter((data) => JSON.parse(data).ev === 'hello')).toHaveLength(1);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('isolates throwing and self-removing listeners', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const socket = new AuroraSocket('ws://example.test/api/ws');
    const { ws, base } = connectBase(socket);
    const selfRemoving = vi.fn(() => base.off('beat', selfRemoving));
    const throwing = vi.fn(() => {
      throw new Error('boom');
    });
    const last = vi.fn();

    base.on('beat', selfRemoving);
    base.on('beat', throwing);
    base.on('beat', last);
    receive(ws, { ch: 'base', ev: 'beat', payload: 1 });
    receive(ws, { ch: 'base', ev: 'beat', payload: 2 });

    expect(selfRemoving).toHaveBeenCalledTimes(1);
    expect(throwing).toHaveBeenCalledTimes(2);
    expect(last).toHaveBeenCalledTimes(2);
    expect(consoleError).toHaveBeenCalledTimes(2);
  });

  it('uses the current location when no url is given', () => {
    vi.stubGlobal('location', { protocol: 'https:', host: 'aurora.example:8443' });
    const secure = new AuroraSocket();
    secure.connect();
    expect(lastSocket().url).toBe('wss://aurora.example:8443/api/ws');

    vi.stubGlobal('location', { protocol: 'http:', host: 'localhost:3000' });
    const plain = new AuroraSocket();
    plain.connect();
    expect(lastSocket().url).toBe('ws://localhost:3000/api/ws');
  });

  it('delivers binary DMX frames as dmx_packet on lights', () => {
    const socket = new AuroraSocket('ws://example.test/api/ws');
    const lights = socket.join('lights');
    const ws = openSocket(socket);
    ackLatestHello(ws);

    const onDmx = vi.fn();
    lights.on('dmx_packet', onDmx);
    const values = new Uint8Array(512);
    values[0] = 255;
    values[511] = 17;
    ws.receive(dmxFrame(values));

    expect(onDmx).toHaveBeenCalledTimes(1);
    const payload = onDmx.mock.calls[0][0] as Uint8Array;
    expect(payload).toBeInstanceOf(Uint8Array);
    expect(payload).toHaveLength(512);
    expect(payload[0]).toBe(255);
    expect(payload[511]).toBe(17);

    ws.receive(dmxFrame(values, [3, 2]));
    receive(ws, { ch: 'lights', ev: 'beat' });
    expect(onDmx).toHaveBeenCalledTimes(1);
  });
});

describe('decodeDmxFrame', () => {
  it('returns a view on the 512 channel values', () => {
    const values = new Uint8Array(512).map((_, index) => index % 256);
    const buffer = dmxFrame(values);
    const result = decodeDmxFrame(buffer);

    expect(result).not.toBeNull();
    expect(result).toHaveLength(512);
    expect(result!.byteOffset).toBe(2);
    expect(result![0]).toBe(0);
    expect(result![255]).toBe(255);
    expect(result![511]).toBe(255);

    new Uint8Array(buffer)[2] = 42;
    expect(result![0]).toBe(42);
  });

  it('rejects wrong lengths and headers', () => {
    const values = new Uint8Array(512);
    expect(decodeDmxFrame(new ArrayBuffer(513))).toBeNull();
    expect(decodeDmxFrame(new ArrayBuffer(515))).toBeNull();
    expect(decodeDmxFrame(dmxFrame(values, [2, 1]))).toBeNull();
    expect(decodeDmxFrame(dmxFrame(values, [3, 2]))).toBeNull();
    expect(decodeDmxFrame(dmxFrame(values))).not.toBeNull();
  });
});
