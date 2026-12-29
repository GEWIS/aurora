import { defineStore } from 'pinia';
import {
  clearSettingsFile,
  type FeatureFlagResponse,
  type ISettings,
  setSetting,
  setSettingFile,
} from '@gewis/aurora-api-client';
import { getFeatureFlags, getSettings } from '@gewis/aurora-api-client';
import { useSocketStore } from '@/stores/socket.store';

/**
 * Time to wait for more changes before refreshing, such that a burst of
 * changes (e.g. typing in a text setting) results in a single refresh
 */
const REFRESH_DEBOUNCE_MS = 500;
let refreshTimeout: ReturnType<typeof setTimeout> | undefined;

interface ServerSettingsStore {
  serverSettings?: ISettings;
  featureFlags: FeatureFlagResponse;
  loading: boolean;
}

export const useServerSettingsStore = defineStore('server-settings', {
  state: (): ServerSettingsStore => ({
    serverSettings: undefined,
    featureFlags: [],
    loading: true,
  }),
  getters: {
    amountOfPosterScreenHandlers: (state) => {
      return state.featureFlags.filter((f) => f.key.includes('PosterScreenHandler') && f.value)
        .length;
    },
    tillsEnabled: (state): boolean => {
      const isOn = (key: keyof ISettings) =>
        state.featureFlags.some((f) => f.key === key && f.value);
      return isOn('SudoSOS') && isOn('SudoSOS.Tills');
    },
  },
  actions: {
    async initFeatureFlags(): Promise<void> {
      const res = await getFeatureFlags();
      if (res && res.data) this.featureFlags = res.data;
      this.loading = false;
    },
    async initSettings(): Promise<void> {
      this.loading = true;
      const res = await getSettings();
      if (res && res.data) this.serverSettings = res.data;
      this.loading = false;
    },
    /**
     * Keep the settings in sync with changes made elsewhere (other users, shortcuts, timed events)
     */
    listen(): void {
      const socketStore = useSocketStore();
      socketStore.backofficeSocket?.on('server_settings_update', () => {
        clearTimeout(refreshTimeout);
        refreshTimeout = setTimeout(() => void this.refresh(), REFRESH_DEBOUNCE_MS);
      });
    },
    async refresh(): Promise<void> {
      const flags = await getFeatureFlags();
      if (flags.data) this.featureFlags = flags.data;

      // Only users that are allowed to see the settings have loaded them
      if (!this.serverSettings) return;
      const settings = await getSettings();
      if (settings.data) this.serverSettings = settings.data;
    },
    isFeatureFlag(setting: keyof ISettings): boolean {
      return this.featureFlags.some((f) => f.key === setting);
    },
    featureEnabled(setting: keyof ISettings): boolean {
      const match = this.featureFlags.find((f) => f.key === setting);
      if (!match) return true;
      return match.value;
    },
    async setSetting(setting: keyof ISettings, value: ISettings[keyof ISettings]): Promise<void> {
      if (!this.serverSettings) return;

      this.loading = true;
      await setSetting({ body: { key: setting, value } });
      this.serverSettings[setting] = value as never;
      this.loading = false;
    },
    async setSettingFile(setting: keyof ISettings, file: Blob): Promise<void> {
      if (!this.serverSettings) return;

      this.loading = true;
      const res = await setSettingFile({ body: { key: setting, file } });
      if (res.response?.ok && res.data) {
        this.serverSettings[setting] = res.data.value as never;
      }
      this.loading = false;
    },
    async clearSettingFile(setting: keyof ISettings): Promise<void> {
      if (!this.serverSettings) return;

      this.loading = true;
      const res = await clearSettingsFile({ body: { key: setting } });
      if (res.response?.ok && res.data) {
        this.serverSettings[setting] = res.data.value as never;
      }
      this.loading = false;
    },
  },
});
