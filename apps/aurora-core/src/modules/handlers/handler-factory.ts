import BaseLightsHandler from '../lights/base-lights-handler';
import { MusicEmitter } from '../events';
import { RandomEffectsHandler } from './lights';
import SetEffectsHandler from './lights/set-effects-handler';
import DevelopEffectsHandler from './lights/develop-effects-handler';
import { ScenesHandler } from './lights/scenes-handler';
import EffectSequenceHandler from './lights/effect-sequence-handler';
import TimeTrailRaceLightsHandler from './lights/time-trail-race-lights-handler';
import { FeatureFlagManager } from '../server-settings';
import BaseHandler from '../root/base-handler';
import BaseAudioHandler from '../root/base-audio-handler';
import SimpleAudioHandler from './audio/simple-audio-handler';
import BaseScreenHandler from '../root/base-screen-handler';
import { TransportRouter } from '../transport';
import {
  CenturionScreenHandler,
  CurrentlyPlayingTrackHandler,
  CarouselPosterHandler,
  RoomResponsibleLegacyHandler,
  StageEffectsHandler,
  StaticPosterHandler,
  TimeTrailRaceScreenHandler,
  InfoScreenHandler,
} from './screen';

/**
 * Object to create the set of all handlers belonging to each listener
 */
export default class HandlerFactory {
  private ffm: FeatureFlagManager;

  constructor(
    private router: TransportRouter,
    private musicEmitter: MusicEmitter,
  ) {
    this.ffm = FeatureFlagManager.getInstance();
  }

  /**
   * Creates the handler if the handler is enabled
   * @param Handler
   * @param creator
   * @private
   */
  private createHandler<T extends BaseHandler<any>>(
    Handler: new (...args: any[]) => T,
    creator: () => T,
  ): T | null {
    if (!this.ffm.handlerIsEnabled(Handler)) return null;
    return creator();
  }

  public createAudioHandlers(): BaseAudioHandler[] {
    const audioHandlers: (BaseAudioHandler | null)[] = [
      this.createHandler(
        SimpleAudioHandler,
        () => new SimpleAudioHandler(this.router, this.musicEmitter),
      ),
    ];
    return audioHandlers.filter((h) => h != null);
  }

  public createLightHandlers(): BaseLightsHandler[] {
    // Create all light handlers
    const lightsHandlers: (BaseLightsHandler | null)[] = [
      this.createHandler(RandomEffectsHandler, () => new RandomEffectsHandler()),
      this.createHandler(SetEffectsHandler, () => new SetEffectsHandler()),
      this.createHandler(DevelopEffectsHandler, () => new DevelopEffectsHandler()),
      this.createHandler(ScenesHandler, () => new ScenesHandler()),
      this.createHandler(EffectSequenceHandler, () => new EffectSequenceHandler(this.musicEmitter)),
      this.createHandler(TimeTrailRaceLightsHandler, () => new TimeTrailRaceLightsHandler()),
    ];
    return lightsHandlers.filter((h) => h != null);
  }

  public createScreenHandlers(): BaseScreenHandler[] {
    const screenHandlers: (BaseScreenHandler | null)[] = [
      this.createHandler(
        CurrentlyPlayingTrackHandler,
        () => new CurrentlyPlayingTrackHandler(this.router),
      ),
      this.createHandler(CenturionScreenHandler, () => new CenturionScreenHandler(this.router)),
      this.createHandler(CarouselPosterHandler, () => new CarouselPosterHandler(this.router)),
      this.createHandler(StageEffectsHandler, () => new StageEffectsHandler(this.router)),
      this.createHandler(StaticPosterHandler, () => new StaticPosterHandler(this.router)),
      this.createHandler(
        TimeTrailRaceScreenHandler,
        () => new TimeTrailRaceScreenHandler(this.router),
      ),
      this.createHandler(
        RoomResponsibleLegacyHandler,
        () => new RoomResponsibleLegacyHandler(this.router),
      ),
      this.createHandler(InfoScreenHandler, () => new InfoScreenHandler(this.router)),
    ];
    return screenHandlers.filter((h) => h != null);
  }
}
