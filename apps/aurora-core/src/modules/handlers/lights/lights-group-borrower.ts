import EffectSequenceHandler from './effect-sequence-handler';
import SetEffectsHandler, { GroupEffects } from './set-effects-handler';
import logger from '../../../logger';
import { LightsGroup } from '../../lights/entities';
import ModeManager from '../../modes/mode-manager';
import HandlerManager from '../../root/handler-manager';

type Borrower = 'preview' | 'song';

interface Loan {
  group: LightsGroup;
  from: string;
  /** The group goes back when nobody uses it anymore */
  borrowers: Set<Borrower>;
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
  private joinedIds: Record<Borrower, Set<number>> = { preview: new Set(), song: new Set() };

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
   * @param borrower
   * @param groups
   */
  public borrow(borrower: Borrower, groups: LightsGroup[]): void {
    const held = this.getHeldGroups();
    const joinedIds = this.joinedIds[borrower];
    groups.forEach((dbGroup) => {
      if (joinedIds.has(dbGroup.id) || this.modeManager.usesLightsGroup(dbGroup.id)) return;
      joinedIds.add(dbGroup.id);

      // Effects belong to the object that the handler already has
      const group = held.find((g) => g.id === dbGroup.id) ?? dbGroup;
      const from = this.handlerManager.getHandler(group) ?? '';
      if (from === EffectSequenceHandler.name) {
        this.loans.find((l) => l.group === group)?.borrowers.add(borrower);
        return;
      }

      const effects =
        from === SetEffectsHandler.name
          ? this.getSetEffectsHandler()?.getEffects(group)
          : undefined;
      this.loans.push({ group, from, effects, borrowers: new Set([borrower]) });
      this.handlerManager.registerHandler(group, EffectSequenceHandler.name);

      // After a restart nobody remembers the loan, so keep the original handler in the database
      group.currentHandler = from;
      group.save().catch((e) => logger.error(e));
    });
  }

  /**
   * Give groups back to what they were doing before
   * @param borrower
   * @param isKept Whether this borrower keeps the group with the given ID
   */
  public returnGroups(borrower: Borrower, isKept: (id: number) => boolean = () => false): void {
    this.joinedIds[borrower] = new Set([...this.joinedIds[borrower]].filter(isKept));
    this.loans.forEach(({ group, borrowers }) => {
      if (!isKept(group.id)) borrowers.delete(borrower);
    });
    const returned = this.loans.filter((l) => l.borrowers.size === 0);
    this.loans = this.loans.filter((l) => l.borrowers.size > 0);

    const held = this.getHeldGroups();
    returned.forEach(({ group, from, effects }) => {
      // Someone chose a handler in the meantime, which always registers another object
      if (!held.includes(group)) return;
      this.handlerManager.registerHandler(group, from);
      if (effects) this.getSetEffectsHandler()?.restoreEffects(group, effects);
    });
  }
}
