import type { RealtimeChannel } from '@supabase/supabase-js';
import { loadMpProfile } from '../engine/mpProfile';
import { getSignedInUserId, getSupabaseClient } from '../engine/supabaseClient';

export interface FriendProfile {
  userId: string;
  name: string;
  avatarId: string;
  title: string;
  elo: number;
  friendCode: string | null;
}

export interface FriendRelation {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: 'pending' | 'accepted' | 'blocked';
  createdAt: string;
  peer: FriendProfile;
}

export interface FriendInvite {
  id: string;
  senderId: string;
  receiverId: string;
  partyCode: string;
  gameId: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  createdAt: string;
  expiresAt: string;
  senderName: string;
  senderAvatarId: string;
}

export interface OnlinePresenceInfo {
  userId: string;
  name: string;
  avatarId: string;
  status: 'online' | 'in-game';
  gameId: string | null;
  gameTitle: string | null;
  updatedAt: number;
}

export interface FriendsDataSnapshot {
  myProfile: FriendProfile | null;
  friends: FriendRelation[];
  incoming: FriendRelation[];
  outgoing: FriendRelation[];
  invites: FriendInvite[];
  needsMigration: boolean;
  error: string | null;
}

function isMissingSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code ?? '');
  const msg = String(err.message ?? '').toLowerCase();
  if (code === '42P01' || code === '42703' || code === 'PGRST205' || code === 'PGRST204') {
    return true;
  }
  return (
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache') ||
    msg.includes('friend_code')
  );
}

function mapProfileRow(row: Record<string, unknown>): FriendProfile {
  return {
    userId: String(row.user_id ?? ''),
    name: String(row.name ?? 'Oyuncu'),
    avatarId: String(row.avatar_id ?? 'mask'),
    title: String(row.title ?? 'Çaylak'),
    elo: Number(row.elo ?? 1000),
    friendCode: row.friend_code ? String(row.friend_code) : null,
  };
}

/**
 * Ensures the signed-in user has a sun_profiles row and reads their unique friend_code.
 */
export async function ensureMyFriendProfile(): Promise<{
  profile: FriendProfile | null;
  needsMigration: boolean;
}> {
  const client = getSupabaseClient();
  const uid = await getSignedInUserId();
  if (!client || !uid) return { profile: null, needsMigration: false };

  const localProf = loadMpProfile();
  const { data: existing, error: selErr } = await client
    .from('sun_profiles')
    .select('user_id,name,avatar_id,title,elo,friend_code')
    .eq('user_id', uid)
    .maybeSingle();

  if (selErr) {
    if (isMissingSchemaError(selErr)) {
      return { profile: null, needsMigration: true };
    }
    return { profile: null, needsMigration: false };
  }

  if (existing) {
    return { profile: mapProfileRow(existing as Record<string, unknown>), needsMigration: false };
  }

  // Create initial row so DB trigger generates friend_code automatically
  const { data: created, error: insErr } = await client
    .from('sun_profiles')
    .upsert(
      {
        user_id: uid,
        name: localProf.name.slice(0, 24) || 'Oyuncu',
        avatar_id: localProf.avatarId,
        title: localProf.selectedTitle,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    )
    .select('user_id,name,avatar_id,title,elo,friend_code')
    .maybeSingle();

  if (insErr) {
    if (isMissingSchemaError(insErr)) return { profile: null, needsMigration: true };
    return { profile: null, needsMigration: false };
  }

  return {
    profile: created ? mapProfileRow(created as Record<string, unknown>) : null,
    needsMigration: false,
  };
}

/**
 * Fetches current user's profile, friendships (accepted / incoming / outgoing),
 * and active incoming party invites safely without crashing if migration hasn't run yet.
 */
export async function fetchFriendsData(): Promise<FriendsDataSnapshot> {
  const client = getSupabaseClient();
  const uid = await getSignedInUserId();
  if (!client || !uid) {
    return {
      myProfile: null,
      friends: [],
      incoming: [],
      outgoing: [],
      invites: [],
      needsMigration: false,
      error: null,
    };
  }

  try {
    const { profile: myProfile, needsMigration: profNeedsMig } = await ensureMyFriendProfile();
    if (profNeedsMig) {
      return {
        myProfile: null,
        friends: [],
        incoming: [],
        outgoing: [],
        invites: [],
        needsMigration: true,
        error: null,
      };
    }

    const [fsRes, invRes] = await Promise.all([
      client
        .from('sun_friendships')
        .select('id,requester_id,addressee_id,status,created_at')
        .or(`requester_id.eq.${uid},addressee_id.eq.${uid}`)
        .neq('status', 'blocked')
        .order('created_at', { ascending: false }),
      client
        .from('sun_invites')
        .select('id,sender_id,receiver_id,party_code,game_id,status,created_at,expires_at')
        .eq('receiver_id', uid)
        .eq('status', 'pending')
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

    if (isMissingSchemaError(fsRes.error) || isMissingSchemaError(invRes.error)) {
      return {
        myProfile,
        friends: [],
        incoming: [],
        outgoing: [],
        invites: [],
        needsMigration: true,
        error: null,
      };
    }

    const fsRows = Array.isArray(fsRes.data) ? (fsRes.data as Array<Record<string, unknown>>) : [];
    const invRows = Array.isArray(invRes.data) ? (invRes.data as Array<Record<string, unknown>>) : [];

    const peerIds = new Set<string>();
    for (const r of fsRows) {
      const req = String(r.requester_id ?? '');
      const add = String(r.addressee_id ?? '');
      if (req && req !== uid) peerIds.add(req);
      if (add && add !== uid) peerIds.add(add);
    }
    for (const inv of invRows) {
      const s = String(inv.sender_id ?? '');
      if (s && s !== uid) peerIds.add(s);
    }

    const profileById = new Map<string, FriendProfile>();
    if (peerIds.size > 0) {
      const { data: profRows } = await client
        .from('sun_profiles')
        .select('user_id,name,avatar_id,title,elo,friend_code')
        .in('user_id', Array.from(peerIds));
      if (Array.isArray(profRows)) {
        for (const row of profRows as Array<Record<string, unknown>>) {
          const mapped = mapProfileRow(row);
          profileById.set(mapped.userId, mapped);
        }
      }
    }

    const friends: FriendRelation[] = [];
    const incoming: FriendRelation[] = [];
    const outgoing: FriendRelation[] = [];

    for (const r of fsRows) {
      const requesterId = String(r.requester_id ?? '');
      const addresseeId = String(r.addressee_id ?? '');
      const status = String(r.status ?? 'pending') as FriendRelation['status'];
      const peerId = requesterId === uid ? addresseeId : requesterId;
      const peer = profileById.get(peerId) ?? {
        userId: peerId,
        name: 'Oyuncu',
        avatarId: 'mask',
        title: 'Çaylak',
        elo: 1000,
        friendCode: null,
      };
      const rel: FriendRelation = {
        id: String(r.id ?? ''),
        requesterId,
        addresseeId,
        status,
        createdAt: String(r.created_at ?? ''),
        peer,
      };
      if (status === 'accepted') friends.push(rel);
      else if (status === 'pending' && addresseeId === uid) incoming.push(rel);
      else if (status === 'pending' && requesterId === uid) outgoing.push(rel);
    }

    const invites: FriendInvite[] = invRows.map((inv) => {
      const senderId = String(inv.sender_id ?? '');
      const senderProf = profileById.get(senderId);
      return {
        id: String(inv.id ?? ''),
        senderId,
        receiverId: String(inv.receiver_id ?? ''),
        partyCode: String(inv.party_code ?? ''),
        gameId: inv.game_id ? String(inv.game_id) : null,
        status: String(inv.status ?? 'pending') as FriendInvite['status'],
        createdAt: String(inv.created_at ?? ''),
        expiresAt: String(inv.expires_at ?? ''),
        senderName: senderProf?.name ?? 'Bir arkadaşın',
        senderAvatarId: senderProf?.avatarId ?? 'mask',
      };
    });

    return {
      myProfile,
      friends,
      incoming,
      outgoing,
      invites,
      needsMigration: false,
      error: null,
    };
  } catch {
    return {
      myProfile: null,
      friends: [],
      incoming: [],
      outgoing: [],
      invites: [],
      needsMigration: false,
      error: 'Arkadaş listesi yüklenemedi.',
    };
  }
}

export async function searchPlayers(query: string): Promise<{
  results: FriendProfile[];
  needsMigration: boolean;
}> {
  const client = getSupabaseClient();
  const uid = await getSignedInUserId();
  const clean = query.trim();
  if (!client || !uid || clean.length < 2) return { results: [], needsMigration: false };

  const safePattern = clean.replace(/[%_,()]/g, '');
  if (!safePattern) return { results: [], needsMigration: false };

  const codePattern = safePattern.startsWith('#') ? safePattern : `#${safePattern}`;
  const { data, error } = await client
    .from('sun_profiles')
    .select('user_id,name,avatar_id,title,elo,friend_code')
    .neq('user_id', uid)
    .or(`name.ilike.%${safePattern}%,friend_code.ilike.%${codePattern}%`)
    .order('elo', { ascending: false })
    .limit(15);

  if (error) {
    if (isMissingSchemaError(error)) return { results: [], needsMigration: true };
    return { results: [], needsMigration: false };
  }

  return {
    results: (Array.isArray(data) ? data : []).map((r) => mapProfileRow(r as Record<string, unknown>)),
    needsMigration: false,
  };
}

export async function sendFriendRequest(targetUserId: string): Promise<{
  ok: boolean;
  error?: string;
  needsMigration?: boolean;
}> {
  const client = getSupabaseClient();
  const uid = await getSignedInUserId();
  if (!client || !uid) return { ok: false, error: 'Önce hesabına giriş yapmalısın.' };
  if (uid === targetUserId) return { ok: false, error: 'Kendine istek gönderemezsin.' };

  const { error } = await client.from('sun_friendships').insert({
    requester_id: uid,
    addressee_id: targetUserId,
    status: 'pending',
  });

  if (error) {
    if (isMissingSchemaError(error)) return { ok: false, needsMigration: true };
    if (error.code === '23505') return { ok: false, error: 'Zaten istek gönderilmiş veya arkadaşsınız.' };
    return { ok: false, error: 'İstek gönderilemedi.' };
  }
  return { ok: true };
}

export async function acceptFriendRequest(friendshipId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { error } = await client
    .from('sun_friendships')
    .update({ status: 'accepted' })
    .eq('id', friendshipId);
  return !error;
}

export async function removeFriendship(friendshipId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { error } = await client.from('sun_friendships').delete().eq('id', friendshipId);
  return !error;
}

export async function sendPartyInvite(
  receiverId: string,
  partyCode: string,
  gameId?: string | null,
): Promise<{ ok: boolean; error?: string; needsMigration?: boolean }> {
  const client = getSupabaseClient();
  const uid = await getSignedInUserId();
  if (!client || !uid) return { ok: false, error: 'Oturum açık değil.' };

  const { error } = await client.from('sun_invites').insert({
    sender_id: uid,
    receiver_id: receiverId,
    party_code: partyCode.trim().toUpperCase(),
    game_id: gameId ?? null,
    status: 'pending',
  });

  if (error) {
    if (isMissingSchemaError(error)) return { ok: false, needsMigration: true };
    return { ok: false, error: 'Davet gönderilemedi.' };
  }
  return { ok: true };
}

export async function respondToInvite(
  inviteId: string,
  status: 'accepted' | 'declined',
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { error } = await client.from('sun_invites').update({ status }).eq('id', inviteId);
  return !error;
}

// ---------------------------------------------------------------------------
// Global Realtime Presence (sun:online) — live Online / In-Game status
// ---------------------------------------------------------------------------
let presenceChannel: RealtimeChannel | null = null;
let presenceUserId: string | null = null;
let currentActivity: { gameId: string | null; gameTitle: string | null } = {
  gameId: null,
  gameTitle: null,
};
let latestOnlineMap = new Map<string, OnlinePresenceInfo>();
const presenceListeners = new Set<(online: Map<string, OnlinePresenceInfo>) => void>();

function emitPresence() {
  const copy = new Map(latestOnlineMap);
  for (const fn of presenceListeners) {
    try {
      fn(copy);
    } catch {
      // ignore
    }
  }
}

async function trackSelfPresence() {
  if (!presenceChannel || !presenceUserId) return;
  const prof = loadMpProfile();
  try {
    await presenceChannel.track({
      userId: presenceUserId,
      name: prof.name,
      avatarId: prof.avatarId,
      status: currentActivity.gameId ? 'in-game' : 'online',
      gameId: currentActivity.gameId,
      gameTitle: currentActivity.gameTitle,
      updatedAt: Date.now(),
    } satisfies OnlinePresenceInfo);
  } catch {
    // ignore transient channel track error
  }
}

export function updateMyPresenceGame(gameId: string | null, gameTitle: string | null): void {
  currentActivity = { gameId, gameTitle };
  void trackSelfPresence();
}

let presenceRefCount = 0;

export function stopGlobalOnlinePresence(): void {
  const client = getSupabaseClient();
  if (client && presenceChannel) {
    void client.removeChannel(presenceChannel).catch(() => {});
  }
  presenceChannel = null;
  presenceUserId = null;
  presenceRefCount = 0;
  latestOnlineMap = new Map();
  emitPresence();
}

export function startGlobalOnlinePresence(): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  let active = true;
  presenceRefCount += 1;

  void getSignedInUserId().then((uid) => {
    if (!active || !uid || presenceRefCount <= 0) return;
    if (presenceChannel && presenceUserId === uid) {
      void trackSelfPresence();
      return;
    }
    if (presenceChannel) {
      void client.removeChannel(presenceChannel).catch(() => {});
      presenceChannel = null;
    }

    presenceUserId = uid;
    const ch = client.channel('sun:online', {
      config: { presence: { key: uid } },
    });
    presenceChannel = ch;

    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState() as Record<string, OnlinePresenceInfo[]>;
      const next = new Map<string, OnlinePresenceInfo>();
      for (const [key, list] of Object.entries(state)) {
        const entry = list?.[0];
        if (entry) next.set(entry.userId || key, entry);
      }
      latestOnlineMap = next;
      emitPresence();
    });

    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void trackSelfPresence();
      }
    });
  });

  return () => {
    if (!active) return;
    active = false;
    presenceRefCount = Math.max(0, presenceRefCount - 1);
    if (presenceRefCount === 0) {
      stopGlobalOnlinePresence();
    }
  };
}

export function subscribeOnlinePresence(
  fn: (online: Map<string, OnlinePresenceInfo>) => void,
): () => void {
  presenceListeners.add(fn);
  fn(new Map(latestOnlineMap));
  return () => {
    presenceListeners.delete(fn);
  };
}

/**
 * Subscribes to live Postgres Changes on sun_friendships & sun_invites for the signed-in user.
 */
export function subscribeSocialRealtime(onChange: () => void): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  let ch: RealtimeChannel | null = null;
  let cancelled = false;

  void getSignedInUserId().then((uid) => {
    if (cancelled || !uid) return;
    ch = client
      .channel(`sun:social:${uid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sun_invites', filter: `receiver_id=eq.${uid}` },
        () => onChange(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sun_friendships', filter: `addressee_id=eq.${uid}` },
        () => onChange(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sun_friendships', filter: `requester_id=eq.${uid}` },
        () => onChange(),
      )
      .subscribe();
  });

  return () => {
    cancelled = true;
    if (ch) {
      void client.removeChannel(ch).catch(() => {});
    }
  };
}
