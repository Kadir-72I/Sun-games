import type { RealtimeChannel } from '@supabase/supabase-js';
import type { MpGameKey } from './mpUtils';
import { getSupabaseClient } from './supabaseClient';

export interface SupabasePresenceMember {
  id: string;
  name: string;
  avatarId?: string;
  ready?: boolean;
  joinedAt: number;
}

/**
 * Low-latency Supabase Realtime Broadcast + Presence channel for any Sun Games room.
 * Replaces local WebSocket relay when players are playing over the internet without tunnels/ports.
 */
export class SupabaseRoomChannel {
  private channel: RealtimeChannel | null = null;
  private topic: string;
  private subscribed = false;

  constructor(game: MpGameKey, code: string) {
    this.topic = `sun:room:${game}:${code.trim().toUpperCase()}`;
  }

  connect(opts: {
    self: SupabasePresenceMember;
    onEvent: (event: string, payload: Record<string, unknown>) => void;
    onPresenceSync: (members: SupabasePresenceMember[]) => void;
    onStatus?: (status: string) => void;
  }): boolean {
    const client = getSupabaseClient();
    if (!client) return false;

    const ch = client.channel(this.topic, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: opts.self.id },
      },
    });
    this.channel = ch;

    ch.on('broadcast', { event: 'mp' }, ({ payload }) => {
      if (payload && typeof payload === 'object') {
        const msg = payload as Record<string, unknown>;
        opts.onEvent(String(msg.type ?? ''), msg);
      }
    });

    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState() as Record<string, SupabasePresenceMember[]>;
      const list: SupabasePresenceMember[] = [];
      for (const entries of Object.values(state)) {
        if (entries?.[0]) list.push(entries[0]);
      }
      list.sort((a, b) => a.joinedAt - b.joinedAt);
      opts.onPresenceSync(list);
    });

    ch.subscribe(async (status) => {
      opts.onStatus?.(status);
      if (status === 'SUBSCRIBED') {
        this.subscribed = true;
        await ch.track(opts.self);
      }
    });

    return true;
  }

  send(payload: Record<string, unknown>): void {
    if (!this.channel || !this.subscribed) return;
    this.channel.send({ type: 'broadcast', event: 'mp', payload }).catch(() => {});
  }

  disconnect(): void {
    const client = getSupabaseClient();
    if (this.channel && client) {
      client.removeChannel(this.channel).catch(() => {});
    }
    this.channel = null;
    this.subscribed = false;
  }
}

/**
 * Cross-Game Internet Party channel powered by Supabase Realtime Broadcast + Presence.
 */
export class SupabasePartyChannel {
  private channel: RealtimeChannel | null = null;
  private subscribed = false;
  public readonly code: string;

  constructor(code: string) {
    this.code = code.trim().toUpperCase();
  }

  connect(opts: {
    self: SupabasePresenceMember;
    onMessage: (payload: Record<string, unknown>) => void;
    onMembers: (members: SupabasePresenceMember[]) => void;
  }): boolean {
    const client = getSupabaseClient();
    if (!client) return false;

    const ch = client.channel(`sun:party:${this.code}`, {
      config: {
        broadcast: { self: true, ack: false },
        presence: { key: opts.self.id },
      },
    });
    this.channel = ch;

    ch.on('broadcast', { event: 'party' }, ({ payload }) => {
      if (payload && typeof payload === 'object') {
        opts.onMessage(payload as Record<string, unknown>);
      }
    });

    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState() as Record<string, SupabasePresenceMember[]>;
      const list: SupabasePresenceMember[] = [];
      for (const entries of Object.values(state)) {
        if (entries?.[0]) list.push(entries[0]);
      }
      list.sort((a, b) => a.joinedAt - b.joinedAt);
      opts.onMembers(list);
    });

    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        this.subscribed = true;
        await ch.track(opts.self);
      }
    });

    return true;
  }

  send(payload: Record<string, unknown>): void {
    if (!this.channel || !this.subscribed) return;
    this.channel.send({ type: 'broadcast', event: 'party', payload }).catch(() => {});
  }

  updateSelf(patch: Partial<SupabasePresenceMember>, base: SupabasePresenceMember): void {
    if (!this.channel || !this.subscribed) return;
    this.channel.track({ ...base, ...patch }).catch(() => {});
  }

  disconnect(): void {
    const client = getSupabaseClient();
    if (this.channel && client) {
      client.removeChannel(this.channel).catch(() => {});
    }
    this.channel = null;
    this.subscribed = false;
  }
}
