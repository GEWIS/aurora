import { Column, Entity, OneToMany } from 'typeorm';
import BaseEntity from '../../../root/entities/base-entity';
import { jsonTransformer } from '../../../../helpers/transformers';
// eslint-disable-next-line import/no-cycle -- cross reference
import LightsSceneEffect from './lights-scene-effect';

export enum LightsSceneCycleTrigger {
  TIME = 'time',
  BEATS = 'beats',
}

@Entity()
export default class LightsScene extends BaseEntity {
  @Column()
  public name: string;

  @OneToMany(() => LightsSceneEffect, (e) => e.scene, { eager: true })
  public effects: LightsSceneEffect[];

  @Column()
  public favorite: boolean;

  @Column({ type: 'varchar', default: LightsSceneCycleTrigger.TIME })
  public cycleTrigger: LightsSceneCycleTrigger;
  
  @Column({ type: 'varchar', default: '[30]', transformer: jsonTransformer<number[]>() })
  public stepLengths: number[];
}
