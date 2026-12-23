import { Namespace } from 'socket.io';
import BaseScreenHandler from '../../root/base-screen-handler';
import { EmitterStore } from '../../events';
import { RgbColor } from '../../lights/color-definitions';
import MixTape from '../../lights/mix-tape';
import { FeatureEnabled } from '../../server-settings';

@FeatureEnabled('Centurion')
export default class CenturionScreenHandler extends BaseScreenHandler {
  constructor(socket: Namespace, emitterStore: EmitterStore) {
    super(socket, emitterStore);
    this.forwardEvent(emitterStore.musicEmitter, 'beat');
    this.forwardEvent(emitterStore.musicEmitter, 'change_track');
  }

  changeColors(colors: RgbColor[]): void {
    this.sendEvent('change_colors', colors);
  }

  horn(strobeTime: number, counter: number): void {
    this.sendEvent('horn', { strobeTime, counter });
  }

  hornCount(counter: number | null): void {
    this.sendEvent('horn_count', counter);
  }

  loaded({ name, artist, coverUrl }: MixTape): void {
    this.sendEvent('loaded', { name, artist, coverUrl });
  }

  start(): void {
    this.sendEvent('start');
  }

  stop(): void {
    this.sendEvent('stop');
  }
}
