import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearPosUrl, readPosUrl, savePosUrl, takeTillKey } from './till-storage';

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/till');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('takeTillKey', () => {
  it('saves the key from the address and removes it there', () => {
    window.history.replaceState(null, '', '/till?key=abc&x=1');
    const entries = window.history.length;

    expect(takeTillKey()).toBe('abc');

    expect(localStorage.getItem('aurora_till_key')).toBe('abc');
    expect(window.location.pathname + window.location.search).toBe('/till?x=1');
    expect(window.history.length).toBe(entries);
  });

  it('prefers the key in the address over the saved key', () => {
    localStorage.setItem('aurora_till_key', 'old');
    window.history.replaceState(null, '', '/till?key=new');
    expect(takeTillKey()).toBe('new');
    expect(localStorage.getItem('aurora_till_key')).toBe('new');
  });

  it('returns the saved key, or null without one', () => {
    expect(takeTillKey()).toBeNull();
    localStorage.setItem('aurora_till_key', 'saved');
    expect(takeTillKey()).toBe('saved');
  });
});

describe('POS address', () => {
  it('is saved, read and cleared', () => {
    expect(readPosUrl()).toBeNull();
    savePosUrl('https://pos.test/');
    expect(localStorage.getItem('aurora_till_pos_url')).toBe('https://pos.test/');
    expect(readPosUrl()).toBe('https://pos.test/');
    clearPosUrl();
    expect(readPosUrl()).toBeNull();
  });
});

it('works without storage', () => {
  const refuse = () => {
    throw new Error('storage is blocked');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(refuse);

  window.history.replaceState(null, '', '/till?key=abc');
  expect(takeTillKey()).toBe('abc');
  expect(takeTillKey()).toBeNull();
  expect(readPosUrl()).toBeNull();
  expect(() => savePosUrl('https://pos.test/')).not.toThrow();
  expect(() => clearPosUrl()).not.toThrow();
});
