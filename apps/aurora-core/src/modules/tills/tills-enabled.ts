import { FeatureFlagManager, ServerSettingsStore } from '../server-settings';

/**
 * Tills only exist for installations that use SudoSOS
 */
export function tillsEnabled(): boolean {
  const flags = FeatureFlagManager.getInstance();
  return flags.flagIsEnabled('SudoSOS') && flags.flagIsEnabled('SudoSOS.Tills');
}

/**
 * Address of the POS that tills show. Empty if the setting is not a safe address,
 * as the till page puts it in a frame.
 */
export function getTillUrl(): string {
  const value = ServerSettingsStore.getInstance().getSetting('SudoSOS.TillURL') as string;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return '';
  }

  const isLocal =
    process.env.NODE_ENV !== 'production' &&
    url.protocol === 'http:' &&
    url.hostname === 'localhost';
  return url.protocol === 'https:' || isLocal ? url.href : '';
}
