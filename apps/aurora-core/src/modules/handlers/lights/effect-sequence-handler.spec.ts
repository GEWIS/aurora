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
import { LightsSequenceCue } from '../../lights/entities/sequences';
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

function cue(
  group: LightsGroup,
  timestamp: number,
  duration: number,
  effectName: string,
  props: object,
): LightsSequenceCue {
  return Object.assign(new LightsSequenceCue(), {
    groupId: group.id,
    timestamp,
    duration,
    effectName,
    effectProps: JSON.stringify(props),
  });
}

describe('EffectSequenceHandler', () => {
  let emitter: MusicEmitter;
  let handler: EffectSequenceHandler;
  let group: LightsGroup;
  let par: LightsPar;
  let head: LightsMovingHeadRgb;

  const red = (timestamp: number, duration: number) =>
    cue(group, timestamp, duration, 'StaticColor', { color: 'red' });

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
    const finished = cue(group, 0, 1000, 'StaticColor', { color: 'green' });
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
      cue(group, 0, 1000, 'FixedPosition', position),
      cue(group, 1500, 1500, 'FixedPosition', position),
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
    find.mockResolvedValue([cue(group, 0, 5000, 'StaticColor', props)]);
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
    let resolve: (sequence: LightsSequenceCue[]) => void = () => {};
    find.mockReturnValue(new Promise((r) => (resolve = r)));
    await play();
    emitter.emitSpotify('stop');
    resolve([red(0, 5000)]);
    await vi.advanceTimersByTimeAsync(0);

    expect(outputAfter(100)).toEqual(OFF);
  });

  it('should ignore a slow sequence of a previous track', async () => {
    let resolve: (sequence: LightsSequenceCue[]) => void = () => {};
    find.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    find.mockResolvedValueOnce([cue(group, 0, 5000, 'StaticColor', { color: 'green' })]);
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

  it.each([
    ['StaticColor', { color: 'red', dimTimeMs: 5000 }],
    ['StaticColor', { color: 'red', brightenTimeMs: 5000 }],
    ['SingleFlood', { color: 'red', dimMilliseconds: 5000 }],
    ['Wave', { colors: ['red'], cycleTime: 4000 }],
    ['Wave', { colors: ['red'], cycleTime: 7000, singleWave: true }],
    ['BeatFadeOut', { colors: ['red', 'green'], enableFade: true, customCycleTime: 7000 }],
    ['ClassicRotate', {}],
    ['SearchLight', { cycleTime: 7000 }],
    ['TableRotate', {}],
    ['ZigZag', {}],
  ])('should let a lights group join halfway through a %s with %o', async (effect, props) => {
    Object.assign(group, { gridSizeX: 4, gridSizeY: 4 });
    [...group.pars, ...group.movingHeadRgbs].forEach((f, i) =>
      Object.assign(f, { positionX: i, positionY: i }),
    );
    find.mockImplementation(async () => [cue(group, 1000, 6000, effect, props)]);
    const output = () => [par.toDmx(1), head.toDmx(1)];
    await play();
    outputAfter(1000);
    const start = output();
    outputAfter(3100);
    const halfway = output();
    expect(halfway).not.toEqual(start);

    handler.removeEntity(group);
    handler.registerEntity(group);
    await vi.advanceTimersByTimeAsync(0);
    outputAfter(0);

    expect(output()).toEqual(halfway);
  });

  it('should continue a fade at the current position when resuming', async () => {
    const props = { color: 'red', dimTimeMs: 4000 };
    find.mockImplementation(async () => [cue(group, 1000, 4000, 'StaticColor', props)]);
    await play();
    outputAfter(1500);
    emitter.emitSpotify('stop');
    vi.advanceTimersByTime(10_000);

    await play(3000);

    expect(outputAfter(0)[0] / 255).toBeCloseTo(0.5, 1);
    expect(outputAfter(1900)[0] / 255).toBeLessThan(0.05);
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
    const resolvers: ((sequence: LightsSequenceCue[]) => void)[] = [];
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
    resolvers[1]([cue(group, 0, 5000, 'StaticColor', { color: 'green' })]);
    resolvers[0]([red(0, 5000)]);
    await vi.advanceTimersByTimeAsync(0);

    expect(outputAfter(100)).toEqual([0, 255, 0]);
  });

  it('should only play a cue on its own lights group', async () => {
    const other = Object.assign(new LightsGroup(), { id: 2 });
    find.mockResolvedValue([
      cue(other, 0, 5000, 'StaticColor', { color: 'green' }),
      red(1000, 1000),
    ]);
    await play();

    expect(outputAfter(500)).toEqual(OFF);
    expect(outputAfter(500)).toEqual([255, 0, 0]);
  });

  it('should skip unknown effects', async () => {
    find.mockResolvedValue([cue(group, 0, 5000, 'Unknown', {}), red(0, 5000)]);
    await play();

    expect(outputAfter(0)).toEqual([255, 0, 0]);
  });

  it('should stop a strobe without duration on all fixtures when the effect ends', async () => {
    find.mockResolvedValue([cue(group, 0, 1000, 'Strobe', {})]);
    await play();
    outputAfter(0);
    expect([par.color.strobeEnabled(), head.color.strobeEnabled()]).toEqual([true, true]);

    outputAfter(1000);

    expect([par.color.strobeEnabled(), head.color.strobeEnabled()]).toEqual([false, false]);
  });

  it('should only strobe for the remaining duration when joined halfway', async () => {
    find.mockResolvedValue([cue(group, 1000, 5000, 'Strobe', { durationMs: 2000 })]);
    await play(2500);
    outputAfter(0);

    vi.advanceTimersByTime(499);
    expect([par.color.strobeEnabled(), head.color.strobeEnabled()]).toEqual([true, true]);
    vi.advanceTimersByTime(1);
    expect([par.color.strobeEnabled(), head.color.strobeEnabled()]).toEqual([false, false]);
  });

  it.each([3000, 4000])(
    'should not strobe when joined at %i ms, after its duration',
    async (position) => {
      find.mockResolvedValue([cue(group, 1000, 5000, 'Strobe', { durationMs: 2000 })]);
      await play(position);
      outputAfter(0);

      expect([par.color.strobeEnabled(), head.color.strobeEnabled()]).toEqual([false, false]);
    },
  );

  it('should keep strobing without duration when joined halfway', async () => {
    find.mockResolvedValue([cue(group, 1000, 5000, 'Strobe', {})]);
    await play(3000);
    outputAfter(0);
    outputAfter(2999);

    expect([par.color.strobeEnabled(), head.color.strobeEnabled()]).toEqual([true, true]);
  });

  it('should stop a strobe without duration when the music stops', async () => {
    find.mockResolvedValue([cue(group, 0, 5000, 'Strobe', {})]);
    await play();
    outputAfter(0);

    emitter.emitSpotify('stop');

    expect([par.color.strobeEnabled(), head.color.strobeEnabled()]).toEqual([false, false]);
  });

  it('should stop a strobe without duration when its lights group is removed', async () => {
    find.mockResolvedValue([cue(group, 0, 5000, 'Strobe', {})]);
    await play();
    outputAfter(0);

    handler.removeEntity(group);

    expect([par.color.strobeEnabled(), head.color.strobeEnabled()]).toEqual([false, false]);
  });

  it('should only end the effects of the lights group that is removed', async () => {
    const otherPar = Object.assign(new LightsPar(), {
      nrChannels: 3,
      color: rgb(),
      shutterOptions: [],
    });
    const other = Object.assign(new LightsGroup(), {
      id: 2,
      pars: [Object.assign(new LightsGroupPars(), { firstChannel: 33, fixture: otherPar })],
      movingHeadRgbs: [],
      movingHeadWheels: [],
    });
    vi.spyOn(other, 'save').mockResolvedValue(other);
    handler.registerEntity(other);
    find.mockResolvedValue(
      [0, 3000].flatMap((timestamp) =>
        [group, other].map((g) => cue(g, timestamp, 2000, 'StaticColor', { color: 'red' })),
      ),
    );
    await play();
    expect(outputAfter(100)).toEqual([255, 0, 0]);

    // Lights groups are loaded from the database again when they switch handlers
    const copy = Object.assign(new LightsGroup(), {
      id: group.id,
      pars: [],
      movingHeadRgbs: [],
      movingHeadWheels: [],
    });
    handler.removeEntity(copy);

    expect(outputAfter(0)).toEqual(OFF);
    expect(otherPar.toDmx(1)).toEqual([255, 0, 0]);
    outputAfter(1900);
    expect(otherPar.toDmx(1)).toEqual(OFF);
    expect(outputAfter(1000)).toEqual(OFF);
    expect(otherPar.toDmx(1)).toEqual([255, 0, 0]);
  });

  it('should keep a fixed position when an overlapping movement ends', async () => {
    const position = { variant: 'Relative', pan: 0.5, tilt: 0.5 };
    find.mockResolvedValue([
      cue(group, 0, 1000, 'FixedPosition', position),
      cue(group, 500, 5000, 'FixedPosition', position),
    ]);
    await play();
    outputAfter(500);

    outputAfter(500);

    expect(head.toDmx(1).slice(3, 5)).toEqual([85, 127]);
  });
});
