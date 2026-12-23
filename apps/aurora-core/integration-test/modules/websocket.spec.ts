import { AddressInfo } from 'net';
import {
  createServer,
  type ClientRequest,
  type IncomingMessage,
  type Server as HttpServer,
} from 'http';
import { describe, beforeAll, afterAll, afterEach, it, expect } from 'vitest';
import supertest from 'supertest';
import { WebSocket, type RawData, type WebSocketServer } from 'ws';
import { getDataSource } from '@aurora/database';
import AuthService from '@aurora/modules/auth/auth-service';
import { Screen, LightsController } from '@aurora/modules/root/entities';
import HandlerManager from '@aurora/modules/root/handler-manager';
import { EmitterStore } from '@aurora/modules/events';
import {
  TransportChannel,
  TransportRouter,
  type TransportSession,
} from '@aurora/modules/transport';
import TransportConnectionManager from '@aurora/modules/transport/transport-connection-manager';
import { initBackofficeSynchronizer } from '@aurora/modules/backoffice/synchronizer';
import createWebSocketServer from '@aurora/websocket';
import createSocketIoServer from '@aurora/socketio';
import { TestEnvironment, type TestApp } from '../shared/test-app';

const TIMEOUT_MS = 5_000;
const STATUS_UPDATE = {
  uptimeSeconds: 12,
  systemTimestamp: 1_700_000_000_000,
  latencyMilliseconds: 4,
};

let testApp: TestApp;
let httpServer: HttpServer;
let webSocketServer: WebSocketServer;
let router: TransportRouter;
let port: number;
let nextEntityName = 0;

const openSockets = new Set<WebSocket>();

interface WireMessage {
  id?: string;
  ok?: boolean;
  error?: string;
  ch?: string;
  ev?: string;
  payload?: unknown;
}

interface Frame {
  isBinary: boolean;
  data: Buffer;
  text?: string;
  json?: WireMessage;
}

function parseWireMessage(text: string): WireMessage | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as WireMessage;
    }
  } catch {
    // Not JSON (e.g. an Engine.IO control packet)
  }
  return undefined;
}

function payloadRecord(frame: Frame): Record<string, unknown> | undefined {
  const { payload } = frame.json ?? {};
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return undefined;
  }
  return payload as Record<string, unknown>;
}

class SocketClient {
  public readonly frames: Frame[] = [];

  private cursor = 0;

  private wake: (() => void) | null = null;

  constructor(public readonly ws: WebSocket) {
    ws.on('message', (data: RawData, isBinary: boolean) => {
      const buffer = Array.isArray(data)
        ? Buffer.concat(data)
        : Buffer.isBuffer(data)
          ? data
          : Buffer.from(data);
      const text = isBinary ? undefined : buffer.toString('utf8');
      const json = text === undefined ? undefined : parseWireMessage(text);
      this.frames.push({ isBinary, data: buffer, text, json });
      const wake = this.wake;
      this.wake = null;
      wake?.();
    });
    ws.on('error', () => {});
  }

  public sendJson(payload: unknown): void {
    this.ws.send(JSON.stringify(payload));
  }

  public async nextFrame(
    predicate: (frame: Frame) => boolean,
    description = 'matching frame',
    timeoutMs = TIMEOUT_MS,
  ): Promise<Frame> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      for (let i = this.cursor; i < this.frames.length; i += 1) {
        if (predicate(this.frames[i])) {
          this.cursor = i + 1;
          return this.frames[i];
        }
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(
          `Timed out waiting for ${description}; received ${this.frames.length} frame(s)`,
        );
      }
      await this.waitForNewFrame(remaining);
    }
  }

  public nextEvent(channel: string, event: string, timeoutMs = TIMEOUT_MS): Promise<Frame> {
    return this.nextFrame(
      (frame) => frame.json?.ch === channel && frame.json?.ev === event,
      `event ${channel}/${event}`,
      timeoutMs,
    );
  }

  public nextReply(id: string, timeoutMs = TIMEOUT_MS): Promise<Frame> {
    return this.nextFrame(
      (frame) =>
        frame.json !== undefined && frame.json.id === id && typeof frame.json.ok === 'boolean',
      `reply ${id}`,
      timeoutMs,
    );
  }

  public async close(): Promise<{ code: number; reason: string }> {
    const closed = waitForClose(this.ws);
    this.ws.close();
    return closed;
  }

  private waitForNewFrame(timeoutMs: number): Promise<void> {
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    const timer = setTimeout(() => {
      this.wake = null;
      reject(new Error(`Timed out after ${timeoutMs} ms waiting for a WebSocket frame`));
    }, timeoutMs);
    this.wake = () => {
      clearTimeout(timer);
      resolve();
    };
    return promise;
  }
}

function waitForClose(
  ws: WebSocket,
  timeoutMs = TIMEOUT_MS,
): Promise<{ code: number; reason: string }> {
  const { promise, resolve, reject } = Promise.withResolvers<{ code: number; reason: string }>();
  if (ws.readyState === WebSocket.CLOSED) {
    resolve({ code: 1006, reason: '' });
    return promise;
  }
  const timer = setTimeout(() => {
    ws.off('close', onClose);
    reject(new Error('Timed out waiting for WebSocket close'));
  }, timeoutMs);
  const onClose = (code: number, reason: Buffer) => {
    clearTimeout(timer);
    resolve({ code, reason: reason.toString() });
  };
  ws.once('close', onClose);
  return promise;
}

function trackSocket(ws: WebSocket): WebSocket {
  openSockets.add(ws);
  ws.once('close', () => openSockets.delete(ws));
  return ws;
}

function socketUrl(path = '/api/ws'): string {
  return `ws://127.0.0.1:${port}${path}`;
}

async function openClient(options: {
  path?: string;
  headers?: Record<string, string>;
  origin?: string;
}): Promise<SocketClient> {
  const ws = trackSocket(
    new WebSocket(socketUrl(options.path), {
      headers: options.headers,
      origin: options.origin,
    }),
  );
  const client = new SocketClient(ws);
  ws.on('error', () => {});
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const timer = setTimeout(() => {
    cleanup();
    reject(new Error('Timed out opening WebSocket'));
  }, TIMEOUT_MS);
  const cleanup = () => {
    clearTimeout(timer);
    ws.off('open', onOpen);
    ws.off('error', onError);
  };
  const onOpen = () => {
    cleanup();
    resolve();
  };
  const onError = (error: Error) => {
    cleanup();
    reject(error);
  };
  ws.once('open', onOpen);
  ws.once('error', onError);
  await promise;
  return client;
}

function upgradeStatus(options: {
  path?: string;
  headers?: Record<string, string>;
  origin?: string;
}): Promise<number> {
  const ws = new WebSocket(socketUrl(options.path), {
    headers: options.headers,
    origin: options.origin,
  });
  const { promise, resolve, reject } = Promise.withResolvers<number>();
  let status: number | undefined;
  const timer = setTimeout(() => {
    cleanup();
    ws.terminate();
    reject(new Error('Timed out waiting for upgrade response'));
  }, TIMEOUT_MS);
  const cleanup = () => {
    clearTimeout(timer);
    ws.off('open', onOpen);
    ws.off('error', onError);
    ws.off('unexpected-response', onUnexpectedResponse);
    ws.off('close', onClose);
  };
  const onOpen = () => {
    status = 101;
    cleanup();
    ws.terminate();
    resolve(101);
  };
  const onError = (error: Error) => {
    cleanup();
    reject(error);
  };
  const onClose = () => {
    if (status !== undefined) {
      cleanup();
      resolve(status);
    }
  };
  const onUnexpectedResponse = (req: ClientRequest, res: IncomingMessage) => {
    status = res.statusCode ?? 0;
    res.resume();
    ws.off('error', onError);
    ws.on('error', () => {});
    ws.terminate();
  };
  ws.once('open', onOpen);
  ws.once('error', onError);
  ws.once('unexpected-response', onUnexpectedResponse);
  ws.once('close', onClose);
  return promise;
}

async function hello(client: SocketClient, id: string, channels: string[]): Promise<WireMessage> {
  client.sendJson({ id, ev: 'hello', channels });
  const frame = await client.nextReply(id);
  return frame.json ?? {};
}

function apiKeyHeaders(key: string): Record<string, string> {
  return { 'x-api-key': key };
}

function uniqueName(prefix: string): string {
  nextEntityName += 1;
  return `${prefix} ${Date.now()}-${nextEntityName}`;
}

function sessionCookieFrom(res: supertest.Response): string {
  const header = res.headers['set-cookie'];
  const cookies = Array.isArray(header) ? header : header ? [header] : [];
  const session = cookies.find((cookie) => cookie.startsWith('connect.sid='));
  if (!session) throw new Error('Response did not contain a session cookie');
  return session.split(';')[0];
}

async function createScreen(defaultHandler = '') {
  const res = await testApp.authorizedAgent.post('/api/screen').send({
    name: uniqueName('WS Screen'),
    defaultHandler,
    scaleFactor: 1,
  });
  expect(res.status).toBe(200);
  const entity = await getDataSource()
    .getRepository(Screen)
    .findOneByOrFail({ id: res.body.id as number });
  const apiKey = await new AuthService().getScreenApiKey(entity);
  expect(apiKey).not.toBeNull();
  return { id: entity.id, key: apiKey!.key, entity };
}

async function createLightsController() {
  const res = await testApp.authorizedAgent
    .post('/api/lights/controller')
    .send({ name: uniqueName('WS Lights Controller') });
  expect(res.status).toBe(200);
  const entity = await getDataSource()
    .getRepository(LightsController)
    .findOneByOrFail({ id: res.body.id as number });
  const apiKey = await new AuthService().getLightsControllerApiKey(entity);
  expect(apiKey).not.toBeNull();
  return { id: entity.id, key: apiKey!.key };
}

async function createAdminSessionCookie(): Promise<string> {
  const res = await supertest(testApp.app)
    .post('/api/auth/mock')
    .send({ id: 'ws-admin', name: 'WS Admin', roles: ['admin'] });
  expect(res.status).toBe(200);
  return sessionCookieFrom(res);
}

function waitForScreenLeave(screenId: number, timeoutMs = TIMEOUT_MS): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const timer = setTimeout(() => {
    reject(new Error(`Timed out waiting for screen ${screenId} to disconnect`));
  }, timeoutMs);
  router.onLeave((session: TransportSession, channel: TransportChannel) => {
    if (channel === TransportChannel.SCREEN && session.user.screenId === screenId) {
      clearTimeout(timer);
      resolve();
    }
  });
  return promise;
}

async function screenConnected(screenId: number): Promise<boolean> {
  const res = await testApp.authorizedAgent.get(`/api/screen/${screenId}`);
  expect(res.status).toBe(200);
  return res.body.connected as boolean;
}

beforeAll(async () => {
  testApp = await TestEnvironment.getInstance().getTestApp();
  httpServer = createServer(testApp.app);
  router = TransportRouter.getInstance();
  const emitterStore = EmitterStore.getInstance();

  new TransportConnectionManager(
    router,
    HandlerManager.getInstance(),
    emitterStore.backofficeSyncEmitter,
  );
  initBackofficeSynchronizer(router, emitterStore);

  webSocketServer = createWebSocketServer(httpServer, router);
  createSocketIoServer(httpServer, router);

  const listening = Promise.withResolvers<void>();
  httpServer.once('error', listening.reject);
  httpServer.listen(0, '127.0.0.1', () => {
    httpServer.off('error', listening.reject);
    listening.resolve();
  });
  await listening.promise;
  port = (httpServer.address() as AddressInfo).port;
});

afterEach(async () => {
  await Promise.all(
    [...openSockets].map(async (ws) => {
      if (ws.readyState === WebSocket.CLOSED) {
        openSockets.delete(ws);
        return;
      }
      const closed = waitForClose(ws).catch(() => undefined);
      ws.terminate();
      await closed;
    }),
  );
});

afterAll(async () => {
  await Promise.all(
    [...openSockets].map(async (ws) => {
      const closed = waitForClose(ws).catch(() => undefined);
      ws.terminate();
      await closed;
    }),
  );
  const webSocketClosed = Promise.withResolvers<void>();
  webSocketServer.close(() => webSocketClosed.resolve());
  await webSocketClosed.promise;
  const httpClosed = Promise.withResolvers<void>();
  httpServer.close((error) => (error ? httpClosed.reject(error) : httpClosed.resolve()));
  await httpClosed.promise;
});

describe('WebSocket upgrade authentication', () => {
  it('returns 401 without credentials', async () => {
    // ACT
    const status = await upgradeStatus({});

    // ASSERT
    expect(status).toBe(401);
  });

  it('returns 401 with an unknown API key', async () => {
    // ACT
    const status = await upgradeStatus({ headers: apiKeyHeaders('unknown-key') });

    // ASSERT
    expect(status).toBe(401);
  });

  it('accepts the API key of a screen', async () => {
    // ARRANGE
    const screen = await createScreen();

    // ACT
    const client = await openClient({ headers: apiKeyHeaders(screen.key) });

    // ASSERT
    expect(client.ws.readyState).toBe(WebSocket.OPEN);
    expect(await hello(client, 'h1', ['base'])).toEqual({ id: 'h1', ok: true });
    await client.close();
  });

  it('accepts the session cookie of an authorized agent', async () => {
    // ARRANGE
    const cookie = await createAdminSessionCookie();

    // ACT
    const client = await openClient({ headers: { cookie } });

    // ASSERT
    expect(client.ws.readyState).toBe(WebSocket.OPEN);
    expect(await hello(client, 'h1', ['base'])).toEqual({ id: 'h1', ok: true });
    await client.close();
  });
});

describe('WebSocket upgrade origin checks', () => {
  it('returns 403 for the origin of another host even with valid credentials', async () => {
    // ARRANGE
    const screen = await createScreen();

    // ACT
    const status = await upgradeStatus({
      headers: apiKeyHeaders(screen.key),
      origin: 'http://evil.example',
    });

    // ASSERT
    expect(status).toBe(403);
  });

  it('accepts an origin with the hostname of the Host header but another port', async () => {
    // ARRANGE
    const screen = await createScreen();

    // ACT
    const client = await openClient({
      headers: apiKeyHeaders(screen.key),
      origin: `http://127.0.0.1:${port + 1}`,
    });

    // ASSERT
    expect(client.ws.readyState).toBe(WebSocket.OPEN);
    await client.close();
  });
});

describe('WebSocket upgrade paths', () => {
  it('closes the socket when upgrading to an unknown path', async () => {
    // ARRANGE
    const screen = await createScreen();
    const ws = trackSocket(
      new WebSocket(socketUrl('/api/unknown'), { headers: apiKeyHeaders(screen.key) }),
    );
    ws.on('error', () => {});
    const closed = waitForClose(ws);

    // ACT
    const { code } = await closed;

    // ASSERT
    expect(ws.readyState).toBe(WebSocket.CLOSED);
    expect(code).toBe(1006);
  });
});

describe('hello', () => {
  it('joins base and screen for a screen key and refuses backoffice and unknown channels', async () => {
    // ARRANGE
    const screen = await createScreen();
    const client = await openClient({ headers: apiKeyHeaders(screen.key) });

    // ACT
    const accepted = await hello(client, 'h1', ['base', 'screen']);
    const backoffice = await hello(client, 'h2', ['backoffice']);
    const unknown = await hello(client, 'h3', ['not-a-channel']);

    // ASSERT
    expect(accepted).toEqual({ id: 'h1', ok: true });
    expect(backoffice.ok).toBe(false);
    expect(backoffice.error).toContain('Not allowed');
    expect(unknown.ok).toBe(false);
    expect(unknown.error).toContain('Unknown channel');

    // ACT: earlier joined channels still work
    router.emitTo('screen', screen.id, TransportChannel.BASE, 'base_still_joined', 1);
    router.broadcast(TransportChannel.SCREEN, 'screen_still_joined', 2);

    // ASSERT
    const baseFrame = await client.nextEvent('base', 'base_still_joined');
    expect(baseFrame.json?.payload).toBe(1);
    const screenFrame = await client.nextEvent('screen', 'screen_still_joined');
    expect(screenFrame.json?.payload).toBe(2);
    await client.close();
  });

  it('refuses a channel that cannot be converted to a string and stays usable', async () => {
    // ARRANGE
    const screen = await createScreen();
    const client = await openClient({ headers: apiKeyHeaders(screen.key) });

    // ACT
    const refused = await hello(client, 'h1', [{ toString: null }] as unknown as string[]);
    const accepted = await hello(client, 'h2', ['screen']);

    // ASSERT
    expect(refused.ok).toBe(false);
    expect(accepted).toEqual({ id: 'h2', ok: true });
    await client.close();
  });

  it('replaces the channel set and stops backoffice-beat broadcasts after leaving it', async () => {
    // ARRANGE
    const cookie = await createAdminSessionCookie();
    const client = await openClient({ headers: { cookie } });
    expect(await hello(client, 'h1', ['base', 'backoffice-beat'])).toEqual({
      id: 'h1',
      ok: true,
    });

    // ACT
    router.broadcast(TransportChannel.BACKOFFICE_BEAT, 'beat', { beat: 1 });

    // ASSERT
    const firstBeat = await client.nextEvent('backoffice-beat', 'beat');
    expect(firstBeat.json?.payload).toEqual({ beat: 1 });

    // ACT
    const replaced = await hello(client, 'h2', ['base']);
    expect(replaced).toEqual({ id: 'h2', ok: true });
    router.broadcast(TransportChannel.BACKOFFICE_BEAT, 'beat', { beat: 2 });
    router.broadcast(TransportChannel.BASE, 'marker', 'after');
    const marker = await client.nextEvent('base', 'marker');

    // ASSERT
    expect(marker.json?.payload).toBe('after');
    expect(
      client.frames.some(
        (frame) =>
          frame.json?.ch === TransportChannel.BACKOFFICE_BEAT &&
          frame.json?.ev === 'beat' &&
          payloadRecord(frame)?.beat === 2,
      ),
    ).toBe(false);
    await client.close();
  });
});

describe('handler_set', () => {
  it('arrives after the hello reply and again after the handler changes', async () => {
    // ARRANGE
    const screen = await createScreen();
    const handlerManager = HandlerManager.getInstance();
    expect(handlerManager.registerHandler(screen.entity, 'CurrentlyPlayingTrackHandler')).toBe(
      true,
    );
    const client = await openClient({ headers: apiKeyHeaders(screen.key) });
    client.sendJson({ id: 'h1', ev: 'hello', channels: ['base', 'screen'] });
    const helloReply = await client.nextReply('h1');

    // ASSERT: hello reply is sent before handler_set
    expect(helloReply.json).toEqual({ id: 'h1', ok: true });
    const initialHandler = await client.nextEvent('base', 'handler_set');
    expect(initialHandler.json?.payload).toBe('CurrentlyPlayingTrackHandler');
    expect(client.frames.indexOf(helloReply)).toBeLessThan(client.frames.indexOf(initialHandler));

    // ACT: change the handler through the HTTP API
    const res = await testApp.authorizedAgent
      .post(`/api/handler/screen/${screen.id}`)
      .send({ name: 'StaticPosterHandler' });

    // ASSERT
    expect(res.status).toBe(204);
    const apiHandler = await client.nextEvent('base', 'handler_set');
    expect(apiHandler.json?.payload).toBe('StaticPosterHandler');

    // ACT: change the handler through HandlerManager
    expect(handlerManager.registerHandler(screen.entity, 'CurrentlyPlayingTrackHandler')).toBe(
      true,
    );

    // ASSERT
    const managerHandler = await client.nextEvent('base', 'handler_set');
    expect(managerHandler.json?.payload).toBe('CurrentlyPlayingTrackHandler');
    await client.close();
  });
});

describe('status:update', () => {
  it('replies ok, forwards status:updated to backoffice, and refuses unknown events or channels', async () => {
    // ARRANGE
    const screen = await createScreen();
    const adminCookie = await createAdminSessionCookie();
    const backoffice = await openClient({ headers: { cookie: adminCookie } });
    expect(await hello(backoffice, 'h1', ['backoffice'])).toEqual({ id: 'h1', ok: true });
    const screenClient = await openClient({ headers: apiKeyHeaders(screen.key) });
    expect(await hello(screenClient, 'h1', ['base', 'screen'])).toEqual({
      id: 'h1',
      ok: true,
    });

    // ACT
    screenClient.sendJson({ id: 's1', ch: 'base', ev: 'status:update', payload: STATUS_UPDATE });

    // ASSERT
    expect((await screenClient.nextReply('s1')).json).toEqual({ id: 's1', ok: true });
    const updated = await backoffice.nextEvent('backoffice', 'status:updated');
    expect(updated.json?.payload).toEqual({
      type: 'screen',
      id: screen.id,
      status: { coreTimestamp: expect.any(Number), ...STATUS_UPDATE },
    });

    // ACT: unknown event
    screenClient.sendJson({ id: 'e1', ch: 'base', ev: 'does_not_exist', payload: {} });

    // ASSERT
    const unknownReply = await screenClient.nextReply('e1');
    expect(unknownReply.json?.ok).toBe(false);
    expect(unknownReply.json?.error).toContain('Unknown event');

    // ACT: event on a channel that was not joined
    screenClient.sendJson({ id: 'e2', ch: 'audio', ev: 'status:update', payload: {} });

    // ASSERT
    const notJoinedReply = await screenClient.nextReply('e2');
    expect(notJoinedReply.json?.ok).toBe(false);
    expect(notJoinedReply.json?.error).toContain('Not joined');

    // ACT: event without id, followed by one with an id
    const beforeNoId = screenClient.frames.length;
    screenClient.sendJson({
      ch: 'base',
      ev: 'status:update',
      payload: { ...STATUS_UPDATE, uptimeSeconds: 20 },
    });
    screenClient.sendJson({
      id: 'after',
      ch: 'base',
      ev: 'status:update',
      payload: { ...STATUS_UPDATE, uptimeSeconds: 21 },
    });
    const afterReply = await screenClient.nextReply('after');

    // ASSERT: no reply is sent for the message without an id
    expect(afterReply.json).toEqual({ id: 'after', ok: true });
    const replies = screenClient.frames
      .slice(beforeNoId)
      .filter((frame) => frame.json !== undefined && typeof frame.json.ok === 'boolean');
    expect(replies.map((frame) => frame.json)).toEqual([{ id: 'after', ok: true }]);
    await screenClient.close();
    await backoffice.close();
  });
});

describe('DMX over WebSocket', () => {
  it('sends a 514-byte binary frame with a header and clamped channel values', async () => {
    // ARRANGE
    const controller = await createLightsController();
    const client = await openClient({ headers: apiKeyHeaders(controller.key) });
    expect(await hello(client, 'h1', ['lights'])).toEqual({ id: 'h1', ok: true });
    const values = new Array<number>(512).fill(0);
    values[0] = 300;
    values[1] = -5;
    values[2] = 17;

    // ACT
    router.sendDmx(controller.id, values);
    const frame = await client.nextFrame((candidate) => candidate.isBinary, 'DMX binary frame');

    // ASSERT
    expect(frame.data).toHaveLength(514);
    expect(frame.data[0]).toBe(3);
    expect(frame.data[1]).toBe(1);
    expect(frame.data[2]).toBe(255);
    expect(frame.data[3]).toBe(0);
    expect(frame.data[4]).toBe(17);
    expect(frame.data[513]).toBe(0);
    await client.close();
  });
});

describe('invalid client frames', () => {
  it('closes with 1007 on invalid JSON', async () => {
    // ARRANGE
    const screen = await createScreen();
    const client = await openClient({ headers: apiKeyHeaders(screen.key) });
    const closed = waitForClose(client.ws);

    // ACT
    client.ws.send('{not-json');

    // ASSERT
    expect((await closed).code).toBe(1007);
  });

  it('closes with 1003 on a binary frame', async () => {
    // ARRANGE
    const screen = await createScreen();
    const client = await openClient({ headers: apiKeyHeaders(screen.key) });
    const closed = waitForClose(client.ws);

    // ACT
    client.ws.send(Buffer.from([1, 2, 3]));

    // ASSERT
    expect((await closed).code).toBe(1003);
  });
});

describe('connected status', () => {
  it('is true while a screen is connected and false after disconnect', async () => {
    // ARRANGE
    const screen = await createScreen();
    const client = await openClient({ headers: apiKeyHeaders(screen.key) });
    expect(await hello(client, 'h1', ['base', 'screen'])).toEqual({ id: 'h1', ok: true });

    // ASSERT
    expect(await screenConnected(screen.id)).toBe(true);

    // ACT
    const left = waitForScreenLeave(screen.id);
    await client.close();
    await left;

    // ASSERT
    expect(await screenConnected(screen.id)).toBe(false);
  });

  it('stays true when a second connection replaces the first and the first closes', async () => {
    // ARRANGE
    const screen = await createScreen();
    const first = await openClient({ headers: apiKeyHeaders(screen.key) });
    expect(await hello(first, 'h1', ['base', 'screen'])).toEqual({ id: 'h1', ok: true });
    const second = await openClient({ headers: apiKeyHeaders(screen.key) });
    expect(await hello(second, 'h2', ['base', 'screen'])).toEqual({ id: 'h2', ok: true });

    // ACT
    const left = waitForScreenLeave(screen.id);
    await first.close();
    await left;

    // ASSERT
    expect(await screenConnected(screen.id)).toBe(true);

    // ACT
    const secondLeft = waitForScreenLeave(screen.id);
    await second.close();
    await secondLeft;

    // ASSERT
    expect(await screenConnected(screen.id)).toBe(false);
  });
});

describe('Socket.IO dual stack', () => {
  it('keeps serving a Socket.IO websocket connection and forwards DMX', async () => {
    // ARRANGE
    const controller = await createLightsController();
    const authRes = await supertest(testApp.app)
      .post('/api/auth/key')
      .send({ key: controller.key });
    expect(authRes.status).toBe(200);
    const cookie = sessionCookieFrom(authRes);
    const client = await openClient({
      path: '/socket.io/?EIO=4&transport=websocket',
      headers: { cookie },
    });

    // ASSERT: Engine.IO open packet
    const openPacket = await client.nextFrame(
      (frame) => frame.text?.startsWith('0{') === true,
      'Engine.IO open packet',
    );
    expect(JSON.parse(openPacket.text!.slice(1))).toHaveProperty('sid');

    // ACT: connect to the /lights namespace
    client.ws.send('40/lights,');

    // ASSERT: Socket.IO namespace connect acknowledgment
    const connected = await client.nextFrame(
      (frame) => frame.text?.startsWith('40/lights,') === true,
      'Socket.IO /lights connect',
    );
    expect(JSON.parse(connected.text!.slice('40/lights,'.length))).toHaveProperty('sid');

    // ACT
    const values = new Array<number>(512).fill(0);
    values[0] = 42;
    router.sendDmx(controller.id, values);

    // ASSERT
    const dmxFrame = await client.nextFrame(
      (frame) => frame.text?.startsWith('42/lights,') === true,
      'Socket.IO DMX packet',
    );
    const payload: unknown = JSON.parse(dmxFrame.text!.slice('42/lights,'.length));
    expect(Array.isArray(payload)).toBe(true);
    if (!Array.isArray(payload)) throw new Error('Expected a Socket.IO event array');
    expect(payload[0]).toBe('dmx_packet');
    const dmxValues: unknown = payload[1];
    expect(Array.isArray(dmxValues)).toBe(true);
    if (!Array.isArray(dmxValues)) throw new Error('Expected DMX values');
    expect(dmxValues).toHaveLength(512);
    expect(dmxValues[0]).toBe(42);
    await client.close();
  });
});
