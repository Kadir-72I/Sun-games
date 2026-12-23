import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { loadMpProfile } from '../engine/mpProfile';
import { readUrlPartyInvite, storePendingInvite } from '../engine/mpUtils';
import { PartyClient, type PartyChatMessage, type PartyStateView } from '../engine/partyClient';
import { getNetworkMode, isSupabaseConfigured } from '../engine/supabaseClient';
import { SupabasePartyChannel } from '../engine/supabaseRealtime';

interface PartyContextValue {
  connected: boolean;
  memberId: string;
  localHost: string;
  party: PartyStateView | null;
  chat: PartyChatMessage[];
  error: string | null;
  isLeader: boolean;
  createParty: () => void;
  joinParty: (code: string) => void;
  leaveParty: () => void;
  toggleReady: () => void;
  sendChat: (text: string) => void;
  kickMember: (targetId: string) => void;
  launchGameForParty: (gameId: string) => void;
  notifyRoomReady: (params: { gameId: string; code: string; password?: string; hostAddress?: string }) => void;
}

const PartyContext = createContext<PartyContextValue | null>(null);

export const PartyProvider: React.FC<{
  onNavigateToGame: (gameId: string) => void;
  children: React.ReactNode;
}> = ({ onNavigateToGame, children }) => {
  const clientRef = useRef<PartyClient | null>(null);
  if (!clientRef.current) clientRef.current = new PartyClient();

  const [connected, setConnected] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [localHost, setLocalHost] = useState('');
  const [party, setParty] = useState<PartyStateView | null>(null);
  const [chat, setChat] = useState<PartyChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const activeLaunchIdRef = useRef<string | undefined>(undefined);
  const onNavigateRef = useRef(onNavigateToGame);
  onNavigateRef.current = onNavigateToGame;

  useEffect(() => {
    const client = clientRef.current!;
    const pendingParty = readUrlPartyInvite();

    client.connect({
      onConnectionChange: setConnected,
      onWelcome: (id, host) => {
        setMemberId(id);
        if (host) setLocalHost(host);
        if (pendingParty?.code) {
          const prof = loadMpProfile();
          client.joinParty(pendingParty.code, {
            profileId: prof.id,
            name: prof.name,
            avatarId: prof.avatarId,
          });
        }
      },
      onPartyState: (next) => {
        setParty(next);
        setChat(next?.chat ?? []);
        setError(null);
      },
      onChat: (msg) => {
        setChat((prev) => [...prev.slice(-39), msg]);
      },
      onLaunch: (ev) => {
        activeLaunchIdRef.current = ev.launchId;
        if (ev.leaderId === client.memberId) {
          onNavigateRef.current(ev.gameId);
        }
      },
      onRoomReady: (ev) => {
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
        setParty(null);
        setChat([]);
        setError(message);
      },
      onError: (message) => setError(message),
    });

    return () => {
      client.disconnect();
    };
  }, []);

  const cloudPartyRef = useRef<SupabasePartyChannel | null>(null);
  const getProfilePayload = () => {
    const prof = loadMpProfile();
    return { profileId: prof.id, name: prof.name, avatarId: prof.avatarId };
  };

  const attachCloudParty = useCallback((code: string) => {
    cloudPartyRef.current?.disconnect();
    const prof = loadMpProfile();
    const ch = new SupabasePartyChannel(code);
    cloudPartyRef.current = ch;
    const self = { id: prof.id, name: prof.name, avatarId: prof.avatarId, ready: true, joinedAt: Date.now() };
    setMemberId(prof.id);
    const ok = ch.connect({
      self,
      onMembers: (members) => {
        setConnected(true);
        setParty((prev) => ({
          code: ch.code,
          leaderId: members[0]?.id ?? prof.id,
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
          if (payload.leaderId === prof.id) onNavigateRef.current(payload.gameId);
        } else if (t === 'party_room_ready' && typeof payload.gameId === 'string' && typeof payload.code === 'string') {
          if (payload.senderId !== prof.id) {
            storePendingInvite({ gameId: payload.gameId, code: payload.code });
            onNavigateRef.current(payload.gameId);
          }
        }
      },
    });
    if (!ok) cloudPartyRef.current = null;
  }, []);

  const createParty = useCallback(() => {
    if (getNetworkMode() === 'cloud' && isSupabaseConfigured()) {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let code = '';
      for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
      attachCloudParty(code);
      return;
    }
    clientRef.current?.createParty(getProfilePayload());
  }, [attachCloudParty]);

  const joinParty = useCallback((code: string) => {
    if (code.trim().length < 4) return;
    if (getNetworkMode() === 'cloud' && isSupabaseConfigured()) {
      attachCloudParty(code.trim().toUpperCase());
      return;
    }
    clientRef.current?.joinParty(code, getProfilePayload());
  }, [attachCloudParty]);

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
        { id: prof.id, name: prof.name, avatarId: prof.avatarId, ready: me.ready, joinedAt: Date.now() },
      );
      return;
    }
    clientRef.current?.setReady(!me.ready);
  }, [memberId, party]);

  const sendChat = useCallback((text: string) => {
    if (cloudPartyRef.current) {
      const prof = loadMpProfile();
      cloudPartyRef.current.send({
        type: 'party_chat',
        message: {
          id: `cpm_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          fromId: prof.id,
          fromName: prof.name,
          text: text.trim().slice(0, 220),
          ts: Date.now(),
        },
      });
      return;
    }
    clientRef.current?.sendChat(text);
  }, []);

  const kickMember = useCallback((targetId: string) => {
    clientRef.current?.kickMember(targetId);
  }, []);

  const launchGameForParty = useCallback((gameId: string) => {
    if (cloudPartyRef.current) {
      cloudPartyRef.current.send({ type: 'party_launch', gameId, leaderId: memberId });
      return;
    }
    clientRef.current?.launchGame(gameId);
  }, [memberId]);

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

  return (
    <PartyContext.Provider
      value={{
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
      }}
    >
      {children}
    </PartyContext.Provider>
  );
};

export function useParty(): PartyContextValue {
  const ctx = useContext(PartyContext);
  if (!ctx) {
    throw new Error('useParty must be used inside PartyProvider');
  }
  return ctx;
}
