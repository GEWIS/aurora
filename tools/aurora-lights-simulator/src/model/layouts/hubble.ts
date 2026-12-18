import type { RoomLayout } from '../layout';

/**
 * DRAFT layout for Hubble based on `seedHubble.ts` group names.
 * Replace walls and fixture positions once measured from a floor plan.
 */
export const HUBBLE_LAYOUT: RoomLayout = {
  id: 'hubble',
  name: 'Hubble (draft)',
  controllers: ['HUBBLE-BAR'],
  size: { width: 16, depth: 10 },
  outline: [
    { x: 0.8, y: 0.8 },
    { x: 15.2, y: 0.8 },
    { x: 15.2, y: 9.2 },
    { x: 0.8, y: 9.2 },
  ],
  features: [
    {
      id: 'dance-floor',
      kind: 'zone',
      x: 5.0,
      y: 3.0,
      width: 6.0,
      height: 4.5,
    },
  ],
  groups: {
    // 12 pars around the room
    Room: {
      origin: { x: 2.0, y: 1.6 },
      rotation: 0,
      spacing: 2.4,
      labelPos: { x: 8.0, y: 1.2 },
      positions: [
        { x: 2.0, y: 1.7 },
        { x: 4.4, y: 1.7 },
        { x: 6.8, y: 1.7 },
        { x: 9.2, y: 1.7 },
        { x: 11.6, y: 1.7 },
        { x: 14.0, y: 1.7 },
        { x: 14.0, y: 8.3 },
        { x: 11.6, y: 8.3 },
        { x: 9.2, y: 8.3 },
        { x: 6.8, y: 8.3 },
        { x: 4.4, y: 8.3 },
        { x: 2.0, y: 8.3 },
      ],
    },
    // 4 moving heads along the wall
    'Moving Heads Wall': {
      origin: { x: 2.2, y: 3.2 },
      rotation: 90,
      spacing: 1.35,
      labelPos: { x: 2.2, y: 2.65 },
    },
    // 2x2 moving heads over the dance floor
    'Moving Heads DanceFloor': {
      origin: { x: 6.5, y: 4.0 },
      rotation: 0,
      spacing: 3.0,
      labelPos: { x: 8.0, y: 3.45 },
    },
  },
};
