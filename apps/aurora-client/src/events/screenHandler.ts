import { ChannelSocket } from '@gewis/aurora-wire';
import { Dispatch, SetStateAction } from 'react';

export default function registerScreenHandler(
  socket: ChannelSocket,
  setScreenSocket: Dispatch<SetStateAction<ChannelSocket | null>>,
) {
  socket.on('connect', () => {
    console.warn('WebSocket: connected to screen');
    setScreenSocket(socket);
  });
}
