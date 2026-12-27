import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { loadMpProfile } from '../engine/mpProfile';
import { readUrlPartyInvite, storePendingInvite } from '../engine/mpUtils';
import { PartyClient, type PartyChatMessage, type PartyStateView } from '../engine/partyClient';
import { getSignedInUserId, getSupabaseClient, isSupabaseConfigured } from '../engine/supabaseClient';
import { SupabasePartyChannel } from '../engine/supabaseRealtime';

interface PartyContextValue {
  connected: boolean;
  memberId: string;
  localHost: string;
  party: PartyStateView | null;
  chat: PartyChatMessage[];
  error: string | null;
  isLeader: boolean;
  createParty: () => string | null;
  joinParty: (code: string) => void;
  leaveParty: () => void;
  toggleReady: () => void;
  sendChat: (text: string) => void;
  kickMember: (targetId: string) => void;
  launchGameForParty: (gameId: string) => void;
  notifyRoomReady: (params: { gameId: string; code: string; password?: string; hostAddress?: string }) => void;
}

const PartyContext = createContext<PartyContextValue | null>(null);

function generatePartyCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

export const PartyProvider: React.FC<{
  onNavigateToGame: (gameId: string) => void;
  children: React.ReactNode;
}> = ({ onNavigateToGame, children }) => {
  const clientRef = useRef<PartyClient | null>(null);
  if (!clientRef.current) clientRef.current = new PartyClient();

  const [wsConnected, setWsConnected] = useState(false);
  const [signedInUid, setSignedInUid] = useState<string | null>(null);
  const [memberId, setMemberId] = useState('');
  const [localHost, setLocalHost] = useState('');
  const [party, setParty] = useState<PartyStateView | null>(null);
  const [chat, setChat] = useState<PartyChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const activeLaunchIdRef = useRef<string | undefined>(undefined);
  const onNavigateRef = useRef(onNavigateToGame);
  onNavigateRef.current = onNavigateToGame;

  const cloudPartyRef = useRef<SupabasePartyChannel | null>(null);

  const getProfilePayload = () => {
    const prof = loadMpProfile();
    return { profileId: prof.id, name: prof.name, avatarId: prof.avatarId };
  };

  const attachCloudParty = useCallback(
    (code: string, uidOverride?: string | null) => {
      cloudPartyRef.current?.disconnect();
      const prof = loadMpProfile();
      const selfId = uidOverride || signedInUid || prof.id;
      const ch = new SupabasePartyChannel(code);
      cloudPartyRef.current = ch;
      const self = {
        id: selfId,
        name: prof.name,
        avatarId: prof.avatarId,
        ready: true,
        joinedAt: Date.now(),
      };
      setMemberId(selfId);
      setParty({
        code: ch.code,
        leaderId: selfId,
        activeGameId: null,
        members: [
          {
            id: selfId,
            profileId: selfId,
            name: prof.name,
            avatarId: prof.avatarId,
            ready: true,
            currentGame: null,
            connected: true,
          },
        ],
        chat: [],
      });
      setChat([]);
      setError(null);

      const ok = ch.connect({
        self,
        onMembers: (members) => {
          setParty((prev) => ({
            code: ch.code,
            leaderId: members[0]?.id ?? selfId,
            activeGameId: prev?.activeGameId ?? null,
            members: members.map((m) => ({
              id: m.id,
              profileId: m.id,
              name: m.name,
              avatarId: m.avatarId ?? 'mask',
              ready: Boolean(m.ready),
              currentGame: null,
              connected: true,
            })),
            chat: prev?.chat ?? [],
          }));
        },
        onMessage: (payload) => {
          const t = String(payload.type ?? '');
          if (t === 'party_chat' && payload.message) {
            setChat((prev) => [...prev.slice(-39), payload.message as PartyChatMessage]);
          } else if (t === 'party_launch' && typeof payload.gameId === 'string') {
            if (payload.leaderId === selfId) onNavigateRef.current(payload.gameId);
          } else if (
            t === 'party_room_ready' &&
            typeof payload.gameId === 'string' &&
            typeof payload.code === 'string'
          ) {
            if (payload.senderId !== selfId) {
              storePendingInvite({ gameId: payload.gameId, code: payload.code });
              onNavigateRef.current(payload.gameId);
            }
          }
        },
      });
      if (!ok) {
        cloudPartyRef.current = null;
        return false;
      }
      return true;
    },
    [signedInUid],
  );

  // Track real Supabase signed-in state so cloud party works across all servers (Render & Ev PC)
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let alive = true;
    void getSignedInUserId().then((uid) => {
      if (alive) setSignedInUid(uid);
    });
    const { data: sub } = client.auth.onAuthStateChange((_ev, session) => {
      if (!alive) return;
      const u = session?.user;
      setSignedInUid(u && !u.is_anonymous && u.email ? u.id : null);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const wsStartedRef = useRef(false);

  const ensureWsPartyConnected = useCallback(
    (autoJoinCode?: string) => {
      const client = clientRef.current!;
      if (wsStartedRef.current) return;
      wsStartedRef.current = true;
      client.connect({
        onConnectionChange: setWsConnected,
        onWelcome: (id, host) => {
          if (!cloudPartyRef.current) setMemberId(id);
          if (host) setLocalHost(host);
          if (autoJoinCode && !cloudPartyRef.current) {
            const prof = loadMpProfile();
            client.joinParty(autoJoinCode, {
              profileId: prof.id,
              name: prof.name,
              avatarId: prof.avatarId,
            });
          }
        },
        onPartyState: (next) => {
          if (cloudPartyRef.current) return;
          setParty(next);
          setChat(next?.chat ?? []);
          setError(null);
        },
        onChat: (msg) => {
          if (cloudPartyRef.current) return;
          setChat((prev) => [...prev.slice(-39), msg]);
        },
        onLaunch: (ev) => {
          if (cloudPartyRef.current) return;
          activeLaunchIdRef.current = ev.launchId;
          if (ev.leaderId === client.memberId) {
            onNavigateRef.current(ev.gameId);
          }
        },
        onRoomReady: (ev) => {
          if (cloudPartyRef.current) return;
          if (ev.gameId && ev.code) {
            storePendingInvite({
              gameId: ev.gameId,
              code: ev.code,
              host: ev.hostAddress || undefined,
              password: ev.password || undefined,
            });
            onNavigateRef.current(ev.gameId);
          }
        },
        onKicked: (message) => {
          if (cloudPartyRef.current) return;
          setParty(null);
          setChat([]);
          setError(message);
        },
        onError: (message) => {
          if (!cloudPartyRef.current) setError(message);
        },
      });
    },
    [],
  );

  // Only connect /ws/party on startup if a pending URL party invite exists (avoids idle WS ping/reconnect loop)
  useEffect(() => {
    const pendingParty = readUrlPartyInvite();
    if (pendingParty?.code) {
      if (isSupabaseConfigured()) {
        void getSignedInUserId().then((uid) => {
          if (uid) {
            attachCloudParty(pendingParty.code, uid);
          } else {
            ensureWsPartyConnected(pendingParty.code);
          }
        });
      } else {
        ensureWsPartyConnected(pendingParty.code);
      }
    }

    return () => {
      wsStartedRef.current = false;
      clientRef.current?.disconnect();
      cloudPartyRef.current?.disconnect();
      cloudPartyRef.current = null;
    };
  }, [attachCloudParty, ensureWsPartyConnected]);

  const useCloudParty = isSupabaseConfigured() && Boolean(signedInUid);
  const connected = useCloudParty || wsConnected;

  const createParty = useCallback((): string | null => {
    if (party?.code) return party.code;
    if (useCloudParty) {
      const code = generatePartyCode();
      attachCloudParty(code, signedInUid);
      return code;
    }
    ensureWsPartyConnected();
    clientRef.current?.createParty(getProfilePayload());
    return null;
  }, [attachCloudParty, ensureWsPartyConnected, party?.code, signedInUid, useCloudParty]);

  const joinParty = useCallback(
    (code: string) => {
      const clean = code.trim().toUpperCase();
      if (clean.length < 4) return;
      if (useCloudParty) {
        attachCloudParty(clean, signedInUid);
        return;
      }
      ensureWsPartyConnected(clean);
      clientRef.current?.joinParty(clean, getProfilePayload());
    },
    [attachCloudParty, ensureWsPartyConnected, signedInUid, useCloudParty],
  );

  const leaveParty = useCallback(() => {
    if (cloudPartyRef.current) {
      cloudPartyRef.current.disconnect();
      cloudPartyRef.current = null;
      setParty(null);
      setChat([]);
      return;
    }
    clientRef.current?.leaveParty();
  }, []);

  const toggleReady = useCallback(() => {
    const me = party?.members.find((m) => m.id === memberId);
    if (!me) return;
    if (cloudPartyRef.current) {
      const prof = loadMpProfile();
      cloudPartyRef.current.updateSelf(
        { ready: !me.ready },
        { id: memberId, name: prof.name, avatarId: prof.avatarId, ready: me.ready, joinedAt: Date.now() },
      );
      return;
    }
    clientRef.current?.setReady(!me.ready);
  }, [memberId, party]);

  const sendChat = useCallback(
    (text: string) => {
      if (cloudPartyRef.current) {
        const prof = loadMpProfile();
        cloudPartyRef.current.send({
          type: 'party_chat',
          message: {
            id: `cpm_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            fromId: memberId,
            fromName: prof.name,
            text: text.trim().slice(0, 220),
            ts: Date.now(),
          },
        });
        return;
      }
      clientRef.current?.sendChat(text);
    },
    [memberId],
  );

  const kickMember = useCallback((targetId: string) => {
    if (cloudPartyRef.current) return;
    clientRef.current?.kickMember(targetId);
  }, []);

  const launchGameForParty = useCallback(
    (gameId: string) => {
      if (cloudPartyRef.current) {
        cloudPartyRef.current.send({ type: 'party_launch', gameId, leaderId: memberId });
        return;
      }
      clientRef.current?.launchGame(gameId);
    },
    [memberId],
  );

  const notifyRoomReady = useCallback(
    (params: { gameId: string; code: string; password?: string; hostAddress?: string }) => {
      if (cloudPartyRef.current) {
        cloudPartyRef.current.send({
          type: 'party_room_ready',
          senderId: memberId,
          gameId: params.gameId,
          code: params.code,
        });
        return;
      }
      clientRef.current?.notifyRoomReady({
        ...params,
        launchId: activeLaunchIdRef.current,
      });
    },
    [memberId],
  );

  const isLeader = Boolean(party && party.leaderId === memberId);

  const contextValue = useMemo<PartyContextValue>(
    () => ({
      connected,
      memberId,
      localHost,
      party,
      chat,
      error,
      isLeader,
      createParty,
      joinParty,
      leaveParty,
      toggleReady,
      sendChat,
      kickMember,
      launchGameForParty,
      notifyRoomReady,
    }),
    [
      connected,
      memberId,
      localHost,
      party,
      chat,
      error,
      isLeader,
      createParty,
      joinParty,
      leaveParty,
      toggleReady,
      sendChat,
      kickMember,
      launchGameForParty,
      notifyRoomReady,
    ],
  );

  return <PartyContext.Provider value={contextValue}>{children}</PartyContext.Provider>;
};

export function useParty(): PartyContextValue {
  const ctx = useContext(PartyContext);
  if (!ctx) {
    throw new Error('useParty must be used inside PartyProvider');
  }
  return ctx;
}
