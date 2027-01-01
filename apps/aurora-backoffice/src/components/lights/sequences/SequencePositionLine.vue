<template>
  <div
    ref="line"
    class="absolute inset-y-0 left-0 z-2 border-l-2 border-green-500 pointer-events-none"
  />
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { useSequenceControllerStore } from '@/stores/sequence-controller.store';

const props = defineProps<{
  songLength: number;
}>();

const store = useSequenceControllerStore();

const line = ref<HTMLElement>();
let frame = 0;

// Sets the style directly, because rendering the timeline every frame is slow with many cues
const move = () => {
  const position = Math.min(store.getPosition(), props.songLength);
  line.value!.style.transform = `translateX(calc(${position} * var(--ms-width)))`;
  frame = requestAnimationFrame(move);
};

onMounted(move);
onUnmounted(() => cancelAnimationFrame(frame));
</script>

<style scoped></style>
