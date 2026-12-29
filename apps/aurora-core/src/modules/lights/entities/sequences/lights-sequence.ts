import { Column, Entity, OneToMany } from 'typeorm';
import BaseEntity from '../../../root/entities/base-entity';
// eslint-disable-next-line import/no-cycle -- cross reference
import LightsSequenceCue from './lights-sequence-cue';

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
  public coverUrl?: string | null;

  @Column()
  public durationMs: number;

  /**
   * Whether the sequence is played when its track plays
   */
  @Column({ default: true })
  public enabled: boolean;

  @OneToMany(() => LightsSequenceCue, (cue) => cue.sequence)
  public cues: LightsSequenceCue[];
}
