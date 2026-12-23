import { describe, it, expect, vi } from 'vitest';
import SimpleAudioHandler from './simple-audio-handler';
import { MusicEmitter } from '../../events';
import { TransportChannel, TransportRouter, TransportSession } from '../../transport';
import Audio from '../../root/entities/audio';

function createSession(audioId: number) {
  const emit = vi.fn();
  const session = {
    id: `session-${audioId}`,
    user: { id: 'user', name: 'User', roles: [], audioId },
    emit,
    emitDmx: vi.fn(),
  } as unknown as TransportSession;
  return { session, emit };
}

describe('SimpleAudioHandler', () => {
  describe('removeSyncAudioTimingHandler', () => {
    it('should keep the other sync handlers', async () => {
      const router = new TransportRouter();
      const handler = new SimpleAudioHandler(router, new MusicEmitter());
      const { session } = createSession(1);
      router.join(session, TransportChannel.AUDIO);

      const removed = vi.fn();
      const kept = vi.fn();
      handler.addSyncAudioTimingHandler(removed);
      handler.addSyncAudioTimingHandler(kept);
      handler.removeSyncAudioTimingHandler(removed);
      await router.handleMessage(session, TransportChannel.AUDIO, 'sync_audio_timings', {
        startTime: 1,
        timestamp: 2,
      });

      expect(removed).not.toHaveBeenCalled();
      expect(kept).toHaveBeenCalledWith({ startTime: 1, timestamp: 2 });
    });
  });

  describe('play', () => {
    it('only sends play_audio to the registered audio entities', () => {
      const router = new TransportRouter();
      const handler = new SimpleAudioHandler(router, new MusicEmitter());
      const { session: registered, emit: registeredEmit } = createSession(1);
      const { session: other, emit: otherEmit } = createSession(2);
      router.join(registered, TransportChannel.AUDIO);
      router.join(other, TransportChannel.AUDIO);

      const entity = Object.assign(new Audio(), {
        id: 1,
        save: vi.fn().mockResolvedValue(undefined),
      });
      handler.registerEntity(entity);

      handler.play('https://example.com/audio.mp3', 12);

      expect(registeredEmit).toHaveBeenCalledWith(
        TransportChannel.AUDIO,
        'play_audio',
        'https://example.com/audio.mp3',
        12,
      );
      expect(otherEmit).not.toHaveBeenCalled();
    });
  });
});
