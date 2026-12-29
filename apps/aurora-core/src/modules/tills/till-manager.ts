import { Server } from 'socket.io';
import { SocketioNamespaces } from '../../socketio-namespaces';
import { AuthUser } from '../auth';
import { Till } from '../root/entities';
import { ServerSettingsStore } from '../server-settings';
import { getTillUrl, tillsEnabled } from './tills-enabled';

/**
 * How long a till gets to confirm that it reloads
 */
const RELOAD_TIMEOUT_MS = 5000;

export default class TillManager {
  private static instance: TillManager;

  private io?: Server;

  public static getInstance() {
    if (!this.instance) {
      this.instance = new TillManager();
    }
    return this.instance;
  }

  /**
   * Connect the manager to the websocket server
   */
  public init(io: Server) {
    this.io = io;

    ServerSettingsStore.getInstance().onSettingChange((key) => {
      if ((key === 'SudoSOS' || key === 'SudoSOS.Tills') && !tillsEnabled()) {
        this.io?.of(SocketioNamespaces.TILL).disconnectSockets(true);
      }
    });
  }

  /**
   * Ask a till to reload its POS
   * @param till
   * @param home - whether the till should return to its home POS
   * @returns whether the till confirmed
   */
  public async reload(till: Till, home: boolean): Promise<boolean> {
    const socketId = till.getSocketId(SocketioNamespaces.TILL);
    const socket = socketId && this.io?.of(SocketioNamespaces.TILL).sockets.get(socketId);
    if (!socket) return false;

    try {
      // Tills ask for the address only when they log in, so send the current one along
      const payload = { home, posUrl: getTillUrl() };
      await socket.timeout(RELOAD_TIMEOUT_MS).emitWithAck('till:reload', payload);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Close all connections of the given till
   */
  public disconnect(tillId: number): void {
    this.io?.of(SocketioNamespaces.TILL).sockets.forEach((socket) => {
      const { user } = socket.request as unknown as { user?: AuthUser };
      if (user?.tillId === tillId) socket.disconnect(true);
    });
  }
}
