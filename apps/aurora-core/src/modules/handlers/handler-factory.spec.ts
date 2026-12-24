import { afterEach, beforeEach, describe, expect, it, Mock, vi } from 'vitest';
import { Server } from 'socket.io';
import { EmitterStore } from '../events';
import { LightsGroup } from '../lights/entities';
import { StaticColor } from '../lights/effects/color';
import { RgbColor } from '../lights/color-definitions';
import { Screen } from '../root/entities';
import { FeatureFlagManager, ServerSettingsStore } from '../server-settings';
import { SocketioNamespaces } from '../../socketio-namespaces';
import HandlerFactory from './handler-factory';
import SetEffectsHandler from './lights/set-effects-handler';
import TimeTrailRaceLightsHandler from './lights/time-trail-race-lights-handler';

vi.mock('../../database', () => ({
  getDataSource: () => ({ getRepository: () => ({}) }),
}));

const BEAT = { beat: { start: 0, duration: 0.5, confidence: 0.5 } };
const TRACK = [{ title: 'Song', artists: ['Artist'] }];
const ORDERS = { orders: [{ number: 1, startTime: new Date(0), timeoutSeconds: 60 }] };

describe('HandlerFactory', () => {
  let emitterStore: EmitterStore;
  let sockets: Map<string, { emit: Mock }>;
  let factory: HandlerFactory;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(FeatureFlagManager.getInstance(), 'handlerIsEnabled').mockReturnValue(true);
    vi.spyOn(FeatureFlagManager.getInstance(), 'flagIsEnabled').mockReturnValue(true);
    vi.spyOn(ServerSettingsStore.getInstance(), 'throwIfNotInitialized').mockReturnValue();

    emitterStore = new EmitterStore();
    sockets = new Map();
    const io = { of: (name: string) => ({ name, sockets }) } as unknown as Server;
    factory = new HandlerFactory(io, emitterStore);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('screen handlers', () => {
    /** Connect one screen to every handler, using the name of the handler as its socket ID */
    beforeEach(() => {
      factory.createScreenHandlers().forEach((handler, i) => {
        const socketId = handler.constructor.name;
        const screen = Object.assign(new Screen(), {
          id: i + 1,
          socketIds: { [SocketioNamespaces.SCREEN]: socketId },
        });
        vi.spyOn(screen, 'save').mockResolvedValue(screen);
        sockets.set(socketId, { emit: vi.fn() });
        handler.registerEntity(screen);
      });
    });

    /** Get everything the screens received, per handler */
    function received() {
      return Object.fromEntries(
        [...sockets].map(([name, { emit }]) => [name, emit.mock.calls] as const),
      );
    }

    it('should send beats once to the screens that respond to them', () => {
      emitterStore.musicEmitter.emitAudio('beat', BEAT);

      const call = ['beat', [BEAT]];
      expect(received()).toEqual({
        CurrentlyPlayingTrackHandler: [call],
        CenturionScreenHandler: [call],
        CarouselPosterHandler: [],
        StageEffectsHandler: [call],
        StaticPosterHandler: [],
        TimeTrailRaceScreenHandler: [],
        RoomResponsibleLegacyHandler: [],
        InfoScreenHandler: [],
      });
    });

    it('should send track changes once to the screens that show them', () => {
      emitterStore.musicEmitter.emitAudio('change_track', TRACK);

      const call = ['change_track', [TRACK]];
      expect(received()).toEqual({
        CurrentlyPlayingTrackHandler: [call],
        CenturionScreenHandler: [call],
        CarouselPosterHandler: [call],
        StageEffectsHandler: [call],
        StaticPosterHandler: [call],
        TimeTrailRaceScreenHandler: [],
        RoomResponsibleLegacyHandler: [],
        InfoScreenHandler: [call],
      });
    });

    it('should send orders once to all screens', () => {
      emitterStore.orderEmitter.showOrders(ORDERS);

      expect(sockets.size).toBe(8);
      sockets.forEach(({ emit }) => {
        expect(emit.mock.calls).toEqual([['orders', [ORDERS]]]);
      });
    });
  });

  describe('lights handlers', () => {
    let group: LightsGroup;

    beforeEach(() => {
      group = Object.assign(new LightsGroup(), {
        id: 1,
        pars: [],
        movingHeadRgbs: [],
        movingHeadWheels: [],
      });
      vi.spyOn(group, 'save').mockResolvedValue(group);
    });

    it('should pass a beat once to the active effects', () => {
      const handler = factory.createLightHandlers().find((h) => h instanceof SetEffectsHandler)!;
      const effect = new StaticColor(group, { color: RgbColor.RED });
      const beat = vi.spyOn(effect, 'beat');
      handler.registerEntity(group);
      handler.setColorEffect(group, [() => effect]);

      emitterStore.musicEmitter.emitAudio('beat', BEAT);

      expect(beat.mock.calls).toEqual([[BEAT]]);
    });

    it('should pass a beat once to the effects of the time trail race', () => {
      const handler = factory
        .createLightHandlers()
        .find((h) => h instanceof TimeTrailRaceLightsHandler)!;
      const beat = vi.spyOn(StaticColor.prototype, 'beat');
      handler.registerEntity(group);
      handler.setLightsToWhite();
      beat.mockClear();

      emitterStore.musicEmitter.emitAudio('beat', BEAT);

      expect(beat.mock.calls).toEqual([[BEAT]]);
    });
  });
});
