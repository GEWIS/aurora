import {
  LightsSwitchResponse,
  MovingHeadRgbResponse,
  MovingHeadWheelResponse,
  ParResponse,
  ShutterChannelValuesResponse,
  WheelColor,
} from '@gewis/aurora-api-client';

export type Rgb = readonly [r: number, g: number, b: number];

export interface DecodedLight {
  color: Rgb;
  /** Effective brightness in `[0, 1]`, combining master dimmer, shutter state, and channel output. */
  intensity: number;
  /** True when the fixture's hardware shutter channel is set to its strobe value. */
  strobe: boolean;
}

export interface DecodedWheelLight extends DecodedLight {
  wheelColor: WheelColor | null;
  goboValue: number;
  goboRotateValue: number | null;
}

export interface DecodedMovement {
  /** Normalized pan position in `[0, 1]`. */
  pan: number;
  /** Normalized tilt position in `[0, 1]`. */
  tilt: number;
}

export const WHEEL_COLOR_RGB: Record<WheelColor, Rgb> = {
  [WheelColor.WHITE]: [255, 255, 255],
  [WheelColor.RED]: [255, 25, 25],
  [WheelColor.GREEN]: [0, 230, 12],
  [WheelColor.BLUE]: [0, 80, 255],
  [WheelColor.YELLOW]: [251, 185, 0],
  [WheelColor.LIGHTBLUE]: [106, 155, 255],
  [WheelColor.ORANGE]: [255, 128, 0],
  [WheelColor.ROSERED]: [255, 58, 124],
};

// Approximate display RGB tints for extra LED channels (scaled 0..1 per channel)
const COLD_WHITE_TINT: Rgb = [240 / 255, 248 / 255, 255 / 255];
const WARM_WHITE_TINT: Rgb = [255 / 255, 232 / 255, 194 / 255];
const AMBER_TINT: Rgb = [255 / 255, 176 / 255, 0 / 255]; // #ffb000
const UV_TINT: Rgb = [106 / 255, 0 / 255, 255 / 255]; // #6a00ff

/** Read a 1-based DMX channel (`1..512`) from a 0-indexed DMX universe packet. */
export function readChannel(packet: readonly number[], channel: number | null | undefined): number {
  if (channel == null || channel < 1) return 0;
  return packet[channel - 1] ?? 0;
}

function decodeShutter(
  packet: readonly number[],
  shutterChannel: number | null | undefined,
  shutterValues: ShutterChannelValuesResponse,
): { closed: boolean; strobe: boolean } {
  if (shutterChannel == null) {
    return { closed: false, strobe: false };
  }

  const val = readChannel(packet, shutterChannel);
  const closed = shutterValues.open != null && shutterValues.open !== 0 && val === 0;
  const strobe = !closed && shutterValues.strobe != null && val === shutterValues.strobe;

  return { closed, strobe };
}

export function decodeRgbFixture(
  fixture: ParResponse | MovingHeadRgbResponse,
  packet: readonly number[],
): DecodedLight {
  const r = readChannel(packet, fixture.redChannel);
  const g = readChannel(packet, fixture.greenChannel);
  const b = readChannel(packet, fixture.blueChannel);
  const cw = readChannel(packet, fixture.coldWhiteChannel);
  const ww = readChannel(packet, fixture.warmWhiteChannel);
  const amber = readChannel(packet, fixture.amberChannel);
  const uv = readChannel(packet, fixture.uvChannel);

  const mixedR =
    r + cw * COLD_WHITE_TINT[0] + ww * WARM_WHITE_TINT[0] + amber * AMBER_TINT[0] + uv * UV_TINT[0];
  const mixedG =
    g + cw * COLD_WHITE_TINT[1] + ww * WARM_WHITE_TINT[1] + amber * AMBER_TINT[1] + uv * UV_TINT[1];
  const mixedB =
    b + cw * COLD_WHITE_TINT[2] + ww * WARM_WHITE_TINT[2] + amber * AMBER_TINT[2] + uv * UV_TINT[2];

  const maxMixed = Math.max(mixedR, mixedG, mixedB);
  const { closed, strobe } = decodeShutter(
    packet,
    fixture.shutterChannel,
    fixture.shutterChannelValues,
  );

  if (maxMixed <= 0) {
    return { color: [0, 0, 0], intensity: 0, strobe };
  }

  // Normalize chromaticity to full scale so intensity carries the dimming factor without double-dimming
  const scale = 255 / maxMixed;
  const color: Rgb = [
    Math.min(255, Math.round(mixedR * scale)),
    Math.min(255, Math.round(mixedG * scale)),
    Math.min(255, Math.round(mixedB * scale)),
  ];

  const dimmer =
    fixture.masterDimChannel != null ? readChannel(packet, fixture.masterDimChannel) / 255 : 1;
  const outputLevel = Math.min(1, maxMixed / 255);
  const intensity = closed ? 0 : dimmer * outputLevel;

  return { color, intensity, strobe };
}

export function decodeWheelFixture(
  fixture: MovingHeadWheelResponse,
  packet: readonly number[],
): DecodedWheelLight {
  const rawColor = readChannel(packet, fixture.wheelColorChannel);
  let matched = fixture.wheelColorChannelValues.find((entry) => entry.channelValue === rawColor);
  if (!matched && fixture.wheelColorChannelValues.length > 0) {
    matched = fixture.wheelColorChannelValues.reduce((best, entry) =>
      Math.abs(entry.channelValue - rawColor) < Math.abs(best.channelValue - rawColor)
        ? entry
        : best,
    );
  }

  const wheelColor = matched?.color ?? null;
  const color: Rgb = wheelColor ? WHEEL_COLOR_RGB[wheelColor] : [255, 255, 255];

  const { closed, strobe } = decodeShutter(
    packet,
    fixture.shutterChannel,
    fixture.shutterChannelValues,
  );
  const dimmer = readChannel(packet, fixture.masterDimChannel) / 255;
  const intensity = closed ? 0 : dimmer;

  const goboValue = readChannel(packet, fixture.wheelGoboChannel);
  const goboRotateValue =
    fixture.wheelGoboRotateChannel != null
      ? readChannel(packet, fixture.wheelGoboRotateChannel)
      : null;

  return {
    color,
    intensity,
    strobe,
    wheelColor,
    goboValue,
    goboRotateValue,
  };
}

function decodeAxis(
  packet: readonly number[],
  coarseChannel: number,
  fineChannel?: number | null,
): number {
  const coarse = readChannel(packet, coarseChannel);
  if (fineChannel != null) {
    const fine = readChannel(packet, fineChannel);
    return (coarse * 256 + fine) / 65535;
  }
  return coarse / 255;
}

export function decodeMovement(
  fixture: MovingHeadRgbResponse | MovingHeadWheelResponse,
  packet: readonly number[],
): DecodedMovement {
  return {
    pan: decodeAxis(packet, fixture.panChannel, fixture.finePanChannel),
    tilt: decodeAxis(packet, fixture.tiltChannel, fixture.fineTiltChannel),
  };
}

export function decodeSwitch(
  lightsSwitch: LightsSwitchResponse,
  packet: readonly number[],
): boolean {
  return (
    lightsSwitch.onValue > 0 &&
    (readChannel(packet, lightsSwitch.dmxChannel) & lightsSwitch.onValue) === lightsSwitch.onValue
  );
}

export function rgbToCss([r, g, b]: Rgb): string {
  return `rgb(${r}, ${g}, ${b})`;
}
