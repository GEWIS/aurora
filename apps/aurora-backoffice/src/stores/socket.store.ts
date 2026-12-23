import { defineStore } from 'pinia';
import { markRaw } from 'vue';
import { AuroraSocket, type ChannelSocket } from '@gewis/aurora-wire';

interface SocketStore {
  backofficeSocket?: ChannelSocket;
  backofficeBeatSocket?: ChannelSocket;
}

let socket: AuroraSocket | undefined;

function getSocket(): AuroraSocket {
  if (!socket) socket = new AuroraSocket();
  return socket;
}

export const useSocketStore = defineStore('socket', {
  state: (): SocketStore => ({
    backofficeSocket: undefined,
    backofficeBeatSocket: undefined,
  }),
  getters: {},
  actions: {
    async connect() {
      if (this.backofficeSocket) return;
      const auroraSocket = getSocket();
      const backofficeSocket = auroraSocket.join('backoffice');
      return new Promise<void>((resolve) => {
        backofficeSocket.on('connect', () => {
          console.info('WebSocket: connected to /backoffice');
          this.backofficeSocket = markRaw(backofficeSocket);
          resolve();
        });
        auroraSocket.connect();
      });
    },
    async connectBeat() {
      if (this.backofficeBeatSocket) return;
      const auroraSocket = getSocket();
      const beatSocket = auroraSocket.join('backoffice-beat');
      return new Promise<void>((resolve) => {
        beatSocket.on('connect', () => {
          console.info('WebSocket: connected to /backoffice-beat');
          this.backofficeBeatSocket = markRaw(beatSocket);
          resolve();
        });
        auroraSocket.connect();
      });
    },
    disconnectBeat() {
      if (!this.backofficeBeatSocket) {
        console.error('WebSocket: Already disconnected from /backoffice-beat!');
        return;
      }
      socket?.leave('backoffice-beat');
      this.backofficeBeatSocket = undefined;
    },
  },
});
