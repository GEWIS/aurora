<template>
  <FloatLabel variant="on">
    <InputText
      id="cue-start"
      v-model="start"
      autocomplete="off"
      class="w-full"
      @change="changeTimes()"
    />
    <label for="cue-start">Start (m:ss)</label>
  </FloatLabel>
  <FloatLabel variant="on">
    <InputText
      id="cue-length"
      v-model="length"
      autocomplete="off"
      class="w-full"
      @change="changeTimes()"
    />
    <label for="cue-length">Length (m:ss)</label>
  </FloatLabel>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { formatExactTrackTime, parseTrackTime } from '@/utils/formatterUtils';
import { type EditorCue, isSameLane } from '@/utils/sequenceUtils';
import { toastError } from '@/utils/toastHandler';

const props = defineProps<{
  cue: EditorCue;
  cues: EditorCue[];
  songLength: number;
}>();

const emit = defineEmits<{
  change: [timestamp: number, duration: number];
}>();

const start = ref<string>('');
const length = ref<string>('');

const resetTimes = () => {
  start.value = formatExactTrackTime(props.cue.timestamp);
  length.value = formatExactTrackTime(props.cue.duration);
};
watch(() => [props.cue.timestamp, props.cue.duration], resetTimes, { immediate: true });

const getTimesError = (timestamp?: number, duration?: number): string => {
  if (timestamp === undefined || !duration) return 'Type minutes and seconds, for example 0:04.5.';

  const end = timestamp + duration;
  if (end > props.songLength) {
    return `The cue would end after the song, which is ${formatExactTrackTime(props.songLength)} long.`;
  }
  const other = props.cues.find(
    (c) =>
      c.key !== props.cue.key &&
      isSameLane(c, props.cue) &&
      c.timestamp < end &&
      timestamp < c.timestamp + c.duration,
  );
  return other
    ? `There is another cue from ${formatExactTrackTime(other.timestamp)} to ${formatExactTrackTime(other.timestamp + other.duration)}.`
    : '';
};

const changeTimes = () => {
  const timestamp = parseTrackTime(start.value);
  const duration = parseTrackTime(length.value);
  const error = getTimesError(timestamp, duration);
  if (error) {
    toastError({ title: 'Time not changed', body: error });
    resetTimes();
    return;
  }
  emit('change', timestamp!, duration!);
};
</script>

<style scoped></style>
