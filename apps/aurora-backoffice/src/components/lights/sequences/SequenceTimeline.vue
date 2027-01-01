<template>
  <div class="flex flex-col gap-2">
    <div class="flex flex-row flex-wrap gap-1 items-center">
      <slot />
      <span class="text-sm text-muted-color ml-auto mr-1">Zoom</span>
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
        <div class="relative w-max">
          <div
            v-if="editable"
            class="absolute inset-y-0 z-2 border-l-2 border-primary pointer-events-none"
            :style="{ left: `calc(${playhead} * var(--ms-width))` }"
          />
          <SequencePositionLine v-if="playing" :song-length="songLength" />
          <div
            class="relative h-8 border-b border-surface"
            :class="{ 'cursor-pointer': editable }"
            :style="{ width: `${width}px` }"
            :title="editable ? 'Move the playhead, where cues are pasted' : undefined"
            @click="onRulerClick"
          >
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
              @keydown.enter="onEnter"
              @lostpointercapture="drag = undefined"
              @pointerdown="onPointerDown"
              @pointermove="onPointerMove"
            >
              <!-- Listeners on every cue instead of the lane make dragging slow with many cues -->
              <SequenceCueBlock
                v-for="cue in lane.cues"
                :key="cue.key"
                :aria-pressed="editable ? selectedKeys.has(cue.key) : undefined"
                :class="{ 'cursor-grab active:cursor-grabbing': editable }"
                :cue="cue"
                :data-key="cue.key"
                :editable="editable"
                :role="editable ? 'button' : undefined"
                :selected="selectedKeys.has(cue.key)"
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
import { computed, nextTick, ref, watch } from 'vue';
import _ from 'lodash';
import SequenceCueBlock from '@/components/lights/sequences/SequenceCueBlock.vue';
import SequencePositionLine from '@/components/lights/sequences/SequencePositionLine.vue';
import { useSubscriberStore } from '@/stores/subscriber.store';
import { formatTrackTime } from '@/utils/formatterUtils';
import {
  type EditorCue,
  type LaneKind,
  moveCues,
  resizeCue,
  TIME_STEP,
} from '@/utils/sequenceUtils';

const MIN_ZOOM = 2.5;
const MAX_ZOOM = 160;
const MIN_DRAG_DISTANCE = 4;
const MIN_MARK_WIDTH = 60;
const MARK_INTERVALS = [1, 5, 10, 30, 60];

const props = defineProps<{
  cues: EditorCue[];
  groupIds: number[];
  songLength: number;
  selectedKeys: Set<number>;
  playhead: number;
  /** Show the current position in the song */
  playing: boolean;
  editable: boolean;
}>();

const emit = defineEmits<{
  select: [keys: Set<number>];
  seek: [position: number];
  change: [cues: EditorCue[]];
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

const onRulerClick = (e: MouseEvent) => {
  if (!props.editable) return;
  const position = Math.round(getPosition(e) / TIME_STEP) * TIME_STEP;
  emit('seek', Math.min(position, props.songLength));
};

/** Where a selection with Shift starts */
let anchorKey: number | undefined;
watch(
  () => props.selectedKeys,
  (keys) => {
    if (keys.size <= 1) [anchorKey] = keys;
  },
);

const selectUpTo = (anchor: EditorCue, cue: EditorCue) => {
  const lanes = groups.value.flatMap((g) => g.lanes);
  const [first, last] = [anchor, cue]
    .map((c) => lanes.findIndex((l) => l.cues.includes(c)))
    .sort((a, b) => a - b);
  const start = Math.min(anchor.timestamp, cue.timestamp);
  const end = Math.max(anchor.timestamp + anchor.duration, cue.timestamp + cue.duration);
  const cues = lanes
    .slice(first, last + 1)
    .flatMap((l) => l.cues)
    .filter((c) => c.timestamp < end && c.timestamp + c.duration > start);
  emit('select', new Set(cues.map((c) => c.key)));
};

const selectCue = (e: MouseEvent | KeyboardEvent, key: number) => {
  const anchor = props.cues.find((c) => c.key === anchorKey);
  if (e.shiftKey && anchor) {
    selectUpTo(
      anchor,
      props.cues.find((c) => c.key === key)!,
    );
    return;
  }
  anchorKey = key;
  const isAdding = e.ctrlKey || e.metaKey;
  emit('select', new Set(isAdding ? _.xor([...props.selectedKeys], [key]) : [key]));
};

const onEnter = (e: KeyboardEvent) => {
  const block = getBlock(e);
  if (props.editable && block) selectCue(e, Number(block.dataset.key));
};

interface Drag {
  key: number;
  resize: boolean;
  startX: number;
  startPosition: number;
  /** The dragged cues at the start of the drag, once the mouse has moved far enough */
  original?: EditorCue[];
}

let drag: Drag | undefined;
/** The browser also sends a click at the end of a drag */
let ignoreClick = false;

const onLaneClick = (e: MouseEvent, lightsGroupId: number, kind: LaneKind) => {
  if (!props.editable || ignoreClick) return;
  const block = getBlock(e);
  if (block) selectCue(e, Number(block.dataset.key));
  else emit('add', lightsGroupId, kind, getPosition(e));
};

const onPointerDown = (e: PointerEvent) => {
  ignoreClick = false;
  const block = getBlock(e);
  if (!props.editable || !block || e.button !== 0 || e.pointerType === 'touch') return;

  const edge = (e.target as Element).closest('[data-resize]');
  (edge ?? block).setPointerCapture(e.pointerId);
  drag = {
    key: Number(block.dataset.key),
    resize: !!edge,
    startX: e.clientX,
    startPosition: getPosition(e),
  };
};

const onPointerMove = (e: PointerEvent) => {
  if (!drag) return;
  const current = props.cues.find((c) => c.key === drag!.key);
  // Deleting, pasting or Escape during a drag ends it
  if (!current || (drag.original && !props.selectedKeys.has(drag.key))) {
    drag = undefined;
    return;
  }
  if (!drag.original) {
    if (Math.abs(e.clientX - drag.startX) < MIN_DRAG_DISTANCE) return;
    // Not in onPointerDown, because a value that was just typed is only passed on after that
    const isSelected = props.selectedKeys.has(drag.key);
    if (!isSelected) emit('select', new Set([drag.key]));
    drag.original =
      isSelected && !drag.resize
        ? props.cues.filter((c) => props.selectedKeys.has(c.key))
        : [current];
    ignoreClick = true;
  }

  const { key, original, resize, startPosition } = drag;
  const cue = original.find((c) => c.key === key)!;
  const keys = new Set(original.map((c) => c.key));
  const others = props.cues.filter((c) => !keys.has(c.key));

  const edge = resize ? cue.timestamp + cue.duration : cue.timestamp;
  const step = e.altKey ? 1 : TIME_STEP;
  const position = Math.round((edge + getPosition(e) - startPosition) / step) * step;
  const changed = resize
    ? [resizeCue(cue, others, position, props.songLength, e.altKey)]
    : moveCues(original, others, position - edge, props.songLength);

  const { timestamp, duration } = changed.find((c) => c.key === key)!;
  if (timestamp !== current.timestamp || duration !== current.duration) emit('change', changed);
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
      const cues = _.sortBy(
        props.cues.filter((c) => c.lightsGroupId === id),
        'timestamp',
      );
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
