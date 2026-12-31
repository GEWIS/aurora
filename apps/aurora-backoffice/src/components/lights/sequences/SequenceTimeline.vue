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
        title="Zoom out (Ctrl + scroll)"
        @click="zoom(0.5)"
      />
      <Button
        aria-label="Zoom in"
        :disabled="pixelsPerSecond >= MAX_ZOOM"
        icon="pi pi-search-plus"
        severity="secondary"
        size="small"
        title="Zoom in (Ctrl + scroll)"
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
            class="px-3 flex justify-between"
            :class="[
              lane.height,
              index === 0 ? 'flex-col sm:flex-row sm:items-center' : 'flex-row items-center',
            ]"
          >
            <span v-if="index === 0" class="truncate text-sm font-semibold" :title="group.name">
              {{ group.name }}
            </span>
            <Button
              v-if="editable && index === group.lanes.length - 1"
              :aria-label="`Remove ${group.name}`"
              class="p-0! w-5! h-5!"
              icon="pi pi-trash text-xs!"
              severity="secondary"
              text
              title="Remove lights group"
              @click="$emit('removeGroup', group.id, group.name)"
            />
            <span class="text-xs text-muted-color" :class="{ 'ml-auto': index > 0 }">
              {{ lane.label }}
            </span>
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
        @wheel="onWheel"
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
              :aria-label="`${group.name}, ${lane.label}`"
              class="lane relative bg-emphasis select-none"
              :class="[lane.height, { 'cursor-copy': editable }]"
              role="group"
              :style="{ width: `${width}px` }"
              @click="(e) => onLaneClick(e, group.id, lane.kind)"
              @focusin="selectCue"
              @lostpointercapture="drag = undefined"
              @pointerdown="onPointerDown"
              @pointermove="onPointerMove"
            >
              <!-- Listeners on every cue instead of the lane make dragging slow with many cues -->
              <SequenceCueBlock
                v-for="cue in lane.cues"
                :key="cue.key"
                :aria-pressed="editable ? cue.key === selectedKey : undefined"
                :class="{ 'cursor-grab active:cursor-grabbing': editable }"
                :cue="cue"
                :data-key="cue.key"
                :editable="editable"
                :role="editable ? 'button' : undefined"
                :selected="cue.key === selectedKey"
                :tabindex="editable ? 0 : undefined"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import SequenceCueBlock from '@/components/lights/sequences/SequenceCueBlock.vue';
import { useSubscriberStore } from '@/stores/subscriber.store';
import { formatTrackTime } from '@/utils/formatterUtils';
import { type DragMode, dragCue, type EditorCue, type LaneKind } from '@/utils/sequenceUtils';

const MIN_ZOOM = 2.5;
const MAX_ZOOM = 160;
const MIN_DRAG_DISTANCE = 4;
const MIN_MARK_WIDTH = 60;
const MARK_INTERVALS = [1, 5, 10, 30, 60];

const props = defineProps<{
  cues: EditorCue[];
  groupIds: number[];
  songLength: number;
  selectedKey?: number;
  editable: boolean;
}>();

const emit = defineEmits<{
  select: [key: number];
  change: [cue: EditorCue];
  add: [lightsGroupId: number, kind: LaneKind, position: number];
  removeGroup: [lightsGroupId: number, name: string];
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

const zoom = async (factor: number, center = scroller.value!.clientWidth / 2) => {
  const { scrollLeft } = scroller.value!;
  const old = pixelsPerSecond.value;
  pixelsPerSecond.value = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, old * factor));
  await nextTick();
  scroller.value!.scrollLeft = (scrollLeft + center) * (pixelsPerSecond.value / old) - center;
};

const onWheel = (e: WheelEvent) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  void zoom(2 ** (-e.deltaY / 200), e.clientX - scroller.value!.getBoundingClientRect().left);
};

const getBlock = (e: Event) => (e.target as Element).closest<HTMLElement>('[data-key]');

const getPosition = (e: MouseEvent) => {
  const { left } = (e.currentTarget as HTMLElement).getBoundingClientRect();
  return ((e.clientX - left) / pixelsPerSecond.value) * 1000;
};

const selectCue = (e: Event) => {
  const block = getBlock(e);
  if (props.editable && block) emit('select', Number(block.dataset.key));
};

const onLaneClick = (e: MouseEvent, lightsGroupId: number, kind: LaneKind) => {
  if (getBlock(e)) selectCue(e);
  else if (props.editable) emit('add', lightsGroupId, kind, getPosition(e));
};

interface Drag {
  key: number;
  mode: DragMode;
  startX: number;
  startPosition: number;
  /** How everything was when the drag started, once the mouse has moved far enough */
  original?: { cue: EditorCue; cues: EditorCue[] };
}

let drag: Drag | undefined;

const onPointerDown = (e: PointerEvent) => {
  const block = getBlock(e);
  if (!props.editable || !block || e.button !== 0 || e.pointerType === 'touch') return;

  const edge = (e.target as Element).closest('[data-resize]');
  (edge ?? block).setPointerCapture(e.pointerId);
  drag = {
    key: Number(block.dataset.key),
    mode: edge ? 'resize' : 'move',
    startX: e.clientX,
    startPosition: getPosition(e),
  };
};

const onPointerMove = (e: PointerEvent) => {
  if (!drag) return;
  const current = props.cues.find((c) => c.key === drag!.key);
  if (!current) {
    drag = undefined;
    return;
  }
  if (!drag.original) {
    if (Math.abs(e.clientX - drag.startX) < MIN_DRAG_DISTANCE) return;
    // Not in onPointerDown, because a time that was just typed is only passed on after that
    drag.original = { cue: current, cues: props.cues };
  }

  const { cue, cues } = drag.original;
  const edge = drag.mode === 'resize' ? cue.timestamp + cue.duration : cue.timestamp;
  const position = edge + getPosition(e) - drag.startPosition;
  const changed = dragCue(cues, cue, drag.mode, position, props.songLength, e.altKey);
  if (changed.timestamp !== current.timestamp || changed.duration !== current.duration) {
    emit('change', changed);
  }
};

const LANES: { kind: LaneKind; label: string; height: string }[] = [
  { kind: 'color', label: 'Color', height: 'h-9' },
  { kind: 'movement', label: 'Movement', height: 'h-9' },
  { kind: 'strobe', label: 'Strobe', height: 'h-6' },
];

const groups = computed(() =>
  [...props.groupIds]
    .sort((a, b) => a - b)
    .map((id) => {
      const cues = props.cues.filter((c) => c.lightsGroupId === id);
      const hasMovingHeads = subscriberStore.movingHeadLightsGroups.some((g) => g.id === id);
      return {
        id,
        name: subscriberStore.lightsGroups.find((g) => g.id === id)?.name ?? `Group ${id}`,
        lanes: LANES.map((lane) => ({
          ...lane,
          cues: cues.filter((c) => c.kind === lane.kind),
        })).filter(({ kind, cues }) => kind !== 'movement' || hasMovingHeads || cues.length > 0),
      };
    }),
);
</script>

<style scoped>
.lane {
  background-image: linear-gradient(to right, var(--p-content-border-color) 1px, transparent 1px);
  background-size: var(--mark-width) 100%;
}
</style>
