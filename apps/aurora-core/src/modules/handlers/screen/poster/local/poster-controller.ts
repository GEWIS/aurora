import { Controller, Patch, TsoaResponse, UploadedFile } from '@tsoa/runtime';
import { Body, Delete, Get, Post, Put, Request, Res, Route, Security, Tags } from 'tsoa';
import { Request as ExpressRequest } from 'express';
import { SecurityNames } from '../../../../../helpers/security';
import { securityGroups } from '../../../../../helpers/security-groups';
import { HttpStatusCode } from 'axios';
import logger from '../../../../../logger';
import PosterService, {
  CreatePosterRequest,
  PosterResponse,
  UpdatePosterRequest,
} from './poster-service';
import { PosterType } from './poster';
import { fromBuffer } from 'file-type';
import { FeatureEnabled } from '../../../../server-settings';

@Route('handler/screen/poster')
@Tags('Handlers')
@FeatureEnabled('Poster')
export class PosterController extends Controller {
  private service = new PosterService();

  /**
   * Get all posters from the database.
   */
  @Security(SecurityNames.LOCAL, securityGroups.poster.base)
  @Get('items')
  public async getAllPosters(): Promise<PosterResponse[]> {
    const posters = await this.service.getAllPosters();
    return posters.map((poster) => this.service.toResponse(poster));
  }

  /**
   * Gets a single poster from the database.
   * @param id The id of the poster to get.
   */
  @Security(SecurityNames.LOCAL, securityGroups.poster.base)
  @Get('items/{id}')
  public async getPoster(id: number): Promise<PosterResponse> {
    const poster = await this.service.getSinglePoster(id);
    return this.service.toResponse(poster);
  }

  /**
   * Creates a new poster of the given type.
   * @param body Body specifying the poster to be created.
   * @param invalidPosterTypeResponse
   */
  @Security(SecurityNames.LOCAL, securityGroups.poster.privileged)
  @Post('items')
  public async createPoster(
    @Request() req: ExpressRequest,
    @Body() body: CreatePosterRequest,
    @Res()
    invalidPosterTypeResponse: TsoaResponse<HttpStatusCode.BadRequest, 'Unknown Poster Type'>,
  ): Promise<PosterResponse> {
    const validTypes = [PosterType.IMAGE, PosterType.VIDEO, PosterType.EXTERNAL, PosterType.PHOTO];
    if (!validTypes.includes(body.type)) {
      return invalidPosterTypeResponse(HttpStatusCode.BadRequest, 'Unknown Poster Type');
    }
    const poster = await this.service.createPoster(body);
    var createdFields = Object.keys(body)
      .map((key) => `${key}: ${body[key as keyof CreatePosterRequest]}`)
      .join(', ');
    logger.audit(req.user, `Created poster id ${poster.id} with fields: ${createdFields}`);
    return this.service.toResponse(poster);
  }

  /**
   * Attaches uploaded file to existing media poster.
   * @param id Id of the poster.
   * @param file File to be attached, has to be an image or video.
   * @param invalidFileTypeResponse
   */
  @Security(SecurityNames.LOCAL, securityGroups.poster.privileged)
  @Put('items/{id}/media')
  public async attachMedia(
    id: number,
    @Request() req: ExpressRequest,
    @UploadedFile() file: Express.Multer.File,
    @Res()
    invalidFileTypeResponse: TsoaResponse<HttpStatusCode.UnsupportedMediaType, string>,
  ): Promise<PosterResponse> {
    const fileType = await fromBuffer(file.buffer);
    if (!fileType || !(fileType.mime.startsWith('image/') || fileType.mime.startsWith('video/'))) {
      return invalidFileTypeResponse(
        HttpStatusCode.UnsupportedMediaType,
        'Invalid file type, expected an image or a video.',
      );
    }

    const poster = await this.service.attachMedia(id, file.originalname, file.buffer);
    logger.audit(req.user, `Attached media file ${file.originalname} to poster id ${poster.id}`);
    return this.service.toResponse(poster);
  }

  /**
   * Removes a file from an existing media poster.
   * @param id Id of the poster.
   * @param fileId Id of the file to be removed.
   */
  @Security(SecurityNames.LOCAL, securityGroups.poster.privileged)
  @Delete('items/{id}/media/{fileId}')
  public async removeMedia(
    id: number,
    fileId: number,
    @Request() req: ExpressRequest,
  ): Promise<PosterResponse> {
    const poster = await this.service.removeMedia(id, fileId);
    logger.audit(req.user, `Removed media file id ${fileId} from poster id ${poster.id}`);
    return this.service.toResponse(poster);
  }

  /**
   * Deletes a specific poster from the database.
   * @param id Indicates the poster to be deleted.
   */
  @Security(SecurityNames.LOCAL, securityGroups.poster.privileged)
  @Delete('items/{id}')
  public async deletePoster(id: number, @Request() req: ExpressRequest): Promise<void> {
    await this.service.deletePoster(id);
    logger.audit(req.user, `Deleted poster id ${id}`);
  }

  /**
   * Updates the updatable fields of a specific poster.
   * @param id The id of the to be updated poster.
   * @param body The new values of the fields to be changed as specified in UpdatePosterParams.
   */
  @Security(SecurityNames.LOCAL, securityGroups.poster.privileged)
  @Patch('items/{id}')
  public async updatePoster(
    id: number,
    @Body() body: UpdatePosterRequest,
    @Request() req: ExpressRequest,
  ): Promise<PosterResponse> {
    const poster = await this.service.updatePoster(id, body);
    var updatedFields = Object.keys(body)
      .map((key) => `${key}: ${body[key as keyof UpdatePosterRequest]}`)
      .join(', ');
    logger.audit(req.user, `Updated poster id ${poster.id} with fields: ${updatedFields}`);
    return this.service.toResponse(poster);
  }
}
