import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Agent } from 'supertest';
import { getDataSource } from '@aurora/database';
import '@aurora/modules/audit/audit-logger';
import AuditLogEntry from '@aurora/modules/audit/entities/audit-log-entry';
import { Till } from '@aurora/modules/root/entities';
import { TestEnvironment, type TestApp } from '../shared/test-app';
import { expectApiError, expectValidationError } from '../shared/response-matchers';
import { agentFor, persistSettings, POS_URL, tillAgent } from '../shared/tills';

let testApp: TestApp;
let admin: Agent;

beforeAll(async () => {
  await persistSettings({ 'SudoSOS.Tills': true, 'SudoSOS.TillURL': POS_URL });
  testApp = await TestEnvironment.getInstance().getTestApp();
  admin = testApp.authorizedAgent;
});

async function createTill(name = 'Bar left', location = 'GEWIS bar'): Promise<{ id: number }> {
  const res = await admin.post('/api/till').send({ name, location });
  expect(res.status).toBe(200);
  return res.body;
}

async function expectAudit(action: string) {
  await vi.waitFor(async () => {
    const entry = await getDataSource().getRepository(AuditLogEntry).findOneBy({ action });
    expect(entry).toMatchObject({ userId: 'john-doe', userName: 'John Doe' });
  });
}

describe('managing tills', () => {
  it('creates a till with a key that can log in', async () => {
    const res = await admin.post('/api/till').send({ name: 'Bar left', location: 'GEWIS bar' });
    expect(res.body).toMatchObject({ name: 'Bar left', location: 'GEWIS bar' });

    const me = await (await tillAgent(testApp.app, admin, res.body.id)).get('/api/till/me');
    expect(me.body).toEqual({ id: res.body.id, name: 'Bar left', posUrl: `${POS_URL}/` });
  });

  it('lists tills without their key', async () => {
    const till = await createTill('Listed', 'Hall');
    const { body: key } = await admin.get(`/api/till/${till.id}/key`);

    const res = await admin.get('/api/till');
    expect(res.body).toContainEqual(expect.objectContaining({ id: till.id, location: 'Hall' }));
    expect(JSON.stringify(res.body)).not.toContain(key);
  });

  it('changes only the given fields', async () => {
    const till = await createTill();

    const res = await admin.patch(`/api/till/${till.id}`).send({ location: 'Office' });
    expect(res.body).toMatchObject({ id: till.id, name: 'Bar left', location: 'Office' });

    const renamed = await admin.patch(`/api/till/${till.id}`).send({ name: 'Renamed' });
    expect(renamed.body).toMatchObject({ id: till.id, name: 'Renamed', location: 'Office' });
  });

  it('refuses an empty name', async () => {
    const till = await createTill();
    expectValidationError(await admin.post('/api/till').send({ name: '', location: '' }));
    expectValidationError(await admin.patch(`/api/till/${till.id}`).send({ name: '' }));
  });

  it('returns 404 for an unknown till', async () => {
    expectApiError(await admin.patch('/api/till/999999').send({ name: 'x' }), 404);
    expectApiError(await admin.delete('/api/till/999999'), 404);
    expectApiError(await admin.get('/api/till/999999/key'), 404);
  });

  it('shuts out a deleted till', async () => {
    const till = await createTill();
    const { body: key } = await admin.get(`/api/till/${till.id}/key`);
    const agent = await tillAgent(testApp.app, admin, till.id);
    expect((await agent.get('/api/till/me')).status).toBe(200);

    expect((await admin.delete(`/api/till/${till.id}`)).status).toBe(204);

    expectApiError(await agent.get('/api/till/me'), 404);
    expectApiError(await testApp.unauthorizedAgent.post('/api/auth/key').send({ key }), 404);
  });

  it('does not bring back a till that is deleted while it is edited', async () => {
    const till = await createTill();
    const repo = getDataSource().getRepository(Till);
    const findOne = repo.findOne.bind(repo);
    vi.spyOn(repo, 'findOne').mockImplementationOnce(async (options) => {
      const found = await findOne(options);
      await repo.delete(till.id);
      return found;
    });

    await admin.patch(`/api/till/${till.id}`).send({ name: 'Edited' });
    expect(await repo.existsBy({ id: till.id })).toBe(false);
  });

  it('accepts a change without any fields', async () => {
    const till = await createTill();
    const res = await admin.patch(`/api/till/${till.id}`).send({});
    expect(res.body).toMatchObject({ id: till.id, name: 'Bar left', location: 'GEWIS bar' });
  });

  it('logs who manages tills', async () => {
    const till = await createTill('Audited');
    await admin.patch(`/api/till/${till.id}`).send({ location: 'Office' });
    await admin.get(`/api/till/${till.id}/key`);
    await admin.delete(`/api/till/${till.id}`);

    await expectAudit(`Create till "Audited" (id: ${till.id}).`);
    await expectAudit(`Change till "Audited" (id: ${till.id}).`);
    await expectAudit(`View the key of till "Audited" (id: ${till.id}).`);
    await expectAudit(`Delete till "Audited" (id: ${till.id}).`);
  });
});

describe('access to tills', () => {
  it('needs a login', async () => {
    expectApiError(await testApp.unauthorizedAgent.get('/api/till'), 401);
    expectApiError(await testApp.unauthorizedAgent.get('/api/till/me'), 401);
  });

  it.each(['bac', 'key-holder', 'board', 'avico'])(
    '%s may see tills but not manage them',
    async (role) => {
      const till = await createTill();
      const agent = await agentFor(testApp.app, [role]);

      expect((await agent.get('/api/till')).status).toBe(200);
      expectApiError(await agent.post('/api/till').send({ name: 'x', location: '' }), 403);
      expectApiError(await agent.patch(`/api/till/${till.id}`).send({ name: 'x' }), 403);
      expectApiError(await agent.delete(`/api/till/${till.id}`), 403);
      expectApiError(await agent.get(`/api/till/${till.id}/key`), 403);
    },
  );

  it('only gives a till its own details', async () => {
    expectApiError(await admin.get('/api/till/me'), 403);
  });

  it.each([
    '/api/till',
    '/api/screen',
    '/api/user/me',
    '/api/audit-logs',
    '/api/orders',
    '/api/handler/screen/poster/sudosos/wall-of-shame',
  ])('refuses a till key on %s', async (path) => {
    const till = await createTill();
    expectApiError(await (await tillAgent(testApp.app, admin, till.id)).get(path), 403);
  });
});
