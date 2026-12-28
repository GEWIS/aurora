<template>
  <SelectorLightsColor v-if="showColors" v-model="settings.colors" />
  <SelectorRatioSlider
    id="sparkle-ratio"
    :max="1"
    :min="0"
    name="Turn-on ratio (every cycle)"
    :step="0.05"
    :value="settings.ratio ?? 0.3"
    @update="(newVal: number) => (settings.ratio = newVal)"
  />
  <SelectorRatioSlider
    id="sparkle-dimDuration"
    :max="2000"
    :min="25"
    name="Turn-off time (in ms)"
    :step="25"
    :value="settings.dimDuration ?? 800"
    @update="(newVal: number) => (settings.dimDuration = newVal)"
  />
  <SelectorRatioSlider
    id="sparkle-cycleTime"
    :max="2000"
    :min="0"
    name="Cycle time (in ms)"
    :step="25"
    :value="settings.cycleTime ?? 0"
    @update="(newVal: number) => (settings.cycleTime = newVal)"
  />
</template>

<script setup lang="ts">
import { onMounted, shallowReactive, toRaw, watch } from 'vue';
import { ColorEffectsSparkle, type SparkleCreateParams } from '@gewis/aurora-api-client';
import SelectorLightsColor from '@/components/lights/effects/props/SelectorLightsColor.vue';
import SelectorRatioSlider from '@/components/lights/effects/props/SelectorRatioSlider.vue';

const props = defineProps<{
  showColors: boolean;
  defaultModelValue?: SparkleCreateParams;
}>();

const emit = defineEmits<{
  'update:modelValue': [params: SparkleCreateParams];
}>();

const settings = shallowReactive<SparkleCreateParams['props']>({
  colors: [],
  ...toRaw(props.defaultModelValue?.props),
});

const handleChange = () => {
  emit('update:modelValue', { type: ColorEffectsSparkle.SPARKLE, props: { ...settings } });
};

watch(settings, handleChange);
onMounted(handleChange);
</script>

<style scoped></style>
