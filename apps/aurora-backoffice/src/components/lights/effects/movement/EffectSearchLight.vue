<template>
  <SelectorRatioSlider
    id="radiusFactor"
    :max="2"
    :min="0"
    name="Radius factor"
    :step="0.1"
    :value="settings.radiusFactor ?? 1"
    @update="(newVal: number) => (settings.radiusFactor = newVal)"
  />
  <SelectorRatioSlider
    id="cycleTime"
    :max="20000"
    :min="1000"
    name="Cycle time (in ms)"
    :step="1000"
    :value="settings.cycleTime ?? 4000"
    @update="(newVal: number) => (settings.cycleTime = newVal)"
  />
  <SelectorRatioSlider
    id="offsetFactor"
    :max="1"
    :min="0"
    name="Offset factor"
    :step="0.05"
    :value="settings.offsetFactor ?? 0.25"
    @update="(newVal: number) => (settings.offsetFactor = newVal)"
  />
</template>

<script setup lang="ts">
import { onMounted, shallowReactive, toRaw, watch } from 'vue';
import { MovementEffectsSearchLight, type SearchLightCreateParams } from '@gewis/aurora-api-client';
import SelectorRatioSlider from '@/components/lights/effects/props/SelectorRatioSlider.vue';

const props = defineProps<{
  defaultModelValue?: SearchLightCreateParams;
}>();

const emit = defineEmits<{
  'update:modelValue': [props: SearchLightCreateParams];
}>();

const settings = shallowReactive<SearchLightCreateParams['props']>({
  ...toRaw(props.defaultModelValue?.props),
});

const handleChange = () => {
  emit('update:modelValue', {
    type: MovementEffectsSearchLight.SEARCH_LIGHT,
    props: { ...settings },
  });
};

watch(settings, handleChange);
onMounted(handleChange);
</script>

<style scoped></style>
