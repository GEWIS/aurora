<template>
  <AppContainer icon="pi-shop" title="Tills">
    <template v-if="enabled && canManage" #header>
      <TillDialog />
    </template>
    <p v-if="!enabled">Tills are disabled in the server settings.</p>
    <DataTable v-else data-key="id" :loading="store.loading" :value="store.tills">
      <template #empty>There are no tills yet.</template>
      <Column header="Status">
        <template #body="{ data }">
          <StatusIcon :status="statusStore.tillStatus.get(data.id)" :subscriber="data" />
        </template>
      </Column>
      <Column field="name" header="Name" />
      <Column field="location" header="Location" />
      <Column header="Actions">
        <template #body="{ data }">
          <div class="flex flex-wrap gap-2">
            <TillReloadButton :home="false" :till="data" />
            <TillReloadButton home :till="data" />
          </div>
        </template>
      </Column>
      <Column v-if="canManage" header="Setup address">
        <template #body="{ data }">
          <TillSetupAddress :till="data" />
        </template>
      </Column>
      <Column v-if="canManage">
        <template #body="{ data }">
          <div class="flex gap-2">
            <TillDialog :till="data" />
            <TillDeleteButton :till="data" />
          </div>
        </template>
      </Column>
    </DataTable>
  </AppContainer>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue';
import { useAuthStore } from '@/stores/auth.store';
import { useServerSettingsStore } from '@/stores/server-settings.store';
import { useStatusStore } from '@/stores/status.store';
import { useTillsStore } from '@/stores/tills.store';
import AppContainer from '@/layout/AppContainer.vue';
import StatusIcon from '@/components/handlers/StatusIcon.vue';
import TillDeleteButton from '@/components/tills/TillDeleteButton.vue';
import TillDialog from '@/components/tills/TillDialog.vue';
import TillReloadButton from '@/components/tills/TillReloadButton.vue';
import TillSetupAddress from '@/components/tills/TillSetupAddress.vue';

const store = useTillsStore();
const statusStore = useStatusStore();
const settingsStore = useServerSettingsStore();

const enabled = computed(() => settingsStore.tillsEnabled);
const canManage = computed(() => useAuthStore().isInSecurityGroup('tills', 'privileged'));

watch(
  enabled,
  (isEnabled) => {
    if (isEnabled) void store.init();
  },
  { immediate: true },
);
</script>
