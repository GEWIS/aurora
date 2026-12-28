import 'reflect-metadata';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ServerSettingsStore from '../server-settings/server-settings-store';
import { getTillUrl, tillsEnabled } from './tills-enabled';

let settings: Record<string, unknown> = {};

// FeatureFlagManager keeps the store it is created with, so all tests share one mock
vi.spyOn(ServerSettingsStore, 'getInstance').mockReturnValue({
  getSetting: (key: string) => settings[key],
} as unknown as ServerSettingsStore);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('tillsEnabled', () => {
  it.each([
    [true, true, true],
    [true, false, false],
    [false, true, false],
  ])('SudoSOS=%s and Tills=%s gives %s', (sudosos, tills, expected) => {
    settings = { SudoSOS: sudosos, 'SudoSOS.Tills': tills };
    expect(tillsEnabled()).toBe(expected);
  });
});

describe('getTillUrl', () => {
  it.each([
    ['https://pos.sudosos.gewis.nl', 'production', 'https://pos.sudosos.gewis.nl/'],
    ['http://localhost:5274', 'development', 'http://localhost:5274/'],
    ['http://localhost:5274', 'production', ''],
    ['http://pos.sudosos.gewis.nl', 'production', ''],
    ['javascript:alert(1)', 'development', ''],
    ['not an address', 'production', ''],
    ['', 'production', ''],
  ])('reads "%s" in %s as "%s"', (value, env, expected) => {
    vi.stubEnv('NODE_ENV', env);
    settings = { 'SudoSOS.TillURL': value };
    expect(getTillUrl()).toBe(expected);
  });
});
