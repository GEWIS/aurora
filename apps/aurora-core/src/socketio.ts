import { Server as SocketIoServer } from 'socket.io';
import { Server as HttpServer } from 'http';
import { NextFunction, Request, Response } from 'express';
import passport from 'passport';
import { DefaultEventsMap, EventsMap } from 'socket.io/dist/typed-events';
import { SessionMiddleware, AuthUser } from './modules/auth';
import { customOrigin, enableCors } from './http';
import { TransportChannel, TransportRouter, TransportSession } from './modules/transport';
import logger from './logger';

const devEnv = process.env.NODE_ENV === 'development';

type HandshakeRequest = Request & { _query: { sid?: string } };

interface SocketData {
  user: AuthUser;
}

const NAMESPACE_CHANNELS: Record<string, TransportChannel> = {
  '/': TransportChannel.BASE,
  '/audio': TransportChannel.AUDIO,
  '/screen': TransportChannel.SCREEN,
  '/lights': TransportChannel.LIGHTS,
  '/backoffice': TransportChannel.BACKOFFICE,
  '/backoffice-beat': TransportChannel.BACKOFFICE_BEAT,
};

/**
 * Create a Socket.IO server that forwards legacy namespace channels to the transport router.
 * @param httpServer Express.JS HttpServer instance
 * @param router Transport router receiving session events
 */
export default function createSocketIoServer(
  httpServer: HttpServer,
  router: TransportRouter,
): void {
  const io = new SocketIoServer<DefaultEventsMap, EventsMap, DefaultEventsMap, SocketData>(
    httpServer,
    {
      cookie: true,
      cors: {
        origin: enableCors ? customOrigin : undefined,
        allowedHeaders: devEnv ? ['cookie', 'cookie_development'] : ['cookie'],
      },
      connectTimeout: 2000,
      pingTimeout: 1000,
      // Engine.IO would end foreign upgrades, including /api/ws, after 1 s without bytes.
      destroyUpgrade: false,
    },
  );

  /**
   * Set the "cookies" header to "cookie" in development to allow SocketIO auth without CORS
   * Web browsers protect users by not being able to set cookies manually in API requests
   * Unfortunately, when testing, it might be that you test from a different hostname. To not
   * trigger CORS but to also allow authorization via cookies, you should put the auth
   * cookie in the "cookie_development" header. Please do not do this in production.
   */
  if (devEnv) {
    io.use((socket, next) => {
      if (socket.request.headers.cookie == null) {
        // eslint-disable-next-line no-param-reassign
        socket.request.headers.cookie = socket.request.headers.cookie_development?.toString();
      }
      next();
    });
  }

  // Code taken from https://socket.io/how-to/use-with-passport
  const onlyForHandshake =
    (middleware: (req: Request, res: Response, next: NextFunction) => unknown) =>
    (req: HandshakeRequest, res: Response, next: NextFunction) => {
      const isHandshake = req._query.sid === undefined;
      if (isHandshake) {
        middleware(req, res, next);
      } else {
        next();
      }
    };

  // Code taken from https://socket.io/how-to/use-with-passport
  io.engine.use(onlyForHandshake(SessionMiddleware.getInstance().get()));
  io.engine.use(onlyForHandshake(passport.session()));

  Object.entries(NAMESPACE_CHANNELS).forEach(([namespace, channel]) => {
    const nsp = io.of(namespace);

    // Only allow authenticated users to access secure namespaces
    nsp.use((socket, next) => {
      const { user } = socket.request as unknown as Express.Request;
      if (!user) {
        next(new Error('Access denied'));
      } else {
        next();
      }
    });

    nsp.on('connection', (socket) => {
      const user = (socket.request as unknown as Express.Request).user as AuthUser;
      const session: TransportSession = {
        id: socket.id,
        user,
        emit: (_, event, ...args) => socket.emit(event, ...args),
        emitDmx: (values) => socket.emit('dmx_packet', values),
      };

      socket.onAny((event, ...args) => {
        let payload: unknown = args[0];
        let ack: ((...ackArgs: unknown[]) => void) | undefined;
        const last = args[args.length - 1];
        if (typeof last === 'function') {
          ack = last as (...ackArgs: unknown[]) => void;
          if (args.length === 1) {
            payload = undefined;
          }
        }

        void (async () => {
          try {
            await router.handleMessage(session, channel, event, payload);
            ack?.();
          } catch (error) {
            logger.error(error);
          }
        })();
      });

      socket.on('disconnect', () => router.leave(session, channel));
      router.join(session, channel);
    });
  });
}
