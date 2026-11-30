<template>
  <Panel :header="kind === 'color' ? 'Color effect' : 'Movement effect'">
    <template #icons>
      <Button
        icon="pi pi-trash"
        severity="danger"
        size="small"
        title="Remove effect"
        @click="$emit('remove')"
      />
    </template>
    <div class="flex flex-col gap-4">
      <ButtonDialogEffectColor
        v-if="kind === 'color'"
        :default-properties="defaultColorProperties"
        :fixed-lights-group-ids="[lightsGroupId]"
        show-colors
        @input-valid="(v) => (childValid = v)"
        @update:model-value="(p) => (effect = p.effectProps)"
      />
      <ButtonDialogEffectMovement
        v-else
        :default-properties="defaultMovementProperties"
        :fixed-lights-group-ids="[lightsGroupId]"
        @input-valid="(v) => (childValid = v)"
        @update:model-value="(p) => (effect = p.effectProps)"
      />
    </div>
  </Panel>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import type {
  LightsButtonEffectColor,
  LightsButtonEffectMovement,
  LightsEffectsColorCreateParams,
  LightsEffectsMovementCreateParams,
} from '@gewis/aurora-api-client';
import ButtonDialogEffectColor from '@/components/lights/effects/button/ButtonDialogEffectColor.vue';
import ButtonDialogEffectMovement from '@/components/lights/effects/button/ButtonDialogEffectMovement.vue';

type SceneEffect = LightsEffectsColorCreateParams | LightsEffectsMovementCreateParams;

export type SceneEffectKind = 'color' | 'movement';

const props = defineProps<{
  kind: SceneEffectKind;
  lightsGroupId: number;
  defaultEffect?: SceneEffect;
}>();

const emit = defineEmits<{
  'update:modelValue': [effect: SceneEffect | undefined];
  inputValid: [valid: boolean];
  remove: [];
}>();

const defaultColorProperties: LightsButtonEffectColor | undefined =
  props.defaultEffect && props.kind === 'color'
    ? {
        type: 'LightsButtonEffectColor',
        lightsGroupIds: [props.lightsGroupId],
        effectProps: props.defaultEffect as LightsEffectsColorCreateParams,
      }
    : undefined;
const defaultMovementProperties: LightsButtonEffectMovement | undefined =
  props.defaultEffect && props.kind === 'movement'
    ? {
        type: 'LightsButtonEffectMovement',
        lightsGroupIds: [props.lightsGroupId],
        effectProps: props.defaultEffect as LightsEffectsMovementCreateParams,
      }
    : undefined;

const effect = ref<SceneEffect | undefined>();
const childValid = ref<boolean>(false);

const hasColors = (e: SceneEffect): boolean => {
  if ('colors' in e.props) return e.props.colors.length > 0;
  if ('color' in e.props) return !!e.props.color;
  return true;
};

watch([effect, childValid], () => {
  emit('inputValid', childValid.value && !!effect.value && hasColors(effect.value));
  emit('update:modelValue', effect.value);
});
</script>

<style scoped></style>
