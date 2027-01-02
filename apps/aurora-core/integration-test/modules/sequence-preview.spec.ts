import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import supertest from 'supertest';
import { Repository } from 'typeorm';
import { TestEnvironment, type TestApp } from '../shared/test-app';
import { expectApiError, expectValidationError } from '../shared/response-matchers';
import { getDataSource } from '@aurora/database';
import { EmitterStore } from '@aurora/modules/events';
import EffectSequenceHandler from '@aurora/modules/handlers/lights/effect-sequence-handler';
import { LightsGroup } from '@aurora/modules/lights/entities';
import CenturionMode from '@aurora/modules/modes/centurion/centurion-mode';
import ModeManager from '@aurora/modules/modes/mode-manager';
import TimeTrailRaceMode from '@aurora/modules/modes/time-trail-race/time-trail-race-mode';
import HandlerManager from '@aurora/modules/root/handler-manager';
import { ServerSettingsStore } from '@aurora/modules/server-settings';
import { initSequenceAutoTrigger } from '@aurora/register-services';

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
  initSequenceAutoTrigger();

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

  it('does not borrow a group while a mode is starting', async () => {
    await setHandler(groupId, 'RandomEffectsHandler');
    const group = await getDataSource().getRepository(LightsGroup).findOneByOrFail({ id: groupId });
    const modeManager = ModeManager.getInstance();

    await modeManager.enableMode(TimeTrailRaceMode, 'time-trail-racing', async () => {
      const mode = new TimeTrailRaceMode([group], [], []);
      await post(`${URL}/preview`, preview());
      expect(stateOf(groupId)[0]).toBe('TimeTrailRaceLightsHandler');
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

describe('Auto-trigger', () => {
  const FIRST = 'spotify:track:first';
  const SECOND = 'spotify:track:second';
  const SCENES = 'ScenesHandler';
  const SEQUENCE = 'EffectSequenceHandler';
  const blue = { type: 'StaticColor', props: { color: 'blue' } };

  let firstId: number;

  const setFlag = (value: boolean) =>
    ServerSettingsStore.getInstance().setSetting('EffectSequences.AutoTrigger', value);

  const sequence = (trackUri: string, cues: object[], enabled = true) => ({
    trackUri,
    title: trackUri,
    artist: '',
    durationMs: 60_000,
    enabled,
    tempos: [],
    cues,
  });

  async function saveFirst(cues: object[], enabled = true) {
    const res = await testApp.authorizedAgent
      .put(`${URL}/sequence/${firstId}`)
      .send(sequence(FIRST, cues, enabled));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  /** Wait until an update, which loads a sequence and lights groups, is done */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

  async function play(trackURI: string, position = 0) {
    const startTime = new Date(Date.now() - position);
    EmitterStore.getInstance().musicEmitter.emitSpotify('change_track', [
      { title: '', artists: [], trackURI, startTime },
    ]);
    await settle();
  }

  async function stop() {
    EmitterStore.getInstance().musicEmitter.emitSpotify('stop');
    await settle();
  }

  const handlers = () => [groupId, otherGroupId].map((id) => stateOf(id)[0]);

  beforeAll(async () => {
    const first = await post(`${URL}/sequence`, sequence(FIRST, [cue()]));
    firstId = first.id;
    await post(
      `${URL}/sequence`,
      sequence(SECOND, [cue({ effect: blue }), cue({ lightsGroupId: otherGroupId })]),
    );
  });

  beforeEach(async () => {
    await setFlag(true);
    await setHandler(groupId, SCENES);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await play('spotify:track:none');
    await stop();
    await setFlag(false);
    await saveFirst([cue()]);
  });

  it('takes the lights for a song with a sequence, also when they were off, and gives them back', async () => {
    await play(SECOND);
    expect(stateOf(groupId)).toEqual([SEQUENCE, BLUE]);
    expect(stateOf(otherGroupId)).toEqual([SEQUENCE, RED]);
    await expectHandlerInDatabase(groupId, SCENES);
    await expectHandlerInDatabase(otherGroupId, '');

    await play('spotify:track:none');
    expect(handlers()).toEqual([SCENES, undefined]);
  });

  it('follows the feature flag, also during a song', async () => {
    await setFlag(false);
    await play(FIRST);
    expect(handlers()).toEqual([SCENES, undefined]);

    await setFlag(true);
    await settle();
    expect(stateOf(groupId)).toEqual([SEQUENCE, RED]);

    await setFlag(false);
    await settle();
    expect(handlers()).toEqual([SCENES, undefined]);
  });

  it('keeps a lights group that the next song also uses', async () => {
    await play(FIRST);
    const scenesHandler = lightsHandlers().find((h) => h.constructor.name === SCENES)!;
    const registerEntity = vi.spyOn(scenesHandler, 'registerEntity');

    await play(SECOND);
    expect(handlers()).toEqual([SEQUENCE, SEQUENCE]);
    await play(FIRST);
    expect(handlers()).toEqual([SEQUENCE, undefined]);
    expect(registerEntity).not.toHaveBeenCalled();

    registerEntity.mockRestore();
    await play('spotify:track:none');
    expect(handlers()).toEqual([SCENES, undefined]);
  });

  it('gives the lights back after the last cue, and takes them again after a seek', async () => {
    await saveFirst([cue({ duration: 1000 })]);
    await play(FIRST, 800);
    expect(handlers()[0]).toBe(SEQUENCE);

    await new Promise((resolve) => setTimeout(resolve, 250));
    handlers();
    await settle();
    expect(handlers()[0]).toBe(SCENES);

    await play(FIRST, 100);
    expect(handlers()[0]).toBe(SEQUENCE);
  });

  it('gives the lights back after a long pause, until the song continues', async () => {
    await play(FIRST);
    expect(stateOf(groupId)).toEqual([SEQUENCE, RED]);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const wait = async (ms: number) => {
      vi.advanceTimersByTime(ms);
      for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
    };
    EmitterStore.getInstance().musicEmitter.emitSpotify('stop');
    await wait(0);
    await wait(29_000);
    expect(stateOf(groupId)).toEqual([SEQUENCE, RED]);
    await wait(2000);
    expect(handlers()[0]).toBe(SCENES);

    vi.useRealTimers();
    await play(FIRST, 1000);
    expect(stateOf(groupId)).toEqual([SEQUENCE, RED]);
  });

  it('follows changes to the sequence during the song', async () => {
    await saveFirst([cue()], false);
    await play(FIRST);
    expect(handlers()).toEqual([SCENES, undefined]);

    await saveFirst([cue()]);
    await settle();
    expect(handlers()).toEqual([SEQUENCE, undefined]);

    await saveFirst([cue({ lightsGroupId: otherGroupId })]);
    await settle();
    expect(handlers()).toEqual([SCENES, SEQUENCE]);
  });

  it('leaves a lights group that someone moved alone until the next song', async () => {
    await play(FIRST);
    await setHandler(groupId, 'RandomEffectsHandler');
    await saveFirst([cue()]);
    await settle();
    expect(handlers()[0]).toBe('RandomEffectsHandler');
    await play(FIRST, 60_000);
    await play(FIRST);
    expect(handlers()[0]).toBe('RandomEffectsHandler');

    const { previewId } = await post(`${URL}/preview`, preview());
    expect(handlers()[0]).toBe(SEQUENCE);
    await testApp.authorizedAgent.delete(`${URL}/preview/${previewId}`);
    await settle();
    expect(handlers()[0]).toBe('RandomEffectsHandler');

    await play(SECOND);
    expect(handlers()[0]).toBe(SEQUENCE);
    await play('spotify:track:none');
    expect(handlers()[0]).toBe('RandomEffectsHandler');
  });

  it('continues with the song after a preview', async () => {
    await play(FIRST);
    const { previewId } = await post(
      `${URL}/preview`,
      preview({ cues: [cue({ effect: blue }), cue({ lightsGroupId: otherGroupId })] }),
    );
    expect(stateOf(groupId)).toEqual([SEQUENCE, BLUE]);

    await testApp.authorizedAgent.delete(`${URL}/preview/${previewId}`);
    await settle();
    expect(stateOf(groupId)).toEqual([SEQUENCE, RED]);
    expect(handlers()[1]).toBeUndefined();
  });

  it('gives the lights back after a preview when the song ended in the meantime', async () => {
    await play(FIRST);
    const { previewId } = await post(`${URL}/preview`, preview());
    await play('spotify:track:none');

    await testApp.authorizedAgent.delete(`${URL}/preview/${previewId}`);
    await settle();
    expect(handlers()[0]).toBe(SCENES);
  });

  it('gives the lights back before a mode starts, and does not take them during the song', async () => {
    await play(SECOND);
    await post('/api/modes/time-trail-race', {
      lightsGroupIds: [groupId],
      screenIds: [],
      audioIds: [],
      sessionName: 'test',
    });
    await settle();
    expect(handlers()).toEqual(['TimeTrailRaceLightsHandler', undefined]);

    await play(SECOND, 5000);
    expect(handlers()).toEqual(['TimeTrailRaceLightsHandler', undefined]);

    await testApp.authorizedAgent.delete('/api/modes/time-trail-race');
    expect(handlers()[0]).toBe(SCENES);
  });

  it('does not take the lights after a mode started while another song was loading', async () => {
    await play(FIRST);
    await post(`${URL}/preview`, preview());
    await play(SECOND);
    await post('/api/modes/time-trail-race', {
      lightsGroupIds: [groupId],
      screenIds: [],
      audioIds: [],
      sessionName: 'test',
    });
    await settle();
    expect(handlers()).toEqual(['TimeTrailRaceLightsHandler', undefined]);
  });

  it('takes no lights while Centurion starts or is active, until the next song', async () => {
    const { body: tapes } = await testApp.authorizedAgent.get('/api/modes/centurion/tapes');
    const sequenceHandler = lightsHandlers().find((h) => h.constructor.name === SEQUENCE)!;
    await play(FIRST);
    const registerEntity = vi.spyOn(sequenceHandler, 'registerEntity');
    const initialize = vi.spyOn(CenturionMode.prototype, 'initialize');
    initialize.mockImplementationOnce(async function (this: CenturionMode, musicEmitter) {
      await play(SECOND);
      await this.initialize(musicEmitter);
    });

    await post('/api/modes/centurion', {
      lightsGroupIds: [groupId],
      screenIds: [],
      audioIds: [],
      centurionName: tapes[0].name,
      centurionArtist: tapes[0].artist,
    });
    expect(initialize).toHaveBeenCalledTimes(2);
    expect(registerEntity).not.toHaveBeenCalled();

    await play(FIRST);
    await play(SECOND);
    await play(SECOND, 5000);
    const { previewId } = await post(`${URL}/preview`, preview());
    expect(handlers()).toEqual(['SetEffectsHandler', undefined]);
    expect(registerEntity).not.toHaveBeenCalled();
    await testApp.authorizedAgent.delete(`${URL}/preview/${previewId}`);

    await testApp.authorizedAgent.delete('/api/modes/centurion');
    await play(SECOND, 10_000);
    expect(handlers()).toEqual([SCENES, undefined]);
    await play(FIRST);
    expect(handlers()).toEqual([SEQUENCE, undefined]);
    initialize.mockRestore();
    registerEntity.mockRestore();
  });

  it('does not take lights during a pause', async () => {
    await setFlag(false);
    await play(FIRST);
    await stop();
    await setFlag(true);
    await settle();
    expect(handlers()[0]).toBe(SCENES);

    await play(FIRST);
    expect(stateOf(groupId)).toEqual([SEQUENCE, RED]);
  });

  describe('with a slow database', () => {
    beforeEach(() => {
      const { findBy, findOne } = Repository.prototype;
      const wait = () => new Promise((resolve) => setTimeout(resolve, 10));
      vi.spyOn(Repository.prototype, 'findBy').mockImplementation(async function (
        this: Repository<object>,
        where,
      ) {
        await wait();
        return findBy.call(this, where);
      });
      vi.spyOn(Repository.prototype, 'findOne').mockImplementation(async function (
        this: Repository<object>,
        options,
      ) {
        await wait();
        return findOne.call(this, options);
      });
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('shows nothing else between two songs', async () => {
      await play(FIRST);
      const states = new Set<string>();
      const timer = setInterval(() => states.add(JSON.stringify(stateOf(groupId))), 1);
      await play(SECOND);
      await play(FIRST);
      clearInterval(timer);
      expect([...states].sort()).toEqual(
        [
          [SEQUENCE, RED],
          [SEQUENCE, BLUE],
        ]
          .map((s) => JSON.stringify(s))
          .sort(),
      );
    });

    it('does not take the lights when the song ends while they are loading', async () => {
      const playing = play(FIRST);
      await vi.waitFor(() => expect(Repository.prototype.findBy).toHaveBeenCalled(), {
        interval: 1,
      });
      EmitterStore.getInstance().musicEmitter.emitAudio('change_track', [
        { title: '', artists: [] },
      ]);
      await playing;
      expect(handlers()[0]).toBe(SCENES);
    });
  });

  it('leaves the default handlers after a reset until the next song', async () => {
    await play(FIRST);
    await post('/api/handler/all/reset-to-defaults', {});
    await play(FIRST, 5000);
    expect(handlers()[0]).toBeUndefined();

    await play(SECOND, 60_000);
    await post('/api/handler/all/reset-to-defaults', {});
    await play(SECOND);
    expect(handlers()).toEqual([undefined, undefined]);
    await play(FIRST);
    expect(handlers()[0]).toBe(SEQUENCE);

    await play(SECOND);
    expect(handlers()).toEqual([SEQUENCE, SEQUENCE]);
  });
});
