import BaseScreenHandler from '../../../root/base-screen-handler';
import { Namespace } from 'socket.io';
import { FeatureEnabled } from '../../../server-settings';
import { EmitterStore } from '../../../events';
import BorrelModeManager from '../../../borrel-mode/borrel-mode-manager';
import PosterService from './local/poster-service';

@FeatureEnabled('Poster')
export default class CarouselPosterHandler extends BaseScreenHandler {
  public posterService: PosterService;

  constructor(socket: Namespace, emitterStore: EmitterStore) {
    super(socket, emitterStore);
    this.forwardEvent(emitterStore.musicEmitter, 'change_track');

    // Borrel posters enter or leave the rotation, so screens should reload right away
    BorrelModeManager.getInstance().onChange(() => this.forceUpdate());
    this.posterService = new PosterService();
  }

  forceUpdate(): void {
    this.sendEvent('update_posters');
  }
}
