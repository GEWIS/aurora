<template>
  <div class="col-span-full flex flex-col gap-2">
    <span class="text-sm text-muted-color">
      <template v-if="singleColor">Color: {{ modelValue[0] ?? 'pick one' }}</template>
      <template v-else>Colors: {{ modelValue.join(', ') || 'pick one or more' }}</template>
    </span>
    <div
      :aria-label="singleColor ? 'Color' : 'Colors'"
      class="flex flex-row flex-wrap gap-3 pl-1 pb-3"
      role="group"
    >
      <button
        v-for="color in colors"
        :key="color"
        :aria-label="color"
        :aria-pressed="modelValue.includes(color)"
        class="flex items-center justify-center w-[24px] h-[24px] rounded-full border border-surface-400 cursor-pointer outline-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--p-text-color)"
        :class="{ 'outline-2 outline-offset-2': modelValue.includes(color) }"
        :style="{ background: store.getHexColor(color) }"
        :title="color"
        type="button"
        @click="handleColorClick(color)"
      >
        <!-- Has the same hex color as white -->
        <i v-if="color === RgbColor.BLINDINGWHITE" class="pi pi-sun text-sm! text-surface-500" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { RgbColor } from '@gewis/aurora-api-client';
import { useColorStore } from '@/stores/color.store';

const store = useColorStore();

const props = defineProps<{
  singleColor?: boolean;
  modelValue: RgbColor[];
}>();
const emit = defineEmits<{
  'update:modelValue': [colors: RgbColor[]];
}>();

const colors = Object.values(RgbColor);

const handleColorClick = (color: RgbColor) => {
  let selectedColors = [...props.modelValue];
  const i = selectedColors.findIndex((c) => c === color);
  if (props.singleColor) {
    selectedColors = [color];
  } else if (i < 0) {
    selectedColors.push(color);
  } else {
    selectedColors.splice(i, 1);
  }
  emit('update:modelValue', selectedColors);
};
</script>

<style scoped></style>
