<template>
  <AppContainer icon="pi-sliders-h" title="Scenes">
    <template #header>
      <div class="flex flex-row gap-5 align-items-center">
        <SceneDialogCreate v-if="isPrivileged" />
        <Button
          :disabled="store.activeSceneId === null || store.loading"
          size="small"
          @click="store.clearScene()"
        >
          <i class="pi pi-moon mr-2" />
          Clear scene
        </Button>
        <BeatVisualizer />
      </div>
    </template>
    <DataTable :loading="store.loading" :value="store.scenes">
      <Column field="name" header="Name">
        <template #body="slotProps">
          <div class="flex flex-row gap-2 items-center">
            {{ slotProps.data.name }}
            <Tag
              v-if="slotProps.data.id === store.activeSceneId"
              severity="success"
              value="Active"
            />
          </div>
        </template>
      </Column>
      <Column field="favorite" header="Favorite">
        <template #body="slotProps">
          <i v-if="slotProps.data.favorite" class="pi pi-check" />
          <i v-else class="pi pi-times" />
        </template>
      </Column>
      <Column header="Effects">
        <template #body="slotProps">
          <div class="flex flex-col gap-3">
            <template v-if="slotProps.data.stepLengths.length > 1">
              <span class="text-sm text-muted-color">{{ getSceneSummary(slotProps.data) }}</span>
              <div class="flex flex-row flex-wrap gap-1">
                <SavedEffect
                  v-for="(effect, index) in getDistinctEffects(slotProps.data)"
                  :key="index"
                  :effect="effect"
                />
                <Chip v-if="slotProps.data.blackouts.length > 0">
                  <span class="flex flex-row gap-1 items-center">
                    <i class="pi pi-moon text-xs" /> Off
                  </span>
                </Chip>
              </div>
              <Button
                class="self-start"
                :icon="
                  expandedSceneIds.includes(slotProps.data.id)
                    ? 'pi pi-chevron-up'
                    : 'pi pi-chevron-down'
                "
                :label="expandedSceneIds.includes(slotProps.data.id) ? 'Hide steps' : 'Show steps'"
                severity="secondary"
                size="small"
                text
                @click="toggleExpanded(slotProps.data.id)"
              />
            </template>
            <div
              v-for="(length, step) in slotProps.data.stepLengths.length === 1 ||
              expandedSceneIds.includes(slotProps.data.id)
                ? slotProps.data.stepLengths
                : []"
              :key="step"
              class="flex flex-col gap-1"
            >
              <span
                v-if="slotProps.data.stepLengths.length > 1"
                class="text-xs font-semibold text-muted-color"
              >
                Step {{ step + 1 }} ·
                {{ length }}
                {{
                  slotProps.data.cycleTrigger === LightsSceneCycleTrigger.TIME
                    ? 's'
                    : length === 1
                      ? 'beat'
                      : 'beats'
                }}
              </span>
              <!-- One row per effect with its lights groups next to it, aligned in a second column -->
              <div class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 items-center">
                <template
                  v-for="(effect, index) in slotProps.data.effects.filter(
                    (e: LightsSceneEffectResponse) => e.step === step,
                  )"
                  :key="index"
                >
                  <SavedEffect :effect="effect" />
                  <span class="text-sm italic text-muted-color">
                    {{ effect.lightsGroups.map((g: BaseLightsGroupResponse) => g.name).join(', ') }}
                  </span>
                </template>
                <template
                  v-for="blackout in slotProps.data.blackouts.filter(
                    (b: LightsSceneBlackoutResponse) => b.step === step,
                  )"
                  :key="`off-${blackout.step}`"
                >
                  <Chip>
                    <span class="flex flex-row gap-1 items-center">
                      <i class="pi pi-moon text-xs" /> Off
                    </span>
                  </Chip>
                  <span class="text-sm italic text-muted-color">
                    {{
                      blackout.lightsGroups.map((g: BaseLightsGroupResponse) => g.name).join(', ')
                    }}
                  </span>
                </template>
              </div>
              <span
                v-if="
                  !slotProps.data.effects.some((e: LightsSceneEffectResponse) => e.step === step) &&
                  !slotProps.data.blackouts.some(
                    (b: LightsSceneBlackoutResponse) => b.step === step,
                  )
                "
                class="text-sm italic text-muted-color"
              >
                All groups keep their previous effects
              </span>
            </div>
          </div>
        </template>
      </Column>
      <Column header="Actions">
        <template #body="slotProps">
          <div class="flex flex-row gap-1 items-center">
            <Button
              :severity="slotProps.data.id === store.activeSceneId ? 'secondary' : undefined"
              size="small"
              title="Apply scene"
              @click="store.applyScene(slotProps.data)"
            >
              <i class="pi pi-lightbulb" />
            </Button>
            <template v-if="isPrivileged">
              <SceneDialogUpdate :scene="slotProps.data" />
              <SceneDeleteButton :id="slotProps.data.id" />
            </template>
          </div>
        </template>
      </Column>
    </DataTable>
  </AppContainer>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  type BaseLightsGroupResponse,
  type LightsSceneBlackoutResponse,
  type LightsSceneEffectResponse,
  type LightsSceneResponse,
  LightsSceneCycleTrigger,
} from '@gewis/aurora-api-client';
import BeatVisualizer from '@/components/audio/BeatVisualizer.vue';
import { useSceneControllerStore } from '@/stores/scene-controller.store';
import { useAuthStore } from '@/stores/auth.store';
import SceneDeleteButton from '@/components/lights/scenes/SceneDeleteButton.vue';
import SceneDialogCreate from '@/components/lights/scenes/SceneDialogCreate.vue';
import SceneDialogUpdate from '@/components/lights/scenes/SceneDialogUpdate.vue';
import SavedEffect from '@/components/lights/effects/SavedEffect.vue';
import AppContainer from '@/layout/AppContainer.vue';

const store = useSceneControllerStore();
void store.initPage();

const authStore = useAuthStore();
const isPrivileged = computed(() => authStore.isInSecurityGroup('scenes', 'privileged'));

const expandedSceneIds = ref<number[]>([]);
const toggleExpanded = (id: number) => {
  expandedSceneIds.value = expandedSceneIds.value.includes(id)
    ? expandedSceneIds.value.filter((i) => i !== id)
    : [...expandedSceneIds.value, id];
};

const getSceneSummary = (scene: LightsSceneResponse): string => {
  const unit = scene.cycleTrigger === LightsSceneCycleTrigger.TIME ? 's' : 'beats';
  const total = scene.stepLengths.reduce((sum, length) => sum + length, 0);
  const groupIds = new Set(
    [...scene.effects, ...scene.blackouts].flatMap((e) => e.lightsGroups.map((g) => g.id)),
  );
  return `${scene.stepLengths.length} steps · ${total} ${unit} per loop · ${groupIds.size} groups`;
};

/** Every effect the scene uses once, regardless of its steps and lights groups */
const getDistinctEffects = (scene: LightsSceneResponse): LightsSceneEffectResponse[] => {
  const effects = new Map<string, LightsSceneEffectResponse>();
  scene.effects.forEach((e) => effects.set(`${e.type}\0${JSON.stringify(e.props)}`, e));
  return Array.from(effects.values());
};
</script>

<style lang="scss">
@use '@/assets/layout/layout.scss';

th {
  @extend h6;
}
</style>
