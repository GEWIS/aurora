import type { DecodedMovement } from './decode';

export interface Point {
  x: number;
  y: number;
}

export interface GroupPlacement {
  origin: Point;
  /** Degrees clockwise in top-down SVG coordinates where `positionX` runs along. */
  rotation: number;
  /** Metres between integer grid positions. */
  spacing: number;
  /** Optional explicit room coordinates (metres) for non-linear groups. */
  positions?: Point[];
  /**
   * When true and the group contains a single DMX fixture, render that fixture at
   * every coordinate in `positions` (e.g. multiple daisy-chained lamps sharing one DMX address).
   */
  sharedAddress?: boolean;
  /** Optional explicit position for the group label (in metres). */
  labelPos?: Point;
}

export interface BeamOptions {
  /** Full pan sweep in degrees (default 540°). */
  panRangeDeg?: number;
  /** Full tilt sweep in degrees with `tilt = 0.5` straight down (default 270°). */
  tiltRangeDeg?: number;
  /** Fixture mounting height in metres (default 3.5m). */
  ceilingHeight?: number;
  /** Maximum horizontal reach in metres when tilt approaches/exceeds horizontal (default 6m). */
  maxReach?: number;
  /** Base floor spot radius in metres when pointing straight down (default 0.45m). */
  baseSpotRadius?: number;
}

export interface BeamSpot extends Point {
  /** Horizontal distance from the fixture to the floor spot in metres. */
  reach: number;
  /** Visual spot radius on the floor in metres. */
  radius: number;
}

export const DEFAULT_BEAM_OPTIONS: Required<BeamOptions> = {
  panRangeDeg: 540,
  tiltRangeDeg: 270,
  ceilingHeight: 3.5,
  maxReach: 6,
  baseSpotRadius: 0.45,
};

/**
 * Compute a fixture's top-down room position (in metres).
 * Uses `placement.positions[index]` when provided, otherwise transforms
 * `(positionX, positionY) * spacing` without dividing by `gridSizeX`/`gridSizeY`.
 */
export function fixturePosition(
  placement: GroupPlacement,
  fixture: { positionX: number; positionY: number },
  index: number,
): Point {
  const explicit = placement.positions?.[index];
  if (explicit) {
    return explicit;
  }

  const localX = fixture.positionX * placement.spacing;
  const localY = fixture.positionY * placement.spacing;
  const rad = (placement.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  return {
    x: placement.origin.x + localX * cos - localY * sin,
    y: placement.origin.y + localX * sin + localY * cos,
  };
}

/**
 * Project a moving head's pan/tilt onto the floor plane.
 * `tilt = 0.5` points straight down; tilt near or past horizontal (±90°) clamps to `maxReach`.
 */
export function beamSpot(
  position: Point,
  movement: DecodedMovement,
  options: BeamOptions = {},
): BeamSpot {
  const { panRangeDeg, tiltRangeDeg, ceilingHeight, maxReach, baseSpotRadius } = {
    ...DEFAULT_BEAM_OPTIONS,
    ...options,
  };

  const tiltDeg = (movement.tilt - 0.5) * tiltRangeDeg;
  const sign = tiltDeg < 0 ? -1 : 1;
  const absTiltDeg = Math.abs(tiltDeg);

  const reach =
    absTiltDeg >= 89
      ? maxReach
      : Math.min(maxReach, ceilingHeight * Math.tan((absTiltDeg * Math.PI) / 180));

  const panRad = (movement.pan * panRangeDeg * Math.PI) / 180;
  const x = position.x + Math.cos(panRad) * reach * sign;
  const y = position.y + Math.sin(panRad) * reach * sign;
  const radius = baseSpotRadius + reach * 0.08;

  return { x, y, reach, radius };
}
