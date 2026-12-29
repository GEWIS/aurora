import { PlaybackState, Track } from '@fostertheweb/spotify-web-sdk';
import SpotifyApiHandler from './spotify-api-handler';
import { MusicEmitter, TrackChangeEvent } from '../events';
import logger from '../../logger';

/** Differences (in ms) with the expected position from which a track counts as moved */
const FORWARD_THRESHOLD = 250;
const BACKWARD_THRESHOLD = 1000;

export default class SpotifyTrackHandler {
  private static instance: SpotifyTrackHandler;

  private initialized = false;

  private syncLoopTimer?: NodeJS.Timeout;

  private readonly api: SpotifyApiHandler;

  private playStateUpdateTime: Date = new Date();

  /** Currently playing state. Can be defined if not playing anything */
  private playState: PlaybackState | undefined;

  /** Start time (in ms since epoch) of the current track, as last emitted */
  private startTime = 0;

  /** When the current play state was requested (in ms since epoch) */
  private requestedAt = 0;

  public musicEmitter: MusicEmitter;

  private constructor() {
    this.api = SpotifyApiHandler.getInstance();
    setInterval(this.syncLoop.bind(this), 5000);
    this.syncLoop().then(() => {});
  }

  public static getInstance() {
    if (this.instance == null) {
      this.instance = new SpotifyTrackHandler();
    }
    return this.instance;
  }

  public async init(emitter: MusicEmitter) {
    if (this.initialized) throw new Error('SpotifyTrackHandler is already initialized!');
    this.musicEmitter = emitter;
    this.initialized = true;
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  private asTrackChangeEvent(item: Track, state: PlaybackState): TrackChangeEvent {
    return {
      title: item.name,
      artists: item.artists.map((a) => a.name),
      cover: item.album.images[0]?.url,
      startTime: new Date(this.playStateUpdateTime.getTime() - state.progress_ms),
      trackURI: item.uri,
    };
  }

  /**
   * Try to pause Spotify playback
   */
  public pausePlayback() {
    if (!this.api.client || !this.playState || !this.playState.device || !this.playState.device.id)
      return;

    try {
      this.api.client?.player.pausePlayback(this.playState.device.id);
    } catch (e) {
      logger.fatal(e);
    }
  }

  /**
   * Try to resume Spotify playback on the same device as used before
   */
  public resumePlayback() {
    if (!this.api.client || !this.playState || !this.playState.device || !this.playState.device.id)
      return;

    try {
      this.api.client?.player.startResumePlayback(this.playState.device.id);
    } catch (e) {
      logger.fatal(e);
    }
  }

  private setNextTrackEvent(item: Track, state: PlaybackState): void {
    if (this.syncLoopTimer) {
      clearTimeout(this.syncLoopTimer);
      this.syncLoopTimer = undefined;
    }

    this.syncLoopTimer = setTimeout(
      this.syncLoop.bind(this),
      item.duration_ms - state.progress_ms + 10,
    );
  }

  /**
   * The playing item, but only when it is an actual track. Spotify returns a
   * null item for ads, and for episodes unless additional_types asks for them.
   */
  private static playingTrack(state: PlaybackState | undefined): Track | null {
    if (!state || state.currently_playing_type !== 'track') return null;
    return (state.item as Track | null) ?? null;
  }

  /**
   * Skips to the next track.
   */
  public async skipToNext() {
    if (
      !this.api.client ||
      !this.playState ||
      !this.playState.device ||
      !this.playState.device.id
    ) {
      logger.trace('Cannot skip to next track, no Spotify user or device');
      return;
    }

    await this.api.client?.player.skipToNext(this.playState.device.id);
  }

  /**
   * Main event loop to get the currently playing song
   * @private
   */
  private async syncLoop() {
    if (!this.api.client) return;

    const requestedAt = Date.now();
    let state: PlaybackState | undefined;
    try {
      state = await this.api.client.player.getCurrentlyPlayingTrack();
    } catch (e) {
      // Transient failures (e.g. a network blip reaching the Spotify API) are
      // expected; the loop retries on the next tick, so this is not fatal.
      logger.warn(`Spotify sync failed, will retry: ${String(e)}`);
      return;
    }

    // Answers can overtake each other, so this one can be outdated
    if (requestedAt < this.requestedAt) return;
    this.requestedAt = requestedAt;
    this.playStateUpdateTime = new Date();

    // Advance the state before emitting, so a payload that trips up the event
    // building costs a single tick instead of wedging the loop on a stale track.
    const previous = this.playState;
    this.playState = state;

    const previousTrack = SpotifyTrackHandler.playingTrack(previous);
    const track = SpotifyTrackHandler.playingTrack(state);

    if (track && state?.is_playing) {
      const event = this.asTrackChangeEvent(track, state);
      const startTime = event.startTime!.getTime();
      const isNewTrack = previousTrack?.uri !== track.uri || !previous?.is_playing;

      // A slow answer can only make the track seem less far than it is
      const movedForward = this.startTime - startTime > FORWARD_THRESHOLD;
      const movedBackward = requestedAt - state.progress_ms - this.startTime > BACKWARD_THRESHOLD;

      if (isNewTrack || movedForward || movedBackward) {
        this.startTime = startTime;
        this.setNextTrackEvent(track, state);
        this.musicEmitter.emitSpotify(isNewTrack ? 'change_track' : 'seek_track', [event]);
      }

      if (isNewTrack) {
        logger.info(
          `Now playing: ${track.artists.map((a) => a.name).join(', ')} - ${track.name} (${track.uri})`,
        );
      }
    }

    // Ads and episodes keep is_playing true while carrying no track, so they
    // count as stopped rather than leaving the last track on screen.
    if ((!track || !state?.is_playing) && previousTrack && previous?.is_playing) {
      this.musicEmitter.emitSpotify('stop');
      logger.info('Spotify paused/stopped');
    }
  }
}
