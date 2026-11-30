<template>
  <Dialog
    :breakpoints="{ '1199px': '75vw', '575px': '90vw' }"
    closable
    close-on-escape
    dismissable-mask
    :dt="dialogTokens"
    :header="originalScene ? `Edit &quot;${originalScene.name}&quot;` : 'Create new scene'"
    :keep-in-view-port="false"
    modal
    :style="{ width: '70vw' }"
    :visible="visible"
    @update:visible="(v) => $emit('update:visible', v)"
  >
    <div class="flex flex-col gap-4">
      <div class="flex flex-row flex-wrap gap-x-4 gap-y-2 items-end">
        <FloatLabel class="grow" variant="on">
          <InputText id="scene-name" v-model="name" autocomplete="off" class="w-full" type="text" />
          <label for="scene-name">Name</label>
        </FloatLabel>
        <div class="flex flex-row gap-2 items-center min-h-10">
          <ToggleSwitch v-model="favorite" input-id="scene-favorite" />
          <label for="scene-favorite">Favorite (shown on the dashboard)</label>
        </div>
      </div>
      <SceneEffectGrid
        :default-scene="originalScene"
        @input-valid="(v) => (stepsValid = v)"
        @update:model-value="(s) => (steps = s)"
      />
    </div>
    <template #footer>
      <div class="flex flex-row justify-end w-full">
        <Button :disabled="!canSave" :loading="loading" severity="success" @click="saveScene">
          Save changes
        </Button>
      </div>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { CreateSceneParams, LightsSceneResponse } from '@gewis/aurora-api-client';
import SceneEffectGrid from '@/components/lights/scenes/SceneEffectGrid.vue';
import { toastError } from '@/utils/toastHandler';

const props = defineProps<{
  originalScene?: LightsSceneResponse;
  visible: boolean;
  onSave: (params: CreateSceneParams) => Promise<void>;
}>();

const emit = defineEmits<{
  'update:visible': [visible: boolean];
}>();

const dialogTokens = {
  content: { padding: '0.5rem {overlay.modal.padding} 0' },
  footer: { padding: '{overlay.modal.padding}' },
};

const loading = ref<boolean>(false);
const name = ref<string>('');
const favorite = ref<boolean>(false);
const steps =
  ref<Pick<CreateSceneParams, 'cycleTrigger' | 'stepLengths' | 'effects' | 'blackouts'>>();
const stepsValid = ref<boolean>(false);

const resetForm = () => {
  name.value = props.originalScene?.name ?? '';
  favorite.value = props.originalScene?.favorite ?? false;
};
watch(
  () => props.visible,
  (visible) => {
    if (visible) resetForm();
  },
  { immediate: true },
);

const canSave = computed(
  () => !loading.value && name.value.trim() !== '' && stepsValid.value && !!steps.value,
);

const saveScene = async () => {
  if (!canSave.value) return;

  loading.value = true;
  try {
    await props.onSave({
      name: name.value.trim(),
      favorite: favorite.value,
      ...steps.value!,
    });
    emit('update:visible', false);
  } catch (error: unknown) {
    if (error instanceof Error) {
      toastError({ title: 'Could not save scene', body: error.message });
    }
  } finally {
    loading.value = false;
  }
};
</script>

<style scoped></style>
