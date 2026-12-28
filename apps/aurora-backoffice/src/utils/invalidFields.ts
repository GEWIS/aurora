import {
  computed,
  type ComputedRef,
  inject,
  type InjectionKey,
  onUnmounted,
  provide,
  ref,
  type Ref,
  watch,
} from 'vue';

const invalidFieldsKey: InjectionKey<Ref<Set<string>>> = Symbol('invalidFields');

export function provideFieldsValid(): ComputedRef<boolean> {
  const invalidFields = ref(new Set<string>());
  provide(invalidFieldsKey, invalidFields);
  return computed(() => invalidFields.value.size === 0);
}

export function reportInvalidField(id: string, invalid: Ref<boolean>): void {
  const invalidFields = inject(invalidFieldsKey, undefined);
  watch(invalid, (isInvalid) => {
    if (isInvalid) invalidFields?.value.add(id);
    else invalidFields?.value.delete(id);
  });
  onUnmounted(() => invalidFields?.value.delete(id));
}
