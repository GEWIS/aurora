<template>
  <Button
    :icon="home ? 'pi pi-home' : 'pi pi-refresh'"
    :label="home ? 'Return to home POS' : 'Reload'"
    :loading="loading"
    severity="secondary"
    @click="confirmRef?.confirmDialog"
  />
  <ConfirmWrapper
    ref="confirmRef"
    :accept-label="home ? 'Return to home POS' : 'Reload'"
    :message="message"
    :on-accept="reload"
  />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { TillResponse } from '@gewis/aurora-api-client';
import { useTillsStore } from '@/stores/tills.store';
import { toastError, toastSuccess } from '@/utils/toastHandler';
import ConfirmWrapper from '@/components/wrapped/ConfirmWrapper.vue';

const props = defineProps<{
  till: TillResponse;
  /**
   * Whether the till should also return to its home POS
   */
  home: boolean;
}>();

const store = useTillsStore();
const confirmRef = ref();
const loading = ref(false);

const message = computed(() => {
  const warning =
    'An open order is lost. If a card payment is running, the till no longer follows it. ' +
    'Check that nobody is using this till.';
  return props.home
    ? `Return '${props.till.name}' to its home POS? ${warning} If no home POS is set on the till, it only reloads.`
    : `Reload '${props.till.name}'? ${warning}`;
});

const reload = async () => {
  loading.value = true;
  const delivered = await store.reloadTill(props.till.id, props.home);
  loading.value = false;
  if (delivered) {
    toastSuccess({ title: props.till.name, body: 'The till is reloading.' });
  } else {
    toastError({ title: props.till.name, body: 'The till did not respond.' });
  }
};
</script>
