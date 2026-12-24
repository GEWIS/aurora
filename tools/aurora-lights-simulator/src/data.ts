import { useEffect, useState } from 'react';
import {
  getControllerLightsGroups,
  getControllerLightsSwitches,
  type LightsGroupResponse,
  type LightsSwitchResponse,
} from '@gewis/aurora-api-client';

export interface ControllerData {
  groups: LightsGroupResponse[];
  switches: LightsSwitchResponse[];
  error: string | null;
}

export function useControllerData(controllerId: number | null | undefined): ControllerData {
  const [groups, setGroups] = useState<LightsGroupResponse[]>([]);
  const [switches, setSwitches] = useState<LightsSwitchResponse[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (controllerId == null) {
      setGroups([]);
      setSwitches([]);
      setError(null);
      return undefined;
    }

    let cancelled = false;
    setError(null);

    Promise.all([
      getControllerLightsGroups({ path: { id: controllerId } }),
      getControllerLightsSwitches({ path: { id: controllerId } }),
    ])
      .then(([groupsRes, switchesRes]) => {
        if (cancelled) return;
        if (!groupsRes.response?.ok || !groupsRes.data) {
          throw new Error('Failed to load lights groups for this controller.');
        }
        if (!switchesRes.response?.ok || !switchesRes.data) {
          throw new Error('Failed to load lights switches for this controller.');
        }
        setGroups(groupsRes.data);
        setSwitches(switchesRes.data);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load controller data.');
      });

    return () => {
      cancelled = true;
    };
  }, [controllerId]);

  return { groups, switches, error };
}
