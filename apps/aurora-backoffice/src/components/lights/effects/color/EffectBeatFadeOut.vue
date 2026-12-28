<template>
  <SelectorLightsColor v-if="showColors" v-model="settings.colors" />
  <SelectorPattern
    :model-value="settings.pattern ?? LightsEffectPattern.HORIZONTAL"
    @update:model-value="(newVal) => (settings.pattern = newVal)"
  />
  <SelectorDirection
    :model-value="settings.direction ?? LightsEffectDirection.FORWARDS"
    @update:model-value="(newVal) => (settings.direction = newVal)"
  />
  <SelectorBoolean
    id="enableFade"
    :model-value="settings.enableFade ?? false"
    name="Enable fade"
    @update:model-value="(newVal) => (settings.enableFade = newVal)"
  />
  <SelectorBoolean
    id="addBlacks"
    :model-value="(settings.nrBlacks ?? 0) > 0"
    name="Add blacks"
    @update:model-value="(newVal) => (settings.nrBlacks = newVal ? 1 : 0)"
  />
</template>

<script setup lang="ts">
import { onMounted, shallowReactive, toRaw, watch } from 'vue';
import {
  type BeatFadeOutCreateParams,
  ColorEffectsBeatFadeOut,
  LightsEffectDirection,
  LightsEffectPattern,
} from '@gewis/aurora-api-client';
import SelectorLightsColor from '@/components/lights/effects/props/SelectorLightsColor.vue';
import SelectorBoolean from '@/components/lights/effects/props/SelectorBoolean.vue';
import SelectorPattern from '@/components/lights/effects/props/SelectorPattern.vue';
import SelectorDirection from '@/components/lights/effects/props/SelectorDirection.vue';

const props = defineProps<{
  showColors: boolean;
  defaultModelValue?: BeatFadeOutCreateParams;
}>();

const emit = defineEmits<{
  'update:modelValue': [modelValue: BeatFadeOutCreateParams];
}>();

const settings = shallowReactive<BeatFadeOutCreateParams['props']>({
  colors: [],
  ...toRaw(props.defaultModelValue?.props),
});

const handleChange = () => {
  emit('update:modelValue', {
    type: ColorEffectsBeatFadeOut.BEAT_FADE_OUT,
    props: { ...settings },
  });
};

watch(settings, handleChange);
onMounted(handleChange);
</script>

<style scoped></style>
