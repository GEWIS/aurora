import { In } from 'typeorm';
import EffectSequenceHandler from './effect-sequence-handler';
import LightsGroupBorrower from './lights-group-borrower';
import { getDataSource } from '../../../database';
import logger from '../../../logger';
import { BackofficeSyncEmitter } from '../../events';
import { LightsGroup } from '../../lights/entities';
import ModeManager from '../../modes/mode-manager';
import { FeatureFlagManager, ServerSettingsStore } from '../../server-settings';

const FLAG = 'EffectSequences.AutoTrigger';

/** How long (in ms) the lights stay as they are during a pause, before they go back */
const PAUSE_RETURN_DELAY = 30_000;

/**
 * Lends lights groups to the EffectSequenceHandler while it plays the sequence of a song
 */
export default class SequenceAutoTrigger {
  private trackUri: string | null = null;

  private wantedIds: number[] = [];

  /** Song during which the lights were needed for something else, so it does not take them again */
  private releasedTrackUri: string | null = null;

  private pauseTimeout: NodeJS.Timeout | undefined;

  private pausedTooLong = false;

  constructor(
    private handler: EffectSequenceHandler,
    private borrower: LightsGroupBorrower,
    private modeManager: ModeManager,
    private featureFlagManager: FeatureFlagManager,
    serverSettingsStore: ServerSettingsStore,
    backofficeSyncEmitter: BackofficeSyncEmitter,
  ) {
    featureFlagManager.registerFeatureFlag(FLAG);
    serverSettingsStore.onSettingChange((key) => {
      if (key === FLAG) this.scheduleUpdate();
    });
    backofficeSyncEmitter.on('*', (eventName) => {
      if (eventName === 'lights_sequence_update') this.scheduleUpdate();
    });
  }

  /**
   * Give all lights back until the next song
   */
  public release() {
    this.releasedTrackUri = this.handler.currentTrackUri;
    this.wantedIds = [];
    this.borrower.returnGroups('song');
  }

  /** Wait until the handler is done, because one change can cause several events */
  private scheduleUpdate() {
    setImmediate(() => {
      this.update().catch((e) => logger.error(e));
    });
  }

  private async update() {
    const { song } = this.handler;
    if (song === undefined) return;

    const isNewTrack = song !== null && song.trackUri !== this.trackUri;
    if (isNewTrack) {
      this.trackUri = song.trackUri;
      if (this.releasedTrackUri !== this.trackUri) this.releasedTrackUri = null;
    }
    if (this.modeManager.hasMode()) this.releasedTrackUri = this.trackUri;
    this.updatePause(song?.paused ?? false);

    const isAllowed =
      this.featureFlagManager.flagIsEnabled(FLAG) && !this.releasedTrackUri && !this.pausedTooLong;
    const ids = isAllowed ? (song?.lightsGroupIds ?? []) : [];
    this.wantedIds = ids;
    // A group that someone moved away only joins again at the next song
    const isMoved = (id: number) => !this.handler.entities.some((g) => g.id === id);
    this.borrower.returnGroups('song', (id) =>
      isNewTrack ? ids.includes(id) && !isMoved(id) : ids.includes(id) || isMoved(id),
    );
    // The handler does not show anything on a group that joins during a pause
    if (ids.length === 0 || song?.paused) return;

    const groups = await getDataSource()
      .getRepository(LightsGroup)
      .findBy({ id: In(ids) });
    // Something changed while loading
    if (this.wantedIds !== ids) return;
    this.borrower.borrow('song', groups);
  }

  private updatePause(paused: boolean) {
    if (!paused) {
      clearTimeout(this.pauseTimeout);
      this.pauseTimeout = undefined;
      this.pausedTooLong = false;
    } else if (!this.pauseTimeout) {
      this.pauseTimeout = setTimeout(() => {
        this.pausedTooLong = true;
        this.scheduleUpdate();
      }, PAUSE_RETURN_DELAY);
    }
  }
}
