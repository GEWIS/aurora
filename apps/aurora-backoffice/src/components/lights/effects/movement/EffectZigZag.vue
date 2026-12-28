<template>
  <SelectorRatioSlider
    id="cycle-time"
    :max="40000"
    :min="10000"
    name="Cycle time (in ms)"
    :step="1000"
    :value="settings.cycleTime ?? 20000"
    @update="(newVal: number) => (settings.cycleTime = newVal)"
  />
  <SelectorRatioSlider
    id="offset-factor"
    :max="1"
    :min="0"
    name="Offset factor"
    :step="0.05"
    :value="settings.offsetFactor ?? 0.25"
    @update="(newVal: number) => (settings.offsetFactor = newVal)"
  />
  <SelectorRatioSlider
    id="horizontal-radius-factor"
    :max="1"
    :min="0"
    name="Horizontal radius factor"
    :step="0.05"
    :value="settings.horizontalRadius ?? 0.5"
    @update="(newVal: number) => (settings.horizontalRadius = newVal)"
  />
  <SelectorRatioSlider
    id="vertical-radius-factor"
    :max="1"
    :min="0"
    name="Vertical radius factor"
    :step="0.05"
    :value="settings.verticalRadius ?? 0.8"
    @update="(newVal: number) => (settings.verticalRadius = newVal)"
  />
</template>

<script setup lang="ts">
import { onMounted, shallowReactive, toRaw, watch } from 'vue';
import { MovementEffectsZigZag, type ZigZagCreateParams } from '@gewis/aurora-api-client';
import SelectorRatioSlider from '@/components/lights/effects/props/SelectorRatioSlider.vue';

const props = defineProps<{
  defaultModelValue?: ZigZagCreateParams;
}>();

const emit = defineEmits<{
  'update:modelValue': [params: ZigZagCreateParams];
}>();

const settings = shallowReactive<ZigZagCreateParams['props']>({
  ...toRaw(props.defaultModelValue?.props),
});

const handleChange = () => {
  emit('update:modelValue', { type: MovementEffectsZigZag.ZIG_ZAG, props: { ...settings } });
};

watch(settings, handleChange);
onMounted(handleChange);
</script>

<style scoped></style>
