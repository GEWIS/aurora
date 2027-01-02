import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import supertest from 'supertest';
import { TestEnvironment, type TestApp } from '../shared/test-app';
import { expectApiError, expectValidationError } from '../shared/response-matchers';
import { getDataSource } from '@aurora/database';
import { EmitterStore } from '@aurora/modules/events';
import EffectSequenceHandler from '@aurora/modules/handlers/lights/effect-sequence-handler';
import { LightsGroup } from '@aurora/modules/lights/entities';
import ModeManager from '@aurora/modules/modes/mode-manager';
import TimeTrailRaceMode from '@aurora/modules/modes/time-trail-race/time-trail-race-mode';
import HandlerManager from '@aurora/modules/root/handler-manager';
import { stopPreviewBeforeModes } from '@aurora/register-services';

const URL = '/api/handler/lights/sequences';
const TRACK = 'spotify:track:preview';
const RED = [255, 0, 0];
const BLUE = [0, 0, 255];
const OFF = [0, 0, 0];

let testApp: TestApp;
let groupId: number;
let otherGroupId: number;

const cue = (changes: object = {}) => ({
  lightsGroupId: groupId,
  timestamp: 0,
  duration: 60_000,
  effect: { type: 'StaticColor', props: { color: 'red' } },
  ...changes,
});

const preview = (changes: object = {}) => ({
  trackUri: TRACK,
  positionMs: 0,
  durationMs: 60_000,
  tempos: [],
  cues: [cue()],
  ...changes,
});

const lightsHandlers = () => HandlerManager.getInstance().getHandlers(LightsGroup);

/** Get the RGB output and the name of the handler of a lights group */
function stateOf(id: number) {
  lightsHandlers().forEach((h) => (h as EffectSequenceHandler).tick());
  const handler = lightsHandlers().find((h) => h.entities.some((g) => g.id === id));
  const group = handler?.entities.find((g) => g.id === id) as LightsGroup | undefined;
  return [handler?.constructor.name, group?.pars[0].fixture.toDmx(1).slice(0, 3)];
}

async function post(path: string, body: object) {
  const res = await testApp.authorizedAgent.post(path).send(body);
  expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
  return res.body;
}

const setHandler = (id: number, name: string) => post(`/api/handler/lights/${id}`, { name });

async function update(id: string, cues: object[]) {
  const res = await testApp.authorizedAgent
    .put(`${URL}/preview/${id}`)
    .send({ durationMs: 60_000, tempos: [], cues });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.playback;
}

const expectHandlerInDatabase = (id: number, name: string) =>
  vi.waitFor(async () => {
    const group = await getDataSource().getRepository(LightsGroup).findOneBy({ id });
    expect(group?.currentHandler).toBe(name);
  });

beforeAll(async () => {
  testApp = await TestEnvironment.getInstance().getTestApp();
  ModeManager.getInstance().init(EmitterStore.getInstance());
  stopPreviewBeforeModes();

  const controller = await post('/api/lights/controller', { name: 'Preview Test Controller' });
  const addGroup = async (firstChannel: number) => {
    const par = await post('/api/lights/fixture/par', {
      name: 'Par',
      nrChannels: 3,
      colorRedChannel: 1,
      colorGreenChannel: 2,
      colorBlueChannel: 3,
    });
    const group = await post(`/api/lights/controller/${controller.id}/group`, {
      name: `Group ${firstChannel}`,
      defaultHandler: '',
      groupInMiddle: true,
      gridSizeX: 1,
      pars: [{ fixtureId: par.id, firstChannel, positionX: 0 }],
      movingHeadRgbs: [],
      movingHeadWheels: [],
    });
    return group.id as number;
  };
  groupId = await addGroup(1);
  otherGroupId = await addGroup(17);
});

afterEach(async () => {
  ModeManager.getInstance().reset();
  await post('/api/handler/all/reset-to-defaults', {});
});

it('only lets users with edit rights start, change and stop a preview', async () => {
  const expectStatuses = async (
    agent: TestApp['authorizedAgent'],
    viewed: number,
    rest: number,
  ) => {
    const changes = { durationMs: 60_000, tempos: [], cues: [cue()] };
    expect((await agent.get(`${URL}/playback`)).status).toBe(viewed);
    expect((await agent.post(`${URL}/preview`).send(preview())).status).toBe(rest);
    expect((await agent.put(`${URL}/preview/x`).send(changes)).status).toBe(rest);
    expect((await agent.delete(`${URL}/preview/x`)).status).toBe(rest);
  };
  await expectStatuses(testApp.unauthorizedAgent, 401, 401);
  const board = supertest.agent(testApp.app);
  await board.post('/api/auth/mock').send({ id: 'b', name: 'b', roles: ['board'] });
  await expectStatuses(board, 200, 403);
  const avico = supertest.agent(testApp.app);
  await avico.post('/api/auth/mock').send({ id: 'a', name: 'a', roles: ['avico'] });
  await expectStatuses(avico, 200, 200);
});

it('refuses cues that cannot be played', async () => {
  const send = (changes: object) =>
    testApp.authorizedAgent.post(`${URL}/preview`).send(preview(changes));

  expectApiError(await testApp.unauthorizedAgent.get(`${URL}/playback`), 401);
  expectValidationError(await send({ positionMs: -1 }), 400);
  expect((await send({ cues: [cue(), cue()] })).body.reason).toContain('overlap');
  expect((await send({ cues: [] })).body.reason).toBe('There are no cues after this position.');
  expect((await send({ cues: [cue({ duration: 10 })], positionMs: 10 })).status).toBe(400);
  expect((await testApp.authorizedAgent.get(`${URL}/playback`)).body).toEqual({ playback: null });
});

describe('Lending lights groups', () => {
  it('gives a lights group its effects back', async () => {
    await setHandler(groupId, 'SetEffectsHandler');
    await post(`/api/handler/lights/set-effects/${groupId}/color`, [
      { type: 'StaticColor', props: { color: 'blue' } },
    ]);
    expect(stateOf(groupId)).toEqual(['SetEffectsHandler', BLUE]);

    const { previewId, playback } = await post(`${URL}/preview`, preview());

    expect(playback).toMatchObject({
      trackUri: TRACK,
      playing: true,
      preview: { id: previewId, lightsGroupIds: [groupId], skippedLightsGroupIds: [] },
    });
    expect(stateOf(groupId)).toEqual(['EffectSequenceHandler', RED]);
    await expectHandlerInDatabase(groupId, 'SetEffectsHandler');

    const res = await testApp.authorizedAgent.delete(`${URL}/preview/${previewId}`);

    expect(res.body).toEqual({ playback: null });
    expect(stateOf(groupId)).toEqual(['SetEffectsHandler', BLUE]);
  });

  it('gives lights groups back to the active scene, or to no handler', async () => {
    const scene = await post('/api/handler/lights/scenes/scene', {
      name: 'Scene',
      favorite: false,
      cycleTrigger: 'time',
      stepLengths: [1],
      blackouts: [],
      effects: [
        { step: 0, lightsGroups: [groupId], type: 'StaticColor', props: { color: 'blue' } },
      ],
    });
    await setHandler(groupId, 'ScenesHandler');
    await post(`/api/handler/lights/scenes/scene/${scene.id}/apply`, {});
    const { previewId } = await post(
      `${URL}/preview`,
      preview({ cues: [cue(), cue({ lightsGroupId: otherGroupId })] }),
    );
    expect(stateOf(otherGroupId)).toEqual(['EffectSequenceHandler', RED]);

    await testApp.authorizedAgent.delete(`${URL}/preview/${previewId}`);

    expect(stateOf(groupId)).toEqual(['ScenesHandler', BLUE]);
    expect(stateOf(otherGroupId)).toEqual([undefined, undefined]);
  });

  it('does not take back a lights group that someone moved, also not after a change', async () => {
    const { previewId } = await post(`${URL}/preview`, preview());
    await setHandler(groupId, 'RandomEffectsHandler');

    const playback = await update(previewId, [cue(), cue({ lightsGroupId: otherGroupId })]);

    expect(playback.preview).toMatchObject({
      lightsGroupIds: [otherGroupId],
      skippedLightsGroupIds: [groupId],
    });
    await testApp.authorizedAgent.delete(`${URL}/preview/${previewId}`);
    expect(stateOf(groupId)[0]).toBe('RandomEffectsHandler');
    expect(stateOf(otherGroupId)[0]).toBeUndefined();
  });

  it('gives lights groups back when another preview starts', async () => {
    await setHandler(groupId, 'RandomEffectsHandler');
    const first = await post(`${URL}/preview`, preview());

    const second = await post(
      `${URL}/preview`,
      preview({ cues: [cue({ lightsGroupId: otherGroupId })] }),
    );

    expect(stateOf(groupId)[0]).toBe('RandomEffectsHandler');
    const { preview: current } = await update(first.previewId, [cue()]);
    expect(current).toMatchObject({ id: second.previewId, lightsGroupIds: [otherGroupId] });
  });

  it('leaves the default handlers after a reset', async () => {
    await setHandler(groupId, 'RandomEffectsHandler');
    await post(`${URL}/preview`, preview());

    await post('/api/handler/all/reset-to-defaults', {});

    expect(stateOf(groupId)[0]).toBeUndefined();
    expect((await testApp.authorizedAgent.get(`${URL}/playback`)).body).toEqual({ playback: null });
  });

  it('skips the lights groups of a mode, and gives borrowed groups back before a mode starts', async () => {
    const startMode = (lightsGroupIds: number[]) =>
      post('/api/modes/time-trail-race', {
        lightsGroupIds,
        screenIds: [],
        audioIds: [],
        sessionName: 'test',
      });
    await setHandler(groupId, 'RandomEffectsHandler');
    await post(`${URL}/preview`, preview());

    await startMode([groupId]);
    expect(stateOf(groupId)[0]).toBe('TimeTrailRaceLightsHandler');
    expect((await testApp.authorizedAgent.get(`${URL}/playback`)).body).toEqual({ playback: null });

    const { playback } = await post(`${URL}/preview`, preview());
    expect(playback.preview).toMatchObject({
      lightsGroupIds: [],
      skippedLightsGroupIds: [groupId],
    });
    expect(stateOf(groupId)[0]).toBe('TimeTrailRaceLightsHandler');

    await testApp.authorizedAgent.delete('/api/modes/time-trail-race');
    expect(stateOf(groupId)).toEqual(['RandomEffectsHandler', expect.anything()]);
  });

  it('gives a group back that it borrowed while a mode was starting', async () => {
    await setHandler(groupId, 'RandomEffectsHandler');
    const group = await getDataSource().getRepository(LightsGroup).findOneByOrFail({ id: groupId });
    const modeManager = ModeManager.getInstance();

    await modeManager.enableMode(TimeTrailRaceMode, 'time-trail-racing', async () => {
      const mode = new TimeTrailRaceMode([group], [], []);
      await post(`${URL}/preview`, preview());
      expect(stateOf(groupId)[0]).toBe('EffectSequenceHandler');
      return mode;
    });

    expect(stateOf(groupId)[0]).toBe('TimeTrailRaceLightsHandler');
    modeManager.disableMode(TimeTrailRaceMode);
    expect(stateOf(groupId)[0]).toBe('RandomEffectsHandler');
  });

  it('keeps a lights group that was already on the sequence handler', async () => {
    await setHandler(groupId, 'EffectSequenceHandler');
    const { previewId } = await post(`${URL}/preview`, preview());
    expect(stateOf(groupId)).toEqual(['EffectSequenceHandler', RED]);

    await testApp.authorizedAgent.delete(`${URL}/preview/${previewId}`);

    expect(stateOf(groupId)).toEqual(['EffectSequenceHandler', OFF]);
  });
});
