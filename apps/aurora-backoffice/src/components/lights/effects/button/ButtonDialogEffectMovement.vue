<template>
  <EffectPropsGrid>
    <FloatLabel variant="on">
      <Select
        v-model="chosenEffect"
        class="w-full"
        :input-id="`effect-type-${uid}`"
        option-label="label"
        option-value="value"
        :options="effectOptions"
      />
      <label :for="`effect-type-${uid}`">Effect</label>
    </FloatLabel>
    <LightsGroupsSelect v-if="!fixedLightsGroupIds" v-model="lightsGroupIds" moving-heads-only />
    <slot />
  </EffectPropsGrid>
  <EffectPropsGrid>
    <EffectClassicRotate
      v-if="chosenEffect === MovementEffectsClassicRotate.CLASSIC_ROTATE"
      :default-model-value="
        defaultProperties?.effectProps.type === MovementEffectsClassicRotate.CLASSIC_ROTATE
          ? defaultProperties.effectProps
          : undefined
      "
      @update:model-value="(e) => (effect = e)"
    />
    <EffectRandomPosition
      v-if="chosenEffect === MovementEffectsRandomPosition.RANDOM_POSITION"
      :default-model-value="
        defaultProperties?.effectProps.type === MovementEffectsRandomPosition.RANDOM_POSITION
          ? defaultProperties.effectProps
          : undefined
      "
      @update:model-value="(e) => (effect = e)"
    />
    <EffectSearchLight
      v-if="chosenEffect === MovementEffectsSearchLight.SEARCH_LIGHT"
      :default-model-value="
        defaultProperties?.effectProps.type === MovementEffectsSearchLight.SEARCH_LIGHT
          ? defaultProperties.effectProps
          : undefined
      "
      @update:model-value="(e) => (effect = e)"
    />
    <EffectTableRotate
      v-if="chosenEffect === MovementEffectsTableRotate.TABLE_ROTATE"
      :default-model-value="
        defaultProperties?.effectProps.type === MovementEffectsTableRotate.TABLE_ROTATE
          ? defaultProperties.effectProps
          : undefined
      "
      @update:model-value="(e) => (effect = e)"
    />
    <EffectZigZag
      v-if="chosenEffect === MovementEffectsZigZag.ZIG_ZAG"
      :default-model-value="
        defaultProperties?.effectProps.type === MovementEffectsZigZag.ZIG_ZAG
          ? defaultProperties.effectProps
          : undefined
      "
      @update:model-value="(e) => (effect = e)"
    />
  </EffectPropsGrid>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, useId, watch } from 'vue';
import {
  type LightsButtonEffectMovement,
  type LightsEffectsMovementCreateParams,
  MovementEffectsClassicRotate,
  MovementEffectsRandomPosition,
  MovementEffectsSearchLight,
  MovementEffectsTableRotate,
  MovementEffectsZigZag,
} from '@gewis/aurora-api-client';
import LightsGroupsSelect from '@/components/lights/effects/button/LightsGroupsSelect.vue';
import EffectPropsGrid from '@/components/lights/effects/props/EffectPropsGrid.vue';
import EffectClassicRotate from '@/components/lights/effects/movement/EffectClassicRotate.vue';
import EffectRandomPosition from '@/components/lights/effects/movement/EffectRandomPosition.vue';
import EffectSearchLight from '@/components/lights/effects/movement/EffectSearchLight.vue';
import EffectTableRotate from '@/components/lights/effects/movement/EffectTableRotate.vue';
import EffectZigZag from '@/components/lights/effects/movement/EffectZigZag.vue';
import { provideFieldsValid } from '@/utils/invalidFields';

const props = defineProps<{
  defaultProperties?: LightsButtonEffectMovement;
  fixedLightsGroupIds?: number[];
}>();

const uid = useId();
const fieldsValid = provideFieldsValid();

const emit = defineEmits<{
  'update:modelValue': [properties: LightsButtonEffectMovement];
  inputValid: [valid: boolean];
}>();

const chosenEffect = ref<LightsEffectsMovementCreateParams['type'] | undefined>(
  props.defaultProperties?.effectProps.type,
);
const lightsGroupIds = ref<number[]>(
  props.fixedLightsGroupIds ?? props.defaultProperties?.lightsGroupIds ?? [],
);
const effect = ref<LightsEffectsMovementCreateParams | undefined>(
  props.defaultProperties?.effectProps || undefined,
);

const effectOptions = computed(() => {
  return [
    { label: 'Classic rotate', value: MovementEffectsClassicRotate.CLASSIC_ROTATE },
    { label: 'Random position', value: MovementEffectsRandomPosition.RANDOM_POSITION },
    { label: 'Search light', value: MovementEffectsSearchLight.SEARCH_LIGHT },
    { label: 'Table rotate', value: MovementEffectsTableRotate.TABLE_ROTATE },
    { label: 'Zig zag', value: MovementEffectsZigZag.ZIG_ZAG },
  ];
});

const handleChange = () => {
  const inputIsValid: boolean =
    chosenEffect.value !== undefined && lightsGroupIds.value.length > 0 && fieldsValid.value;
  emit('inputValid', inputIsValid);

  if (effect.value === undefined) return;
  const properties: LightsButtonEffectMovement = {
    type: 'LightsButtonEffectMovement',
    lightsGroupIds: lightsGroupIds.value,
    effectProps: effect.value,
  };
  emit('update:modelValue', properties);
};

watch([chosenEffect, lightsGroupIds, effect, fieldsValid], handleChange);
onMounted(handleChange);
</script>

<style scoped></style>
