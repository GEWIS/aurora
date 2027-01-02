import { EntityManager, In, Not, Repository } from 'typeorm';
import { getDataSource } from '../../../database';
import { LightsEffectsColorCreateParams } from '../../lights/effects/color';
import { LightsEffectsMovementCreateParams } from '../../lights/effects/movement';
import { LightsGroup } from '../../lights/entities';
import { LightsSequence, LightsSequenceCue } from '../../lights/entities/sequences';
import { SequenceTempo } from '../../lights/entities/sequences/lights-sequence';
import { getLaneKind } from './effect-sequence-timeline';

export interface SequenceCueParams {
  lightsGroupId: number;
  /**
   * Position in the song at which the effect starts (in ms)
   * @isInt
   * @minimum 0
   */
  timestamp: number;
  /**
   * How long the effect stays active (in ms)
   * @isInt
   * @minimum 1
   */
  duration: number;
  effect: LightsEffectsColorCreateParams | LightsEffectsMovementCreateParams;
}

export interface CreateSequenceParams {
  /**
   * @pattern ^spotify:track:[A-Za-z0-9]+$
   * @maxLength 255
   */
  trackUri: string;
  /**
   * @minLength 1
   * @maxLength 255
   */
  title: string;
  /**
   * @maxLength 255
   */
  artist: string;
  /**
   * @maxLength 255
   */
  coverUrl?: string | null;
  /**
   * @isInt
   * @minimum 1
   * @maximum 2147483647
   */
  durationMs: number;
  enabled: boolean;
  /**
   * @maxItems 500
   */
  tempos: SequenceTempo[];
  /**
   * @maxItems 5000
   */
  cues: SequenceCueParams[];
}

export type UpdateSequenceParams = CreateSequenceParams;

export interface UpdatePreviewParams {
  /**
   * @isInt
   * @minimum 1
   * @maximum 2147483647
   */
  durationMs: number;
  /**
   * @maxItems 500
   */
  tempos: SequenceTempo[];
  /**
   * @maxItems 5000
   */
  cues: SequenceCueParams[];
}

export interface StartPreviewParams extends UpdatePreviewParams {
  /**
   * @pattern ^spotify:track:[A-Za-z0-9]+$
   * @maxLength 255
   */
  trackUri: string;
  /**
   * Where to start (in ms). Ignored if the song is playing, because the preview then follows it
   * @isInt
   * @minimum 0
   */
  positionMs: number;
}

export interface BaseSequenceResponse {
  id: number;
  trackUri: string;
  title: string;
  artist: string;
  coverUrl: string | null;
  durationMs: number;
  enabled: boolean;
}

export interface SequenceResponse extends BaseSequenceResponse {
  tempos: SequenceTempo[];
  cues: SequenceCueParams[];
}

export default class SequencesService {
  private repository: Repository<LightsSequence>;

  constructor() {
    this.repository = getDataSource().getRepository(LightsSequence);
  }

  public static toBaseSequenceResponse(sequence: LightsSequence): BaseSequenceResponse {
    const { id, trackUri, title, artist, coverUrl, durationMs, enabled } = sequence;
    return { id, trackUri, title, artist, coverUrl, durationMs, enabled };
  }

  public static toSequenceResponse(sequence: LightsSequence): SequenceResponse {
    return {
      ...SequencesService.toBaseSequenceResponse(sequence),
      tempos: sequence.tempos ?? [],
      cues: sequence.cues.map((c) => ({
        lightsGroupId: c.groupId,
        timestamp: c.timestamp,
        duration: c.duration,
        effect: {
          type: c.effectName,
          props: JSON.parse(c.effectProps),
        } as SequenceCueParams['effect'],
      })),
    };
  }

  public async validateSequence(params: CreateSequenceParams, id?: number): Promise<string | null> {
    const existing = await this.repository.findOneBy({
      trackUri: params.trackUri,
      ...(id !== undefined && { id: Not(id) }),
    });
    if (existing) return 'This song already has a sequence.';

    return this.validateTimeline(params, await this.getLightsGroups(params.cues));
  }

  /**
   * Get the lights groups that are used by the given cues
   */
  public async getLightsGroups(cues: SequenceCueParams[]): Promise<LightsGroup[]> {
    return getDataSource()
      .getRepository(LightsGroup)
      .findBy({ id: In([...new Set(cues.map((c) => c.lightsGroupId))]) });
  }

  public validateTimeline(
    { durationMs, tempos, cues }: UpdatePreviewParams,
    groups: LightsGroup[],
  ): string | null {
    const tempoAfterEnd = tempos.find((t) => t.timestamp >= durationMs);
    if (tempoAfterEnd) return `The tempo at ${tempoAfterEnd.timestamp} ms starts after the song.`;
    if (new Set(tempos.map((t) => t.timestamp)).size < tempos.length) {
      return 'Two tempos start at the same time.';
    }

    const groupsById = new Map(groups.map((g) => [g.id, g]));

    const lastCues = new Map<string, SequenceCueParams>();
    for (const cue of [...cues].sort((a, b) => a.timestamp - b.timestamp)) {
      const { lightsGroupId, timestamp, duration } = cue;
      const { type } = cue.effect;

      const group = groupsById.get(lightsGroupId);
      if (!group) return `Lights group ${lightsGroupId} does not exist.`;

      if (timestamp + duration > durationMs) {
        return `The ${type} cue at ${timestamp} ms ends after the song.`;
      }

      const kind = getLaneKind(type);
      const nrMovingHeads = group.movingHeadRgbs.length + group.movingHeadWheels.length;
      if (kind === 'movement' && nrMovingHeads === 0) {
        return `Lights group ${lightsGroupId} has no moving heads.`;
      }

      const lane = `${lightsGroupId}:${kind}`;
      const previous = lastCues.get(lane);
      if (previous && previous.timestamp + previous.duration > timestamp) {
        return `The ${previous.effect.type} and ${type} cues of lights group ${lightsGroupId} overlap at ${timestamp} ms.`;
      }
      lastCues.set(lane, cue);
    }

    return null;
  }

  public async getSequences(): Promise<LightsSequence[]> {
    return this.repository.find({ order: { title: 'ASC' } });
  }

  public async getSingleSequence(id: number): Promise<LightsSequence | null> {
    return this.repository.findOne({
      where: { id },
      relations: { cues: true },
      order: { cues: { timestamp: 'ASC' } },
    });
  }

  public async createSequence(params: CreateSequenceParams): Promise<LightsSequence> {
    const { cues, coverUrl = null, ...rest } = params;
    const id = await getDataSource().transaction(async (manager) => {
      const sequence = await manager.getRepository(LightsSequence).save({ ...rest, coverUrl });
      await SequencesService.saveCues(manager, sequence.id, cues);
      return sequence.id;
    });

    const dbSequence = await this.getSingleSequence(id);
    if (!dbSequence) throw new Error('Newly created sequence does not exist in the database');
    return dbSequence;
  }

  public async updateSequence(id: number, params: UpdateSequenceParams): Promise<LightsSequence> {
    const { cues, coverUrl = null, ...rest } = params;
    await getDataSource().transaction(async (manager) => {
      await manager.getRepository(LightsSequence).update(id, { ...rest, coverUrl });
      await manager.getRepository(LightsSequenceCue).delete({ sequenceId: id });
      await SequencesService.saveCues(manager, id, cues);
    });

    const dbSequence = await this.getSingleSequence(id);
    if (!dbSequence) throw new Error('Updated sequence does not exist in the database');
    return dbSequence;
  }

  public async deleteSequence(id: number): Promise<void> {
    await this.repository.delete(id);
  }

  /**
   * Get cues as they would be in the database, without saving them
   */
  public createCues(cues: SequenceCueParams[]): LightsSequenceCue[] {
    return getDataSource()
      .getRepository(LightsSequenceCue)
      .create(cues.map((c) => SequencesService.toCue(c)));
  }

  private static toCue(params: SequenceCueParams) {
    return {
      groupId: params.lightsGroupId,
      timestamp: params.timestamp,
      duration: params.duration,
      effectName: params.effect.type,
      effectProps: JSON.stringify(params.effect.props),
    };
  }

  private static async saveCues(
    manager: EntityManager,
    sequenceId: number,
    cues: SequenceCueParams[],
  ): Promise<void> {
    await manager
      .getRepository(LightsSequenceCue)
      .save(cues.map((c) => ({ sequenceId, ...SequencesService.toCue(c) })));
  }
}
