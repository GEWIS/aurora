<template>
  <div class="flex flex-col gap-3 w-full">
    <FloatLabel variant="on">
      <InputNumber
        fluid
        :input-id="inputId"
        :invalid="invalid"
        :max-fraction-digits="Number.isInteger(step) ? 0 : 2"
        :min-fraction-digits="0"
        :model-value="draft"
        @update:model-value="(newValue) => onChange(newValue)"
      />
      <label :for="inputId">{{ name }}</label>
    </FloatLabel>
    <Slider
      class="w-full"
      :max="max"
      :min="min"
      :model-value="value"
      :step="step"
      @change="(newValue) => onChange(newValue as number)"
    />
    <small v-if="invalid" class="text-red-500">Enter a value from {{ min }} to {{ max }}</small>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { reportInvalidField } from '@/utils/invalidFields';

const props = defineProps<{
  value: number;
  min: number;
  max: number;
  step: number;
  id: string;
  name: string;
}>();

const emit = defineEmits<{
  update: [value: number];
}>();

// The same effect settings can be shown multiple times on a page (e.g. in a scene)
const inputId = `${props.id}-${useId()}`;

const draft = ref<number | null>(props.value);
watch(
  () => props.value,
  (value) => (draft.value = value),
);

// A saved value outside the range stays valid until it is edited
const invalid = computed(
  () =>
    draft.value !== props.value &&
    (draft.value === null || draft.value < props.min || draft.value > props.max),
);
reportInvalidField(inputId, invalid);

const onChange = (newValue: number | null) => {
  draft.value = newValue;
  // InputNumber also emits on blur when nothing was typed
  if (newValue === null || invalid.value || newValue === props.value) return;
  emit('update', newValue);
};
</script>

<style scoped></style>
