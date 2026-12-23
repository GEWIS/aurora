import type { LightsSwitchResponse } from '@gewis/aurora-api-client';
import type { DmxStatus } from './dmx';
import {
  decodeMovement,
  decodeRgbFixture,
  decodeSwitch,
  decodeWheelFixture,
  readChannel,
  rgbToCss,
} from './model/decode';
import type { GroupFixture, RoomLayout, UnplacedFixture, UnplacedGroup } from './model/layout';

const BADGE_BASE = 'rounded-full px-2.5 py-0.5 text-xs font-semibold';
const BADGE_OK = `${BADGE_BASE} bg-emerald-950 text-emerald-200`;
const BADGE_OFF = `${BADGE_BASE} bg-slate-800 text-slate-400`;
const BADGE_WARN = `${BADGE_BASE} bg-amber-950 text-amber-200`;
const BADGE_ERROR = `${BADGE_BASE} bg-red-950 text-red-200`;

const DMX_STATUS_BADGES: Record<DmxStatus, { label: string; className: string }> = {
  connecting: { label: 'Connecting…', className: BADGE_OFF },
  waiting: {
    label: 'Waiting for first packet: current output unknown until a light changes',
    className: BADGE_WARN,
  },
  receiving: { label: 'Receiving DMX', className: BADGE_OK },
  disconnected: { label: 'Disconnected from Aurora Core, retrying…', className: BADGE_ERROR },
  rejected: {
    label: 'Connection refused by Aurora Core, reload to sign in again',
    className: BADGE_ERROR,
  },
};

interface StatusHeaderProps {
  controllerName: string;
  dmxStatus: DmxStatus;
  layouts: readonly RoomLayout[];
  activeLayoutId: string | null;
  onSelectLayout: (layoutId: string | null) => void;
}

export function StatusHeader({
  controllerName,
  dmxStatus,
  layouts,
  activeLayoutId,
  onSelectLayout,
}: StatusHeaderProps) {
  const statusBadge = DMX_STATUS_BADGES[dmxStatus];

  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-800 bg-[#111620] px-4 py-2.5">
      <h1 className="text-base font-bold text-slate-100">Aurora Lights Simulator</h1>
      <span className="text-sm text-slate-400">
        Controller: <strong className="text-slate-100">{controllerName}</strong>
      </span>
      <label className="flex items-center gap-1.5 text-sm text-slate-400">
        <span>Layout:</span>
        <select
          value={activeLayoutId ?? ''}
          onChange={(e) => onSelectLayout(e.target.value || null)}
          className="rounded-md border border-slate-700 bg-[#0b0e14] px-2 py-1 text-xs font-medium text-slate-200 focus:border-blue-500 focus:outline-none"
        >
          {layouts.map((layout) => (
            <option key={layout.id} value={layout.id}>
              {layout.name}
            </option>
          ))}
          <option value="">None (unplaced strip)</option>
        </select>
      </label>
      <span role="status" className={statusBadge.className}>
        {statusBadge.label}
      </span>
    </header>
  );
}

interface SwitchesPanelProps {
  switches: readonly LightsSwitchResponse[];
  packet: readonly number[];
}

export function SwitchesPanel({ switches, packet }: SwitchesPanelProps) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-[#111620] p-3.5">
      <h2 className="text-sm font-bold text-slate-100">Switches</h2>
      {switches.length === 0 ? (
        <p className="text-sm text-slate-400">No switches configured on this controller.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {switches.map((sw) => {
            const on = decodeSwitch(sw, packet);
            const raw = readChannel(packet, sw.dmxChannel);
            return (
              <li
                key={sw.id}
                className="flex items-center justify-between rounded-md border border-slate-800 bg-[#0b0e14] px-2.5 py-2"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-100">{sw.name}</div>
                  <div className="text-xs text-slate-400">
                    ch {sw.dmxChannel} (val {raw}, mask {sw.onValue})
                  </div>
                </div>
                <span className={on ? BADGE_OK : BADGE_OFF}>{on ? 'ON' : 'OFF'}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

interface ChannelRow {
  label: string;
  channel: number;
  value: number;
}

function collectChannelRows(fixture: GroupFixture, packet: readonly number[]): ChannelRow[] {
  const rows: ChannelRow[] = [];
  const push = (label: string, channel: number | null | undefined) => {
    if (channel == null) return;
    rows.push({ label, channel, value: readChannel(packet, channel) });
  };

  if (fixture.kind === 'par') {
    const f = fixture.entry.fixture;
    push('Master Dim', f.masterDimChannel);
    push('Shutter', f.shutterChannel);
    push('Red', f.redChannel);
    push('Green', f.greenChannel);
    push('Blue', f.blueChannel);
    push('Cold White', f.coldWhiteChannel);
    push('Warm White', f.warmWhiteChannel);
    push('Amber', f.amberChannel);
    push('UV', f.uvChannel);
  } else if (fixture.kind === 'movingHeadRgb') {
    const f = fixture.entry.fixture;
    push('Pan', f.panChannel);
    push('Fine Pan', f.finePanChannel);
    push('Tilt', f.tiltChannel);
    push('Fine Tilt', f.fineTiltChannel);
    push('Speed', f.movingSpeedChannel);
    push('Master Dim', f.masterDimChannel);
    push('Shutter', f.shutterChannel);
    push('Red', f.redChannel);
    push('Green', f.greenChannel);
    push('Blue', f.blueChannel);
    push('Cold White', f.coldWhiteChannel);
    push('Warm White', f.warmWhiteChannel);
    push('Amber', f.amberChannel);
    push('UV', f.uvChannel);
  } else {
    const f = fixture.entry.fixture;
    push('Pan', f.panChannel);
    push('Fine Pan', f.finePanChannel);
    push('Tilt', f.tiltChannel);
    push('Fine Tilt', f.fineTiltChannel);
    push('Speed', f.movingSpeedChannel);
    push('Color Wheel', f.wheelColorChannel);
    push('Gobo', f.wheelGoboChannel);
    push('Gobo Rotate', f.wheelGoboRotateChannel);
    push('Shutter', f.shutterChannel);
    push('Master Dim', f.masterDimChannel);
  }

  return rows;
}

function fixtureKindLabel(kind: GroupFixture['kind']): string {
  if (kind === 'par') return 'Par (RGB)';
  if (kind === 'movingHeadRgb') return 'Moving Head (RGB)';
  return 'Moving Head (Wheel)';
}

interface InspectorPanelProps {
  selected: UnplacedFixture | null;
  packet: readonly number[];
  onClose: () => void;
}

export function InspectorPanel({ selected, packet, onClose }: InspectorPanelProps) {
  if (!selected) {
    return (
      <section className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-[#111620] p-3.5">
        <h2 className="text-sm font-bold text-slate-100">Fixture Inspector</h2>
        <p className="text-sm text-slate-400">
          Click any fixture on the room map or unplaced strip to inspect it.
        </p>
      </section>
    );
  }

  const { fixture } = selected;
  const entry = fixture.entry;

  const rgbDecoded =
    fixture.kind === 'par' || fixture.kind === 'movingHeadRgb'
      ? decodeRgbFixture(fixture.entry.fixture, packet)
      : null;
  const wheelDecoded =
    fixture.kind === 'movingHeadWheel' ? decodeWheelFixture(fixture.entry.fixture, packet) : null;
  const light = rgbDecoded ?? wheelDecoded!;
  const movement =
    fixture.kind === 'movingHeadRgb' || fixture.kind === 'movingHeadWheel'
      ? decodeMovement(fixture.entry.fixture, packet)
      : null;

  const channelRows = collectChannelRows(fixture, packet);
  const cssColor = rgbToCss(light.color);

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-[#111620] p-3.5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-100">Fixture Inspector</h2>
        <button
          type="button"
          className="cursor-pointer rounded px-2 py-0.5 text-xs font-semibold text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          onClick={onClose}
        >
          Close
        </button>
      </div>

      <div className="border-b border-slate-800 pb-2.5">
        <div className="text-sm font-semibold text-slate-100">{entry.fixture.name}</div>
        <div className="mt-0.5 text-xs text-slate-400">
          {selected.groupName} · {fixtureKindLabel(fixture.kind)} · start ch {entry.firstChannel} ·
          pos ({entry.positionX}, {entry.positionY})
        </div>
      </div>

      <div>
        <h3 className="mb-1.5 text-xs font-semibold tracking-wider text-slate-400 uppercase">
          Decoded
        </h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-slate-400">Color</dt>
          <dd className="flex items-center gap-2 text-slate-200">
            <span className={light.strobe ? 'animate-strobe' : undefined}>
              <span
                className="block h-3.5 w-3.5 rounded border border-slate-600"
                style={{
                  backgroundColor: light.intensity > 0.001 ? cssColor : '#111620',
                  opacity: light.intensity > 0.001 ? 0.3 + light.intensity * 0.7 : 1,
                }}
              />
            </span>
            <code className="font-mono">
              rgb({light.color[0]}, {light.color[1]}, {light.color[2]})
            </code>
          </dd>

          <dt className="text-slate-400">Intensity</dt>
          <dd className="text-slate-200">{Math.round(light.intensity * 100)}%</dd>

          <dt className="text-slate-400">Strobe</dt>
          <dd className="text-slate-200">{light.strobe ? 'ACTIVE' : 'off'}</dd>

          {wheelDecoded && (
            <>
              <dt className="text-slate-400">Wheel color</dt>
              <dd className="text-slate-200">{wheelDecoded.wheelColor ?? 'unknown'}</dd>
              <dt className="text-slate-400">Gobo (raw)</dt>
              <dd className="text-slate-200">
                <code className="font-mono">{wheelDecoded.goboValue}</code>
              </dd>
              {wheelDecoded.goboRotateValue != null && (
                <>
                  <dt className="text-slate-400">Gobo rotate</dt>
                  <dd className="text-slate-200">
                    <code className="font-mono">{wheelDecoded.goboRotateValue}</code>
                  </dd>
                </>
              )}
            </>
          )}

          {movement && (
            <>
              <dt className="text-slate-400">Pan / Tilt</dt>
              <dd className="text-slate-200">
                {(movement.pan * 100).toFixed(1)}% / {(movement.tilt * 100).toFixed(1)}%
              </dd>
            </>
          )}
        </dl>
      </div>

      <div>
        <h3 className="mb-1.5 text-xs font-semibold tracking-wider text-slate-400 uppercase">
          Raw DMX channels
        </h3>
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-left text-slate-400">
              <th className="px-1 py-1 font-semibold">Channel</th>
              <th className="px-1 py-1 font-semibold">DMX #</th>
              <th className="px-1 py-1 font-semibold">Value</th>
            </tr>
          </thead>
          <tbody>
            {channelRows.map((row) => (
              <tr
                key={`${row.label}-${row.channel}`}
                className="border-b border-slate-800/80 text-slate-200"
              >
                <td className="px-1 py-1">{row.label}</td>
                <td className="px-1 py-1">
                  <code className="font-mono">{row.channel}</code>
                </td>
                <td className="px-1 py-1">
                  <code className="font-mono">{row.value}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

interface UnplacedGroupsStripProps {
  unplacedGroups: readonly UnplacedGroup[];
  packet: readonly number[];
  selectedKey: string | null;
  onSelectFixture: (key: string) => void;
}

export function UnplacedGroupsStrip({
  unplacedGroups,
  packet,
  selectedKey,
  onSelectFixture,
}: UnplacedGroupsStripProps) {
  if (unplacedGroups.length === 0) return null;

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-[#111620] p-3.5">
      <h2 className="text-sm font-bold text-slate-100">Unplaced groups</h2>
      <p className="text-sm text-slate-400">
        Groups not present in the current room layout are shown here so they remain visible.
      </p>
      <div className="flex flex-col gap-3">
        {unplacedGroups.map((unplacedGroup) => (
          <div key={unplacedGroup.group.id} className="flex flex-col gap-1.5">
            <div className="flex items-baseline gap-2.5">
              <strong className="text-sm text-slate-100">{unplacedGroup.group.name}</strong>
              <span className="text-xs text-slate-400">
                {unplacedGroup.fixtures.length} fixtures
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {unplacedGroup.fixtures.map((item) => {
                const light =
                  item.fixture.kind === 'movingHeadWheel'
                    ? decodeWheelFixture(item.fixture.entry.fixture, packet)
                    : decodeRgbFixture(item.fixture.entry.fixture, packet);
                const movement =
                  item.fixture.kind === 'par'
                    ? null
                    : decodeMovement(item.fixture.entry.fixture, packet);
                const isSelected = selectedKey === item.key;
                const cssColor = rgbToCss(light.color);

                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-md border bg-[#0b0e14] px-2.5 py-2 text-slate-300 transition hover:border-slate-700 hover:bg-[#141b27] ${
                      isSelected ? 'border-blue-400' : 'border-slate-800'
                    }`}
                    onClick={() => onSelectFixture(item.key)}
                    title={`${item.groupName} — ${item.fixture.entry.fixture.name} (ch ${item.fixture.entry.firstChannel})`}
                  >
                    <span className={light.strobe ? 'animate-strobe' : undefined}>
                      <span
                        className="relative block h-7 w-7 rounded-md border border-slate-700"
                        style={{
                          backgroundColor: light.intensity > 0.001 ? cssColor : '#151b26',
                          opacity: light.intensity > 0.001 ? 0.25 + light.intensity * 0.75 : 1,
                          boxShadow:
                            light.intensity > 0.05
                              ? `0 0 ${Math.round(6 + light.intensity * 14)}px ${cssColor}`
                              : 'none',
                        }}
                      >
                        {movement && (
                          <span
                            className="absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-sm"
                            style={{
                              left: `${Math.round(movement.pan * 100)}%`,
                              top: `${Math.round(movement.tilt * 100)}%`,
                            }}
                          />
                        )}
                      </span>
                    </span>
                    <span className="text-[11px] text-slate-400">
                      ch {item.fixture.entry.firstChannel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
