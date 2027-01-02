import { randomUUID } from 'crypto';
import EffectsHandler from './effects-handler';
import { databaseEffectToObject } from './database-effects-helper';
import EffectSequenceTimeline, {
  SequenceBeat,
  SequenceLane,
  SequenceLaneKind,
} from './effect-sequence-timeline';
import { getDataSource } from '../../../database';
import logger from '../../../logger';
import { BackofficeSyncEmitter, MusicEmitter } from '../../events';
import { BeatEvent, TrackChangeEvent } from '../../events/music-emitter-events';
import LightsEffect from '../../lights/effects/lights-effect';
import { LightsGroup } from '../../lights/entities';
import { LightsSequence, LightsSequenceCue } from '../../lights/entities/sequences';
import { SequenceTempo } from '../../lights/entities/sequences/lights-sequence';

const LANE_KINDS: SequenceLaneKind[] = ['color', 'movement', 'strobe'];

interface Preview {
  id: string;
  /** The song of the preview is playing, so the preview moves and stops together with it */
  followsSong: boolean;
  onEnd: () => void;
  /** Sequence that was paused when the preview started, to continue that pause afterwards */
  paused: { trackUri: string; timeline: EffectSequenceTimeline; position: number } | null;
}

export interface SequencePreview {
  id: string;
  followsSong: boolean;
  lightsGroupIds: number[];
  /** Lights groups with cues that do not show the preview, because something else uses them */
  skippedLightsGroupIds: number[];
}

export interface SequencePlayback {
  /** Song that is playing, also when it has no sequence */
  trackUri: string;
  positionMs: number;
  playing: boolean;
  preview: SequencePreview | null;
}

interface SequenceSong {
  trackUri: string;
  paused: boolean;
  /** Empty after the last cue */
  lightsGroupIds: number[];
}

export default class EffectSequenceHandler extends EffectsHandler {
  /** Track that is playing, also when it has no sequence */
  private currentTrack: TrackChangeEvent | null = null;

  private trackUri: string | null = null;

  private timeline: EffectSequenceTimeline | null = null;

  private cursor = 0;

  /** The last cue is over, and this has been announced */
  private ended = false;

  /** Number of beats of the timeline that the effects already had */
  private nrBeats = 0;

  /** Tempos (as JSON) that the active effects were created with */
  private activeTempos = '[]';

  private startTime = 0;

  private pausedAt: number | null = null;

  private preview: Preview | null = null;

  public onReset: () => void = () => {};

  private activeCues: Map<SequenceLane, LightsSequenceCue> = new Map();

  private strobes: Map<LightsGroup, LightsEffect | null> = new Map();

  constructor(
    musicEmitter: MusicEmitter,
    private backofficeSyncEmitter: BackofficeSyncEmitter,
  ) {
    super(musicEmitter);
    musicEmitter.on('change_track', this.changeTrack.bind(this));
    musicEmitter.on('seek_track', this.changeTrack.bind(this));
    musicEmitter.on('stop', this.stopTrack.bind(this));
  }

  private get position(): number {
    return this.pausedAt ?? Date.now() - this.startTime;
  }

  public get playback(): SequencePlayback | null {
    if (this.trackUri && (this.preview || this.pausedAt !== null)) {
      return {
        trackUri: this.trackUri,
        positionMs: this.position,
        playing: this.pausedAt === null,
        preview: this.getPreviewState(),
      };
    }
    const { trackURI, startTime } = this.currentTrack ?? {};
    if (!trackURI || !startTime) return null;
    return {
      trackUri: trackURI,
      positionMs: Date.now() - startTime.getTime(),
      playing: true,
      preview: null,
    };
  }

  /**
   * Song that is loaded, also when it has no sequence. Undefined while a preview plays
   */
  public get song(): SequenceSong | null | undefined {
    const { trackUri, timeline } = this;
    if (this.preview) return undefined;
    if (!trackUri || !timeline) return null;
    return {
      trackUri,
      paused: this.pausedAt !== null,
      lightsGroupIds: this.position < timeline.end ? timeline.groupIds : [],
    };
  }

  /** Song that is playing or paused, also when it is still loading */
  public get currentTrackUri(): string | null {
    return this.currentTrack?.trackURI ?? this.trackUri;
  }

  private getPreviewState(): SequencePreview | null {
    if (!this.preview) return null;
    const { id, followsSong } = this.preview;
    const { groupIds } = this.timeline!;
    const isUsed = (groupId: number) => this.entities.some((e) => e.id === groupId);
    return {
      id,
      followsSong,
      lightsGroupIds: groupIds.filter(isUsed),
      skippedLightsGroupIds: groupIds.filter((g) => !isUsed(g)),
    };
  }

  tick(): LightsGroup[] {
    if (this.pausedAt !== null) return this.entities;

    if (this.timeline) {
      const { commands, end } = this.timeline;
      const { position } = this;
      if (this.preview && !this.preview.followsSong && position >= end) {
        // Other handlers already had their tick, so lights that go back now are black for one frame
        const { id } = this.preview;
        setImmediate(() => this.stopPreview(id));
        return this.entities;
      }
      if (!this.preview && !this.ended && position >= end) {
        this.ended = true;
        this.emitUpdate();
      }
      // Before the cues, because a new effect already counts the beats of its cue
      this.advanceBeats();
      while (this.cursor < commands.length && commands[this.cursor].startTime <= position) {
        const { groupId, kind, cue } = commands[this.cursor++];
        const group = this.entities.find((e) => e.id === groupId);
        if (group) this.setCue(group, kind, cue);
      }
    }
    return super.tick();
  }

  beat(event: BeatEvent) {
    if (this.pausedAt === null && !this.timeline?.tempos.length) super.beat(event);
  }

  private advanceBeats() {
    const { beats } = this.timeline!;
    const nrBeats = this.timeline!.countBeats(this.position);
    for (; this.nrBeats < nrBeats; this.nrBeats++) {
      super.beat(EffectSequenceHandler.toBeatEvent(beats[this.nrBeats]));
    }
  }

  private static toBeatEvent({ position, lengthMs }: SequenceBeat): BeatEvent {
    return { beat: { start: position / 1000, duration: lengthMs / 1000, confidence: 1 } };
  }

  registerEntity(entity: LightsGroup) {
    super.registerEntity(entity);
    if (this.pausedAt !== null) return;
    if (this.timeline) this.advanceBeats();
    this.restoreCues([entity]);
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
    if (this.preview) {
      this.preview.paused = null;
      if (trackURI === this.trackUri && startTime) {
        this.preview.followsSong = true;
        this.seek(startTime.getTime());
      } else if (this.preview.followsSong) {
        this.stopPreview(this.preview.id);
      }
      return;
    }

    if (!trackURI || !startTime) {
      this.clear();
      return;
    }

    getDataSource()
      .getRepository(LightsSequence)
      .findOne({ where: { trackUri: trackURI, enabled: true }, relations: { cues: true } })
      .then((sequence) =>
        EffectSequenceTimeline.fromCues(sequence?.cues ?? [], sequence?.tempos ?? []),
      )
      .catch((e) => {
        logger.error(e);
        return null;
      })
      .then((timeline) => {
        // The track was stopped or changed again while loading, or a preview started
        if (this.currentTrack !== track || this.preview) return;
        if (timeline) {
          this.timeline = timeline;
          this.trackUri = trackURI;
        }
        // If loading failed, the track continues with the cues it already had
        if (this.timeline && this.trackUri === trackURI) this.seek(startTime.getTime());
        else this.clear();
      })
      .catch((e) => logger.error(e));
  }

  public reload(trackUri: string) {
    if (this.currentTrack?.trackURI === trackUri) this.changeTrack([this.currentTrack]);
  }

  /**
   * Get the time at which the given track started, if it is playing now
   * @param trackUri
   */
  public getTrackStart(trackUri: string): number | undefined {
    return this.currentTrack?.trackURI === trackUri
      ? this.currentTrack.startTime?.getTime()
      : undefined;
  }

  /**
   * Play the given cues until the last one is over, instead of the sequence of the current track.
   * If the track of the preview is playing, the preview follows that track.
   * @param trackUri
   * @param cues
   * @param tempos
   * @param positionMs Ignored when following the track
   * @param onEnd
   * @returns ID of the preview
   */
  public startPreview(
    trackUri: string,
    cues: LightsSequenceCue[],
    tempos: SequenceTempo[],
    positionMs: number,
    onEnd: () => void,
  ): string {
    const trackStart = this.getTrackStart(trackUri);
    const paused =
      this.pausedAt !== null
        ? { trackUri: this.trackUri!, timeline: this.timeline!, position: this.pausedAt }
        : null;
    this.preview = { id: randomUUID(), followsSong: trackStart !== undefined, onEnd, paused };
    this.trackUri = trackUri;
    this.timeline = EffectSequenceTimeline.fromCues(cues, tempos);
    this.seek(trackStart ?? Date.now() - positionMs);
    return this.preview.id;
  }

  public hasPreview(id: string): boolean {
    return this.preview?.id === id;
  }

  /**
   * Continue the preview at its current position with other cues and tempos
   */
  public updatePreview(cues: LightsSequenceCue[], tempos: SequenceTempo[]) {
    this.timeline = EffectSequenceTimeline.fromCues(cues, tempos);
    this.seek(this.startTime);
  }

  /**
   * Stop the preview, and continue with the sequence of the current track
   * @param id Only stop this preview. By default, any preview is stopped
   */
  public stopPreview(id?: string) {
    if (!this.preview || (id !== undefined && id !== this.preview.id)) return;
    const { onEnd, paused } = this.preview;
    this.preview = null;
    onEnd();
    if (this.currentTrack) {
      this.changeTrack([this.currentTrack]);
    } else if (paused) {
      this.trackUri = paused.trackUri;
      this.timeline = paused.timeline;
      this.seek(Date.now() - paused.position);
      // Show the effects once, because they do not tick during a pause
      super.tick();
      this.stopTrack();
    } else {
      this.clear();
    }
  }

  public reset() {
    this.stopPreview();
    this.onReset();
  }

  private emitUpdate() {
    this.backofficeSyncEmitter.emit('lights_sequence_update');
  }

  /**
   * Handle pausing or stopping the music. The lights keep their current state, except for strobes.
   */
  private stopTrack() {
    const isLoading = this.currentTrack && this.currentTrack.trackURI !== this.trackUri;
    this.currentTrack = null;
    if (this.preview) {
      if (this.preview.followsSong) this.stopPreview();
      return;
    }
    if (isLoading) {
      this.clear();
      return;
    }

    if (this.timeline) {
      this.pausedAt = this.position;
      this.entities.forEach((group) => this.setCue(group, 'strobe', null));
    }
    this.emitUpdate();
  }

  private seek(startTime: number) {
    const timeline = this.timeline!;
    const tempos = JSON.stringify(timeline.tempos);
    const hasMoved = startTime !== this.startTime;
    // Effects cannot go back to an earlier beat, so they have to be created again
    const hasOtherBeats = tempos !== this.activeTempos || (hasMoved && timeline.beats.length > 0);
    this.startTime = startTime;
    this.ended = false;
    this.pausedAt = null;

    this.entities.forEach((group) =>
      LANE_KINDS.forEach((kind) => {
        const cue = this.activeCues.get(`${group.id}:${kind}`);
        if (hasOtherBeats) this.setCue(group, kind, null);
        else if (cue && hasMoved) {
          this.effectsOf(kind)
            .get(group)
            ?.startAt(new Date(startTime + cue.timestamp));
        }
      }),
    );
    this.activeTempos = tempos;
    this.cursor = timeline.indexAfter(this.position);
    this.nrBeats = timeline.countBeats(this.position);
    this.restoreCues(this.entities);
    this.emitUpdate();
  }

  private clear() {
    this.timeline = null;
    this.trackUri = null;
    this.pausedAt = null;
    this.restoreCues(this.entities);
    this.emitUpdate();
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
    const { beats } = this.timeline!;
    const nrBeatsBefore = this.timeline!.countBeats(cue.timestamp);
    const getTime = ({ position }: SequenceBeat) => new Date(this.startTime + position);
    const lastBeat = beats[nrBeatsBefore - 1];
    effect.startAt(
      new Date(this.startTime + cue.timestamp),
      lastBeat && { time: getTime(lastBeat), lengthMs: lastBeat.lengthMs },
    );
    // Catch up with the beats since the start of the cue, so the effect looks the same after a seek
    beats
      .slice(nrBeatsBefore, this.nrBeats)
      .forEach((b) => effect.beat(EffectSequenceHandler.toBeatEvent(b), getTime(b)));
    effects.set(group, effect);
    this.activeCues.set(lane, cue);
  }
}
