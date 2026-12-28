<template>
  <SelectorLightsColor v-if="showColors" v-model="settings.colors" />
  <SelectorRatioSlider
    id="background-pulse-ratio"
    :max="1"
    :min="0"
    name="Turn-on ratio (every cycle)"
    :step="0.01"
    :value="settings.ratio ?? 0.05"
    @update="(newVal: number) => (settings.ratio = newVal)"
  />
  <SelectorRatioSlider
    id="background-pulse-duration"
    :max="20000"
    :min="1000"
    name="Pulse duration (in ms)"
    :step="1000"
    :value="settings.pulseDuration ?? 8000"
    @update="(newVal: number) => (settings.pulseDuration = newVal)"
  />
  <SelectorRatioSlider
    id="background-pulse-cycle-time"
    :max="10000"
    :min="100"
    name="Cycle time (in ms)"
    :step="100"
    :value="settings.cycleTime ?? 800"
    @update="(newVal: number) => (settings.cycleTime = newVal)"
  />
</template>

<script setup lang="ts">
import { onMounted, shallowReactive, toRaw, watch } from 'vue';
import {
  type BackgroundPulseCreateParams,
  ColorEffectsBackgroundPulse,
} from '@gewis/aurora-api-client';
import SelectorLightsColor from '@/components/lights/effects/props/SelectorLightsColor.vue';
import SelectorRatioSlider from '@/components/lights/effects/props/SelectorRatioSlider.vue';

const props = defineProps<{
  showColors: boolean;
  defaultModelValue?: BackgroundPulseCreateParams;
}>();

const emit = defineEmits<{
  'update:modelValue': [modelValue: BackgroundPulseCreateParams];
}>();

const settings = shallowReactive<BackgroundPulseCreateParams['props']>({
  colors: [],
  ...toRaw(props.defaultModelValue?.props),
});

const handleChange = () => {
  emit('update:modelValue', {
    type: ColorEffectsBackgroundPulse.BACKGROUND_PULSE,
    props: { ...settings },
  });
};

watch(settings, handleChange);
onMounted(handleChange);
</script>

<style scoped></style>
