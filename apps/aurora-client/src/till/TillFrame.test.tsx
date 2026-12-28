import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import TillFrame from './TillFrame';

it('shows the POS and lets it copy text', () => {
  render(<TillFrame src="about:blank#pos" />);
  const frame = screen.getByTitle('SudoSOS');
  expect(frame).toHaveAttribute('src', 'about:blank#pos');
  expect(frame).toHaveAttribute('allow', 'clipboard-write');
});

it('gives the POS the keyboard, so PIN entry and card readers work', () => {
  const { unmount } = render(<TillFrame src="about:blank" />);
  const frame = screen.getByTitle<HTMLIFrameElement>('SudoSOS');
  const focus = vi.spyOn(frame.contentWindow!, 'focus').mockImplementation(() => {});

  fireEvent.load(frame);
  expect(focus).toHaveBeenCalledTimes(1);

  fireEvent.focus(window);
  expect(focus).toHaveBeenCalledTimes(2);

  unmount();
  fireEvent.focus(window);
  expect(focus).toHaveBeenCalledTimes(2);
});
