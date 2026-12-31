<template>
  <div
    class="flex flex-row flex-wrap gap-x-3 gap-y-2 items-center"
    :class="{ 'border-b border-surface pb-2': cues.length === 1 }"
  >
    <span class="font-semibold">{{ title }}</span>
    <span class="text-sm text-muted-color">{{ laneName }}</span>
    <div class="ml-auto flex flex-row flex-wrap gap-2 items-center">
      <Button
        icon="pi pi-copy"
        label="Copy"
        severity="secondary"
        size="small"
        text
        title="Copy (Ctrl + C)"
        @click="$emit('copy')"
      />
      <Button
        :disabled="!canPaste"
        icon="pi pi-clipboard"
        label="Paste"
        severity="secondary"
        size="small"
        text
        title="Paste at the playhead (Ctrl + V). Click the ruler to move the playhead."
        @click="$emit('paste')"
      />
      <!-- The key makes it forget the picked group -->
      <Select
        :key="nrPicks"
        aria-label="Copy to group"
        :disabled="groupId === undefined"
        filter
        :model-value="null"
        option-label="name"
        option-value="id"
        :options="otherGroups"
        placeholder="Copy to group"
        size="small"
        :title="groupId === undefined ? 'Only for cues of one lights group' : undefined"
        @update:model-value="pickGroup"
      />
      <Button
        icon="pi pi-trash"
        :label="cues.length === 1 ? 'Delete cue' : 'Delete cues'"
        severity="danger"
        size="small"
        text
        @click="$emit('delete')"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useSubscriberStore } from '@/stores/subscriber.store';
import { getEffectLabel } from '@/utils/effectUtils';
import type { EditorCue } from '@/utils/sequenceUtils';

const props = defineProps<{
  cues: EditorCue[];
  canPaste: boolean;
}>();

const emit = defineEmits<{
  copy: [];
  paste: [];
  copyToGroup: [lightsGroupId: number];
  delete: [];
}>();

const subscriberStore = useSubscriberStore();

const title = computed(() => {
  if (props.cues.length > 1) return `${props.cues.length} cues selected`;
  const { effect } = props.cues[0];
  return effect ? getEffectLabel(effect) : 'New cue';
});

/** Undefined when the cues are in several groups */
const groupId = computed(() => {
  const { lightsGroupId } = props.cues[0];
  return props.cues.every((c) => c.lightsGroupId === lightsGroupId) ? lightsGroupId : undefined;
});

const laneName = computed(() => {
  if (groupId.value === undefined) return '';
  const group = subscriberStore.lightsGroups.find((g) => g.id === groupId.value);
  const name = group?.name ?? `Group ${groupId.value}`;
  return props.cues.length === 1 ? `${name} · ${props.cues[0].kind}` : name;
});

const otherGroups = computed(() =>
  subscriberStore.lightsGroups.filter((g) => g.id !== groupId.value),
);

const nrPicks = ref<number>(0);
const pickGroup = (id: number) => {
  nrPicks.value++;
  emit('copyToGroup', id);
};
</script>

<style scoped></style>
