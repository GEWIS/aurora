import { Repository } from 'typeorm';
import { getDataSource } from '../../database';
import AuthService from '../auth/auth-service';
import { Till } from '../root/entities';

export interface TillResponse extends Pick<
  Till,
  'id' | 'createdAt' | 'updatedAt' | 'name' | 'location' | 'socketIds'
> {}

export interface TillCreateRequest {
  /**
   * @minLength 1
   * @maxLength 255
   */
  name: string;
  /**
   * @maxLength 255
   */
  location: string;
}

export interface TillUpdateRequest {
  /**
   * @minLength 1
   * @maxLength 255
   */
  name?: string;
  /**
   * @maxLength 255
   */
  location?: string;
}

export interface OwnTillResponse {
  id: number;
  name: string;
  /**
   * Address of the POS to show. Empty if no valid address is configured.
   */
  posUrl: string;
}

export interface TillReloadRequest {
  /**
   * Whether the till should return to its home POS
   */
  home: boolean;
}

export interface TillReloadResponse {
  /**
   * Whether the till confirmed that it reloads
   */
  delivered: boolean;
}

export default class TillService {
  private repository: Repository<Till>;

  constructor() {
    this.repository = getDataSource().getRepository(Till);
  }

  public static toTillResponse(till: Till): TillResponse {
    return {
      id: till.id,
      createdAt: till.createdAt,
      updatedAt: till.updatedAt,
      name: till.name,
      location: till.location,
      socketIds: till.socketIds,
    };
  }

  public async getAll(): Promise<Till[]> {
    return this.repository.find();
  }

  public async getSingle(id: number): Promise<Till | null> {
    return this.repository.findOne({ where: { id } });
  }

  public async create({ name, location }: TillCreateRequest): Promise<Till> {
    const till = await this.repository.save({ name, location });
    await new AuthService().createApiKey({ till });
    return till;
  }

  public async update(id: number, { name, location }: TillUpdateRequest): Promise<void> {
    // Update instead of save, because saving would bring back a till that is deleted meanwhile
    if (name !== undefined || location !== undefined) {
      await this.repository.update(id, { name, location });
    }
  }

  public async delete(till: Till): Promise<void> {
    await this.repository.delete(till.id);
  }
}
