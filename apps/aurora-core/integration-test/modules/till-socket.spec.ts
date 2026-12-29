import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import type { Agent } from 'supertest';
import { getDataSource } from '@aurora/database';
import '@aurora/modules/audit/audit-logger';
import AuditLogEntry from '@aurora/modules/audit/entities/audit-log-entry';
import AuthService from '@aurora/modules/auth/auth-service';
import { EmitterStore } from '@aurora/modules/events';
import { Till } from '@aurora/modules/root/entities';
import { TestEnvironment, type TestApp } from '../shared/test-app';
import {
  connected,
  loginCookie,
  startSocketServer,
  type SocketServer,
} from '../shared/test-socket';
import { agentFor, persistSettings, POS_URL } from '../shared/tills';

let testApp: TestApp;
let admin: Agent;
let server: SocketServer;
let tillId: number;
let tillCookie: string;

beforeAll(async () => {
  await persistSettings({ 'SudoSOS.Tills': true, 'SudoSOS.TillURL': POS_URL });
  testApp = await TestEnvironment.getInstance().getTestApp();
  admin = testApp.authorizedAgent;
  server = await startSocketServer(testApp.app);
});

afterAll(() => server.close());

beforeEach(async () => {
  tillId = (await admin.post('/api/till').send({ name: 'Bar left', location: '' })).body.id;
  const { body: key } = await admin.get(`/api/till/${tillId}/key`);
  tillCookie = await loginCookie(testApp.app, '/api/auth/key', { key });
});

const adminCookie = () =>
  loginCookie(testApp.app, '/api/auth/mock', { id: 'admin', name: 'Admin', roles: ['admin'] });

async function registeredSocket(): Promise<string | undefined> {
  const { body } = await admin.get('/api/till');
  return body.find((t: { id: number }) => t.id === tillId)?.socketIds?.['/till'];
}

/** Connect the till and wait until the core has registered it */
async function connectTill(): Promise<Socket> {
  const socket = await connected(server.connect('/till', tillCookie));
  await vi.waitFor(async () => expect(await registeredSocket()).toBe(socket.id));
  return socket;
}

const disconnected = (socket: Socket) =>
  vi.waitFor(() => expect(socket.connected).toBe(false), { timeout: 3000 });

async function setSetting(key: string, value: boolean | string) {
  expect((await admin.post('/api/settings').send({ key, value })).status).toBe(200);
}

const reload = (agent: Agent, home: boolean) =>
  agent.post(`/api/till/${tillId}/reload`).send({ home });

describe('till connection', () => {
  it('shows whether a till is connected', async () => {
    const socket = await connectTill();
    socket.disconnect();
    await vi.waitFor(async () => expect(await registeredSocket()).toBeUndefined());
  });

  it('refuses anything but tills', async () => {
    const screen = (
      await admin.post('/api/screen').send({ name: 'Screen', defaultHandler: '', scaleFactor: 1 })
    ).body;
    const apiKey = await new AuthService().getScreenApiKey(screen);
    const screenCookie = await loginCookie(testApp.app, '/api/auth/key', { key: apiKey!.key });

    for (const cookie of [screenCookie, await adminCookie(), '']) {
      await expect(connected(server.connect('/till', cookie))).rejects.toThrow('Access denied');
    }
  });

  it.each(['/', '/screen', '/audio', '/lights', '/backoffice', '/backoffice-beat'])(
    'keeps tills out of %s, but not others',
    async (namespace) => {
      await expect(connected(server.connect(namespace, tillCookie))).rejects.toThrow(
        'Access denied',
      );
      await connected(server.connect(namespace, await adminCookie()));
    },
  );

  it('stays online when an old connection closes after a reconnect', async () => {
    const first = await connectTill();
    const second = await connectTill();

    first.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(await registeredSocket()).toBe(second.id);
  });

  it.each(['SudoSOS.Tills', 'SudoSOS'])('disconnects tills when %s is turned off', async (flag) => {
    const socket = await connectTill();

    await setSetting(flag, false);
    await disconnected(socket);
    await expect(connected(server.connect('/till', tillCookie))).rejects.toThrow('Access denied');

    await setSetting(flag, true);
    await connectTill();
  });

  it('keeps tills connected when another setting changes', async () => {
    const socket = await connectTill();
    await setSetting('Orders', true);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(socket.connected).toBe(true);
  });

  it('disconnects a deleted till, which stays deleted', async () => {
    const socket = await connectTill();

    expect((await admin.delete(`/api/till/${tillId}`)).status).toBe(204);
    await disconnected(socket);
    await new Promise((resolve) => setTimeout(resolve, 500));

    const { body } = await admin.get('/api/till');
    expect(body.map((t: { id: number }) => t.id)).not.toContain(tillId);
  });

  it('does not bring back a till that is deleted while it connects', async () => {
    const repo = getDataSource().getRepository(Till);
    const findOne = repo.findOne.bind(repo);
    vi.spyOn(repo, 'findOne').mockImplementationOnce(async (options) => {
      const till = await findOne(options);
      await repo.delete(tillId);
      return till;
    });

    await connected(server.connect('/till', tillCookie));
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(await findOne({ where: { id: tillId } })).toBeNull();
  });

  it('forwards the status of a till to the backoffice', async () => {
    const emitter = EmitterStore.getInstance().backofficeSyncEmitter;
    const onStatus = vi.fn();
    emitter.on('*', onStatus);

    const socket = await connectTill();
    const status = { uptimeSeconds: 5, systemTimestamp: 1, latencyMilliseconds: 2 };
    await socket.timeout(2000).emitWithAck('status:update', status);

    expect(onStatus).toHaveBeenCalledWith(
      'status:updated',
      expect.objectContaining({
        type: 'till',
        id: tillId,
        status: expect.objectContaining(status),
      }),
    );
  });

  it('tells the backoffice when a till connects', async () => {
    const onConnect = vi.fn();
    EmitterStore.getInstance().backofficeSyncEmitter.on('*', onConnect);
    await connectTill();
    await vi.waitFor(() => expect(onConnect).toHaveBeenCalledWith('connect_till'));
  });

  it('forgets saved connections when the core starts', async () => {
    const repo = getDataSource().getRepository(Till);
    await repo.save({ id: tillId, socketIds: { '/till': 'from-before-the-crash' } });

    await server.connections.clearSavedSocketIds();

    expect((await repo.findOneByOrFail({ id: tillId })).socketIds).toBeNull();
  });
});

describe('POST /api/till/{id}/reload', () => {
  it.each([true, false])('reloads a till that confirms, with home=%s', async (home) => {
    const socket = await connectTill();
    const received = vi.fn();
    socket.on('till:reload', (payload, confirm) => {
      received(payload);
      confirm();
    });

    const res = await reload(admin, home);

    expect(res.body).toEqual({ delivered: true });
    expect(received).toHaveBeenCalledExactlyOnceWith({ home, posUrl: `${POS_URL}/` });
  });

  it('sends the current POS address to a till that is already connected', async () => {
    const socket = await connectTill();
    const received = vi.fn();
    socket.on('till:reload', (payload, confirm) => {
      received(payload);
      confirm();
    });

    await setSetting('SudoSOS.TillURL', 'https://corrected.test');
    await reload(admin, false);
    await setSetting('SudoSOS.TillURL', POS_URL);

    expect(received).toHaveBeenCalledWith({ home: false, posUrl: 'https://corrected.test/' });
  });

  it('reports a till that does not confirm', async () => {
    await connectTill();
    expect((await reload(admin, true)).body).toEqual({ delivered: false });
  }, 10_000);

  it('reports an offline till at once', async () => {
    const start = Date.now();
    expect((await reload(admin, true)).body).toEqual({ delivered: false });
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it('is available to key holders, and logs who did it', async () => {
    const keyHolder = await agentFor(testApp.app, ['key-holder']);
    expect((await reload(keyHolder, true)).status).toBe(200);
    expect((await reload(keyHolder, false)).status).toBe(200);

    const home = `Reload till "Bar left" (id: ${tillId}) and return to its home POS.`;
    const plain = `Reload till "Bar left" (id: ${tillId}).`;
    await vi.waitFor(async () => {
      const repo = getDataSource().getRepository(AuditLogEntry);
      expect(await repo.findOneBy({ action: home })).toMatchObject({ userId: 'key-holder' });
      expect(await repo.findOneBy({ action: plain })).toMatchObject({ userId: 'key-holder' });
    });
  });

  it('returns 404 for an unknown till', async () => {
    expect((await admin.post('/api/till/999999/reload').send({ home: true })).status).toBe(404);
  });
});
