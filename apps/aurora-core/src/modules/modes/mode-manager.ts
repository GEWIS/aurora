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
   * Register a callback that is called before a mode takes its entities, and once more before it is active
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

    const mode = await createMode();
    // While the mode was created, it was not known yet which lights it uses
    this.beforeEnableListeners.forEach((listener) => listener());

    this.modes.set(modeClass, mode);
    this._emitterStore.backofficeSyncEmitter.emit(`mode_${name}_update`);
    return mode;
  }

  public getMode(modeClass: typeof BaseMode<any, any, any>) {
    return this.modes.get(modeClass);
  }

  public usesLightsGroup(id: number): boolean {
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
