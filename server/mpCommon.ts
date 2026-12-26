import crypto from 'crypto';
import type { RawData } from 'ws';

export const MAX_CLIENT_MESSAGE_BYTES = 64 * 1024;
export const CLIENT_MESSAGE_TYPES = new Set([
  'ping',
  'list_rooms',
  'create_room',
  'join_room',
  'join_spectator',
  'leave_room',
  'resume_session',
  'update_member',
  'update_settings',
  'start_match',
  'return_lobby',
  'client_input',
  'host_state',
  'host_snapshot',
  'client_action',
  'crate_ready',
  'host_view',
  'host_checkpoint',
  'dropship_pose',
  'rtc_signal',
  'imperium_action',
  'player_action',
  'turn_ready',
  'sync_state',
  'match_end',
  'kick_player',
  'rematch_vote',
  'chat',
  'emote',
  'party_create',
  'party_join',
  'party_leave',
  'party_ready',
  'party_chat',
  'party_launch',
  'party_room_ready',
  'party_kick',
]);

export function parseClientMessage(
  raw: RawData,
  maxBytes: number = MAX_CLIENT_MESSAGE_BYTES,
): Record<string, unknown> | null {
  const bytes =
    typeof raw === 'string'
      ? Buffer.byteLength(raw)
      : Buffer.isBuffer(raw)
        ? raw.byteLength
        : Buffer.concat(raw).byteLength;
  if (bytes > maxBytes) return null;
  try {
    const text =
      typeof raw === 'string'
        ? raw
        : Buffer.isBuffer(raw)
          ? raw.toString('utf8')
          : Buffer.concat(raw).toString('utf8');
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const message = value as Record<string, unknown>;
    return typeof message.type === 'string' && CLIENT_MESSAGE_TYPES.has(message.type)
      ? message
      : null;
  } catch {
    return null;
  }
}

export function sendProtocolError(
  send: (payload: unknown) => void,
  code: string,
  message: string,
): void {
  send({ type: 'error', message, error: { code, message } });
}

export function isSafeAction(value: unknown, maxBytes: number = 16 * 1024): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    return Buffer.byteLength(JSON.stringify(value)) <= maxBytes;
  } catch {
    return false;
  }
}

export function cleanPassword(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, 16) : '';
}

export function cleanChatText(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 220) : '';
}

export function cleanEmote(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, 48) : '';
}

export function createReconnectToken(): string {
  return crypto.randomBytes(12).toString('hex');
}

export interface RateLimiter {
  allow: (key: string, nowMs?: number) => boolean;
  clear: (key: string) => void;
}

export function createRateLimiter(maxPerWindow: number, windowMs: number): RateLimiter {
  const buckets = new Map<string, number[]>();
  return {
    allow(key: string, nowMs = Date.now()): boolean {
      const cutoff = nowMs - windowMs;
      const list = (buckets.get(key) ?? []).filter((t) => t > cutoff);
      if (list.length >= maxPerWindow) {
        buckets.set(key, list);
        return false;
      }
      list.push(nowMs);
      buckets.set(key, list);
      return true;
    },
    clear(key: string): void {
      buckets.delete(key);
    },
  };
}
