import { beforeAll, describe, expect, it } from 'vitest';
import type { Agent } from 'supertest';
import { TestEnvironment } from '../shared/test-app';

let admin: Agent;

beforeAll(async () => {
  admin = (await TestEnvironment.getInstance().getTestApp()).authorizedAgent;
});

async function setSetting(key: string, value: boolean) {
  expect((await admin.post('/api/settings').send({ key, value })).status).toBe(200);
}

describe('Tills feature flags', () => {
  it('follows both flags without a restart, and starts disabled', async () => {
    const byDefault = await admin.get('/api/till');
    expect(byDefault.status).toBe(409);
    expect(byDefault.text).toContain('SudoSOS.Tills');

    await setSetting('SudoSOS.Tills', true);
    expect((await admin.get('/api/till')).status).toBe(200);

    await setSetting('SudoSOS', false);
    expect((await admin.get('/api/till')).status).toBe(409);
  });
});
