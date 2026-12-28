<template>
  <SelectorLightsColor v-if="showColors" v-model="settings.colors" single-color />
  <SelectorPattern
    :model-value="settings.pattern ?? LightsEffectPattern.HORIZONTAL"
    @update:model-value="(newVal) => (settings.pattern = newVal)"
  />
  <SelectorDirection
    :model-value="settings.direction ?? LightsEffectDirection.FORWARDS"
    @update:model-value="(newVal) => (settings.direction = newVal)"
  />
  <SelectorRatioSlider
    id="waveSize"
    :max="8"
    :min="1"
    name="Number of waves"
    :step="1"
    :value="settings.nrWaves ?? 1"
    @update="(newVal: number) => (settings.nrWaves = newVal)"
  />
  <SelectorRatioSlider
    id="waveCycleTime"
    :max="5000"
    :min="100"
    name="Cycle time (in ms)"
    :step="100"
    :value="settings.cycleTime ?? 2000"
    @update="(newVal: number) => (settings.cycleTime = newVal)"
  />
</template>

<script setup lang="ts">
import { onMounted, shallowReactive, toRaw, watch } from 'vue';
import {
  ColorEffectsWave,
  LightsEffectDirection,
  LightsEffectPattern,
  type WaveCreateParams,
} from '@gewis/aurora-api-client';
import SelectorLightsColor from '@/components/lights/effects/props/SelectorLightsColor.vue';
import SelectorRatioSlider from '@/components/lights/effects/props/SelectorRatioSlider.vue';
import SelectorDirection from '@/components/lights/effects/props/SelectorDirection.vue';
import SelectorPattern from '@/components/lights/effects/props/SelectorPattern.vue';

const props = defineProps<{
  showColors: boolean;
  defaultModelValue?: WaveCreateParams;
}>();

const emit = defineEmits<{
  'update:modelValue': [effect: WaveCreateParams];
}>();

const settings = shallowReactive<WaveCreateParams['props']>({
  colors: [],
  ...toRaw(props.defaultModelValue?.props),
});

const handleChange = () => {
  emit('update:modelValue', { type: ColorEffectsWave.WAVE, props: { ...settings } });
};

watch(settings, handleChange);
onMounted(handleChange);
</script>

<style scoped></style>
