import BaseMode from './base-mode';
import { MusicEmitter } from '../events';
import { BackofficeSyncEmitter } from '../events/backoffice-sync-emitter';
import EmitterStore from '../events/emitter-store';

export default class ModeManager {
  private static instance: ModeManager;

  private _emitterStore: EmitterStore;

  private modes: Map<typeof BaseMode, BaseMode<any, any, any> | undefined> = new Map();

  private initialized = false;

  private beforeEnableListeners: (() => void)[] = [];

  private nrStartingModes = 0;

  public static getInstance() {
    if (!this.instance) {
      this.instance = new ModeManager();
    }
    return this.instance;
  }

  public init(emitterStore: EmitterStore) {
    if (this.initialized) throw new Error('ModeManager already initialized');
    this._emitterStore = emitterStore;
    this.initialized = true;
  }

  /**
   * Register a callback that is called before a mode takes its entities
   * @param listener
   */
  public onBeforeEnable(listener: () => void) {
    this.beforeEnableListeners.push(listener);
  }

  public async enableMode<T extends BaseMode<any, any, any>>(
    modeClass: typeof BaseMode<any, any, any>,
    name: string,
    createMode: () => T | Promise<T>,
  ): Promise<T> {
    // If an instance of this mode already exist, destroy it before creating a new one
    if (this.modes.has(modeClass)) this.disableMode(modeClass);
    this.beforeEnableListeners.forEach((listener) => listener());

    this.nrStartingModes += 1;
    try {
      const mode = await createMode();
      this.modes.set(modeClass, mode);
      this._emitterStore.backofficeSyncEmitter.emit(`mode_${name}_update`);
      return mode;
    } finally {
      this.nrStartingModes -= 1;
    }
  }

  public getMode(modeClass: typeof BaseMode<any, any, any>) {
    return this.modes.get(modeClass);
  }

  /**
   * Whether a mode is active or starting
   */
  public hasMode(): boolean {
    return this.nrStartingModes > 0 || this.modes.size > 0;
  }

  /**
   * Whether a mode uses the given lights group. While a mode starts, it can be any group
   * @param id
   */
  public usesLightsGroup(id: number): boolean {
    if (this.nrStartingModes > 0) return true;
    return [...this.modes.values()].some((mode) => mode?.lights.some((g) => g.id === id));
  }

  public disableMode(modeClass: typeof BaseMode<any, any, any>, name?: string) {
    const instance = this.modes.get(modeClass);
    if (instance) instance.destroy();
    if (name) this._emitterStore.backofficeSyncEmitter.emit(`mode_${name}_update`);
    return this.modes.delete(modeClass);
  }

  public get musicEmitter() {
    return this._emitterStore.musicEmitter;
  }

  public get backofficeSyncEmitter() {
    return this._emitterStore.backofficeSyncEmitter;
  }

  /**
   * Stops all modes
   */
  public reset() {
    this.modes.forEach((mode, modeClass) => {
      mode?.destroy();
      this.modes.delete(modeClass);
    });
  }
}
