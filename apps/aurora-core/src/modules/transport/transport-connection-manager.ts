import HandlerManager from '../root/handler-manager';
import { Audio, Screen } from '../root/entities';
import logger from '../../logger';
import { BackofficeSyncEmitter } from '../events/backoffice-sync-emitter';
import EntityStatusManager from '../root/status-manager';
import TransportRouter, { TransportSession } from './transport-router';
import { TransportChannel } from './transport-channels';

export default class TransportConnectionManager {
  constructor(
    private router: TransportRouter,
    private handlerManager: HandlerManager,
    private backofficeEmitter: BackofficeSyncEmitter,
  ) {
    new EntityStatusManager(router, backofficeEmitter);
    router.onJoin((session, channel) => this.handleJoin(session, channel));
    router.onLeave((session, channel) => this.handleLeave(session, channel));
  }

  private handleJoin(session: TransportSession, channel: TransportChannel): void {
    logger.info(
      `Connect (${channel}) by ${JSON.stringify(session.user)} with Session ID ${session.id}`,
    );
    this.emitBackofficeSync(session.user);
    if (channel === TransportChannel.BASE) this.emitHandlerSet(session);
  }

  private handleLeave(session: TransportSession, channel: TransportChannel): void {
    logger.info(
      `Disconnect (${channel}) by ${JSON.stringify(session.user)} with Session ID ${session.id}`,
    );
    this.emitBackofficeSync(session.user);
  }

  private emitBackofficeSync(user: TransportSession['user']): void {
    if (user.audioId) this.backofficeEmitter.emit('connect_audio');
    if (user.screenId) this.backofficeEmitter.emit('connect_screen');
    if (user.lightsControllerId) this.backofficeEmitter.emit('connect_lightsgroup');
  }

  private emitHandlerSet(session: TransportSession): void {
    const { audioId, screenId } = session.user;
    if (audioId != null) {
      this.handlerManager
        .getHandlers(Audio)
        .filter((handler) => handler.entities.some((entity) => entity.id === audioId))
        .forEach((handler) => {
          session.emit(TransportChannel.BASE, 'handler_set', handler.constructor.name);
        });
    }
    if (screenId != null) {
      this.handlerManager
        .getHandlers(Screen)
        .filter((handler) => handler.entities.some((entity) => entity.id === screenId))
        .forEach((handler) => {
          session.emit(TransportChannel.BASE, 'handler_set', handler.constructor.name);
        });
    }
  }
}
