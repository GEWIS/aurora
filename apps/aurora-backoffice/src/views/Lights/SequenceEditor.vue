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
      <div class="flex flex-row flex-wrap gap-x-4 gap-y-2 items-center justify-between">
        <div class="flex flex-row gap-2 items-center text-muted-color">
          {{ [sequence.artist, formatTrackTime(sequence.durationMs)].filter(Boolean).join(' · ') }}
          <Tag v-if="!sequence.enabled" severity="secondary" value="Draft" />
          <Button
            v-if="isPrivileged"
            aria-label="Change song"
            :disabled="saving"
            icon="pi pi-pencil"
            severity="secondary"
            size="small"
            text
            title="Change song"
            @click="changingSong = true"
          />
        </div>
        <div v-if="isPrivileged" class="flex flex-row flex-wrap gap-x-4 gap-y-2 items-center">
          <span v-if="nrIncomplete > 0" class="text-sm text-red-500">
            {{ nrIncomplete === 1 ? '1 cue is' : `${nrIncomplete} cues are` }} not complete
          </span>
          <span v-else-if="nrAfterEnd > 0" class="text-sm text-red-500">
            {{ nrAfterEnd === 1 ? '1 cue ends' : `${nrAfterEnd} cues end` }} after the song
          </span>
          <span v-else-if="isDirty" class="text-sm text-muted-color">Unsaved changes</span>
          <div class="flex flex-row gap-2 items-center">
            <ToggleSwitch
              :disabled="saving"
              input-id="sequence-enabled"
              :model-value="sequence.enabled"
              @update:model-value="setEnabled"
            />
            <label for="sequence-enabled">Enabled</label>
          </div>
          <Button
            :disabled="!canSave"
            label="Save"
            :loading="saving"
            severity="success"
            size="small"
            @click="save()"
          />
        </div>
      </div>
      <span v-if="groupIds.length === 0" class="text-muted-color">
        This sequence has no cues yet.
        <template v-if="isPrivileged">Add a lights group to start.</template>
      </span>
      <SequenceTimeline
        v-if="groupIds.length > 0"
        :cues="cues"
        :editable="isPrivileged"
        :group-ids="groupIds"
        :selected-key="selectedKey"
        :song-length="sequence.durationMs"
        @add="addCue"
        @remove-group="removeGroup"
        @select="(key) => (selectedKey = key)"
      />
      <Select
        v-if="isPrivileged && availableGroups.length > 0"
        aria-label="Add lights group"
        class="w-56"
        filter
        :model-value="null"
        option-label="name"
        option-value="id"
        :options="availableGroups"
        placeholder="Add lights group"
        size="small"
        @update:model-value="(id: number) => groupIds.push(id)"
      />
      <div
        v-if="isPrivileged && groupIds.length > 0"
        ref="panel"
        class="sticky bottom-0 z-2 max-h-[45vh] overflow-y-auto rounded-lg border border-surface p-4"
        :style="{ background: 'var(--p-card-background)' }"
      >
        <SequenceCuePanel
          v-if="selectedCue"
          :key="selectedCue.key"
          :cue="selectedCue"
          :cues="cues"
          :song-length="sequence.durationMs"
          @delete="deleteSelected()"
          @input-valid="(v) => (panelValid = v)"
          @update:cue="(cue) => (cues = cues.map((c) => (c.key === cue.key ? cue : c)))"
        />
        <span v-else class="text-sm text-muted-color">
          Click a cue to change it, or an empty spot in the timeline to add one.
        </span>
      </div>
      <SequenceDialog
        v-model:visible="changingSong"
        :original-sequence="sequence"
        @saved="(s) => (sequence = s)"
      />
    </div>
  </AppContainer>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router';
import { useConfirm } from 'openvue/useconfirm';
import _ from 'lodash';
import { ColorEffectsStrobe, type SequenceResponse } from '@gewis/aurora-api-client';
import { useSequenceControllerStore } from '@/stores/sequence-controller.store';
import { useAuthStore } from '@/stores/auth.store';
import { useSubscriberStore } from '@/stores/subscriber.store';
import SequenceCuePanel from '@/components/lights/sequences/SequenceCuePanel.vue';
import SequenceDialog from '@/components/lights/sequences/SequenceDialog.vue';
import SequenceTimeline from '@/components/lights/sequences/SequenceTimeline.vue';
import AppContainer from '@/layout/AppContainer.vue';
import { isMovementEffect } from '@/utils/effectUtils';
import { formatTrackTime } from '@/utils/formatterUtils';
import { type EditorCue, isCueComplete, isSameLane, type LaneKind } from '@/utils/sequenceUtils';

const NEW_CUE_DURATION = 4000;
const NEW_CUE_STEP = 500;

const props = defineProps<{
  id: string;
}>();

const store = useSequenceControllerStore();
const subscriberStore = useSubscriberStore();

const authStore = useAuthStore();
const isPrivileged = computed(() => authStore.isInSecurityGroup('sequences', 'privileged'));

const loading = ref<boolean>(true);
const saving = ref<boolean>(false);
const sequence = ref<SequenceResponse>();
const changingSong = ref<boolean>(false);

const cues = shallowRef<EditorCue[]>([]);
const savedCues = shallowRef<EditorCue[]>([]);
const groupIds = ref<number[]>([]);
const selectedKey = ref<number>();
const panel = ref<HTMLElement>();
const panelValid = ref<boolean>(true);
let nextKey = 0;

const selectedCue = computed(() => cues.value.find((c) => c.key === selectedKey.value));
const isDirty = computed(() => !_.isEqual(cues.value, savedCues.value));
const nrIncomplete = computed(() => cues.value.filter((c) => !isCueComplete(c)).length);
const nrAfterEnd = computed(() => {
  const songLength = sequence.value?.durationMs ?? 0;
  return cues.value.filter((c) => c.timestamp + c.duration > songLength).length;
});
const canSave = computed(
  () =>
    !saving.value &&
    nrIncomplete.value === 0 &&
    nrAfterEnd.value === 0 &&
    (!selectedCue.value || panelValid.value),
);
const availableGroups = computed(() =>
  subscriberStore.lightsGroups.filter((g) => !groupIds.value.includes(g.id)),
);

watch(selectedKey, () => (panelValid.value = true), { flush: 'sync' });

watch(
  selectedKey,
  async () => {
    await nextTick();
    // The panel grows over the lowest lanes, so it can cover the cue that was clicked
    const cue = document.querySelector('.lane [aria-pressed="true"]');
    if (!cue || !panel.value) return;
    const covered = cue.getBoundingClientRect().bottom - panel.value.getBoundingClientRect().top;
    if (covered > 0) window.scrollBy({ top: covered + 8 });
  },
  { flush: 'post' },
);

watch(
  () => props.id,
  async (id) => {
    loading.value = true;
    changingSong.value = false;
    sequence.value = undefined;
    cues.value = [];
    savedCues.value = [];
    selectedKey.value = undefined;
    const result = await store.fetchSequence(Number(id));
    if (id !== props.id) return;
    sequence.value = result;
    cues.value = (result?.cues ?? []).map((c): EditorCue => {
      const colorKind = c.effect.type === ColorEffectsStrobe.STROBE ? 'strobe' : 'color';
      return {
        ...c,
        key: nextKey++,
        kind: isMovementEffect(c.effect) ? 'movement' : colorKind,
      };
    });
    savedCues.value = cues.value;
    groupIds.value = [...new Set(cues.value.map((c) => c.lightsGroupId))];
    loading.value = false;
  },
  { immediate: true },
);

const addCue = (lightsGroupId: number, kind: LaneKind, position: number) => {
  const others = cues.value.filter((c) => isSameLane(c, { lightsGroupId, kind }));
  const start = Math.max(
    0,
    ...others.filter((c) => c.timestamp <= position).map((c) => c.timestamp + c.duration),
  );
  if (start > position) return;

  const end = Math.min(
    sequence.value!.durationMs,
    ...others.filter((c) => c.timestamp > position).map((c) => c.timestamp),
  );
  const timestamp = Math.max(start, Math.floor(position / NEW_CUE_STEP) * NEW_CUE_STEP);
  if (timestamp >= end) return;

  const cue: EditorCue = {
    key: nextKey++,
    lightsGroupId,
    kind,
    timestamp,
    duration: Math.min(NEW_CUE_DURATION, end - timestamp),
    ...(kind === 'strobe' && { effect: { type: ColorEffectsStrobe.STROBE, props: {} } }),
  };
  cues.value = [...cues.value, cue];
  selectedKey.value = cue.key;
};

const deleteSelected = () => {
  cues.value = cues.value.filter((c) => c.key !== selectedKey.value);
  selectedKey.value = undefined;
};

const confirm = useConfirm();

const removeGroup = (id: number, name: string) => {
  const remove = () => {
    if (selectedCue.value?.lightsGroupId === id) selectedKey.value = undefined;
    cues.value = cues.value.filter((c) => c.lightsGroupId !== id);
    groupIds.value = groupIds.value.filter((g) => g !== id);
  };

  const nrCues = cues.value.filter((c) => c.lightsGroupId === id).length;
  if (nrCues === 0) {
    remove();
    return;
  }
  confirm.require({
    message: `This also removes ${nrCues === 1 ? 'its cue' : `its ${nrCues} cues`} from this sequence.`,
    header: `Remove "${name}"?`,
    rejectLabel: 'Cancel',
    acceptLabel: 'Remove',
    accept: remove,
  });
};

const save = async () => {
  // Fields only pass on their value when they lose focus
  const focused = document.activeElement as HTMLElement | null;
  focused?.blur();
  await nextTick();
  focused?.focus();
  if (!canSave.value || !isDirty.value) return;

  saving.value = true;
  const { id, ...params } = sequence.value!;
  const submitted = cues.value;
  const result = await store.saveSequence(id, {
    ...params,
    cues: submitted.map(({ lightsGroupId, timestamp, duration, effect }) => ({
      lightsGroupId,
      timestamp,
      duration,
      effect: effect!,
    })),
  });
  saving.value = false;
  if (!result || sequence.value?.id !== id) return;
  sequence.value = result;
  savedCues.value = submitted;
};

const setEnabled = async (enabled: boolean) => {
  saving.value = true;
  await store.setEnabled(sequence.value!, enabled);
  saving.value = false;
};

const confirmLeave = () =>
  !isDirty.value ||
  new Promise<boolean>((resolve) => {
    confirm.require({
      message: 'Your changes to this sequence are not saved.',
      header: 'Leave without saving?',
      rejectLabel: 'Stay',
      acceptLabel: 'Leave',
      accept: () => resolve(true),
      reject: () => resolve(false),
      onHide: () => resolve(false),
    });
  });
onBeforeRouteLeave(confirmLeave);
onBeforeRouteUpdate(confirmLeave);

const onBeforeUnload = (e: BeforeUnloadEvent) => {
  if (isDirty.value) e.preventDefault();
};

const onKeyDown = (e: KeyboardEvent) => {
  if (!isPrivileged.value || document.querySelector('.p-dialog')) return;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    void save();
  }
  if (e.key === 'Delete' && !(e.target as HTMLElement).closest('input, [role="combobox"]')) {
    deleteSelected();
  }
};

onMounted(() => {
  window.addEventListener('beforeunload', onBeforeUnload);
  window.addEventListener('keydown', onKeyDown);
});
onUnmounted(() => {
  window.removeEventListener('beforeunload', onBeforeUnload);
  window.removeEventListener('keydown', onKeyDown);
});
</script>

<style scoped></style>
