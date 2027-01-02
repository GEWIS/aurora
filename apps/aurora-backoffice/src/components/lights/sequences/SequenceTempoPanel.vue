<template>
  <div class="flex flex-row flex-wrap gap-x-3 gap-y-2 items-center border-b border-surface pb-2">
    <span class="font-semibold">Tempo</span>
    <span class="text-sm text-muted-color"
      >There is a beat at the start, and it lasts until the next tempo</span
    >
    <div class="ml-auto flex flex-row flex-wrap gap-2 items-center">
      <Button
        icon="pi pi-plus"
        label="Change tempo at playhead"
        severity="secondary"
        size="small"
        text
        title="Click the ruler to move the playhead"
        @click="$emit('split')"
      />
      <Button
        icon="pi pi-trash"
        label="Delete tempo"
        severity="danger"
        size="small"
        text
        @click="$emit('delete')"
      />
    </div>
  </div>
  <div class="flex flex-row flex-wrap gap-3 pt-1">
    <FloatLabel variant="on">
      <InputText id="tempo-start" v-model="start" autocomplete="off" @change="changeTempo()" />
      <label for="tempo-start">Start (m:ss)</label>
    </FloatLabel>
    <FloatLabel variant="on">
      <InputText
        id="tempo-bpm"
        v-model="bpm"
        autocomplete="off"
        inputmode="decimal"
        @change="changeTempo()"
      />
      <label for="tempo-bpm">BPM</label>
    </FloatLabel>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { formatExactTrackTime, parseTrackTime } from '@/utils/formatterUtils';
import type { EditorTempo } from '@/utils/sequenceUtils';
import { toastError } from '@/utils/toastHandler';

const MIN_BPM = 20;
const MAX_BPM = 400;

const props = defineProps<{
  tempo: EditorTempo;
  tempos: EditorTempo[];
  songLength: number;
}>();

const emit = defineEmits<{
  'update:tempo': [tempo: EditorTempo];
  split: [];
  delete: [];
}>();

const start = ref<string>('');
const bpm = ref<string>('');

const resetFields = () => {
  start.value = formatExactTrackTime(props.tempo.timestamp);
  bpm.value = `${props.tempo.bpm}`;
};
watch(() => props.tempo, resetFields, { immediate: true });

const getError = (timestamp: number | undefined, newBpm: number): string => {
  if (timestamp === undefined) return 'Type the start in minutes and seconds, for example 0:04.5.';
  if (timestamp >= props.songLength) return 'The tempo would start after the song.';
  if (props.tempos.some((t) => t.key !== props.tempo.key && t.timestamp === timestamp)) {
    return 'Another tempo already starts at this time.';
  }
  if (!(newBpm >= MIN_BPM && newBpm <= MAX_BPM)) {
    return `Type a BPM from ${MIN_BPM} to ${MAX_BPM}, for example 127.5.`;
  }
  return '';
};

const changeTempo = () => {
  const timestamp = parseTrackTime(start.value);
  const newBpm = Math.round(Number(bpm.value.replace(',', '.')) * 100) / 100;
  const error = getError(timestamp, newBpm);
  if (error) {
    toastError({ title: 'Tempo not changed', body: error });
    resetFields();
    return;
  }
  emit('update:tempo', { ...props.tempo, timestamp: timestamp!, bpm: newBpm });
};
</script>

<style scoped></style>
