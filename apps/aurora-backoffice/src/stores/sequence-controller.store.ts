import { defineStore } from 'pinia';
import {
  type BaseSequenceResponse,
  type SequenceResponse,
  deleteSequence,
  getAllSequences,
  getSingleSequence,
  updateSequence,
} from '@gewis/aurora-api-client';

interface SequenceControllerStore {
  sequences: BaseSequenceResponse[];
  loading: boolean;
  loadingFailed: boolean;
}

export const useSequenceControllerStore = defineStore('sequence-controller', {
  state: (): SequenceControllerStore => ({
    sequences: [],
    loading: true,
    loadingFailed: false,
  }),
  getters: {},
  actions: {
    async fetchSequences() {
      const { data } = await getAllSequences();
      this.loadingFailed = !data;
      if (data) this.sequences = data;
    },
    async initPage() {
      this.loading = true;
      try {
        await this.fetchSequences();
      } finally {
        this.loading = false;
      }
    },
    async fetchSequence(id: number): Promise<SequenceResponse | undefined> {
      const { data } = await getSingleSequence({ path: { id } });
      return data || undefined;
    },
    async setEnabled(sequence: BaseSequenceResponse, enabled: boolean) {
      this.loading = true;
      sequence.enabled = enabled;
      try {
        // The list has no cues, but saving replaces all of them
        const current = await this.fetchSequence(sequence.id);
        let saved = false;
        if (current) {
          const { id, ...params } = current;
          const { error } = await updateSequence({ path: { id }, body: { ...params, enabled } });
          saved = !error;
        }
        if (!saved) sequence.enabled = !enabled;
        await this.fetchSequences();
      } finally {
        this.loading = false;
      }
    },
    async deleteSequence(id: number) {
      this.loading = true;
      try {
        await deleteSequence({ path: { id } });
        await this.fetchSequences();
      } finally {
        this.loading = false;
      }
    },
  },
});
