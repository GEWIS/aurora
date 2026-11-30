import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import BaseEntity from '../../../root/entities/base-entity';
// eslint-disable-next-line import/no-cycle
import LightsScene from './lights-scene';
// eslint-disable-next-line import/no-cycle
import LightsGroup from '../lights-group';

@Entity()
export default class LightsSceneEffect extends BaseEntity {
  @Column()
  public sceneId: number;

  @ManyToOne(() => LightsScene, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sceneId' })
  public scene: LightsScene;

  @Column({ type: 'varchar', nullable: true })
  public effectName: string | null;

  @Column({ type: 'text', nullable: true })
  public effectProps: string | null;

  @Column()
  public groupId: number;

  @ManyToOne(() => LightsGroup, { eager: true })
  @JoinColumn({ name: 'groupId' })
  public group: LightsGroup;

  @Column({ type: 'int', default: 0 })
  public step: number;
}
