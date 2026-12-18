import type { RoomLayout } from '../layout';
import { GEWIS_LAYOUT } from './gewis';
import { HUBBLE_LAYOUT } from './hubble';

export { GEWIS_LAYOUT, HUBBLE_LAYOUT };

export const ROOM_LAYOUTS: readonly RoomLayout[] = [GEWIS_LAYOUT, HUBBLE_LAYOUT];

export function getLayoutById(id: string | null): RoomLayout | null {
  if (id == null) return null;
  return ROOM_LAYOUTS.find((layout) => layout.id === id) ?? null;
}

/**
 * Pick the built-in layout matching a controller name (case-insensitive),
 * or `null` when no layout matches so all groups fall back to the unplaced strip.
 */
export function resolveDefaultLayout(controllerName: string | null | undefined): RoomLayout | null {
  if (!controllerName) return null;
  const normalized = controllerName.trim().toLowerCase();
  return (
    ROOM_LAYOUTS.find((layout) =>
      layout.controllers?.some((name) => name.toLowerCase() === normalized),
    ) ?? null
  );
}
