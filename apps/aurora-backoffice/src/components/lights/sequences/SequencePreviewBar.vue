<template>
  <div
    v-if="preview"
    class="flex flex-row flex-wrap gap-x-3 gap-y-1 items-center text-sm"
    role="status"
  >
    <Button
      v-if="editable"
      icon="pi pi-stop"
      label="Stop preview"
      :loading="loading"
      severity="danger"
      size="small"
      @click="$emit('stop')"
    />
    <span v-if="store.playback?.trackUri !== trackUri">Another song is being previewed.</span>
    <template v-else>
      <span v-if="preview.lightsGroupIds.length > 0">
        Preview on <b>{{ getNames(preview.lightsGroupIds) }}</b>
        {{ preview.followsSong ? '· follows Spotify' : '' }}
      </span>
      <span v-if="preview.skippedLightsGroupIds.length > 0" class="text-red-500">
        Not on {{ getNames(preview.skippedLightsGroupIds) }}, used by something else
      </span>
    </template>
  </div>
  <Button
    v-else-if="editable"
    :disabled="!canStart"
    icon="pi pi-play"
    label="Preview on lights"
    :loading="loading"
    severity="secondary"
    size="small"
    title="Starts at the playhead, or follows the song if it is playing on Spotify"
    @click="$emit('start')"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useSequenceControllerStore } from '@/stores/sequence-controller.store';
import { useSubscriberStore } from '@/stores/subscriber.store';

defineProps<{
  trackUri: string;
  editable: boolean;
  canStart: boolean;
  loading: boolean;
}>();

defineEmits<{
  start: [];
  stop: [];
}>();

const store = useSequenceControllerStore();
const subscriberStore = useSubscriberStore();

const preview = computed(() => store.playback?.preview);

const getNames = (ids: number[]) =>
  ids
    .map((id) => subscriberStore.lightsGroups.find((g) => g.id === id)?.name ?? `Group ${id}`)
    .join(', ');
</script>

<style scoped></style>
