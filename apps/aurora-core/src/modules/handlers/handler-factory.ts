import BaseLightsHandler from '../lights/base-lights-handler';
import { Server } from 'socket.io';
import { EmitterStore } from '../events';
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
import { SocketioNamespaces } from '../../socketio-namespaces';
import BaseScreenHandler from '../root/base-screen-handler';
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
    private io: Server,
    private emitterStore: EmitterStore,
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
        () =>
          new SimpleAudioHandler(
            this.io.of(SocketioNamespaces.AUDIO),
            this.emitterStore.musicEmitter,
          ),
      ),
    ];
    return audioHandlers.filter((h) => h != null);
  }

  public createLightHandlers(): BaseLightsHandler[] {
    const { musicEmitter, backofficeSyncEmitter } = this.emitterStore;
    // Create all light handlers
    const lightsHandlers: (BaseLightsHandler | null)[] = [
      this.createHandler(RandomEffectsHandler, () => new RandomEffectsHandler(musicEmitter)),
      this.createHandler(SetEffectsHandler, () => new SetEffectsHandler(musicEmitter)),
      this.createHandler(DevelopEffectsHandler, () => new DevelopEffectsHandler(musicEmitter)),
      this.createHandler(ScenesHandler, () => new ScenesHandler(musicEmitter)),
      this.createHandler(
        EffectSequenceHandler,
        () => new EffectSequenceHandler(musicEmitter, backofficeSyncEmitter),
      ),
      this.createHandler(
        TimeTrailRaceLightsHandler,
        () => new TimeTrailRaceLightsHandler(musicEmitter),
      ),
    ];
    return lightsHandlers.filter((h) => h != null);
  }

  public createScreenHandlers(): BaseScreenHandler[] {
    const socket = this.io.of(SocketioNamespaces.SCREEN);
    const screenHandlers: (BaseScreenHandler | null)[] = [
      this.createHandler(
        CurrentlyPlayingTrackHandler,
        () => new CurrentlyPlayingTrackHandler(socket, this.emitterStore),
      ),
      this.createHandler(
        CenturionScreenHandler,
        () => new CenturionScreenHandler(socket, this.emitterStore),
      ),
      this.createHandler(
        CarouselPosterHandler,
        () => new CarouselPosterHandler(socket, this.emitterStore),
      ),
      this.createHandler(
        StageEffectsHandler,
        () => new StageEffectsHandler(socket, this.emitterStore),
      ),
      this.createHandler(
        StaticPosterHandler,
        () => new StaticPosterHandler(socket, this.emitterStore),
      ),
      this.createHandler(
        TimeTrailRaceScreenHandler,
        () => new TimeTrailRaceScreenHandler(socket, this.emitterStore),
      ),
      this.createHandler(
        RoomResponsibleLegacyHandler,
        () => new RoomResponsibleLegacyHandler(socket, this.emitterStore),
      ),
      this.createHandler(InfoScreenHandler, () => new InfoScreenHandler(socket, this.emitterStore)),
    ];
    return screenHandlers.filter((h) => h != null);
  }
}
