import { ChannelSocket } from '@gewis/aurora-wire';
import { Dispatch, SetStateAction } from 'react';
import { Handlers } from '../HandlerSwitcher';

export default function registerRootHandler(
  socket: ChannelSocket,
  setCurrentHandler: Dispatch<SetStateAction<Handlers | null>>,
) {
  socket.on('handler_set', (handler: Handlers) => {
    console.warn(`Current handler: ${handler}`);
    setCurrentHandler(handler);
  });

  socket.on('handler_remove', () => {
    setCurrentHandler(null);
  });

  const startTime = Date.now();
  const status = {
    uptimeSeconds: 0,
    systemTimestamp: startTime,
    latencyMilliseconds: 0,
  };
  const statusInterval = setInterval(() => {
    const sentAt = Date.now();
    status.systemTimestamp = sentAt;
    status.uptimeSeconds = Math.floor((sentAt - startTime) / 1000);
    socket
      .request('status:update', status)
      .then(() => {
        status.latencyMilliseconds = Math.floor((Date.now() - sentAt) / 2);
      })
      .catch(() => {
        // The connection may be down; there is no reply to measure.
      });
  }, 5 * 1000);

  return () => clearInterval(statusInterval);
}
