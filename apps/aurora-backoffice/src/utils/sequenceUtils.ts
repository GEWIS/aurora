import _ from 'lodash';
import {
  ColorEffectsStaticColor,
  ColorEffectsStrobe,
  type SequenceCueParams,
} from '@gewis/aurora-api-client';
import { hasRequiredColors, type LightsEffect } from '@/utils/effectUtils';

export const TIME_STEP = 500;
const MIN_EXACT_DURATION = 50;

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

export const isOverlapping = (a: EditorCue, b: EditorCue): boolean =>
  isSameLane(a, b) &&
  a.timestamp < b.timestamp + b.duration &&
  b.timestamp < a.timestamp + a.duration;

export const isCueComplete = ({ effect }: EditorCue): boolean =>
  !!effect && hasRequiredColors(effect);

/** Get the cues as the API expects them. All cues have to be complete */
export const toCueParams = (cues: EditorCue[]): SequenceCueParams[] =>
  cues.map(({ lightsGroupId, timestamp, duration, effect }) => ({
    lightsGroupId,
    timestamp,
    duration,
    effect: effect!,
  }));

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

/** Move cues together, until the first one hits another cue or the start or end of the song */
export const moveCues = (
  moving: EditorCue[],
  others: EditorCue[],
  delta: number,
  songLength: number,
): EditorCue[] => {
  const keys = new Set(moving.map((c) => c.key));
  const lanes = _.groupBy([...moving, ...others], (c) => `${c.lightsGroupId} ${c.kind}`);
  let min = -Infinity;
  let max = Infinity;
  for (const lane of Object.values(lanes)) {
    let previousEnd = 0;
    let previousMoves = false;
    for (const cue of _.sortBy(lane, 'timestamp')) {
      const moves = keys.has(cue.key);
      if (moves && !previousMoves) min = Math.max(min, previousEnd - cue.timestamp);
      if (!moves && previousMoves) max = Math.min(max, cue.timestamp - previousEnd);
      previousEnd = cue.timestamp + cue.duration;
      previousMoves = moves;
    }
    if (previousMoves) max = Math.min(max, songLength - previousEnd);
  }
  const allowed = clamp(delta, min, max);
  return moving.map((c) => ({ ...c, timestamp: c.timestamp + allowed }));
};

export const resizeCue = (
  cue: EditorCue,
  others: EditorCue[],
  position: number,
  songLength: number,
  exact: boolean,
): EditorCue => {
  const lane = others.filter((c) => isSameLane(c, cue));
  const minDuration = Math.min(cue.duration, exact ? MIN_EXACT_DURATION : TIME_STEP);
  const end = clamp(
    position,
    cue.timestamp + minDuration,
    getFreeSpace(lane, cue.timestamp, songLength).end,
  );
  return setCueTimes(cue, cue.timestamp, end - cue.timestamp);
};
