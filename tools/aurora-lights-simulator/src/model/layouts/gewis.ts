import type { RoomLayout } from '../layout';

/**
 * GEWIS room layout (MF 03.09.01) measured from the architectural floor plan
 * (6200 mm structural grid between D', D, and C').
 */
export const GEWIS_LAYOUT: RoomLayout = {
  id: 'gewis',
  name: 'GEWIS (03.09.01)',
  controllers: ['GEWIS-BAR'],
  size: { width: 22.4, depth: 11.5 },
  outline: [
    { x: 2.4, y: 0.8 },
    { x: 21.7, y: 0.8 },
    { x: 21.7, y: 8.24 },
    { x: 18.0, y: 8.24 },
    { x: 18.0, y: 7.99 },
    { x: 14.1, y: 7.99 },
    { x: 14.1, y: 7.43 },
    { x: 9.95, y: 7.43 },
    { x: 9.95, y: 7.99 },
    { x: 5.6, y: 7.99 },
    { x: 5.6, y: 10.74 },
    { x: 0.57, y: 10.74 },
    { x: 0.57, y: 5.78 },
    { x: 2.4, y: 5.78 },
  ],
  features: [
    // Dashed ceiling / truss area around Ruimte pars 1–12
    {
      id: 'ceiling-grid',
      kind: 'zone',
      x: 6.91,
      y: 1.68,
      width: 10.23,
      height: 5.48,
    },
    // Interior partition walls along structural axes D' and C'
    {
      id: 'wall-d-prime',
      kind: 'wall',
      x: 5.6,
      y: 1.97,
      width: 0.45,
      height: 6.02,
    },
    {
      id: 'wall-c-prime-top',
      kind: 'wall',
      x: 18.0,
      y: 2.04,
      width: 0.43,
      height: 1.26,
    },
    {
      id: 'wall-c-prime-bottom',
      kind: 'wall',
      x: 18.0,
      y: 5.56,
      width: 0.43,
      height: 2.68,
    },
    // Horizontal bar counter in front of kitchen/storage
    {
      id: 'bar',
      kind: 'bar',
      x: 9.7,
      y: 5.15,
      width: 4.8,
      height: 0.9,
    },
    // Kitchen / storage behind the bar (03.09.02)
    {
      id: 'kitchen',
      kind: 'booth',
      x: 9.95,
      y: 7.43,
      width: 4.15,
      height: 2.7,
    },
    // Right wing (Lounge, fixtures 17–19)
    {
      id: 'lounge',
      kind: 'zone',
      x: 18.55,
      y: 1.1,
      width: 3.0,
      height: 6.95,
    },
  ],
  groups: {
    // 12 pars (markers 1–12 counter-clockwise around the main room ceiling perimeter)
    Ruimte: {
      origin: { x: 15.95, y: 6.95 },
      rotation: 0,
      spacing: 1.5,
      labelPos: { x: 12.03, y: 1.35 },
      positions: [
        { x: 15.95, y: 6.95 }, // 1
        { x: 16.93, y: 5.47 }, // 2
        { x: 16.93, y: 3.39 }, // 3
        { x: 16.23, y: 1.93 }, // 4
        { x: 14.48, y: 1.93 }, // 5
        { x: 12.76, y: 1.92 }, // 6
        { x: 11.28, y: 1.92 }, // 7
        { x: 9.49, y: 1.92 }, // 8
        { x: 7.82, y: 1.89 }, // 9
        { x: 7.1, y: 3.23 }, // 10
        { x: 7.13, y: 5.42 }, // 11
        { x: 8.1, y: 6.94 }, // 12
      ],
    },
    // 4 pars above the bar (markers 13–16)
    Bar: {
      origin: { x: 10.42, y: 4.43 },
      rotation: 0,
      spacing: 1.11,
      labelPos: { x: 12.1, y: 5.6 },
      positions: [
        { x: 10.42, y: 4.43 }, // 13
        { x: 11.56, y: 4.44 }, // 14
        { x: 12.68, y: 4.44 }, // 15
        { x: 13.75, y: 4.46 }, // 16
      ],
    },
    // Lounge pars (markers 17–19 in the right wing; all 3 share DMX address 129)
    Lounge: {
      origin: { x: 18.75, y: 4.37 },
      rotation: 0,
      spacing: 1.5,
      sharedAddress: true,
      labelPos: { x: 20.05, y: 4.37 },
      positions: [
        { x: 18.75, y: 4.37 }, // 17
        { x: 21.32, y: 5.55 }, // 18
        { x: 21.35, y: 3.01 }, // 19
      ],
    },
    // 2 wheel moving heads at blue markers a (index 0) and b (index 1)
    'Ruimte MH': {
      origin: { x: 10.97, y: 3.75 },
      rotation: 0,
      spacing: 2.23,
      labelPos: { x: 12.08, y: 3.22 },
    },
    // 2 RGB moving heads. ESTIMATED positions: they are not marked on the floor plan.
    'Roy MH': {
      origin: { x: 8.9, y: 3.0 },
      rotation: 0,
      spacing: 6.2,
    },
  },
};
