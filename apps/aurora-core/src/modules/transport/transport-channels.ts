import { AuthUser } from '../auth/auth-user';
import { SecurityGroup } from '../../helpers/security';

export enum TransportChannel {
  BASE = 'base',
  AUDIO = 'audio',
  SCREEN = 'screen',
  LIGHTS = 'lights',
  BACKOFFICE = 'backoffice',
  BACKOFFICE_BEAT = 'backoffice-beat',
}

const HUMAN_ROLES = [
  SecurityGroup.ADMIN,
  SecurityGroup.BOARD,
  SecurityGroup.KEY_HOLDER,
  SecurityGroup.BAC,
  SecurityGroup.AVICO,
];

/**
 * Whether an authenticated user may subscribe to the given channel.
 */
export function canJoinChannel(user: AuthUser, channel: TransportChannel): boolean {
  if (user.roles.some((role) => HUMAN_ROLES.includes(role))) return true;
  if (channel === TransportChannel.BASE) return true;
  if (user.roles.includes(SecurityGroup.INTEGRATION_USER) || user.integrationUserId !== undefined) {
    return false;
  }

  switch (channel) {
    case TransportChannel.AUDIO:
      return user.audioId != null;
    case TransportChannel.SCREEN:
      return user.screenId != null;
    case TransportChannel.LIGHTS:
      return user.lightsControllerId != null;
    default:
      return false;
  }
}
