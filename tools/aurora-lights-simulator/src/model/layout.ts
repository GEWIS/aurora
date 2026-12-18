import type {
  FixtureInGroupResponseMovingHeadRgbResponse,
  FixtureInGroupResponseMovingHeadWheelResponse,
  FixtureInGroupResponseParResponse,
  LightsGroupResponse,
} from '@gewis/aurora-api-client';
import { fixturePosition, type GroupPlacement, type Point } from './geometry';

export type { GroupPlacement, Point };

export type RoomFeature =
  | {
      id: string;
      label?: string;
      kind: 'bar' | 'booth' | 'zone' | 'wall';
      shape?: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      labelPos?: Point;
    }
  | {
      id: string;
      label?: string;
      kind: 'bar' | 'booth' | 'zone' | 'wall';
      shape: 'polygon';
      points: Point[];
      labelPos?: Point;
    };

export interface RoomLayout {
  id: string;
  name: string;
  /** Controller names this layout auto-matches (case-insensitive). */
  controllers?: string[];
  /** Room canvas dimensions in metres. */
  size: { width: number; depth: number };
  /** Room walls polygon in metres. */
  outline: Point[];
  /** Static architectural features (bar, walls, zones). */
  features: RoomFeature[];
  /** Placement rules keyed by `LightsGroupResponse.name`. */
  groups: Record<string, GroupPlacement>;
}

export type GroupFixture =
  | { kind: 'par'; entry: FixtureInGroupResponseParResponse }
  | { kind: 'movingHeadRgb'; entry: FixtureInGroupResponseMovingHeadRgbResponse }
  | { kind: 'movingHeadWheel'; entry: FixtureInGroupResponseMovingHeadWheelResponse };

export interface UnplacedFixture {
  key: string;
  groupId: number;
  groupName: string;
  fixture: GroupFixture;
}

export interface PlacedFixture extends UnplacedFixture {
  position: Point;
}

export interface PlacedGroup {
  group: LightsGroupResponse;
  placement: GroupPlacement;
  fixtures: PlacedFixture[];
}

export interface UnplacedGroup {
  group: LightsGroupResponse;
  fixtures: UnplacedFixture[];
}

export interface RoomPlacementResult {
  placed: PlacedGroup[];
  unplaced: UnplacedGroup[];
}

function collectGroupFixtures(group: LightsGroupResponse): UnplacedFixture[] {
  const combined: GroupFixture[] = [
    ...group.pars.map((entry): GroupFixture => ({ kind: 'par', entry })),
    ...group.movingHeadRgbs.map((entry): GroupFixture => ({ kind: 'movingHeadRgb', entry })),
    ...group.movingHeadWheels.map((entry): GroupFixture => ({ kind: 'movingHeadWheel', entry })),
  ];

  combined.sort((a, b) => {
    if (a.entry.positionY !== b.entry.positionY) {
      return a.entry.positionY - b.entry.positionY;
    }
    if (a.entry.positionX !== b.entry.positionX) {
      return a.entry.positionX - b.entry.positionX;
    }
    return a.entry.firstChannel - b.entry.firstChannel;
  });

  return combined.map((fixture) => ({
    key: `${group.id}:${fixture.kind}:${fixture.entry.id}`,
    groupId: group.id,
    groupName: group.name,
    fixture,
  }));
}

/**
 * Partition lights groups into placed (matching `layout.groups`) and unplaced
 * so renamed or newly added groups — or controllers without a layout — remain visible.
 */
export function placeGroups(
  layout: RoomLayout | null,
  groups: readonly LightsGroupResponse[],
): RoomPlacementResult {
  const placed: PlacedGroup[] = [];
  const unplaced: UnplacedGroup[] = [];

  for (const group of groups) {
    const fixtures = collectGroupFixtures(group);
    const placement =
      layout && Object.hasOwn(layout.groups, group.name) ? layout.groups[group.name] : undefined;

    if (!placement) {
      unplaced.push({ group, fixtures });
      continue;
    }

    const placedFixtures: PlacedFixture[] =
      placement.sharedAddress &&
      fixtures.length === 1 &&
      placement.positions &&
      placement.positions.length > 1
        ? placement.positions.map((position, idx) => ({
            ...fixtures[0],
            key: `${fixtures[0].key}@${idx}`,
            position,
          }))
        : fixtures.map((item, index) => ({
            ...item,
            position: fixturePosition(placement, item.fixture.entry, index),
          }));

    placed.push({
      group,
      placement,
      fixtures: placedFixtures,
    });
  }

  return { placed, unplaced };
}
