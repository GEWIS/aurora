import { Repository } from 'typeorm';
import crypto from 'crypto';
import { ApiKey } from './entities';
import { IntegrationUser } from './integration/entities';
import { getDataSource } from '../../database';
import { Audio, LightsController, Screen, Till } from '../root/entities';

export interface OidcConfig {
  authorization_endpoint: string;
  token_endpoint: string;
}

export interface GenerateApiKeyParams {
  audio?: Audio | null;
  screen?: Screen | null;
  till?: Till | null;
  lightsController?: LightsController | null;
  integrationUser?: IntegrationUser | null;
}

export interface IntegrationUserCreateParams extends Pick<IntegrationUser, 'name'> {}

export default class AuthService {
  private apiKeyRepository: Repository<ApiKey>;

  constructor() {
    this.apiKeyRepository = getDataSource().getRepository(ApiKey);
  }

  private generateKey(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  public async createApiKey({
    audio,
    screen,
    till,
    lightsController,
    integrationUser,
  }: GenerateApiKeyParams) {
    return this.apiKeyRepository.save({
      key: this.generateKey(),
      audio,
      screen,
      till,
      lightsController,
      integrationUser,
    });
  }

  public async getAudioApiKey(audio: Audio) {
    return this.apiKeyRepository.findOne({ where: { audio: { id: audio.id } } });
  }

  public async getScreenApiKey(screen: Screen) {
    return this.apiKeyRepository.findOne({ where: { screen: { id: screen.id } } });
  }

  public async getTillApiKey(till: Till) {
    return this.apiKeyRepository.findOne({ where: { till: { id: till.id } } });
  }

  public async getLightsControllerApiKey(lightsController: LightsController) {
    return this.apiKeyRepository.findOne({
      where: { lightsController: { id: lightsController.id } },
    });
  }

  public async getIntegrationUserApiKey(integrationUser: IntegrationUser) {
    return this.apiKeyRepository.findOne({
      where: { integrationUser: { id: integrationUser.id } },
    });
  }

  public async getOIDCConfig(): Promise<OidcConfig> {
    const oidcConfigRes = await fetch(process.env.OIDC_CONFIG!);
    return oidcConfigRes.json();
  }
}
