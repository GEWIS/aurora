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
        v-if="groupIds.length > 0 || store.playback?.preview"
        :cues="cues"
        :editable="isPrivileged"
        :group-ids="groupIds"
        :playhead="Math.min(playhead, sequence.durationMs)"
        :playing="store.playback?.trackUri === sequence.trackUri"
        :selected-keys="selectedKeys"
        :song-length="sequence.durationMs"
        @add="addCue"
        @change="changeCues"
        @remove-group="removeGroup"
        @seek="(position) => (playhead = position)"
        @select="(keys) => (selectedKeys = keys)"
      >
        <SequencePreviewBar
          :can-start="previewCues.length > 0"
          :editable="isPrivileged"
          :loading="previewLoading"
          :track-uri="sequence.trackUri"
          @start="startPreview"
          @stop="stopPreview(store.playback!.preview!.id)"
        />
      </SequenceTimeline>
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
        class="sticky bottom-0 z-2 max-h-[45vh] overflow-y-auto rounded-lg border border-surface p-4 flex flex-col gap-4"
        :style="{ background: 'var(--p-card-background)' }"
      >
        <SequenceSelectionBar
          v-if="selectedCues.length > 0"
          :can-paste="copiedCues.length > 0"
          :cues="selectedCues"
          @copy="copySelected"
          @copy-to-group="copyToGroup"
          @delete="deleteSelected"
          @paste="paste"
        />
        <SequenceCuePanel
          v-if="selectedCue"
          :key="selectedCue.key"
          :cue="selectedCue"
          :cues="cues"
          :song-length="sequence.durationMs"
          @input-valid="(v) => (panelValid = v)"
          @update:cue="(cue) => changeCues([cue])"
        />
        <span v-else-if="selectedCues.length === 0" class="text-sm text-muted-color">
          Click a cue to change it, or an empty spot in the timeline to add one. Drag a cue to move
          it, or its right edge to change the length. Hold Alt for exact times. Ctrl + click or
          Shift + click selects several cues.
        </span>
      </div>
      <SequenceDialog
        v-model:visible="changingSong"
        :original-sequence="sequence"
        @saved="onSongSaved"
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
import SequencePreviewBar from '@/components/lights/sequences/SequencePreviewBar.vue';
import SequenceSelectionBar from '@/components/lights/sequences/SequenceSelectionBar.vue';
import SequenceTimeline from '@/components/lights/sequences/SequenceTimeline.vue';
import AppContainer from '@/layout/AppContainer.vue';
import { isMovementEffect } from '@/utils/effectUtils';
import { formatExactTrackTime, formatTrackTime } from '@/utils/formatterUtils';
import {
  type EditorCue,
  getFreeSpace,
  isCueComplete,
  isOverlapping,
  isSameLane,
  type LaneKind,
  TIME_STEP,
  toCueParams,
} from '@/utils/sequenceUtils';
import { toastError } from '@/utils/toastHandler';

const NEW_CUE_DURATION = 4000;
const PREVIEW_UPDATE_DELAY = 500;

const props = defineProps<{
  id: string;
}>();

const store = useSequenceControllerStore();
onUnmounted(store.listenToPlayback());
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
const selectedKeys = shallowRef<Set<number>>(new Set());
const copiedCues = shallowRef<EditorCue[]>([]);
const playhead = ref<number>(0);
const panel = ref<HTMLElement>();
const panelValid = ref<boolean>(true);
let nextKey = 0;

const selectedCues = computed(() => cues.value.filter((c) => selectedKeys.value.has(c.key)));
const selectedCue = computed(() =>
  selectedCues.value.length === 1 ? selectedCues.value[0] : undefined,
);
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

watch(
  () => selectedCue.value?.key,
  () => (panelValid.value = true),
  { flush: 'sync' },
);

watch(
  () => selectedCue.value?.key,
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
    selectedKeys.value = new Set();
    copiedCues.value = [];
    playhead.value = 0;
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

const changeCues = (changed: EditorCue[]) => {
  const byKey = new Map(changed.map((c) => [c.key, c]));
  cues.value = cues.value.map((c) => byKey.get(c.key) ?? c);
};

const addCue = (lightsGroupId: number, kind: LaneKind, position: number) => {
  const others = cues.value.filter((c) => isSameLane(c, { lightsGroupId, kind }));
  const { start, end } = getFreeSpace(others, position, sequence.value!.durationMs);
  const timestamp = Math.max(start, Math.floor(position / TIME_STEP) * TIME_STEP);
  if (start > position || timestamp >= end) return;

  const cue: EditorCue = {
    key: nextKey++,
    lightsGroupId,
    kind,
    timestamp,
    duration: Math.min(NEW_CUE_DURATION, end - timestamp),
    ...(kind === 'strobe' && { effect: { type: ColorEffectsStrobe.STROBE, props: {} } }),
  };
  cues.value = [...cues.value, cue];
  selectedKeys.value = new Set([cue.key]);
};

const deleteSelected = () => {
  cues.value = cues.value.filter((c) => !selectedKeys.value.has(c.key));
  selectedKeys.value = new Set();
};

const copySelected = () => {
  copiedCues.value = selectedCues.value;
};

const addCopies = (originals: EditorCue[]): boolean => {
  const copies = originals.map((c) => ({ ...c, key: nextKey++ }));
  const other = cues.value.find((cue) => copies.some((c) => isOverlapping(cue, c)));
  const isAfterEnd = copies.some((c) => c.timestamp + c.duration > sequence.value!.durationMs);
  if (other || isAfterEnd) {
    toastError({
      title: 'Not enough space',
      body: other
        ? `There is another cue from ${formatExactTrackTime(other.timestamp)} to ${formatExactTrackTime(other.timestamp + other.duration)}.`
        : 'The copy would end after the song.',
    });
    return false;
  }
  cues.value = [...cues.value, ...copies];
  groupIds.value = _.union(
    groupIds.value,
    copies.map((c) => c.lightsGroupId),
  );
  selectedKeys.value = new Set(copies.map((c) => c.key));
  return true;
};

const paste = () => {
  if (copiedCues.value.length === 0) return;
  const start = Math.min(...copiedCues.value.map((c) => c.timestamp));
  const end = Math.max(...copiedCues.value.map((c) => c.timestamp + c.duration));
  const delta = playhead.value - start;
  if (addCopies(copiedCues.value.map((c) => ({ ...c, timestamp: c.timestamp + delta })))) {
    playhead.value = end + delta;
  }
};

const copyToGroup = (lightsGroupId: number) => {
  const hasMovingHeads = subscriberStore.movingHeadLightsGroups.some((g) => g.id === lightsGroupId);
  const originals = selectedCues.value.filter((c) => hasMovingHeads || c.kind !== 'movement');
  if (originals.length === 0) {
    toastError({ title: 'Nothing copied', body: 'This lights group has no moving heads.' });
    return;
  }
  addCopies(originals.map((c) => ({ ...c, lightsGroupId })));
};

const confirm = useConfirm();

const removeGroup = (id: number, name: string) => {
  const remove = () => {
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

/** Cues that core accepts, in the form of the API */
const previewCues = computed(() =>
  toCueParams(
    cues.value.filter(
      (c) => isCueComplete(c) && c.timestamp + c.duration <= sequence.value!.durationMs,
    ),
  ),
);
const previewLoading = ref<boolean>(false);
/** The preview that was started on this page, if any. It stops when the page closes */
let previewId: string | undefined;
let unmounted = false;

/** One at a time, because a slow update could overwrite a newer one */
let lastUpdate = Promise.resolve();
const updatePreview = _.debounce(() => {
  lastUpdate = lastUpdate.then(async () => {
    if (!previewId || store.playback?.preview?.id !== previewId) return;
    await store.updatePreview(previewId, {
      durationMs: sequence.value!.durationMs,
      cues: previewCues.value,
    });
  });
}, PREVIEW_UPDATE_DELAY);
watch(cues, updatePreview);

const stopPreview = async (id: string) => {
  previewLoading.value = true;
  await store.stopPreview(id);
  previewLoading.value = false;
};

const stopOwnPreview = () => {
  if (previewId) void store.stopPreview(previewId);
  previewId = undefined;
};
watch(() => props.id, stopOwnPreview);

const startPreview = async () => {
  previewLoading.value = true;
  const { id, trackUri, durationMs } = sequence.value!;
  const submitted = cues.value;
  previewId = await store.startPreview({
    trackUri,
    durationMs,
    positionMs: playhead.value,
    cues: previewCues.value,
  });
  previewLoading.value = false;
  if (unmounted || sequence.value?.id !== id) stopOwnPreview();
  else if (cues.value !== submitted) updatePreview();
};

const onSongSaved = (saved: SequenceResponse) => {
  if (saved.trackUri !== sequence.value?.trackUri) stopOwnPreview();
  sequence.value = saved;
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
    cues: toCueParams(submitted),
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

  const key = e.key.toLowerCase();
  const hasCtrl = e.ctrlKey || e.metaKey;
  if (hasCtrl && key === 's') {
    e.preventDefault();
    void save();
  }

  const target = e.target as HTMLElement;
  if (target.closest('input:not([type="checkbox"])')) return;
  if (!target.closest('[role="combobox"]')) {
    if (key === 'delete') deleteSelected();
    if (key === 'escape') selectedKeys.value = new Set();
  }
  if (hasCtrl && key === 'c' && selectedCues.value.length > 0) copySelected();
  if (hasCtrl && key === 'v') paste();
};

onMounted(() => {
  window.addEventListener('pagehide', stopOwnPreview);
  window.addEventListener('beforeunload', onBeforeUnload);
  window.addEventListener('keydown', onKeyDown);
});
onUnmounted(() => {
  unmounted = true;
  stopOwnPreview();
  window.removeEventListener('pagehide', stopOwnPreview);
  window.removeEventListener('beforeunload', onBeforeUnload);
  window.removeEventListener('keydown', onKeyDown);
});
</script>

<style scoped></style>
