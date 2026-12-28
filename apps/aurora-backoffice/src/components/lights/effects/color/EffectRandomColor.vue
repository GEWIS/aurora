<template>
  <SelectorLightsColor v-if="showColors" v-model="settings.colors" />
  <SelectorBoolean
    id="addBlacks"
    :model-value="(settings.nrBlacks ?? 0) > 0"
    name="Add blacks"
    @update:model-value="(newVal) => (settings.nrBlacks = newVal ? 1 : 0)"
  />
</template>

<script setup lang="ts">
import { onMounted, shallowReactive, toRaw, watch } from 'vue';
import { ColorEffectsRandomColor, type RandomColorCreateParams } from '@gewis/aurora-api-client';
import SelectorLightsColor from '@/components/lights/effects/props/SelectorLightsColor.vue';
import SelectorBoolean from '@/components/lights/effects/props/SelectorBoolean.vue';

const props = defineProps<{
  showColors: boolean;
  defaultModelValue?: RandomColorCreateParams;
}>();

const emit = defineEmits<{
  'update:modelValue': [modelValue: RandomColorCreateParams];
}>();

const settings = shallowReactive<RandomColorCreateParams['props']>({
  colors: [],
  ...toRaw(props.defaultModelValue?.props),
});

const handleChange = () => {
  emit('update:modelValue', {
    type: ColorEffectsRandomColor.RANDOM_COLOR,
    props: { ...settings },
  });
};

watch(settings, handleChange);
onMounted(handleChange);
</script>

<style scoped></style>
