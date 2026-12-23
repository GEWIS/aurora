import { AuthUser } from '../auth/auth-user';
import { TransportChannel } from './transport-channels';

export type SubscriberType = 'audio' | 'screen' | 'lightsController';

export interface TransportSession {
  readonly id: string;
  readonly user: AuthUser;
  emit(channel: TransportChannel, event: string, ...args: unknown[]): void;
  /** @param values 512 DMX channel values */
  emitDmx(values: number[]): void;
}

export type SessionListener = (session: TransportSession, channel: TransportChannel) => void;
export type MessageListener = (session: TransportSession, payload: any) => void | Promise<void>;

export default class TransportRouter {
  private static instance: TransportRouter;

  private readonly sessionsByChannel = new Map<TransportChannel, Set<TransportSession>>();

  private readonly subscribers = new Map<string, Map<TransportChannel, TransportSession>>();

  private readonly joinListeners: SessionListener[] = [];

  private readonly leaveListeners: SessionListener[] = [];

  private readonly messageListeners = new Map<TransportChannel, Map<string, MessageListener[]>>();

  public static getInstance(): TransportRouter {
    if (!this.instance) this.instance = new TransportRouter();
    return this.instance;
  }

  /**
   * Register a session on a channel, replacing any older session of its subscriber(s).
   */
  public join(session: TransportSession, channel: TransportChannel): void {
    let sessions = this.sessionsByChannel.get(channel);
    if (!sessions) {
      sessions = new Set();
      this.sessionsByChannel.set(channel, sessions);
    }
    if (sessions.has(session)) return;
    sessions.add(session);

    this.subscriberEntries(session.user).forEach(([type, id]) => {
      const key = this.subscriberKey(type, id);
      let channels = this.subscribers.get(key);
      if (!channels) {
        channels = new Map();
        this.subscribers.set(key, channels);
      }
      channels.set(channel, session);
    });

    this.joinListeners.forEach((listener) => listener(session, channel));
  }

  /**
   * Remove a session from a channel. Subscriber mappings are only cleared when this session is
   * still the registered one, so a replaced session cannot unregister its successor.
   */
  public leave(session: TransportSession, channel: TransportChannel): void {
    const sessions = this.sessionsByChannel.get(channel);
    if (!sessions?.has(session)) return;
    sessions.delete(session);
    if (sessions.size === 0) this.sessionsByChannel.delete(channel);

    this.subscriberEntries(session.user).forEach(([type, id]) => {
      const key = this.subscriberKey(type, id);
      const channels = this.subscribers.get(key);
      if (!channels) return;
      if (channels.get(channel) === session) channels.delete(channel);
      if (channels.size === 0) this.subscribers.delete(key);
    });

    this.leaveListeners.forEach((listener) => listener(session, channel));
  }

  public onJoin(listener: SessionListener): void {
    this.joinListeners.push(listener);
  }

  public onLeave(listener: SessionListener): void {
    this.leaveListeners.push(listener);
  }

  public isConnected(type: SubscriberType, id: number): boolean {
    return (this.subscribers.get(this.subscriberKey(type, id))?.size ?? 0) > 0;
  }

  public emitTo(
    type: SubscriberType,
    id: number,
    channel: TransportChannel,
    event: string,
    ...args: unknown[]
  ): void {
    this.subscribers
      .get(this.subscriberKey(type, id))
      ?.get(channel)
      ?.emit(channel, event, ...args);
  }

  /** Send a DMX packet to the session connected on the lights channel of a controller. */
  public sendDmx(controllerId: number, values: number[]): void {
    this.subscribers
      .get(this.subscriberKey('lightsController', controllerId))
      ?.get(TransportChannel.LIGHTS)
      ?.emitDmx(values);
  }

  public broadcast(channel: TransportChannel, event: string, ...args: unknown[]): void {
    this.sessionsByChannel
      .get(channel)
      ?.forEach((session) => session.emit(channel, event, ...args));
  }

  public onMessage(channel: TransportChannel, event: string, listener: MessageListener): void {
    let listenersByEvent = this.messageListeners.get(channel);
    if (!listenersByEvent) {
      listenersByEvent = new Map();
      this.messageListeners.set(channel, listenersByEvent);
    }
    const listeners = listenersByEvent.get(event);
    if (listeners) {
      listeners.push(listener);
    } else {
      listenersByEvent.set(event, [listener]);
    }
  }

  /** Rejects when nothing listens for the event. */
  public async handleMessage(
    session: TransportSession,
    channel: TransportChannel,
    event: string,
    payload: unknown,
  ): Promise<void> {
    const listeners = this.messageListeners.get(channel)?.get(event);
    if (!listeners?.length) {
      throw new Error(`Unknown event "${event}" on channel "${channel}"`);
    }
    await Promise.all(listeners.map((listener) => listener(session, payload)));
  }

  private subscriberEntries(user: AuthUser): [SubscriberType, number][] {
    const entries: [SubscriberType, number][] = [];
    if (user.audioId != null) entries.push(['audio', user.audioId]);
    if (user.screenId != null) entries.push(['screen', user.screenId]);
    if (user.lightsControllerId != null) {
      entries.push(['lightsController', user.lightsControllerId]);
    }
    return entries;
  }

  private subscriberKey(type: SubscriberType, id: number): string {
    return `${type}:${id}`;
  }
}
