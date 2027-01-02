import { registerSettingsDefaults } from '../../server-settings/server-setting';

export interface EffectSequenceSettings {
  /**
   * Whether a song with an enabled sequence automatically takes over the lights groups
   * of that sequence. They go back to what they were doing afterwards.
   */
  'EffectSequences.AutoTrigger': boolean;
}

declare module '../../server-settings/server-setting' {
  interface ISettings extends EffectSequenceSettings {}
}

export const EffectSequenceSettingsDefaults: EffectSequenceSettings = {
  'EffectSequences.AutoTrigger': false,
};

registerSettingsDefaults(EffectSequenceSettingsDefaults);
