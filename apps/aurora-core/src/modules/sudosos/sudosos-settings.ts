import { registerSettingsDefaults } from '../server-settings/server-setting';

export interface SudoSOSSettings {
  SudoSOS: boolean;
  /**
   * @isInt
   */
  'SudoSOS.BorrelmodePOSID': number;
  /**
   * @isInt
   */
  'SudoSOS.BACGroupID': number;
  /**
   * Whether Aurora manages the SudoSOS tills
   */
  'SudoSOS.Tills': boolean;
  /**
   * Address of the SudoSOS point of sale that tills show
   */
  'SudoSOS.TillURL': string;
}

declare module '../server-settings/server-setting' {
  interface ISettings extends SudoSOSSettings {}
}

export const SudoSOSSettingsDefault: SudoSOSSettings = {
  SudoSOS: true,
  'SudoSOS.BorrelmodePOSID': -1,
  'SudoSOS.BACGroupID': -1,
  'SudoSOS.Tills': false,
  'SudoSOS.TillURL': '',
};

registerSettingsDefaults(SudoSOSSettingsDefault);
