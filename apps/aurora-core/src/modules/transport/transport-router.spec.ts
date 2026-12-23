import { describe, expect, it, vi } from 'vitest';
import { AuthUser } from '../auth/auth-user';
import { SecurityGroup } from '../../helpers/security';
import { canJoinChannel, TransportChannel } from './transport-channels';
import TransportRouter, { TransportSession } from './transport-router';

function createSession(user: AuthUser, id: string) {
  const emit = vi.fn();
  const emitDmx = vi.fn();
  return { session: { id, user, emit, emitDmx } as TransportSession, emit, emitDmx };
}

function createUser(overrides: Partial<AuthUser>): AuthUser {
  return { id: 'user', name: 'User', roles: [], ...overrides };
}

const admin = createUser({ id: 'admin', roles: [SecurityGroup.ADMIN] });
const screenUser = createUser({
  id: 'screen-user',
  roles: [SecurityGroup.SCREEN_SUBSCRIBER],
  screenId: 4,
});
const audioUser = createUser({
  id: 'audio-user',
  roles: [SecurityGroup.AUDIO_SUBSCRIBER],
  audioId: 2,
});
const integrationUser = createUser({
  id: 'integration-user',
  roles: [SecurityGroup.INTEGRATION_USER],
  integrationUserId: 1,
});

describe('TransportRouter', () => {
  it('delivers unicast events only to the matching subscriber', () => {
    const router = new TransportRouter();
    const { session: audio, emit: emitAudio } = createSession(audioUser, 'audio-session');
    const { session: otherAudio, emit: emitOther } = createSession(
      createUser({ audioId: 3 }),
      'other-audio',
    );
    router.join(audio, TransportChannel.AUDIO);
    router.join(otherAudio, TransportChannel.AUDIO);

    router.emitTo('audio', 2, TransportChannel.AUDIO, 'play_audio', 'url', 12);

    expect(emitAudio).toHaveBeenCalledOnce();
    expect(emitAudio).toHaveBeenCalledWith(TransportChannel.AUDIO, 'play_audio', 'url', 12);
    expect(emitOther).not.toHaveBeenCalled();
  });

  it('lets the newest session win for the same subscriber and channel', () => {
    const router = new TransportRouter();
    const { session: oldSession, emit: emitOld } = createSession(screenUser, 'old-session');
    const { session: newSession, emit: emitNew } = createSession(screenUser, 'new-session');
    router.join(oldSession, TransportChannel.SCREEN);
    router.join(newSession, TransportChannel.SCREEN);

    router.emitTo('screen', 4, TransportChannel.SCREEN, 'beat', { beat: 1 });

    expect(emitNew).toHaveBeenCalledOnce();
    expect(emitNew).toHaveBeenCalledWith(TransportChannel.SCREEN, 'beat', { beat: 1 });
    expect(emitOld).not.toHaveBeenCalled();
  });

  it('keeps the successor registered when a replaced session leaves late', () => {
    const router = new TransportRouter();
    const { session: oldSession } = createSession(screenUser, 'old-session');
    const { session: newSession, emit: emitNew } = createSession(screenUser, 'new-session');
    router.join(oldSession, TransportChannel.SCREEN);
    router.join(newSession, TransportChannel.SCREEN);

    router.leave(oldSession, TransportChannel.SCREEN);

    expect(router.isConnected('screen', 4)).toBe(true);
    router.emitTo('screen', 4, TransportChannel.SCREEN, 'beat', { beat: 2 });
    expect(emitNew).toHaveBeenCalledOnce();
  });

  it('disconnects when the registered session leaves', () => {
    const router = new TransportRouter();
    const { session, emit } = createSession(screenUser, 'screen-session');
    router.join(session, TransportChannel.SCREEN);

    router.leave(session, TransportChannel.SCREEN);

    expect(router.isConnected('screen', 4)).toBe(false);
    router.emitTo('screen', 4, TransportChannel.SCREEN, 'beat', { beat: 3 });
    expect(emit).not.toHaveBeenCalled();
  });

  it('broadcasts to every session on the channel, including replaced ones', () => {
    const router = new TransportRouter();
    const { session: oldScreen, emit: emitOld } = createSession(screenUser, 'old-session');
    const { session: newScreen, emit: emitNew } = createSession(screenUser, 'new-session');
    const otherScreenUser = createUser({ screenId: 5 });
    const { session: otherScreen, emit: emitOther } = createSession(
      otherScreenUser,
      'other-screen',
    );
    const { session: audio, emit: emitAudio } = createSession(audioUser, 'audio-session');
    router.join(oldScreen, TransportChannel.SCREEN);
    router.join(newScreen, TransportChannel.SCREEN);
    router.join(otherScreen, TransportChannel.SCREEN);
    router.join(audio, TransportChannel.AUDIO);

    router.broadcast(TransportChannel.SCREEN, 'beat', { beat: 4 });

    [emitOld, emitNew, emitOther].forEach((emit) => {
      expect(emit).toHaveBeenCalledWith(TransportChannel.SCREEN, 'beat', { beat: 4 });
    });
    expect(emitAudio).not.toHaveBeenCalled();
  });

  it('rejects a message for an event without listeners', async () => {
    const router = new TransportRouter();
    const { session } = createSession(screenUser, 'screen-session');

    await expect(
      router.handleMessage(session, TransportChannel.BASE, 'status:update', {}),
    ).rejects.toThrow('Unknown event "status:update" on channel "base"');
  });
});

describe('canJoinChannel', () => {
  it('allows a screen subscriber only on base and screen', () => {
    const allowed = [TransportChannel.BASE, TransportChannel.SCREEN];
    Object.values(TransportChannel).forEach((channel) => {
      expect(canJoinChannel(screenUser, channel)).toBe(allowed.includes(channel));
    });
  });

  it('allows an admin on every channel', () => {
    Object.values(TransportChannel).forEach((channel) => {
      expect(canJoinChannel(admin, channel)).toBe(true);
    });
  });

  it('allows an integration user only on base', () => {
    Object.values(TransportChannel).forEach((channel) => {
      expect(canJoinChannel(integrationUser, channel)).toBe(channel === TransportChannel.BASE);
    });
  });
});
