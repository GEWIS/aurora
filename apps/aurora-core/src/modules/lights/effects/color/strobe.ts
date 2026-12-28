import LightsEffect, { BaseLightsEffectCreateParams, LightsEffectBuilder } from '../lights-effect';
import { LightsGroup } from '../../entities';
import { ColorEffects } from './color-effects';

export interface StrobeProps {
  /**
   * Duration in milliseconds
   * @isInt
   * @minimum 0
   */
  durationMs?: number;
}

export type StrobeCreateParams = BaseLightsEffectCreateParams & {
  type: ColorEffects.Strobe;
  props: StrobeProps;
};

export default class Strobe extends LightsEffect<StrobeProps> {
  constructor(lightsGroup: LightsGroup, props: StrobeProps) {
    super(lightsGroup);
    this.props = props;

    this.lightsGroup.enableStrobe(props.durationMs);
  }

  startAt(startTime: Date): void {
    if (!this.props.durationMs) return;

    const remainingMs = startTime.getTime() + this.props.durationMs - Date.now();
    if (remainingMs > 0) {
      this.lightsGroup.enableStrobe(remainingMs);
    } else {
      this.lightsGroup.disableStrobe();
    }
  }

  destroy(): void {
    this.lightsGroup.disableStrobe();
  }

  beat(): void {}

  tick(): LightsGroup {
    return this.lightsGroup;
  }

  public static build(props: StrobeProps): LightsEffectBuilder<StrobeProps, Strobe> {
    return (lightsGroup) => new Strobe(lightsGroup, props);
  }
}
