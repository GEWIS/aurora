import { decodeDmxFrame } from './protocol';
import type { Channel, ClientEventFrame, HelloFrame, PingFrame } from './protocol';

/** The return value is ignored, so asynchronous listeners have to handle their own errors. */
export type EventListener = (payload: any) => unknown;

export interface ChannelSocket {
  /**
   * Server events of this channel, plus the local events `connect` (channel
   * joined, also after a reconnect) and `disconnect`.
   */
  on(event: string, listener: EventListener): void;
  off(event: string, listener: EventListener): void;
  /**
   * Resolves once core acknowledged the event; rejects when refused, or when
   * the connection is down or lost.
   */
  request(event: string, payload?: unknown): Promise<void>;
}

type Timer = ReturnType<typeof setTimeout>;

const INITIAL_RECONNECT_DELAY_MS = 1000;
const MAX_RECONNECT_DELAY_MS = 5000;
const HEARTBEAT_INTERVAL_MS = 10000;
const PING_TIMEOUT_MS = 5000;
/** Browsers keep trying to reach an unresponsive host for minutes. */
const CONNECT_TIMEOUT_MS = 10000;

interface PendingRequest {
  resolve: () => void;
  reject: (error: Error) => void;
}

interface SocketHandlers {
  open: () => void;
  message: (event: MessageEvent) => void;
  close: () => void;
}

class ChannelSocketImpl implements ChannelSocket {
  private readonly listeners = new Map<string, EventListener[]>();

  constructor(
    private readonly owner: AuroraSocket,
    readonly channel: Channel,
  ) {}

  on(event: string, listener: EventListener): void {
    const listeners = this.listeners.get(event);
    if (listeners) {
      listeners.push(listener);
    } else {
      this.listeners.set(event, [listener]);
    }
  }

  off(event: string, listener: EventListener): void {
    const listeners = this.listeners.get(event);
    if (!listeners) return;
    const index = listeners.indexOf(listener);
    if (index >= 0) listeners.splice(index, 1);
  }

  request(event: string, payload?: unknown): Promise<void> {
    return this.owner.request(this, event, payload);
  }

  clearListeners(): void {
    this.listeners.clear();
  }

  /** Iterate over a copy so a listener may remove itself. */
  fire(event: string, payload?: unknown): void {
    const listeners = this.listeners.get(event);
    if (!listeners) return;
    listeners.slice().forEach((listener) => {
      try {
        listener(payload);
      } catch (e) {
        console.error(e);
      }
    });
  }
}

export class AuroraSocket {
  private readonly url?: string;

  private socket: WebSocket | null = null;

  private socketHandlers: SocketHandlers | null = null;

  private open = false;

  private active = false;

  /** Wanted channels, each with the object joined by the caller. */
  private readonly channels = new Map<Channel, ChannelSocketImpl>();

  /** Channels acknowledged on the current connection. */
  private readonly joined = new Set<Channel>();

  /** Hello frames in flight, with the channel socket objects they carried. */
  private readonly pendingHellos = new Map<string, Map<Channel, ChannelSocketImpl>>();

  private readonly pending = new Map<string, PendingRequest>();

  private nextIdValue = 0;

  private heartbeatTimer: Timer | null = null;

  private pingTimeout: Timer | null = null;

  private pingId: string | null = null;

  private connectTimer: Timer | null = null;

  private reconnectTimer: Timer | null = null;

  private reconnectDelay = INITIAL_RECONNECT_DELAY_MS;

  constructor(url?: string) {
    this.url = url;
  }

  join(channel: Channel): ChannelSocket {
    let channelSocket = this.channels.get(channel);
    if (!channelSocket) {
      channelSocket = new ChannelSocketImpl(this, channel);
      this.channels.set(channel, channelSocket);
    }
    if (this.open) this.sendHello();
    return channelSocket;
  }

  leave(channel: Channel): void {
    const channelSocket = this.channels.get(channel);
    if (!channelSocket) return;

    this.channels.delete(channel);
    this.joined.delete(channel);
    channelSocket.clearListeners();
    if (this.open) this.sendHello();
  }

  connect(): void {
    if (this.active) return;
    this.active = true;
    this.reconnectDelay = INITIAL_RECONNECT_DELAY_MS;
    this.openSocket();
  }

  close(): void {
    this.active = false;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    const ws = this.socket;
    if (ws) {
      this.detachSocket(ws);
      this.socket = null;
    }
    this.open = false;
    this.stopHeartbeat();
    this.pendingHellos.clear();
    this.joined.clear();
    this.rejectPending(new Error('Connection closed'));
    this.reconnectDelay = INITIAL_RECONNECT_DELAY_MS;

    if (ws) ws.close();
  }

  /** @internal Called by a channel socket to send a request on its channel. */
  request(channelSocket: ChannelSocketImpl, event: string, payload?: unknown): Promise<void> {
    const channel = channelSocket.channel;
    const ws = this.socket;
    if (
      !this.open ||
      ws === null ||
      this.channels.get(channel) !== channelSocket ||
      !this.joined.has(channel)
    ) {
      return Promise.reject(new Error(`Channel "${channel}" is not joined`));
    }

    const id = this.nextId();
    const frame: ClientEventFrame = { id, ch: channel, ev: event };
    const data = payload === undefined ? frame : { ...frame, payload };
    return new Promise<void>((resolve, reject) => {
      // Throws when the payload cannot be serialized, which rejects the promise
      ws.send(JSON.stringify(data));
      this.pending.set(id, { resolve, reject });
    });
  }

  private resolveUrl(): string {
    if (this.url !== undefined) return this.url;

    const { protocol, host } = globalThis.location;
    return `${protocol === 'https:' ? 'wss:' : 'ws:'}//${host}/api/ws`;
  }

  private openSocket(): void {
    const ws = new WebSocket(this.resolveUrl());
    ws.binaryType = 'arraybuffer';
    this.socket = ws;
    this.open = false;

    this.connectTimer = setTimeout(() => this.handleConnectionLost(ws, true), CONNECT_TIMEOUT_MS);

    const open = () => {
      if (this.socket !== ws) return;
      this.clearConnectTimer();
      this.open = true;
      this.joined.clear();
      this.sendHello();
      this.startHeartbeat(ws);
    };
    const message = (event: MessageEvent) => {
      if (this.socket !== ws) return;
      this.handleMessage(event.data);
    };
    const close = () => {
      if (this.socket !== ws) return;
      this.handleConnectionLost(ws);
    };

    this.socketHandlers = { open, message, close };
    ws.addEventListener('open', open);
    ws.addEventListener('message', message);
    ws.addEventListener('close', close);
  }

  private clearConnectTimer(): void {
    if (this.connectTimer === null) return;
    clearTimeout(this.connectTimer);
    this.connectTimer = null;
  }

  private detachSocket(ws: WebSocket): void {
    this.clearConnectTimer();
    const handlers = this.socketHandlers;
    if (!handlers) return;
    ws.removeEventListener('open', handlers.open);
    ws.removeEventListener('message', handlers.message);
    ws.removeEventListener('close', handlers.close);
    this.socketHandlers = null;
  }

  private handleConnectionLost(ws: WebSocket, closeSocket = false): void {
    if (this.socket !== ws) return;

    this.detachSocket(ws);
    if (closeSocket) ws.close();
    this.socket = null;
    this.open = false;
    this.stopHeartbeat();
    this.pendingHellos.clear();
    this.rejectPending(new Error('Connection lost'));

    const joined = Array.from(this.joined);
    this.joined.clear();
    joined.forEach((channel) => this.channels.get(channel)?.fire('disconnect'));

    if (!this.active) return;
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (!this.active || this.socket !== null || this.reconnectTimer !== null) return;

    // +/-50% jitter keeps reconnecting clients from hitting the server in lockstep.
    const delay = this.reconnectDelay * (0.5 + Math.random());
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, MAX_RECONNECT_DELAY_MS);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.active && this.socket === null) this.openSocket();
    }, delay);
  }

  private startHeartbeat(ws: WebSocket): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.socket !== ws || !this.open) return;

      const id = this.nextId();
      this.pingId = id;
      const frame: PingFrame = { id, ev: 'ping' };
      try {
        ws.send(JSON.stringify(frame));
      } catch {
        this.handleConnectionLost(ws);
        return;
      }

      this.pingTimeout = setTimeout(() => {
        this.pingTimeout = null;
        if (this.socket !== ws) return;
        this.dropDeadSocket(ws);
      }, PING_TIMEOUT_MS);
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.pingTimeout !== null) {
      clearTimeout(this.pingTimeout);
      this.pingTimeout = null;
    }
    this.pingId = null;
  }

  /** Detach and close a socket that stopped answering pings, then treat it as closed. */
  private dropDeadSocket(ws: WebSocket): void {
    this.handleConnectionLost(ws, true);
  }

  private sendHello(): void {
    if (!this.open || this.socket === null) return;

    const snapshot = new Map(this.channels);
    const id = this.nextId();
    const frame: HelloFrame = { id, ev: 'hello', channels: Array.from(snapshot.keys()) };
    this.pendingHellos.set(id, snapshot);
    this.socket.send(JSON.stringify(frame));
  }

  private nextId(): string {
    this.nextIdValue += 1;
    return String(this.nextIdValue);
  }

  private handleMessage(data: unknown): void {
    if (data instanceof ArrayBuffer) {
      const values = decodeDmxFrame(data);
      if (values) this.channels.get('lights')?.fire('dmx_packet', values);
      return;
    }
    if (typeof data !== 'string') return;

    let frame: unknown;
    try {
      frame = JSON.parse(data);
    } catch {
      console.error('Invalid JSON frame from server:', data);
      return;
    }
    if (typeof frame !== 'object' || frame === null) {
      console.error('Invalid frame from server:', frame);
      return;
    }

    const message = frame as Record<string, unknown>;
    if (typeof message.id === 'string') {
      this.handleReply(message.id, message);
      return;
    }
    if (typeof message.ev === 'string') {
      this.channels.get(message.ch as Channel)?.fire(message.ev, message.payload);
    }
  }

  private handleReply(id: string, message: Record<string, unknown>): void {
    const ok = message.ok === true;

    if (id === this.pingId) {
      if (this.pingTimeout !== null) {
        clearTimeout(this.pingTimeout);
        this.pingTimeout = null;
      }
      this.pingId = null;
      return;
    }

    const hello = this.pendingHellos.get(id);
    if (hello) {
      this.pendingHellos.delete(id);
      if (!ok) {
        console.error(`Hello rejected: ${String(message.error ?? 'Unknown error')}`);
        return;
      }

      this.reconnectDelay = INITIAL_RECONNECT_DELAY_MS;
      for (const [channel, channelSocket] of hello) {
        if (!this.open) break;
        if (this.channels.get(channel) !== channelSocket) continue;
        if (this.joined.has(channel)) continue;
        this.joined.add(channel);
        channelSocket.fire('connect');
      }
      return;
    }

    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    if (ok) {
      pending.resolve();
    } else {
      const reason = typeof message.error === 'string' ? message.error : 'Request failed';
      pending.reject(new Error(reason));
    }
  }

  private rejectPending(error: Error): void {
    const pending = Array.from(this.pending.values());
    this.pending.clear();
    pending.forEach(({ reject }) => reject(error));
  }
}
