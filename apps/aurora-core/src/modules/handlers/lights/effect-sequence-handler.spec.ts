import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicEmitter } from '../../events';
import {
  LightsGroup,
  LightsGroupMovingHeadRgbs,
  LightsGroupPars,
  LightsMovingHeadRgb,
  LightsPar,
} from '../../lights/entities';
import ColorsRgb from '../../lights/entities/colors-rgb';
import Movement from '../../lights/entities/movement';
import { LightsTrackEffect } from '../../lights/entities/sequences/lights-track-effect';
import EffectSequenceHandler from './effect-sequence-handler';

const find = vi.hoisted(() => vi.fn());
vi.mock('../../../database', () => ({
  getDataSource: () => ({ getRepository: () => ({ find }) }),
}));

const TRACK = 'spotify:track:test';
const OFF = [0, 0, 0];

function rgb(): ColorsRgb {
  return Object.assign(new ColorsRgb(), { redChannel: 1, greenChannel: 2, blueChannel: 3 });
}

function trackEffect(
  group: LightsGroup,
  timestamp: number,
  duration: number,
  effect: string,
  props: object,
): LightsTrackEffect {
  return Object.assign(new LightsTrackEffect(), {
    trackUri: TRACK,
    timestamp,
    duration,
    effect,
    effectProps: JSON.stringify(props),
    lightGroups: [group],
  });
}

describe('EffectSequenceHandler', () => {
  let emitter: MusicEmitter;
  let handler: EffectSequenceHandler;
  let group: LightsGroup;
  let par: LightsPar;
  let head: LightsMovingHeadRgb;

  const red = (timestamp: number, duration: number) =>
    trackEffect(group, timestamp, duration, 'StaticColor', { color: 'red' });

  /** Play the track from the given position (in ms) and wait until its sequence is loaded */
  async function play(position = 0, trackURI = TRACK) {
    emitter.emitSpotify('change_track', [
      { title: '', artists: [], trackURI, startTime: new Date(Date.now() - position) },
    ]);
    await vi.advanceTimersByTimeAsync(0);
  }

  /** Get the RGB output of the par after a tick, the given number of ms from now */
  function outputAfter(ms: number) {
    vi.advanceTimersByTime(ms);
    handler.tick();
    return par.toDmx(1).slice(0, 3);
  }

  beforeEach(() => {
    vi.useFakeTimers();

    par = Object.assign(new LightsPar(), { nrChannels: 3, color: rgb(), shutterOptions: [] });
    head = Object.assign(new LightsMovingHeadRgb(), {
      nrChannels: 5,
      color: rgb(),
      shutterOptions: [],
      movement: Object.assign(new Movement(), {
        panChannel: 4,
        tiltChannel: 5,
        basePanValue: 0,
      }),
    });
    group = Object.assign(new LightsGroup(), {
      id: 1,
      pars: [Object.assign(new LightsGroupPars(), { firstChannel: 1, fixture: par })],
      movingHeadRgbs: [
        Object.assign(new LightsGroupMovingHeadRgbs(), { firstChannel: 17, fixture: head }),
      ],
      movingHeadWheels: [],
    });
    vi.spyOn(group, 'save').mockResolvedValue(group);

    find.mockReset();
    emitter = new MusicEmitter();
    handler = new EffectSequenceHandler(emitter);
    handler.registerEntity(group);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should show an effect only between its start and end', async () => {
    find.mockResolvedValue([red(1000, 500)]);
    await play();

    expect(outputAfter(999)).toEqual(OFF);
    expect(outputAfter(1)).toEqual([255, 0, 0]);
    expect(outputAfter(499)).toEqual([255, 0, 0]);
    expect(outputAfter(1)).toEqual(OFF);
  });

  it('should start with the effects active at the current position when resuming', async () => {
    const finished = trackEffect(group, 0, 1000, 'StaticColor', { color: 'green' });
    find.mockResolvedValue([finished, red(1000, 5000)]);
    await play(3000);

    expect(outputAfter(0)).toEqual([255, 0, 0]);
    expect(outputAfter(3000)).toEqual(OFF);
  });

  it('should keep the next effect on when an overlapping effect ends', async () => {
    find.mockResolvedValue([red(0, 275), red(250, 275)]);
    await play();
    outputAfter(0);

    expect(outputAfter(250)).toEqual([255, 0, 0]);
    expect(outputAfter(25)).toEqual([255, 0, 0]);
    expect(outputAfter(250)).toEqual(OFF);
  });

  it('should keep the color when a movement ends, and the movement when a color ends', async () => {
    const position = { variant: 'Relative', pan: 0.5, tilt: 0.5 };
    find.mockResolvedValue([
      red(0, 2000),
      trackEffect(group, 0, 1000, 'FixedPosition', position),
      trackEffect(group, 1500, 1500, 'FixedPosition', position),
    ]);
    await play();
    outputAfter(0);

    expect(outputAfter(1000)).toEqual([255, 0, 0]);
    expect(head.toDmx(1).slice(3, 5)).toEqual([0, 0]);
    outputAfter(500);
    expect(outputAfter(500)).toEqual(OFF);
    expect(head.toDmx(1).slice(3, 5)).toEqual([85, 127]);
  });

  it('should pass beats from the music emitter to the active effects', async () => {
    const props = { color: 'red', beatToggle: true };
    find.mockResolvedValue([trackEffect(group, 0, 5000, 'StaticColor', props)]);
    await play();
    expect(outputAfter(0)).toEqual(OFF);

    emitter.emitAudio('beat', { beat: { start: 0, duration: 0.5, confidence: 0.5 } });

    expect(outputAfter(0)).toEqual([255, 0, 0]);
  });

  it('should not change the song position on a beat', async () => {
    find.mockResolvedValue([red(1000, 500)]);
    await play();
    outputAfter(500);

    handler.beat({ beat: { start: 3600, duration: 0.5, confidence: 0.5 } });

    expect(outputAfter(499)).toEqual(OFF);
    expect(outputAfter(1)).toEqual([255, 0, 0]);
  });

  it('should not start a sequence that finishes loading after the music stopped', async () => {
    let resolve: (sequence: LightsTrackEffect[]) => void = () => {};
    find.mockReturnValue(new Promise((r) => (resolve = r)));
    await play();
    emitter.emitSpotify('stop');
    resolve([red(0, 5000)]);
    await vi.advanceTimersByTimeAsync(0);

    expect(outputAfter(100)).toEqual(OFF);
  });

  it('should ignore a slow sequence of a previous track', async () => {
    let resolve: (sequence: LightsTrackEffect[]) => void = () => {};
    find.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    find.mockResolvedValueOnce([trackEffect(group, 0, 5000, 'StaticColor', { color: 'green' })]);
    await play();
    await play(0, 'spotify:track:next');
    resolve([red(0, 5000)]);
    await vi.advanceTimersByTimeAsync(0);

    expect(outputAfter(100)).toEqual([0, 255, 0]);
  });

  it('should turn off paused lights when the next track has no sequence', async () => {
    find.mockResolvedValueOnce([red(0, 5000)]).mockResolvedValueOnce([]);
    await play();
    outputAfter(100);
    emitter.emitSpotify('stop');
    expect(outputAfter(100)).toEqual([255, 0, 0]);

    await play(0, 'spotify:track:next');

    expect(outputAfter(100)).toEqual(OFF);
  });

  it('should let a lights group join the sequence of the track that is already playing', async () => {
    handler.removeEntity(group);
    find.mockResolvedValue([red(1000, 5000)]);
    await play();
    vi.advanceTimersByTime(3000);

    handler.registerEntity(group);
    await vi.advanceTimersByTimeAsync(0);

    expect(outputAfter(0)).toEqual([255, 0, 0]);
    expect(outputAfter(3000)).toEqual(OFF);
  });

  it('should not start a sequence for a lights group that is added after the music stopped', async () => {
    handler.removeEntity(group);
    find.mockResolvedValue([red(0, 5000)]);
    await play();
    emitter.emitSpotify('stop');

    handler.registerEntity(group);
    await vi.advanceTimersByTimeAsync(0);

    expect(outputAfter(100)).toEqual(OFF);
  });

  it('should only use the last load when lights groups are added shortly after each other', async () => {
    const resolvers: ((sequence: LightsTrackEffect[]) => void)[] = [];
    handler.removeEntity(group);
    await play();
    find.mockImplementation(() => new Promise((r) => resolvers.push(r)));
    const other = Object.assign(new LightsGroup(), {
      id: 2,
      pars: [],
      movingHeadRgbs: [],
      movingHeadWheels: [],
    });
    vi.spyOn(other, 'save').mockResolvedValue(other);

    handler.registerEntity(group);
    handler.registerEntity(other);
    resolvers[1]([trackEffect(group, 0, 5000, 'StaticColor', { color: 'green' })]);
    resolvers[0]([red(0, 5000)]);
    await vi.advanceTimersByTimeAsync(0);

    expect(outputAfter(100)).toEqual([0, 255, 0]);
  });

  it('should skip unknown effects', async () => {
    find.mockResolvedValue([trackEffect(group, 0, 5000, 'Unknown', {}), red(0, 5000)]);
    await play();

    expect(outputAfter(0)).toEqual([255, 0, 0]);
  });

  it('should stop a strobe without duration on all fixtures when the effect ends', async () => {
    find.mockResolvedValue([trackEffect(group, 0, 1000, 'Strobe', {})]);
    await play();
    outputAfter(0);
    expect([par.color.strobeEnabled(), head.color.strobeEnabled()]).toEqual([true, true]);

    outputAfter(1000);

    expect([par.color.strobeEnabled(), head.color.strobeEnabled()]).toEqual([false, false]);
  });

  it('should stop a strobe without duration when the music stops', async () => {
    find.mockResolvedValue([trackEffect(group, 0, 5000, 'Strobe', {})]);
    await play();
    outputAfter(0);

    emitter.emitSpotify('stop');

    expect([par.color.strobeEnabled(), head.color.strobeEnabled()]).toEqual([false, false]);
  });

  it('should keep a fixed position when an overlapping movement ends', async () => {
    const position = { variant: 'Relative', pan: 0.5, tilt: 0.5 };
    find.mockResolvedValue([
      trackEffect(group, 0, 1000, 'FixedPosition', position),
      trackEffect(group, 500, 5000, 'FixedPosition', position),
    ]);
    await play();
    outputAfter(500);

    outputAfter(500);

    expect(head.toDmx(1).slice(3, 5)).toEqual([85, 127]);
  });
});
