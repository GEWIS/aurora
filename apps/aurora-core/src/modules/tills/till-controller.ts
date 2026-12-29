import { Controller } from '@tsoa/runtime';
import { HttpStatusCode } from 'axios';
import { Request as ExpressRequest } from 'express';
import { injectable } from 'inversify';
import { Body, Delete, Get, Patch, Post, Request, Route, Security, Tags } from 'tsoa';
import { HttpApiException } from '../../helpers/custom-error';
import { SecurityNames } from '../../helpers/security';
import { securityGroups } from '../../helpers/security-groups';
import logger from '../../logger';
import AuthService from '../auth/auth-service';
import { Till } from '../root/entities';
import { FeatureEnabled } from '../server-settings';
import TillManager from './till-manager';
import TillService, {
  OwnTillResponse,
  TillCreateRequest,
  TillReloadRequest,
  TillReloadResponse,
  TillResponse,
  TillUpdateRequest,
} from './till-service';
import { getTillUrl } from './tills-enabled';

@Tags('Tills')
@injectable()
@Route('till')
@FeatureEnabled('SudoSOS')
@FeatureEnabled('SudoSOS.Tills')
export class TillController extends Controller {
  constructor(private readonly tillManager: TillManager) {
    super();
  }

  @Security(SecurityNames.LOCAL, securityGroups.tills.base)
  @Get('')
  public async getTills(): Promise<TillResponse[]> {
    const tills = await new TillService().getAll();
    return tills.map((t) => TillService.toTillResponse(t));
  }

  @Security(SecurityNames.LOCAL, securityGroups.tills.privileged)
  @Post('')
  public async createTill(
    @Request() req: ExpressRequest,
    @Body() body: TillCreateRequest,
  ): Promise<TillResponse> {
    const till = await new TillService().create(body);
    logger.audit(req.user, `Create till "${till.name}" (id: ${till.id}).`);
    return TillService.toTillResponse(till);
  }

  /**
   * Get the details of the till that makes the request
   */
  @Security(SecurityNames.LOCAL, securityGroups.tills.subscriber)
  @Get('me')
  public async getOwnTill(@Request() req: ExpressRequest): Promise<OwnTillResponse> {
    const till = await this.findTill(req.user!.tillId!);
    return { id: till.id, name: till.name, posUrl: getTillUrl() };
  }

  @Security(SecurityNames.LOCAL, securityGroups.tills.privileged)
  @Patch('{id}')
  public async updateTill(
    @Request() req: ExpressRequest,
    id: number,
    @Body() body: TillUpdateRequest,
  ): Promise<TillResponse> {
    await new TillService().update(id, body);
    const till = await this.findTill(id);
    logger.audit(req.user, `Change till "${till.name}" (id: ${id}).`);
    return TillService.toTillResponse(till);
  }

  @Security(SecurityNames.LOCAL, securityGroups.tills.privileged)
  @Delete('{id}')
  public async deleteTill(@Request() req: ExpressRequest, id: number): Promise<void> {
    const till = await this.findTill(id);
    // Delete first: closing the connection makes the core update the till
    await new TillService().delete(till);
    this.tillManager.disconnect(id);
    logger.audit(req.user, `Delete till "${till.name}" (id: ${id}).`);
  }

  @Security(SecurityNames.LOCAL, securityGroups.tills.privileged)
  @Get('{id}/key')
  public async getTillKey(@Request() req: ExpressRequest, id: number): Promise<string> {
    const till = await this.findTill(id);
    logger.audit(req.user, `View the key of till "${till.name}" (id: ${id}).`);

    const authService = new AuthService();
    const key =
      (await authService.getTillApiKey(till)) ?? (await authService.createApiKey({ till }));
    return key.key;
  }

  /**
   * Reload the POS on a till, optionally returning it to its home POS
   */
  @Security(SecurityNames.LOCAL, securityGroups.tills.base)
  @Post('{id}/reload')
  public async reloadTill(
    @Request() req: ExpressRequest,
    id: number,
    @Body() body: TillReloadRequest,
  ): Promise<TillReloadResponse> {
    const till = await this.findTill(id);
    const suffix = body.home ? ' and return to its home POS' : '';
    logger.audit(req.user, `Reload till "${till.name}" (id: ${id})${suffix}.`);
    return { delivered: await this.tillManager.reload(till, body.home) };
  }

  private async findTill(id: number): Promise<Till> {
    const till = await new TillService().getSingle(id);
    if (!till) {
      throw new HttpApiException(HttpStatusCode.NotFound, `Till with ID "${id}" not found.`);
    }
    return till;
  }
}
