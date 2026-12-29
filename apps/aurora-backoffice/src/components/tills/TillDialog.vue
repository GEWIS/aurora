<template>
  <Button v-if="till" icon="pi pi-pen-to-square" :title="`Edit '${till.name}'`" @click="show" />
  <Button v-else icon="pi pi-plus" label="Add till" @click="show" />
  <Dialog
    v-model:visible="visible"
    dismissable-mask
    :header="till ? `Edit ${till.name}` : 'Add till'"
    modal
  >
    <form class="flex flex-col gap-4" @submit.prevent="save">
      <div class="flex flex-col gap-2">
        <label for="till-name">Name</label>
        <InputText id="till-name" v-model="name" autofocus maxlength="255" />
      </div>
      <div class="flex flex-col gap-2">
        <label for="till-location">Location</label>
        <InputText id="till-location" v-model="location" maxlength="255" />
      </div>
      <Button
        :disabled="name.trim().length === 0"
        label="Save"
        :loading="loading"
        severity="success"
        type="submit"
      />
    </form>
  </Dialog>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import type { TillResponse } from '@gewis/aurora-api-client';
import { useTillsStore } from '@/stores/tills.store';

const props = defineProps<{
  /**
   * Till to edit. Leave out to add a till.
   */
  till?: TillResponse;
}>();

const store = useTillsStore();
const visible = ref(false);
const loading = ref(false);
const name = ref('');
const location = ref('');

const show = () => {
  name.value = props.till?.name ?? '';
  location.value = props.till?.location ?? '';
  visible.value = true;
};

const save = async () => {
  const params = { name: name.value.trim(), location: location.value.trim() };
  loading.value = true;
  const saved = props.till
    ? await store.updateTill(props.till.id, params)
    : await store.createTill(params);
  loading.value = false;
  if (saved) visible.value = false;
};
</script>
