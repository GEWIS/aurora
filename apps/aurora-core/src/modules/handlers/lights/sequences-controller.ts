import { Controller, TsoaResponse } from '@tsoa/runtime';
import { injectable } from 'inversify';
import { Body, Delete, Get, Post, Put, Request, Res, Route, Security, Tags } from 'tsoa';
import { Request as ExpressRequest } from 'express';
import SequencesService, {
  BaseSequenceResponse,
  CreateSequenceParams,
  SequenceResponse,
  StartPreviewParams,
  UpdatePreviewParams,
  UpdateSequenceParams,
} from './sequences-service';
import EffectSequenceHandler, { SequencePlayback } from './effect-sequence-handler';
import LightsGroupBorrower from './lights-group-borrower';
import HandlerManager from '../../root/handler-manager';
import { LightsGroup } from '../../lights/entities';
import { LightsSequence } from '../../lights/entities/sequences';
import { SecurityNames } from '../../../helpers/security';
import logger from '../../../logger';
import { securityGroups } from '../../../helpers/security-groups';

interface SequencePlaybackResponse {
  /** Null if nothing is playing */
  playback: SequencePlayback | null;
}

interface StartPreviewResponse extends SequencePlaybackResponse {
  previewId: string;
}

@injectable()
@Route('handler/lights/sequences')
@Tags('Handlers')
export class SequencesController extends Controller {
  constructor(
    private readonly handlerManager: HandlerManager,
    private readonly lightsGroupBorrower: LightsGroupBorrower,
  ) {
    super();
  }

  private getSequenceHandler(): EffectSequenceHandler {
    return this.handlerManager
      .getHandlers(LightsGroup)
      .find((h) => h.constructor.name === EffectSequenceHandler.name) as EffectSequenceHandler;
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
    this.getSequenceHandler().reload(sequence.trackUri);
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
    handler.reload(sequence.trackUri);
    if (updatedSequence.trackUri !== sequence.trackUri) handler.reload(updatedSequence.trackUri);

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

    this.getSequenceHandler().reload(sequence.trackUri);
  }

  /**
   * Get the song or preview that is playing now
   */
  @Security(SecurityNames.LOCAL, securityGroups.sequences.base)
  @Get('playback')
  public getSequencePlayback(): SequencePlaybackResponse {
    return { playback: this.getSequenceHandler().playback };
  }

  /**
   * Play cues on the lights without saving them. The lights groups go back to what they were doing
   * when the preview ends. A preview that was already playing is stopped.
   */
  @Security(SecurityNames.LOCAL, securityGroups.sequences.privileged)
  @Post('preview')
  public async startPreview(
    @Request() req: ExpressRequest,
    @Body() params: StartPreviewParams,
    @Res() invalidPreviewResponse: TsoaResponse<400, { reason: string }>,
  ): Promise<StartPreviewResponse> {
    const { trackUri, positionMs } = params;
    logger.audit(req.user, `Start a preview of a lights sequence (${trackUri}).`);

    const service = new SequencesService();
    const groups = await service.getLightsGroups(params.cues);
    const reason = service.validateTimeline(params, groups);
    if (reason) return invalidPreviewResponse(400, { reason });

    const cues = service.createCues(params.cues);
    const handler = this.getSequenceHandler();
    if (
      handler.getTrackStart(trackUri) === undefined &&
      !cues.some((c) => c.timestamp + c.duration > positionMs)
    ) {
      return invalidPreviewResponse(400, { reason: 'There are no cues after this position.' });
    }

    handler.stopPreview();
    this.lightsGroupBorrower.borrow('preview', groups);
    const previewId = handler.startPreview(trackUri, cues, params.tempos, positionMs, () =>
      this.lightsGroupBorrower.returnGroups('preview'),
    );
    return { previewId, playback: handler.playback };
  }

  /**
   * Change the cues and tempos of a preview. Does nothing if that preview has ended.
   */
  @Security(SecurityNames.LOCAL, securityGroups.sequences.privileged)
  @Put('preview/{id}')
  public async updatePreview(
    id: string,
    @Body() params: UpdatePreviewParams,
    @Res() invalidPreviewResponse: TsoaResponse<400, { reason: string }>,
  ): Promise<SequencePlaybackResponse> {
    const service = new SequencesService();
    const groups = await service.getLightsGroups(params.cues);
    const reason = service.validateTimeline(params, groups);
    if (reason) return invalidPreviewResponse(400, { reason });

    const handler = this.getSequenceHandler();
    if (handler.hasPreview(id)) {
      this.lightsGroupBorrower.borrow('preview', groups);
      handler.updatePreview(service.createCues(params.cues), params.tempos);
    }
    return { playback: handler.playback };
  }

  /**
   * Stop a preview. Does nothing if that preview has ended.
   */
  @Security(SecurityNames.LOCAL, securityGroups.sequences.privileged)
  @Delete('preview/{id}')
  public stopPreview(@Request() req: ExpressRequest, id: string): SequencePlaybackResponse {
    logger.audit(req.user, 'Stop the preview of a lights sequence.');
    const handler = this.getSequenceHandler();
    handler.stopPreview(id);
    return { playback: handler.playback };
  }
}
