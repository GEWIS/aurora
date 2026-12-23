import { Namespace } from 'socket.io';
import { EventParams } from 'socket.io/dist/typed-events';
import BaseHandler from './base-handler';
import Screen from './entities/screen';
import { BaseEventEmitter } from '../events/base-event-emitter';
import EmitterStore from '../events/emitter-store';
import { ShowOrdersEvent } from '../events/order-emitter';
import { SocketioNamespaces } from '../../socketio-namespaces';
import { FeatureEnabled } from '../server-settings';

export default abstract class BaseScreenHandler extends BaseHandler<Screen> {
  constructor(
    private socket: Namespace,
    emitterStore: EmitterStore,
  ) {
    super();
    emitterStore.orderEmitter.on('orders', this.showOrders.bind(this));
  }

  @FeatureEnabled('Orders')
  public showOrders(event: ShowOrdersEvent): void {
    this.sendEvent('orders', event);
  }

  /**
   * Forward every event with the given name from the given emitter to all screens
   * using this handler
   * @param emitter
   * @param eventName
   * @protected
   */
  protected forwardEvent(emitter: BaseEventEmitter, eventName: string) {
    emitter.on(eventName, (event: unknown) => this.sendEvent(eventName, event));
  }

  /**
   * Send an event with the given name and given arguments to the given screen
   * @param screen
   * @param eventName
   * @param args
   * @protected
   */
  protected sendEventToScreen(screen: Screen, eventName: string, ...args: EventParams<any, any>) {
    const socketId = screen.getSocketId(this.socket.name as SocketioNamespaces);
    this.socket.sockets.get(socketId || '')?.emit(eventName, args);
  }

  /**
   * Send an event with the given name and given arguments to all screens
   * using this handler
   * @param eventName
   * @param args
   * @protected
   */
  protected sendEvent(eventName: string, ...args: EventParams<any, any>) {
    this.entities.forEach((screen) => {
      this.sendEventToScreen(screen, eventName, ...args);
    });
  }
}
