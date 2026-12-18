import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const EMPTY_PACKET: readonly number[] = new Array<number>(512).fill(0);

export function useDmxPacket(enabled: boolean): readonly number[] {
  const packetRef = useRef<readonly number[]>(EMPTY_PACKET);
  const rafRef = useRef<number | null>(null);
  const [, setFrameTick] = useState(0);

  useEffect(() => {
    if (!enabled) {
      packetRef.current = EMPTY_PACKET;
      return undefined;
    }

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

    socket.on('dmx_packet', (packet: number[]) => {
      packetRef.current = packet;
      scheduleRender();
    });

    return () => {
      if (rafRef.current != null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      socket.disconnect();
    };
  }, [enabled]);

  return packetRef.current;
}
