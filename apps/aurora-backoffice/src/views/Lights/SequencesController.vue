<template>
  <AppContainer icon="pi-wave-pulse" title="Sequences">
    <template #header>
      <Button
        v-if="isPrivileged"
        icon="pi pi-plus"
        label="New sequence"
        severity="success"
        size="small"
        @click="creating = true"
      />
    </template>
    <DataTable :loading="store.loading" :value="store.sequences">
      <template #empty>
        {{
          store.loadingFailed ? 'The sequences could not be loaded.' : 'There are no sequences yet.'
        }}
      </template>
      <Column header="Song">
        <template #body="{ data: sequence }: { data: BaseSequenceResponse }">
          <RouterLink
            class="flex flex-row gap-3 items-center group"
            :to="{ name: 'lightSequence', params: { id: sequence.id } }"
          >
            <img
              v-if="sequence.coverUrl"
              alt=""
              class="hidden sm:block w-12 h-12 rounded-md shrink-0"
              :src="sequence.coverUrl"
            />
            <span
              v-else
              class="hidden sm:flex w-12 h-12 rounded-md shrink-0 bg-emphasis items-center justify-center"
            >
              <i class="pi pi-headphones text-muted-color" />
            </span>
            <span class="flex flex-col min-w-0">
              <span class="flex flex-row flex-wrap gap-2 items-center">
                <span class="font-semibold wrap-anywhere group-hover:underline">
                  {{ sequence.title }}
                </span>
                <Tag v-if="!sequence.enabled" severity="secondary" value="Draft" />
                <Tag
                  v-if="getPlayingLabel(sequence)"
                  severity="success"
                  :value="getPlayingLabel(sequence)"
                />
              </span>
              <span class="text-sm text-muted-color">
                {{ sequence.artist }}
                <span class="sm:hidden">
                  {{ sequence.artist && '·' }} {{ formatTrackTime(sequence.durationMs) }}
                </span>
              </span>
            </span>
          </RouterLink>
        </template>
      </Column>
      <Column body-class="hidden sm:table-cell" header="Length" header-class="hidden sm:table-cell">
        <template #body="{ data: sequence }: { data: BaseSequenceResponse }">
          {{ formatTrackTime(sequence.durationMs) }}
        </template>
      </Column>
      <Column v-if="isPrivileged" header="Enabled">
        <template #body="{ data: sequence }: { data: BaseSequenceResponse }">
          <ToggleSwitch
            :aria-label="`Enable ${sequence.title}`"
            :disabled="store.loading"
            :model-value="sequence.enabled"
            @update:model-value="(enabled: boolean) => store.setEnabled(sequence, enabled)"
          />
        </template>
      </Column>
      <Column v-if="isPrivileged" header="Actions">
        <template #body="{ data: sequence }: { data: BaseSequenceResponse }">
          <SequenceDeleteButton :sequence="sequence" />
        </template>
      </Column>
    </DataTable>
    <SequenceDialog v-model:visible="creating" @saved="openSequence" />
  </AppContainer>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { BaseSequenceResponse } from '@gewis/aurora-api-client';
import { useSequenceControllerStore } from '@/stores/sequence-controller.store';
import { useAuthStore } from '@/stores/auth.store';
import SequenceDeleteButton from '@/components/lights/sequences/SequenceDeleteButton.vue';
import SequenceDialog from '@/components/lights/sequences/SequenceDialog.vue';
import AppContainer from '@/layout/AppContainer.vue';
import { formatTrackTime } from '@/utils/formatterUtils';

const store = useSequenceControllerStore();
void store.initPage();
onUnmounted(store.listenToPlayback());

const getPlayingLabel = ({ trackUri, enabled }: BaseSequenceResponse) => {
  const { playback } = store;
  if (!playback?.playing || playback.trackUri !== trackUri) return undefined;
  if (playback.preview) return 'Preview';
  return enabled ? 'Playing now' : undefined;
};

const authStore = useAuthStore();
const isPrivileged = computed(() => authStore.isInSecurityGroup('sequences', 'privileged'));

const creating = ref<boolean>(false);

const router = useRouter();
const openSequence = ({ id }: BaseSequenceResponse) =>
  router.push({ name: 'lightSequence', params: { id } });
</script>

<style scoped></style>
