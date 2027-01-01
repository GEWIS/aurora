import EffectSequenceHandler from './effect-sequence-handler';
import SetEffectsHandler, { GroupEffects } from './set-effects-handler';
import logger from '../../../logger';
import { LightsGroup } from '../../lights/entities';
import ModeManager from '../../modes/mode-manager';
import HandlerManager from '../../root/handler-manager';

interface Loan {
  group: LightsGroup;
  from: string;
  /** Only for the SetEffectsHandler, because that handler cannot create them again */
  effects?: GroupEffects;
}

/**
 * Temporarily moves lights groups to the EffectSequenceHandler
 */
export default class LightsGroupBorrower {
  private static instance: LightsGroupBorrower;

  private loans: Loan[] = [];

  /** Groups that joined since the last return, also when someone moved them away afterwards */
  private joinedIds: Set<number> = new Set();

  constructor(
    private handlerManager: HandlerManager,
    private modeManager: ModeManager,
  ) {}

  public static getInstance() {
    if (!this.instance) {
      this.instance = new LightsGroupBorrower(
        HandlerManager.getInstance(),
        ModeManager.getInstance(),
      );
    }
    return this.instance;
  }

  private getSetEffectsHandler(): SetEffectsHandler | undefined {
    return this.handlerManager.getHandlers(LightsGroup).find((h) => h instanceof SetEffectsHandler);
  }

  private getHeldGroups(): LightsGroup[] {
    return this.handlerManager.getHandlers(LightsGroup).flatMap((h) => h.entities) as LightsGroup[];
  }

  /**
   * Borrow the given groups, except groups that are used by a mode or that joined before
   * @param groups
   */
  public borrow(groups: LightsGroup[]): void {
    const held = this.getHeldGroups();
    groups.forEach((dbGroup) => {
      if (this.joinedIds.has(dbGroup.id) || this.modeManager.usesLightsGroup(dbGroup.id)) return;
      this.joinedIds.add(dbGroup.id);

      // Effects belong to the object that the handler already has
      const group = held.find((g) => g.id === dbGroup.id) ?? dbGroup;
      const from = this.handlerManager.getHandler(group) ?? '';
      if (from === EffectSequenceHandler.name) return;

      const effects =
        from === SetEffectsHandler.name
          ? this.getSetEffectsHandler()?.getEffects(group)
          : undefined;
      this.loans.push({ group, from, effects });
      this.handlerManager.registerHandler(group, EffectSequenceHandler.name);

      // After a restart nobody remembers the loan, so keep the original handler in the database
      group.currentHandler = from;
      group.save().catch((e) => logger.error(e));
    });
  }

  public returnAll(): void {
    const { loans } = this;
    this.loans = [];
    this.joinedIds.clear();

    const held = this.getHeldGroups();
    loans.forEach(({ group, from, effects }) => {
      // Someone chose a handler in the meantime, which always registers another object
      if (!held.includes(group)) return;
      this.handlerManager.registerHandler(group, from);
      if (effects) this.getSetEffectsHandler()?.restoreEffects(group, effects);
    });
  }
}
