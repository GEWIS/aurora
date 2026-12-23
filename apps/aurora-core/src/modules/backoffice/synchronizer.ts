import { MusicEmitter } from '../events';
import { BackofficeSyncEmitter } from '../events/backoffice-sync-emitter';
import EmitterStore from '../events/emitter-store';
import { TransportChannel, TransportRouter } from '../transport';

export function initBackofficeSynchronizer(router: TransportRouter, emitterStore: EmitterStore) {
  emitterStore.musicEmitter.on('beat', (event) => {
    router.broadcast(TransportChannel.BACKOFFICE, 'beat', event);
  });
  emitterStore.musicEmitter.on('change_track', (event) => {
    router.broadcast(TransportChannel.BACKOFFICE, 'change_track', event);
  });
  emitterStore.backofficeSyncEmitter.on('*', (eventName: string, ...args: any[]) => {
    router.broadcast(TransportChannel.BACKOFFICE, eventName, ...args);
  });
  emitterStore.orderEmitter.on('orders', (event) => {
    router.broadcast(TransportChannel.BACKOFFICE, 'orders', event);
  });
}

export function initBackofficeBeatSynchronizer(
  router: TransportRouter,
  emitterStore: EmitterStore,
) {
  emitterStore.beatEmitter.on('beat', (event) => {
    router.broadcast(TransportChannel.BACKOFFICE_BEAT, 'beat', event);
  });
  emitterStore.beatEmitter.on('generator_add', (event) => {
    router.broadcast(TransportChannel.BACKOFFICE_BEAT, 'generator_add', event);
  });
  emitterStore.beatEmitter.on('generator_remove', (event) => {
    router.broadcast(TransportChannel.BACKOFFICE_BEAT, 'generator_remove', event);
  });
}
