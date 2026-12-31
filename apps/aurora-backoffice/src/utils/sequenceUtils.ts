import _ from 'lodash';
import { ColorEffectsStaticColor, ColorEffectsStrobe } from '@gewis/aurora-api-client';
import { hasRequiredColors, type LightsEffect } from '@/utils/effectUtils';

export const TIME_STEP = 500;
const MIN_EXACT_DURATION = 50;

export type LaneKind = 'color' | 'movement' | 'strobe';
export type DragMode = 'move' | 'resize';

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

/** The gap around a position in a lane, between the other cues and within the song */
export const getFreeSpace = (
  others: EditorCue[],
  position: number,
  songLength: number,
): { start: number; end: number } => {
  const [before, after] = _.partition(others, (c) => c.timestamp <= position);
  return {
    start: Math.max(0, ...before.map((c) => c.timestamp + c.duration)),
    end: Math.min(songLength, ...after.map((c) => c.timestamp)),
  };
};

const resizeEffect = (
  { effect, duration: oldDuration }: EditorCue,
  duration: number,
): LightsEffect | undefined => {
  if (duration === oldDuration) return effect;
  if (effect?.type === ColorEffectsStrobe.STROBE) return { ...effect, props: {} };
  if (effect?.type === ColorEffectsStaticColor.STATIC_COLOR) {
    const fade = _.pickBy(
      _.pick(effect.props, ['brightenTimeMs', 'dimTimeMs']),
      (t) => t === oldDuration,
    );
    return { ...effect, props: { ...effect.props, ..._.mapValues(fade, () => duration) } };
  }
  return effect;
};

/** A fade or strobe that takes the whole cue keeps doing that */
export const setCueTimes = (cue: EditorCue, timestamp: number, duration: number): EditorCue => ({
  ...cue,
  timestamp,
  duration,
  effect: resizeEffect(cue, duration),
});

// Without enough space, the minimum wins, so that a cue never gets a negative time or length
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Drag the start (move) or the end (resize) of a cue to a position, as far as its lane allows */
export const dragCue = (
  cues: EditorCue[],
  cue: EditorCue,
  mode: DragMode,
  position: number,
  songLength: number,
  exact: boolean,
): EditorCue => {
  const step = exact ? 1 : TIME_STEP;
  const target = Math.round(position / step) * step;
  const others = cues.filter((c) => c.key !== cue.key && isSameLane(c, cue));
  const space = getFreeSpace(others, cue.timestamp, songLength);

  if (mode === 'move') {
    return { ...cue, timestamp: clamp(target, space.start, space.end - cue.duration) };
  }
  const minDuration = Math.min(cue.duration, exact ? MIN_EXACT_DURATION : TIME_STEP);
  const end = clamp(target, cue.timestamp + minDuration, space.end);
  return setCueTimes(cue, cue.timestamp, end - cue.timestamp);
};
