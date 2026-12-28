import { BeatEvent } from '../../../../modules/events/music-emitter-events';
import { LightsGroup } from '../../entities';
import EffectProgressionStrategy from './effect-progression-strategy';

export default class EffectProgressionTickStrategy extends EffectProgressionStrategy {
  private startTick: Date = new Date();

  constructor(
    private cycleTime: number,
    private singleCycle = false,
  ) {
    super();
  }

  getProgression(currentTick: Date): number {
    const cycles = (currentTick.getTime() - this.startTick.getTime()) / this.cycleTime;
    return this.singleCycle ? Math.min(1, cycles) : cycles % 1;
  }

  startAt(startTime: Date): void {
    this.startTick = startTime;
  }

  tick(): void {}
  beat(event: BeatEvent): void {}
}
