import BaseLightsHandler from '../../lights/base-lights-handler';
import { MusicEmitter } from '../../events';
import { LightsGroup } from '../../lights/entities';
import SetEffectsHandler from './set-effects-handler';
import RandomEffectsHandler from './random-effects-handler';
import { StaticColor } from '../../lights/effects/color';
import { RgbColor } from '../../lights/color-definitions';

export default class TimeTrailRaceLightsHandler extends BaseLightsHandler {
  private setEffectsHandler: SetEffectsHandler;

  private randomEffectsHandler: RandomEffectsHandler;

  constructor(musicEmitter: MusicEmitter) {
    super();
    // These handlers receive beats by themselves
    this.setEffectsHandler = new SetEffectsHandler(musicEmitter);
    this.randomEffectsHandler = new RandomEffectsHandler(musicEmitter);
  }

  /**
   * Party mode, handled by RandomEffectsHandler
   */
  setLightsToParty() {
    this.setEffectsHandler.entities.forEach((e) => {
      this.setEffectsHandler.removeEntity(e);
    });

    this.entities.forEach((e) => {
      this.randomEffectsHandler.registerEntity(e);
    });
  }

  /**
   * Set all lights to white and disable any moving heads
   */
  setLightsToWhite() {
    this.randomEffectsHandler.entities.forEach((e) => {
      this.randomEffectsHandler.removeEntity(e);
    });

    this.entities.forEach((e) => {
      this.setEffectsHandler.registerEntity(e);
    });

    const effect = StaticColor.build({ color: RgbColor.WHITE });
    this.entities.forEach((e) => {
      if (e.movingHeadWheels.length > 0 || e.movingHeadRgbs.length > 0) return;
      this.setEffectsHandler.setColorEffect(e, [effect]);
    });
  }

  tick(): LightsGroup[] {
    this.setEffectsHandler.tick();
    this.randomEffectsHandler.tick();
    return this.entities;
  }
}
