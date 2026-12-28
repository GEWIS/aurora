import type { Express } from 'express';
import supertest, { type Agent } from 'supertest';
import { getDataSource } from '@aurora/database';
import ServerSetting from '@aurora/modules/server-settings/server-setting';

export const POS_URL = 'https://pos.sudosos.gewis.nl';

/**
 * Save settings before the app boots, such that the settings store picks them up
 */
export async function persistSettings(
  settings: Record<string, ServerSetting['value']>,
): Promise<void> {
  if (!getDataSource().isInitialized) {
    await getDataSource().initialize();
  }
  await getDataSource()
    .getRepository(ServerSetting)
    .save(Object.entries(settings).map(([key, value]) => ({ key, value }) as ServerSetting));
}

/** Get an agent logged in as a user with the given roles */
export async function agentFor(app: Express, roles: string[]): Promise<Agent> {
  const agent = supertest.agent(app);
  await agent.post('/api/auth/mock').send({ id: roles.join('-'), name: roles.join(' '), roles });
  return agent;
}

/** Get an agent logged in as the given till */
export async function tillAgent(app: Express, admin: Agent, id: number): Promise<Agent> {
  const { body: key } = await admin.get(`/api/till/${id}/key`);
  const agent = supertest.agent(app);
  await agent.post('/api/auth/key').send({ key });
  return agent;
}
