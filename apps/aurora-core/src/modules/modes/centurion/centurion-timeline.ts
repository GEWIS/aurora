import Timeline from '../../lights/timeline';
import { CenturionCommand } from './commands/centurion-command';
import { Lane } from './centurion-context';
import { MixTape } from './tapes';
import { toCommand } from './commands';
import StopCommand from './commands/stop-command';

export default class CenturionTimeline extends Timeline<Lane, CenturionCommand> {
  public static fromMixTape(tape: MixTape, hasDiscoball: boolean): CenturionTimeline {
    return new CenturionTimeline([
      ...tape.feed.map((e) => toCommand(e, hasDiscoball)),
      new StopCommand(tape.duration),
    ]);
  }
}
