import {
  ColorEffectsSingleFlood,
  ColorEffectsStaticColor,
  type LightsEffectsColorCreateParams,
  type LightsEffectsMovementCreateParams,
  MovementEffectsClassicRotate,
  MovementEffectsFixedPosition,
  MovementEffectsRandomPosition,
  MovementEffectsSearchLight,
  MovementEffectsTableRotate,
  MovementEffectsZigZag,
  RgbColor,
} from '@gewis/aurora-api-client';

export type LightsEffect = LightsEffectsColorCreateParams | LightsEffectsMovementCreateParams;

const movementEffectTypes: string[] = [
  MovementEffectsClassicRotate.CLASSIC_ROTATE,
  MovementEffectsFixedPosition.FIXED_POSITION,
  MovementEffectsRandomPosition.RANDOM_POSITION,
  MovementEffectsSearchLight.SEARCH_LIGHT,
  MovementEffectsTableRotate.TABLE_ROTATE,
  MovementEffectsZigZag.ZIG_ZAG,
];

export const isMovementEffect = (effect: LightsEffect): boolean =>
  movementEffectTypes.includes(effect.type);

export const getEffectLabel = (effect: LightsEffect): string =>
  effect.type.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`);

export const hasRequiredColors = (effect: LightsEffect): boolean => {
  if ('colors' in effect.props) return effect.props.colors.length > 0;
  return effect.type !== ColorEffectsStaticColor.STATIC_COLOR || !!effect.props.color;
};

export const getEffectColors = (effect: LightsEffect): RgbColor[] => {
  if ('colors' in effect.props) return effect.props.colors.filter((c) => c);
  if ('color' in effect.props && effect.props.color) return [effect.props.color];
  return effect.type === ColorEffectsSingleFlood.SINGLE_FLOOD ? [RgbColor.ORANGE] : [];
};
