<template>
  <div class="flex flex-col gap-2">
    <div class="flex flex-row gap-1 items-center justify-end">
      <span class="text-sm text-muted-color mr-1">Zoom</span>
      <Button
        aria-label="Zoom out"
        :disabled="pixelsPerSecond <= MIN_ZOOM"
        icon="pi pi-search-minus"
        severity="secondary"
        size="small"
        title="Zoom out"
        @click="zoom(0.5)"
      />
      <Button
        aria-label="Zoom in"
        :disabled="pixelsPerSecond >= MAX_ZOOM"
        icon="pi pi-search-plus"
        severity="secondary"
        size="small"
        title="Zoom in"
        @click="zoom(2)"
      />
    </div>
    <div class="flex flex-row rounded-lg border border-surface overflow-hidden">
      <div class="w-24 sm:w-56 shrink-0 border-r border-surface">
        <div class="h-8 border-b border-surface" />
        <div
          v-for="group in groups"
          :key="group.id"
          class="py-2 flex flex-col gap-1 border-b last:border-b-0 border-surface"
        >
          <div
            v-for="(lane, index) in group.lanes"
            :key="lane.kind"
            class="px-3 flex flex-col sm:flex-row sm:items-center justify-between"
            :class="lane.height"
          >
            <span class="truncate text-sm font-semibold" :title="group.name">
              {{ index === 0 ? group.name : '' }}
            </span>
            <span class="text-xs text-muted-color">{{ lane.label }}</span>
          </div>
        </div>
      </div>
      <div
        ref="scroller"
        class="flex-1 overflow-x-auto"
        :style="{
          '--ms-width': `${pixelsPerSecond / 1000}px`,
          '--mark-width': `${markInterval * pixelsPerSecond}px`,
        }"
      >
        <div class="w-max">
          <div class="relative h-8 border-b border-surface" :style="{ width: `${width}px` }">
            <span
              v-for="mark in marks"
              :key="mark"
              class="absolute inset-y-0 pl-1 border-l border-surface text-xs text-muted-color"
              :style="{ left: `${mark * pixelsPerSecond}px` }"
            >
              {{ formatTrackTime(mark * 1000) }}
            </span>
          </div>
          <div
            v-for="group in groups"
            :key="group.id"
            class="py-2 flex flex-col gap-1 border-b last:border-b-0 border-surface"
          >
            <div
              v-for="lane in group.lanes"
              :key="lane.kind"
              class="lane relative bg-emphasis"
              :class="lane.height"
              :style="{ width: `${width}px` }"
            >
              <SequenceCueBlock v-for="cue in lane.cues" :key="cue.timestamp" :cue="cue" />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { ColorEffectsStrobe, type SequenceCueParams } from '@gewis/aurora-api-client';
import SequenceCueBlock from '@/components/lights/sequences/SequenceCueBlock.vue';
import { useSubscriberStore } from '@/stores/subscriber.store';
import { isMovementEffect } from '@/utils/effectUtils';
import { formatTrackTime } from '@/utils/formatterUtils';

const MIN_ZOOM = 2.5;
const MAX_ZOOM = 160;
const MIN_MARK_WIDTH = 60;
const MARK_INTERVALS = [1, 5, 10, 30, 60];

const props = defineProps<{
  cues: SequenceCueParams[];
  songLength: number;
}>();

const subscriberStore = useSubscriberStore();

const scroller = ref<HTMLElement>();
const pixelsPerSecond = ref<number>(20);

const width = computed(() => (props.songLength / 1000) * pixelsPerSecond.value);
const markInterval = computed(() =>
  MARK_INTERVALS.find((s) => s * pixelsPerSecond.value >= MIN_MARK_WIDTH)!,
);
const marks = computed(() =>
  Array.from(
    { length: Math.ceil(props.songLength / 1000 / markInterval.value) },
    (_, i) => i * markInterval.value,
  ),
);

const zoom = async (factor: number) => {
  const { scrollLeft, clientWidth } = scroller.value!;
  const center = clientWidth / 2;
  pixelsPerSecond.value *= factor;
  await nextTick();
  scroller.value!.scrollLeft = (scrollLeft + center) * factor - center;
};

const groups = computed(() => {
  const cuesByGroup = new Map<number, SequenceCueParams[]>();
  props.cues.forEach((cue) => {
    const cues = cuesByGroup.get(cue.lightsGroupId);
    if (cues) cues.push(cue);
    else cuesByGroup.set(cue.lightsGroupId, [cue]);
  });

  return [...cuesByGroup]
    .sort(([a], [b]) => a - b)
    .map(([id, cues]) => {
      const isStrobe = (c: SequenceCueParams) => c.effect.type === ColorEffectsStrobe.STROBE;
      const movement = cues.filter((c) => isMovementEffect(c.effect));
      const hasMovement =
        movement.length > 0 || subscriberStore.movingHeadLightsGroups.some((g) => g.id === id);
      return {
        id,
        name: subscriberStore.lightsGroups.find((g) => g.id === id)?.name ?? `Group ${id}`,
        lanes: [
          {
            kind: 'color',
            label: 'Color',
            height: 'h-9',
            cues: cues.filter((c) => !isStrobe(c) && !isMovementEffect(c.effect)),
          },
          ...(hasMovement
            ? [{ kind: 'movement', label: 'Movement', height: 'h-9', cues: movement }]
            : []),
          { kind: 'strobe', label: 'Strobe', height: 'h-6', cues: cues.filter(isStrobe) },
        ],
      };
    });
});
</script>

<style scoped>
.lane {
  background-image: linear-gradient(to right, var(--p-content-border-color) 1px, transparent 1px);
  background-size: var(--mark-width) 100%;
}
</style>
