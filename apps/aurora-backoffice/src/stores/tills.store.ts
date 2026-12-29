import { defineStore } from 'pinia';
import {
  createTill,
  deleteTill,
  getTillKey,
  getTills,
  reloadTill,
  type TillCreateRequest,
  type TillResponse,
  updateTill,
} from '@gewis/aurora-api-client';
import { useSocketStore } from '@/stores/socket.store';

interface TillsStore {
  tills: TillResponse[];
  /**
   * Keys that are currently visible, by till ID
   */
  keys: Record<number, string>;
  loading: boolean;
}

// One function for all listeners, such that opening the page again does not add another one
const refresh = () => void useTillsStore().getTills();

export const useTillsStore = defineStore('tills', {
  state: (): TillsStore => ({
    tills: [],
    keys: {},
    loading: true,
  }),
  actions: {
    async init(): Promise<void> {
      this.keys = {};
      const socket = useSocketStore().backofficeSocket;
      socket?.off('connect_till', refresh);
      socket?.on('connect_till', refresh);
      await this.getTills();
      this.loading = false;
    },
    async getTills(): Promise<void> {
      const res = await getTills();
      if (res.response?.ok && res.data) this.tills = res.data;
    },
    async createTill(params: TillCreateRequest): Promise<boolean> {
      const res = await createTill({ body: params });
      if (res.response?.ok) await this.getTills();
      return res.response?.ok ?? false;
    },
    async updateTill(id: number, params: TillCreateRequest): Promise<boolean> {
      const res = await updateTill({ path: { id }, body: params });
      if (res.response?.ok) await this.getTills();
      return res.response?.ok ?? false;
    },
    async deleteTill(id: number): Promise<void> {
      const res = await deleteTill({ path: { id } });
      if (res.response?.ok) await this.getTills();
    },
    /**
     * Reload the POS on a till
     * @returns whether the till confirmed
     */
    async reloadTill(id: number, home: boolean): Promise<boolean> {
      const res = await reloadTill({ path: { id }, body: { home } });
      return res.data?.delivered ?? false;
    },
    async showKey(id: number): Promise<void> {
      const res = await getTillKey({ path: { id } });
      if (res.response?.ok && res.data) this.keys[id] = res.data;
    },
    hideKey(id: number): void {
      delete this.keys[id];
    },
  },
});
