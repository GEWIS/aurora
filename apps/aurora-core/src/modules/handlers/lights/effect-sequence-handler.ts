import BaseLightsHandler from '../../lights/base-lights-handler';
import { BeatEvent, TrackChangeEvent } from '../../events/music-emitter-events';
import { LightsGroup } from '../../lights/entities';
import { LightsTrackEffect } from '../../lights/entities/sequences/lights-track-effect';
import LightsEffect from '../../lights/effects/lights-effect';
import { getDataSource } from '../../../database';
import { MusicEmitter } from '../../events';
import logger from '../../../logger';
import { databaseEffectToObject } from './database-effects-helper';

interface ActiveLightsGroupEffect {
  effect: LightsEffect;
  /** Timestamp within the song at which this effect should stop (in ms) */
  endMs: number;
}

export default class EffectSequenceHandler extends BaseLightsHandler {
  /** Track whose sequence is playing or being loaded, if any */
  private currentTrack: TrackChangeEvent | null = null;

  private sequenceStart: Date = new Date(0);

  private activeEffects: ActiveLightsGroupEffect[] = [];

  /** Effects of the current track that have not started yet, ordered by timestamp */
  private upcomingEffects: LightsTrackEffect[] = [];

  constructor(private musicEmitter: MusicEmitter) {
    super();
    musicEmitter.on('beat', this.beat.bind(this));
    musicEmitter.on('change_track', this.changeTrack.bind(this));
    musicEmitter.on('stop', this.stopAudio.bind(this));
  }

  /**
   * Start the given (planned) effect on all its lights groups that are registered to this handler
   * @param trackEffect
   * @private
   */
  private startEffect(trackEffect: LightsTrackEffect) {
    const lightsGroupIds = trackEffect.lightGroups.map((g) => g.id);
    this.entities
      .filter((e) => lightsGroupIds.includes(e.id))
      .forEach((group) => {
        const effect = databaseEffectToObject(group, trackEffect.effect, trackEffect.effectProps);
        if (!effect) {
          logger.error(
            `Unknown effect "${trackEffect.effect}" in sequence (id: ${trackEffect.id}).`,
          );
          return;
        }
        effect.startAt(new Date(this.sequenceStart.getTime() + trackEffect.timestamp));
        this.activeEffects.push({ effect, endMs: trackEffect.timestamp + trackEffect.duration });
      });
  }

  /**
   * Stop or pause audio playback and thus the effects changing.
   * The lights keep their current state.
   * @private
   */
  private stopSequence() {
    this.currentTrack = null;
    this.activeEffects = [];
    this.upcomingEffects = [];
  }

  /**
   * Propagate the beat to all active effects. The start of a beat is relative to the start of its
   * beat generator, so it says nothing about the progression of the song.
   * @param event
   */
  beat(event: BeatEvent): void {
    this.activeEffects.forEach(({ effect }) => effect.beat(event));
  }

  /**
   * Handle the event loop tick.
   * Before calculating the new state of all the effects, stop/remove any
   * effects that have been expired (i.e. whose duration is over) and
   * start any new effects.
   */
  tick(): LightsGroup[] {
    const songProgression = Date.now() - this.sequenceStart.getTime();

    // Destroying an effect resets everything it controls, which prevents the lights from staying on
    this.activeEffects = this.activeEffects.filter(({ effect, endMs }) => {
      if (endMs > songProgression) return true;
      effect.destroy();
      return false;
    });

    while (
      this.upcomingEffects.length > 0 &&
      this.upcomingEffects[0].timestamp <= songProgression
    ) {
      const trackEffect = this.upcomingEffects.shift()!;
      // Skip effects that are already over, e.g. when playback resumes halfway through the song
      if (trackEffect.timestamp + trackEffect.duration > songProgression) {
        this.startEffect(trackEffect);
      }
    }

    this.activeEffects.forEach(({ effect }) => effect.tick());
    return this.entities;
  }

  /**
   * Handle a change of the currently playing track
   * @param event
   */
  changeTrack([event]: TrackChangeEvent[]): void {
    if (this.entities.length === 0) return;

    this.activeEffects.forEach(({ effect }) => effect.destroy());
    this.stopSequence();
    // Also turns off lights that kept their state when the previous track was stopped
    this.entities.forEach((e) => e.blackout());

    if (!event.trackURI || !event.startTime) return;
    const { startTime, trackURI } = event;
    const track = { ...event };
    this.currentTrack = track;

    getDataSource()
      .getRepository(LightsTrackEffect)
      .find({
        where: { trackUri: trackURI },
        relations: { lightGroups: true },
        order: { timestamp: 'ASC' },
      })
      .then((sequence) => {
        // The track was stopped or changed again while loading
        if (this.currentTrack !== track) return;
        this.sequenceStart = startTime;
        this.upcomingEffects = sequence;
      })
      .catch((e) => logger.error(e));
  }

  /**
   * Handle stopping playing audio
   */
  stopAudio(): void {
    this.stopSequence();
    this.entities.forEach((e) => e.disableStrobe());
  }

  registerEntity(entity: LightsGroup) {
    super.registerEntity(entity);

    const track = this.musicEmitter.getCurrentlyPlayingTrack;
    if (track) this.changeTrack(track);
  }

  /**
   * Override removeEntity function to end the entity's effects, and to stop the sequence when
   * no entities are left
   * @param entity Possibly another copy of the lights group than the registered one
   */
  removeEntity(entity: LightsGroup) {
    this.activeEffects = this.activeEffects.filter(({ effect }) => {
      if (effect.lightsGroup.id !== entity.id) return true;
      effect.destroy();
      return false;
    });
    super.removeEntity(entity);

    if (this.entities.length === 0) {
      this.stopSequence();
    }
  }
}
