import {
  decodeMovement,
  decodeRgbFixture,
  decodeWheelFixture,
  rgbToCss,
  type DecodedLight,
  type DecodedMovement,
} from './model/decode';
import { beamSpot, type BeamSpot } from './model/geometry';
import type { PlacedFixture, PlacedGroup, Point, RoomLayout } from './model/layout';

interface RoomViewProps {
  layout: RoomLayout;
  placedGroups: readonly PlacedGroup[];
  packet: readonly number[];
  selectedKey: string | null;
  onSelectFixture: (key: string | null) => void;
}

interface RenderedFixture {
  item: PlacedFixture;
  light: DecodedLight;
  movement: DecodedMovement | null;
  spot: BeamSpot | null;
  gradientId: string;
}

function pointsAttr(points: readonly Point[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}

function beamConePoints(origin: Point, spot: BeamSpot): string | null {
  const dx = spot.x - origin.x;
  const dy = spot.y - origin.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.05) return null;

  const px = -dy / dist;
  const py = dx / dist;
  const r0 = 0.12;
  const r1 = spot.radius * 0.85;

  const p1 = { x: origin.x + px * r0, y: origin.y + py * r0 };
  const p2 = { x: spot.x + px * r1, y: spot.y + py * r1 };
  const p3 = { x: spot.x - px * r1, y: spot.y - py * r1 };
  const p4 = { x: origin.x - px * r0, y: origin.y - py * r0 };

  return pointsAttr([p1, p2, p3, p4]);
}

function toGradientId(key: string): string {
  return `glow-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function RoomView({
  layout,
  placedGroups,
  packet,
  selectedKey,
  onSelectFixture,
}: RoomViewProps) {
  const renderedFixtures: RenderedFixture[] = [];

  for (const placedGroup of placedGroups) {
    for (const item of placedGroup.fixtures) {
      let light: DecodedLight;
      let movement: DecodedMovement | null = null;
      let spot: BeamSpot | null = null;

      if (item.fixture.kind === 'par') {
        light = decodeRgbFixture(item.fixture.entry.fixture, packet);
      } else if (item.fixture.kind === 'movingHeadRgb') {
        light = decodeRgbFixture(item.fixture.entry.fixture, packet);
        movement = decodeMovement(item.fixture.entry.fixture, packet);
        spot = beamSpot(item.position, movement);
      } else {
        light = decodeWheelFixture(item.fixture.entry.fixture, packet);
        movement = decodeMovement(item.fixture.entry.fixture, packet);
        spot = beamSpot(item.position, movement);
      }

      renderedFixtures.push({
        item,
        light,
        movement,
        spot,
        gradientId: toGradientId(item.key),
      });
    }
  }

  const gridLinesX: number[] = [];
  for (let x = 1; x < layout.size.width; x += 1) {
    gridLinesX.push(x);
  }
  const gridLinesY: number[] = [];
  for (let y = 1; y < layout.size.depth; y += 1) {
    gridLinesY.push(y);
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-800 bg-[#0b0e14]">
      <svg
        className="block h-auto max-h-[72vh] w-full"
        viewBox={`0 0 ${layout.size.width} ${layout.size.depth}`}
        role="img"
        aria-label={layout.name}
        onClick={() => onSelectFixture(null)}
      >
        <defs>
          {renderedFixtures.map(({ gradientId, light }) => {
            const cssColor = rgbToCss(light.color);
            return (
              <radialGradient key={gradientId} id={gradientId} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={cssColor} stopOpacity={1} />
                <stop offset="40%" stopColor={cssColor} stopOpacity={0.38} />
                <stop offset="100%" stopColor={cssColor} stopOpacity={0} />
              </radialGradient>
            );
          })}
        </defs>

        {/* Room background & subtle 1m reference grid */}
        <rect x={0} y={0} width={layout.size.width} height={layout.size.depth} fill="#0b0e14" />
        <g className="room-grid" stroke="#181e29" strokeWidth={0.025}>
          {gridLinesX.map((x) => (
            <line key={`gx-${x}`} x1={x} y1={0} x2={x} y2={layout.size.depth} />
          ))}
          {gridLinesY.map((y) => (
            <line key={`gy-${y}`} x1={0} y1={y} x2={layout.size.width} y2={y} />
          ))}
        </g>

        {/* Room walls */}
        <polygon
          points={pointsAttr(layout.outline)}
          fill="#111620"
          stroke="#364154"
          strokeWidth={0.08}
        />

        {/* Room architectural features (bar, walls, zones) */}
        <g className="room-features">
          {layout.features.map((feature) => {
            const fill =
              feature.kind === 'zone'
                ? 'rgba(255, 255, 255, 0.015)'
                : feature.kind === 'wall'
                  ? '#263042'
                  : '#1a2230';
            const stroke =
              feature.kind === 'zone' ? '#2c3648' : feature.kind === 'wall' ? '#475569' : '#415069';
            const dash = feature.kind === 'zone' ? '0.2 0.15' : undefined;

            const labelPoint =
              feature.labelPos ??
              (feature.shape === 'polygon'
                ? {
                    x: feature.points.reduce((sum, p) => sum + p.x, 0) / feature.points.length,
                    y: feature.points.reduce((sum, p) => sum + p.y, 0) / feature.points.length,
                  }
                : {
                    x: feature.x + feature.width / 2,
                    y: feature.y + feature.height / 2,
                  });

            return (
              <g key={feature.id}>
                {feature.shape === 'polygon' ? (
                  <polygon
                    points={pointsAttr(feature.points)}
                    fill={fill}
                    stroke={stroke}
                    strokeDasharray={dash}
                    strokeWidth={0.06}
                  />
                ) : (
                  <rect
                    x={feature.x}
                    y={feature.y}
                    width={feature.width}
                    height={feature.height}
                    rx={feature.kind === 'wall' ? 0.04 : 0.12}
                    fill={fill}
                    stroke={stroke}
                    strokeDasharray={dash}
                    strokeWidth={0.05}
                  />
                )}
                {feature.label && (
                  <text
                    x={labelPoint.x}
                    y={labelPoint.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#5f6f89"
                    fontSize={0.34}
                    fontWeight={600}
                  >
                    {feature.label}
                  </text>
                )}
              </g>
            );
          })}
        </g>

        {/* Additive floor glow & moving head beams */}
        <g className="pointer-events-none isolate">
          {renderedFixtures.map(({ item, light, spot, gradientId }) => {
            if (light.intensity <= 0.001) return null;

            const cssColor = rgbToCss(light.color);
            // The strobe animation sets `opacity`, so it needs an element without its own opacity
            const blendClass = light.strobe
              ? 'mix-blend-screen animate-strobe'
              : 'mix-blend-screen';

            if (item.fixture.kind === 'par') {
              const radius = 0.45 + light.intensity * 0.85;
              const opacity = Math.min(1, light.intensity * 0.8);
              return (
                <g key={`glow-${item.key}`} className={blendClass}>
                  <circle
                    cx={item.position.x}
                    cy={item.position.y}
                    r={radius}
                    fill={`url(#${gradientId})`}
                    opacity={opacity}
                  />
                </g>
              );
            }

            if (!spot) return null;

            const cone = beamConePoints(item.position, spot);
            const angleDeg =
              (Math.atan2(spot.y - item.position.y, spot.x - item.position.x) * 180) / Math.PI;
            const rx = spot.radius * (1 + spot.reach * 0.05);
            const ry = spot.radius;

            return (
              <g key={`beam-${item.key}`} className={blendClass}>
                {cone && (
                  <polygon points={cone} fill={cssColor} fillOpacity={light.intensity * 0.22} />
                )}
                <ellipse
                  cx={spot.x}
                  cy={spot.y}
                  rx={rx * 1.1}
                  ry={ry * 1.1}
                  transform={`rotate(${angleDeg} ${spot.x} ${spot.y})`}
                  fill={`url(#${gradientId})`}
                  opacity={light.intensity * 0.65}
                />
                <ellipse
                  cx={spot.x}
                  cy={spot.y}
                  rx={rx * 0.65}
                  ry={ry * 0.65}
                  transform={`rotate(${angleDeg} ${spot.x} ${spot.y})`}
                  fill={cssColor}
                  fillOpacity={light.intensity * 0.75}
                />
              </g>
            );
          })}
        </g>

        {/* Subtle group labels */}
        <g className="group-labels">
          {placedGroups.map((placedGroup) => {
            if (placedGroup.fixtures.length === 0) return null;
            const first = placedGroup.fixtures[0].position;
            const pos = placedGroup.placement.labelPos ?? { x: first.x, y: first.y - 0.42 };
            const centered = placedGroup.placement.labelPos != null;
            return (
              <text
                key={`label-${placedGroup.group.id}`}
                x={pos.x}
                y={pos.y}
                textAnchor={centered ? 'middle' : 'start'}
                dominantBaseline={centered ? 'central' : 'auto'}
                fill="#7f91ad"
                fontSize={0.3}
                fontWeight={600}
              >
                {placedGroup.group.name}
              </text>
            );
          })}
        </g>

        {/* Clickable fixture bodies */}
        <g className="fixture-bodies">
          {renderedFixtures.map(({ item, light, spot }) => {
            const isSelected = selectedKey === item.key;
            const cssColor = rgbToCss(light.color);
            const lensOpacity = light.intensity > 0.001 ? 0.25 + light.intensity * 0.75 : 0.1;
            const label = `${item.groupName} — ${item.fixture.entry.fixture.name} (ch ${item.fixture.entry.firstChannel})`;

            if (item.fixture.kind === 'par') {
              return (
                <g
                  key={`body-${item.key}`}
                  className="cursor-pointer"
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelectFixture(item.key);
                  }}
                >
                  <title>{label}</title>
                  {isSelected && (
                    <circle
                      cx={item.position.x}
                      cy={item.position.y}
                      r={0.34}
                      fill="none"
                      stroke="#60a5fa"
                      strokeWidth={0.07}
                    />
                  )}
                  <circle
                    cx={item.position.x}
                    cy={item.position.y}
                    r={0.2}
                    fill="#141923"
                    stroke={isSelected ? '#93c5fd' : '#586780'}
                    strokeWidth={0.05}
                  />
                  <circle
                    cx={item.position.x}
                    cy={item.position.y}
                    r={0.13}
                    fill={light.intensity > 0.001 ? cssColor : '#2a3342'}
                    fillOpacity={lensOpacity}
                  />
                </g>
              );
            }

            // Moving head housing + direction indicator
            const dx = spot ? spot.x - item.position.x : 0;
            const dy = spot ? spot.y - item.position.y : 0;
            const dist = Math.hypot(dx, dy);
            const tickX = dist > 0.05 ? item.position.x + (dx / dist) * 0.26 : item.position.x;
            const tickY = dist > 0.05 ? item.position.y + (dy / dist) * 0.26 : item.position.y;

            return (
              <g
                key={`body-${item.key}`}
                className="cursor-pointer"
                onClick={(event) => {
                  event.stopPropagation();
                  onSelectFixture(item.key);
                }}
              >
                <title>{label}</title>
                {isSelected && (
                  <rect
                    x={item.position.x - 0.34}
                    y={item.position.y - 0.34}
                    width={0.68}
                    height={0.68}
                    rx={0.14}
                    fill="none"
                    stroke="#60a5fa"
                    strokeWidth={0.07}
                  />
                )}
                <rect
                  x={item.position.x - 0.22}
                  y={item.position.y - 0.22}
                  width={0.44}
                  height={0.44}
                  rx={0.09}
                  fill="#141923"
                  stroke={isSelected ? '#93c5fd' : '#7082a0'}
                  strokeWidth={0.05}
                />
                {dist > 0.05 && (
                  <line
                    x1={item.position.x}
                    y1={item.position.y}
                    x2={tickX}
                    y2={tickY}
                    stroke="#cbd5e1"
                    strokeWidth={0.05}
                    strokeLinecap="round"
                  />
                )}
                <circle
                  cx={item.position.x}
                  cy={item.position.y}
                  r={0.12}
                  fill={light.intensity > 0.001 ? cssColor : '#2a3342'}
                  fillOpacity={lensOpacity}
                />
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
