import BaseHandler from './base-handler';
import Screen from './entities/screen';
import { TrackChangeEvent } from '../events/music-emitter-events';
import { ShowOrdersEvent } from '../events/order-emitter';
import { FeatureEnabled } from '../server-settings';
import { TransportChannel, TransportRouter } from '../transport';

export default abstract class BaseScreenHandler extends BaseHandler<Screen> {
  constructor(private router: TransportRouter) {
    super();
  }

  abstract changeTrack(event: TrackChangeEvent[]): void;

  @FeatureEnabled('Orders')
  public showOrders(event: ShowOrdersEvent): void {
    this.sendEvent('orders', event);
  }

  /**
   * Send an event with the given name and given arguments to the given screen
   * @param screen
   * @param eventName
   * @param args
   * @protected
   */
  protected sendEventToScreen(screen: Screen, eventName: string, ...args: unknown[]) {
    this.router.emitTo('screen', screen.id, TransportChannel.SCREEN, eventName, args);
  }

  /**
   * Send an event with the given name and given arguments to all screens
   * using this handler
   * @param eventName
   * @param args
   * @protected
   */
  protected sendEvent(eventName: string, ...args: unknown[]) {
    this.entities.forEach((screen) => {
      this.sendEventToScreen(screen, eventName, ...args);
    });
  }
}
