import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicEmitter, TrackChangeEvent } from '../events';

const getCurrentlyPlayingTrack = vi.hoisted(() => vi.fn());
vi.mock('./spotify-api-handler', () => ({
  default: { getInstance: () => ({ client: { player: { getCurrentlyPlayingTrack } } }) },
}));

const DURATION = 63_000;

describe('SpotifyTrackHandler', () => {
  /** State of the simulated Spotify player */
  let player: { uri: string | null; playing: boolean; position: number; since: number };

  /** Time (in ms) the next answers of Spotify take. The last one is used for all answers after it */
  let latencies: number[];

  let emitter: MusicEmitter;

  let events: { name: string; uri?: string; position?: number }[];

  const position = () => player.position + (player.playing ? Date.now() - player.since : 0);

  function setPlayer(changes: Partial<typeof player>) {
    player = { ...player, position: position(), since: Date.now(), ...changes };
  }

  /** Get the events of the given number of ms from now */
  async function eventsAfter(ms: number) {
    events = [];
    await vi.advanceTimersByTimeAsync(ms);
    return events;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    player = { uri: 'spotify:track:a', playing: true, position: 0, since: Date.now() };
    latencies = [0];
    events = [];
    getCurrentlyPlayingTrack.mockImplementation(async () => {
      const answer = {
        is_playing: player.playing,
        currently_playing_type: player.uri ? 'track' : 'ad',
        progress_ms: position(),
        item: player.uri && {
          uri: player.uri,
          name: 'Song',
          artists: [{ name: 'Artist 1' }, { name: 'Artist 2' }],
          album: { images: [{ url: 'cover.jpg' }] },
          duration_ms: DURATION,
        },
      };
      const latency = latencies.length > 1 ? latencies.shift()! : latencies[0];
      if (latency) await new Promise((r) => setTimeout(r, latency));
      return answer;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Start core and wait for the first answer of Spotify */
  async function start() {
    emitter = new MusicEmitter();
    ['change_track', 'seek_track'].forEach((name) =>
      emitter.on(name, ([event]: TrackChangeEvent[]) =>
        events.push({
          name,
          uri: event.trackURI,
          position: Date.now() - event.startTime!.getTime(),
        }),
      ),
    );
    emitter.on('stop', () => events.push({ name: 'stop' }));
    const { default: SpotifyTrackHandler } = await import('./spotify-track-handler');
    await SpotifyTrackHandler.getInstance().init(emitter);
    await vi.advanceTimersByTimeAsync(0);
    return events;
  }

  it('should send the track and position when music is playing', async () => {
    setPlayer({ position: 20_000 });

    expect(await start()).toEqual([
      { name: 'change_track', uri: 'spotify:track:a', position: 20_000 },
    ]);
  });

  it('should send the details of the track', async () => {
    await start();

    expect(emitter.getCurrentlyPlayingTrack).toEqual([
      {
        title: 'Song',
        artists: ['Artist 1', 'Artist 2'],
        cover: 'cover.jpg',
        trackURI: 'spotify:track:a',
        startTime: new Date(player.since),
      },
    ]);
  });

  it('should remember the new start time of the current track after a seek', async () => {
    await start();
    setPlayer({ position: 40_000 });
    await eventsAfter(5000);

    expect(emitter.getCurrentlyPlayingTrack?.[0].startTime).toEqual(
      new Date(Date.now() - position()),
    );
  });

  it.each([200, -900])('should not count a difference of %i ms as a seek', async (difference) => {
    await start();
    await eventsAfter(12_000);
    setPlayer({ position: position() + difference });

    expect(await eventsAfter(20_000)).toEqual([]);
  });

  it('should not see a seek when the time an answer takes varies', async () => {
    latencies = [100, 1500, 100, 1500, 900, 3000, 100];
    await start();
    expect(await eventsAfter(100)).toHaveLength(1);

    expect(await eventsAfter(40_000)).toEqual([]);
  });

  it('should correct the position when a faster answer follows a slow one', async () => {
    latencies = [1800, 850];
    await start();
    await eventsAfter(1800);

    expect(await eventsAfter(30_000)).toEqual([
      { name: 'seek_track', uri: 'spotify:track:a', position: 5000 },
    ]);
  });

  it('should notice a seek backwards when answers are slow', async () => {
    latencies = [1500];
    await start();
    await eventsAfter(12_000);
    setPlayer({ position: 2000 });

    expect(await eventsAfter(15_000)).toEqual([
      { name: 'seek_track', uri: 'spotify:track:a', position: 5000 },
    ]);
  });

  it('should ignore an answer that is overtaken by a newer one', async () => {
    latencies = [0, 6000, 0];
    await start();
    await eventsAfter(6000);
    setPlayer({ playing: false });

    expect(await eventsAfter(15_000)).toEqual([{ name: 'stop' }]);
  });

  it('should keep the current track when a request fails', async () => {
    await start();
    getCurrentlyPlayingTrack.mockRejectedValueOnce(new Error('No connection'));

    expect(await eventsAfter(15_000)).toEqual([]);
  });

  it.each([
    ['far forwards', 40_000],
    ['far backwards', 2000],
    ['a bit forwards', 14_000],
    ['a bit backwards', 10_000],
  ])('should notice a seek %s once', async (_, to) => {
    await start();
    await eventsAfter(12_000);
    setPlayer({ position: to });

    expect(await eventsAfter(15_000)).toEqual([
      { name: 'seek_track', uri: 'spotify:track:a', position: to + 3000 },
    ]);
  });

  it('should notice a repeated track right after its end', async () => {
    await start();
    await eventsAfter(DURATION);
    setPlayer({ position: 0 });

    expect(await eventsAfter(10)).toEqual([
      { name: 'seek_track', uri: 'spotify:track:a', position: 10 },
    ]);
  });

  it('should notice the next track right after the end, also after a seek', async () => {
    await start();
    setPlayer({ position: 30_000 });
    await eventsAfter(DURATION - 30_000);
    setPlayer({ uri: 'spotify:track:b', position: 0 });

    expect(await eventsAfter(10)).toEqual([
      { name: 'change_track', uri: 'spotify:track:b', position: 10 },
    ]);
  });

  it('should continue at the current position after a pause', async () => {
    await start();
    await eventsAfter(12_000);
    setPlayer({ playing: false });
    expect(await eventsAfter(20_000)).toEqual([{ name: 'stop' }]);

    setPlayer({ playing: true });

    expect(await eventsAfter(3000)).toEqual([
      { name: 'change_track', uri: 'spotify:track:a', position: 15_000 },
    ]);
  });

  it('should wait until the music plays when Spotify is paused at the start', async () => {
    setPlayer({ playing: false, position: 20_000 });
    expect(await start()).toEqual([]);
    expect(await eventsAfter(10_000)).toEqual([]);

    setPlayer({ playing: true });

    expect(await eventsAfter(5000)).toEqual([
      { name: 'change_track', uri: 'spotify:track:a', position: 25_000 },
    ]);
  });

  it('should not send another track until it plays', async () => {
    await start();
    setPlayer({ uri: 'spotify:track:b', playing: false, position: 0 });
    expect(await eventsAfter(10_000)).toEqual([{ name: 'stop' }]);

    setPlayer({ playing: true });

    expect(await eventsAfter(5000)).toEqual([
      { name: 'change_track', uri: 'spotify:track:b', position: 5000 },
    ]);
  });

  it('should stop during an ad and send the track afterwards', async () => {
    await start();
    setPlayer({ uri: null, position: 0 });
    expect(await eventsAfter(10_000)).toEqual([{ name: 'stop' }]);

    setPlayer({ uri: 'spotify:track:a', position: 0 });

    expect(await eventsAfter(5000)).toEqual([
      { name: 'change_track', uri: 'spotify:track:a', position: 5000 },
    ]);
  });
});
