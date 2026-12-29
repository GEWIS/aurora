import { createServer } from 'http';
import type { AddressInfo } from 'net';
import type { Express } from 'express';
import { io as connectClient, type Socket } from 'socket.io-client';
import supertest from 'supertest';
import createWebsocket from '@aurora/socketio';
import { EmitterStore } from '@aurora/modules/events';
import LightsSwitchManager from '@aurora/modules/lights/lights-switch-manager';
import HandlerManager from '@aurora/modules/root/handler-manager';
import SocketConnectionManager from '@aurora/modules/root/socket-connection-manager';
import TillManager from '@aurora/modules/tills/till-manager';

export interface SocketServer {
  connections: SocketConnectionManager;
  connect(namespace: string, cookie: string): Socket;
  close(): Promise<void>;
}

/** Log in and return the session cookie */
export async function loginCookie(app: Express, path: string, body: object): Promise<string> {
  const res = await supertest(app).post(path).send(body);
  return res.headers['set-cookie'][0].split(';')[0];
}

/** Wait until the socket is connected, or reject with the reason it is refused */
export function connected(socket: Socket): Promise<Socket> {
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

/**
 * Serve the test app over a real port, including its websockets
 */
export async function startSocketServer(app: Express): Promise<SocketServer> {
  const httpServer = createServer(app);
  const io = createWebsocket(httpServer);
  const connections = new SocketConnectionManager(
    HandlerManager.getInstance(),
    LightsSwitchManager.getInstance(),
    io,
    EmitterStore.getInstance().backofficeSyncEmitter,
  );
  TillManager.getInstance().init(io);
  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', resolve);
  });
  const { port } = httpServer.address() as AddressInfo;

  const clients: Socket[] = [];
  return {
    connections,
    connect(namespace, cookie) {
      const socket = connectClient(`http://127.0.0.1:${port}${namespace}`, {
        path: '/socket.io/',
        forceNew: true,
        reconnection: false,
        extraHeaders: { cookie },
      });
      clients.push(socket);
      return socket;
    },
    async close() {
      clients.forEach((c) => c.disconnect());
      await io.close();
    },
  };
}
