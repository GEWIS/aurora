import { useContext, useEffect, useState } from 'react';
import { AuroraSocket, ChannelSocket } from '@gewis/aurora-wire';
import OrdersOverlay from './overlays/OrdersOverlay';
import ScreenFilterOverlay from './overlays/ScreenFilterOverlay';
import HandlerSwitcher, { Handlers } from './HandlerSwitcher';
import { AuthContext } from './contexts/AuthContext';
import registerRootHandler from './events/rootHandler';
import registerScreenHandler from './events/screenHandler';
import { LoadingView, ReloadCountdown } from './handlers/default';

export default function ClientView() {
  const [screenSocket, setScreenSocket] = useState<ChannelSocket | null>(null);
  const [currentHandler, setCurrentHandler] = useState<Handlers | null>(null);

  const { user, loading } = useContext(AuthContext);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;

    const socket = new AuroraSocket();
    const rootSocket = socket.join('base');
    const screenSocket = socket.join('screen');
    const stopStatusUpdates = registerRootHandler(rootSocket, setCurrentHandler);
    registerScreenHandler(screenSocket, setScreenSocket);
    socket.connect();

    return () => {
      stopStatusUpdates();
      socket.close();
      setScreenSocket(null);
      setCurrentHandler(null);
    };
  }, [userId]);

  if (loading) {
    return (
      <LoadingView>
        <h1 className="text-8xl">Initializing the screen...</h1>
      </LoadingView>
    );
  }

  if (!user) {
    return (
      <LoadingView>
        <h1 className="text-8xl">Unauthenticated</h1>
        <ReloadCountdown />
      </LoadingView>
    );
  }

  if (!screenSocket) {
    return (
      <LoadingView>
        <h1 className="text-8xl">Connecting to websocket...</h1>
      </LoadingView>
    );
  }
  return (
    <>
      <OrdersOverlay socket={screenSocket} />
      <HandlerSwitcher socket={screenSocket} currentHandler={currentHandler} />
      <ScreenFilterOverlay socket={screenSocket} />
    </>
  );
}
