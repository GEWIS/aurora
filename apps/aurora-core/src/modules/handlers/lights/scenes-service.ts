import { EntityManager, Repository } from 'typeorm';
import {
  LightsScene,
  LightsSceneCycleTrigger,
  LightsSceneEffect,
} from '../../lights/entities/scenes';
import { getDataSource } from '../../../database';
import RootLightsService, { BaseLightsGroupResponse } from '../../lights/root-lights-service';
import { LightsEffectsColorCreateParams } from '../../lights/effects/color';
import {
  LIGHTS_EFFECTS_MOVEMENT,
  LightsEffectsMovementCreateParams,
} from '../../lights/effects/movement';

export type LightsSceneEffectResponse = {
  lightsGroups: BaseLightsGroupResponse[];
  step: number;
} & (LightsEffectsColorCreateParams | LightsEffectsMovementCreateParams);

export interface LightsSceneBlackoutResponse {
  lightsGroups: BaseLightsGroupResponse[];
  step: number;
}

export interface LightsSceneResponse {
  id: number;
  name: string;
  favorite: boolean;
  cycleTrigger: LightsSceneCycleTrigger;
  stepLengths: number[];
  effects: LightsSceneEffectResponse[];
  blackouts: LightsSceneBlackoutResponse[];
}

export interface ActiveSceneResponse {
  scene: LightsSceneResponse | null;
}

export type LightsSceneEffectParams = {
  lightsGroups: number[];
  /**
   * Index in the scene's stepLengths of the step in which this effect is active.
   * During steps without effects for a lights group, the group keeps its previous effects.
   * @isInt
   * @minimum 0
   */
  step: number;
} & (LightsEffectsColorCreateParams | LightsEffectsMovementCreateParams);

export interface LightsSceneBlackoutParams {
  lightsGroups: number[];
  /**
   * Index in the scene's stepLengths of the step in which the lights groups are turned off
   * @isInt
   * @minimum 0
   */
  step: number;
}

/**
 * @isInt
 * @minimum 1
 */
export type LightsSceneStepLength = number;

export interface CreateSceneParams {
  name: string;
  favorite: boolean;
  /**
   * Whether the step lengths are in seconds or in beats
   */
  cycleTrigger: LightsSceneCycleTrigger;
  /**
   * Length of every step of the scene, in seconds or beats depending on the trigger
   * @minItems 1
   */
  stepLengths: LightsSceneStepLength[];
  effects: LightsSceneEffectParams[];
  /**
   * Lights groups that are turned off during a step, instead of keeping their previous effects
   */
  blackouts: LightsSceneBlackoutParams[];
}

export type UpdateSceneParams = CreateSceneParams;

export interface GetLightsSceneOptions {
  favorite?: boolean;
}

const SCENE_RELATIONS = {
  loadEagerRelations: false,
  relations: { effects: { group: true } },
};

export default class ScenesService {
  private repository: Repository<LightsScene>;

  constructor() {
    this.repository = getDataSource().getRepository(LightsScene);
  }

  public static toSceneResponse(scene: LightsScene): LightsSceneResponse {
    const effectsMap: Map<string, LightsSceneEffectResponse> = new Map();
    const blackoutsMap: Map<number, LightsSceneBlackoutResponse> = new Map();
    scene.effects.forEach((e) => {
      const group: BaseLightsGroupResponse = {
        id: e.group.id,
        createdAt: e.group.createdAt,
        updatedAt: e.group.updatedAt,
        name: e.group.name,
      };

      if (e.effectName === null || e.effectProps === null) {
        const blackout = blackoutsMap.get(e.step);
        if (blackout) blackout.lightsGroups.push(group);
        else blackoutsMap.set(e.step, { step: e.step, lightsGroups: [group] });
        return;
      }

      const key = `${e.step}\0${e.effectName}\0${e.effectProps}`;
      const existing = effectsMap.get(key);
      if (existing) {
        existing.lightsGroups.push(group);
      } else {
        effectsMap.set(key, {
          type: e.effectName,
          props: JSON.parse(e.effectProps),
          step: e.step,
          lightsGroups: [group],
        } as LightsSceneEffectResponse);
      }
    });

    return {
      id: scene.id,
      name: scene.name,
      favorite: scene.favorite,
      cycleTrigger: scene.cycleTrigger,
      stepLengths: scene.stepLengths,
      effects: Array.from(effectsMap.values()),
      blackouts: Array.from(blackoutsMap.values()),
    };
  }

  private static async saveEffects(
    manager: EntityManager,
    sceneId: number,
    params: CreateSceneParams,
  ): Promise<void> {
    const sceneEffectRepo = manager.getRepository(LightsSceneEffect);
    await Promise.all([
      ...params.effects.flatMap(({ type: effectName, lightsGroups, props: effectProps, step }) =>
        lightsGroups.map((groupId) =>
          sceneEffectRepo.save({
            sceneId,
            effectName,
            effectProps: JSON.stringify(effectProps),
            groupId,
            step,
          }),
        ),
      ),
      ...params.blackouts.flatMap(({ lightsGroups, step }) =>
        lightsGroups.map((groupId) =>
          sceneEffectRepo.save({ sceneId, effectName: null, effectProps: null, groupId, step }),
        ),
      ),
    ]);
  }

  /**
   * Get the reason why the given scene cannot be saved, if any
   * @param params
   */
  public async validateScene(params: CreateSceneParams): Promise<string | null> {
    const cells = [...params.effects, ...params.blackouts];

    const lightsService = new RootLightsService();
    const groupIds = Array.from(new Set(cells.flatMap((c) => c.lightsGroups)));
    const dbGroups = await Promise.all(
      groupIds.map(async (id) => ({
        id,
        group: await lightsService.getSingleLightsGroup(id),
      })),
    );
    const missingGroupIds = dbGroups.filter(({ group }) => group == null).map(({ id }) => id);
    if (missingGroupIds.length > 0) {
      return `LightsGroups with IDs ${missingGroupIds.join(',')} do not exist.`;
    }

    const stepsWithoutLength = cells
      .map((c) => c.step)
      .filter((s) => s >= params.stepLengths.length);
    if (stepsWithoutLength.length > 0) {
      return `Steps ${Array.from(new Set(stepsWithoutLength)).join(',')} have no step length.`;
    }

    const effectCells = new Set(
      params.effects.flatMap((e) => e.lightsGroups.map((g) => `${g}:${e.step}`)),
    );
    const conflicts = params.blackouts.flatMap((b) =>
      b.lightsGroups
        .filter((g) => effectCells.has(`${g}:${b.step}`))
        .map((g) => `group ${g} in step ${b.step}`),
    );
    if (conflicts.length > 0) {
      return `Lights groups cannot have both effects and a blackout: ${conflicts.join(', ')}.`;
    }

    // Effects of the same kind write to the same fixture properties, so only the last one shows
    const movementNames: string[] = LIGHTS_EFFECTS_MOVEMENT.map((e) => e.name);
    const kindCells = params.effects.flatMap((e) =>
      e.lightsGroups.map((g) => {
        const kind = movementNames.includes(e.type) ? 'movement' : 'color';
        return `group ${g} in step ${e.step} (${kind})`;
      }),
    );
    const duplicates = Array.from(new Set(kindCells.filter((c, i) => kindCells.indexOf(c) !== i)));
    if (duplicates.length > 0) {
      return `Lights groups can have at most one color and one movement effect per step: ${duplicates.join(', ')}.`;
    }

    return null;
  }

  public async getScenes(options?: GetLightsSceneOptions): Promise<LightsScene[]> {
    return this.repository.find({
      ...SCENE_RELATIONS,
      where: options?.favorite === undefined ? {} : { favorite: options.favorite },
    });
  }

  public async getSingleScene(id: number): Promise<LightsScene | null> {
    return this.repository.findOne({
      ...SCENE_RELATIONS,
      where: { id },
    });
  }

  public async createScene(params: CreateSceneParams): Promise<LightsScene> {
    const lightsScene = await getDataSource().transaction(async (manager) => {
      const sceneRepo = manager.getRepository(LightsScene);
      const scene: LightsScene = await sceneRepo.save({
        name: params.name,
        favorite: params.favorite,
        cycleTrigger: params.cycleTrigger,
        stepLengths: params.stepLengths,
      });

      await ScenesService.saveEffects(manager, scene.id, params);

      return scene;
    });

    const dbScene = await this.getSingleScene(lightsScene.id);
    if (!dbScene) throw new Error('Newly created scene does not exist in the database');
    return dbScene;
  }

  /**
   * Replace the name, favorite status, cycle and all effects of the given scene
   * @param id
   * @param params
   */
  public async updateScene(id: number, params: UpdateSceneParams): Promise<LightsScene> {
    await getDataSource().transaction(async (manager) => {
      await manager.getRepository(LightsScene).update(id, {
        name: params.name,
        favorite: params.favorite,
        cycleTrigger: params.cycleTrigger,
        stepLengths: params.stepLengths,
      });
      await manager.getRepository(LightsSceneEffect).delete({ sceneId: id });
      await ScenesService.saveEffects(manager, id, params);
    });

    const dbScene = await this.getSingleScene(id);
    if (!dbScene) throw new Error('Updated scene does not exist in the database');
    return dbScene;
  }

  public async deleteScene(id: number): Promise<void> {
    await this.repository.delete(id);
  }
}
