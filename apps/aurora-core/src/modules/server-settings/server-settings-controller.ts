import { Controller, FormField, TsoaResponse, UploadedFile } from '@tsoa/runtime';
import { injectable } from 'inversify';
import { Body, Delete, Get, Post, Request, Res, Route, Security, Tags } from 'tsoa';
import { Request as ExpressRequest } from 'express';
import logger from '../../logger';
import { SecurityGroup, SecurityNames } from '../../helpers/security';
import ServerSettingsStore from './server-settings-store';
import { ISettings } from './server-setting';
import FeatureFlagManager from './feature-flag-manager';
import { securityGroups } from '../../helpers/security-groups';
import { DiskStorage } from '../files/storage';
import { IFile } from '../files/entities';

type SetServerSettingRequest = {
  key: string;
  value: any;
};

interface ServerSettingResponse {
  key: keyof ISettings;
  value: any;
}

@Tags('ServerSettings')
@injectable()
@Route('settings')
export class ServerSettingsController extends Controller {
  constructor(
    private readonly featureFlagManager: FeatureFlagManager,
    private readonly serverSettingsStore: ServerSettingsStore,
  ) {
    super();
  }

  /**
   * Get all server settings. NOTE: this can include secrets
   * like private keys!
   */
  @Security(SecurityNames.LOCAL, securityGroups.serverSettings.privileged)
  @Get('')
  public async getSettings() {
    return this.serverSettingsStore.getSettings();
  }

  /**
   * Change the value of a server setting
   * @param request
   * @param validationErrorResponse
   */
  @Security(SecurityNames.LOCAL, securityGroups.serverSettings.privileged)
  @Post('')
  public async setSetting(
    @Request() req: ExpressRequest,
    @Body() request: SetServerSettingRequest,
    @Res() validationErrorResponse: TsoaResponse<400, string>,
  ): Promise<ServerSettingResponse> {
    if (!this.serverSettingsStore.hasSetting(request.key)) {
      return validationErrorResponse(400, `Setting with key "${request.key}" not found.`);
    }

    const key = request.key as keyof ISettings;
    const currentValue = this.serverSettingsStore.getSetting(key);
    const currentType = typeof currentValue;
    const newType = typeof request.value;
    if (typeof currentValue !== typeof request.value) {
      return validationErrorResponse(
        400,
        `Setting with key "${request.key}" does not have the correct value type. Expected "${currentType}", but received "${newType}".`,
      );
    }

    await this.serverSettingsStore.setSetting(key, request.value);
    const newValue = this.serverSettingsStore.getSetting(key);
    logger.audit(req.user, `Updated server setting key "${key}" with value "${newValue}"`);
    return { key, value: newValue };
  }

  /**
   * Upload a file for a server setting
   */
  @Security(SecurityNames.LOCAL, securityGroups.serverSettings.privileged)
  @Post('file')
  public async setSettingFile(
    @Request() req: ExpressRequest,
    @UploadedFile() file: Express.Multer.File,
    @FormField() key: keyof ISettings,
  ): Promise<ServerSettingResponse> {
    const storage = this.serverSettingsStore.getFileStorage();

    const currentValue = this.serverSettingsStore.getSetting(key);
    if (currentValue !== '') {
      const existingFile = currentValue as IFile;
      await storage.deleteFile(existingFile);
    }

    const value = await storage.saveFile(file.originalname, file.buffer);
    await this.serverSettingsStore.setSetting(key, value);

    logger.audit(req.user, `Updated server setting key "${key}" with file "${file.originalname}"`);
    return { key, value };
  }

  /**
   * Clear a file from the server settings
   * @param request
   * @param notFoundErrorResponse
   */
  @Security(SecurityNames.LOCAL, securityGroups.serverSettings.privileged)
  @Delete('file')
  public async clearSettingsFile(
    @Request() req: ExpressRequest,
    @Body() request: { key: string },
    @Res() notFoundErrorResponse: TsoaResponse<404, string>,
  ): Promise<ServerSettingResponse> {
    const storage = this.serverSettingsStore.getFileStorage();

    const key = request.key as keyof ISettings;
    const currentValue = this.serverSettingsStore.getSetting(key);
    if (currentValue == undefined) {
      return notFoundErrorResponse(404, 'Setting not found');
    }
    if (currentValue !== '') {
      const existingFile = currentValue as IFile;
      await storage.deleteFile(existingFile);
    }

    await this.serverSettingsStore.setSetting(key, '');

    logger.audit(req.user, `Cleared server setting key "${key}"`);
    return { key, value: '' };
  }

  /**
   * Get a list of all feature flags and whether they are enabled/disabled.
   */
  @Security(SecurityNames.LOCAL, securityGroups.serverSettings.base)
  @Get('feature-flags')
  public getFeatureFlags() {
    return this.featureFlagManager.getFeatureFlags();
  }
}
