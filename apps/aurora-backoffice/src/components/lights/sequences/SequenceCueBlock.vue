<template>
  <div
    class="absolute inset-y-0.5 rounded border border-surface overflow-clip flex items-center text-xs font-medium"
    :style="{
      left: `calc(${cue.timestamp} * var(--ms-width))`,
      width: `calc(${cue.duration} * var(--ms-width))`,
      background: 'var(--p-content-background)',
    }"
    :title="`${label}\n${formatTime(cue.timestamp)} – ${formatTime(cue.timestamp + cue.duration)}`"
  >
    <svg
      v-if="fade"
      class="absolute inset-0 w-full h-full opacity-30"
      preserveAspectRatio="none"
      viewBox="0 0 100 100"
    >
      <polygon
        :fill="colors[0]"
        :points="fade.points"
        stroke="var(--p-text-muted-color)"
        vector-effect="non-scaling-stroke"
      />
    </svg>
    <span
      class="absolute inset-y-0 left-0 w-1 border-r border-surface"
      :style="{ background: colors[0] ?? 'var(--p-text-muted-color)' }"
    />
    <span
      class="left-0 min-w-0 pl-2.5 flex flex-row gap-1.5 items-center"
      :class="cue.duration >= MIN_STICKY_DURATION ? 'sticky' : 'relative'"
    >
      <span v-if="colors.length > 0" class="flex flex-row shrink-0">
        <span
          v-for="(color, i) in colors.slice(0, 4)"
          :key="i"
          class="w-[12px] h-[12px] -ml-1 first:ml-0 rounded-full"
          :style="{ background: color, boxShadow: '0 0 0 1px var(--p-content-border-color)' }"
        />
      </span>
      <span class="truncate">{{ label }}</span>
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { ColorEffectsStaticColor, type SequenceCueParams } from '@gewis/aurora-api-client';
import { useColorStore } from '@/stores/color.store';
import { getEffectColors, getEffectLabel } from '@/utils/effectUtils';
import { formatTrackTime } from '@/utils/formatterUtils';

// Thousands of sticky elements make scrolling and zooming very slow
const MIN_STICKY_DURATION = 5000;

const props = defineProps<{
  cue: SequenceCueParams;
}>();

const colorStore = useColorStore();

const colors = computed(() =>
  getEffectColors(props.cue.effect).map((c) => colorStore.getHexColor(c)),
);

const fade = computed(() => {
  const { effect, duration } = props.cue;
  if (effect.type !== ColorEffectsStaticColor.STATIC_COLOR) return undefined;

  const { brightenTimeMs, dimTimeMs } = effect.props;
  if (dimTimeMs) {
    return { label: 'fade out', points: `0,0 ${(dimTimeMs / duration) * 100},100 0,100` };
  }
  if (brightenTimeMs) {
    const end = (brightenTimeMs / duration) * 100;
    return { label: 'fade in', points: `0,100 ${end},0 ${Math.max(end, 100)},0 100,100` };
  }
  return undefined;
});

const label = computed(() =>
  [getEffectLabel(props.cue.effect), fade.value?.label].filter(Boolean).join(' · '),
);

const formatTime = (ms: number) => `${formatTrackTime(ms)}.${Math.floor((ms % 1000) / 100)}`;
</script>

<style scoped></style>
