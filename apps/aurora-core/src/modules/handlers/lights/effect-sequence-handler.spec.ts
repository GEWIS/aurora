import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackofficeSyncEmitter, MusicEmitter } from '../../events';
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
import { SequenceTempo } from '../../lights/entities/sequences/lights-sequence';
import EffectSequenceHandler from './effect-sequence-handler';

const find = vi.hoisted(() => vi.fn());
let tempos: SequenceTempo[] = [];
vi.mock('../../../database', () => ({
  getDataSource: () => ({
    getRepository: () => ({
      findOne: async (options: object) => ({ cues: await find(options), tempos }),
    }),
  }),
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
    tempos = [];
    emitter = new MusicEmitter();
    const backofficeSyncEmitter = new BackofficeSyncEmitter();
    backofficeSyncEmitter.on('*', () => {});
    handler = new EffectSequenceHandler(emitter, backofficeSyncEmitter);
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

  it('should go straight to the next cue when two cues touch', async () => {
    const green = cue(group, 250, 250, 'StaticColor', { color: 'green' });
    find.mockResolvedValue([green, red(0, 250)]);
    await play();

    expect(outputAfter(249)).toEqual([255, 0, 0]);
    expect(outputAfter(1)).toEqual([0, 255, 0]);
    expect(outputAfter(250)).toEqual(OFF);
  });

  it.each([
    ['forwards', 500, 1500, [0, 255, 0]],
    ['backwards', 1500, 500, [255, 0, 0]],
    ['into a gap', 500, 2500, OFF],
    ['out of a gap', 2500, 500, [255, 0, 0]],
    ['past the end', 500, 9000, OFF],
  ])('should show the right cue after seeking %s', async (_, from, to, expected) => {
    const green = cue(group, 1000, 1000, 'StaticColor', { color: 'green' });
    find.mockImplementation(async () => [red(0, 1000), green, red(3000, 1000)]);
    await play(from);
    outputAfter(0);

    await play(to);

    expect(outputAfter(0)).toEqual(expected);
  });

  it('should follow a seek within the track that is playing', async () => {
    const green = cue(group, 1000, 1000, 'StaticColor', { color: 'green' });
    find.mockImplementation(async () => [red(0, 1000), green]);
    await play();
    expect(outputAfter(500)).toEqual([255, 0, 0]);

    emitter.emitSpotify('seek_track', [
      { title: '', artists: [], trackURI: TRACK, startTime: new Date(Date.now() - 1500) },
    ]);
    await vi.advanceTimersByTimeAsync(0);

    expect(outputAfter(0)).toEqual([0, 255, 0]);
    expect(outputAfter(500)).toEqual(OFF);
  });

  it('should still start later cues after seeking backwards', async () => {
    find.mockImplementation(async () => [red(1000, 1000)]);
    await play(5000);
    outputAfter(0);

    await play(0);

    expect(outputAfter(999)).toEqual(OFF);
    expect(outputAfter(1)).toEqual([255, 0, 0]);
  });

  it.each([
    ['forwards', 1000, 3000, 0.25],
    ['backwards', 3000, 1000, 0.75],
  ])('should show the right brightness after seeking %s within a fade', async (_, from, to, b) => {
    const props = { color: 'red', dimTimeMs: 4000 };
    find.mockImplementation(async () => [cue(group, 0, 4000, 'StaticColor', props)]);
    await play(from);
    outputAfter(0);

    await play(to);

    expect(outputAfter(0)[0] / 255).toBeCloseTo(b, 2);
  });

  it('should freeze a fade while paused and continue it without a flash', async () => {
    const props = { color: 'red', dimTimeMs: 4000 };
    const load = async () => [cue(group, 0, 4000, 'StaticColor', props)];
    find.mockImplementation(load);
    await play();
    const paused = outputAfter(2000);
    emitter.emitSpotify('stop');
    expect(outputAfter(10_000)).toEqual(paused);

    let resolve: () => void = () => {};
    find.mockReturnValue(new Promise((r) => (resolve = () => r(load()))));
    await play(2000);
    expect(outputAfter(0)).toEqual(paused);
    resolve();
    await vi.advanceTimersByTimeAsync(0);

    expect(outputAfter(0)).toEqual(paused);
    expect(outputAfter(1000)[0] / 255).toBeCloseTo(0.25, 2);
  });

  it('should keep the state of an active effect when resuming', async () => {
    const props = { color: 'red', beatToggle: true };
    find.mockImplementation(async () => [cue(group, 0, 5000, 'StaticColor', props)]);
    await play();
    outputAfter(0);
    emitter.emitAudio('beat', { beat: { start: 0, duration: 0.5, confidence: 0.5 } });
    expect(outputAfter(1000)).toEqual([255, 0, 0]);
    emitter.emitSpotify('stop');

    await play(1000);

    expect(outputAfter(0)).toEqual([255, 0, 0]);
  });

  it('should only stop the strobe while paused and turn it on again when resuming', async () => {
    find.mockImplementation(async () => [red(0, 5000), cue(group, 0, 5000, 'Strobe', {})]);
    await play();
    outputAfter(1000);
    expect(par.color.strobeEnabled()).toBe(true);

    emitter.emitSpotify('stop');
    expect(outputAfter(1000)).toEqual([255, 0, 0]);
    expect(par.color.strobeEnabled()).toBe(false);

    await play(1000);
    outputAfter(0);
    expect(par.color.strobeEnabled()).toBe(true);
  });

  it('should ignore beats while paused', async () => {
    const beat = { beat: { start: 0, duration: 0.5, confidence: 0.5 } };
    find.mockImplementation(async () => [
      cue(group, 0, 5000, 'StaticColor', { color: 'red', beatToggle: true }),
      cue(group, 0, 5000, 'RandomPosition', { beatsToMove: 1 }),
    ]);
    await play();
    outputAfter(0);
    emitter.emitAudio('beat', beat);
    const color = outputAfter(1000);
    const position = head.toDmx(1).slice(3, 5);
    emitter.emitSpotify('stop');

    emitter.emitAudio('beat', beat);

    expect(outputAfter(1000)).toEqual(color);
    expect(head.toDmx(1).slice(3, 5)).toEqual(position);
    await play(1000);
    expect(outputAfter(0)).toEqual(color);
    expect(head.toDmx(1).slice(3, 5)).toEqual(position);
  });

  it.each([
    ['resuming', true],
    ['seeking', false],
  ])('should continue with the loaded cues when loading fails after %s', async (_, paused) => {
    const green = cue(group, 1000, 1000, 'StaticColor', { color: 'green' });
    find.mockResolvedValueOnce([red(0, 1000), green]);
    find.mockRejectedValueOnce(new Error('No database'));
    await play();
    expect(outputAfter(500)).toEqual([255, 0, 0]);
    if (paused) emitter.emitSpotify('stop');

    await play(1500);

    expect(outputAfter(0)).toEqual([0, 255, 0]);
    expect(outputAfter(500)).toEqual(OFF);
  });

  it('should not show the previous track when loading the next one fails', async () => {
    find.mockResolvedValueOnce([red(0, 5000)]).mockRejectedValueOnce(new Error('No database'));
    await play();
    outputAfter(100);

    await play(0, 'spotify:track:next');

    expect(outputAfter(100)).toEqual(OFF);
  });

  it('should keep playing the next track when a previous one fails to load', async () => {
    let reject: (e: Error) => void = () => {};
    find.mockReturnValueOnce(new Promise((_, r) => (reject = r)));
    find.mockResolvedValueOnce([red(0, 5000)]);
    await play();
    await play(0, 'spotify:track:next');

    reject(new Error('No database'));
    await vi.advanceTimersByTimeAsync(0);

    expect(outputAfter(100)).toEqual([255, 0, 0]);
  });

  it('should not play a disabled sequence', async () => {
    find.mockImplementation(async ({ where }) => (where.enabled ? [] : [red(0, 5000)]));
    await play();

    expect(outputAfter(100)).toEqual(OFF);
  });

  it.each([
    ['playing', false],
    ['paused', true],
  ])('should turn off %s lights when a track without URI starts', async (_, paused) => {
    find.mockResolvedValue([red(0, 5000)]);
    await play();
    expect(outputAfter(100)).toEqual([255, 0, 0]);
    if (paused) emitter.emitSpotify('stop');

    emitter.emitAudio('change_track', [{ title: '', artists: [] }]);

    expect(outputAfter(100)).toEqual(OFF);
  });

  it('should not strobe a lights group that joins during a pause', async () => {
    handler.removeEntity(group);
    find.mockResolvedValue([cue(group, 0, 5000, 'Strobe', {})]);
    await play();
    vi.advanceTimersByTime(1000);
    emitter.emitSpotify('stop');

    handler.registerEntity(group);
    outputAfter(0);

    expect(par.color.strobeEnabled()).toBe(false);
  });

  it('should skip a cue without a length', async () => {
    find.mockResolvedValue([red(1000, 0)]);
    await play();

    expect(outputAfter(1000)).toEqual(OFF);
    expect(outputAfter(1000)).toEqual(OFF);
  });

  it('should strobe a lights group that has no color', async () => {
    find.mockResolvedValue([cue(group, 0, 1000, 'Strobe', {})]);
    await play();
    outputAfter(0);
    outputAfter(500);

    expect(par.color.strobeEnabled()).toBe(true);
  });

  it('should show a lights group that joined during a pause when the music resumes', async () => {
    handler.removeEntity(group);
    find.mockImplementation(async () => [red(0, 5000)]);
    await play();
    vi.advanceTimersByTime(1000);
    emitter.emitSpotify('stop');
    handler.registerEntity(group);
    expect(outputAfter(1000)).toEqual(OFF);

    await play(1000);

    expect(outputAfter(0)).toEqual([255, 0, 0]);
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

  it('should turn off when the music stops while the next track is loading', async () => {
    find.mockResolvedValue([red(0, 5000)]);
    await play();
    expect(outputAfter(0)).toEqual([255, 0, 0]);

    void play(0, 'spotify:track:next');
    emitter.emitSpotify('stop');
    await vi.advanceTimersByTimeAsync(0);

    expect(outputAfter(0)).toEqual(OFF);
    expect(handler.playback).toBeNull();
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

  it('should not restart the effects of other lights groups when one joins', async () => {
    const other = Object.assign(new LightsGroup(), {
      id: 2,
      pars: [],
      movingHeadRgbs: [],
      movingHeadWheels: [],
    });
    vi.spyOn(other, 'save').mockResolvedValue(other);
    const props = { color: 'red', beatToggle: true };
    find.mockImplementation(async () => [cue(group, 0, 5000, 'StaticColor', props)]);
    await play();
    outputAfter(0);
    emitter.emitAudio('beat', { beat: { start: 0, duration: 0.5, confidence: 0.5 } });

    handler.registerEntity(other);
    await vi.advanceTimersByTimeAsync(0);

    expect(outputAfter(100)).toEqual([255, 0, 0]);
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

  describe('preview', () => {
    const onEnd = vi.fn();
    const green = (timestamp: number, duration: number) =>
      cue(group, timestamp, duration, 'StaticColor', { color: 'green' });

    beforeEach(() => {
      onEnd.mockReset();
      find.mockResolvedValue([green(0, 60_000)]);
    });

    it('should play from the given position and end after the last cue, without a dark frame', () => {
      handler.startPreview(TRACK, [red(1000, 500)], [], 900, onEnd);

      expect(outputAfter(0)).toEqual(OFF);
      expect(outputAfter(100)).toEqual([255, 0, 0]);
      expect(outputAfter(500)).toEqual([255, 0, 0]);
      expect(onEnd).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(handler.playback).toBeNull();
      expect(outputAfter(0)).toEqual(OFF);
    });

    it('should keep its position when the cues change', () => {
      const id = handler.startPreview(TRACK, [red(0, 5000)], [], 0, onEnd);
      vi.advanceTimersByTime(2000);

      handler.updatePreview([red(0, 2500), green(2500, 2500)], []);

      expect(handler.playback).toMatchObject({ positionMs: 2000, preview: { id } });
      expect(outputAfter(499)).toEqual([255, 0, 0]);
      expect(outputAfter(1)).toEqual([0, 255, 0]);
    });

    it('should play instead of another song, which continues afterwards', async () => {
      await play(0, 'spotify:track:other');
      handler.startPreview(TRACK, [red(0, 1000)], [], 0, onEnd);
      await play(0, 'spotify:track:other');
      expect(outputAfter(500)).toEqual([255, 0, 0]);
      expect(handler.playback?.preview?.followsSong).toBe(false);

      handler.stopPreview();
      await vi.advanceTimersByTimeAsync(0);

      expect(outputAfter(0)).toEqual([0, 255, 0]);
      expect(handler.playback).toMatchObject({ trackUri: 'spotify:track:other', preview: null });
    });

    it('should follow its own song, also after the last cue, until the song stops', async () => {
      await play(3000);
      handler.startPreview(TRACK, [red(4000, 1000)], [], 0, onEnd);

      expect(handler.playback).toMatchObject({ positionMs: 3000, preview: { followsSong: true } });
      expect(outputAfter(1000)).toEqual([255, 0, 0]);
      expect(outputAfter(1000)).toEqual(OFF);

      emitter.emitSpotify('seek_track', [
        { title: '', artists: [], trackURI: TRACK, startTime: new Date(Date.now() - 4500) },
      ]);
      expect(outputAfter(0)).toEqual([255, 0, 0]);
      expect(onEnd).not.toHaveBeenCalled();

      emitter.emitSpotify('stop');
      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(handler.playback).toBeNull();
    });

    it('should follow its song when that starts during the preview, and stop at the next song', async () => {
      handler.startPreview(TRACK, [red(0, 1000)], [], 0, onEnd);
      await play(500);
      expect(handler.playback).toMatchObject({ positionMs: 500, preview: { followsSong: true } });

      await play(0, 'spotify:track:other');

      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(outputAfter(0)).toEqual([0, 255, 0]);
    });

    it('should continue a pause after a preview', async () => {
      const fade = cue(group, 0, 1000, 'StaticColor', { color: 'green', brightenTimeMs: 1000 });
      find.mockResolvedValue([fade]);
      await play(400);
      const frozen = outputAfter(0);
      emitter.emitSpotify('stop');
      handler.startPreview('spotify:track:other', [red(0, 5000)], [], 0, onEnd);
      expect(outputAfter(1000)).toEqual([255, 0, 0]);

      handler.stopPreview();

      expect(outputAfter(1000)).toEqual(frozen);
      expect(handler.playback).toMatchObject({
        trackUri: TRACK,
        positionMs: 400,
        playing: false,
        preview: null,
      });
    });

    it('should not stop a newer preview with an old ID', () => {
      const id = handler.startPreview(TRACK, [red(0, 1000)], [], 0, onEnd);
      handler.stopPreview(id);
      const newId = handler.startPreview(TRACK, [red(0, 1000)], [], 0, onEnd);

      handler.stopPreview(id);

      expect(handler.hasPreview(newId)).toBe(true);
    });
  });

  it('should report a song without a sequence, and the position during a pause', async () => {
    find.mockResolvedValue([]);
    await play(1000);
    expect(handler.playback).toEqual({
      trackUri: TRACK,
      positionMs: 1000,
      playing: true,
      preview: null,
    });

    vi.advanceTimersByTime(500);
    emitter.emitSpotify('stop');
    vi.advanceTimersByTime(500);
    expect(handler.playback).toMatchObject({ positionMs: 1500, playing: false });
  });

  describe('tempo', () => {
    const RED = [255, 0, 0];
    const BLUE = [0, 0, 255];
    const beatCue = (timestamp: number, duration: number) =>
      cue(group, timestamp, duration, 'BeatFadeOut', { colors: ['red', 'blue'] });

    beforeEach(() => {
      handler.removeEntity(group);
      group.movingHeadRgbs = [];
      group.gridSizeX = 1;
      group.pars[0].positionX = 0;
      handler.registerEntity(group);
      tempos = [{ timestamp: 200, bpm: 120 }];
    });

    it('should change on the beats of the song, also after a tempo change', async () => {
      tempos = [
        { timestamp: 0, bpm: 120 },
        { timestamp: 1000, bpm: 60 },
      ];
      find.mockResolvedValue([beatCue(0, 10_000)]);
      await play();

      expect(outputAfter(499)).toEqual(RED);
      expect(outputAfter(1)).toEqual(BLUE);
      expect(outputAfter(500)).toEqual(RED);
      expect(outputAfter(999)).toEqual(RED);
      expect(outputAfter(1)).toEqual(BLUE);
    });

    it('should start a cue on a beat with its first color', async () => {
      find.mockResolvedValue([beatCue(1200, 5000)]);
      await play();

      expect(outputAfter(1199)).toEqual(OFF);
      expect(outputAfter(1)).toEqual(RED);
      expect(outputAfter(500)).toEqual(BLUE);
    });

    it('should show the same color after a seek, an edit and joining later', async () => {
      find.mockResolvedValue([beatCue(0, 10_000)]);

      await play(1750);
      expect(outputAfter(0)).toEqual(RED);
      await play(2250);
      expect(outputAfter(0)).toEqual(BLUE);

      find.mockResolvedValue([beatCue(0, 9000)]);
      handler.reload(TRACK);
      await vi.advanceTimersByTimeAsync(0);
      expect(outputAfter(0)).toEqual(BLUE);

      handler.removeEntity(group);
      handler.registerEntity(group);
      expect(outputAfter(0)).toEqual(BLUE);
      expect(outputAfter(450)).toEqual(RED);
    });

    it('should not count a beat twice when a lights group joins between two ticks', async () => {
      find.mockResolvedValue([beatCue(0, 10_000)]);
      await play(600);
      handler.removeEntity(group);
      vi.advanceTimersByTime(110);

      handler.registerEntity(group);

      expect(outputAfter(0)).toEqual(RED);
      expect(outputAfter(489)).toEqual(RED);
      expect(outputAfter(1)).toEqual(BLUE);
    });

    it.each([
      ['BeatFadeOut', { colors: ['red'], enableFade: true }],
      ['Sparkle', { colors: ['red'], ratio: 1, dimDuration: 500 }],
    ])(
      'should dim %s from every beat, also from the first and after a seek',
      async (name, props) => {
        const getBrightness = () => par.toDmx(1)[0] / 255;
        find.mockResolvedValue([cue(group, 1200, 5000, name, props)]);
        await play(1200);
        outputAfter(125);
        expect(getBrightness()).toBeCloseTo(0.75, 2);
        outputAfter(375);
        outputAfter(125);
        const played = getBrightness();
        expect(played).toBeCloseTo(0.75, 2);

        await play(4000);
        outputAfter(0);
        await play(1825);
        outputAfter(0);

        expect(getBrightness()).toBeCloseTo(played, 2);
      },
    );

    it('should not lose beats when a tick is late', async () => {
      find.mockResolvedValue([beatCue(0, 10_000)]);
      await play();
      expect(outputAfter(300)).toEqual(BLUE);

      // Two beats at once
      expect(outputAfter(1000)).toEqual(BLUE);
      expect(outputAfter(400)).toEqual(RED);
    });

    it('should not count the beat of a cue that starts between two ticks', async () => {
      find.mockResolvedValue([beatCue(1200, 5000)]);
      handler.removeEntity(group);
      await play(1190);
      handler.tick();
      vi.advanceTimersByTime(20);

      handler.registerEntity(group);

      expect(outputAfter(0)).toEqual(RED);
      expect(outputAfter(490)).toEqual(BLUE);
    });

    it('should use a tempo that is added during a preview', () => {
      const cues = [beatCue(0, 5000)];
      handler.startPreview(TRACK, cues, [], 0, () => {});
      emitter.emitAudio('beat', { beat: { start: 0, duration: 0.5, confidence: 1 } });
      expect(outputAfter(100)).toEqual(BLUE);

      handler.updatePreview(cues, [{ timestamp: 4000, bpm: 120 }]);

      expect(outputAfter(0)).toEqual(RED);
    });

    it('should ignore other beats, unless the sequence has no tempo', async () => {
      const beat = { beat: { start: 0, duration: 0.5, confidence: 1 } };
      find.mockResolvedValue([beatCue(0, 10_000)]);
      await play();
      emitter.emitAudio('beat', beat);
      expect(outputAfter(100)).toEqual(RED);

      tempos = [];
      await play(0, 'spotify:track:other');
      emitter.emitAudio('beat', beat);
      expect(outputAfter(1000)).toEqual(BLUE);
    });

    it('should use the tempo of a preview', () => {
      handler.startPreview(TRACK, [beatCue(0, 5000)], [{ timestamp: 0, bpm: 60 }], 0, () => {});
      expect(outputAfter(999)).toEqual(RED);

      handler.updatePreview([beatCue(0, 5000)], [{ timestamp: 0, bpm: 120 }]);

      // Beats at 0, 500 and 1000, of which the first is the start of the cue
      expect(outputAfter(1)).toEqual(RED);
      expect(outputAfter(500)).toEqual(BLUE);
    });
  });
});
