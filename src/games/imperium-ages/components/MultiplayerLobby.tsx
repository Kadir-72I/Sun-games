import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Eye,
  Flame,
  FolderOpen,
  Globe,
  Lock,
  LogOut,
  MessageSquare,
  Play,
  RefreshCw,
  Send,
  Shield,
  UserMinus,
  Users,
  Wifi,
} from 'lucide-react';
import { MpInviteCard, MpPingBadge } from '../../../components/MpRoomTools';
import { clamp } from '../../../engine/math';
import { readUnifiedPlayerName, writeUnifiedPlayerName } from '../../../engine/mpProfile';
import { createNewCampaign } from '../engine';
import { renderWorldMap, screenToWorld, type MapCamera } from '../mapRenderer';
import type { ImperiumMpClient } from '../multiplayer/client';
import type {
  ImperiumChatMessage,
  ImperiumRoomInfo,
  PublicRoomListing,
} from '../multiplayer/protocol';
import { AI_AGGRESSION_META, DIFFICULTY_META, SCENARIOS } from '../scenarios';
import type {
  AiAggression,
  DifficultyLevel,
  ImperiumGameState,
  ImperiumGlobalSave,
  ScenarioId,
} from '../types';
import { getWorldMap, hitTestProvince, MAP_H, MAP_W } from '../worldMap';

interface MultiplayerLobbyProps {
  client: ImperiumMpClient;
  connected: boolean;
  playerId: string;
  pingMs: number | null;
  room: ImperiumRoomInfo | null;
  publicRooms: PublicRoomListing[];
  localHost: string;
  error: string | null;
  chatMessages: ImperiumChatMessage[];
  saveData: ImperiumGlobalSave;
  onStartMpCampaign: (state: ImperiumGameState) => void;
}

const TURN_TIMERS = [
  { sec: 0, label: 'Süresiz' },
  { sec: 45, label: '45 sn' },
  { sec: 60, label: '60 sn' },
  { sec: 90, label: '90 sn' },
];

export const MultiplayerLobby: React.FC<MultiplayerLobbyProps> = ({
  client,
  connected,
  playerId,
  pingMs,
  room,
  publicRooms,
  localHost,
  error,
  chatMessages,
  saveData,
  onStartMpCampaign,
}) => {
  const [playerName, setPlayerName] = useState(() =>
    readUnifiedPlayerName('imperium_mp_name', 'Hükümdar'),
  );
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [serverHostInput, setServerHostInput] = useState('');
  const [loadedSaveState, setLoadedSaveState] = useState<ImperiumGameState | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedIp, setCopiedIp] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const hoveredProvRef = useRef<string | null>(null);
  const hoverLabelRef = useRef<HTMLDivElement | null>(null);
  const dirtyRef = useRef(true);

  const isHost = Boolean(room && room.hostId === playerId);
  const me = room?.players.find((p) => p.id === playerId) ?? null;

  // Persist player name into central portal mpProfile (migrating legacy key)
  const updateName = (val: string) => {
    setPlayerName(val);
    writeUnifiedPlayerName(val, 'imperium_mp_name');
  };

  // Build preview state for interactive country selection in room!
  const previewState = useMemo(() => {
    if (loadedSaveState && room?.isLoadedSave) {
      return loadedSaveState;
    }
    return createNewCampaign(
      room?.scenarioId ?? '1444',
      undefined,
      room?.difficulty ?? 'normal',
      room?.aiAggression ?? 'normal',
    );
  }, [room?.scenarioId, room?.difficulty, room?.aiAggression, room?.isLoadedSave, loadedSaveState]);

  const scenario = useMemo(
    () => SCENARIOS.find((s) => s.id === (room?.scenarioId ?? '1444')) ?? SCENARIOS[0],
    [room?.scenarioId],
  );

  // Canvas preview for selecting countries in MP room
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef<MapCamera>({ x: MAP_W * 0.54, y: MAP_H * 0.36, zoom: 0.72 });
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; cx: number; cy: number; moved: boolean }>({
    active: false,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
    moved: false,
  });

  useEffect(() => {
    dirtyRef.current = true;
  }, [room, previewState, me?.nationId]);

  useEffect(() => {
    if (!room) return;
    let raf = 0;
    dirtyRef.current = true;
    const onResize = () => {
      dirtyRef.current = true;
    };
    window.addEventListener('resize', onResize);

    const myNatId = me?.nationId || previewState.playerNationId;
    const renderState = { ...previewState, playerNationId: myNatId };
    const activeNat = renderState.nations[myNatId];

    const render = (ts: number) => {
      try {
        const canvas = canvasRef.current;
        if (canvas && dirtyRef.current) {
          const rect = canvas.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            dirtyRef.current = false;
            const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
            const cw = Math.max(1, Math.floor(rect.width * dpr));
            const ch = Math.max(1, Math.floor(rect.height * dpr));
            if (canvas.width !== cw || canvas.height !== ch) {
              canvas.width = cw;
              canvas.height = ch;
            }
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.save();
              ctx.scale(dpr, dpr);
              renderWorldMap(ctx, rect.width, rect.height, {
                state: renderState,
                stateVersion: 1,
                camera: cameraRef.current,
                mapMode: 'political',
                selectedProvId: activeNat?.capitalId ?? null,
                hoveredProvId: hoveredProvRef.current,
                moveFromProvId: null,
                animEvents: [],
                animProgress: 0,
                timeSec: ts * 0.001,
              });
              ctx.restore();
            }
          }
        }
      } catch {
        // guard
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [room, previewState, me?.nationId]);

  const takenByOther = useMemo(() => {
    const map = new Map<string, string>();
    if (!room) return map;
    for (const p of room.players) {
      if (p.id !== playerId && p.nationId) map.set(p.nationId, p.name);
    }
    return map;
  }, [room, playerId]);

  const handleCreateRoom = (fromSlotId?: 1 | 2 | 3) => {
    const cleanName = playerName.trim() || 'Hükümdar';
    if (fromSlotId && saveData.slots[fromSlotId]) {
      const slot = saveData.slots[fromSlotId]!;
      const cloned = structuredClone(slot.state);
      setLoadedSaveState(cloned);
      client.createRoom({
        name: cleanName,
        nationId: cloned.playerNationId,
        scenarioId: cloned.scenarioId,
        difficulty: cloned.difficulty,
        aiAggression: cloned.aiAggression,
        turnTimerSec: 60,
        password: createPassword,
        isLoadedSave: true,
        savedLabel: `${slot.nationName} • ${slot.year} (T${slot.turn})`,
      });
      return;
    }
    setLoadedSaveState(null);
    client.createRoom({
      name: cleanName,
      nationId: 'OTT',
      scenarioId: '1444',
      difficulty: 'normal',
      aiAggression: 'normal',
      turnTimerSec: 60,
      password: createPassword,
    });
  };

  const handleJoinRoom = (e: React.FormEvent, spectator = false) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) return;
    setLoadedSaveState(null);
    const cleanName = playerName.trim() || 'Hükümdar';
    if (serverHostInput.trim()) {
      client.joinRoomAtHost(serverHostInput.trim(), code, cleanName, '', joinPassword, spectator);
    } else {
      client.joinRoom(code, cleanName, '', joinPassword, spectator);
    }
  };

  const handleQuickJoinListing = (listing: PublicRoomListing, spectator = false) => {
    setLoadedSaveState(null);
    const cleanName = playerName.trim() || 'Hükümdar';
    const targetHost = listing.isLocal ? '' : `${listing.hostIp}:${listing.port}`;
    client.joinRoomAtHost(targetHost, listing.code, cleanName, '', joinPassword, spectator);
  };

  const handlePickNation = (nid: string) => {
    if (!room || takenByOther.has(nid)) return;
    client.updateMember({ nationId: nid });
  };

  const handleHostStart = () => {
    if (!room || !isHost) return;
    const baseState =
      loadedSaveState && room.isLoadedSave
        ? structuredClone(loadedSaveState)
        : createNewCampaign(
            room.scenarioId,
            me?.nationId || 'OTT',
            room.difficulty,
            room.aiAggression,
          );
    baseState.humanNationIds = room.players.map((p) => p.nationId).filter(Boolean);
    baseState.playerNationId = me?.nationId || baseState.playerNationId;
    onStartMpCampaign(baseState);
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      sx: e.clientX,
      sy: e.clientY,
      cx: cameraRef.current.x,
      cy: cameraRef.current.y,
      moved: false,
    };
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.sx;
      const dy = e.clientY - dragRef.current.sy;
      if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
      cameraRef.current.x = clamp(dragRef.current.cx - dx / cameraRef.current.zoom, 60, MAP_W - 60);
      cameraRef.current.y = clamp(dragRef.current.cy - dy / cameraRef.current.zoom, 60, MAP_H - 60);
      dirtyRef.current = true;
      return;
    }
    const [wx, wy] = screenToWorld(
      e.clientX - rect.left,
      e.clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
    );
    const hit = hitTestProvince(wx, wy)?.id ?? null;
    if (hit !== hoveredProvRef.current) {
      hoveredProvRef.current = hit;
      dirtyRef.current = true;
      const lbl = hoverLabelRef.current;
      if (lbl) {
        if (hit && previewState.provinces[hit]) {
          const p = previewState.provinces[hit];
          const n = previewState.nations[p.ownerId];
          const taker = takenByOther.get(p.ownerId);
          lbl.textContent = `${getWorldMap().byId[hit]?.nameTr ?? ''} • ${n?.name ?? ''}${
            taker ? ` (Seçili: ${taker})` : ''
          }`;
          lbl.style.display = 'block';
        } else {
          lbl.style.display = 'none';
        }
      }
    }
  };

  const handleCanvasMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasMoved) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const [wx, wy] = screenToWorld(
      e.clientX - rect.left,
      e.clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
    );
    const hit = hitTestProvince(wx, wy)?.id ?? null;
    if (hit && previewState.provinces[hit]) {
      handlePickNation(previewState.provinces[hit].ownerId);
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    cameraRef.current.zoom = clamp(cameraRef.current.zoom * factor, 0.25, 6.0);
    dirtyRef.current = true;
  };

  // === NOT IN A ROOM YET: CREATE OR JOIN ===
  if (!room) {
    const savedSlots = ([1, 2, 3] as const).filter((id) => Boolean(saveData.slots[id]));
    return (
      <div className="flex flex-1 items-center justify-center overflow-y-auto bg-[#0F172A] p-6">
        <div className="w-full max-w-3xl space-y-5">
          <div className="text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#131B2E] px-3 py-1 text-xs font-medium text-slate-200">
              <Wifi className={`h-3.5 w-3.5 ${connected ? 'text-[#10B981]' : 'text-[#EF4444]'}`} />
              {connected
                ? `Çok Oyunculu Sunucu Hazır${pingMs ? ` • ${pingMs} ms` : ''}`
                : 'Sunucuya bağlanılıyor...'}
              {!connected && (
                <button
                  type="button"
                  onClick={() => client.reconnectNow()}
                  className="ml-1 rounded-full bg-[#D4A351] px-2 py-0.5 text-[10px] font-bold text-[#0B1120] hover:bg-[#E0B468]"
                >
                  Tekrar Dene
                </button>
              )}
            </div>
            <h2 className="mt-2 text-2xl font-bold text-white">
              İMPERIUM Çok Oyunculu (2–8 Oyuncu)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Eş zamanlı tur planlama, oyuncular arası diplomasi, oda sohbeti ve bağlantı kopunca AI devralma
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/12 px-4 py-2.5 text-center text-xs font-semibold text-rose-200">
              {error}
            </div>
          )}

          {/* Player Name */}
          <div className="mx-auto max-w-sm rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Oyuncu Adın
            </label>
            <input
              type="text"
              value={playerName}
              onChange={(e) => updateName(e.target.value)}
              maxLength={18}
              placeholder="Örn: Fatih, Komutan..."
              className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-[#182235] px-3.5 py-2 text-sm font-semibold text-white focus:border-[#D4A351] focus:outline-none"
            />
          </div>

          {/* Live Open Rooms List (Local & LAN) */}
          <div className="rounded-xl border border-white/[0.08] bg-[#131B2E] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-[#10B981]" />
                <h3 className="text-sm font-bold text-white">
                  Açık Odalar (Yerel &amp; Aynı Ağ)
                </h3>
                <span className="rounded-full bg-[#10B981]/15 px-2 py-0.5 text-[10px] font-semibold text-[#10B981]">
                  {publicRooms.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {localHost && (
                  <span className="hidden rounded-lg border border-white/[0.08] bg-[#0F172A] px-2 py-1 font-mono text-[10px] text-slate-300 sm:inline-block">
                    Bu PC: {localHost}
                  </span>
                )}
                <button
                  type="button"
                  disabled={!connected}
                  onClick={() => client.requestRoomsList()}
                  className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#182235] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
                >
                  <RefreshCw className="h-3 w-3" />
                  Yenile
                </button>
              </div>
            </div>

            {publicRooms.length === 0 ? (
              <div className="mt-3 rounded-lg border border-white/[0.06] bg-[#0F172A]/80 px-4 py-3 text-center text-xs text-slate-400">
                Şu an açık İMPERIUM odası görünmüyor. Yeni oda kurabilir veya aşağıdan oda koduyla katılabilirsin.
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {publicRooms.map((r) => {
                  const isFull = !r.inGame && r.playerCount >= r.maxPlayers;
                  return (
                    <div
                      key={`${r.hostIp}:${r.port}:${r.code}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#182235] px-3.5 py-2.5 transition hover:border-[#D4A351]/40"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-sm font-bold tracking-wider text-[#D4A351]">
                            {r.code}
                          </span>
                          {r.hasPassword && <Lock className="h-3 w-3 text-[#D4A351]" />}
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                              r.isLocal
                                ? 'bg-sky-500/15 text-sky-300'
                                : 'bg-[#10B981]/15 text-[#10B981]'
                            }`}
                          >
                            {r.isLocal ? 'Bu PC' : 'LAN'}
                          </span>
                          {r.inGame && (
                            <span className="rounded bg-[#D4A351]/15 px-1.5 py-0.5 text-[9px] font-semibold text-[#D4A351]">
                              Oyunda
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-xs font-semibold text-white">
                          {r.hostName} • <span className="text-slate-400">{r.label}</span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {r.playerCount}/{r.maxPlayers} Oyuncu {!r.isLocal && `• ${r.hostIp}`}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!connected}
                          onClick={() => handleQuickJoinListing(r, true)}
                          title="Seyirci Olarak İzle"
                          className="rounded-lg border border-white/[0.08] bg-[#0F172A] p-1.5 text-slate-300 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!connected || isFull}
                          onClick={() => handleQuickJoinListing(r, false)}
                          className="rounded-lg bg-[#D4A351] px-3 py-1.5 text-xs font-bold text-[#0B1120] transition hover:bg-[#E0B468] disabled:opacity-40"
                        >
                          {isFull ? 'Dolu' : r.inGame ? 'Geri Gir' : 'Katıl'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Create Room Card */}
            <div className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#131B2E] p-5">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-white">
                  <Crown className="h-4 w-4 text-[#D4A351]" />
                  Yeni Oda Kur
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  4 haneli oda kodu, davet linki ve QR kod oluştur. Senaryo, şifre ve tur süresini sen belirle.
                </p>

                <div className="mt-3">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Oda Şifresi (Opsiyonel)
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    maxLength={16}
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    placeholder="Herkese açık için boş bırak"
                    className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#182235] px-3 py-1.5 text-xs text-white focus:border-[#D4A351] focus:outline-none"
                  />
                </div>

                {savedSlots.length > 0 && (
                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      <FolderOpen className="h-3 w-3 text-[#10B981]" />
                      veya Kayıtlı Oyundan Devam Et
                    </div>
                    {savedSlots.map((sid) => {
                      const sl = saveData.slots[sid]!;
                      return (
                        <button
                          key={sid}
                          type="button"
                          disabled={!connected}
                          onClick={() => handleCreateRoom(sid)}
                          className="flex w-full items-center justify-between rounded-lg border border-white/[0.06] bg-[#182235] px-3 py-2 text-left text-xs transition hover:border-[#D4A351]/40 disabled:opacity-40"
                        >
                          <span className="truncate font-semibold text-white">
                            Yuva {sid}: {sl.nationName} ({sl.year} T{sl.turn})
                          </span>
                          <span className="text-[10px] font-semibold text-[#10B981]">Oda Aç</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={!connected}
                onClick={() => handleCreateRoom()}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4A351] px-4 py-2.5 text-sm font-bold text-[#0B1120] transition hover:bg-[#E0B468] disabled:opacity-40"
              >
                <Users className="h-4 w-4" />
                Oda Kur
              </button>
            </div>

            {/* Join Room Card */}
            <form
              onSubmit={handleJoinRoom}
              className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#131B2E] p-5"
            >
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-white">
                  <Users className="h-4 w-4 text-[#D4A351]" />
                  Odaya Katıl / Geri Bağlan
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Arkadaşının paylaştığı 4 haneli oda kodunu gir. Bağlantın koptuysa aynı isim ve kodla ülkene geri dönebilirsin.
                </p>

                <div className="mt-4">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    4 Haneli Oda Kodu
                  </label>
                  <input
                    type="text"
                    autoComplete="off"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 4))}
                    placeholder="Örn: A7K2"
                    className="mt-1.5 w-full rounded-xl border border-white/[0.08] bg-[#182235] px-4 py-2.5 text-center font-mono text-2xl font-bold tracking-[0.35em] text-[#D4A351] uppercase focus:border-[#D4A351] focus:outline-none"
                  />
                </div>

                <div className="mt-3">
                  <input
                    type="password"
                    autoComplete="new-password"
                    maxLength={16}
                    value={joinPassword}
                    onChange={(e) => setJoinPassword(e.target.value)}
                    placeholder="Oda Şifresi (varsa)"
                    className="w-full rounded-lg border border-white/[0.08] bg-[#182235] px-3 py-1.5 text-xs text-white focus:border-[#D4A351] focus:outline-none"
                  />
                </div>

                <div className="mt-3">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Host IP veya Uzak Adres (Opsiyonel)
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      type="text"
                      autoComplete="off"
                      value={serverHostInput}
                      onChange={(e) => setServerHostInput(e.target.value)}
                      placeholder="192.168.1.42:5173 veya https://..."
                      className="min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#182235] px-3 py-1.5 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-[#D4A351] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => client.setServerHost(serverHostInput)}
                      className="shrink-0 rounded-lg border border-white/[0.08] bg-[#182235] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]"
                    >
                      {serverHostInput.trim() ? 'Bağlan' : 'Yerel'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex gap-2">
                <button
                  type="submit"
                  disabled={!connected || joinCode.trim().length < 4}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#D4A351] px-4 py-2.5 text-sm font-bold text-[#0B1120] transition hover:bg-[#E0B468] disabled:opacity-40"
                >
                  Odaya Katıl
                </button>
                <button
                  type="button"
                  disabled={!connected || joinCode.trim().length < 4}
                  onClick={(e) => handleJoinRoom(e, true)}
                  title="Canlı Seyirci Olarak İzle"
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#182235] px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
                >
                  <Eye className="h-4 w-4" /> İzle
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // === INSIDE ROOM: SETTINGS, ROSTER, CHAT & LIVE MAP NATION PICKER ===
  const allReady = room.players.every((p) => Boolean(p.nationId) && (p.id === room.hostId || p.ready));

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[400px_1fr]">
      {/* Left Sidebar */}
      <div className="flex min-h-0 flex-col border-r border-white/[0.08] bg-[#131B2E]">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {/* Room Code Banner */}
          <div className="rounded-xl border border-white/[0.08] bg-[#182235] px-3.5 py-2.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Oda Kodu {pingMs ? `• ${pingMs} ms` : ''}
                </div>
                <div className="font-mono text-2xl font-bold tracking-[0.25em] text-[#D4A351]">
                  {room.code}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(room.code);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0F172A] px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08]"
                >
                  <Copy className="h-3.5 w-3.5 text-[#D4A351]" />
                  {copied ? 'Kopyalandı' : 'Kopyala'}
                </button>
                <button
                  type="button"
                  onClick={() => client.leaveRoom()}
                  title="Odadan Ayrıl"
                  className="rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/12 p-1.5 text-[#EF4444] transition hover:bg-[#EF4444]/20"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
            {localHost && (
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-1.5 text-[10px] text-slate-400">
                <span className="truncate font-mono">
                  Ağ IP: <strong className="text-slate-200">{localHost}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(localHost).catch(() => {});
                    setCopiedIp(true);
                    setTimeout(() => setCopiedIp(false), 1800);
                  }}
                  className="shrink-0 rounded bg-[#0F172A] px-1.5 py-0.5 font-semibold text-[#D4A351] hover:bg-white/[0.08]"
                >
                  {copiedIp ? 'Kopyalandı' : 'IP Kopyala'}
                </button>
              </div>
            )}
          </div>

          <MpInviteCard
            gameId="imperium-ages"
            code={room.code}
            host={localHost}
            hasPassword={room.hasPassword}
            spectatorCount={room.spectatorCount ?? 0}
            compact
          />

          <div className="flex items-center justify-between">
            <MpPingBadge pingMs={pingMs} connected={connected} />
            {!me && (
              <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                Seyirci Modu
              </span>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/12 px-3 py-2 text-xs font-semibold text-rose-200">
              {error}
            </div>
          )}

          {/* Host Settings */}
          {room.isLoadedSave ? (
            <div className="rounded-xl border border-[#10B981]/35 bg-[#10B981]/10 p-3 text-xs text-emerald-100">
              <div className="font-semibold">Kayıtlı Kampanyadan Devam</div>
              <div className="mt-0.5 text-[11px] text-emerald-200/80">{room.savedLabel}</div>
            </div>
          ) : (
            <div className="space-y-2 rounded-xl border border-white/[0.06] bg-[#182235] p-3">
              <div className="grid grid-cols-3 gap-1">
                {SCENARIOS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    disabled={!isHost}
                    onClick={() => client.updateSettings({ scenarioId: s.id as ScenarioId })}
                    className={`truncate rounded-lg px-1 py-1.5 text-[11px] font-semibold transition ${
                      room.scenarioId === s.id
                        ? 'bg-[#D4A351] text-[#0B1120]'
                        : 'bg-[#0F172A] text-slate-300 hover:bg-white/[0.06] disabled:opacity-60'
                    }`}
                  >
                    {s.id === '2026_alt' ? '2026 Alt.' : s.id === 'shattered' ? 'Parçalanmış' : s.id}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                    <Shield className="h-3 w-3 text-[#D4A351]" /> Zorluk
                  </div>
                  <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-[#0F172A] p-0.5">
                    {(['normal', 'hard', 'legendary'] as DifficultyLevel[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={!isHost}
                        onClick={() => client.updateSettings({ difficulty: d })}
                        className={`rounded py-1 text-[10px] font-semibold ${
                          room.difficulty === d ? 'bg-[#D4A351] text-[#0B1120]' : 'text-slate-300'
                        }`}
                      >
                        {DIFFICULTY_META[d].name}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                    <Flame className="h-3 w-3 text-[#EF4444]" /> AI Saldırganlık
                  </div>
                  <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-[#0F172A] p-0.5">
                    {(['normal', 'high', 'chaos'] as AiAggression[]).map((a) => (
                      <button
                        key={a}
                        type="button"
                        disabled={!isHost}
                        onClick={() => client.updateSettings({ aiAggression: a })}
                        className={`rounded py-1 text-[10px] font-semibold ${
                          room.aiAggression === a ? 'bg-[#EF4444] text-white' : 'text-slate-300'
                        }`}
                      >
                        {AI_AGGRESSION_META[a].name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                  <Clock className="h-3 w-3 text-[#D4A351]" /> Tur Süresi (Eş Zamanlı)
                </div>
                <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0F172A] p-0.5">
                  {TURN_TIMERS.map((tm) => (
                    <button
                      key={tm.sec}
                      type="button"
                      disabled={!isHost}
                      onClick={() => client.updateSettings({ turnTimerSec: tm.sec })}
                      className={`rounded py-1 text-[10px] font-semibold ${
                        room.turnTimerSec === tm.sec
                          ? 'bg-[#D4A351] text-[#0B1120]'
                          : 'text-slate-300'
                      }`}
                    >
                      {tm.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Quick Featured Nations Pick */}
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Hızlı Ülke Seç (veya Haritaya Tıkla)
            </div>
            <div className="flex flex-wrap gap-1">
              {scenario.featuredNationIds.map((nid) => {
                const nat = previewState.nations[nid];
                if (!nat) return null;
                const isMine = me?.nationId === nid;
                const takenName = takenByOther.get(nid);
                return (
                  <button
                    key={nid}
                    type="button"
                    disabled={Boolean(takenName)}
                    onClick={() => handlePickNation(nid)}
                    className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                      isMine
                        ? 'border-[#D4A351]/60 bg-[#D4A351]/15 text-[#D4A351]'
                        : takenName
                          ? 'cursor-not-allowed border-white/[0.04] bg-[#0F172A]/60 text-slate-500 line-through'
                          : 'border-white/[0.06] bg-[#182235] text-slate-200 hover:border-white/[0.15]'
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: nat.color }} />
                    {nat.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Player Roster (2–8) */}
          <div className="space-y-1.5 rounded-xl border border-white/[0.06] bg-[#182235] p-3">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <span>Oyuncular ({room.players.length}/8)</span>
              <span>Ülke & Durum</span>
            </div>
            {room.players.map((p) => {
              const nat = p.nationId ? previewState.nations[p.nationId] : null;
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg bg-[#0F172A]/90 px-2.5 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-1.5">
                    {p.id === room.hostId && <Crown className="h-3.5 w-3.5 text-[#D4A351]" />}
                    <span className="font-semibold text-white">
                      {p.name}
                      {p.id === playerId && <span className="ml-1 text-[10px] text-[#D4A351]">(Sen)</span>}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {nat ? (
                      <span className="flex items-center gap-1 rounded bg-[#182235] px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: nat.color }} />
                        {nat.name}
                      </span>
                    ) : (
                      <span className="text-[10px] text-[#D4A351]">Ülke seçiyor...</span>
                    )}
                    {isHost && p.id !== playerId && (
                      <button
                        type="button"
                        onClick={() => client.kickPlayer(p.id)}
                        title="Oyuncuyu Odadan Çıkar"
                        className="rounded bg-[#EF4444]/15 p-1 text-[#EF4444] hover:bg-[#EF4444] hover:text-white"
                      >
                        <UserMinus className="h-3 w-3" />
                      </button>
                    )}
                    {(p.id === room.hostId || p.ready) && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Lobby Chat */}
          <div className="rounded-xl border border-white/[0.06] bg-[#182235] p-2.5">
            <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <MessageSquare className="h-3 w-3 text-[#D4A351]" /> Lobi Sohbeti
            </div>
            <div className="max-h-24 space-y-1 overflow-y-auto text-[11px]">
              {chatMessages.length === 0 ? (
                <div className="text-slate-500">Arkadaşlarınla sohbet et...</div>
              ) : (
                chatMessages.slice(-10).map((m) => (
                  <div key={m.id}>
                    <strong className="text-[#D4A351]">{m.fromName}:</strong>{' '}
                    <span className="text-slate-200">{m.text}</span>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatInput.trim()) return;
                client.sendChat(chatInput.trim());
                setChatInput('');
              }}
              className="mt-1.5 flex gap-1"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Mesaj..."
                className="min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#0F172A] px-2 py-1 text-[11px] text-white focus:border-[#D4A351] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#D4A351] px-2 py-1 text-[#0B1120] hover:bg-[#E0B468]"
              >
                <Send className="h-3 w-3" />
              </button>
            </form>
          </div>
        </div>

        {/* Bottom CTA */}
        <div className="shrink-0 border-t border-white/[0.08] bg-[#0F172A] p-3.5">
          {isHost ? (
            <button
              type="button"
              disabled={!allReady}
              onClick={handleHostStart}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4A351] px-5 py-3 text-sm font-bold text-[#0B1120] transition hover:bg-[#E0B468] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Play className="h-4 w-4 fill-[#0B1120]" />
              {allReady ? 'Çok Oyunculu Kampanyayı Başlat' : 'Tüm Oyuncular Ülke Seçip Hazır Olmalı'}
            </button>
          ) : (
            <button
              type="button"
              disabled={!me?.nationId}
              onClick={() => client.updateMember({ ready: !me?.ready })}
              className={`flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition disabled:opacity-40 ${
                me?.ready
                  ? 'border border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]'
                  : 'bg-[#10B981] text-[#0B1120] hover:bg-emerald-400'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              {me?.ready ? 'Hazırım ✓ (Host Bekleniyor)' : 'Hazırım'}
            </button>
          )}
        </div>
      </div>

      {/* Right Interactive Map Picker */}
      <div className="relative min-h-[340px] flex-1 overflow-hidden bg-[#0B1220]">
        <canvas
          ref={canvasRef}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onMouseUp={handleCanvasMouseUp}
          onMouseLeave={() => {
            dragRef.current.active = false;
            if (hoveredProvRef.current !== null) {
              hoveredProvRef.current = null;
              dirtyRef.current = true;
              if (hoverLabelRef.current) hoverLabelRef.current.style.display = 'none';
            }
          }}
          onWheel={handleCanvasWheel}
          className="h-full w-full cursor-grab active:cursor-grabbing"
        />
        <div className="pointer-events-none absolute left-4 top-4 rounded-lg border border-white/[0.08] bg-[#131B2E]/92 px-3 py-1.5 text-xs text-slate-300 backdrop-blur-md">
          Haritadan oynamak istediğin ülkeye tıkla • Her oyuncu farklı bir devlet yönetir
        </div>
        <div
          ref={hoverLabelRef}
          style={{ display: 'none' }}
          className="pointer-events-none absolute bottom-4 left-4 rounded-lg border border-white/[0.1] bg-[#131B2E]/95 px-3 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md"
        />
      </div>
    </div>
  );
};
