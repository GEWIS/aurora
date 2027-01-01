import { defineStore } from 'pinia';
import {
  type BaseSequenceResponse,
  type CreateSequenceParams,
  type SequencePlayback,
  type SequencePlaybackResponse,
  type SequenceResponse,
  type StartPreviewParams,
  type UpdatePreviewParams,
  createSequence,
  deleteSequence,
  getAllSequences,
  getSequencePlayback,
  getSingleSequence,
  startPreview,
  stopPreview,
  updatePreview,
  updateSequence,
} from '@gewis/aurora-api-client';
import { useSocketStore } from '@/stores/socket.store';
import { toastError } from '@/utils/toastHandler';

// Lights groups that move to another handler can leave a preview
const PLAYBACK_EVENTS = ['lights_sequence_update', 'handler_lightsgroup_update', 'connect'];

interface SequenceControllerStore {
  sequences: BaseSequenceResponse[];
  loading: boolean;
  loadingFailed: boolean;
  /** What is playing now, at the moment it was received */
  playback: SequencePlayback | null;
  playbackReceivedAt: number;
}

let lastPlaybackRequest = 0;

export const useSequenceControllerStore = defineStore('sequence-controller', {
  state: (): SequenceControllerStore => ({
    sequences: [],
    loading: true,
    loadingFailed: false,
    playback: null,
    playbackReceivedAt: 0,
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
    /**
     * Keep the playback up to date
     * @returns function to stop listening
     */
    listenToPlayback(): () => void {
      const { backofficeSocket } = useSocketStore();
      const update = () => void this.receivePlayback(getSequencePlayback());
      PLAYBACK_EVENTS.forEach((e) => backofficeSocket?.on(e, update));
      update();
      return () => PLAYBACK_EVENTS.forEach((e) => backofficeSocket?.off(e, update));
    },
    async receivePlayback<T extends SequencePlaybackResponse>(
      response: Promise<{ data?: T }>,
    ): Promise<T | undefined> {
      const request = ++lastPlaybackRequest;
      const { data } = await response;
      // Answers can overtake each other
      if (data && request === lastPlaybackRequest) {
        this.playback = data.playback;
        this.playbackReceivedAt = performance.now();
      }
      return data;
    },
    /** Current position in the song that is playing (in ms) */
    getPosition(): number {
      if (!this.playback) return 0;
      const { positionMs, playing } = this.playback;
      return playing ? positionMs + performance.now() - this.playbackReceivedAt : positionMs;
    },
    async startPreview(body: StartPreviewParams): Promise<string | undefined> {
      const result = await this.receivePlayback(startPreview({ body }));
      return result?.previewId;
    },
    async updatePreview(id: string, body: UpdatePreviewParams) {
      await this.receivePlayback(updatePreview({ path: { id }, body }));
    },
    async stopPreview(id: string) {
      // With keepalive, the browser also sends this when the page is closing
      await this.receivePlayback(stopPreview({ path: { id }, keepalive: true }));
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
