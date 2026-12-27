import { describe, expect, it, vi, beforeEach } from 'vitest';
import { PropsWithChildren } from 'react';
import { render, screen } from '@testing-library/react';
import { getTrains, TrainResponse } from '@gewis/aurora-api-client';
import TrainPoster from './TrainPoster';

vi.mock('@gewis/aurora-api-client', () => ({
  getTrains: vi.fn(),
}));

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

describe('TrainPoster', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows lineNumber when present and falls back to trainType otherwise', async () => {
    vi.mocked(getTrains).mockResolvedValue({
      data: [
        train({ direction: 'Enkhuizen', trainType: 'IC', lineNumber: 'IC29' }),
        train({ direction: 'Basel SBB', trainType: 'ICE' }),
      ],
    } as Awaited<ReturnType<typeof getTrains>>);

    render(<TrainPoster visible timeout={1000} />);

    expect(await screen.findByText('IC29')).toBeInTheDocument();
    expect(screen.queryByText('IC')).not.toBeInTheDocument();
    expect(screen.getByText('ICE')).toBeInTheDocument();
  });
});
