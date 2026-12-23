import { useMemo, useState } from 'react';
import { client } from '@gewis/aurora-api-client/client';
import { KeyLoginForm, useControllerAuth } from './auth';
import { useControllerData } from './data';
import { useDmxPacket } from './dmx';
import { placeGroups, type UnplacedFixture } from './model/layout';
import { getLayoutById, resolveDefaultLayout, ROOM_LAYOUTS } from './model/layouts';
import { InspectorPanel, StatusHeader, SwitchesPanel, UnplacedGroupsStrip } from './Panels';
import { RoomView } from './RoomView';
import './index.css';

client.setConfig({
  baseUrl: '/api',
});

export default function App() {
  const {
    user,
    loading: authLoading,
    submitting,
    error: authError,
    loginWithKey,
  } = useControllerAuth();
  const controllerId = user?.lightsControllerId ?? null;

  const { groups, switches, error: dataError } = useControllerData(controllerId);

  const { packet, status: dmxStatus } = useDmxPacket(controllerId != null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // `undefined` means auto-select by controller name; `null` means explicitly "None (unplaced strip)"
  const [layoutOverride, setLayoutOverride] = useState<string | null | undefined>(undefined);

  const controllerName = groups[0]?.controller.name ?? user?.name ?? null;

  const activeLayout = useMemo(() => {
    if (layoutOverride !== undefined) {
      return getLayoutById(layoutOverride);
    }
    return resolveDefaultLayout(controllerName);
  }, [layoutOverride, controllerName]);

  const placement = useMemo(() => placeGroups(activeLayout, groups), [activeLayout, groups]);

  const fixtureByKey = useMemo(() => {
    const map = new Map<string, UnplacedFixture>();
    for (const pg of placement.placed) {
      for (const f of pg.fixtures) map.set(f.key, f);
    }
    for (const ug of placement.unplaced) {
      for (const f of ug.fixtures) map.set(f.key, f);
    }
    return map;
  }, [placement]);

  const selectedFixture = selectedKey ? (fixtureByKey.get(selectedKey) ?? null) : null;

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090c10] p-6 text-slate-200">
        <div className="flex w-full max-w-md flex-col gap-3 rounded-xl border border-slate-800 bg-[#111620] p-6">
          <h1 className="text-xl font-bold text-slate-100">Aurora Lights Simulator</h1>
          <p className="text-sm text-slate-400">Checking session…</p>
        </div>
      </div>
    );
  }

  if (!user || controllerId == null) {
    return <KeyLoginForm submitting={submitting} error={authError} onSubmit={loginWithKey} />;
  }

  const resolvedControllerName = controllerName ?? user.name;

  return (
    <div className="flex min-h-screen flex-col bg-[#090c10] text-slate-200">
      <StatusHeader
        controllerName={resolvedControllerName}
        dmxStatus={dmxStatus}
        layouts={ROOM_LAYOUTS}
        activeLayoutId={activeLayout?.id ?? null}
        onSelectLayout={setLayoutOverride}
      />

      <div
        role="note"
        className="border-b border-red-800 bg-red-950 px-4 py-2 text-sm font-medium text-red-200"
      >
        This session replaces any lights proxy or other simulator connected as{' '}
        {resolvedControllerName}. Only the newest connection receives updates.
      </div>

      {dataError && (
        <div className="mx-4 mt-3 rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-200">
          {dataError}
        </div>
      )}

      <main className="grid flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          {activeLayout && (
            <RoomView
              layout={activeLayout}
              placedGroups={placement.placed}
              packet={packet}
              selectedKey={selectedKey}
              onSelectFixture={setSelectedKey}
            />
          )}
          <UnplacedGroupsStrip
            unplacedGroups={placement.unplaced}
            packet={packet}
            selectedKey={selectedKey}
            onSelectFixture={setSelectedKey}
          />
        </div>

        <aside className="flex min-w-0 flex-col gap-4">
          <SwitchesPanel switches={switches} packet={packet} />
          <InspectorPanel
            selected={selectedFixture}
            packet={packet}
            onClose={() => setSelectedKey(null)}
          />
        </aside>
      </main>
    </div>
  );
}
