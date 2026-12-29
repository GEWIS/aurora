import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { getInformation, getOwnScreen } from '@gewis/aurora-api-client';
import App from './App';

vi.mock('./till/TillApp', () => ({ default: () => <p>till page</p> }));
vi.mock('./ClientView', () => ({ default: () => <p>screen page</p> }));
vi.mock('@gewis/aurora-api-client', () => ({
  authKey: vi.fn(),
  getInformation: vi.fn(() => Promise.resolve({})),
  getOwnScreen: vi.fn(() => Promise.resolve({})),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

it.each(['/till', '/till/'])('shows only the till on %s', async (path) => {
  window.history.replaceState(null, '', path);
  render(<App />);
  expect(await screen.findByText('till page')).toBeVisible();
  expect(screen.queryByText('screen page')).toBeNull();
  expect(getInformation).not.toHaveBeenCalled();
  expect(getOwnScreen).not.toHaveBeenCalled();
});

it('shows the screen everywhere else', async () => {
  window.history.replaceState(null, '', '/');
  render(<App />);
  expect(await screen.findByText('screen page')).toBeVisible();
  await waitFor(() => expect(getOwnScreen).toHaveBeenCalled());
  expect(screen.queryByText('till page')).toBeNull();
});
