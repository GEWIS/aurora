import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import NsTrainsService, { TrainDepartureStatus } from './ns-trains-service';

function departure(overrides: {
  direction?: string;
  plannedDateTime?: string;
  actualDateTime?: string;
  lineNumber?: string;
  categoryCode?: string;
}) {
  return {
    direction: overrides.direction ?? 'Amsterdam Centraal',
    name: 'NS 2956',
    plannedDateTime: overrides.plannedDateTime ?? '2026-12-27T15:24:00+01:00',
    plannedTimeZoneOffset: 60,
    actualDateTime:
      overrides.actualDateTime ?? overrides.plannedDateTime ?? '2026-12-27T15:24:00+01:00',
    actualTimeZoneOffset: 60,
    plannedTrack: '5',
    actualTrack: '5',
    product: {
      number: '2956',
      ...(overrides.lineNumber !== undefined ? { lineNumber: overrides.lineNumber } : {}),
      categoryCode: overrides.categoryCode ?? 'IC',
      shortCategoryName: 'NS Intercity',
      longCategoryName: 'Intercity',
      operatorCode: 'NS',
      operatorName: 'NS',
      type: 'TRAIN',
    },
    trainCategory: overrides.categoryCode ?? 'IC',
    cancelled: false,
    routeStations: [{ uicCode: '8400319', mediumName: "'s-Hertogenbosch" }],
    messages: [],
    departureStatus: TrainDepartureStatus.ON_STATION,
  };
}

describe('NsTrainsService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-27T15:00:00+01:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('includes lineNumber when present and omits it when missing or blank', async () => {
    vi.spyOn(axios, 'get').mockResolvedValue({
      data: {
        payload: {
          departures: [
            departure({ direction: 'Enkhuizen', lineNumber: 'IC29', categoryCode: 'IC' }),
            departure({ direction: 'Weert', lineNumber: '  ', categoryCode: 'SPR' }),
            departure({ direction: 'Basel SBB', categoryCode: 'ICE' }),
          ],
        },
      },
    });

    const trains = await new NsTrainsService().getTrains('EHV');

    expect(trains).toHaveLength(3);
    expect(trains[0]).toMatchObject({
      direction: 'Enkhuizen',
      trainType: 'IC',
      lineNumber: 'IC29',
    });
    expect(trains[1]).toMatchObject({ direction: 'Weert', trainType: 'SPR' });
    expect(trains[1]).not.toHaveProperty('lineNumber');
    expect(trains[2]).toMatchObject({ direction: 'Basel SBB', trainType: 'ICE' });
    expect(trains[2]).not.toHaveProperty('lineNumber');
  });
});
