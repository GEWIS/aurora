import { LightsScene, LightsSceneCycleTrigger } from '../../lights/entities/scenes';
import EffectsHandler from './effects-handler';
import { LIGHTS_EFFECTS_COLOR } from '../../lights/effects/color';
import { databaseEffectToObject } from './database-effects-helper';
import { LIGHTS_EFFECTS_MOVEMENT } from '../../lights/effects/movement';
import { LightsGroup } from '../../lights/entities';
import { BeatEvent } from '../../events/music-emitter-events';

const COLOR_EFFECT_NAMES: string[] = LIGHTS_EFFECTS_COLOR.map((e) => e.name);
const MOVEMENT_EFFECT_NAMES: string[] = LIGHTS_EFFECTS_MOVEMENT.map((e) => e.name);

export class ScenesHandler extends EffectsHandler {
  /**
   * Scene that is currently active, if any. Lights groups that are registered
   * to this handler while a scene is active immediately get the scene's effects
   */
  private activeScene: LightsScene | null = null;

  /**
   * Index of the active scene's current step in its stepLengths
   */
  private stepIndex = 0;

  private stepStartedAt = 0;

  private beatsInStep = 0;

  tick(): LightsGroup[] {
    const scene = this.activeScene;
    if (
      scene?.cycleTrigger === LightsSceneCycleTrigger.TIME &&
      Date.now() - this.stepStartedAt >= scene.stepLengths[this.stepIndex] * 1000
    ) {
      this.nextStep(scene);
    }
    return super.tick();
  }

  beat(event: BeatEvent): void {
    const scene = this.activeScene;
    if (scene?.cycleTrigger === LightsSceneCycleTrigger.BEATS) {
      this.beatsInStep += 1;
      if (this.beatsInStep >= scene.stepLengths[this.stepIndex]) this.nextStep(scene);
    }
    // Step first, so the new effects also receive the beat that triggered them
    super.beat(event);
  }

  getActiveSceneId(): number | null {
    return this.activeScene?.id ?? null;
  }

  public registerEntity(entity: LightsGroup) {
    super.registerEntity(entity);
    if (!this.activeScene) return;

    const group = this.entities.find((e) => e.id === entity.id);
    if (group) this.applySceneToGroup(this.activeScene, group);
  }

  applyScene(scene: LightsScene): void {
    this.clearScene();
    this.activeScene = scene;
    this.stepIndex = 0;
    this.stepStartedAt = Date.now();
    this.beatsInStep = 0;

    this.entities.forEach((group) => this.applySceneToGroup(scene, group));
  }

  clearScene() {
    this.activeScene = null;
    this.entities.forEach((e) => {
      this.clearEffect(e);
    });
  }

  /**
   * Move the scene to its next step. Effects of a kind (color or movement) that are the same
   * in both steps keep their effect objects, so their progression is not reset. For example,
   * a movement continues while only the colors change.
   */
  private nextStep(scene: LightsScene): void {
    const previousIndex = this.stepIndex;
    this.stepIndex = (this.stepIndex + 1) % scene.stepLengths.length;
    this.stepStartedAt = Date.now();
    this.beatsInStep = 0;

    this.entities.forEach((group) => {
      const previousStep = ScenesHandler.getGroupStep(scene, group, previousIndex);
      const step = ScenesHandler.getGroupStep(scene, group, this.stepIndex);
      if (step === previousStep) return;
      const colorChanged =
        ScenesHandler.getEffectsKey(scene, group, step, COLOR_EFFECT_NAMES) !==
        ScenesHandler.getEffectsKey(scene, group, previousStep, COLOR_EFFECT_NAMES);
      const movementChanged =
        ScenesHandler.getEffectsKey(scene, group, step, MOVEMENT_EFFECT_NAMES) !==
        ScenesHandler.getEffectsKey(scene, group, previousStep, MOVEMENT_EFFECT_NAMES);
      // Not clearEffect(), which looks the group up by ID and would hit another copy of it
      if (colorChanged) this.destroyEffect(this.groupColorEffects.get(group));
      if (movementChanged) this.destroyEffect(this.groupMovementEffects.get(group));
      this.applySceneToGroup(scene, group, colorChanged, movementChanged);
    });
  }

  /**
   * Get a key that is equal for two steps if and only if the given group has the same
   * effects with the given names in both
   */
  private static getEffectsKey(
    scene: LightsScene,
    group: LightsGroup,
    step: number | undefined,
    effectNames: string[],
  ): string {
    return scene.effects
      .filter(
        (e) =>
          e.group.id === group.id &&
          e.step === step &&
          e.effectName !== null &&
          effectNames.includes(e.effectName),
      )
      .map((e) => `${e.effectName}\0${e.effectProps}`)
      .sort()
      .join('\n');
  }

  /**
   * Get the step whose effects the given group shows during the given scene step: the
   * last step up to and including it in which the group has effects, wrapping around
   */
  private static getGroupStep(
    scene: LightsScene,
    group: LightsGroup,
    stepIndex: number,
  ): number | undefined {
    const steps = scene.effects.filter((e) => e.group.id === group.id).map((e) => e.step);
    if (steps.length === 0) return undefined;
    const reached = steps.filter((s) => s <= stepIndex);
    return Math.max(...(reached.length > 0 ? reached : steps));
  }

  /**
   * Create and assign the effects of the given group's current step in the given scene,
   * or none at all if the group is turned off during that step
   * @param scene
   * @param group Group object registered to this handler. Duplicate group copies
   * behave as different objects in the effect maps.
   * @param applyColor Whether to replace the group's color effects
   * @param applyMovement Whether to replace the group's movement effects
   */
  private applySceneToGroup(
    scene: LightsScene,
    group: LightsGroup,
    applyColor = true,
    applyMovement = true,
  ): void {
    const step = ScenesHandler.getGroupStep(scene, group, this.stepIndex);
    if (step === undefined) return;

    const effects = scene.effects.flatMap(({ group: g, step: s, effectName, effectProps }) =>
      g.id === group.id && s === step && effectName !== null && effectProps !== null
        ? [{ effectName, effectProps }]
        : [],
    );
    if (effects.length === 0) {
      // Without color and movement effects, tick() blacks the group out
      this.groupColorEffects.set(group, null);
      this.groupMovementEffects.set(group, null);
      return;
    }

    if (applyColor) {
      this.groupColorEffects.set(
        group,
        effects
          .filter(({ effectName }) => COLOR_EFFECT_NAMES.includes(effectName))
          .map(({ effectName, effectProps }) =>
            databaseEffectToObject(group, effectName, effectProps),
          ),
      );
    }
    if (applyMovement) {
      this.groupMovementEffects.set(
        group,
        effects
          .filter(({ effectName }) => MOVEMENT_EFFECT_NAMES.includes(effectName))
          .map(({ effectName, effectProps }) =>
            databaseEffectToObject(group, effectName, effectProps),
          ),
      );
    }
  }
}
