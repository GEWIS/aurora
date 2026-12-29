// eslint-disable-next-line import/no-cycle -- TODO fix cyclic dependency
import LightsController from './lights-controller';
import Audio from './audio';
import Screen from './screen';
import Till from './till';

export { default as Audio } from './audio';
export { default as LightsController } from './lights-controller';
export { default as Screen } from './screen';
export { default as Till } from './till';

export const Entities = [Audio, LightsController, Screen, Till];
