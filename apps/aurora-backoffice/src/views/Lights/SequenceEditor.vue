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
        <Button
          v-if="isPrivileged"
          aria-label="Change song"
          icon="pi pi-pencil"
          severity="secondary"
          size="small"
          text
          title="Change song"
          @click="changingSong = true"
        />
      </div>
      <SequenceTimeline
        v-if="sequence.cues.length > 0"
        :cues="sequence.cues"
        :song-length="sequence.durationMs"
      />
      <span v-else class="text-muted-color">This sequence has no cues yet.</span>
      <SequenceDialog
        v-model:visible="changingSong"
        :original-sequence="sequence"
        @saved="(s) => (sequence = s)"
      />
    </div>
  </AppContainer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { SequenceResponse } from '@gewis/aurora-api-client';
import { useSequenceControllerStore } from '@/stores/sequence-controller.store';
import { useAuthStore } from '@/stores/auth.store';
import SequenceDialog from '@/components/lights/sequences/SequenceDialog.vue';
import SequenceTimeline from '@/components/lights/sequences/SequenceTimeline.vue';
import AppContainer from '@/layout/AppContainer.vue';
import { formatTrackTime } from '@/utils/formatterUtils';

const props = defineProps<{
  id: string;
}>();

const store = useSequenceControllerStore();

const authStore = useAuthStore();
const isPrivileged = computed(() => authStore.isInSecurityGroup('sequences', 'privileged'));

const loading = ref<boolean>(true);
const sequence = ref<SequenceResponse>();
const changingSong = ref<boolean>(false);

watch(
  () => props.id,
  async (id) => {
    loading.value = true;
    changingSong.value = false;
    const result = await store.fetchSequence(Number(id));
    if (id !== props.id) return;
    sequence.value = result;
    loading.value = false;
  },
  { immediate: true },
);
</script>

<style scoped></style>
