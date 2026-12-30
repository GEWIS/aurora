<template>
  <SelectorLightsColor
    v-if="showColors"
    :model-value="[settings.color ?? RgbColor.ORANGE]"
    single-color
    @update:model-value="([newVal]) => (settings.color = newVal)"
  />
  <SelectorRatioSlider
    id="flood-dimMilliseconds"
    :max="10000"
    :min="0"
    name="Dim time (in ms)"
    :step="100"
    :value="settings.dimMilliseconds ?? 500"
    @update="(newVal: number) => (settings.dimMilliseconds = newVal)"
  />
</template>

<script setup lang="ts">
import { onMounted, shallowReactive, toRaw, watch } from 'vue';
import {
  ColorEffectsSingleFlood,
  RgbColor,
  type SingleFloodCreateParams,
} from '@gewis/aurora-api-client';
import SelectorLightsColor from '@/components/lights/effects/props/SelectorLightsColor.vue';
import SelectorRatioSlider from '@/components/lights/effects/props/SelectorRatioSlider.vue';

const props = defineProps<{
  showColors: boolean;
  defaultModelValue?: SingleFloodCreateParams;
}>();

const emit = defineEmits<{
  'update:modelValue': [params: SingleFloodCreateParams];
}>();

const settings = shallowReactive<SingleFloodCreateParams['props']>({
  ...toRaw(props.defaultModelValue?.props),
});

const handleChange = () => {
  emit('update:modelValue', {
    type: ColorEffectsSingleFlood.SINGLE_FLOOD,
    props: { ...settings },
  });
};

watch(settings, handleChange);
onMounted(handleChange);
</script>

<style scoped></style>
