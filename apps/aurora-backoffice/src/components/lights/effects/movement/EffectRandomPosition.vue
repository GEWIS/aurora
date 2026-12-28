<template>
  <SelectorRatioSlider
    id="beats-to-move"
    :max="4"
    :min="1"
    name="Number of beats before changing position"
    :step="1"
    :value="settings.beatsToMove ?? 2"
    @update="(newVal: number) => (settings.beatsToMove = newVal)"
  />
</template>

<script setup lang="ts">
import { onMounted, shallowReactive, toRaw, watch } from 'vue';
import {
  MovementEffectsRandomPosition,
  type RandomPositionCreateParams,
} from '@gewis/aurora-api-client';
import SelectorRatioSlider from '@/components/lights/effects/props/SelectorRatioSlider.vue';

const props = defineProps<{
  defaultModelValue?: RandomPositionCreateParams;
}>();

const emit = defineEmits<{
  'update:modelValue': [params: RandomPositionCreateParams];
}>();

const settings = shallowReactive<RandomPositionCreateParams['props']>({
  ...toRaw(props.defaultModelValue?.props),
});

const handleChange = () => {
  emit('update:modelValue', {
    type: MovementEffectsRandomPosition.RANDOM_POSITION,
    props: { ...settings },
  });
};

watch(settings, handleChange);
onMounted(handleChange);
</script>

<style scoped></style>
