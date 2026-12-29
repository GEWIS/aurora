import { Controller, TsoaResponse } from '@tsoa/runtime';
import { injectable } from 'inversify';
import { Body, Delete, Get, Post, Put, Request, Res, Route, Security, Tags } from 'tsoa';
import { Request as ExpressRequest } from 'express';
import SequencesService, {
  BaseSequenceResponse,
  CreateSequenceParams,
  SequenceResponse,
  UpdateSequenceParams,
} from './sequences-service';
import EffectSequenceHandler from './effect-sequence-handler';
import HandlerManager from '../../root/handler-manager';
import { LightsGroup } from '../../lights/entities';
import { LightsSequence } from '../../lights/entities/sequences';
import { SecurityNames } from '../../../helpers/security';
import logger from '../../../logger';
import { securityGroups } from '../../../helpers/security-groups';

@injectable()
@Route('handler/lights/sequences')
@Tags('Handlers')
export class SequencesController extends Controller {
  constructor(private readonly handlerManager: HandlerManager) {
    super();
  }

  private getSequenceHandler(): EffectSequenceHandler | undefined {
    return this.handlerManager
      .getHandlers(LightsGroup)
      .find((h) => h.constructor.name === EffectSequenceHandler.name) as
      EffectSequenceHandler | undefined;
  }

  @Security(SecurityNames.LOCAL, securityGroups.sequences.base)
  @Get('sequence')
  public async getAllSequences(): Promise<BaseSequenceResponse[]> {
    const sequences = await new SequencesService().getSequences();
    return sequences.map((s) => SequencesService.toBaseSequenceResponse(s));
  }

  @Security(SecurityNames.LOCAL, securityGroups.sequences.base)
  @Get('sequence/{id}')
  public async getSingleSequence(id: number): Promise<SequenceResponse | undefined> {
    const sequence = await new SequencesService().getSingleSequence(id);
    if (!sequence) {
      this.setStatus(404);
      return undefined;
    }
    return SequencesService.toSequenceResponse(sequence);
  }

  @Security(SecurityNames.LOCAL, securityGroups.sequences.privileged)
  @Post('sequence')
  public async createSequence(
    @Request() req: ExpressRequest,
    @Body() params: CreateSequenceParams,
    @Res() invalidSequenceResponse: TsoaResponse<400, { reason: string }>,
  ): Promise<SequenceResponse> {
    logger.audit(req.user, `Create a new lights sequence "${params.title}".`);

    const service = new SequencesService();

    const reason = await service.validateSequence(params);
    if (reason) return invalidSequenceResponse(400, { reason });

    let sequence: LightsSequence;
    try {
      sequence = await service.createSequence(params);
    } catch (e) {
      // Another request can save the same song after the validation
      const conflict = await service.validateSequence(params);
      if (conflict) return invalidSequenceResponse(400, { reason: conflict });
      throw e;
    }
    this.getSequenceHandler()?.reload(sequence.trackUri);
    return SequencesService.toSequenceResponse(sequence);
  }

  /**
   * If the sequence is currently playing, it continues with the new cues.
   */
  @Security(SecurityNames.LOCAL, securityGroups.sequences.privileged)
  @Put('sequence/{id}')
  public async updateSequence(
    @Request() req: ExpressRequest,
    id: number,
    @Body() params: UpdateSequenceParams,
    @Res() invalidSequenceResponse: TsoaResponse<400, { reason: string }>,
  ): Promise<SequenceResponse | undefined> {
    const service = new SequencesService();
    const sequence = await service.getSingleSequence(id);
    if (!sequence) {
      this.setStatus(404);
      return undefined;
    }

    logger.audit(req.user, `Update lights sequence "${sequence.title}" (id: ${id}).`);

    const reason = await service.validateSequence(params, id);
    if (reason) return invalidSequenceResponse(400, { reason });

    let updatedSequence: LightsSequence;
    try {
      updatedSequence = await service.updateSequence(id, params);
    } catch (e) {
      const conflict = await service.validateSequence(params, id);
      if (conflict) return invalidSequenceResponse(400, { reason: conflict });
      throw e;
    }

    const handler = this.getSequenceHandler();
    handler?.reload(sequence.trackUri);
    if (updatedSequence.trackUri !== sequence.trackUri) handler?.reload(updatedSequence.trackUri);

    return SequencesService.toSequenceResponse(updatedSequence);
  }

  @Security(SecurityNames.LOCAL, securityGroups.sequences.privileged)
  @Delete('sequence/{id}')
  public async deleteSequence(@Request() req: ExpressRequest, id: number) {
    const service = new SequencesService();
    const sequence = await service.getSingleSequence(id);

    logger.audit(req.user, `Delete lights sequence "${sequence?.title}" (id: ${id}).`);

    if (!sequence) {
      this.setStatus(404);
      return;
    }
    await service.deleteSequence(id);

    this.getSequenceHandler()?.reload(sequence.trackUri);
  }
}
