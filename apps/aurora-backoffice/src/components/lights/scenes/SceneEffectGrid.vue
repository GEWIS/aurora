<template>
  <div class="flex flex-col gap-2 w-fit max-w-full">
    <div class="flex flex-row flex-wrap gap-2 items-center justify-between">
      <div class="flex flex-row gap-2 items-center">
        <span class="font-medium">Step length in</span>
        <SelectButton
          v-model="cycleTrigger"
          :allow-empty="false"
          option-label="label"
          option-value="value"
          :options="cycleTriggerOptions"
          size="small"
        />
      </div>
      <Button
        icon="pi pi-plus"
        label="Add step"
        outlined
        severity="secondary"
        size="small"
        @click="addStep()"
      />
    </div>

    <div class="overflow-x-auto rounded-lg border border-surface">
      <table class="border-collapse">
        <thead>
          <tr>
            <th
              class="sticky left-0 z-10 w-48 min-w-48 px-3 py-2 text-left text-sm font-medium text-muted-color bg-emphasis"
            >
              Lights group
            </th>
            <th
              v-for="(_, step) in stepLengths"
              :key="step"
              class="w-48 min-w-48 px-2 py-2 align-top font-normal border-l border-surface bg-emphasis"
            >
              <div class="flex flex-col gap-1">
                <div class="flex flex-row items-center justify-between">
                  <span class="text-sm font-semibold">Step {{ step + 1 }}</span>
                  <div class="flex flex-row">
                    <Button
                      icon="pi pi-copy"
                      rounded
                      severity="secondary"
                      size="small"
                      text
                      title="Duplicate step"
                      @click="duplicateStep(step)"
                    />
                    <Button
                      :disabled="stepLengths.length === 1"
                      icon="pi pi-times"
                      rounded
                      severity="secondary"
                      size="small"
                      text
                      title="Remove step"
                      @click="removeStep(step)"
                    />
                  </div>
                </div>
                <InputNumber
                  v-model="stepLengths[step]"
                  fluid
                  :input-id="`scene-step-length-${step}`"
                  :min="1"
                  size="small"
                  :suffix="cycleTrigger === LightsSceneCycleTrigger.TIME ? ' s' : ' beats'"
                  title="Step length"
                />
              </div>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, rowIndex) in rows" :key="row.groupId" class="group">
            <td class="sticky left-0 z-10 px-3 py-1.5 border-t border-surface" :style="stickyStyle">
              <div class="flex flex-row gap-2 items-center justify-between">
                <span class="truncate font-medium" :title="getGroupName(row.groupId)">
                  {{ getGroupName(row.groupId) }}
                </span>
                <Button
                  class="opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"
                  icon="pi pi-trash"
                  rounded
                  severity="danger"
                  size="small"
                  text
                  title="Remove lights group"
                  @click="rows.splice(rowIndex, 1)"
                />
              </div>
            </td>
            <td
              v-for="(cell, step) in row.steps"
              :key="step"
              class="w-48 max-w-48 p-1.5 align-top border-t border-l border-surface"
            >
              <div class="group/cell relative h-full">
                <button
                  class="w-full h-full min-h-16 p-2 rounded-md border flex flex-col gap-1 cursor-pointer transition-colors hover:border-primary"
                  :class="getCellClass(row, step)"
                  type="button"
                  @click="openCell(row, step)"
                >
                  <span
                    v-for="effect in getPickedEffects(cell)"
                    :key="effect.key"
                    class="flex flex-row gap-2 items-center min-w-0 max-w-full text-sm"
                  >
                    <i
                      v-if="effect.kind === 'movement'"
                      class="pi pi-arrows-alt text-xs text-muted-color"
                    />
                    <span
                      v-else-if="getEffectColors(effect.effect!).length > 0"
                      class="flex flex-row shrink-0 items-center"
                      :title="`${getEffectColors(effect.effect!).length} colors`"
                    >
                      <span
                        v-for="(color, i) in getEffectColors(effect.effect!).slice(0, 4)"
                        :key="i"
                        class="w-3 h-3 -ml-1 first:ml-0 rounded-full border border-surface"
                        :style="{ background: colorStore.getHexColor(color) }"
                      />
                      <span
                        v-if="getEffectColors(effect.effect!).length > 4"
                        class="ml-1 text-xs text-muted-color"
                      >
                        +{{ getEffectColors(effect.effect!).length - 4 }}
                      </span>
                    </span>
                    <i v-else class="pi pi-palette text-xs text-muted-color" />
                    <span class="truncate">{{ getEffectLabel(effect.effect!) }}</span>
                  </span>
                  <span
                    v-if="getPickedEffects(cell).length === 0 && cell.off"
                    class="m-auto text-sm"
                  >
                    <i class="pi pi-moon text-xs" /> Off
                  </span>
                  <span
                    v-else-if="
                      getPickedEffects(cell).length === 0 && getHeldStep(row, step) !== undefined
                    "
                    class="m-auto text-sm"
                    title="Keeps the effects of an earlier step"
                  >
                    <i class="pi pi-replay text-xs" /> Same as step
                    {{ getHeldStep(row, step)! + 1 }}
                  </span>
                  <i v-else-if="getPickedEffects(cell).length === 0" class="m-auto pi pi-plus" />
                </button>
                <Button
                  v-if="getPickedEffects(cell).length === 0"
                  class="absolute! top-1 right-1 opacity-0 group-hover/cell:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"
                  :icon="cell.off ? 'pi pi-replay' : 'pi pi-moon'"
                  rounded
                  severity="secondary"
                  size="small"
                  text
                  :title="cell.off ? 'Keep previous effects instead' : 'Turn off during this step'"
                  @click="cell.off = !cell.off"
                />
              </div>
            </td>
          </tr>
          <tr>
            <td class="sticky left-0 z-10 px-2 py-2 border-t border-surface" :style="stickyStyle">
              <Select
                v-if="availableGroups.length > 0"
                filter
                fluid
                :model-value="null"
                option-label="name"
                option-value="id"
                :options="availableGroups"
                placeholder="Add lights group"
                size="small"
                @update:model-value="(id: number) => addGroup(id)"
              />
            </td>
            <td class="border-t border-surface" :colspan="stepLengths.length" />
          </tr>
        </tbody>
      </table>
    </div>

    <small class="text-muted-color">
      <i class="pi pi-info-circle text-xs" /> Steps play from left to right and loop. During an
      empty step, a group keeps its previous effects unless you turn it off.
    </small>
  </div>

  <Dialog
    closable
    close-on-escape
    :header="editing ? `${getGroupName(editing.row.groupId)} · step ${editing.step + 1}` : ''"
    modal
    :style="{ width: '40vw' }"
    :visible="editing !== null"
    @update:visible="(v) => !v && closeCell()"
  >
    <div v-if="editing && editingCell" class="flex flex-col gap-3">
      <Tabs v-if="hasMovingHeads(editing.row.groupId)" v-model:value="editingKind">
        <TabList>
          <Tab v-for="kind in effectKinds" :key="kind.value" :value="kind.value">
            <span class="flex flex-row gap-2 items-center">
              <i :class="kind.icon" />
              {{ kind.label }}
              <span
                v-if="editingCell.effects.some((e) => e.kind === kind.value && e.effect)"
                class="w-1.5 h-1.5 rounded-full bg-primary"
                title="Has an effect"
              />
            </span>
          </Tab>
        </TabList>
      </Tabs>
      <SceneEffectEditor
        v-for="(effect, index) in editingCell.effects"
        v-show="effect.kind === editingKind"
        :key="effect.key"
        :default-effect="effect.effect"
        :kind="effect.kind"
        :lights-group-id="editing.row.groupId"
        @input-valid="(v) => (effect.valid = v)"
        @remove="editingCell.effects.splice(index, 1)"
        @update:model-value="(e) => pickEffect(effect, e)"
      />
      <div v-if="!hasKind(editingCell, editingKind)" class="flex flex-col gap-2 items-start">
        <small class="text-muted-color">
          {{
            editingCell.off
              ? 'This group is off during this step.'
              : getPickedEffects(editingCell).length === 0
                ? 'Without effects, this group keeps its previous effects during this step.'
                : `No ${editingKind} effect during this step.`
          }}
        </small>
        <Button
          :icon="editingKind === 'color' ? 'pi pi-palette' : 'pi pi-arrows-alt'"
          :label="`Add ${editingKind} effect`"
          severity="secondary"
          @click="addEffect(editingKind)"
        />
      </div>
    </div>
    <template #footer>
      <Button
        :disabled="!!editingCell && !isCellValid(editingCell)"
        label="Done"
        @click="closeCell()"
      />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, toRaw, watch } from 'vue';
import {
  type CreateSceneParams,
  type LightsEffectsColorCreateParams,
  type LightsEffectsMovementCreateParams,
  type LightsSceneResponse,
  LightsSceneCycleTrigger,
  MovementEffectsClassicRotate,
  MovementEffectsRandomPosition,
  MovementEffectsSearchLight,
  MovementEffectsTableRotate,
  MovementEffectsZigZag,
  type RgbColor,
} from '@gewis/aurora-api-client';
import SceneEffectEditor, {
  type SceneEffectKind,
} from '@/components/lights/scenes/SceneEffectEditor.vue';
import { useColorStore } from '@/stores/color.store';
import { useSubscriberStore } from '@/stores/subscriber.store';

type SceneEffect = LightsEffectsColorCreateParams | LightsEffectsMovementCreateParams;

const movementEffectTypes: string[] = [
  MovementEffectsClassicRotate.CLASSIC_ROTATE,
  MovementEffectsRandomPosition.RANDOM_POSITION,
  MovementEffectsSearchLight.SEARCH_LIGHT,
  MovementEffectsTableRotate.TABLE_ROTATE,
  MovementEffectsZigZag.ZIG_ZAG,
];

const getEffectLabel = (effect: SceneEffect): string =>
  effect.type.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`);

const getEffectColors = (effect: SceneEffect): RgbColor[] => {
  if ('colors' in effect.props) return effect.props.colors.filter((c) => c);
  if ('color' in effect.props && effect.props.color) return [effect.props.color];
  return [];
};

interface CellEffect {
  key: number;
  kind: SceneEffectKind;
  effect?: SceneEffect;
  valid: boolean;
}

interface Cell {
  effects: CellEffect[];
  off: boolean;
}

interface GroupRow {
  groupId: number;
  steps: Cell[];
}

const props = defineProps<{
  defaultScene?: LightsSceneResponse;
}>();

const emit = defineEmits<{
  'update:modelValue': [
    steps: Pick<CreateSceneParams, 'cycleTrigger' | 'stepLengths' | 'effects' | 'blackouts'>,
  ];
  inputValid: [valid: boolean];
}>();

const subscriberStore = useSubscriberStore();
const colorStore = useColorStore();

const stickyStyle = { background: 'var(--p-dialog-background)' };

const cycleTriggerOptions = [
  { label: 'Seconds', value: LightsSceneCycleTrigger.TIME },
  { label: 'Beats', value: LightsSceneCycleTrigger.BEATS },
];

let nextKey = 0;
const newCellEffect = (kind: SceneEffectKind, effect?: SceneEffect): CellEffect => ({
  key: nextKey++,
  kind,
  effect,
  valid: effect !== undefined,
});
const newCell = (): Cell => ({ effects: [], off: false });

const cycleTrigger = ref<LightsSceneCycleTrigger>(
  props.defaultScene?.cycleTrigger ?? LightsSceneCycleTrigger.TIME,
);
const stepLengths = ref<number[]>([...(props.defaultScene?.stepLengths ?? [30])]);
const rows = ref<GroupRow[]>([]);
const editing = ref<{ row: GroupRow; step: number } | null>(null);
const editingKind = ref<SceneEffectKind>('color');
const editingCell = computed(() =>
  editing.value ? editing.value.row.steps[editing.value.step] : null,
);

const effectKinds: { value: SceneEffectKind; label: string; icon: string }[] = [
  { value: 'color', label: 'Color', icon: 'pi pi-palette' },
  { value: 'movement', label: 'Movement', icon: 'pi pi-arrows-alt' },
];

const addGroup = (groupId: number): GroupRow => {
  rows.value.push({ groupId, steps: stepLengths.value.map(newCell) });
  return rows.value[rows.value.length - 1];
};

const getRow = (groupId: number): GroupRow =>
  rows.value.find((r) => r.groupId === groupId) ?? addGroup(groupId);

props.defaultScene?.effects.forEach(({ lightsGroups, step, ...effect }) => {
  const kind = movementEffectTypes.includes(effect.type) ? 'movement' : 'color';
  lightsGroups.forEach(({ id }) =>
    getRow(id).steps[step].effects.push(newCellEffect(kind, effect)),
  );
});
props.defaultScene?.blackouts.forEach(({ lightsGroups, step }) => {
  lightsGroups.forEach(({ id }) => (getRow(id).steps[step].off = true));
});

const addStep = () => {
  stepLengths.value.push(stepLengths.value[stepLengths.value.length - 1]);
  rows.value.forEach((r) => r.steps.push(newCell()));
};

const addEffect = (kind: SceneEffectKind) => {
  editingCell.value?.effects.push(newCellEffect(kind));
};

const pickEffect = (effect: CellEffect, picked: SceneEffect | undefined) => {
  effect.effect = picked;
  if (picked && editingCell.value) editingCell.value.off = false;
};

const getPickedEffects = (cell: Cell): CellEffect[] => cell.effects.filter((e) => e.effect);

const openCell = (row: GroupRow, step: number) => {
  const cell = row.steps[step];
  if (cell.effects.length === 0 && !cell.off) cell.effects.push(newCellEffect('color'));
  editingKind.value = hasKind(cell, 'movement') && !hasKind(cell, 'color') ? 'movement' : 'color';
  editing.value = { row, step };
};

watch(editingKind, (kind) => {
  if (editingCell.value && !editingCell.value.off && !hasKind(editingCell.value, kind)) {
    addEffect(kind);
  }
});

const closeCell = () => {
  if (!editing.value) return;
  const cell = editing.value.row.steps[editing.value.step];
  cell.effects = cell.effects.filter((e) => e.effect);
  editing.value = null;
};

const hasKind = (cell: Cell, kind: SceneEffectKind): boolean =>
  cell.effects.some((e) => e.kind === kind);

const hasMovingHeads = (groupId: number): boolean =>
  subscriberStore.movingHeadLightsGroups.some((g) => g.id === groupId);

const isCellValid = (cell: Cell): boolean => {
  const picked = getPickedEffects(cell);
  return (
    picked.every((e) => e.valid) &&
    picked.filter((e) => e.kind === 'color').length <= 1 &&
    picked.filter((e) => e.kind === 'movement').length <= 1
  );
};

const duplicateStep = (step: number) => {
  stepLengths.value.splice(step + 1, 0, stepLengths.value[step]);
  rows.value.forEach((r) =>
    r.steps.splice(step + 1, 0, {
      off: r.steps[step].off,
      effects: r.steps[step].effects.map((e) => ({
        ...newCellEffect(e.kind, e.effect && structuredClone(toRaw(e.effect))),
        valid: e.valid,
      })),
    }),
  );
};

const removeStep = (step: number) => {
  stepLengths.value.splice(step, 1);
  rows.value.forEach((r) => r.steps.splice(step, 1));
};

const getHeldStep = (row: GroupRow, step: number): number | undefined => {
  const filled = row.steps.flatMap((cell, s) =>
    getPickedEffects(cell).length > 0 || cell.off ? [s] : [],
  );
  return filled.filter((s) => s < step).pop() ?? filled.pop();
};

const getGroupName = (groupId: number): string =>
  subscriberStore.lightsGroups.find((g) => g.id === groupId)?.name ?? `Group ${groupId}`;

const availableGroups = computed(() =>
  subscriberStore.lightsGroups.filter((g) => !rows.value.some((r) => r.groupId === g.id)),
);

const getCellClass = (row: GroupRow, step: number): string => {
  const cell = row.steps[step];
  if (!isCellValid(cell)) return 'border-red-500';
  if (getPickedEffects(cell).length > 0) return 'border-surface bg-emphasis';
  if (cell.off) return 'border-surface bg-black/40 text-muted-color';
  return 'border-dashed border-surface text-muted-color';
};

watch(
  [cycleTrigger, stepLengths, rows],
  () => {
    const cells = rows.value.flatMap((row) =>
      row.steps.map((cell, step) => ({ groupId: row.groupId, step, cell })),
    );
    const effects = cells.flatMap(({ groupId, step, cell }) =>
      getPickedEffects(cell).map((e) => ({ groupId, step, e })),
    );
    const blackouts = cells.filter(({ cell }) => cell.off && getPickedEffects(cell).length === 0);
    emit(
      'inputValid',
      effects.length + blackouts.length > 0 &&
        cells.every(({ cell }) => isCellValid(cell)) &&
        stepLengths.value.every((l) => Number.isInteger(l) && l >= 1),
    );
    emit('update:modelValue', {
      cycleTrigger: cycleTrigger.value,
      stepLengths: [...stepLengths.value],
      effects: effects.map(({ groupId, step, e }) => ({
        ...e.effect!,
        step,
        lightsGroups: [groupId],
      })),
      blackouts: blackouts.map(({ groupId, step }) => ({ step, lightsGroups: [groupId] })),
    });
  },
  { deep: true, immediate: true },
);
</script>

<style scoped></style>
