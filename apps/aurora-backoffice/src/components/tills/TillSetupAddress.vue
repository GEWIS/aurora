<template>
  <Button
    v-if="address === undefined"
    icon="pi pi-eye"
    label="Show"
    :loading="loading"
    severity="secondary"
    @click="show"
  />
  <div v-else class="flex flex-col gap-1">
    <InputGroup>
      <InputText aria-label="Setup address" readonly :value="address" />
      <InputGroupAddon>
        <Button icon="pi pi-copy" severity="secondary" title="Copy setup address" @click="copy" />
        <Button
          icon="pi pi-eye-slash"
          severity="secondary"
          title="Hide setup address"
          @click="store.hideKey(till.id)"
        />
      </InputGroupAddon>
    </InputGroup>
    <small>Open this on the Aurora screen address, on the till itself.</small>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { TillResponse } from '@gewis/aurora-api-client';
import { useTillsStore } from '@/stores/tills.store';
import { toastError, toastSuccess } from '@/utils/toastHandler';

const props = defineProps<{
  till: TillResponse;
}>();

const store = useTillsStore();
const loading = ref(false);

const address = computed(() => {
  const key = store.keys[props.till.id];
  return key && `/till?key=${key}`;
});

const show = async () => {
  loading.value = true;
  await store.showKey(props.till.id);
  loading.value = false;
};

const copy = async () => {
  if (!address.value) return;
  try {
    await navigator.clipboard.writeText(address.value);
    toastSuccess({ title: props.till.name, body: 'Setup address copied.' });
  } catch {
    toastError({ title: props.till.name, body: 'Copying failed. Select the address instead.' });
  }
};
</script>
