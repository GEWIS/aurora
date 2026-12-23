import { Namespace } from 'socket.io';
import BaseScreenHandler from '../../root/base-screen-handler';
import { EmitterStore } from '../../events';

export default class CurrentlyPlayingTrackHandler extends BaseScreenHandler {
  constructor(socket: Namespace, emitterStore: EmitterStore) {
    super(socket, emitterStore);
    this.forwardEvent(emitterStore.musicEmitter, 'beat');
    this.forwardEvent(emitterStore.musicEmitter, 'change_track');
  }
}
