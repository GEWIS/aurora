import { hasRequiredColors, type LightsEffect } from '@/utils/effectUtils';

export type LaneKind = 'color' | 'movement' | 'strobe';

export interface EditorCue {
  key: number;
  lightsGroupId: number;
  kind: LaneKind;
  timestamp: number;
  duration: number;
  effect?: LightsEffect;
}

export const isSameLane = (
  a: Pick<EditorCue, 'lightsGroupId' | 'kind'>,
  b: Pick<EditorCue, 'lightsGroupId' | 'kind'>,
): boolean => a.lightsGroupId === b.lightsGroupId && a.kind === b.kind;

export const isCueComplete = ({ effect }: EditorCue): boolean =>
  !!effect && hasRequiredColors(effect);
