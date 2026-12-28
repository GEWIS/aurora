import { Column, Entity } from 'typeorm';
import SubscribeEntity from './subscribe-entity';

/**
 * A SudoSOS till, i.e. a machine that shows the SudoSOS point of sale
 */
@Entity()
export default class Till extends SubscribeEntity {
  @Column({ default: '' })
  public location: string;
}
