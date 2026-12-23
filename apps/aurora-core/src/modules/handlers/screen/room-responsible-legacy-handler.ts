import BaseScreenHandler from '../../root/base-screen-handler';
import { FeatureEnabled } from '../../server-settings';

@FeatureEnabled('RoomResponsibleLegacyScreenURL')
export default class RoomResponsibleLegacyHandler extends BaseScreenHandler {}
