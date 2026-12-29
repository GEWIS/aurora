<template>
  <AppContainer class="wrap-anywhere" icon="pi-wave-pulse" :title="sequence?.title ?? 'Sequence'">
    <template #header>
      <Button
        as="router-link"
        class="whitespace-nowrap"
        icon="pi pi-arrow-left"
        label="All sequences"
        severity="secondary"
        size="small"
        :to="{ name: 'lightSequences' }"
      />
    </template>
    <ProgressSpinner v-if="loading" />
    <Message v-else-if="!sequence" severity="error">
      This sequence could not be loaded. It may have been deleted.
    </Message>
    <div v-else class="flex flex-col gap-4">
      <div class="flex flex-row gap-2 items-center text-muted-color">
        {{ [sequence.artist, formatTrackTime(sequence.durationMs)].filter(Boolean).join(' · ') }}
        <Tag v-if="!sequence.enabled" severity="secondary" value="Draft" />
      </div>
      <SequenceTimeline
        v-if="sequence.cues.length > 0"
        :cues="sequence.cues"
        :song-length="sequence.durationMs"
      />
      <span v-else class="text-muted-color">This sequence has no cues yet.</span>
    </div>
  </AppContainer>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import type { SequenceResponse } from '@gewis/aurora-api-client';
import { useSequenceControllerStore } from '@/stores/sequence-controller.store';
import SequenceTimeline from '@/components/lights/sequences/SequenceTimeline.vue';
import AppContainer from '@/layout/AppContainer.vue';
import { formatTrackTime } from '@/utils/formatterUtils';

const store = useSequenceControllerStore();
const route = useRoute();

const loading = ref<boolean>(true);
const sequence = ref<SequenceResponse>();

void store
  .fetchSequence(Number(route.params.id))
  .then((s) => (sequence.value = s))
  .finally(() => (loading.value = false));
</script>

<style scoped></style>
