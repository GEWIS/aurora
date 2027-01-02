import { Column, Entity, OneToMany } from 'typeorm';
import BaseEntity from '../../../root/entities/base-entity';
import { jsonTransformer } from '../../../../helpers/transformers';
// eslint-disable-next-line import/no-cycle -- cross reference
import LightsSequenceCue from './lights-sequence-cue';

/**
 * Tempo of a part of the song, which lasts until the next tempo
 */
export interface SequenceTempo {
  /**
   * Position in the song of the first beat with this tempo (in ms)
   * @isInt
   * @minimum 0
   */
  timestamp: number;
  /**
   * @minimum 20
   * @maximum 400
   */
  bpm: number;
}

/**
 * Light show for a single Spotify track
 */
@Entity()
export default class LightsSequence extends BaseEntity {
  /**
   * Spotify Track URI (spotify:track:<id>)
   */
  @Column({ unique: true })
  public trackUri: string;

  @Column()
  public title: string;

  @Column()
  public artist: string;

  @Column({ type: 'varchar', nullable: true })
  public coverUrl: string | null;

  @Column()
  public durationMs: number;

  /**
   * Whether the sequence is played when its track plays
   */
  @Column({ default: true })
  public enabled: boolean;

  /**
   * Without tempos, the sequence uses the beats of the beat generators
   */
  @Column({ type: 'text', nullable: true, transformer: jsonTransformer<SequenceTempo[]>() })
  public tempos: SequenceTempo[] | null;

  @OneToMany(() => LightsSequenceCue, (cue) => cue.sequence)
  public cues: LightsSequenceCue[];
}
