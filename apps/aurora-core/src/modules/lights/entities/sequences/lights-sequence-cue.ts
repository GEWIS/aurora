import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import BaseEntity from '../../../root/entities/base-entity';
// eslint-disable-next-line import/no-cycle -- cross reference
import LightsSequence from './lights-sequence';
// eslint-disable-next-line import/no-cycle -- cross reference
import LightsGroup from '../lights-group';

/**
 * One effect on one lights group, during a part of the song
 */
@Entity()
export default class LightsSequenceCue extends BaseEntity {
  @Column()
  public sequenceId: number;

  @ManyToOne(() => LightsSequence, (sequence) => sequence.cues, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sequenceId' })
  public sequence: LightsSequence;

  @Column()
  public groupId: number;

  @ManyToOne(() => LightsGroup, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'groupId' })
  public group: LightsGroup;

  /**
   * Timestamp within the song at which this effect should become active (in ms)
   */
  @Column()
  public timestamp: number;

  /**
   * Number of ms this effect should stay active
   */
  @Column()
  public duration: number;

  /**
   * Constructor class name of the effect
   */
  @Column()
  public effectName: string;

  /**
   * Props of the given effect
   */
  @Column({ type: 'text' })
  public effectProps: string;
}
