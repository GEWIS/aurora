import { describe, expect, it } from 'vitest';
import {
  type LightsGroupResponse,
  type LightsSwitchResponse,
  type MovingHeadRgbResponse,
  type MovingHeadWheelResponse,
  type ParResponse,
  WheelColor,
} from '@gewis/aurora-api-client';
import {
  decodeMovement,
  decodeRgbFixture,
  decodeSwitch,
  decodeWheelFixture,
  readChannel,
  WHEEL_COLOR_RGB,
} from './decode';
import { beamSpot, DEFAULT_BEAM_OPTIONS, fixturePosition } from './geometry';
import { placeGroups } from './layout';
import { GEWIS_LAYOUT, HUBBLE_LAYOUT, resolveDefaultLayout } from './layouts';

function makePacket(entries: Record<number, number>): number[] {
  const packet = new Array<number>(512).fill(0);
  for (const [ch, val] of Object.entries(entries)) {
    packet[Number(ch) - 1] = val;
  }
  return packet;
}

const baseMeta = {
  id: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  name: 'Test Fixture',
  nrChannels: 12,
  canReset: false,
};

describe('readChannel', () => {
  it('reads 1-based channels and defaults out-of-range or nullish to 0', () => {
    const packet = makePacket({ 1: 42, 512: 200 });
    expect(readChannel(packet, 1)).toBe(42);
    expect(readChannel(packet, 512)).toBe(200);
    expect(readChannel(packet, 0)).toBe(0);
    expect(readChannel(packet, 513)).toBe(0);
    expect(readChannel(packet, undefined)).toBe(0);
    expect(readChannel(packet, null)).toBe(0);
  });
});

describe('decodeRgbFixture', () => {
  const par7c: ParResponse = {
    ...baseMeta,
    name: 'Eurolite LED 7C-7',
    masterDimChannel: 1,
    shutterChannel: 2,
    shutterChannelValues: { open: 0, strobe: 220 },
    redChannel: 3,
    greenChannel: 4,
    blueChannel: 5,
    coldWhiteChannel: 6,
    warmWhiteChannel: 7,
    amberChannel: 8,
    uvChannel: 9,
  };

  it('mixes amber and UV channels into approximate display RGB', () => {
    const amberDecoded = decodeRgbFixture(par7c, makePacket({ 1: 255, 8: 255 }));
    expect(amberDecoded.color).toEqual([255, 176, 0]);
    expect(amberDecoded.intensity).toBe(1);
    expect(amberDecoded.strobe).toBe(false);

    const uvDecoded = decodeRgbFixture(par7c, makePacket({ 1: 128, 9: 255 }));
    expect(uvDecoded.color).toEqual([106, 0, 255]);
    expect(uvDecoded.intensity).toBeCloseTo(128 / 255);
  });

  it('mixes cold white and warm white channels into a white display colour', () => {
    const decoded = decodeRgbFixture(par7c, makePacket({ 1: 255, 6: 255, 7: 255 }));
    expect(decoded.intensity).toBe(1);
    expect(decoded.color[0]).toBeGreaterThan(220);
    expect(decoded.color[1]).toBeGreaterThan(220);
    expect(decoded.color[2]).toBeGreaterThan(200);
  });

  it('decodes 3-channel no-dimmer fixtures with R=G=B=0 to intensity 0', () => {
    const par3ch: ParResponse = {
      ...baseMeta,
      nrChannels: 3,
      shutterChannelValues: {},
      redChannel: 1,
      greenChannel: 2,
      blueChannel: 3,
    };

    const off = decodeRgbFixture(par3ch, makePacket({}));
    expect(off).toEqual({ color: [0, 0, 0], intensity: 0, strobe: false });

    const halfRed = decodeRgbFixture(par3ch, makePacket({ 1: 128 }));
    expect(halfRed.color).toEqual([255, 0, 0]);
    expect(halfRed.intensity).toBeCloseTo(128 / 255);
    expect(halfRed.strobe).toBe(false);
  });

  it('treats shutter closed (open !== 0 && val === 0) as intensity 0 and detects strobe', () => {
    const ayra: MovingHeadRgbResponse = {
      ...baseMeta,
      name: 'Ayra ERO 506',
      nrChannels: 15,
      panChannel: 353,
      finePanChannel: 354,
      tiltChannel: 355,
      fineTiltChannel: 356,
      masterDimChannel: 358,
      shutterChannel: 359,
      shutterChannelValues: { open: 255, strobe: 110 },
      redChannel: 360,
      greenChannel: 361,
      blueChannel: 362,
      coldWhiteChannel: 363,
      amberChannel: 364,
      uvChannel: 365,
    };

    const closed = decodeRgbFixture(ayra, makePacket({ 358: 255, 359: 0, 360: 255 }));
    expect(closed.intensity).toBe(0);
    expect(closed.strobe).toBe(false);

    const open = decodeRgbFixture(ayra, makePacket({ 358: 255, 359: 255, 360: 255 }));
    expect(open.intensity).toBe(1);
    expect(open.strobe).toBe(false);

    const strobing = decodeRgbFixture(ayra, makePacket({ 358: 255, 359: 110, 360: 255 }));
    expect(strobing.intensity).toBe(1);
    expect(strobing.strobe).toBe(true);
  });

  it('does not flag strobe when shutterChannel or strobe value is missing', () => {
    const noStrobeValue: ParResponse = {
      ...par7c,
      shutterChannelValues: { open: 0 },
    };
    const decoded = decodeRgbFixture(noStrobeValue, makePacket({ 1: 255, 2: 0, 3: 255 }));
    expect(decoded.strobe).toBe(false);
  });
});

describe('decodeWheelFixture', () => {
  const tmhS30: MovingHeadWheelResponse = {
    ...baseMeta,
    name: 'Eurolite LED TMH-S30',
    panChannel: 161,
    finePanChannel: 162,
    tiltChannel: 163,
    fineTiltChannel: 164,
    movingSpeedChannel: 165,
    wheelColorChannel: 166,
    wheelGoboChannel: 167,
    wheelGoboRotateChannel: 168,
    shutterChannel: 169,
    masterDimChannel: 170,
    shutterChannelValues: { open: 0, strobe: 220 },
    wheelColorChannelValues: [
      { color: WheelColor.WHITE, channelValue: 1 },
      { color: WheelColor.RED, channelValue: 11 },
      { color: WheelColor.BLUE, channelValue: 31 },
    ],
    gobos: ['Open', 'BAC'],
    goboRotates: ['None'],
  };

  it('maps wheel color channel, dimmer, strobe, and raw gobo bytes', () => {
    const decoded = decodeWheelFixture(
      tmhS30,
      makePacket({ 166: 31, 167: 21, 168: 5, 169: 220, 170: 204 }),
    );
    expect(decoded.wheelColor).toBe(WheelColor.BLUE);
    expect(decoded.color).toEqual(WHEEL_COLOR_RGB[WheelColor.BLUE]);
    expect(decoded.intensity).toBeCloseTo(204 / 255);
    expect(decoded.strobe).toBe(true);
    expect(decoded.goboValue).toBe(21);
    expect(decoded.goboRotateValue).toBe(5);
  });
});

describe('decodeMovement', () => {
  const mh: MovingHeadWheelResponse = {
    ...baseMeta,
    panChannel: 1,
    finePanChannel: 2,
    tiltChannel: 3,
    fineTiltChannel: 4,
    shutterChannelValues: {},
    masterDimChannel: 8,
    wheelColorChannel: 6,
    wheelColorChannelValues: [],
    wheelGoboChannel: 7,
    gobos: [],
    wheelGoboRotateChannel: null,
    goboRotates: [],
  };

  it('combines coarse and fine channels into 0..1 fractions', () => {
    expect(decodeMovement(mh, makePacket({}))).toEqual({ pan: 0, tilt: 0 });
    expect(decodeMovement(mh, makePacket({ 1: 255, 2: 255, 3: 255, 4: 255 }))).toEqual({
      pan: 1,
      tilt: 1,
    });

    const mid = decodeMovement(mh, makePacket({ 1: 127, 2: 255, 3: 128, 4: 0 }));
    expect(mid.pan).toBeCloseTo(0.5, 4);
    expect(mid.tilt).toBeCloseTo(0.5, 4);
  });

  it('falls back to 8-bit coarse channels when fine channels are absent', () => {
    const coarseOnly: MovingHeadWheelResponse = {
      ...mh,
      finePanChannel: null,
      fineTiltChannel: null,
    };
    const decoded = decodeMovement(coarseOnly, makePacket({ 1: 128, 3: 255 }));
    expect(decoded.pan).toBeCloseTo(128 / 255);
    expect(decoded.tilt).toBe(1);
  });
});

describe('decodeSwitch', () => {
  const sw: LightsSwitchResponse = {
    id: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    name: 'GEWIScobal',
    dmxChannel: 145,
    onValue: 0b0000_0101,
  };

  it('checks the bitmask and treats onValue === 0 as off', () => {
    expect(decodeSwitch(sw, makePacket({ 145: 0 }))).toBe(false);
    expect(decodeSwitch(sw, makePacket({ 145: 0b0000_0100 }))).toBe(false);
    expect(decodeSwitch(sw, makePacket({ 145: 0b0000_0101 }))).toBe(true);
    expect(decodeSwitch(sw, makePacket({ 145: 0b1111_1111 }))).toBe(true);
    expect(decodeSwitch({ ...sw, onValue: 0 }, makePacket({ 145: 255 }))).toBe(false);
  });
});

describe('geometry & layout', () => {
  it('places Ruimte MH positions 0..5 without assuming positions fit gridSizeX: 2', () => {
    const placement = GEWIS_LAYOUT.groups['Ruimte MH'];
    const points = [0, 1, 2, 3, 4, 5].map((positionX, idx) =>
      fixturePosition(placement, { positionX, positionY: 0 }, idx),
    );
    expect(points[0]).toEqual(placement.origin);
    expect(points[5].x).toBeCloseTo(placement.origin.x + 5 * placement.spacing);
    expect(points[5].y).toBeCloseTo(placement.origin.y);
  });

  it('separates unplaced groups instead of dropping them', () => {
    const makeGroup = (id: number, name: string): LightsGroupResponse => ({
      id,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      name,
      controller: {
        id: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        name: 'GEWIS-BAR',
      },
      gridSizeX: 2,
      gridSizeY: 0,
      pars: [],
      movingHeadRgbs: [],
      movingHeadWheels: [],
    });

    const result = placeGroups(GEWIS_LAYOUT, [
      makeGroup(1, 'Ruimte MH'),
      makeGroup(2, 'Renamed Group'),
    ]);
    expect(result.placed.map((g) => g.group.name)).toEqual(['Ruimte MH']);
    expect(result.unplaced.map((g) => g.group.name)).toEqual(['Renamed Group']);
  });

  it('fans out a single shared-address Lounge fixture across all 3 physical positions', () => {
    const loungeGroup: LightsGroupResponse = {
      id: 3,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      name: 'Lounge',
      controller: {
        id: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        name: 'GEWIS-BAR',
      },
      gridSizeX: 1,
      gridSizeY: 0,
      pars: [
        {
          id: 17,
          firstChannel: 129,
          positionX: 0,
          positionY: 0,
          masterDimmer: 1,
          fixture: {
            ...baseMeta,
            shutterChannelValues: { open: 0, strobe: 220 },
            masterDimChannel: 129,
            shutterChannel: 130,
            redChannel: 131,
            greenChannel: 132,
            blueChannel: 133,
          },
        },
      ],
      movingHeadRgbs: [],
      movingHeadWheels: [],
    };

    const result = placeGroups(GEWIS_LAYOUT, [loungeGroup]);
    expect(result.placed).toHaveLength(1);
    expect(result.placed[0].fixtures).toHaveLength(3);
    expect(result.placed[0].fixtures.map((f) => f.position)).toEqual(
      GEWIS_LAYOUT.groups.Lounge.positions,
    );
  });

  it('auto-selects layout by controller name and falls back to unplaced strip when unknown', () => {
    expect(resolveDefaultLayout('GEWIS-BAR')).toBe(GEWIS_LAYOUT);
    expect(resolveDefaultLayout('hubble-bar')).toBe(HUBBLE_LAYOUT);
    expect(resolveDefaultLayout('OTHER-ASSOC')).toBeNull();

    const unknownResult = placeGroups(null, [
      {
        id: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        name: 'Any Group',
        controller: {
          id: 2,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          name: 'OTHER-ASSOC',
        },
        gridSizeX: 1,
        gridSizeY: 0,
        pars: [],
        movingHeadRgbs: [],
        movingHeadWheels: [],
      },
    ]);
    expect(unknownResult.placed).toEqual([]);
    expect(unknownResult.unplaced.map((g) => g.group.name)).toEqual(['Any Group']);
  });

  it('projects straight down at tilt=0.5 and clamps reach near/above horizontal', () => {
    const origin = { x: 5, y: 5 };
    const straightDown = beamSpot(origin, { pan: 0, tilt: 0.5 });
    expect(straightDown.x).toBeCloseTo(5);
    expect(straightDown.y).toBeCloseTo(5);
    expect(straightDown.reach).toBe(0);

    // tilt = 1.0 -> +135° (above horizontal) must clamp cleanly to maxReach
    const aboveHorizontal = beamSpot(origin, { pan: 0, tilt: 1 });
    expect(Number.isFinite(aboveHorizontal.x)).toBe(true);
    expect(Number.isFinite(aboveHorizontal.y)).toBe(true);
    expect(aboveHorizontal.reach).toBe(DEFAULT_BEAM_OPTIONS.maxReach);
    expect(aboveHorizontal.x).toBeCloseTo(origin.x + DEFAULT_BEAM_OPTIONS.maxReach);

    // tilt = 0.0 -> -135° (above horizontal opposite side) must clamp cleanly in -x
    const oppositeAbove = beamSpot(origin, { pan: 0, tilt: 0 });
    expect(oppositeAbove.reach).toBe(DEFAULT_BEAM_OPTIONS.maxReach);
    expect(oppositeAbove.x).toBeCloseTo(origin.x - DEFAULT_BEAM_OPTIONS.maxReach);
  });
});
