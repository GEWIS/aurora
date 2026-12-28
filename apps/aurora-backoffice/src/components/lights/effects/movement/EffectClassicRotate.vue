<template>
  <SelectorRatioSlider
    id="cycleTime"
    :max="20000"
    :min="5000"
    name="Cycle time (in ms)"
    :step="1000"
    :value="settings.cycleTime ?? 10000"
    @update="(newVal: number) => (settings.cycleTime = newVal)"
  />
  <SelectorRatioSlider
    id="offsetFactor"
    :max="1"
    :min="0"
    name="Offset factor"
    :step="0.05"
    :value="settings.offsetFactor ?? 0"
    @update="(newVal: number) => (settings.offsetFactor = newVal)"
  />
</template>

<script setup lang="ts">
import { onMounted, shallowReactive, toRaw, watch } from 'vue';
import {
  type ClassicRotateCreateParams,
  MovementEffectsClassicRotate,
} from '@gewis/aurora-api-client';
import SelectorRatioSlider from '@/components/lights/effects/props/SelectorRatioSlider.vue';

const props = defineProps<{
  defaultModelValue?: ClassicRotateCreateParams;
}>();

const emit = defineEmits<{
  'update:modelValue': [props: ClassicRotateCreateParams];
}>();

const settings = shallowReactive<ClassicRotateCreateParams['props']>({
  ...toRaw(props.defaultModelValue?.props),
});

const handleChange = () => {
  emit('update:modelValue', {
    type: MovementEffectsClassicRotate.CLASSIC_ROTATE,
    props: { ...settings },
  });
};

watch(settings, handleChange);
onMounted(handleChange);
</script>

<style scoped></style>
