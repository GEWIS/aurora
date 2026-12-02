import { describe, beforeAll, afterEach, it, expect, vi } from 'vitest';
import { TestEnvironment, type TestApp } from '../shared/test-app';
import { expectApiError, expectValidationError } from '../shared/response-matchers';
import HandlerManager from '@aurora/modules/root/handler-manager';
import { LightsGroup } from '@aurora/modules/lights/entities';
import { ScenesHandler } from '@aurora/modules/handlers/lights/scenes-handler';
import type { BeatEvent } from '@aurora/modules/events/music-emitter-events';

let testApp: TestApp;
let groupId: number;
let otherGroupId: number;

const redEffect = { type: 'StaticColor', props: { color: 'red' }, step: 0 };
const greenEffect = { type: 'StaticColor', props: { color: 'green' }, step: 0 };
const cycle = { cycleTrigger: 'time', stepLengths: [30], blackouts: [] };

async function setHandler(id: number, name: string) {
  const res = await testApp.authorizedAgent.post(`/api/handler/lights/${id}`).send({ name });
  expect(res.status).toBeLessThan(300);
}

function getScenesHandler() {
  return HandlerManager.getInstance()
    .getHandlers(LightsGroup)
    .find((h) => h.constructor.name === ScenesHandler.name) as ScenesHandler;
}

/**
 * Get the color effects the ScenesHandler currently has for the given lights group,
 * or undefined if the group is not registered to the ScenesHandler
 */
function getSceneColorEffects(id: number) {
  const entry = Array.from(getScenesHandler()['groupColorEffects'].entries()).find(
    ([group]) => group.id === id,
  );
  return entry?.[1];
}

/**
 * Get the movement effects the ScenesHandler currently has for the given lights group,
 * or undefined if the group is not registered to the ScenesHandler
 */
function getSceneMovementEffects(id: number) {
  const entry = Array.from(getScenesHandler()['groupMovementEffects'].entries()).find(
    ([group]) => group.id === id,
  );
  return entry?.[1];
}

async function createScene(name: string, effects: object[], sceneCycle: object = cycle) {
  const res = await testApp.authorizedAgent
    .post('/api/handler/lights/scenes/scene')
    .send({ name, favorite: false, blackouts: [], ...sceneCycle, effects });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as { id: number };
}

beforeAll(async () => {
  testApp = await TestEnvironment.getInstance().getTestApp();

  const controller = await testApp.authorizedAgent
    .post('/api/lights/controller')
    .send({ name: 'Scenes Test Controller ' + Date.now() });
  const createGroup = (name: string) =>
    testApp.authorizedAgent.post(`/api/lights/controller/${controller.body.id}/group`).send({
      name,
      defaultHandler: '',
      groupInMiddle: true,
      gridSizeX: 0,
      pars: [],
      movingHeadRgbs: [],
      movingHeadWheels: [],
    });
  const group = await createGroup('Scenes Test Group');
  const otherGroup = await createGroup('Other Scenes Test Group');
  expect(group.status, JSON.stringify(group.body)).toBe(200);
  expect(otherGroup.status, JSON.stringify(otherGroup.body)).toBe(200);
  groupId = group.body.id;
  otherGroupId = otherGroup.body.id;
});

describe('GET /api/handler/lights/scenes/scene', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.get('/api/handler/lights/scenes/scene');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns empty array with admin auth (no seeded scenes)', async () => {
    // ACT
    const res = await testApp.authorizedAgent.get('/api/handler/lights/scenes/scene');

    // ASSERT
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});

describe('GET /api/handler/lights/scenes/scene/{id}', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.get('/api/handler/lights/scenes/scene/999999');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 404 with nonexistent id', async () => {
    // ACT
    const res = await testApp.authorizedAgent.get('/api/handler/lights/scenes/scene/999999');

    // ASSERT
    expect(res.status).toBe(404);
  });
});

describe('POST /api/handler/lights/scenes/scene', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent
      .post('/api/handler/lights/scenes/scene')
      .send({ name: 'Test Scene', favorite: false, effects: [] });

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 200 with the created scene including effect props', async () => {
    // ACT
    const res = await testApp.authorizedAgent.post('/api/handler/lights/scenes/scene').send({
      name: 'Test Scene',
      favorite: true,
      blackouts: [],
      cycleTrigger: 'beats',
      stepLengths: [8, 16],
      effects: [{ ...redEffect, lightsGroups: [groupId] }],
    });

    // ASSERT
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: 'Test Scene',
      favorite: true,
      cycleTrigger: 'beats',
      stepLengths: [8, 16],
      effects: [{ ...redEffect, lightsGroups: [{ id: groupId }] }],
      blackouts: [],
    });
  });

  it('returns 200 with a fractional relative brightness', async () => {
    // ARRANGE
    const dimmedEffect = {
      type: 'StaticColor',
      props: { color: 'red', relativeBrightness: 0.5 },
      step: 0,
    };

    // ACT
    const res = await testApp.authorizedAgent.post('/api/handler/lights/scenes/scene').send({
      name: 'Dimmed Scene',
      favorite: false,
      ...cycle,
      effects: [{ ...dimmedEffect, lightsGroups: [groupId] }],
    });

    // ASSERT
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.effects).toMatchObject([dimmedEffect]);
  });

  it('returns 400 listing the ids of nonexistent lights groups', async () => {
    // ACT
    const res = await testApp.authorizedAgent.post('/api/handler/lights/scenes/scene').send({
      name: 'Invalid Scene',
      favorite: false,
      ...cycle,
      effects: [{ ...redEffect, lightsGroups: [groupId, 999999] }],
    });

    // ASSERT
    expect(res.status).toBe(400);
    expect(res.body.reason).toContain('999999');
    expect(res.body.reason).not.toContain(`${groupId}`);
  });

  it('returns 400 with an unknown effect type', async () => {
    // ACT
    const res = await testApp.authorizedAgent.post('/api/handler/lights/scenes/scene').send({
      name: 'Invalid Scene',
      favorite: false,
      ...cycle,
      effects: [{ type: 'DoesNotExist', props: {}, step: 0, lightsGroups: [groupId] }],
    });

    // ASSERT
    expectValidationError(res);
  });

  it('returns 400 with a step length below 1', async () => {
    // ACT
    const res = await testApp.authorizedAgent.post('/api/handler/lights/scenes/scene').send({
      name: 'Invalid Scene',
      favorite: false,
      blackouts: [],
      cycleTrigger: 'time',
      stepLengths: [30, 0],
      effects: [{ ...redEffect, lightsGroups: [groupId] }],
    });

    // ASSERT
    expectValidationError(res);
  });

  it('returns 400 listing the steps of effects that have no step length', async () => {
    // ACT
    const res = await testApp.authorizedAgent.post('/api/handler/lights/scenes/scene').send({
      name: 'Invalid Scene',
      favorite: false,
      blackouts: [],
      cycleTrigger: 'time',
      stepLengths: [30, 30],
      effects: [
        { ...redEffect, step: 1, lightsGroups: [groupId] },
        { ...greenEffect, step: 2, lightsGroups: [groupId] },
      ],
    });

    // ASSERT
    expect(res.status).toBe(400);
    expect(res.body.reason).toContain('2');
    expect(res.body.reason).not.toContain('1');
  });

  it('returns the blackouts of a scene grouped by step', async () => {
    // ACT
    const scene = await createScene('Blackout step', [{ ...redEffect, lightsGroups: [groupId] }], {
      cycleTrigger: 'time',
      stepLengths: [30, 30],
      blackouts: [{ step: 1, lightsGroups: [groupId] }],
    });
    const res = await testApp.authorizedAgent.get(`/api/handler/lights/scenes/scene/${scene.id}`);

    // ASSERT
    expect(res.status).toBe(200);
    expect(res.body.effects).toMatchObject([redEffect]);
    expect(res.body.blackouts).toMatchObject([{ step: 1, lightsGroups: [{ id: groupId }] }]);
  });

  it('returns 400 when a lights group has both effects and a blackout in a step', async () => {
    // ACT
    const res = await testApp.authorizedAgent.post('/api/handler/lights/scenes/scene').send({
      name: 'Invalid Scene',
      favorite: false,
      ...cycle,
      effects: [{ ...redEffect, lightsGroups: [groupId] }],
      blackouts: [{ step: 0, lightsGroups: [groupId] }],
    });

    // ASSERT
    expect(res.status).toBe(400);
    expect(res.body.reason).toContain(`group ${groupId} in step 0`);
  });

  it('keeps effects of the same type with different props separate', async () => {
    // ACT
    const scene = await createScene('Two colors', [
      { ...redEffect, lightsGroups: [groupId] },
      { ...greenEffect, lightsGroups: [otherGroupId] },
    ]);
    const res = await testApp.authorizedAgent.get(`/api/handler/lights/scenes/scene/${scene.id}`);

    // ASSERT
    expect(res.status).toBe(200);
    expect(res.body.effects).toHaveLength(2);
    expect(res.body.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining(redEffect),
        expect.objectContaining(greenEffect),
      ]),
    );
  });

  it('returns 400 when a lights group has two color effects in a step', async () => {
    // ACT
    const res = await testApp.authorizedAgent.post('/api/handler/lights/scenes/scene').send({
      name: 'Invalid Scene',
      favorite: false,
      ...cycle,
      effects: [
        { ...redEffect, lightsGroups: [groupId, otherGroupId] },
        { ...greenEffect, lightsGroups: [groupId] },
      ],
    });

    // ASSERT
    expect(res.status).toBe(400);
    expect(res.body.reason).toContain(`group ${groupId} in step 0 (color)`);
    expect(res.body.reason).not.toContain(`group ${otherGroupId} in`);
  });

  it('keeps the same effect in different steps separate', async () => {
    // ACT
    const scene = await createScene(
      'Two steps',
      [
        { ...redEffect, lightsGroups: [groupId] },
        { ...redEffect, step: 1, lightsGroups: [groupId] },
      ],
      { cycleTrigger: 'time', stepLengths: [30, 30] },
    );
    const res = await testApp.authorizedAgent.get(`/api/handler/lights/scenes/scene/${scene.id}`);

    // ASSERT
    expect(res.status).toBe(200);
    expect(res.body.effects).toHaveLength(2);
    expect(res.body.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ...redEffect, step: 0 }),
        expect.objectContaining({ ...redEffect, step: 1 }),
      ]),
    );
  });
});

describe('PUT /api/handler/lights/scenes/scene/{id}', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent
      .put('/api/handler/lights/scenes/scene/1')
      .send({ name: 'Test Scene', favorite: false, effects: [] });

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 404 with nonexistent id', async () => {
    // ACT
    const res = await testApp.authorizedAgent
      .put('/api/handler/lights/scenes/scene/999999')
      .send({ name: 'Test Scene', favorite: false, ...cycle, effects: [] });

    // ASSERT
    expect(res.status).toBe(404);
  });

  it('replaces the name, favorite status, cycle and effects', async () => {
    // ARRANGE
    const scene = await createScene('Before update', [{ ...redEffect, lightsGroups: [groupId] }]);

    // ACT
    const res = await testApp.authorizedAgent
      .put(`/api/handler/lights/scenes/scene/${scene.id}`)
      .send({
        name: 'After update',
        favorite: true,
        blackouts: [],
        cycleTrigger: 'beats',
        stepLengths: [4],
        effects: [{ ...greenEffect, lightsGroups: [groupId] }],
      });
    const getRes = await testApp.authorizedAgent.get(
      `/api/handler/lights/scenes/scene/${scene.id}`,
    );

    // ASSERT
    expect(res.status).toBe(200);
    expect(getRes.body).toMatchObject({
      id: scene.id,
      name: 'After update',
      favorite: true,
      cycleTrigger: 'beats',
      stepLengths: [4],
    });
    expect(getRes.body.effects).toHaveLength(1);
    expect(getRes.body.effects[0]).toMatchObject(greenEffect);
  });

  it('returns 400 listing the ids of nonexistent lights groups', async () => {
    // ARRANGE
    const scene = await createScene('Invalid update', [{ ...redEffect, lightsGroups: [groupId] }]);

    // ACT
    const res = await testApp.authorizedAgent
      .put(`/api/handler/lights/scenes/scene/${scene.id}`)
      .send({
        name: 'Invalid update',
        favorite: false,
        ...cycle,
        effects: [{ ...redEffect, lightsGroups: [999999] }],
      });

    // ASSERT
    expect(res.status).toBe(400);
    expect(res.body.reason).toContain('999999');
  });
});

describe('DELETE /api/handler/lights/scenes/scene/{id}', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.delete('/api/handler/lights/scenes/scene/999999');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 404 with nonexistent id', async () => {
    // ACT
    const res = await testApp.authorizedAgent.delete('/api/handler/lights/scenes/scene/999999');

    // ASSERT
    expect(res.status).toBe(404);
  });

  it('deletes a scene together with its effects', async () => {
    // ARRANGE
    const scene = await createScene('To delete', [{ ...redEffect, lightsGroups: [groupId] }]);

    // ACT
    const res = await testApp.authorizedAgent.delete(
      `/api/handler/lights/scenes/scene/${scene.id}`,
    );
    const getRes = await testApp.authorizedAgent.get(
      `/api/handler/lights/scenes/scene/${scene.id}`,
    );

    // ASSERT
    expect(res.status).toBeLessThan(300);
    expect(getRes.status).toBe(404);
  });
});

describe('POST /api/handler/lights/scenes/scene/{id}/apply', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.post('/api/handler/lights/scenes/scene/1/apply');

    // ASSERT
    expectApiError(res, 401);
  });

  it('returns 404 with nonexistent id', async () => {
    // ACT
    const res = await testApp.authorizedAgent.post('/api/handler/lights/scenes/scene/999999/apply');

    // ASSERT
    expect(res.status).toBe(404);
  });
});

describe('GET /api/handler/lights/scenes/active', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.get('/api/handler/lights/scenes/active');

    // ASSERT
    expectApiError(res, 401);
  });

  it('tracks the applied scene until it is cleared', async () => {
    // ARRANGE
    const scene = await createScene('Active scene', [{ ...redEffect, lightsGroups: [groupId] }]);
    await testApp.authorizedAgent
      .post(`/api/handler/lights/${groupId}`)
      .send({ name: 'ScenesHandler' });

    // ACT
    const before = await testApp.authorizedAgent.get('/api/handler/lights/scenes/active');
    await testApp.authorizedAgent.post(`/api/handler/lights/scenes/scene/${scene.id}/apply`);
    const applied = await testApp.authorizedAgent.get('/api/handler/lights/scenes/active');
    await testApp.authorizedAgent.delete('/api/handler/lights/scenes/active');
    const cleared = await testApp.authorizedAgent.get('/api/handler/lights/scenes/active');

    // ASSERT
    expect(before.status).toBe(200);
    expect(before.body).toEqual({ scene: null });
    expect(applied.body.scene).toMatchObject({ id: scene.id, name: 'Active scene' });
    expect(cleared.body).toEqual({ scene: null });
  });

  it('returns null after the active scene is deleted', async () => {
    // ARRANGE
    const scene = await createScene('Deleted active', [{ ...redEffect, lightsGroups: [groupId] }]);
    await testApp.authorizedAgent
      .post(`/api/handler/lights/${groupId}`)
      .send({ name: 'ScenesHandler' });
    await testApp.authorizedAgent.post(`/api/handler/lights/scenes/scene/${scene.id}/apply`);

    // ACT
    await testApp.authorizedAgent.delete(`/api/handler/lights/scenes/scene/${scene.id}`);
    const res = await testApp.authorizedAgent.get('/api/handler/lights/scenes/active');

    // ASSERT
    expect(res.body).toEqual({ scene: null });
  });
});

describe('DELETE /api/handler/lights/scenes/active', () => {
  it('returns 401 without auth', async () => {
    // ACT
    const res = await testApp.unauthorizedAgent.delete('/api/handler/lights/scenes/active');

    // ASSERT
    expectApiError(res, 401);
  });

  it('clears the active scene with admin auth', async () => {
    // ACT
    const res = await testApp.authorizedAgent.delete('/api/handler/lights/scenes/active');

    // ASSERT
    expect(res.status).toBeLessThan(300);
  });
});

describe('ScenesHandler active scene', () => {
  it('restores the scene effects of a group that leaves and rejoins the handler', async () => {
    // ARRANGE
    const scene = await createScene('Rejoin', [{ ...redEffect, lightsGroups: [groupId] }]);
    await setHandler(groupId, 'ScenesHandler');
    await testApp.authorizedAgent.post(`/api/handler/lights/scenes/scene/${scene.id}/apply`);

    // ACT
    await setHandler(groupId, 'SetEffectsHandler');
    const whileAway = getSceneColorEffects(groupId);
    await setHandler(groupId, 'ScenesHandler');
    const active = await testApp.authorizedAgent.get('/api/handler/lights/scenes/active');

    // ASSERT
    expect(whileAway).toBeUndefined();
    expect(getSceneColorEffects(groupId)).toHaveLength(1);
    expect(active.body.scene).toMatchObject({ id: scene.id });

    await testApp.authorizedAgent.delete('/api/handler/lights/scenes/active');
  });

  it('gives a group assigned after applying the scene its scene effects', async () => {
    // ARRANGE
    const scene = await createScene('Late join', [{ ...redEffect, lightsGroups: [groupId] }]);
    await setHandler(groupId, 'SetEffectsHandler');
    await testApp.authorizedAgent.post(`/api/handler/lights/scenes/scene/${scene.id}/apply`);

    // ACT
    await setHandler(groupId, 'ScenesHandler');

    // ASSERT
    expect(getSceneColorEffects(groupId)).toHaveLength(1);

    await testApp.authorizedAgent.delete('/api/handler/lights/scenes/active');
  });

  it('keeps the scene active when no groups are left on the handler', async () => {
    // ARRANGE
    const scene = await createScene('No groups', [{ ...redEffect, lightsGroups: [groupId] }]);
    await setHandler(groupId, 'ScenesHandler');
    await testApp.authorizedAgent.post(`/api/handler/lights/scenes/scene/${scene.id}/apply`);

    // ACT
    await setHandler(groupId, 'SetEffectsHandler');
    const res = await testApp.authorizedAgent.get('/api/handler/lights/scenes/active');

    // ASSERT
    expect(res.body.scene).toMatchObject({ id: scene.id });

    await testApp.authorizedAgent.delete('/api/handler/lights/scenes/active');
  });
});

describe('ScenesHandler blackout', () => {
  it('blacks out a group once its scene is cleared, but not while the scene is active', async () => {
    // ARRANGE
    const scene = await createScene('Blackout', [{ ...redEffect, lightsGroups: [groupId] }]);
    await setHandler(groupId, 'ScenesHandler');
    await testApp.authorizedAgent.post(`/api/handler/lights/scenes/scene/${scene.id}/apply`);
    const handler = getScenesHandler();
    const group = handler.entities.find((e) => e.id === groupId)!;
    const blackout = vi.spyOn(group, 'blackout');

    // ACT
    handler.tick();
    const callsWhileActive = blackout.mock.calls.length;
    await testApp.authorizedAgent.delete('/api/handler/lights/scenes/active');
    handler.tick();

    // ASSERT
    expect(callsWhileActive).toBe(0);
    expect(blackout).toHaveBeenCalledTimes(1);

    blackout.mockRestore();
  });
});

describe('ScenesHandler cycle', () => {
  const beatEvent = { beat: { start: 0, duration: 0.5, confidence: 1 } } as BeatEvent;
  const twoSteps = () => [
    { ...redEffect, lightsGroups: [groupId] },
    { ...greenEffect, step: 1, lightsGroups: [groupId] },
  ];

  afterEach(async () => {
    vi.restoreAllMocks();
    await testApp.authorizedAgent.delete('/api/handler/lights/scenes/active');
  });

  async function applyScene(effects: object[], sceneCycle: object) {
    const scene = await createScene('Cycle', effects, sceneCycle);
    await setHandler(groupId, 'ScenesHandler');
    await testApp.authorizedAgent.post(`/api/handler/lights/scenes/scene/${scene.id}/apply`);
  }

  it('lasts every step its own number of seconds and wraps around', async () => {
    // ARRANGE
    await applyScene(twoSteps(), { cycleTrigger: 'time', stepLengths: [60, 120] });
    const handler = getScenesHandler();
    const [redObject] = getSceneColorEffects(groupId) as { destroy: () => void }[];
    const destroy = vi.spyOn(redObject, 'destroy');
    const start = Date.now();
    const now = vi.spyOn(Date, 'now');

    // ACT
    now.mockReturnValue(start + 60_000);
    handler.tick();
    const afterFirstStep = getSceneColorEffects(groupId);
    now.mockReturnValue(start + 150_000);
    handler.tick();
    const duringSecondStep = getSceneColorEffects(groupId);
    now.mockReturnValue(start + 180_000);
    handler.tick();

    // ASSERT
    expect(destroy).toHaveBeenCalled();
    expect(afterFirstStep).toMatchObject([{ props: { color: 'green' } }]);
    expect(duringSecondStep).toBe(afterFirstStep);
    expect(getSceneColorEffects(groupId)).toMatchObject([{ props: { color: 'red' } }]);
  });

  it('lasts every step its own number of beats', async () => {
    // ARRANGE
    await applyScene(twoSteps(), { cycleTrigger: 'beats', stepLengths: [2, 1] });
    const handler = getScenesHandler();

    // ACT
    handler.beat(beatEvent);
    const afterOneBeat = getSceneColorEffects(groupId);
    handler.beat(beatEvent);
    const afterTwoBeats = getSceneColorEffects(groupId);
    handler.beat(beatEvent);

    // ASSERT
    expect(afterOneBeat).toMatchObject([{ props: { color: 'red' } }]);
    expect(afterTwoBeats).toMatchObject([{ props: { color: 'green' } }]);
    expect(getSceneColorEffects(groupId)).toMatchObject([{ props: { color: 'red' } }]);
  });

  it('keeps the effect objects of a group during a step without effects for it', async () => {
    // ARRANGE
    await applyScene(
      [
        { ...redEffect, lightsGroups: [groupId] },
        { ...greenEffect, step: 2, lightsGroups: [groupId] },
      ],
      { cycleTrigger: 'beats', stepLengths: [1, 1, 1] },
    );
    const handler = getScenesHandler();
    const before = getSceneColorEffects(groupId);

    // ACT
    handler.beat(beatEvent);
    const duringEmptyStep = getSceneColorEffects(groupId);
    handler.beat(beatEvent);

    // ASSERT
    expect(duringEmptyStep).toBe(before);
    expect(getSceneColorEffects(groupId)).toMatchObject([{ props: { color: 'green' } }]);
  });

  it('keeps the movement objects of a group when only its colors change', async () => {
    // ARRANGE
    const movement = { type: 'SearchLight', props: { cycleTime: 10000 } };
    await applyScene(
      [
        { ...redEffect, lightsGroups: [groupId] },
        { ...movement, step: 0, lightsGroups: [groupId] },
        { ...greenEffect, step: 1, lightsGroups: [groupId] },
        { ...movement, step: 1, lightsGroups: [groupId] },
      ],
      { cycleTrigger: 'beats', stepLengths: [1, 1] },
    );
    const movementBefore = getSceneMovementEffects(groupId);

    // ACT
    getScenesHandler().beat(beatEvent);

    // ASSERT
    expect(getSceneMovementEffects(groupId)).toBe(movementBefore);
    expect(getSceneColorEffects(groupId)).toMatchObject([{ props: { color: 'green' } }]);
  });

  it('keeps the color objects of a group when only its movement changes', async () => {
    // ARRANGE
    await applyScene(
      [
        { ...redEffect, lightsGroups: [groupId] },
        { type: 'SearchLight', props: { cycleTime: 10000 }, step: 0, lightsGroups: [groupId] },
        { ...redEffect, step: 1, lightsGroups: [groupId] },
        { type: 'SearchLight', props: { cycleTime: 20000 }, step: 1, lightsGroups: [groupId] },
      ],
      { cycleTrigger: 'beats', stepLengths: [1, 1] },
    );
    const colorBefore = getSceneColorEffects(groupId);

    // ACT
    getScenesHandler().beat(beatEvent);

    // ASSERT
    expect(getSceneColorEffects(groupId)).toBe(colorBefore);
    expect(getSceneMovementEffects(groupId)).toMatchObject([{ props: { cycleTime: 20000 } }]);
  });

  it('gives a group that joins mid-cycle the effects of the current step', async () => {
    // ARRANGE
    await applyScene(twoSteps(), { cycleTrigger: 'beats', stepLengths: [1, 1] });
    getScenesHandler().beat(beatEvent);

    // ACT
    await setHandler(groupId, 'SetEffectsHandler');
    await setHandler(groupId, 'ScenesHandler');

    // ASSERT
    expect(getSceneColorEffects(groupId)).toMatchObject([{ props: { color: 'green' } }]);
  });

  it('turns a group off during its blackout step and back on in the next step', async () => {
    // ARRANGE
    await applyScene([{ ...redEffect, lightsGroups: [groupId] }], {
      cycleTrigger: 'beats',
      stepLengths: [1, 1],
      blackouts: [{ step: 1, lightsGroups: [groupId] }],
    });
    const handler = getScenesHandler();
    const group = handler.entities.find((e) => e.id === groupId)!;
    const blackout = vi.spyOn(group, 'blackout');

    // ACT
    handler.beat(beatEvent);
    const duringBlackout = getSceneColorEffects(groupId);
    handler.tick();
    const blackoutCalls = blackout.mock.calls.length;
    handler.beat(beatEvent);

    // ASSERT
    expect(duringBlackout).toBeNull();
    expect(blackoutCalls).toBeGreaterThan(0);
    expect(getSceneColorEffects(groupId)).toMatchObject([{ props: { color: 'red' } }]);
  });
});
