import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  LogOut,
  MessageSquare,
  Skull,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { MpReconnectBanner } from '../../components/MpReconnectBanner';
import { MpChatBox, MpPingBadge } from '../../components/MpRoomTools';
import { getRecommended2dDpr } from '../../engine/gpuPerf';
import { InputManager } from '../../engine/input';
import { damp } from '../../engine/math';
import { loadMpProfile, readUnifiedPlayerName, reportMpMatchResult } from '../../engine/mpProfile';
import { consumePendingInvite, type MpChatMessage } from '../../engine/mpUtils';
import type { GameComponentProps } from '../../engine/types';
import { useParty } from '../../portal/PartyContext';
import { preloadBrawlAssets } from './assets';
import { brawlAudio } from './audio';
import { BrawlLobby } from './components/BrawlLobby';
import { PostMatchScreen } from './components/PostMatchScreen';
import { StarrDropModal } from './components/StarrDropModal';
import { BRAWLERS, MODE_META } from './data';
import { clearMapArtCaches } from './mapArt';
import { BrawlMpClient } from './multiplayer';
import { computeBrawlCameraZoom, renderBrawlArena, type ActiveAimPreview } from './renderer';
import { applyMatchProgression, hasStarPowerUnlocked, loadBrawlSave } from './save';
import { SunBrawlSimulation, type MatchStartConfig } from './simulation';
import type {
  BrawlerId,
  BrawlMode,
  BrawlPinKind,
  BrawlPlayerInput,
  BrawlRoomListing,
  BrawlRoomState,
  BrawlSaveData,
  KillFeedItem,
  MatchResultSummary,
} from './types';

interface LiveHudState {
  mode: BrawlMode;
  introTimer: number;
  aliveCount: number;
  blueGems: number;
  redGems: number;
  countdownTeam: 'blue' | 'red' | null;
  countdownSec: number;
  blueGoals: number;
  redGoals: number;
  overtimeActive: boolean;
  knockoutRoundsBlue: number;
  knockoutRoundsRed: number;
  knockoutRoundNum: number;
  knockoutBlueAlive: number;
  knockoutRedAlive: number;
  knockoutGasInSec: number;
  blueSafePct: number;
  redSafePct: number;
  matchTimerSec: number;
  hpRatio: number;
  ammo: number;
  superCharge: number;
  hyperCharge: number;
  hyperTimer: number;
  superReadyBannerTtl: number;
  gadgetsLeft: number;
  gadgetCooldown: number;
  brawlerId: BrawlerId;
  alive: boolean;
  respawnTimer: number;
  powerCubes: number;
  kills: number;
  banner: { text: string; sub: string; color: string } | null;
  multiKillBanner: { text: string; color: string } | null;
  killFeed: KillFeedItem[];
}

const TAP_THRESHOLD_MS = 175;
const CANCEL_DIST_PX = 42;

const PIN_BUTTONS: { key: string; code: string; kind: BrawlPinKind; emoji: string; label: string }[] = [
  { key: '1', code: 'Digit1', kind: 'happy', emoji: '😄', label: 'Mutlu' },
  { key: '2', code: 'Digit2', kind: 'thumbs', emoji: '👍', label: 'Alkış' },
  { key: '3', code: 'Digit3', kind: 'angry', emoji: '😡', label: 'Kızgın' },
  { key: '4', code: 'Digit4', kind: 'fire', emoji: '🔥', label: 'Alev' },
];

function formatClock(sec: number): string {
  return `${String(Math.floor(Math.max(0, sec) / 60)).padStart(2, '0')}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`;
}

function renderArcRing(pct: number, radius: number, stroke: string, strokeWidth = 3.5) {
  const circ = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = circ * (1 - clamped / 100);
  const box = (radius + strokeWidth + 2) * 2;
  const c = box / 2;
  return (
    <svg
      width={box}
      height={box}
      viewBox={`0 0 ${box} ${box}`}
      className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
    >
      <circle
        cx={c}
        cy={c}
        r={radius}
        fill="none"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={c}
        cy={c}
        r={radius}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        className="transition-[stroke-dashoffset] duration-100"
      />
    </svg>
  );
}

function isSameHudState(prev: LiveHudState | null, next: LiveHudState): boolean {
  if (!prev) return false;
  if (
    prev.mode !== next.mode ||
    (prev.introTimer > 0) !== (next.introTimer > 0) ||
    (prev.introTimer > 0.55) !== (next.introTimer > 0.55) ||
    prev.aliveCount !== next.aliveCount ||
    prev.blueGems !== next.blueGems ||
    prev.redGems !== next.redGems ||
    prev.countdownTeam !== next.countdownTeam ||
    prev.countdownSec !== next.countdownSec ||
    prev.blueGoals !== next.blueGoals ||
    prev.redGoals !== next.redGoals ||
    prev.overtimeActive !== next.overtimeActive ||
    prev.knockoutRoundsBlue !== next.knockoutRoundsBlue ||
    prev.knockoutRoundsRed !== next.knockoutRoundsRed ||
    prev.knockoutRoundNum !== next.knockoutRoundNum ||
    prev.knockoutBlueAlive !== next.knockoutBlueAlive ||
    prev.knockoutRedAlive !== next.knockoutRedAlive ||
    prev.knockoutGasInSec !== next.knockoutGasInSec ||
    prev.blueSafePct !== next.blueSafePct ||
    prev.redSafePct !== next.redSafePct ||
    prev.matchTimerSec !== next.matchTimerSec ||
    (prev.hpRatio <= 0.25) !== (next.hpRatio <= 0.25) ||
    prev.ammo !== next.ammo ||
    prev.superCharge !== next.superCharge ||
    prev.hyperCharge !== next.hyperCharge ||
    prev.hyperTimer !== next.hyperTimer ||
    (prev.superReadyBannerTtl > 0) !== (next.superReadyBannerTtl > 0) ||
    prev.gadgetsLeft !== next.gadgetsLeft ||
    prev.gadgetCooldown !== next.gadgetCooldown ||
    prev.brawlerId !== next.brawlerId ||
    prev.alive !== next.alive ||
    prev.respawnTimer !== next.respawnTimer ||
    prev.powerCubes !== next.powerCubes ||
    prev.kills !== next.kills
  ) {
    return false;
  }

  const pb = prev.banner;
  const nb = next.banner;
  if (Boolean(pb) !== Boolean(nb)) return false;
  if (pb && nb && (pb.text !== nb.text || pb.sub !== nb.sub || pb.color !== nb.color)) return false;

  const pm = prev.multiKillBanner;
  const nm = next.multiKillBanner;
  if (Boolean(pm) !== Boolean(nm)) return false;
  if (pm && nm && (pm.text !== nm.text || pm.color !== nm.color)) return false;

  const pkf = prev.killFeed;
  const nkf = next.killFeed;
  if (pkf.length !== nkf.length) return false;
  if (pkf.length > 0) {
    if (pkf[0].id !== nkf[0].id || pkf[pkf.length - 1].id !== nkf[nkf.length - 1].id) {
      return false;
    }
  }
  return true;
}

interface MatchHudOverlayProps {
  hud: LiveHudState;
  isMultiplayer: boolean;
  isSpectator: boolean;
  muted: boolean;
  mpPingMs: number | null;
  mpConnected: boolean;
  matchChatOpen: boolean;
  mpChat: MpChatMessage[];
  emoteToast: string | null;
  onExit: () => void;
  onToggleMute: () => void;
  onToggleChat: () => void;
  onNextSpectate: () => void;
  onSendChat: (text: string) => void;
  onSendEmote: (em: string) => void;
  onQueuePin: (kind: BrawlPinKind) => void;
  onQueueAutoFire: () => void;
  onQueueAutoSuper: () => void;
  onQueueAutoGadget: () => void;
  onQueueHyper: () => void;
}

const MatchHudOverlay = React.memo<MatchHudOverlayProps>(
  ({
    hud,
    isMultiplayer,
    isSpectator,
    muted,
    mpPingMs,
    mpConnected,
    matchChatOpen,
    mpChat,
    emoteToast,
    onExit,
    onToggleMute,
    onToggleChat,
    onNextSpectate,
    onSendChat,
    onSendEmote,
    onQueuePin,
    onQueueAutoFire,
    onQueueAutoSuper,
    onQueueAutoGadget,
    onQueueHyper,
  }) => {
    const spec = BRAWLERS[hud.brawlerId];
    const lowHp = hud.alive && hud.hpRatio <= 0.25;
    const isCriticalGoalOrOvertime = Boolean(
      hud.banner &&
        hud.introTimer <= 0 &&
        (hud.banner.text.includes('GOL') || hud.banner.text.includes('UZATMA')),
    );

    return (
      <>
        {/* === SUBTLE LOW-HP RED VIGNETTE === */}
        {lowHp && (
          <div
            className="pointer-events-none absolute inset-0 animate-pulse"
            style={{
              boxShadow: 'inset 0 0 85px 22px rgba(225, 29, 72, 0.45)',
            }}
          />
        )}

        {/* === ACTIVE HYPERCHARGE PURPLE EDGE GLOW === */}
        {hud.hyperTimer > 0 && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              boxShadow: 'inset 0 0 70px 14px rgba(217, 70, 239, 0.42)',
            }}
          />
        )}

        {/* === BRIEF TRANSPARENT MATCH START ("KAVGA!") & GOAL/OVERTIME TYPOGRAPHIC SPLASH === */}
        {hud.introTimer > 0 && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            {hud.introTimer > 0.55 ? (
              <div className="sb-hud-pill-in rounded-2xl border border-white/15 bg-[#0b1228]/92 px-8 py-3.5 text-center shadow-2xl">
                <div className="text-[11px] font-bold uppercase tracking-[0.28em] text-amber-300">
                  {MODE_META[hud.mode].mapName}
                </div>
                <div className="mt-0.5 font-display text-3xl font-black tracking-wider text-white">
                  {MODE_META[hud.mode].name}
                </div>
                <div className="mt-0.5 text-xs font-medium text-sky-200">
                  {hud.mode === 'showdown'
                    ? '10 Savaşçı • Son Kalan Kazanır'
                    : 'Mavi Takım vs Kırmızı Takım'}
                </div>
              </div>
            ) : (
              <div
                className="font-display text-6xl font-black italic tracking-[0.14em] text-amber-300 sm:text-7xl"
                style={{
                  textShadow:
                    '0 6px 28px rgba(250, 204, 21, 0.65), 0 3px 0 rgba(15, 23, 42, 0.95)',
                }}
              >
                KAVGA!
              </div>
            )}
          </div>
        )}

        {isCriticalGoalOrOvertime && hud.banner && (
          <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center">
            <div
              className="sb-hud-pill-in font-display text-5xl font-black italic tracking-widest sm:text-6xl"
              style={{
                color: hud.banner.color,
                textShadow: '0 6px 26px rgba(0,0,0,0.65), 0 3px 0 rgba(15,23,42,0.95)',
              }}
            >
              {hud.banner.text}
            </div>
            {hud.banner.sub && (
              <div className="mt-1 rounded-full border border-white/12 bg-[#0b1228]/90 px-4 py-1 text-xs font-bold text-white">
                {hud.banner.sub}
              </div>
            )}
          </div>
        )}

        {/* === CLEAN ERGONOMIC MATCH HUD (REF #2) === */}
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3.5">
          {/* === TOP ROW: LEFT COMPACT PILL | CENTER SCORE & TIMER | RIGHT KILL FEED === */}
          <div className="relative flex items-start justify-between gap-2">
            {/* TOP-LEFT: Compact Utility Pill (Exit, Audio, MP Ping, SUN BRAWL Badge) */}
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-white/14 bg-[#0B1228]/94 px-2 py-1.5 text-slate-200 shadow-lg">
              <button
                type="button"
                onClick={onExit}
                title="Maçtan Çık"
                aria-label="Maçtan Çık"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 transition hover:bg-rose-500/25 hover:text-rose-300"
              >
                <LogOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                title={muted ? 'Sesi Aç' : 'Sesi Kapat'}
                aria-label={muted ? 'Sesi Aç' : 'Sesi Kapat'}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                {muted ? (
                  <VolumeX className="h-4 w-4 text-rose-400" />
                ) : (
                  <Volume2 className="h-4 w-4 text-sky-300" />
                )}
              </button>
              {isMultiplayer && (
                <>
                  <div className="h-4 w-px bg-white/12" />
                  <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />
                  <button
                    type="button"
                    onClick={onToggleChat}
                    title="Maç Sohbeti"
                    className="flex h-7 items-center gap-1 rounded-lg bg-white/6 px-2 text-[11px] font-bold text-amber-200 hover:bg-white/14"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              {isSpectator && (
                <button
                  type="button"
                  onClick={onNextSpectate}
                  className="flex h-7 items-center gap-1 rounded-lg bg-sky-500/25 px-2 text-[11px] font-bold text-sky-200 hover:bg-sky-500/35"
                >
                  <Eye className="h-3.5 w-3.5" /> Kamera
                </button>
              )}
              <div className="h-4 w-px bg-white/12" />
              <span className="px-1 font-display text-[11px] font-black tracking-wider text-amber-300">
                SUN <span className="text-sky-300">BRAWL</span>
              </span>
            </div>

            {/* TOP-CENTER: Sleek Frosted Score Pill + Timer Pill + Non-Blocking Alert Pills */}
            <div className="pointer-events-none absolute left-1/2 top-0 flex -translate-x-1/2 flex-col items-center">
              <div className="mb-0.5 text-[10px] font-bold uppercase tracking-[0.22em] text-slate-300/85 drop-shadow">
                {MODE_META[hud.mode].name}
              </div>

              {/* Mode Score Capsule */}
              <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-[#0F172A]/95 px-4 py-1.5 text-white shadow-xl">
                {hud.mode === 'showdown' && (
                  <div className="flex items-center gap-4 text-xs font-bold">
                    <span className="font-mono-num text-emerald-300">
                      Kalan: {hud.aliveCount} / 10
                    </span>
                    <span className="h-3.5 w-px bg-white/15" />
                    <span className="font-mono-num text-amber-300">⚡ {hud.powerCubes}</span>
                    <span className="font-mono-num text-rose-300">☠ {hud.kills}</span>
                  </div>
                )}

                {hud.mode === 'gem_grab' && (
                  <div className="flex items-center gap-3.5">
                    <div className="flex items-center gap-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded-md bg-sky-500/25 text-xs">
                        💎
                      </span>
                      <span className="text-xs font-extrabold tracking-wider text-sky-300">
                        MAVİ
                      </span>
                      <span className="font-mono-num text-xl font-black text-sky-400">
                        {hud.blueGems}
                      </span>
                    </div>
                    <div className="h-5 w-px bg-white/15" />
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-xl font-black text-rose-400">
                        {hud.redGems}
                      </span>
                      <span className="text-xs font-extrabold tracking-wider text-rose-300">
                        KIRMIZI
                      </span>
                      <span className="flex h-5 w-5 items-center justify-center rounded-md bg-rose-500/25 text-xs">
                        💎
                      </span>
                    </div>
                  </div>
                )}

                {hud.mode === 'brawl_ball' && (
                  <div className="flex items-center gap-3.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-sky-300">MAVİ</span>
                      <span className="font-mono-num text-xl font-black text-sky-400">
                        {hud.blueGoals}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-slate-500">—</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-xl font-black text-rose-400">
                        {hud.redGoals}
                      </span>
                      <span className="text-xs font-extrabold text-rose-300">KIRMIZI</span>
                    </div>
                  </div>
                )}

                {hud.mode === 'knockout' && (
                  <div className="flex items-center gap-3 text-xs font-bold">
                    <span className="font-mono-num text-amber-300">R{hud.knockoutRoundNum}</span>
                    <div className="flex items-center gap-1">
                      {[0, 1].map((i) => (
                        <span
                          key={`kb_${i}`}
                          className={`h-2.5 w-2.5 rounded-full ${
                            i < hud.knockoutRoundsBlue
                              ? 'bg-sky-400 shadow-[0_0_8px_#38bdf8]'
                              : 'bg-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-mono-num text-sm font-black text-white">
                      <span className="text-sky-400">{hud.knockoutBlueAlive}</span>
                      <span className="mx-1 text-slate-500">v</span>
                      <span className="text-rose-400">{hud.knockoutRedAlive}</span>
                    </span>
                    <div className="flex items-center gap-1">
                      {[0, 1].map((i) => (
                        <span
                          key={`kr_${i}`}
                          className={`h-2.5 w-2.5 rounded-full ${
                            i < hud.knockoutRoundsRed
                              ? 'bg-rose-500 shadow-[0_0_8px_#f43f5e]'
                              : 'bg-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {hud.mode === 'heist' && (
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <div className="h-2 w-14 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-sky-400 transition-all"
                          style={{ width: `${hud.blueSafePct}%` }}
                        />
                      </div>
                      <span className="font-mono-num text-xs font-bold text-sky-300">
                        %{hud.blueSafePct}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold text-slate-500">KASA</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-num text-xs font-bold text-rose-300">
                        %{hud.redSafePct}
                      </span>
                      <div className="h-2 w-14 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-rose-500 transition-all"
                          style={{ width: `${hud.redSafePct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Compact Sub-Timer / Countdown Pill */}
              {(hud.mode === 'gem_grab' ||
                hud.mode === 'brawl_ball' ||
                hud.mode === 'heist' ||
                (hud.mode === 'knockout' && hud.knockoutGasInSec <= 15)) && (
                <div
                  className={`mt-1 rounded-full border px-3 py-0.5 font-mono-num text-xs font-bold shadow ${
                    hud.countdownTeam || hud.overtimeActive
                      ? 'animate-pulse border-rose-400/60 bg-rose-600/92 text-white'
                      : 'border-white/14 bg-[#0B1228]/92 text-slate-200'
                  }`}
                >
                  {hud.mode === 'gem_grab' && hud.countdownTeam
                    ? `${hud.countdownTeam === 'blue' ? 'MAVİ' : 'KIRMIZI'} GERİ SAYIM: ${hud.countdownSec}`
                    : hud.mode === 'brawl_ball' && hud.overtimeActive
                      ? `UZATMA • ${formatClock(hud.matchTimerSec)}`
                      : hud.mode === 'knockout'
                        ? hud.knockoutGasInSec > 0
                          ? `GAZ ${hud.knockoutGasInSec}s`
                          : 'ZEHİR GAZI!'
                        : formatClock(hud.matchTimerSec)}
                </div>
              )}

              {/* Non-Blocking Sleek Top Alert Pills */}
              <div className="mt-1.5 flex flex-col items-center gap-1">
                {hud.multiKillBanner && (
                  <div
                    className="sb-hud-pill-in rounded-full border border-white/15 bg-[#0B1228]/94 px-4 py-1 text-xs font-extrabold tracking-wider shadow-lg"
                    style={{ color: hud.multiKillBanner.color }}
                  >
                    {hud.multiKillBanner.text}
                  </div>
                )}

                {hud.superReadyBannerTtl > 0 && !hud.multiKillBanner && (
                  <div className="sb-hud-pill-in rounded-full border border-amber-300/50 bg-[#2a1f07]/92 px-3.5 py-0.5 text-[11px] font-bold text-amber-200">
                    ★ Süper Hazır [Sağ Tık / E]
                  </div>
                )}

                {hud.banner && hud.introTimer <= 0 && !isCriticalGoalOrOvertime && (
                  <div className="sb-hud-pill-in rounded-full border border-white/15 bg-[#0B1228]/94 px-4 py-1 text-center">
                    <span
                      className="text-xs font-extrabold tracking-wide"
                      style={{ color: hud.banner.color }}
                    >
                      {hud.banner.text}
                    </span>
                    {hud.banner.sub && (
                      <span className="ml-2 text-[11px] font-medium text-slate-300">
                        {hud.banner.sub}
                      </span>
                    )}
                  </div>
                )}

                {!hud.alive && hud.mode !== 'showdown' && (
                  <div className="sb-hud-pill-in rounded-full border border-amber-400/35 bg-[#0B1228]/94 px-4 py-1 text-xs font-bold text-amber-200">
                    {hud.mode === 'knockout'
                      ? 'Elendin — Sonraki rauntta doğacaksın'
                      : `Yeniden Doğuş: ${hud.respawnTimer} sn`}
                  </div>
                )}
              </div>
            </div>

            {/* TOP-RIGHT: Subtle Frosted Kill Feed + Emote Toast + Match Chat */}
            <div className="flex flex-col items-end gap-1.5">
              {emoteToast && (
                <div className="sb-hud-pill-in rounded-full border border-amber-300/40 bg-[#0B1228]/94 px-3 py-1 text-xs font-bold text-amber-200">
                  {emoteToast}
                </div>
              )}

              {matchChatOpen && isMultiplayer && (
                <div className="pointer-events-auto w-72">
                  <MpChatBox
                    messages={mpChat}
                    onSend={onSendChat}
                    onEmote={onSendEmote}
                    quickEmotes={['GG! 🔥', 'Yardım! 🆘', 'Süperim hazır ⚡', 'Helal! 👏']}
                    compact
                    title="Maç Sohbeti"
                  />
                </div>
              )}

              {hud.killFeed.map((kf) => (
                <div
                  key={kf.id}
                  className="flex items-center gap-1.5 rounded-full border border-white/12 bg-[#0B1228]/92 px-2.5 py-0.5 text-[11px] font-semibold"
                >
                  <span className={kf.killerTeam === 'red' ? 'text-rose-400' : 'text-sky-300'}>
                    {kf.killerName}
                  </span>
                  <Skull className="h-3 w-3 text-amber-300" />
                  <span className={kf.victimTeam === 'red' ? 'text-rose-400' : 'text-sky-300'}>
                    {kf.victimName}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* === BOTTOM ROW: UNOBTRUSIVE EMOTE BAR + ERGONOMIC CURVED ARCADE ACTION BUTTONS === */}
          <div className="flex items-end justify-end gap-4 pl-[168px]">
            <div className="pointer-events-auto hidden items-center gap-1 rounded-full border border-white/12 bg-[#0B1228]/92 px-2 py-1 md:flex">
              {PIN_BUTTONS.map((pb) => (
                <button
                  key={pb.kind}
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onQueuePin(pb.kind);
                  }}
                  title={`${pb.label} Rozeti (${pb.key})`}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-sm transition hover:scale-110 hover:bg-white/12"
                >
                  {pb.emoji}
                </button>
              ))}
            </div>

            <div className="relative h-44 w-48 shrink-0">
              {/* 1. CYAN SALDIRI [Sol Tık] */}
              <div className="absolute left-3 top-6 flex flex-col items-center">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onQueueAutoFire();
                  }}
                  title="Saldırı — Tıkla: Oto-Nişan (Sol Tık / Space)"
                  className="pointer-events-auto relative flex h-16 w-16 items-center justify-center rounded-full border border-sky-300/60 bg-gradient-to-b from-sky-400/90 to-blue-600/95 text-white shadow-[0_0_22px_rgba(56,189,248,0.45)] transition hover:scale-105 active:scale-95"
                >
                  {renderArcRing((hud.ammo / 3) * 100, 29, '#bae6fd', 3)}
                  <Crosshair className="h-6 w-6 drop-shadow" />
                  <span className="absolute -bottom-1 right-0 rounded-full border border-slate-950 bg-[#0B1228] px-1.5 py-0.5 font-mono-num text-[9px] font-bold text-amber-300">
                    {Math.floor(hud.ammo)}/3
                  </span>
                </button>
                <span className="mt-1 text-[9px] font-extrabold tracking-wider text-sky-200 drop-shadow">
                  SALDIRI
                </span>
              </div>

              {/* 2. LARGE GOLDEN SÜPER [Sağ Tık / E] */}
              <div className="absolute right-0 top-0 flex flex-col items-center">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (hud.superCharge >= 100) onQueueAutoSuper();
                  }}
                  title={`Süper [Sağ Tık / E]: ${spec.superName} — ${spec.superDesc}`}
                  className={`pointer-events-auto relative flex h-20 w-20 items-center justify-center rounded-full border transition active:scale-95 ${
                    hud.superCharge >= 100
                      ? 'animate-pulse border-yellow-200 bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 text-slate-950 shadow-[0_0_32px_rgba(250,204,21,0.85)] hover:scale-105'
                      : 'cursor-not-allowed border-amber-300/35 bg-[#121c3c]/88 text-amber-200'
                  }`}
                >
                  {renderArcRing(hud.superCharge, 36, '#fde047', 4)}
                  <div className="flex flex-col items-center">
                    <Star
                      className={`h-7 w-7 ${
                        hud.superCharge >= 100 ? 'fill-slate-950 text-slate-950' : 'text-amber-300'
                      }`}
                    />
                    {hud.superCharge < 100 && (
                      <span className="font-mono-num text-[10px] font-bold text-amber-200">
                        %{hud.superCharge}
                      </span>
                    )}
                  </div>
                </button>
                <span className="mt-1 text-[10px] font-extrabold tracking-wider text-amber-300 drop-shadow">
                  SÜPER
                </span>
              </div>

              {/* 3. EMERALD AKSESUAR [Q] */}
              <div className="absolute bottom-0 left-0 flex flex-col items-center">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (hud.gadgetsLeft > 0 && hud.gadgetCooldown <= 0) onQueueAutoGadget();
                  }}
                  title={`Aksesuar [Q]: ${spec.gadgetName} — ${spec.gadgetDesc}`}
                  className={`pointer-events-auto relative flex h-14 w-14 items-center justify-center rounded-full border transition active:scale-95 ${
                    hud.gadgetsLeft > 0 && hud.gadgetCooldown <= 0
                      ? 'border-emerald-300/80 bg-gradient-to-b from-emerald-400 to-green-600 text-slate-950 shadow-[0_0_20px_rgba(52,211,153,0.45)] hover:scale-105'
                      : 'cursor-not-allowed border-white/15 bg-[#111936]/88 text-slate-400'
                  }`}
                >
                  {renderArcRing(
                    hud.gadgetCooldown > 0 ? Math.max(0, 100 - hud.gadgetCooldown * 14) : 100,
                    25,
                    '#34d399',
                    3,
                  )}
                  <Zap className="h-5 w-5" />
                  <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full border border-slate-950 bg-[#0B1228] px-1 font-mono-num text-[9px] font-bold text-emerald-300">
                    {hud.gadgetCooldown > 0 ? `${hud.gadgetCooldown}s` : hud.gadgetsLeft}
                  </span>
                </button>
                <span className="mt-1 text-[9px] font-extrabold tracking-wide text-emerald-300 drop-shadow">
                  AKSESUAR [Q]
                </span>
              </div>

              {/* 4. PURPLE HİPERŞARJ [C] */}
              <div className="absolute bottom-0 right-1 flex flex-col items-center">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (hud.hyperCharge >= 100 && hud.hyperTimer <= 0) onQueueHyper();
                  }}
                  title={`Hiperşarj [C]: ${spec.hyperName} — ${spec.hyperDesc}`}
                  className={`pointer-events-auto relative flex h-16 w-16 items-center justify-center rounded-full border transition active:scale-95 ${
                    hud.hyperTimer > 0
                      ? 'animate-pulse border-fuchsia-200 bg-gradient-to-b from-fuchsia-400 via-purple-500 to-fuchsia-700 text-white shadow-[0_0_30px_rgba(217,70,239,0.9)]'
                      : hud.hyperCharge >= 100
                        ? 'animate-bounce border-fuchsia-300 bg-gradient-to-b from-fuchsia-400 to-purple-600 text-white shadow-[0_0_26px_rgba(217,70,239,0.85)] hover:scale-105'
                        : 'cursor-not-allowed border-fuchsia-400/35 bg-[#181236]/88 text-fuchsia-200'
                  }`}
                >
                  {renderArcRing(
                    hud.hyperTimer > 0 ? 100 : hud.hyperCharge,
                    29,
                    '#e879f9',
                    3.5,
                  )}
                  <div className="flex flex-col items-center">
                    <Sparkles className="h-5 w-5" />
                    <span className="font-mono-num text-[9px] font-bold">
                      {hud.hyperTimer > 0
                        ? `${hud.hyperTimer}s`
                        : hud.hyperCharge >= 100
                          ? 'HAZIR'
                          : `%${hud.hyperCharge}`}
                    </span>
                  </div>
                </button>
                <span className="mt-1 text-[9px] font-extrabold tracking-wide text-fuchsia-300 drop-shadow">
                  HİPERŞARJ [C]
                </span>
              </div>
            </div>
          </div>
        </div>
      </>
    );
  },
);
MatchHudOverlay.displayName = 'MatchHudOverlay';

export const SunBrawlGame: React.FC<GameComponentProps> = () => {
  const { notifyRoomReady } = useParty();
  const [save, setSave] = useState<BrawlSaveData>(() => loadBrawlSave());
  const [activeMatch, setActiveMatch] = useState<{
    config: MatchStartConfig;
    isHost: boolean;
    isSpectator?: boolean;
  } | null>(null);
  const [hud, setHud] = useState<LiveHudState | null>(null);
  const [result, setResult] = useState<MatchResultSummary | null>(null);
  const [openRewardStarr, setOpenRewardStarr] = useState(false);
  const [matchChatOpen, setMatchChatOpen] = useState(false);
  const [muted, setMuted] = useState(brawlAudio.muted);
  const spectateIndexRef = useRef(0);
  const [emoteToast, setEmoteToast] = useState<string | null>(null);

  useEffect(() => {
    setMuted(brawlAudio.muted);
    return brawlAudio.subscribeMute(setMuted);
  }, []);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewSizeRef = useRef({ width: 1280, height: 720 });
  const prevHudRef = useRef<LiveHudState | null>(null);
  const simRef = useRef<SunBrawlSimulation | null>(null);
  const rewardedRef = useRef(false);
  const queuedPinRef = useRef<BrawlPinKind | null>(null);
  const queuedHyperRef = useRef(false);
  const queuedAutoFireRef = useRef(false);
  const queuedAutoGadgetRef = useRef(false);
  const queuedAutoSuperRef = useRef(false);
  const hostMigratedTimerRef = useRef<number | null>(null);
  const emoteToastTimerRef = useRef<number | null>(null);
  const replayTimerRef = useRef<number | null>(null);

  // === LAN MULTIPLAYER ===
  const mpClientRef = useRef<BrawlMpClient | null>(null);
  if (!mpClientRef.current) mpClientRef.current = new BrawlMpClient();
  const [mpConnected, setMpConnected] = useState(false);
  const [mpPlayerId, setMpPlayerId] = useState('');
  const mpPlayerIdRef = useRef('');
  const [mpPingMs, setMpPingMs] = useState<number | null>(null);
  const [mpRoom, setMpRoom] = useState<BrawlRoomState | null>(null);
  const [mpIsSpectator, setMpIsSpectator] = useState(false);
  const [mpChat, setMpChat] = useState<MpChatMessage[]>([]);
  const [autoOpenMp, setAutoOpenMp] = useState(false);
  const [mpPublicRooms, setMpPublicRooms] = useState<BrawlRoomListing[]>([]);
  const [mpLocalHost, setMpLocalHost] = useState('');
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpReconnectAttempt, setMpReconnectAttempt] = useState(0);
  const [mpHostMigratedName, setMpHostMigratedName] = useState<string | null>(null);
  const [mpBotTakeovers, setMpBotTakeovers] = useState<Record<string, string>>({});
  const partyNotifiedCodeRef = useRef<string | null>(null);
  const mpRoomRef = useRef<BrawlRoomState | null>(null);
  mpRoomRef.current = mpRoom;

  useEffect(() => {
    preloadBrawlAssets();
    return () => {
      if (hostMigratedTimerRef.current !== null) window.clearTimeout(hostMigratedTimerRef.current);
      if (emoteToastTimerRef.current !== null) window.clearTimeout(emoteToastTimerRef.current);
      if (replayTimerRef.current !== null) window.clearTimeout(replayTimerRef.current);
      clearMapArtCaches();
      brawlAudio.stopMusic();
      mpClientRef.current?.disconnect();
    };
  }, []);

  // Dynamic Brawl Stars Style Music Mode Switcher (Lobby / Match / Final-Stretch Intense)
  useEffect(() => {
    if (!activeMatch) {
      brawlAudio.setMusicMode('lobby');
      return;
    }
    if (result) {
      brawlAudio.setMusicMode('none');
      return;
    }
    const isIntense = Boolean(
      hud &&
        (hud.overtimeActive ||
          hud.countdownTeam !== null ||
          (hud.mode === 'showdown' && hud.aliveCount <= 3) ||
          ((hud.mode === 'brawl_ball' || hud.mode === 'heist') && hud.matchTimerSec <= 20) ||
          (hud.mode === 'knockout' && hud.knockoutGasInSec <= 10)),
    );
    brawlAudio.setMusicMode(isIntense ? 'match_intense' : 'match');
  }, [
    activeMatch,
    result,
    hud?.overtimeActive,
    hud?.countdownTeam,
    hud?.mode,
    hud?.aliveCount,
    hud?.matchTimerSec,
    hud?.knockoutGasInSec,
  ]);

  const applyMatchRewards = useCallback((res: MatchResultSummary) => {
    if (rewardedRef.current) return;
    rewardedRef.current = true;
    setResult(res);
    setSave((prev) => applyMatchProgression(prev, res));
    if (mpRoomRef.current) {
      const myProf = loadMpProfile();
      const won = res.won;
      reportMpMatchResult({
        matchId: `brawl_${Date.now()}_${mpRoomRef.current.code}`,
        game: 'brawl',
        mode: res.mode,
        won,
        participants: [
          {
            id: myProf.id,
            name: myProf.name,
            avatarId: myProf.avatarId,
            title: myProf.selectedTitle,
            won,
          },
        ],
      }).catch(() => {});
    }
  }, []);

  const ensureMpConnected = useCallback(() => {
    const client = mpClientRef.current!;
    client.connect({
      onOpen: () => {
        setMpConnected(true);
        setMpReconnectAttempt(0);
        setMpError(null);
      },
      onClose: () => setMpConnected(false),
      onReconnecting: (attempt) => setMpReconnectAttempt(attempt),
      onHostMigrated: (_newHostId, newHostName, room) => {
        setMpRoom(room);
        setMpHostMigratedName(newHostName);
        if (hostMigratedTimerRef.current !== null) window.clearTimeout(hostMigratedTimerRef.current);
        hostMigratedTimerRef.current = window.setTimeout(() => {
          hostMigratedTimerRef.current = null;
          setMpHostMigratedName(null);
        }, 4000);
      },
      onBotTakeover: (pid, playerName, active) => {
        simRef.current?.setPlayerBotTakeover(pid, active);
        setMpBotTakeovers((prev) => {
          const next = { ...prev };
          if (active) next[pid] = playerName;
          else delete next[pid];
          return next;
        });
      },
      onWelcome: (pid) => {
        mpPlayerIdRef.current = pid;
        setMpPlayerId(pid);
      },
      onRoomsList: (rooms, host) => {
        setMpPublicRooms(rooms);
        if (host) setMpLocalHost(host);
      },
      onRoomState: (r) => {
        setMpRoom(r);
        setMpError(null);
        if (r && r.hostId === mpPlayerIdRef.current && !r.inGame && partyNotifiedCodeRef.current !== r.code) {
          partyNotifiedCodeRef.current = r.code;
          notifyRoomReady({ gameId: 'sun-brawl', code: r.code });
        }
        if (!r) {
          partyNotifiedCodeRef.current = null;
          setMpBotTakeovers({});
        }
      },
      onSpectatorJoined: (r) => {
        setMpIsSpectator(true);
        setMpRoom(r);
        setMpError(null);
      },
      onKicked: (msg) => {
        setMpRoom(null);
        setMpIsSpectator(false);
        setActiveMatch(null);
        setResult(null);
        setMpError(msg);
      },
      onHostLeft: () => {
        setActiveMatch(null);
        setResult(null);
        setMpError('Oda kurucusu ayrıldı — yeni kurucu atandı, lobiye dönüldü.');
      },
      onChat: (msg) => {
        setMpChat((prev) => [...prev.slice(-39), msg]);
      },
      onEmote: (ev) => {
        setEmoteToast(`${ev.fromName}: ${ev.emote}`);
        if (emoteToastTimerRef.current !== null) window.clearTimeout(emoteToastTimerRef.current);
        emoteToastTimerRef.current = window.setTimeout(() => {
          emoteToastTimerRef.current = null;
          setEmoteToast(null);
        }, 2600);
      },
      onMatchStart: (r, opts) => {
        setMpRoom(r);
        const myId = mpPlayerIdRef.current;
        const me = r.players.find((p) => p.id === myId);
        const isSpec = Boolean(opts?.spectator) || !me;
        setMpIsSpectator(isSpec);
        rewardedRef.current = false;
        setResult(null);
        setActiveMatch({
          isHost: !isSpec && r.hostId === myId,
          isSpectator: isSpec,
          config: {
            mode: r.mode,
            playerId: isSpec ? (r.players[0]?.id ?? myId) : myId,
            playerName: me?.name ?? 'Seyirci',
            playerBrawler: me?.brawlerId ?? r.players[0]?.brawlerId ?? 'roxy',
            playerLevel: 11,
            playerHasStarPower: true,
            botDifficulty: r.botDifficulty ?? 'normal',
            isMultiplayer: true,
            humanPlayers: r.players.map((p) => ({
              id: p.id,
              name: p.name,
              brawlerId: p.brawlerId,
              team: p.team,
            })),
          },
        });
      },
      onClientInput: (fromId, input) => {
        simRef.current?.setInput(fromId, input);
      },
      onHostState: (snap) => {
        const sim = simRef.current;
        if (!sim) return;
        sim.applyNetworkSnapshot(snap);
        if (snap.finished && snap.result) applyMatchRewards(snap.result);
      },
      onPing: (ms) => setMpPingMs(ms),
      onError: (msg) => setMpError(msg),
    });
  }, [applyMatchRewards, notifyRoomReady]);

  // Auto-handle invite links & Launcher Multiplayer Hub join requests!
  useEffect(() => {
    const inv = consumePendingInvite('sun-brawl');
    if (!inv) return;
    setAutoOpenMp(true);
    ensureMpConnected();
    const savedName = readUnifiedPlayerName('sun_brawl_name', 'YıldızTR');
    mpClientRef.current?.joinRoomAtHost(
      inv.host ?? '',
      inv.code,
      savedName,
      save.selectedBrawler,
      inv.password ?? '',
      Boolean(inv.spectator),
    );
  }, [ensureMpConnected, save.selectedBrawler]);

  // === LIVE 60 FPS MATCH LOOP WITH EXACT BRAWL STARS TAP-AUTO-AIM / HOLD-MANUAL-AIM + PINS ===
  useEffect(() => {
    if (!activeMatch) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const sim = new SunBrawlSimulation(activeMatch.config, (res) => {
      applyMatchRewards(res);
    });
    simRef.current = sim;
    prevHudRef.current = null;

    const input = new InputManager();
    input.attach(canvas);

    let dpr = getRecommended2dDpr();
    const syncCanvasMetrics = (width: number, height: number) => {
      const vw = Math.max(320, width);
      const vh = Math.max(240, height);
      viewSizeRef.current.width = vw;
      viewSizeRef.current.height = vh;
      dpr = getRecommended2dDpr();
      const cw = Math.max(320, Math.floor(vw * dpr));
      const ch = Math.max(240, Math.floor(vh * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
    };

    const initRect = canvas.getBoundingClientRect();
    syncCanvasMetrics(initRect.width || window.innerWidth, initRect.height || window.innerHeight);

    let ro: ResizeObserver | null = null;
    const onWinResize = () => {
      const r = canvas.getBoundingClientRect();
      syncCanvasMetrics(r.width || window.innerWidth, r.height || window.innerHeight);
    };
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver((entries) => {
        const cr = entries[0]?.contentRect;
        if (cr) syncCanvasMetrics(cr.width, cr.height);
      });
      ro.observe(canvas);
    } else {
      window.addEventListener('resize', onWinResize);
    }

    let holdKind: 'none' | 'primary' | 'super' | 'gadget' = 'none';
    let holdStartMs = 0;
    let prevPrimaryDown = false;
    let prevSuperDown = false;
    let prevGadgetDown = false;
    let prevHyperDown = false;
    const prevPinDown: Record<string, boolean> = {};

    let camX = sim.getLocalFighter()?.x ?? sim.worldWidth * 0.5;
    let camY = sim.getLocalFighter()?.y ?? sim.worldHeight * 0.5;
    let lastTs = performance.now();
    let hudTimer = 0.1;
    let netTimer = 0;
    let raf = 0;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) {
        lastTs = now;
        return;
      }
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      const viewW = viewSizeRef.current.width;
      const viewH = viewSizeRef.current.height;

      const local = sim.getLocalFighter();
      const mv = input.getMoveVector();
      const camZoom = computeBrawlCameraZoom(viewW, viewH);
      const worldMouseX = (input.mouseX - viewW * 0.5) / camZoom + camX;
      const worldMouseY = (input.mouseY - viewH * 0.5) / camZoom + camY;
      const aimAngle = local ? Math.atan2(worldMouseY - local.y, worldMouseX - local.x) : 0;
      const aimDist = local ? Math.hypot(worldMouseX - local.x, worldMouseY - local.y) : 200;

      const primaryDown = input.isMouseDown(0) || input.isDown('Space');
      const superDown = input.isMouseDown(2) || input.isDown('KeyE');
      const gadgetDown = input.isDown('KeyQ') || input.isDown('KeyF');
      const hyperDown = input.isDown('KeyC') || input.isDown('ShiftLeft') || input.isDown('ShiftRight');

      let hyperFire = queuedHyperRef.current;
      queuedHyperRef.current = false;
      if (hyperDown && !prevHyperDown) {
        hyperFire = true;
      }
      prevHyperDown = hyperDown;

      // Check 1-4 Keyboard Pin Hotkeys or UI click queue!
      let pin: BrawlPinKind | null = queuedPinRef.current;
      queuedPinRef.current = null;
      for (const pb of PIN_BUTTONS) {
        const down = input.isDown(pb.code);
        if (down && !prevPinDown[pb.code]) {
          pin = pb.kind;
        }
        prevPinDown[pb.code] = down;
      }

      let fire = false;
      let autoFire = queuedAutoFireRef.current;
      let superFire = false;
      let autoSuper = queuedAutoSuperRef.current;
      let gadget = false;
      let autoGadget = queuedAutoGadgetRef.current;
      queuedAutoFireRef.current = false;
      queuedAutoSuperRef.current = false;
      queuedAutoGadgetRef.current = false;

      if (primaryDown && !prevPrimaryDown) {
        holdKind = 'primary';
        holdStartMs = now;
      }
      if (superDown && !prevSuperDown && (local?.superCharge ?? 0) >= 100) {
        holdKind = 'super';
        holdStartMs = now;
      }
      if (gadgetDown && !prevGadgetDown && (local?.gadgetsLeft ?? 0) > 0 && (local?.gadgetCooldown ?? 0) <= 0) {
        holdKind = 'gadget';
        holdStartMs = now;
      }

      if (!primaryDown && prevPrimaryDown && holdKind === 'primary') {
        const heldMs = now - holdStartMs;
        if (heldMs < TAP_THRESHOLD_MS) autoFire = true;
        else if (aimDist >= CANCEL_DIST_PX) fire = true;
        holdKind = 'none';
      }
      if (!superDown && prevSuperDown && holdKind === 'super') {
        const heldMs = now - holdStartMs;
        if (heldMs < TAP_THRESHOLD_MS) autoSuper = true;
        else if (aimDist >= CANCEL_DIST_PX) superFire = true;
        holdKind = 'none';
      }
      if (!gadgetDown && prevGadgetDown && holdKind === 'gadget') {
        const heldMs = now - holdStartMs;
        if (heldMs < TAP_THRESHOLD_MS) autoGadget = true;
        else if (aimDist >= CANCEL_DIST_PX) gadget = true;
        holdKind = 'none';
      }

      if (!primaryDown && !superDown && !gadgetDown) holdKind = 'none';

      prevPrimaryDown = primaryDown;
      prevSuperDown = superDown;
      prevGadgetDown = gadgetDown;

      const showAimPreview = holdKind !== 'none' && now - holdStartMs >= 90;
      const aimPreview: ActiveAimPreview = {
        kind: showAimPreview ? holdKind : 'none',
        angle: aimAngle,
        dist: aimDist,
        cancelled: showAimPreview && aimDist < CANCEL_DIST_PX,
      };

      const playerInput: BrawlPlayerInput = {
        moveX: Number(mv.x.toFixed(2)),
        moveY: Number(mv.y.toFixed(2)),
        aimAngle: Number(aimAngle.toFixed(2)),
        aimDist: Math.round(aimDist),
        fire,
        autoFire,
        superFire,
        autoSuper,
        gadget,
        autoGadget,
        hyperFire,
        pin,
      };

      if (!activeMatch.config.isMultiplayer || activeMatch.isHost) {
        sim.setInput(activeMatch.config.playerId, playerInput);
        sim.update(dt);
        if (activeMatch.config.isMultiplayer) {
          netTimer += dt;
          if (netTimer >= 0.033) {
            netTimer = 0;
            mpClientRef.current?.send({ type: 'host_state', snap: sim.serializeSnapshot() }, true);
          }
        }
      } else {
        sim.interpolateClientState(dt);
        if (!activeMatch.isSpectator) {
          netTimer += dt;
          const urgent = fire || autoFire || superFire || autoSuper || gadget || autoGadget || hyperFire || Boolean(pin);
          if (urgent || netTimer >= 0.033) {
            netTimer = 0;
            mpClientRef.current?.send({ type: 'client_input', input: playerInput }, !urgent);
          }
        }
      }

      let camTarget = local;
      if (activeMatch.isSpectator) {
        let aliveTotal = 0;
        for (let i = 0; i < sim.fighters.length; i++) {
          if (sim.fighters[i].alive) aliveTotal += 1;
        }
        if (aliveTotal > 0) {
          let targetSlot = spectateIndexRef.current % aliveTotal;
          for (let i = 0; i < sim.fighters.length; i++) {
            const ff = sim.fighters[i];
            if (!ff.alive) continue;
            if (targetSlot === 0) {
              camTarget = ff;
              break;
            }
            targetSlot -= 1;
          }
        }
      }
      if (camTarget) {
        camX = damp(camX, camTarget.x, 9, dt);
        camY = damp(camY, camTarget.y, 9, dt);
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.scale(dpr, dpr);
        renderBrawlArena(ctx, sim, viewW, viewH, camX, camY, aimPreview, now * 0.001);
        ctx.restore();
      }

      hudTimer += dt;
      if (hudTimer >= 0.1 && local) {
        hudTimer = 0;
        const bSafe = sim.safes.find((s) => s.team === 'blue');
        const rSafe = sim.safes.find((s) => s.team === 'red');
        let knockoutBlueAlive = 0;
        let knockoutRedAlive = 0;
        if (sim.mode === 'knockout') {
          for (let i = 0; i < sim.fighters.length; i++) {
            const ff = sim.fighters[i];
            if (!ff.alive) continue;
            if (ff.team === 'blue') knockoutBlueAlive += 1;
            else if (ff.team === 'red') knockoutRedAlive += 1;
          }
        }
        const nextHud: LiveHudState = {
          mode: sim.mode,
          introTimer: sim.introTimer,
          aliveCount: sim.aliveCount,
          blueGems: sim.blueGems,
          redGems: sim.redGems,
          countdownTeam: sim.countdownTeam,
          countdownSec: Math.ceil(sim.countdownSec),
          blueGoals: sim.blueGoals,
          redGoals: sim.redGoals,
          overtimeActive: sim.overtimeActive,
          knockoutRoundsBlue: sim.knockoutRoundsBlue,
          knockoutRoundsRed: sim.knockoutRoundsRed,
          knockoutRoundNum: sim.knockoutRoundNum,
          knockoutBlueAlive,
          knockoutRedAlive,
          knockoutGasInSec: sim.mode === 'knockout' ? Math.max(0, Math.ceil(35 - sim.knockoutRoundElapsed)) : 0,
          blueSafePct: bSafe ? Math.ceil((bSafe.hp / Math.max(1, bSafe.maxHp)) * 100) : 0,
          redSafePct: rSafe ? Math.ceil((rSafe.hp / Math.max(1, rSafe.maxHp)) * 100) : 0,
          matchTimerSec: Math.ceil(sim.matchTimerSec),
          hpRatio: local.hp / Math.max(1, local.maxHp),
          ammo: Math.round(local.ammo * 20) / 20,
          superCharge: Math.round(local.superCharge),
          hyperCharge: Math.round(local.hyperCharge),
          hyperTimer: Number(local.hyperTimer.toFixed(1)),
          superReadyBannerTtl: sim.superReadyBannerTtl,
          gadgetsLeft: local.gadgetsLeft,
          gadgetCooldown: Math.ceil(local.gadgetCooldown),
          brawlerId: local.brawlerId,
          alive: local.alive,
          respawnTimer: Math.ceil(local.respawnTimer),
          powerCubes: local.powerCubes,
          kills: local.kills,
          banner: sim.banner ? { text: sim.banner.text, sub: sim.banner.sub, color: sim.banner.color } : null,
          multiKillBanner: sim.multiKillBanner
            ? { text: sim.multiKillBanner.text, color: sim.multiKillBanner.color }
            : null,
          killFeed: [...sim.killFeed],
        };
        if (!isSameHudState(prevHudRef.current, nextHud)) {
          prevHudRef.current = nextHud;
          setHud(nextHud);
        }
      }

      input.endFrame();
    };

    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', onWinResize);
      input.detach();
      simRef.current = null;
      prevHudRef.current = null;
      clearMapArtCaches();
    };
  }, [activeMatch, applyMatchRewards]);

  const handleExitMatch = useCallback(() => {
    if (mpRoomRef.current && activeMatch?.isHost) {
      mpClientRef.current?.send({ type: 'return_lobby' });
    }
    setActiveMatch(null);
    setResult(null);
  }, [activeMatch?.isHost]);

  const handleToggleMute = useCallback(() => {
    setMuted(brawlAudio.toggleMute());
  }, []);

  const handleToggleChat = useCallback(() => {
    setMatchChatOpen((v) => !v);
  }, []);

  const handleNextSpectate = useCallback(() => {
    spectateIndexRef.current += 1;
  }, []);

  const handleSendChat = useCallback((text: string) => {
    mpClientRef.current?.sendChat(text);
  }, []);

  const handleSendEmote = useCallback((em: string) => {
    mpClientRef.current?.sendEmote(em);
  }, []);

  const handleQueuePin = useCallback((kind: BrawlPinKind) => {
    queuedPinRef.current = kind;
  }, []);

  const handleQueueAutoFire = useCallback(() => {
    queuedAutoFireRef.current = true;
  }, []);

  const handleQueueAutoSuper = useCallback(() => {
    queuedAutoSuperRef.current = true;
  }, []);

  const handleQueueAutoGadget = useCallback(() => {
    queuedAutoGadgetRef.current = true;
  }, []);

  const handleQueueHyper = useCallback(() => {
    queuedHyperRef.current = true;
  }, []);

  if (!activeMatch) {
    return (
      <BrawlLobby
        save={save}
        onUpdateSave={setSave}
        onStartSolo={(mode, brawlerId, playerName, difficulty) => {
          rewardedRef.current = false;
          setResult(null);
          setActiveMatch({
            isHost: true,
            config: {
              mode,
              playerId: 'local_player',
              playerName,
              playerBrawler: brawlerId,
              playerLevel: save.brawlerLevels[brawlerId] ?? 1,
              playerHasStarPower: hasStarPowerUnlocked(save, brawlerId),
              botDifficulty: difficulty,
              isMultiplayer: false,
            },
          });
        }}
        mpClient={mpClientRef.current!}
        mpConnected={mpConnected}
        mpPlayerId={mpPlayerId}
        mpPingMs={mpPingMs}
        mpRoom={mpRoom}
        mpIsSpectator={mpIsSpectator}
        mpChat={mpChat}
        autoOpenMp={autoOpenMp}
        mpPublicRooms={mpPublicRooms}
        mpLocalHost={mpLocalHost}
        mpError={mpError}
        onOpenMpTab={ensureMpConnected}
      />
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0a1438] select-none">
      <canvas ref={canvasRef} className="block h-full w-full cursor-crosshair" />

      {mpRoom && (
        <MpReconnectBanner
          reconnecting={!mpConnected && mpReconnectAttempt > 0}
          attempt={mpReconnectAttempt}
          onRetryNow={() => mpClientRef.current?.retryNow()}
          hostMigratedName={mpHostMigratedName}
          botTakeoverNames={Object.values(mpBotTakeovers)}
        />
      )}

      {hud && !result && (
        <MatchHudOverlay
          hud={hud}
          isMultiplayer={activeMatch.config.isMultiplayer}
          isSpectator={Boolean(activeMatch.isSpectator)}
          muted={muted}
          mpPingMs={mpPingMs}
          mpConnected={mpConnected}
          matchChatOpen={matchChatOpen}
          mpChat={mpChat}
          emoteToast={emoteToast}
          onExit={handleExitMatch}
          onToggleMute={handleToggleMute}
          onToggleChat={handleToggleChat}
          onNextSpectate={handleNextSpectate}
          onSendChat={handleSendChat}
          onSendEmote={handleSendEmote}
          onQueuePin={handleQueuePin}
          onQueueAutoFire={handleQueueAutoFire}
          onQueueAutoSuper={handleQueueAutoSuper}
          onQueueAutoGadget={handleQueueAutoGadget}
          onQueueHyper={handleQueueHyper}
        />
      )}

      {/* === 2-STAGE BRAWL STARS POST-MATCH MVP & REWARDS SCREEN === */}
      {result && (
        <PostMatchScreen
          result={result}
          save={save}
          isMultiplayer={activeMatch.config.isMultiplayer}
          isSpectator={Boolean(activeMatch.isSpectator)}
          rematchVotes={mpRoom?.rematchVotes?.length ?? 0}
          rematchTotal={mpRoom ? mpRoom.players.filter((p) => p.connected !== false).length : 0}
          hasVotedRematch={Boolean(mpRoom?.rematchVotes?.includes(mpPlayerId))}
          onOpenStarrDrop={() => setOpenRewardStarr(true)}
          onReplay={() => {
            if (activeMatch.config.isMultiplayer) {
              mpClientRef.current?.voteRematch();
              return;
            }
            const prevCfg = { ...activeMatch.config };
            rewardedRef.current = false;
            setResult(null);
            setActiveMatch(null);
            if (replayTimerRef.current !== null) window.clearTimeout(replayTimerRef.current);
            replayTimerRef.current = window.setTimeout(() => {
              replayTimerRef.current = null;
              setActiveMatch({ isHost: true, config: prevCfg });
            }, 20);
          }}
          onExit={handleExitMatch}
        />
      )}

      {openRewardStarr && save.pendingStarrDrops > 0 && (
        <StarrDropModal
          save={save}
          onClaimed={(next) => setSave(next)}
          onClose={() => setOpenRewardStarr(false)}
        />
      )}
    </div>
  );
};
