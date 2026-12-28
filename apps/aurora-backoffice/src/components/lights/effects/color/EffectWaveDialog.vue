<template>
  <EffectSettingsDialog
    :can-save="effect.props.colors.length === 1"
    effect-name="Wave"
    @save="$emit('save', effect)"
  >
    <EffectWave v-model="effect" :show-colors="true" />
  </EffectSettingsDialog>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { ColorEffectsWave, type WaveCreateParams } from '@gewis/aurora-api-client';
import EffectSettingsDialog from '@/components/lights/effects/EffectSettingsDialog.vue';
import EffectWave from '@/components/lights/effects/color/EffectWave.vue';

defineEmits<{
  save: [effect: WaveCreateParams];
}>();

const effect = ref<WaveCreateParams>({
  type: ColorEffectsWave.WAVE,
  props: { colors: [] },
});
</script>

<style scoped></style>
