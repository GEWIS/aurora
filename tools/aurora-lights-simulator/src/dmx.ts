import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const EMPTY_PACKET: readonly number[] = new Array<number>(512).fill(0);

/**
 * - `waiting`: connected, but core only sends a packet once a value changes, so the current
 *   output is still unknown.
 * - `disconnected`: connection failed or dropped; socket.io keeps retrying.
 * - `rejected`: core refused or closed the connection; socket.io does not retry.
 */
export type DmxStatus = 'connecting' | 'waiting' | 'receiving' | 'disconnected' | 'rejected';

export interface DmxFeed {
  packet: readonly number[];
  status: DmxStatus;
}

export function useDmxPacket(enabled: boolean): DmxFeed {
  const packetRef = useRef<readonly number[]>(EMPTY_PACKET);
  const rafRef = useRef<number | null>(null);
  const [, setFrameTick] = useState(0);
  const [status, setStatus] = useState<DmxStatus>('connecting');

  useEffect(() => {
    if (!enabled) return undefined;

    const socket = io('/lights', {
      path: '/socket.io/',
    });

    const scheduleRender = () => {
      if (rafRef.current != null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        setFrameTick((n) => n + 1);
      });
    };

    const handleConnectionLoss = () => {
      // The output may change while we are not listening, so do not keep showing the last packet
      packetRef.current = EMPTY_PACKET;
      setStatus(socket.active ? 'disconnected' : 'rejected');
    };

    socket.on('connect', () => setStatus('waiting'));
    socket.on('disconnect', handleConnectionLoss);
    socket.on('connect_error', handleConnectionLoss);
    socket.on('dmx_packet', (packet: number[]) => {
      packetRef.current = packet;
      setStatus('receiving');
      scheduleRender();
    });

    return () => {
      if (rafRef.current != null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      socket.off();
      socket.disconnect();
      packetRef.current = EMPTY_PACKET;
      setStatus('connecting');
    };
  }, [enabled]);

  return { packet: packetRef.current, status };
}
