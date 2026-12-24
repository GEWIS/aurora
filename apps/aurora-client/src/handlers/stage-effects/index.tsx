import { Socket } from 'socket.io-client';
import StainedGlass from './components/backgrounds/StainedGlass';
import BeatLogo from './components/BeatLogo';

interface Props {
  socket: Socket;
}

export default function StageEffectsView({ socket }: Props) {
  return (
    <>
      <div className="h-screen w-screen">
        <StainedGlass />
        <BeatLogo socket={socket} logo="borrel/bac.svg" />
      </div>
    </>
  );
}
