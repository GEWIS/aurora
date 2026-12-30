<template>
  <Dialog
    closable
    close-on-escape
    :dt="{ content: { padding: '0.5rem {overlay.modal.padding} {overlay.modal.padding}' } }"
    :header="originalSequence ? 'Change song' : 'New sequence'"
    modal
    :style="{ width: 'min(36rem, 90vw)' }"
    :visible="visible"
    @update:visible="close()"
  >
    <div class="flex flex-col gap-5">
      <div
        v-if="playing"
        class="flex flex-row gap-3 items-center rounded-lg border border-surface p-3"
      >
        <img v-if="playing.cover" alt="" class="w-12 h-12 rounded-md" :src="playing.cover" />
        <div class="flex flex-col grow min-w-0">
          <span class="text-xs text-muted-color">Playing on Spotify now</span>
          <span class="font-semibold truncate">{{ playing.title }}</span>
          <span class="text-sm text-muted-color truncate">{{ playing.artists.join(', ') }}</span>
        </div>
        <Button label="Use" size="small" @click="usePlaying()" />
      </div>

      <div class="flex flex-col gap-1">
        <div class="flex flex-row gap-2">
          <FloatLabel class="grow" variant="on">
            <InputText
              id="sequence-link"
              autocomplete="off"
              class="w-full"
              :invalid="link !== '' && !trackId"
              :model-value="link"
              @keydown.enter="lookUp()"
              @update:model-value="(v) => setLink(v ?? '')"
            />
            <label for="sequence-link">Spotify link</label>
          </FloatLabel>
          <Button
            class="shrink-0"
            :disabled="!trackId"
            label="Look up"
            :loading="lookingUp"
            severity="secondary"
            @click="lookUp()"
          />
        </div>
        <small v-if="link !== '' && !trackId" class="text-red-500" role="alert">
          This is not a link to a song on Spotify.
        </small>
        <small v-else-if="existing" class="text-red-500" role="alert">
          This song already has a sequence.
          <RouterLink
            class="underline"
            :to="{ name: 'lightSequence', params: { id: existing.id } }"
            @click="close()"
          >
            Open it
          </RouterLink>
        </small>
      </div>

      <FloatLabel variant="on">
        <InputText
          id="sequence-title"
          v-model="title"
          autocomplete="off"
          class="w-full"
          maxlength="255"
        />
        <label for="sequence-title">Title</label>
      </FloatLabel>
      <div class="flex flex-row gap-2">
        <FloatLabel class="grow" variant="on">
          <InputText
            id="sequence-artist"
            v-model="artist"
            autocomplete="off"
            class="w-full"
            maxlength="255"
          />
          <label for="sequence-artist">Artist</label>
        </FloatLabel>
        <FloatLabel class="w-32 shrink-0" variant="on">
          <InputText
            id="sequence-length"
            v-model="length"
            autocomplete="off"
            class="w-full"
            :invalid="length !== '' && !durationMs"
          />
          <label for="sequence-length">Length (m:ss)</label>
        </FloatLabel>
      </div>
      <small v-if="length !== '' && !durationMs" class="text-red-500" role="alert">
        Type the length in minutes and seconds, for example 3:42.
      </small>
    </div>
    <template #footer>
      <Button :disabled="saving" label="Cancel" severity="secondary" @click="close()" />
      <Button
        :disabled="!canSave"
        :label="originalSequence ? 'Save' : 'Create'"
        :loading="saving"
        severity="success"
        @click="save()"
      />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  getCurrentSpotifyUser,
  getSpotifyCurrentlyPlaying,
  getSpotifyTrack,
  type SequenceResponse,
  type TrackChangeEvent,
} from '@gewis/aurora-api-client';
import { useSequenceControllerStore } from '@/stores/sequence-controller.store';
import { useSocketStore } from '@/stores/socket.store';
import { formatTrackTime } from '@/utils/formatterUtils';

const MAX_TEXT_LENGTH = 255;
const MAX_DURATION = 2147483647;

const props = defineProps<{
  originalSequence?: SequenceResponse;
  visible: boolean;
}>();

const emit = defineEmits<{
  'update:visible': [visible: boolean];
  saved: [sequence: SequenceResponse];
}>();

const store = useSequenceControllerStore();
const socketStore = useSocketStore();

const playing = ref<TrackChangeEvent>();
const link = ref<string>('');
const title = ref<string>('');
const artist = ref<string>('');
const length = ref<string>('');
const coverUrl = ref<string | null>(null);
const lookingUp = ref<boolean>(false);
const saving = ref<boolean>(false);

/** Track that the filled in details belong to, undefined if they were typed */
let detailsTrackId: string | undefined;
let lastLookUp = 0;

const getTrackId = (value: string) =>
  /(?:^spotify:track:|open\.spotify\.com\/(?:[\w-]+\/)?track\/)([A-Za-z0-9]+)/.exec(
    value.trim(),
  )?.[1];

const trackId = computed(() => getTrackId(link.value));
const trackUri = computed(() => `spotify:track:${trackId.value}`);

const existing = computed(() =>
  store.sequences.find((s) => s.trackUri === trackUri.value && s.id !== props.originalSequence?.id),
);

const durationMs = computed(() => {
  const match = /^(\d+):([0-5]\d)(?:\.(\d{1,3}))?$/.exec(length.value.trim());
  if (!match) return undefined;
  const [, minutes, seconds, fraction = ''] = match;
  const ms = Number(minutes) * 60_000 + Number(seconds) * 1000 + Number(fraction.padEnd(3, '0'));
  return ms <= MAX_DURATION ? ms : undefined;
});

const formatLength = (ms: number) =>
  formatTrackTime(ms) + (ms % 1000 ? `.${(ms % 1000).toString().padStart(3, '0')}` : '');

const canSave = computed(
  () =>
    !!trackId.value &&
    !existing.value &&
    title.value.trim() !== '' &&
    !!durationMs.value &&
    !saving.value,
);

const close = () => {
  if (!saving.value) emit('update:visible', false);
};

const cancelLookUp = () => {
  lastLookUp++;
  lookingUp.value = false;
};

const setLink = (value: string) => {
  const previousId = trackId.value;
  link.value = value;
  if (trackId.value !== previousId) cancelLookUp();

  if (detailsTrackId && trackId.value !== detailsTrackId) {
    title.value = '';
    artist.value = '';
    length.value = '';
    coverUrl.value = null;
    detailsTrackId = undefined;
  }
};

const lookUp = async () => {
  const id = trackId.value;
  if (!id) return;

  const current = ++lastLookUp;
  lookingUp.value = true;
  const { data } = await getSpotifyTrack({ path: { id } });
  if (current !== lastLookUp) return;
  lookingUp.value = false;
  if (!data) return;

  title.value = data.title.slice(0, MAX_TEXT_LENGTH);
  artist.value = data.artist.slice(0, MAX_TEXT_LENGTH);
  length.value = formatLength(data.durationMs);
  coverUrl.value = data.coverUrl;
  detailsTrackId = id;
};

const usePlaying = () => {
  setLink(playing.value!.trackURI!);
  return lookUp();
};

const setPlaying = (events: TrackChangeEvent[]) => {
  playing.value = events.find((t) => getTrackId(t.trackURI ?? ''));
};

const fetchPlaying = async () => {
  playing.value = undefined;
  // Without an active user, asking for the current track can give an error
  const { data: user } = await getCurrentSpotifyUser();
  if (!user?.id) return;

  const { data } = await getSpotifyCurrentlyPlaying();
  // An empty response is parsed as an empty object
  if (Array.isArray(data)) setPlaying(data);
};

watch(
  () => props.visible,
  (visible, _, onCleanup) => {
    if (!visible) return;

    cancelLookUp();
    const original = props.originalSequence;
    link.value = original?.trackUri ?? '';
    title.value = original?.title ?? '';
    artist.value = original?.artist ?? '';
    length.value = original ? formatLength(original.durationMs) : '';
    coverUrl.value = original?.coverUrl ?? null;
    detailsTrackId = trackId.value;
    void store.fetchSequences();
    void fetchPlaying();

    const socket = socketStore.backofficeSocket;
    socket?.on('change_track', setPlaying);
    onCleanup(() => socket?.off('change_track', setPlaying));
  },
);

const save = async () => {
  cancelLookUp();
  saving.value = true;
  const details = {
    trackUri: trackUri.value,
    title: title.value.trim(),
    artist: artist.value.trim(),
    coverUrl: coverUrl.value,
    durationMs: durationMs.value!,
  };
  const sequence = props.originalSequence
    ? await store.updateDetails(props.originalSequence.id, details)
    : await store.createSequence({ ...details, enabled: false, cues: [] });
  saving.value = false;
  if (!sequence) return;

  emit('update:visible', false);
  emit('saved', sequence);
};
</script>

<style scoped></style>
