import { Namespace } from 'socket.io';
import BaseScreenHandler from '../../root/base-screen-handler';
import { EmitterStore } from '../../events';

export default class StageEffectsHandler extends BaseScreenHandler {
  constructor(socket: Namespace, emitterStore: EmitterStore) {
    super(socket, emitterStore);
    this.forwardEvent(emitterStore.musicEmitter, 'beat');
    this.forwardEvent(emitterStore.musicEmitter, 'change_track');
  }
}
