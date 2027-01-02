<template>
  <div
    aria-label="Tempo"
    class="relative h-7 border-b border-surface"
    :class="{ 'cursor-copy': editable }"
    role="group"
    :style="{ width: `calc(${songLength} * var(--ms-width))` }"
    :title="editable ? 'Click to add a tempo' : undefined"
    @click="$emit('add', $event)"
  >
    <button
      v-for="(tempo, i) in tempos"
      :key="tempo.key"
      :aria-pressed="tempo.key === selectedKey"
      class="absolute inset-y-0.5 min-w-4 rounded border border-surface overflow-clip flex items-center text-xs font-medium enabled:cursor-pointer"
      :class="{ 'z-1 outline-2 outline-primary': tempo.key === selectedKey }"
      :disabled="!editable"
      :style="{
        left: `calc(${tempo.timestamp} * var(--ms-width))`,
        width: `calc(${(tempos[i + 1]?.timestamp ?? songLength) - tempo.timestamp} * var(--ms-width))`,
        background: 'var(--p-content-background)',
      }"
      :title="`${tempo.bpm} BPM from ${formatExactTrackTime(tempo.timestamp)}`"
      type="button"
      @click.stop="$emit('select', tempo.key)"
    >
      <span class="sticky left-0 px-2 truncate">{{ tempo.bpm }} BPM</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { formatExactTrackTime } from '@/utils/formatterUtils';
import type { EditorTempo } from '@/utils/sequenceUtils';

defineProps<{
  tempos: EditorTempo[];
  selectedKey?: number;
  songLength: number;
  editable: boolean;
}>();

defineEmits<{
  add: [event: MouseEvent];
  select: [key: number];
}>();
</script>

<style scoped></style>
