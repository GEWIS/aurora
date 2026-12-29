<template>
  <Button
    icon="pi pi-times"
    :loading="loading"
    severity="danger"
    :title="`Delete '${till.name}'`"
    @click="confirmRef?.confirmDialog"
  />
  <ConfirmWrapper
    ref="confirmRef"
    accept-label="Delete"
    :message="`Delete '${till.name}'? Its setup address stops working, so the machine has to be set up again.`"
    :on-accept="remove"
  />
</template>

<script setup lang="ts">
import { ref } from 'vue';
import type { TillResponse } from '@gewis/aurora-api-client';
import { useTillsStore } from '@/stores/tills.store';
import ConfirmWrapper from '@/components/wrapped/ConfirmWrapper.vue';

const props = defineProps<{
  till: TillResponse;
}>();

const store = useTillsStore();
const confirmRef = ref();
const loading = ref(false);

const remove = async () => {
  loading.value = true;
  await store.deleteTill(props.till.id);
  loading.value = false;
};
</script>
