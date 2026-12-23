import { ChannelSocket } from '@gewis/aurora-wire';
import './index.css';

import { default as CenturionView } from './handlers/centurion';
import { default as SpotifyView } from './handlers/spotify';
import { default as DefaultView } from './handlers/default';
import StageEffectsView from './handlers/stage-effects';
import TimeTrailRaceView from './handlers/time-trail-race';
import RoomResponsibleLegacyView from './handlers/room-responsible-legacy';
import StaticPosterView from './handlers/poster/StaticPosterView';
import CarouselPosterView from './handlers/poster/CarouselPosterView';
import InfoScreenView from './handlers/info';

export enum Handlers {
  SPOTIFY = 'CurrentlyPlayingTrackHandler',
  CENTURION = 'CenturionScreenHandler',
  CAROUSEL_POSTER = 'CarouselPosterHandler',
  STATIC_POSTER = 'StaticPosterHandler',
  STAGE_EFFECTS = 'StageEffectsHandler',
  TIME_TRAIL_RACE = 'TimeTrailRaceScreenHandler',
  ROOM_RESPONSIBLE_LEGACY = 'RoomResponsibleLegacyHandler',
  INFO_SCREEN = 'InfoScreenHandler',
}

interface Props {
  socket: ChannelSocket;
  currentHandler: Handlers | null;
}

export default function HandlerSwitcher({ socket, currentHandler }: Props) {
  switch (currentHandler) {
    case Handlers.CENTURION:
      return <CenturionView socket={socket} />;
    case Handlers.SPOTIFY:
      return <SpotifyView socket={socket} />;
    case Handlers.CAROUSEL_POSTER:
      return <CarouselPosterView socket={socket} />;
    case Handlers.STATIC_POSTER:
      return <StaticPosterView socket={socket} />;
    case Handlers.STAGE_EFFECTS:
      return <StageEffectsView socket={socket} />;
    case Handlers.TIME_TRAIL_RACE:
      return <TimeTrailRaceView socket={socket} />;
    case Handlers.ROOM_RESPONSIBLE_LEGACY:
      return <RoomResponsibleLegacyView />;
    case Handlers.INFO_SCREEN:
      return <InfoScreenView socket={socket} />;
    default:
      return <DefaultView />;
  }
}
