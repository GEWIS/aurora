import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import supertest from 'supertest';
import { TestEnvironment, type TestApp } from '../shared/test-app';
import { expectApiError, expectValidationError } from '../shared/response-matchers';
import { EmitterStore } from '@aurora/modules/events';
import EffectSequenceHandler from '@aurora/modules/handlers/lights/effect-sequence-handler';
import SequencesService from '@aurora/modules/handlers/lights/sequences-service';
import { LightsGroup } from '@aurora/modules/lights/entities';
import HandlerManager from '@aurora/modules/root/handler-manager';

const URL = '/api/handler/lights/sequences/sequence';

let testApp: TestApp;
let parGroupId: number;
let headGroupId: number;
let nrTracks = 0;

const newTrackUri = () => `spotify:track:test${nrTracks++}`;

const cue = (changes: object = {}) => ({
  lightsGroupId: parGroupId,
  timestamp: 0,
  duration: 1000,
  effect: { type: 'StaticColor', props: { color: 'red' } },
  ...changes,
});

const sequence = (changes: object = {}) => ({
  trackUri: newTrackUri(),
  title: 'Song',
  artist: 'Artist',
  coverUrl: 'https://example.com/cover.jpg',
  durationMs: 10_000,
  enabled: true,
  tempos: [{ timestamp: 200, bpm: 127.5 }],
  cues: [cue()],
  ...changes,
});

async function create(changes: object = {}) {
  const res = await testApp.authorizedAgent.post(URL).send(sequence(changes));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body;
}

beforeAll(async () => {
  testApp = await TestEnvironment.getInstance().getTestApp();
  const post = async (path: string, body: object) => {
    const res = await testApp.authorizedAgent.post(`/api/lights/${path}`).send(body);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.id as number;
  };

  const color = { colorRedChannel: 1, colorGreenChannel: 2, colorBlueChannel: 3 };
  const controllerId = await post('controller', { name: 'Sequences Test Controller' });
  const parId = await post('fixture/par', { name: 'Par', nrChannels: 3, ...color });
  const headId = await post('fixture/moving-head/rgb', {
    name: 'Head',
    nrChannels: 5,
    panChannel: 4,
    tiltChannel: 5,
    ...color,
  });
  const group = {
    defaultHandler: '',
    groupInMiddle: true,
    gridSizeX: 1,
    pars: [],
    movingHeadRgbs: [],
    movingHeadWheels: [],
  };
  parGroupId = await post(`controller/${controllerId}/group`, {
    ...group,
    name: 'Pars',
    pars: [{ fixtureId: parId, firstChannel: 1, positionX: 0 }],
  });
  headGroupId = await post(`controller/${controllerId}/group`, {
    ...group,
    name: 'Heads',
    movingHeadRgbs: [{ fixtureId: headId, firstChannel: 17, positionX: 0 }],
  });
});

describe('Access', () => {
  it('returns 401 without auth', async () => {
    const agent = testApp.unauthorizedAgent;

    expectApiError(await agent.get(URL), 401);
    expectApiError(await agent.get(`${URL}/1`), 401);
    expectApiError(await agent.post(URL).send(sequence()), 401);
    expectApiError(await agent.put(`${URL}/1`).send(sequence()), 401);
    expectApiError(await agent.delete(`${URL}/1`), 401);
  });

  it.each([
    ['avico', 200, 200, 204],
    ['board', 200, 403, 403],
    ['bac', 200, 403, 403],
    ['key-holder', 403, 403, 403],
  ])('answers %s with %i, and changes with %i', async (role, viewed, changed, deleted) => {
    const { id } = await create();
    const agent = supertest.agent(testApp.app);
    await agent.post('/api/auth/mock').send({ id: role, name: role, roles: [role] });

    expect((await agent.get(URL)).status).toBe(viewed);
    expect((await agent.get(`${URL}/${id}`)).status).toBe(viewed);
    expect((await agent.post(URL).send(sequence())).status).toBe(changed);
    expect((await agent.put(`${URL}/${id}`).send(sequence())).status).toBe(changed);
    expect((await agent.delete(`${URL}/${id}`)).status).toBe(deleted);
  });
});

describe('Creating, changing and deleting', () => {
  it('returns the created sequence with its cues in order', async () => {
    const strobe = cue({ effect: { type: 'Strobe', props: {} } });
    const movement = cue({
      lightsGroupId: headGroupId,
      timestamp: 500,
      effect: { type: 'SearchLight', props: { cycleTime: 4000 } },
    });
    const later = cue({
      timestamp: 1000,
      effect: { type: 'StaticColor', props: { color: 'green', dimTimeMs: 1000 } },
    });
    const params = sequence({ cues: [later, movement, strobe] });

    const res = await testApp.authorizedAgent.post(URL).send(params);

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toEqual({
      ...params,
      id: expect.any(Number),
      cues: [strobe, movement, later],
    });
    expect((await testApp.authorizedAgent.get(`${URL}/${res.body.id}`)).body).toEqual(res.body);
  });

  it('lists sequences without their cues and tempos', async () => {
    const { cues, tempos, ...created } = await create();

    const res = await testApp.authorizedAgent.get(URL);

    expect(cues).toHaveLength(1);
    expect(res.body).toContainEqual(created);
  });

  it('replaces the song, settings and cues', async () => {
    const { id } = await create();
    const params = sequence({
      title: 'Other song',
      enabled: false,
      cues: [cue({ timestamp: 5000 })],
    });

    const res = await testApp.authorizedAgent.put(`${URL}/${id}`).send(params);

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toEqual({ ...params, id });
    expect((await testApp.authorizedAgent.get(`${URL}/${id}`)).body).toEqual(res.body);
  });

  it('can save a sequence without cover as it was received', async () => {
    const { id, ...received } = await create({ coverUrl: undefined });
    expect(received.coverUrl).toBeNull();

    const res = await testApp.authorizedAgent.put(`${URL}/${id}`).send(received);

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toEqual({ id, ...received });
  });

  it('can save 1000 cues', async () => {
    const cues = Array.from({ length: 1000 }, (_, i) =>
      cue({
        timestamp: i * 10,
        duration: 10,
        effect: { type: 'Wave', props: { colors: ['red', 'blue'], cycleTime: 2000, nrWaves: 1 } },
      }),
    );

    const { id, ...received } = await create({ cues });
    const res = await testApp.authorizedAgent.put(`${URL}/${id}`).send(received);

    expect(received.cues).toEqual(cues);
    expect(res.status).toBe(200);
    expect(res.body.cues).toEqual(cues);
  });

  it('does not accept large requests on other routes', async () => {
    const res = await testApp.authorizedAgent.post('/api/handler/lights/scenes/scene').send({
      name: 'a'.repeat(150_000),
      favorite: false,
      cycleTrigger: 'time',
      stepLengths: [30],
      effects: [],
      blackouts: [],
    });

    expect(res.status).not.toBe(200);
  });

  it('deletes a sequence, so its song can be used again', async () => {
    const { id, trackUri } = await create();

    expect((await testApp.authorizedAgent.delete(`${URL}/${id}`)).status).toBe(204);

    expect((await testApp.authorizedAgent.get(`${URL}/${id}`)).status).toBe(404);
    await create({ trackUri });
  });

  it('returns 404 for a sequence that does not exist', async () => {
    const agent = testApp.authorizedAgent;

    expect((await agent.get(`${URL}/999999`)).status).toBe(404);
    expect((await agent.put(`${URL}/999999`).send(sequence())).status).toBe(404);
    expect((await agent.delete(`${URL}/999999`)).status).toBe(404);
  });
});

describe('Validation', () => {
  it.each([
    ['a link instead of a URI', () => ({ trackUri: 'https://open.spotify.com/track/abc' })],
    ['an empty title', () => ({ title: '' })],
    ['a title that is too long', () => ({ title: 'a'.repeat(256) })],
    ['a URI that is too long', () => ({ trackUri: `spotify:track:${'a'.repeat(242)}` })],
    ['no duration', () => ({ durationMs: 0 })],
    ['a duration that is too long', () => ({ durationMs: 2 ** 31 })],
    ['more than 5000 cues', () => ({ cues: new Array(5001).fill(cue()) })],
    ['an unknown effect', () => ({ cues: [cue({ effect: { type: 'DoesNotExist', props: {} } })] })],
    ['a cue before the song', () => ({ cues: [cue({ timestamp: -1 })] })],
    ['a cue without length', () => ({ cues: [cue({ duration: 0 })] })],
    ['a fractional timestamp', () => ({ cues: [cue({ timestamp: 0.5 })] })],
    ['a tempo that is too slow', () => ({ tempos: [{ timestamp: 0, bpm: 0 }] })],
    ['a tempo before the song', () => ({ tempos: [{ timestamp: -1, bpm: 120 }] })],
  ])('refuses %s', async (_, changes) => {
    expectValidationError(await testApp.authorizedAgent.post(URL).send(sequence(changes())));
  });

  it.each([
    [
      'a lights group that does not exist',
      () => [cue({ lightsGroupId: 999999 })],
      () => 'Lights group 999999 does not exist.',
    ],
    [
      'a cue that ends after the song',
      () => [cue({ timestamp: 9001 })],
      () => 'The StaticColor cue at 9001 ms ends after the song.',
    ],
    [
      'movement without moving heads',
      () => [cue({ effect: { type: 'SearchLight', props: {} } })],
      () => `Lights group ${parGroupId} has no moving heads.`,
    ],
    [
      'overlap in a lane',
      () => [cue({ timestamp: 999, effect: { type: 'Wave', props: { colors: ['red'] } } }), cue()],
      () => `The StaticColor and Wave cues of lights group ${parGroupId} overlap at 999 ms.`,
    ],
  ])('refuses %s when creating and changing', async (_, cues, reason) => {
    const { id } = await create();
    const params = sequence({ cues: cues() });

    const created = await testApp.authorizedAgent.post(URL).send(params);
    const changed = await testApp.authorizedAgent.put(`${URL}/${id}`).send(params);

    expect(created.status).toBe(400);
    expect(created.body).toEqual({ reason: reason() });
    expect(changed.status).toBe(400);
    expect(changed.body).toEqual({ reason: reason() });
  });

  it.each([
    ['after the song', [10_000], 'The tempo at 10000 ms starts after the song.'],
    ['at the same time', [500, 0, 500], 'Two tempos start at the same time.'],
  ])('refuses tempos that start %s', async (_, timestamps, reason) => {
    const tempos = timestamps.map((timestamp) => ({ timestamp, bpm: 120 }));

    const res = await testApp.authorizedAgent.post(URL).send(sequence({ tempos }));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ reason });
  });

  it('accepts cues that touch, end with the song or use different lanes', async () => {
    await create({
      cues: [
        cue(),
        cue({ timestamp: 1000, duration: 9000 }),
        cue({ lightsGroupId: headGroupId }),
        cue({ lightsGroupId: headGroupId, effect: { type: 'SearchLight', props: {} } }),
        cue({ effect: { type: 'Strobe', props: {} } }),
      ],
    });
  });

  it('refuses a second sequence for the same song', async () => {
    const { trackUri } = await create();
    const { id } = await create();
    const params = sequence({ trackUri });
    const reason = 'This song already has a sequence.';

    const created = await testApp.authorizedAgent.post(URL).send(params);
    const changed = await testApp.authorizedAgent.put(`${URL}/${id}`).send(params);

    expect([created.status, created.body]).toEqual([400, { reason }]);
    expect([changed.status, changed.body]).toEqual([400, { reason }]);
  });

  it('gives the reason when the song is saved by another request after the validation', async () => {
    const { trackUri } = await create();
    const { id } = await create();
    const params = sequence({ trackUri });
    const reason = 'This song already has a sequence.';
    const validate = vi.spyOn(SequencesService.prototype, 'validateSequence');

    validate.mockResolvedValueOnce(null);
    const created = await testApp.authorizedAgent.post(URL).send(params);
    validate.mockResolvedValueOnce(null);
    const changed = await testApp.authorizedAgent.put(`${URL}/${id}`).send(params);
    validate.mockRestore();

    expect([created.status, created.body]).toEqual([400, { reason }]);
    expect([changed.status, changed.body]).toEqual([400, { reason }]);
  });

  it('saves nothing when a cue cannot be saved', async () => {
    const existing = await create();
    const params = sequence({ cues: [cue(), cue({ lightsGroupId: 999999 })] });
    const validate = vi.spyOn(SequencesService.prototype, 'validateSequence');

    validate.mockResolvedValueOnce(null);
    const created = await testApp.authorizedAgent.post(URL).send(params);
    validate.mockResolvedValueOnce(null);
    const changed = await testApp.authorizedAgent.put(`${URL}/${existing.id}`).send(params);
    validate.mockRestore();

    expect([created.status, changed.status]).toEqual([400, 400]);
    const { body: sequences } = await testApp.authorizedAgent.get(URL);
    expect(sequences).not.toContainEqual(expect.objectContaining({ trackUri: params.trackUri }));
    const { body } = await testApp.authorizedAgent.get(`${URL}/${existing.id}`);
    expect(body).toEqual(existing);
  });
});

describe('While the song is playing', () => {
  const OFF = [0, 0, 0];
  const RED = [255, 0, 0];
  const GREEN = [0, 255, 0];

  const { musicEmitter } = EmitterStore.getInstance();
  const green = () => [
    cue({ duration: 10_000, effect: { type: 'StaticColor', props: { color: 'green' } } }),
  ];
  const red = () => [cue({ duration: 10_000 })];

  function playTrack(trackURI: string) {
    musicEmitter.emitSpotify('change_track', [
      { title: '', artists: [], trackURI, startTime: new Date() },
    ]);
  }

  async function expectOutput(output: number[]) {
    const handler = HandlerManager.getInstance()
      .getHandlers(LightsGroup)
      .find((h) => h instanceof EffectSequenceHandler)!;
    await vi.waitFor(() => {
      handler.tick();
      const group = handler.entities.find((g) => g.id === parGroupId)!;
      expect(group.pars[0].fixture.toDmx(1).slice(0, 3)).toEqual(output);
    });
  }

  async function put(id: number, params: object) {
    const res = await testApp.authorizedAgent.put(`${URL}/${id}`).send(params);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  beforeAll(async () => {
    const res = await testApp.authorizedAgent
      .post(`/api/handler/lights/${parGroupId}`)
      .send({ name: EffectSequenceHandler.name });
    expect(res.status).toBeLessThan(300);
  });

  afterEach(() => {
    musicEmitter.emitSpotify('stop');
  });

  it('shows changes immediately', async () => {
    const { id, ...params } = await create({ cues: red() });
    playTrack(params.trackUri);
    await expectOutput(RED);

    await put(id, { ...params, cues: green() });
    await expectOutput(GREEN);

    await put(id, { ...params, enabled: false });
    await expectOutput(OFF);
  });

  it('starts a sequence that is created', async () => {
    const trackUri = newTrackUri();
    playTrack(trackUri);
    await expectOutput(OFF);

    await create({ trackUri, cues: red() });

    await expectOutput(RED);
  });

  it('stops a sequence that is deleted', async () => {
    const { id, trackUri } = await create({ cues: red() });
    playTrack(trackUri);
    await expectOutput(RED);

    await testApp.authorizedAgent.delete(`${URL}/${id}`);

    await expectOutput(OFF);
  });

  it('follows a sequence that gets another song', async () => {
    const { id, ...params } = await create({ cues: red() });
    const trackUri = newTrackUri();
    playTrack(params.trackUri);
    await expectOutput(RED);

    await put(id, { ...params, trackUri });
    await expectOutput(OFF);

    playTrack(trackUri);
    await expectOutput(RED);
    await put(id, params);
    await expectOutput(OFF);
  });

  it('starts when a sequence gets the song that is playing', async () => {
    const { id, ...params } = await create({ cues: red() });
    const trackUri = newTrackUri();
    playTrack(trackUri);
    await expectOutput(OFF);

    await put(id, { ...params, trackUri });

    await expectOutput(RED);
  });

  it('shows changes made during a pause when the music resumes', async () => {
    const { id, ...params } = await create({ cues: red() });
    // The song of the previous test is also red
    playTrack('spotify:track:none');
    await expectOutput(OFF);
    playTrack(params.trackUri);
    await expectOutput(RED);
    musicEmitter.emitSpotify('stop');

    await put(id, { ...params, cues: green() });
    await expectOutput(RED);

    playTrack(params.trackUri);
    await expectOutput(GREEN);
  });
});
