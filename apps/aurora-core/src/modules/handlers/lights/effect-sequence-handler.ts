import EffectsHandler from './effects-handler';
import { databaseEffectToObject } from './database-effects-helper';
import EffectSequenceTimeline, { SequenceLane, SequenceLaneKind } from './effect-sequence-timeline';
import { getDataSource } from '../../../database';
import logger from '../../../logger';
import { MusicEmitter } from '../../events';
import { BeatEvent, TrackChangeEvent } from '../../events/music-emitter-events';
import LightsEffect from '../../lights/effects/lights-effect';
import { LightsGroup } from '../../lights/entities';
import { LightsSequenceCue } from '../../lights/entities/sequences';

const LANE_KINDS: SequenceLaneKind[] = ['color', 'movement', 'strobe'];

export default class EffectSequenceHandler extends EffectsHandler {
  /** Track that is playing, also when it has no sequence */
  private currentTrack: TrackChangeEvent | null = null;

  private trackUri: string | null = null;

  private timeline: EffectSequenceTimeline | null = null;

  private cursor = 0;

  private startTime = 0;

  private pausedAt: number | null = null;

  private activeCues: Map<SequenceLane, LightsSequenceCue> = new Map();

  private strobes: Map<LightsGroup, LightsEffect | null> = new Map();

  constructor(musicEmitter: MusicEmitter) {
    super(musicEmitter);
    musicEmitter.on('change_track', this.changeTrack.bind(this));
    musicEmitter.on('seek_track', this.changeTrack.bind(this));
    musicEmitter.on('stop', this.stopTrack.bind(this));
  }

  private get position(): number {
    return this.pausedAt ?? Date.now() - this.startTime;
  }

  tick(): LightsGroup[] {
    if (this.pausedAt !== null) return this.entities;

    if (this.timeline) {
      const { commands } = this.timeline;
      const { position } = this;
      while (this.cursor < commands.length && commands[this.cursor].startTime <= position) {
        const { groupId, kind, cue } = commands[this.cursor++];
        const group = this.entities.find((e) => e.id === groupId);
        if (group) this.setCue(group, kind, cue);
      }
    }
    return super.tick();
  }

  beat(event: BeatEvent) {
    if (this.pausedAt === null) super.beat(event);
  }

  registerEntity(entity: LightsGroup) {
    super.registerEntity(entity);
    if (this.pausedAt === null) this.restoreCues([entity]);
  }

  /**
   * Override removeEntity function to also end the cues of the entity
   * @param entityCopy
   */
  removeEntity(entityCopy: LightsGroup) {
    const entity = this.entities.find((e) => e.id === entityCopy.id);
    if (!entity) return;

    LANE_KINDS.forEach((kind) => this.setCue(entity, kind, null));
    this.strobes.delete(entity);
    super.removeEntity(entity);
  }

  /**
   * Handle a change of the currently playing track, or of the position within that track
   * @param event
   */
  private changeTrack([event]: TrackChangeEvent[]) {
    const track = { ...event };
    this.currentTrack = track;

    const { startTime, trackURI } = track;
    if (trackURI !== this.trackUri) this.clear();
    if (!trackURI || !startTime) return;

    getDataSource()
      .getRepository(LightsSequenceCue)
      .find({ where: { sequence: { trackUri: trackURI, enabled: true } } })
      .catch((e) => {
        logger.error(e);
        return null;
      })
      .then((cues) => {
        // The track was stopped or changed again while loading
        if (this.currentTrack !== track) return;
        if (cues) {
          this.timeline = EffectSequenceTimeline.fromCues(cues);
          this.trackUri = trackURI;
        }
        // If loading failed, the track continues with the cues it already had
        if (this.timeline) this.seek(startTime.getTime());
      })
      .catch((e) => logger.error(e));
  }

  public reload(trackUri: string) {
    if (this.currentTrack?.trackURI === trackUri) this.changeTrack([this.currentTrack]);
  }

  /**
   * Handle pausing or stopping the music. The lights keep their current state, except for strobes.
   */
  private stopTrack() {
    this.currentTrack = null;
    if (!this.timeline) return;

    this.pausedAt = this.position;
    this.entities.forEach((group) => this.setCue(group, 'strobe', null));
  }

  private seek(startTime: number) {
    if (startTime !== this.startTime) {
      this.startTime = startTime;
      this.entities.forEach((group) =>
        LANE_KINDS.forEach((kind) => {
          const cue = this.activeCues.get(`${group.id}:${kind}`);
          if (cue)
            this.effectsOf(kind)
              .get(group)
              ?.startAt(new Date(startTime + cue.timestamp));
        }),
      );
    }
    this.pausedAt = null;
    this.cursor = this.timeline!.indexAfter(this.position);
    this.restoreCues(this.entities);
  }

  private clear() {
    this.timeline = null;
    this.trackUri = null;
    this.pausedAt = null;
    this.restoreCues(this.entities);
  }

  /**
   * Give every lane of the given groups the cue that belongs to the current position
   * @param groups
   */
  private restoreCues(groups: LightsGroup[]) {
    const owners = this.timeline?.ownersAt(this.position);
    groups.forEach((group) =>
      LANE_KINDS.forEach((kind) =>
        this.setCue(group, kind, owners?.get(`${group.id}:${kind}`)?.cue ?? null),
      ),
    );
  }

  private effectsOf(kind: SequenceLaneKind) {
    return {
      color: this.groupColorEffects,
      movement: this.groupMovementEffects,
      strobe: this.strobes,
    }[kind] as Map<LightsGroup, LightsEffect | null>;
  }

  /**
   * Replace the effect in a lane. An effect that is already active is kept, so that its
   * animation does not start again
   */
  private setCue(group: LightsGroup, kind: SequenceLaneKind, cue: LightsSequenceCue | null) {
    const lane: SequenceLane = `${group.id}:${kind}`;
    const active = this.activeCues.get(lane);
    if (
      active?.timestamp === cue?.timestamp &&
      active?.duration === cue?.duration &&
      active?.effectName === cue?.effectName &&
      active?.effectProps === cue?.effectProps
    ) {
      return;
    }

    const effects = this.effectsOf(kind);
    // Destroy first, because creating a strobe immediately turns it on
    this.destroyEffect(effects.get(group));
    effects.set(group, null);
    this.activeCues.delete(lane);
    if (!cue) return;

    const effect = databaseEffectToObject(group, cue.effectName, cue.effectProps);
    if (!effect) {
      logger.error(`Unknown effect "${cue.effectName}" in sequence cue (id: ${cue.id}).`);
      return;
    }
    effect.startAt(new Date(this.startTime + cue.timestamp));
    effects.set(group, effect);
    this.activeCues.set(lane, cue);
  }
}
