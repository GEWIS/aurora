<template>
  <SelectorLightsColor
    v-if="showColors"
    :model-value="settings.color ? [settings.color] : []"
    single-color
    @update:model-value="([newVal]) => (settings.color = newVal)"
  />
  <FloatLabel v-if="gobos.length > 0" variant="on">
    <Select
      class="w-full"
      :input-id="`gobo-${uid}`"
      :model-value="settings.gobo"
      :options="gobos"
      show-clear
      @update:model-value="(newVal: string | null) => (settings.gobo = newVal ?? undefined)"
    />
    <label :for="`gobo-${uid}`">Gobo</label>
  </FloatLabel>
  <FloatLabel v-if="goboRotates.length > 0" variant="on">
    <Select
      class="w-full"
      :input-id="`gobo-rotate-${uid}`"
      :model-value="settings.goboRotate"
      :options="goboRotates"
      show-clear
      @update:model-value="(newVal: string | null) => (settings.goboRotate = newVal ?? undefined)"
    />
    <label :for="`gobo-rotate-${uid}`">Gobo rotation</label>
  </FloatLabel>
  <SelectorBoolean
    id="beat-toggle"
    :model-value="settings.beatToggle ?? false"
    name="Alternate on beat"
    @update:model-value="(newVal) => (settings.beatToggle = newVal)"
  />
  <SelectorRatioSlider
    id="relative-brightness"
    :max="1"
    :min="0"
    name="Brightness (0 = off, 1 = full)"
    :step="0.05"
    :value="settings.relativeBrightness ?? 1"
    @update="(newVal) => (settings.relativeBrightness = newVal)"
  />
</template>

<script setup lang="ts">
import { computed, type ComputedRef, onMounted, shallowReactive, toRaw, useId, watch } from 'vue';
import {
  ColorEffectsStaticColor,
  RgbColor,
  type StaticColorCreateParams,
} from '@gewis/aurora-api-client';
import SelectorLightsColor from '@/components/lights/effects/props/SelectorLightsColor.vue';
import SelectorBoolean from '@/components/lights/effects/props/SelectorBoolean.vue';
import SelectorRatioSlider from '@/components/lights/effects/props/SelectorRatioSlider.vue';
import { useSubscriberStore } from '@/stores/subscriber.store';

const props = defineProps<{
  showColors: boolean;
  lightsGroupIds: number[];
  defaultModelValue?: StaticColorCreateParams;
}>();

// Only offer the gobos of the moving heads in the lights groups this effect is applied to
const subscriberStore = useSubscriberStore();
const uid = useId();
const selectedLightsGroups = computed(() =>
  subscriberStore.lightsGroups.filter((g) => props.lightsGroupIds.includes(g.id)),
);
const gobos: ComputedRef<string[]> = computed(() => {
  return selectedLightsGroups.value
    .map((g) => g.movingHeadWheels.map((w) => w.fixture.gobos))
    .flat()
    .flat()
    .filter((n1, index, all) => index === all.findIndex((n2) => n1 === n2));
});
const goboRotates: ComputedRef<string[]> = computed(() => {
  return selectedLightsGroups.value
    .map((g) => g.movingHeadWheels.map((w) => w.fixture.goboRotates))
    .flat()
    .flat()
    .filter((n1, index, all) => index === all.findIndex((n2) => n1 === n2));
});

const emit = defineEmits<{
  'update:modelValue': [params: StaticColorCreateParams];
}>();

// Core requires a color. Without a color field, it is replaced when the effect button is pressed.
const settings = shallowReactive({
  ...(!props.showColors && { color: RgbColor.WHITE }),
  ...toRaw(props.defaultModelValue?.props),
} as StaticColorCreateParams['props']);

const handleChange = () => {
  emit('update:modelValue', {
    type: ColorEffectsStaticColor.STATIC_COLOR,
    props: { ...settings },
  });
};

// Clear a gobo (rotation) that none of the selected lights groups support anymore, so no
// hidden value is saved. Skip this while the lights groups are still loading.
watch([gobos, goboRotates], () => {
  if (subscriberStore.lightsGroups.length === 0) return;
  if (settings.gobo && !gobos.value.includes(settings.gobo)) settings.gobo = undefined;
  if (settings.goboRotate && !goboRotates.value.includes(settings.goboRotate)) {
    settings.goboRotate = undefined;
  }
});

watch(settings, handleChange);
onMounted(handleChange);
</script>

<style scoped></style>
