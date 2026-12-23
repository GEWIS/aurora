import { Server as HttpServer, IncomingMessage, ServerResponse } from 'http';
import { Duplex } from 'stream';
import { NextFunction, Request, Response } from 'express';
import passport from 'passport';
import { v4 as uuidv4 } from 'uuid';
import { WebSocketServer, WebSocket, RawData } from 'ws';
import logger from './logger';
import { origins } from './http';
import { AuthUser, SessionMiddleware, apiKeyMiddleware } from './modules/auth';
import {
  TransportChannel,
  TransportRouter,
  TransportSession,
  canJoinChannel,
} from './modules/transport';

const HEARTBEAT_INTERVAL_MS = 10_000;
const MAX_PAYLOAD_BYTES = 64 * 1024;
const DMX_HEADER_CHANNEL = 3; // lights
const DMX_HEADER_EVENT = 1; // dmx_packet
const DMX_CHANNEL_COUNT = 512;
const DMX_FRAME_SIZE = 2 + DMX_CHANNEL_COUNT;
const UNKNOWN_EVENT_PREFIX = 'Unknown event "';
const WEBSOCKET_PATH = '/api/ws';
const SOCKET_IO_PATH_PREFIX = '/socket.io/';
const KNOWN_CHANNELS = new Set<string>(Object.values(TransportChannel));

type Middleware = (req: Request, res: Response, next: NextFunction) => unknown;

function isTransportChannel(value: unknown): value is TransportChannel {
  return typeof value === 'string' && KNOWN_CHANNELS.has(value);
}

function isAllowedOrigin(req: IncomingMessage): boolean {
  const originHeader = req.headers.origin;
  if (originHeader === undefined) return true;

  let origin: URL;
  try {
    origin = new URL(originHeader);
  } catch {
    return false;
  }

  if (origins?.includes(originHeader)) return true;

  const hostHeader = req.headers.host;
  if (!hostHeader) return false;

  try {
    return origin.hostname === new URL(`http://${hostHeader}`).hostname;
  } catch {
    return false;
  }
}

function sendUpgradeError(socket: Duplex, status: string): void {
  if (socket.destroyed) return;
  // The client may never close its side
  socket.once('finish', () => socket.destroy());
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

function runMiddleware(middleware: Middleware, req: Request, res: Response): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  middleware(req, res, (err?: unknown) => {
    if (err) reject(err);
    else resolve();
  });
  return promise;
}

function rawDataToString(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  return data.toString('utf8');
}

/**
 * Create the native WebSocket server for `/api/ws` and attach it to the HTTP server.
 * @param httpServer Express.JS HttpServer instance
 */
export default function createWebSocketServer(
  httpServer: HttpServer,
  router: TransportRouter,
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });
  const alive = new WeakMap<WebSocket, boolean>();

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname: string;
    try {
      pathname = new URL(req.url ?? '', 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname.startsWith(SOCKET_IO_PATH_PREFIX)) return;
    if (pathname !== WEBSOCKET_PATH) {
      socket.destroy();
      return;
    }

    let aborted = false;
    const onSocketError = (error: Error) => {
      aborted = true;
      logger.debug(error);
    };
    socket.on('error', onSocketError);

    const isAborted = () => aborted || socket.destroyed;
    if (isAborted()) return;

    // CORS does not apply to WebSockets, so any website could connect with the cookie of a visitor
    if (!isAllowedOrigin(req)) {
      logger.warn(
        `WebSocket refused: origin ${req.headers.origin} does not match host ${req.headers.host} and is not in CORS_ORIGINS.`,
      );
      sendUpgradeError(socket, '403 Forbidden');
      return;
    }

    void (async () => {
      try {
        const request = req as unknown as Request;
        const response = new ServerResponse(req) as unknown as Response;

        await runMiddleware(SessionMiddleware.getInstance().get(), request, response);
        if (isAborted()) return;
        await runMiddleware(passport.session(), request, response);
        if (isAborted()) return;
        await runMiddleware(apiKeyMiddleware, request, response);
        if (isAborted()) return;

        const user = request.user as AuthUser | undefined;
        if (!user) {
          sendUpgradeError(socket, '401 Unauthorized');
          return;
        }

        wss.handleUpgrade(req, socket, head, (ws) => {
          socket.off('error', onSocketError);
          wss.emit('connection', ws, req);
        });
      } catch (error) {
        logger.error(error);
        sendUpgradeError(socket, '500 Internal Server Error');
      }
    })();
  });

  wss.on('connection', (ws, req) => {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    ws.on('error', (error) => logger.error(error));

    const user = (req as unknown as Request).user as AuthUser;
    let joined = new Set<TransportChannel>();

    const session: TransportSession = {
      id: uuidv4(),
      user,
      emit: (channel, event, ...args) => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const message: { ch: TransportChannel; ev: string; payload?: unknown } = {
          ch: channel,
          ev: event,
        };
        if (args.length === 1) {
          message.payload = args[0];
        } else if (args.length > 1) {
          message.payload = args;
        }
        ws.send(JSON.stringify(message));
      },
      emitDmx: (values) => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const frame = new Uint8ClampedArray(DMX_FRAME_SIZE);
        frame[0] = DMX_HEADER_CHANNEL;
        frame[1] = DMX_HEADER_EVENT;
        for (let i = 0; i < DMX_CHANNEL_COUNT; i += 1) {
          frame[i + 2] = values[i] ?? 0;
        }
        ws.send(frame);
      },
    };

    ws.on('message', async (data: RawData, isBinary: boolean) => {
      if (isBinary) {
        ws.close(1003);
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawDataToString(data));
      } catch {
        ws.close(1007);
        return;
      }

      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        ws.close(1007);
        return;
      }

      const message = parsed as Record<string, unknown>;
      const id = typeof message.id === 'string' ? message.id : undefined;
      const reply = (ok: boolean, error?: string) => {
        if (id === undefined || ws.readyState !== WebSocket.OPEN) return;
        const response: { id: string; ok: boolean; error?: string } = { id, ok };
        if (!ok) response.error = error ?? 'Unknown error';
        ws.send(JSON.stringify(response));
      };

      const event = message.ev;
      if (event === 'hello') {
        const channels = message.channels;
        if (!Array.isArray(channels)) {
          reply(false, 'channels must be an array');
          return;
        }

        const next = new Set<TransportChannel>();
        for (const value of channels) {
          if (!isTransportChannel(value)) {
            reply(false, `Unknown channel: ${JSON.stringify(value)}`);
            return;
          }
          if (!canJoinChannel(user, value)) {
            reply(false, `Not allowed to join channel: ${value}`);
            return;
          }
          next.add(value);
        }

        const added = [...next].filter((channel) => !joined.has(channel));
        const removed = [...joined].filter((channel) => !next.has(channel));
        removed.forEach((channel) => router.leave(session, channel));
        joined = next;
        reply(true);
        added.forEach((channel) => router.join(session, channel));
        return;
      }

      if (event === 'ping') {
        reply(true);
        return;
      }

      if (typeof event !== 'string') {
        reply(false, 'Event name must be a string');
        return;
      }

      const channel = message.ch;
      if (!isTransportChannel(channel) || !joined.has(channel)) {
        reply(false, `Not joined to channel: ${JSON.stringify(channel)}`);
        return;
      }

      try {
        await router.handleMessage(session, channel, event, message.payload);
        reply(true);
      } catch (error) {
        if (!(error instanceof Error && error.message.startsWith(UNKNOWN_EVENT_PREFIX))) {
          logger.error(error);
        }
        reply(false, error instanceof Error ? error.message : String(error));
      }
    });

    ws.on('close', () => {
      for (const channel of joined) {
        router.leave(session, channel);
      }
      joined.clear();
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (alive.get(client) === false) {
        client.terminate();
        continue;
      }
      alive.set(client, false);
      client.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();

  const stopHeartbeat = () => clearInterval(heartbeat);
  wss.on('close', stopHeartbeat);
  httpServer.on('close', stopHeartbeat);

  return wss;
}
