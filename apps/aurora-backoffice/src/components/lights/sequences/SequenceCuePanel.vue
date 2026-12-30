<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-row gap-3 items-center border-b border-surface pb-2">
      <span class="font-semibold">{{ cue.effect ? getEffectLabel(cue.effect) : 'New cue' }}</span>
      <span class="text-sm text-muted-color">{{ laneName }}</span>
      <Button
        class="ml-auto shrink-0"
        icon="pi pi-trash"
        label="Delete cue"
        severity="danger"
        size="small"
        text
        @click="$emit('delete')"
      />
    </div>

    <EffectPropsGrid v-if="cue.kind === 'strobe'">
      <SequenceCueTimes :cue="cue" :cues="cues" :song-length="songLength" @change="changeTimes" />
      <span class="col-span-full @[56rem]:col-span-2 self-center text-sm text-muted-color">
        <template v-if="strobeDuration && strobeDuration < cue.duration">
          This strobe already stops after {{ formatExactTrackTime(strobeDuration) }}. Change the
          length to let it last as long as the cue.
        </template>
        <template v-else>The strobe lasts as long as this cue.</template>
      </span>
    </EffectPropsGrid>
    <SceneEffectEditor
      v-else
      class="border-none! [&>.p-panel-header]:hidden! [&_.p-panel-content]:p-0!"
      :default-effect="cue.effect"
      :kind="cue.kind"
      :lights-group-id="cue.lightsGroupId"
      @input-valid="(v) => $emit('inputValid', v)"
      @update:model-value="setEffect"
    >
      <SequenceCueTimes :cue="cue" :cues="cues" :song-length="songLength" @change="changeTimes" />
      <div
        v-if="cue.effect?.type === ColorEffectsStaticColor.STATIC_COLOR"
        class="flex flex-row gap-2 items-center min-h-10"
      >
        <span id="cue-fade">Fade</span>
        <SelectButton
          :allow-empty="false"
          aria-labelledby="cue-fade"
          :model-value="fade"
          option-label="label"
          option-value="value"
          :options="fadeOptions"
          size="small"
          @update:model-value="(f: Fade) => setFade(f)"
        />
      </div>
    </SceneEffectEditor>
    <span v-if="!isEditable" class="text-sm text-muted-color">
      The settings of this effect cannot be changed here. Another effect replaces it.
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue';
import _ from 'lodash';
import {
  ColorEffectsStaticColor,
  ColorEffectsStrobe,
  MovementEffectsFixedPosition,
} from '@gewis/aurora-api-client';
import EffectPropsGrid from '@/components/lights/effects/props/EffectPropsGrid.vue';
import SceneEffectEditor from '@/components/lights/scenes/SceneEffectEditor.vue';
import SequenceCueTimes from '@/components/lights/sequences/SequenceCueTimes.vue';
import { useSubscriberStore } from '@/stores/subscriber.store';
import { compactColorsKey } from '@/utils/compactColors';
import { getEffectLabel, type LightsEffect } from '@/utils/effectUtils';
import { formatExactTrackTime } from '@/utils/formatterUtils';
import type { EditorCue } from '@/utils/sequenceUtils';

type Fade = 'none' | 'in' | 'out';

const props = defineProps<{
  cue: EditorCue;
  cues: EditorCue[];
  songLength: number;
}>();

const emit = defineEmits<{
  'update:cue': [cue: EditorCue];
  inputValid: [valid: boolean];
  delete: [];
}>();

provide(compactColorsKey, true);

const subscriberStore = useSubscriberStore();

const laneName = computed(() => {
  const { lightsGroupId, kind } = props.cue;
  const group = subscriberStore.lightsGroups.find((g) => g.id === lightsGroupId);
  return `${group?.name ?? `Group ${lightsGroupId}`} · ${kind}`;
});

const isEditable = computed(() => {
  const type = props.cue.effect?.type;
  return type !== 'Fire' && type !== MovementEffectsFixedPosition.FIXED_POSITION;
});

const strobeDuration = computed(() =>
  props.cue.effect?.type === ColorEffectsStrobe.STROBE
    ? props.cue.effect.props.durationMs
    : undefined,
);

/** Kept when another effect is picked, so that the fade returns together with the color */
const fadeTimes = ref<{ brightenTimeMs?: number; dimTimeMs?: number }>({});
watch(
  () => props.cue.effect,
  (effect) => {
    if (effect?.type === ColorEffectsStaticColor.STATIC_COLOR) {
      fadeTimes.value = _.pick(effect.props, ['brightenTimeMs', 'dimTimeMs']);
    }
  },
  { immediate: true, flush: 'sync' },
);

const resizeEffect = (duration: number): LightsEffect | undefined => {
  const { effect, duration: oldDuration } = props.cue;
  if (duration === oldDuration) return effect;

  fadeTimes.value = _.mapValues(fadeTimes.value, (t) => (t === oldDuration ? duration : t));
  if (effect?.type === ColorEffectsStrobe.STROBE) return { ...effect, props: {} };
  if (effect?.type === ColorEffectsStaticColor.STATIC_COLOR) {
    return { ...effect, props: { ...effect.props, ...fadeTimes.value } };
  }
  return effect;
};

const changeTimes = (timestamp: number, duration: number) => {
  emit('update:cue', { ...props.cue, timestamp, duration, effect: resizeEffect(duration) });
};

const fadeOptions: { label: string; value: Fade }[] = [
  { label: 'None', value: 'none' },
  { label: 'In', value: 'in' },
  { label: 'Out', value: 'out' },
];

const fade = computed<Fade>(() => {
  if (fadeTimes.value.dimTimeMs) return 'out';
  return fadeTimes.value.brightenTimeMs ? 'in' : 'none';
});

const setEffect = (effect: LightsEffect | undefined, times = fadeTimes.value) => {
  if (!effect) return;
  if (effect.type !== ColorEffectsStaticColor.STATIC_COLOR) {
    emit('update:cue', { ...props.cue, effect });
    return;
  }
  // The form does not know the fade, and returns the one it started with
  const effectProps = { ..._.omit(effect.props, ['brightenTimeMs', 'dimTimeMs']), ...times };
  emit('update:cue', { ...props.cue, effect: { ...effect, props: effectProps } });
};

const setFade = (value: Fade) => {
  const { duration } = props.cue;
  setEffect(props.cue.effect, {
    ...(value === 'in' && { brightenTimeMs: duration }),
    ...(value === 'out' && { dimTimeMs: duration }),
  });
};
</script>

<style scoped></style>
