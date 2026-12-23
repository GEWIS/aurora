export type Channel = 'base' | 'audio' | 'screen' | 'lights' | 'backoffice' | 'backoffice-beat';

export const DMX_FRAME_LENGTH = 514;
export const DMX_CHANNEL = 3;
export const DMX_EVENT = 1;
export const DMX_VALUE_LENGTH = 512;

export interface HelloFrame {
  id?: string;
  ev: 'hello';
  /** Full channel set; replaces the previous one. */
  channels: Channel[];
}

export interface PingFrame {
  id?: string;
  ev: 'ping';
}

export interface ClientEventFrame {
  id?: string;
  ch: Channel;
  ev: string;
  /** Absent when the event has no arguments. */
  payload?: unknown;
}

export type ReplyFrame = { id: string; ok: true } | { id: string; ok: false; error: string };

export interface ServerEventFrame {
  ch: Channel;
  ev: string;
  /** Absent when the event has no argument; an array for several arguments. */
  payload?: unknown;
}

export type ClientFrame = HelloFrame | PingFrame | ClientEventFrame;
export type ServerFrame = ReplyFrame | ServerEventFrame;

/**
 * Decode a 514-byte DMX frame into a view on its 512 channel values, without
 * copying. Returns null when the length or header does not match.
 */
export function decodeDmxFrame(data: ArrayBuffer): Uint8Array | null {
  if (data.byteLength !== DMX_FRAME_LENGTH) return null;

  const bytes = new Uint8Array(data);
  if (bytes[0] !== DMX_CHANNEL || bytes[1] !== DMX_EVENT) return null;

  return new Uint8Array(data, 2, DMX_VALUE_LENGTH);
}
