import { AuthUser } from '../auth/auth-user';
import { BackofficeSyncEmitter } from '../events/backoffice-sync-emitter';
import { TransportChannel, TransportRouter } from '../transport';

interface StatusUpdate {
  uptimeSeconds: number;
  systemTimestamp: number;
  latencyMilliseconds: number;
}

export default class EntityStatusManager {
  constructor(
    router: TransportRouter,
    private backofficeEmitter: BackofficeSyncEmitter,
  ) {
    router.onMessage(TransportChannel.BASE, 'status:update', (session, payload) =>
      this.updateStatus(session.user, payload),
    );
  }

  /**
   * Forward status update to backoffice
   * @param user
   * @param status
   * @private
   */
  private async updateStatus(user: AuthUser, update: StatusUpdate) {
    const status = {
      coreTimestamp: Date.now(),
      ...update,
    };

    if (user.audioId) {
      this.backofficeEmitter.emit('status:updated', {
        type: 'audio',
        id: user.audioId,
        status,
      });
    }
    if (user.screenId) {
      this.backofficeEmitter.emit('status:updated', {
        type: 'screen',
        id: user.screenId,
        status,
      });
    }
    if (user.lightsControllerId) {
      this.backofficeEmitter.emit('status:updated', {
        type: 'lights_controller',
        id: user.lightsControllerId,
        status,
      });
    }
  }
}
