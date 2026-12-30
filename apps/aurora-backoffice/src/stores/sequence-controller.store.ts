import { defineStore } from 'pinia';
import {
  type BaseSequenceResponse,
  type CreateSequenceParams,
  type SequenceResponse,
  createSequence,
  deleteSequence,
  getAllSequences,
  getSingleSequence,
  updateSequence,
} from '@gewis/aurora-api-client';
import { toastError } from '@/utils/toastHandler';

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
    async createSequence(body: CreateSequenceParams): Promise<SequenceResponse | undefined> {
      const { data } = await createSequence({ body });
      return data;
    },
    async saveSequence(
      id: number,
      body: CreateSequenceParams,
    ): Promise<SequenceResponse | undefined> {
      const { data } = await updateSequence({ path: { id }, body });
      return data;
    },
    async updateDetails(
      sequenceId: number,
      changes: Partial<Omit<CreateSequenceParams, 'cues'>>,
    ): Promise<SequenceResponse | undefined> {
      // Saving replaces all cues, so they have to be sent as well
      const current = await this.fetchSequence(sequenceId);
      if (!current) {
        toastError({
          title: 'Not saved',
          body: 'This sequence could not be loaded. It may have been deleted.',
        });
        return undefined;
      }

      const { id, ...params } = current;
      return this.saveSequence(id, { ...params, ...changes });
    },
    async setEnabled(sequence: BaseSequenceResponse, enabled: boolean) {
      this.loading = true;
      sequence.enabled = enabled;
      try {
        const saved = await this.updateDetails(sequence.id, { enabled });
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
