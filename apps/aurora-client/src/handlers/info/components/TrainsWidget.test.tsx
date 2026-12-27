import { describe, expect, it, vi } from 'vitest';
import { PropsWithChildren } from 'react';
import { render, screen } from '@testing-library/react';
import { TrainResponse } from '@gewis/aurora-api-client';
import TrainsWidget from './TrainsWidget';

vi.mock('../../../components/VerticalScroll', () => ({
  default: ({ children }: PropsWithChildren) => <div>{children}</div>,
}));

function train(overrides: Partial<TrainResponse>): TrainResponse {
  return {
    direction: 'Amsterdam Centraal',
    plannedDateTime: '2026-12-27T15:24:00+01:00',
    delay: 0,
    trainType: 'IC',
    operator: 'NS',
    cancelled: false,
    routeStations: [],
    messages: [],
    ...overrides,
  };
}

describe('TrainsWidget', () => {
  it('shows lineNumber when present and falls back to trainType otherwise', () => {
    render(
      <TrainsWidget
        trains={[
          train({ direction: 'Enkhuizen', trainType: 'IC', lineNumber: 'IC29' }),
          train({ direction: 'Basel SBB', trainType: 'ICE' }),
        ]}
      />,
    );

    expect(screen.getByText('IC29')).toBeInTheDocument();
    expect(screen.queryByText('IC')).not.toBeInTheDocument();
    expect(screen.getByText('ICE')).toBeInTheDocument();
  });
});
