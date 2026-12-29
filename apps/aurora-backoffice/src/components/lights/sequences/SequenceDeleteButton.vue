<template>
  <Button
    :aria-label="`Delete ${sequence.title}`"
    severity="danger"
    size="small"
    title="Delete sequence"
    @click="openDialog()"
  >
    <i class="pi pi-trash" />
  </Button>
</template>

<script setup lang="ts">
import { useConfirm } from 'openvue/useconfirm';
import type { BaseSequenceResponse } from '@gewis/aurora-api-client';
import { useSequenceControllerStore } from '@/stores/sequence-controller.store';

const props = defineProps<{
  sequence: BaseSequenceResponse;
}>();

const store = useSequenceControllerStore();

const confirm = useConfirm();
const openDialog = () => {
  confirm.require({
    message: `Are you sure you want to delete the sequence of "${props.sequence.title}"?`,
    header: 'Are you sure?',
    rejectLabel: 'Cancel',
    acceptLabel: 'Yes',
    accept() {
      void store.deleteSequence(props.sequence.id);
    },
  });
};
</script>

<style scoped></style>
