import { Namespace } from 'socket.io';
import BaseScreenHandler from '../../../root/base-screen-handler';
import { EmitterStore } from '../../../events';
import { FeatureEnabled } from '../../../server-settings';
import { PosterResponse } from './local/poster-service';

const UPDATE_POSTER_EVENT_NAME = 'update_static_poster';
const DEFAULT_CLOCK_VISIBLE = true;

export interface StaticPosterHandlerState {
  activePoster: PosterResponse | null;
  clockVisible: boolean;
}

@FeatureEnabled('Poster')
export default class StaticPosterHandler extends BaseScreenHandler {
  private activePoster: PosterResponse | null;

  private clockVisible = DEFAULT_CLOCK_VISIBLE;

  constructor(socket: Namespace, emitterStore: EmitterStore) {
    super(socket, emitterStore);
    this.forwardEvent(emitterStore.musicEmitter, 'change_track');
  }

  getState(): StaticPosterHandlerState {
    return {
      activePoster: this.activePoster,
      clockVisible: this.clockVisible,
    };
  }

  /**
   * Change the currently active poster
   * @param poster
   */
  setActivePoster(poster: PosterResponse): void {
    this.activePoster = poster;
    this.sendEvent(UPDATE_POSTER_EVENT_NAME, this.getState());
  }

  /**
   * Remove the currently active poster (set it to nothing)
   */
  removeActivePoster(): void {
    this.activePoster = null;
    this.sendEvent(UPDATE_POSTER_EVENT_NAME, this.getState());
  }

  /**
   * Change the visibility of the clock on-screen
   * @param visible
   */
  setClockVisibility(visible: boolean): void {
    this.clockVisible = visible;
    this.sendEvent(UPDATE_POSTER_EVENT_NAME, this.getState());
  }

  reset() {
    super.reset();
    this.clockVisible = DEFAULT_CLOCK_VISIBLE;
    this.removeActivePoster();
  }
}
