import React, { useEffect, useRef } from 'react';
import { Clock, Skull, ShoppingCart } from 'lucide-react';
import { DUST2, getBombsiteAt, getCalloutLabel } from '../dust2Data';
import type {
  CrosshairSettings,
  StrikeGameState,
  StrikePlayer,
  WeaponId,
} from '../types';
import { ALL_GRENADE_IDS, GRENADES, WEAPONS } from '../weapons';
import { MpPingBadge } from '../../../components/MpRoomTools';
import {
  BlindKillIcon,
  Cs2WeaponIcon,
  CtCrestIcon,
  HeadshotIcon,
  OperatorSilhouette,
  SmokeKillIcon,
  TCrestIcon,
  WallbangIcon,
} from './Cs2Icons';

interface StrikeHudProps {
  state: StrikeGameState;
  localPlayer: StrikePlayer;
  spectatingPlayer?: StrikePlayer | null;
  multiKill?: { streak: number; at: number; headshot: boolean } | null;
  crosshair: CrosshairSettings;
  pointerLocked: boolean;
  showScoreboard: boolean;
  showRadio: boolean;
  hitmarkerAt: number;
  hitmarkerHead: boolean;
  isMultiplayer: boolean;
  mpConnected: boolean;
  mpPingMs: number | null;
  mpP2PActive?: boolean;
  onRequestLock: () => void;
  onOpenBuyMenu: () => void;
  onOpenSettings: () => void;
  onLeaveLobby: () => void;
  onRadioSelect: (code: string) => void;
}

/**
 * Exact Counter-Strike 2 Square Tactical Panorama Radar (Top-Left)
 * Multi-elevation Dust II floor contrast, local FOV cone wedge, C4 pulse, smokes & firing pings.
 */
const Cs2Dust2Radar: React.FC<{ state: StrikeGameState; me: StrikePlayer }> = ({ state, me }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const size = 176;
    ctx.clearRect(0, 0, size, size);

    ctx.save();
    // Clean CS2 square dark tactical backdrop
    ctx.fillStyle = 'rgba(13, 18, 25, 0.84)';
    ctx.fillRect(0, 0, size, size);

    const scale = 2.15;
    const cx = size / 2;
    const cy = size / 2;

    // Subtle tactical radar grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    for (let g = 22; g < size; g += 22) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }

    ctx.translate(cx, cy);
    ctx.rotate(me.yaw);

    const drawRect = (x0: number, x1: number, z0: number, z1: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect((x0 - me.x) * scale, (z0 - me.z) * scale, (x1 - x0) * scale, (z1 - z0) * scale);
    };

    // Base playable terrain & elevation-shaded Dust II platforms (higher platforms brighter like CS2 radar!)
    drawRect(-40, 40, -40, 40, 'rgba(62, 70, 78, 0.45)');
    for (const p of DUST2.platforms) {
      if (p.id === 'base_ground') continue;
      const alpha = p.y1 >= 2.6 ? 0.56 : p.y1 >= 1.5 ? 0.44 : 0.34;
      drawRect(p.x0, p.x1, p.z0, p.z1, `rgba(176, 162, 138, ${alpha})`);
    }
    for (const r of DUST2.ramps) {
      drawRect(r.x0, r.x1, r.z0, r.z1, 'rgba(196, 182, 152, 0.48)');
    }
    // Walls, wooden double doors & cover crates
    for (const w of DUST2.walls) {
      drawRect(
        w.x0,
        w.x1,
        w.z0,
        w.z1,
        w.mat === 'wood_door'
          ? '#6ea8e6'
          : w.mat === 'wood_crate'
            ? '#9a7b4f'
            : '#1c242e',
      );
    }

    // Bombsite A & B dashed/tinted CS2 radar zones
    for (const siteKey of ['A', 'B'] as const) {
      const b = DUST2.bombsites[siteKey];
      const rx = (b.minX - me.x) * scale;
      const ry = (b.minZ - me.z) * scale;
      const rw = (b.maxX - b.minX) * scale;
      const rh = (b.maxZ - b.minZ) * scale;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.save();
      ctx.translate((b.center[0] - me.x) * scale, (b.center[2] - me.z) * scale);
      ctx.rotate(-me.yaw);
      ctx.fillStyle = '#fca5a5';
      ctx.font = '700 13px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(siteKey, 0, 0);
      ctx.restore();
    }

    // Active CS2 Smoke Clouds
    for (const sm of state.smokes) {
      ctx.fillStyle = 'rgba(218, 226, 236, 0.62)';
      ctx.beginPath();
      ctx.arc((sm.x - me.x) * scale, (sm.z - me.z) * scale, sm.radius * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Teammates & Spotted/Firing Enemies
    for (const p of state.players) {
      if (!p.alive || p.id === me.id) continue;
      const isMate = state.mode !== 'deathmatch' && p.team === me.team;
      const dist = Math.hypot(p.x - me.x, p.z - me.z);
      const recentlyFired = state.simTime - p.lastShotAt < 1.25;
      if (!isMate && dist > 16 && !recentlyFired) continue;
      const px = (p.x - me.x) * scale;
      const py = (p.z - me.z) * scale;
      ctx.fillStyle = isMate ? (p.team === 'ct' ? '#6ea8e6' : '#e5a94c') : '#ef4444';
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(px, py, isMate ? 3.8 : 4.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Planted C4 pulsing CS2 bomb marker
    if (state.c4) {
      const bx = (state.c4.x - me.x) * scale;
      const by = (state.c4.z - me.z) * scale;
      const pulse = 5 + Math.sin(state.simTime * 11) * 1.8;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.beginPath();
      ctx.arc(bx, by, pulse + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // CS2 Local Player FOV Cone Wedge (facing UP)
    const fovGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34);
    fovGrad.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
    fovGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = fovGrad;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 34, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fill();

    // Crisp local player white arrow
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0b0f14';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6.5);
    ctx.lineTo(cx + 4.8, cy + 5.2);
    ctx.lineTo(cx, cy + 2.4);
    ctx.lineTo(cx - 4.8, cy + 5.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }, [state, me]);

  return (
    <canvas
      ref={ref}
      width={176}
      height={176}
      className="block border border-white/20 shadow-[0_8px_24px_rgba(0,0,0,0.65)]"
    />
  );
};

export const StrikeHud: React.FC<StrikeHudProps> = ({
  state,
  localPlayer,
  spectatingPlayer,
  multiKill,
  crosshair,
  pointerLocked,
  showScoreboard,
  showRadio,
  hitmarkerAt,
  hitmarkerHead,
  isMultiplayer,
  mpConnected,
  mpPingMs,
  mpP2PActive,
  onRequestLock,
  onOpenBuyMenu,
  onOpenSettings,
  onLeaveLobby,
  onRadioSelect,
}) => {
  const remaining = Math.max(0, state.phaseEndsAt - state.simTime);
  const mins = Math.floor(remaining / 60);
  const secs = Math.floor(remaining % 60);
  const timeStr = `${mins}:${secs.toString().padStart(2, '0')}`;
  const callout = getCalloutLabel(localPlayer.x, localPlayer.z);
  const inSite = getBombsiteAt(localPlayer.x, localPlayer.y, localPlayer.z);

  const isCt = localPlayer.team === 'ct';
  const teamAccent = isCt ? '#6ea8e6' : '#e5a94c';

  const activeWepId: WeaponId =
    localPlayer.activeSlot === 'primary' && localPlayer.primary
      ? localPlayer.primary
      : localPlayer.activeSlot === 'secondary' && localPlayer.secondary
        ? localPlayer.secondary
        : 'knife';
  const activeWep = WEAPONS[activeWepId];
  const magAmmo = localPlayer.ammoInMag[activeWepId] ?? 0;
  const resAmmo = localPlayer.ammoReserve[activeWepId] ?? 0;
  const isReloading = localPlayer.reloadingUntil > state.simTime;
  const reloadProgress =
    isReloading && activeWep.reloadSec > 0
      ? Math.max(0, Math.min(1, 1 - (localPlayer.reloadingUntil - state.simTime) / activeWep.reloadSec))
      : 0;

  // Dynamic CS2 Crosshair bloom + Follow Recoil tracking
  const moveSpeed = Math.hypot(localPlayer.vx, localPlayer.vz);
  const effMove = Math.max(0, moveSpeed - 0.55);
  const dynBloom = crosshair.dynamic
    ? Math.round(effMove * 2.2 + Math.min(18, localPlayer.sprayIndex * 1.9) + (localPlayer.grounded ? 0 : 12))
    : 0;
  const gap = crosshair.gap + dynBloom;
  const followX = crosshair.followRecoil ? Math.round(-(localPlayer.aimPunchYaw ?? 0) * 520) : 0;
  const followY = crosshair.followRecoil ? Math.round(-(localPlayer.aimPunchPitch ?? 0) * 520) : 0;

  const ctPlayers = state.players.filter((p) => p.team === 'ct');
  const tPlayers = state.players.filter((p) => p.team === 't');
  const showHitmarker = state.simTime - hitmarkerAt < 0.16;
  const hurtFlash = Math.max(0, 1 - (state.simTime - localPlayer.lastHitAt) / 0.35);

  // Recent kills by local player for iconic CS2 Bottom-Center Kill Cards!
  const recentMyKills = state.killFeed
    .filter((k) => k.killerId === localPlayer.id && state.simTime - k.ts < 45)
    .slice(0, 5);
  const displayKillCards = Math.min(
    5,
    state.mode === 'deathmatch' ? recentMyKills.length : localPlayer.roundKills ?? recentMyKills.length,
  );
  const showMultiKill = Boolean(multiKill && state.simTime - multiKill.at < 2.6 && multiKill.streak >= 2);
  const multiKillLabel =
    multiKill?.streak === 2
      ? 'İKİLİ ELEME!'
      : multiKill?.streak === 3
        ? 'ÜÇLÜ ELEME!'
        : multiKill?.streak === 4
          ? 'DÖRTLÜ ELEME!'
          : (multiKill?.streak ?? 0) >= 5
            ? '★ ACE! ★'
            : '';

  const c4Remaining = state.c4 ? Math.max(0, state.c4.explodeAt - state.simTime) : null;
  const c4Urgent = c4Remaining !== null && c4Remaining < 10;
  const isSilencerToggling = localPlayer.silencerToggleUntil > state.simTime;
  const deathAge = !localPlayer.alive ? state.simTime - localPlayer.deathAt : 99;
  const showDeathCard = !localPlayer.alive && Boolean(localPlayer.deathImpulse) && deathAge < 5.0;

  const c4NearbyDefuse =
    localPlayer.team === 'ct' &&
    state.c4 &&
    Math.hypot(state.c4.x - localPlayer.x, state.c4.z - localPlayer.z) < 2.5;

  const canShowBuyHint =
    localPlayer.alive && (state.phase === 'freeze' || state.mode === 'deathmatch');

  // Round MVP for Round-End CS2 Banner (prefer real simulation roundMvp)
  const mvpCandidate = [...state.players]
    .filter((p) => (state.roundWinner ? p.team === state.roundWinner : true))
    .sort((a, b) => b.kills - a.kills || b.damageDealt - a.damageDealt)[0];

  return (
    <div className="cs2-font pointer-events-none absolute inset-0 select-none overflow-hidden text-white">
      {/* Low-HP & Damage Vignette */}
      {(hurtFlash > 0.02 || (localPlayer.alive && localPlayer.hp <= 25)) && (
        <div
          className="absolute inset-0 transition-opacity"
          style={{
            background:
              'radial-gradient(circle, transparent 54%, rgba(210, 28, 28, 0.52) 100%)',
            opacity: Math.max(hurtFlash * 0.85, localPlayer.hp <= 25 ? 0.42 : 0),
          }}
        />
      )}

      {/* AWP Dual-Stage Sniper Scope Overlay (Authentic thin CS2 mil-dot crosshair) */}
      {localPlayer.alive && localPlayer.scopeLevel > 0 && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, transparent 37%, rgba(0,0,0,0.97) 43%, #000 100%)',
            }}
          />
          <div className="absolute inset-x-0 top-1/2 h-[1px] -translate-y-1/2 bg-black/95" />
          <div className="absolute inset-y-0 left-1/2 w-[1px] -translate-x-1/2 bg-black/95" />
          <div className="h-1 w-1 rounded-full bg-red-500 shadow-[0_0_6px_#ef4444]" />
          <div className="absolute bottom-24 border border-white/15 bg-black/75 px-3 py-0.5 font-mono text-xs tracking-widest text-slate-200">
            {localPlayer.scopeLevel === 2 ? '5.0×' : '2.25×'}
          </div>
        </div>
      )}

      {/* Flashbang Whiteout Overlay */}
      {localPlayer.flashStrength > 0.02 && (
        <div
          className="absolute inset-0 bg-white"
          style={{ opacity: Math.min(0.98, localPlayer.flashStrength) }}
        />
      )}

      {/* ================================================================
          1. TOP-CENTER: AUTHENTIC CS2 MATCH SCORE & OPERATOR AVATAR STRIP
      ================================================================ */}
      <div className="absolute top-2.5 left-1/2 flex -translate-x-1/2 items-start gap-1.5">
        {/* CT Operator Portrait Cards (Left Wing) */}
        <div className="flex items-start gap-1">
          {ctPlayers.map((p) => {
            const hpPct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
            return (
              <div
                key={p.id}
                className={`relative flex h-12 w-10 flex-col items-center justify-between overflow-hidden border transition-all ${
                  p.alive
                    ? p.id === localPlayer.id
                      ? 'border-white/70 bg-[#142030]/88 shadow-[0_0_10px_rgba(110,168,230,0.35)]'
                      : 'border-[#6ea8e6]/35 bg-[#0e1621]/82'
                    : 'h-10 border-white/10 bg-black/55 opacity-45'
                }`}
              >
                <div className="h-[2px] w-full bg-[#6ea8e6]" />
                {p.alive ? (
                  <OperatorSilhouette team="ct" className="h-7 w-7 text-[#9bc6f2]" />
                ) : (
                  <Skull className="my-auto h-4 w-4 text-slate-400" />
                )}
                {p.alive && (
                  <div className="h-[3px] w-full bg-black/70">
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${hpPct}%`,
                        backgroundColor: hpPct > 50 ? '#6ea8e6' : hpPct > 25 ? '#facc15' : '#ef4444',
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Center CS2 Timer + Split Score Block */}
        <div className="flex flex-col items-center">
          <div className="cs2-glass flex min-w-[94px] flex-col overflow-hidden border border-white/20 shadow-2xl">
            <div
              className={`flex h-7 items-center justify-center border-b border-white/15 px-3 ${
                c4Urgent ? 'bg-[#ef4444]/35' : 'bg-black/45'
              }`}
            >
              {state.c4 ? (
                <div
                  className={`flex items-center gap-1.5 ${
                    c4Urgent ? 'animate-bounce text-[#fecaca]' : 'animate-pulse text-[#ef4444]'
                  }`}
                >
                  <Cs2WeaponIcon id="c4" className="h-4 w-5" />
                  <span className="text-sm font-extrabold tracking-wider">
                    {c4Urgent ? 'C4!' : 'C4'}
                  </span>
                </div>
              ) : (
                <span
                  className={`text-lg leading-none font-extrabold tracking-wider tabular-nums ${
                    state.phase === 'freeze'
                      ? 'text-[#facc15]'
                      : remaining < 15
                        ? 'text-[#ef4444]'
                        : 'text-white'
                  }`}
                >
                  {timeStr}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 text-center">
              <div className="border-r border-white/10 bg-[#6ea8e6]/22 py-0.5 text-lg leading-tight font-black text-[#8ec5ff] tabular-nums">
                {state.ctScore}
              </div>
              <div className="bg-[#e5a94c]/22 py-0.5 text-lg leading-tight font-black text-[#f5c774] tabular-nums">
                {state.tScore}
              </div>
            </div>
          </div>
          {state.overtime && (
            <div className="mt-1 border border-amber-400/50 bg-black/80 px-2 py-0.5 text-[10px] font-black tracking-[0.18em] text-amber-300 uppercase">
              UZATMA (OT)
            </div>
          )}
        </div>

        {/* T Operator Portrait Cards (Right Wing) */}
        <div className="flex items-start gap-1">
          {tPlayers.map((p) => {
            const hpPct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
            return (
              <div
                key={p.id}
                className={`relative flex h-12 w-10 flex-col items-center justify-between overflow-hidden border transition-all ${
                  p.alive
                    ? p.id === localPlayer.id
                      ? 'border-white/70 bg-[#292014]/88 shadow-[0_0_10px_rgba(229,169,76,0.35)]'
                      : 'border-[#e5a94c]/35 bg-[#1b1610]/82'
                    : 'h-10 border-white/10 bg-black/55 opacity-45'
                }`}
              >
                <div className="h-[2px] w-full bg-[#e5a94c]" />
                {p.alive ? (
                  <OperatorSilhouette team="t" className="h-7 w-7 text-[#f2c97d]" />
                ) : (
                  <Skull className="my-auto h-4 w-4 text-slate-400" />
                )}
                {p.alive && (
                  <div className="h-[3px] w-full bg-black/70">
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${hpPct}%`,
                        backgroundColor: hpPct > 50 ? '#e5a94c' : hpPct > 25 ? '#facc15' : '#ef4444',
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ================================================================
          2. TOP-LEFT: AUTHENTIC CS2 SQUARE RADAR + LOCATION CALLOUT STRIP
      ================================================================ */}
      <div className="absolute top-3 left-3 flex flex-col items-start">
        <div className="flex w-[176px] items-center justify-between border-x border-t border-white/20 bg-black/70 px-2 py-0.5 text-[11px] font-bold tracking-wider uppercase text-slate-200">
          <span className="truncate">{callout}</span>
          <span className="text-[10px] text-slate-400">
            {state.mode === 'deathmatch' ? 'DM' : `R${state.roundNumber}`}
          </span>
        </div>
        <Cs2Dust2Radar state={state} me={localPlayer} />
        {isMultiplayer && (
          <div className="mt-1 flex items-center gap-1">
            <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />
            {mpP2PActive && (
              <span className="border border-emerald-400/50 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-black tracking-wider text-emerald-300 uppercase">
                ⚡ P2P
              </span>
            )}
          </div>
        )}
      </div>

      {/* ================================================================
          3. TOP-RIGHT: AUTHENTIC CS2 SILHOUETTE KILLFEED (ASSISTS + RED BORDER!)
      ================================================================ */}
      <div className="absolute top-3 right-3 flex flex-col items-end gap-1">
        {state.killFeed.map((kf) => {
          const isMeInvolved =
            kf.killerId === localPlayer.id ||
            kf.victimId === localPlayer.id ||
            kf.assisterName === localPlayer.name;
          return (
            <div
              key={kf.id}
              className={`flex items-center gap-1.5 border px-2.5 py-1 text-sm font-bold tracking-wide shadow-lg backdrop-blur-sm ${
                isMeInvolved
                  ? 'border-[#ef4444] bg-black/78 shadow-[0_0_10px_rgba(239,68,68,0.35)]'
                  : 'border-white/10 bg-black/62'
              }`}
            >
              <span className={kf.killerTeam === 'ct' ? 'text-[#8ec5ff]' : 'text-[#f5c774]'}>
                {kf.killerName}
              </span>
              {kf.assisterName && (
                <>
                  <span className="text-xs text-slate-400">+</span>
                  {kf.flashAssist && <BlindKillIcon className="h-3.5 w-3.5 text-amber-200" />}
                  <span className={kf.assisterTeam === 'ct' ? 'text-[#8ec5ff]' : 'text-[#f5c774]'}>
                    {kf.assisterName}
                  </span>
                </>
              )}
              <Cs2WeaponIcon id={kf.weapon} className="mx-0.5 h-4 w-auto max-w-[54px] text-white/95" />
              {kf.wallbang && <WallbangIcon className="h-3.5 w-3.5 text-white/90" />}
              {kf.throughSmoke && <SmokeKillIcon className="h-3.5 w-3.5 text-slate-200" />}
              {kf.blindKill && <BlindKillIcon className="h-3.5 w-3.5 text-amber-200" />}
              {kf.headshot && <HeadshotIcon className="h-3.5 w-3.5 text-white" />}
              <span className={kf.victimTeam === 'ct' ? 'text-[#8ec5ff]' : 'text-[#f5c774]'}>
                {kf.victimName}
              </span>
            </div>
          );
        })}
      </div>

      {/* ================================================================
          4. UPPER-CENTER BANNERS: FREEZE TIME / CS2 ROUND WINNER & MVP / RADIO
      ================================================================ */}
      <div className="absolute top-20 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
        {state.phase === 'freeze' && (
          <div className="cs2-glass flex items-center gap-2.5 border-y border-[#e5a94c]/70 px-6 py-1.5 text-sm font-bold tracking-[0.14em] uppercase text-[#f7d486]">
            <ShoppingCart className="h-4 w-4" />
            SATIN ALMA SÜRESİ — [B] MENÜSÜNÜ AÇ
          </div>
        )}

        {(state.phase === 'round_end' || state.phase === 'halftime') && state.roundEndReason && (
          <div
            className="cs2-glass-strong flex min-w-[440px] flex-col items-center border-y-2 px-10 py-3.5 text-center shadow-2xl"
            style={{
              borderColor:
                state.roundWinner === 'ct'
                  ? '#6ea8e6'
                  : state.roundWinner === 't'
                    ? '#e5a94c'
                    : '#ffffff',
            }}
          >
            <div className="flex items-center gap-3">
              {state.roundWinner === 'ct' ? (
                <CtCrestIcon className="h-8 w-8 text-[#6ea8e6]" />
              ) : state.roundWinner === 't' ? (
                <TCrestIcon className="h-8 w-8 text-[#e5a94c]" />
              ) : null}
              <div
                className="text-2xl font-black tracking-[0.12em] uppercase"
                style={{
                  color:
                    state.roundWinner === 'ct'
                      ? '#8ec5ff'
                      : state.roundWinner === 't'
                        ? '#f5c774'
                        : '#ffffff',
                }}
              >
                {state.roundWinner === 'ct'
                  ? 'ANTİ-TERÖRİSTLER KAZANDI'
                  : state.roundWinner === 't'
                    ? 'TERÖRİSTLER KAZANDI'
                    : 'DEVRE ARASI'}
              </div>
            </div>
            <div className="mt-0.5 text-xs font-semibold tracking-wider text-slate-300 uppercase">
              {state.roundEndReason}
            </div>
            {state.phase === 'round_end' && (state.roundMvp || mvpCandidate) && (
              <div className="mt-2 border-t border-white/15 pt-1.5 text-xs font-bold tracking-widest text-amber-300 uppercase">
                ★ EDO (MVP):{' '}
                {state.roundMvp
                  ? `${state.roundMvp.playerName} — ${state.roundMvp.reason}`
                  : `${mvpCandidate?.name} — ${mvpCandidate?.kills} ÖLDÜRME / ${mvpCandidate?.damageDealt} HASAR`}
              </div>
            )}
          </div>
        )}

        {state.radioBanner && (
          <div className="cs2-glass border-l-2 border-[#6ea8e6] px-4 py-1 text-xs font-bold tracking-wider text-slate-100 uppercase">
            {state.radioBanner.from}: &ldquo;{state.radioBanner.text}&rdquo;
          </div>
        )}
      </div>

      {/* ================================================================
          5. DYNAMIC CS2 CROSSHAIR WITH FOLLOW-RECOIL & HITMARKER
      ================================================================ */}
      {localPlayer.alive && localPlayer.scopeLevel === 0 && (
        <div
          className="absolute top-1/2 left-1/2"
          style={{
            transform: `translate(calc(-50% + ${followX}px), calc(-50% + ${followY}px))`,
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: -crosshair.thickness / 2,
              bottom: gap,
              width: crosshair.thickness,
              height: crosshair.size,
              backgroundColor: crosshair.color,
              boxShadow: crosshair.outline ? '0 0 0 1px rgba(0,0,0,0.85)' : undefined,
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: -crosshair.thickness / 2,
              top: gap,
              width: crosshair.thickness,
              height: crosshair.size,
              backgroundColor: crosshair.color,
              boxShadow: crosshair.outline ? '0 0 0 1px rgba(0,0,0,0.85)' : undefined,
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: -crosshair.thickness / 2,
              right: gap,
              width: crosshair.size,
              height: crosshair.thickness,
              backgroundColor: crosshair.color,
              boxShadow: crosshair.outline ? '0 0 0 1px rgba(0,0,0,0.85)' : undefined,
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: -crosshair.thickness / 2,
              left: gap,
              width: crosshair.size,
              height: crosshair.thickness,
              backgroundColor: crosshair.color,
              boxShadow: crosshair.outline ? '0 0 0 1px rgba(0,0,0,0.85)' : undefined,
            }}
          />
          {crosshair.dot && (
            <div
              style={{
                position: 'absolute',
                left: -crosshair.thickness / 2,
                top: -crosshair.thickness / 2,
                width: crosshair.thickness,
                height: crosshair.thickness,
                backgroundColor: crosshair.color,
              }}
            />
          )}
          {showHitmarker && (
            <div className="absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2">
              <div
                className={`h-5 w-5 rotate-45 border-2 transition-transform ${
                  hitmarkerHead ? 'scale-125 border-[#ef4444]' : 'border-white'
                }`}
              />
            </div>
          )}
        </div>
      )}

      {/* ================================================================
          6. CONTEXTUAL PROMPTS (PLANT / DEFUSE / RELOAD / SPECTATE)
      ================================================================ */}
      <div className="absolute bottom-24 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {localPlayer.alive && localPlayer.plantingProgress > 0 && (
          <div className="cs2-glass-strong w-64 border border-[#e5a94c]/70 px-3 py-2 text-center">
            <div className="mb-1 text-xs font-extrabold tracking-[0.14em] uppercase text-[#f5c774]">
              C4 KURULUYOR...
            </div>
            <div className="h-1.5 w-full bg-white/15">
              <div
                className="h-full bg-[#e5a94c]"
                style={{ width: `${Math.round(localPlayer.plantingProgress * 100)}%` }}
              />
            </div>
          </div>
        )}
        {localPlayer.alive && localPlayer.defusingProgress > 0 && (
          <div className="cs2-glass-strong w-64 border border-[#6ea8e6]/70 px-3 py-2 text-center">
            <div className="mb-1 text-xs font-extrabold tracking-[0.14em] uppercase text-[#8ec5ff]">
              C4 İMHA EDİLİYOR {localPlayer.hasDefuseKit ? '(KİT — 5s)' : '(10s)'}
            </div>
            <div className="h-1.5 w-full bg-white/15">
              <div
                className="h-full bg-[#6ea8e6]"
                style={{ width: `${Math.round(localPlayer.defusingProgress * 100)}%` }}
              />
            </div>
          </div>
        )}
        {localPlayer.alive && localPlayer.hasC4 && inSite && !state.c4 && localPlayer.plantingProgress === 0 && (
          <div className="border-l-2 border-[#e5a94c] bg-black/80 px-4 py-1 text-xs font-extrabold tracking-widest uppercase text-[#f5c774]">
            [{inSite} BÖLGESİ] C4 KURMAK İÇİN [E] BASILI TUT
          </div>
        )}
        {localPlayer.alive && c4NearbyDefuse && localPlayer.defusingProgress === 0 && (
          <div className="border-l-2 border-[#6ea8e6] bg-black/80 px-4 py-1 text-xs font-extrabold tracking-widest uppercase text-[#8ec5ff]">
            C4 İMHA ETMEK İÇİN [E] BASILI TUT
          </div>
        )}
        {showMultiKill && (
          <div
            className="border-y-2 px-6 py-1 text-center shadow-2xl backdrop-blur-sm"
            style={{
              borderColor: (multiKill?.streak ?? 0) >= 5 ? '#facc15' : '#ef4444',
              background:
                (multiKill?.streak ?? 0) >= 5
                  ? 'linear-gradient(90deg, transparent, rgba(234,179,8,0.34), transparent)'
                  : 'linear-gradient(90deg, transparent, rgba(239,68,68,0.32), transparent)',
            }}
          >
            <div className="text-xl font-black tracking-[0.2em] text-white uppercase drop-shadow">
              {multiKillLabel}
            </div>
          </div>
        )}
        {localPlayer.alive && isReloading && (
          <div className="w-44 bg-black/75 px-3 py-1 text-center">
            <div className="mb-1 text-[11px] font-bold tracking-[0.16em] uppercase text-slate-200">
              ŞARJÖR DEĞİŞTİRİLİYOR
            </div>
            <div className="h-1 w-full bg-white/15">
              <div className="h-full bg-white" style={{ width: `${Math.round(reloadProgress * 100)}%` }} />
            </div>
          </div>
        )}
        {localPlayer.alive && isSilencerToggling && (
          <div className="w-48 bg-black/80 px-3 py-1 text-center">
            <div className="text-[11px] font-bold tracking-[0.16em] uppercase text-amber-200">
              {localPlayer.silencerAttached ? 'SUSTURUCU TAKILIYOR...' : 'SUSTURUCU ÇIKARILIYOR...'}
            </div>
          </div>
        )}
        {/* CS2 Death-Cam Killer Card */}
        {showDeathCard && localPlayer.deathImpulse && (
          <div
            className="cs2-glass-strong flex min-w-[340px] items-center justify-between gap-4 border-l-4 px-4 py-2.5 shadow-2xl"
            style={{
              borderLeftColor: localPlayer.deathImpulse.killerTeam === 'ct' ? '#6ea8e6' : '#e5a94c',
            }}
          >
            <div className="flex flex-col">
              <span className="text-[10px] font-bold tracking-[0.18em] text-rose-300 uppercase">
                SENİ ÖLDÜREN
              </span>
              <span
                className={`text-xl leading-tight font-black tracking-wide ${
                  localPlayer.deathImpulse.killerTeam === 'ct' ? 'text-[#8ec5ff]' : 'text-[#f5c774]'
                }`}
              >
                {localPlayer.deathImpulse.killerName}
              </span>
              <span className="text-xs font-bold tracking-wider text-slate-300 uppercase">
                {localPlayer.deathImpulse.killerDmg} HASAR ({localPlayer.deathImpulse.killerHits} İSABET)
              </span>
            </div>
            <div className="flex items-center gap-2 border-l border-white/15 pl-3">
              <Cs2WeaponIcon id={localPlayer.deathImpulse.weapon} className="h-7 w-auto max-w-[84px] text-white" />
              {localPlayer.deathImpulse.hitZone === 'head' && (
                <HeadshotIcon className="h-5 w-5 text-[#ef4444]" />
              )}
            </div>
          </div>
        )}
        {!localPlayer.alive && (
          <div className="cs2-glass-strong flex items-center gap-4 border-y border-white/20 px-5 py-1.5 text-xs font-bold tracking-[0.14em] uppercase text-slate-200">
            {state.mode === 'deathmatch' ? (
              <span>
                ELENDİN — {Math.max(0, Math.ceil(localPlayer.respawnAt - state.simTime))} SN İÇİNDE DOĞACAKSIN
              </span>
            ) : spectatingPlayer ? (
              <>
                <span className={spectatingPlayer.team === 'ct' ? 'text-[#8ec5ff]' : 'text-[#f5c774]'}>
                  İZLENEN: {spectatingPlayer.name}
                </span>
                <span className="text-slate-300">+{spectatingPlayer.hp} HP</span>
                <span className="text-[#86efac]">${spectatingPlayer.money}</span>
                <span className="border-l border-white/20 pl-3 text-[11px] text-slate-400">
                  [SPACE / SOL TIK] SONRAKİ OYUNCU
                </span>
              </>
            ) : (
              <span>İZLEYİCİ MODU — YENİ RAUND BEKLENİYOR</span>
            )}
          </div>
        )}
      </div>

      {/* ================================================================
          7. BOTTOM-LEFT: CS2 CASH, BUY-ZONE & GEAR BADGE
      ================================================================ */}
      <div className="absolute bottom-3 left-3 flex flex-col items-start gap-1">
        {canShowBuyHint && (
          <div className="flex items-center gap-1.5 bg-emerald-500/20 px-2.5 py-0.5 text-xs font-bold tracking-wider uppercase text-[#86efac]">
            <ShoppingCart className="h-3.5 w-3.5" /> SATIN ALMA BÖLGESİ [B]
          </div>
        )}
        <div className="cs2-glass flex items-baseline gap-2 border-l-2 border-[#4ade80] px-3.5 py-1.5">
          <span className="text-2xl leading-none font-black tracking-wide text-[#86efac] tabular-nums">
            ${localPlayer.money.toLocaleString('en-US')}
          </span>
          {localPlayer.hasDefuseKit && (
            <span className="flex items-center gap-1 border-l border-white/15 pl-2 text-[#8ec5ff]">
              <Cs2WeaponIcon id="defuseKit" className="h-4 w-4" />
            </span>
          )}
          {localPlayer.hasC4 && (
            <span className="flex items-center gap-1 border-l border-white/15 pl-2 text-[#ef4444]">
              <Cs2WeaponIcon id="c4" className="h-4 w-4" />
            </span>
          )}
        </div>
      </div>

      {/* ================================================================
          8. BOTTOM-CENTER: THE ICONIC COUNTER-STRIKE 2 CENTERED HUD BAR
             (HP + Armor Left | Dynamic 5-Slot Kill Cards Center | Ammo Right)
      ================================================================ */}
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-end gap-1">
        {/* Health & Armor Wing */}
        <div
          className="cs2-glass flex h-[60px] min-w-[206px] items-center justify-between gap-4 border-b-2 px-4"
          style={{ borderBottomColor: localPlayer.hp <= 25 ? '#ef4444' : teamAccent }}
        >
          {/* Health */}
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-xl leading-none font-black text-white/80">+</span>
              <span
                className={`text-4xl leading-none font-black tabular-nums ${
                  localPlayer.hp <= 25 ? 'text-[#ef4444]' : 'text-white'
                }`}
              >
                {localPlayer.hp}
              </span>
            </div>
            <div className="mt-1 h-[3px] w-24 bg-white/15">
              <div
                className="h-full transition-all duration-150"
                style={{
                  width: `${Math.max(0, Math.min(100, localPlayer.hp))}%`,
                  backgroundColor: localPlayer.hp <= 25 ? '#ef4444' : '#ffffff',
                }}
              />
            </div>
          </div>

          {/* Armor + Helmet */}
          <div className="flex items-center gap-2 border-l border-white/15 pl-3">
            <Cs2WeaponIcon
              id={localPlayer.hasHelmet ? 'kevlarHelmet' : 'kevlar'}
              className={`h-5 w-5 ${localPlayer.armor > 0 ? 'text-white/90' : 'text-white/25'}`}
            />
            <span
              className={`text-3xl leading-none font-black tabular-nums ${
                localPlayer.armor > 0 ? 'text-white' : 'text-white/35'
              }`}
            >
              {localPlayer.armor}
            </span>
          </div>
        </div>

        {/* Center CS2 Team Crest + Dynamic 5-Slot Kill Cards */}
        <div className="cs2-glass flex h-[60px] flex-col items-center justify-between border-b-2 border-white/25 px-3 py-1.5">
          <div className="flex items-center gap-1">
            {[0, 1, 2, 3, 4].map((slot) => {
              const active = slot < displayKillCards;
              const isHs = recentMyKills[slot]?.headshot;
              return (
                <div
                  key={slot}
                  className="flex h-6 w-3.5 items-center justify-center border transition-all"
                  style={{
                    transform: 'skewX(-10deg)',
                    borderColor: active
                      ? isHs
                        ? '#ef4444'
                        : teamAccent
                      : 'rgba(255,255,255,0.12)',
                    backgroundColor: active
                      ? isHs
                        ? 'rgba(239, 68, 68, 0.35)'
                        : `${teamAccent}38`
                      : 'rgba(255,255,255,0.03)',
                  }}
                >
                  {active && (
                    <span
                      className="text-[10px] leading-none font-black"
                      style={{ color: isHs ? '#fca5a5' : '#ffffff', transform: 'skewX(10deg)' }}
                    >
                      {isHs ? '✦' : '•'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-1 text-[10px] font-bold tracking-[0.14em] text-slate-300 uppercase">
            {isCt ? (
              <CtCrestIcon className="h-3.5 w-3.5 text-[#6ea8e6]" />
            ) : (
              <TCrestIcon className="h-3.5 w-3.5 text-[#e5a94c]" />
            )}
            <span>{localPlayer.kills}K</span>
          </div>
        </div>

        {/* Ammo & Active Weapon Wing */}
        <div
          className="cs2-glass flex h-[60px] min-w-[206px] items-center justify-between gap-3 border-b-2 px-4"
          style={{ borderBottomColor: teamAccent }}
        >
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-slate-300">
                {localPlayer.activeSlot === 'grenade'
                  ? GRENADES[localPlayer.activeGrenade].shortName
                  : localPlayer.activeSlot === 'c4'
                    ? 'C4'
                    : activeWep.shortName}
              </span>
              {localPlayer.activeSlot === 'secondary' && activeWepId === 'glock18' && (
                <span
                  className={`px-1 text-[9px] font-black tracking-wider uppercase ${
                    localPlayer.burstMode
                      ? 'bg-amber-400/25 text-amber-300'
                      : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {localPlayer.burstMode ? 'SERİ 3×' : 'TEK'}
                </span>
              )}
              {(activeWepId === 'm4a1s' || activeWepId === 'usps') &&
                localPlayer.activeSlot !== 'grenade' &&
                localPlayer.activeSlot !== 'c4' &&
                !localPlayer.silencerAttached && (
                  <span className="bg-amber-500/25 px-1 text-[9px] font-black tracking-wider text-amber-300 uppercase">
                    SUSTURUCU YOK
                  </span>
                )}
            </div>
            {activeWep.magSize > 0 && localPlayer.activeSlot !== 'grenade' && localPlayer.activeSlot !== 'c4' ? (
              <div className="mt-1 flex gap-[2px]">
                {Array.from({ length: Math.min(15, activeWep.magSize) }).map((_, i) => {
                  const ratio = activeWep.magSize > 15 ? magAmmo / activeWep.magSize : magAmmo / activeWep.magSize;
                  const lit = i < Math.ceil(ratio * Math.min(15, activeWep.magSize));
                  return (
                    <div
                      key={i}
                      className={`h-2 w-[3px] ${
                        lit
                          ? magAmmo <= Math.ceil(activeWep.magSize * 0.25)
                            ? 'bg-[#ef4444]'
                            : 'bg-white/90'
                          : 'bg-white/15'
                      }`}
                    />
                  );
                })}
              </div>
            ) : (
              <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                {activeWepId === 'knife' && localPlayer.activeSlot === 'knife'
                  ? 'SAĞ TIK: AĞIR SAPLAMA'
                  : localPlayer.activeSlot === 'grenade'
                    ? 'SAĞ TIK: KISA ATIM'
                    : 'HAZIR'}
              </span>
            )}
          </div>

          {activeWep.magSize > 0 && localPlayer.activeSlot !== 'grenade' && localPlayer.activeSlot !== 'c4' ? (
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span
                className={`text-4xl leading-none font-black ${
                  magAmmo <= Math.ceil(activeWep.magSize * 0.25) ? 'text-[#ef4444]' : 'text-white'
                }`}
              >
                {magAmmo}
              </span>
              <span className="text-lg leading-none font-bold text-slate-400">/{resAmmo}</span>
            </div>
          ) : (
            <Cs2WeaponIcon
              id={
                localPlayer.activeSlot === 'grenade'
                  ? localPlayer.activeGrenade
                  : localPlayer.activeSlot === 'c4'
                    ? 'c4'
                    : activeWepId
              }
              className="h-6 w-auto text-white/90"
            />
          )}
        </div>
      </div>

      {/* ================================================================
          9. BOTTOM-RIGHT: CLASSIC CS2 VERTICAL EQUIPMENT / WEAPON STACK
      ================================================================ */}
      <div className="absolute right-3 bottom-3 flex flex-col items-end gap-1">
        {localPlayer.primary && (
          <div
            className={`flex items-center gap-3 border-r-2 px-3 py-1 transition-all ${
              localPlayer.activeSlot === 'primary'
                ? 'border-white bg-black/65 text-white opacity-100'
                : 'border-white/20 bg-black/35 text-white/60 opacity-65'
            }`}
          >
            <Cs2WeaponIcon id={localPlayer.primary} className="h-5 w-auto max-w-[78px]" />
            <span className="w-3 text-right text-xs font-extrabold">1</span>
          </div>
        )}
        {localPlayer.secondary && (
          <div
            className={`flex items-center gap-3 border-r-2 px-3 py-1 transition-all ${
              localPlayer.activeSlot === 'secondary'
                ? 'border-white bg-black/65 text-white opacity-100'
                : 'border-white/20 bg-black/35 text-white/60 opacity-65'
            }`}
          >
            <Cs2WeaponIcon id={localPlayer.secondary} className="h-4 w-auto max-w-[56px]" />
            <span className="w-3 text-right text-xs font-extrabold">2</span>
          </div>
        )}
        <div
          className={`flex items-center gap-3 border-r-2 px-3 py-1 transition-all ${
            localPlayer.activeSlot === 'knife'
              ? 'border-white bg-black/65 text-white opacity-100'
              : 'border-white/20 bg-black/35 text-white/60 opacity-65'
          }`}
        >
          <Cs2WeaponIcon id="knife" className="h-4 w-auto" />
          <span className="w-3 text-right text-xs font-extrabold">3</span>
        </div>

        {/* Grenade Icons Row (Slot 4) */}
        {ALL_GRENADE_IDS.some((g) => localPlayer.grenades[g] > 0) && (
          <div
            className={`flex items-center gap-2.5 border-r-2 px-3 py-1 transition-all ${
              localPlayer.activeSlot === 'grenade'
                ? 'border-white bg-black/65 text-white opacity-100'
                : 'border-white/20 bg-black/35 text-white/70 opacity-75'
            }`}
          >
            <div className="flex items-center gap-1.5">
              {ALL_GRENADE_IDS.filter((g) => localPlayer.grenades[g] > 0).map((gid) => (
                <div
                  key={gid}
                  className={`flex items-center gap-0.5 ${
                    localPlayer.activeSlot === 'grenade' && localPlayer.activeGrenade === gid
                      ? 'text-white'
                      : 'text-white/65'
                  }`}
                >
                  <Cs2WeaponIcon id={gid} className="h-4 w-auto" />
                  {localPlayer.grenades[gid] > 1 && (
                    <span className="text-[10px] font-bold">×{localPlayer.grenades[gid]}</span>
                  )}
                </div>
              ))}
            </div>
            <span className="w-3 text-right text-xs font-extrabold">4</span>
          </div>
        )}

        {localPlayer.hasC4 && (
          <div
            className={`flex items-center gap-3 border-r-2 px-3 py-1 transition-all ${
              localPlayer.activeSlot === 'c4'
                ? 'border-[#ef4444] bg-black/75 text-[#fca5a5] opacity-100'
                : 'border-[#ef4444]/40 bg-black/40 text-[#ef4444]/85 opacity-85'
            }`}
          >
            <Cs2WeaponIcon id="c4" className="h-4 w-auto" />
            <span className="w-3 text-right text-xs font-extrabold">5</span>
          </div>
        )}
      </div>

      {/* ================================================================
          10. CS2 RADIO COMMAND MENU (Z / X / C)
      ================================================================ */}
      {showRadio && (
        <div className="cs2-glass-strong pointer-events-auto absolute top-1/2 left-4 w-52 -translate-y-1/2 border-l-2 border-[#e5a94c] p-3 text-sm shadow-2xl">
          <div className="mb-2 border-b border-white/15 pb-1 text-xs font-extrabold tracking-[0.16em] uppercase text-[#f5c774]">
            TAKTİK RADYO
          </div>
          <div className="flex flex-col gap-0.5">
            {[
              ['z1', '1', 'Beni takip edin!'],
              ['z2', '2', 'A Bölgesine gidelim!'],
              ['z3', '3', 'B Bölgesine gidelim!'],
              ['x1', '4', 'Düşman görüldü!'],
              ['x2', '5', 'Destek lazım!'],
              ['c2', '6', 'Güzel atış!'],
            ].map(([code, num, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => onRadioSelect(code)}
                className="flex items-center gap-2 px-2 py-1 text-left font-semibold text-slate-200 hover:bg-white/10 hover:text-white"
              >
                <span className="font-mono text-xs text-[#e5a94c]">{num}.</span>
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ================================================================
          11. AUTHENTIC CS2 PANORAMA TAB SCOREBOARD
      ================================================================ */}
      {showScoreboard && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/45 backdrop-blur-[2px]">
          <div className="cs2-glass-strong w-[820px] max-w-[95vw] border border-white/15 shadow-2xl">
            {/* Scoreboard Top Header */}
            <div className="flex items-center justify-between border-b border-white/15 bg-black/45 px-5 py-3">
              <div className="flex items-center gap-3">
                <div className="border border-white/25 bg-white/10 px-2 py-0.5 text-xs font-black tracking-[0.18em] uppercase text-white">
                  DUST II
                </div>
                <div>
                  <div className="text-base font-extrabold tracking-[0.14em] uppercase text-white">
                    {state.mode === 'competitive'
                      ? 'REKABETÇİ — 5v5'
                      : state.mode === 'wingman'
                        ? 'YOLDAŞ — 2v2'
                        : 'ÖLÜM MAÇI'}
                  </div>
                  <div className="text-xs tracking-wider text-slate-400 uppercase">
                    SUN STRIKE 2 • RAUND {state.roundNumber}/{state.maxRounds}
                    {isMultiplayer && mpPingMs !== null ? ` • FRANKFURT ${mpPingMs}ms` : ' • YEREL SUNUCU'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-4 text-2xl font-black tabular-nums">
                <span className="flex items-center gap-1.5 text-[#8ec5ff]">
                  <CtCrestIcon className="h-5 w-5" /> {state.ctScore}
                </span>
                <span className="text-slate-500">:</span>
                <span className="flex items-center gap-1.5 text-[#f5c774]">
                  {state.tScore} <TCrestIcon className="h-5 w-5" />
                </span>
              </div>
            </div>

            {/* CT & T Scoreboard Tables + Iconic CS2 Round History Timeline Strip */}
            <div className="p-4">
              {(['ct', 't'] as const).map((team, tIdx) => {
                const list = state.players
                  .filter((p) => p.team === team)
                  .sort((a, b) => b.kills - a.kills || b.damageDealt - a.damageDealt || a.deaths - b.deaths);
                const accent = team === 'ct' ? '#6ea8e6' : '#e5a94c';
                return (
                  <React.Fragment key={team}>
                    <div className="mb-2.5 last:mb-0">
                      <div
                        className="flex items-center justify-between border-l-4 px-3 py-1 text-xs font-extrabold tracking-[0.16em] uppercase"
                        style={{
                          borderLeftColor: accent,
                          backgroundColor: `${accent}1a`,
                          color: team === 'ct' ? '#9bc6f2' : '#f5c774',
                        }}
                      >
                        <span className="flex items-center gap-2">
                          {team === 'ct' ? <CtCrestIcon className="h-4 w-4" /> : <TCrestIcon className="h-4 w-4" />}
                          {team === 'ct' ? 'ANTİ-TERÖRİSTLER (SAS)' : 'TERÖRİSTLER (PHOENIX)'}
                        </span>
                        <span className="font-mono text-sm font-black">
                          {team === 'ct' ? state.ctScore : state.tScore}
                        </span>
                      </div>
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-white/10 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                          <tr>
                            <th className="w-12 py-1.5 pl-2">PİNG</th>
                            <th>OYUNCU</th>
                            <th className="w-24">DURUM</th>
                            <th className="w-20 text-right">PARA</th>
                            <th className="w-12 text-right">K</th>
                            <th className="w-12 text-right">A</th>
                            <th className="w-12 text-right">D</th>
                            <th className="w-12 text-right">★</th>
                            <th className="w-20 pr-2 text-right">HASAR</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((p) => {
                            const isMe = p.id === localPlayer.id;
                            return (
                              <tr
                                key={p.id}
                                className={`border-b border-white/5 ${
                                  isMe
                                    ? 'bg-white/12 font-bold text-white'
                                    : p.alive
                                      ? 'text-slate-200'
                                      : 'text-slate-500'
                                }`}
                              >
                                <td className="py-1.5 pl-2 font-mono text-xs text-slate-400">
                                  {p.isBot ? 'BOT' : mpPingMs ?? 5}
                                </td>
                                <td className="py-1.5">
                                  <span className="inline-flex items-center gap-2">
                                    <span
                                      className="inline-block h-2 w-2 rounded-full"
                                      style={{ backgroundColor: p.alive ? accent : '#475569' }}
                                    />
                                    <span>{p.name}</span>
                                    {p.hasC4 && p.team === localPlayer.team && (
                                      <Cs2WeaponIcon id="c4" className="h-3.5 w-auto text-[#ef4444]" />
                                    )}
                                    {p.hasDefuseKit && p.team === localPlayer.team && (
                                      <Cs2WeaponIcon id="defuseKit" className="h-3.5 w-auto text-[#6ea8e6]" />
                                    )}
                                  </span>
                                </td>
                                <td className="py-1.5 text-xs">
                                  {p.alive ? (
                                    <span className="inline-flex items-center gap-1.5 text-slate-300">
                                      {p.primary ? (
                                        <Cs2WeaponIcon id={p.primary} className="h-3.5 w-auto" />
                                      ) : p.secondary ? (
                                        <Cs2WeaponIcon id={p.secondary} className="h-3.5 w-auto" />
                                      ) : null}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-slate-500">
                                      <Skull className="h-3.5 w-3.5" /> ÖLÜ
                                    </span>
                                  )}
                                </td>
                                <td className="py-1.5 text-right font-mono text-xs text-[#86efac]">
                                  {p.team === localPlayer.team || state.mode === 'deathmatch'
                                    ? `$${p.money}`
                                    : '—'}
                                </td>
                                <td className="py-1.5 text-right font-mono font-bold text-white">{p.kills}</td>
                                <td className="py-1.5 text-right font-mono text-slate-400">{p.assists}</td>
                                <td className="py-1.5 text-right font-mono text-slate-400">{p.deaths}</td>
                                <td className="py-1.5 text-right font-mono text-amber-300">
                                  {p.mvps > 0 ? `★${p.mvps}` : ''}
                                </td>
                                <td className="py-1.5 pr-2 text-right font-mono text-amber-200/90">
                                  {p.damageDealt}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Authentic CS2 Round-History Timeline Strip between CT and T */}
                    {tIdx === 0 && state.mode !== 'deathmatch' && (
                      <div className="my-2.5 flex items-center gap-1 overflow-x-auto border-y border-white/10 bg-black/40 px-3 py-1.5">
                        <span className="mr-2 text-[10px] font-extrabold tracking-[0.16em] text-slate-400 uppercase">
                          RAUND GEÇMİŞİ
                        </span>
                        {state.roundHistory.length === 0 ? (
                          <span className="text-[11px] tracking-wider text-slate-500 uppercase">
                            Henüz tamamlanan raund yok
                          </span>
                        ) : (
                          state.roundHistory.map((rh, i) => {
                            const halfPoint = state.overtime
                              ? Math.floor((state.maxRounds - 6) / 2)
                              : Math.floor(state.maxRounds / 2);
                            const isHalfDiv = i > 0 && rh.round === halfPoint + 1;
                            const isOtDiv = state.overtime && rh.round === state.maxRounds - 5;
                            const renderWinIcon = () =>
                              rh.winType === 'bomb' ? (
                                <Cs2WeaponIcon id="c4" className="h-3 w-3" />
                              ) : rh.winType === 'defuse' ? (
                                <Cs2WeaponIcon id="defuseKit" className="h-3 w-3" />
                              ) : rh.winType === 'time' ? (
                                <Clock className="h-3 w-3" />
                              ) : (
                                <Skull className="h-3 w-3" />
                              );
                            return (
                              <React.Fragment key={rh.round}>
                                {isHalfDiv && (
                                  <div className="mx-1 h-7 w-[2px] bg-white/25" title="Devre Arası" />
                                )}
                                {isOtDiv && (
                                  <div className="mx-1 px-1 text-[9px] font-black text-amber-300" title="Uzatma (OT)">
                                    OT
                                  </div>
                                )}
                                <div
                                  title={`R${rh.round}: ${rh.winner.toUpperCase()} (${rh.winType})${rh.mvpName ? ` — MVP: ${rh.mvpName}` : ''}`}
                                  className="flex h-9 w-6 flex-col items-center justify-between border border-white/10 bg-black/50 py-0.5 text-[10px]"
                                >
                                  <span
                                    className={
                                      rh.winner === 'ct'
                                        ? 'flex h-3 items-center justify-center text-[#8ec5ff]'
                                        : 'opacity-15'
                                    }
                                  >
                                    {rh.winner === 'ct' ? renderWinIcon() : '·'}
                                  </span>
                                  <span className="font-mono text-[8px] leading-none text-slate-500">
                                    {rh.round}
                                  </span>
                                  <span
                                    className={
                                      rh.winner === 't'
                                        ? 'flex h-3 items-center justify-center text-[#f5c774]'
                                        : 'opacity-15'
                                    }
                                  >
                                    {rh.winner === 't' ? renderWinIcon() : '·'}
                                  </span>
                                </div>
                              </React.Fragment>
                            );
                          })
                        )}
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          12. AUTHENTIC CS2 PANORAMA PAUSE / ESCAPE MENU OVERLAY
      ================================================================ */}
      {!pointerLocked && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-between bg-gradient-to-r from-[#090d13]/88 via-[#090d13]/55 to-transparent px-10 backdrop-blur-[3px]">
          <div className="flex w-[360px] max-w-full flex-col">
            <div className="mb-1 flex items-center gap-2 text-xs font-bold tracking-[0.22em] uppercase text-slate-400">
              <span>DE_DUST2</span>
              <span>•</span>
              <span>{state.mode === 'deathmatch' ? 'ÖLÜM MAÇI' : state.mode === 'wingman' ? 'YOLDAŞ 2v2' : 'REKABETÇİ 5v5'}</span>
            </div>
            <div className="mb-5 border-b border-white/20 pb-3 text-4xl font-black tracking-[0.08em] uppercase text-white">
              SUN STRIKE <span style={{ color: teamAccent }}>2</span>
            </div>

            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={onRequestLock}
                className="flex items-center justify-between border-l-4 border-[#4ade80] bg-[#2e9d48]/90 px-5 py-3.5 text-left text-lg font-extrabold tracking-[0.12em] uppercase text-white shadow-lg transition hover:bg-[#34b352]"
              >
                <span>MAÇA DEVAM ET</span>
                <span className="text-xs font-semibold tracking-widest opacity-85">FAREYİ KİLİTLE</span>
              </button>

              <button
                type="button"
                onClick={onOpenBuyMenu}
                className="flex items-center justify-between border-l-2 border-white/25 bg-white/8 px-5 py-3 text-left text-base font-bold tracking-[0.12em] uppercase text-slate-100 transition hover:border-white hover:bg-white/15"
              >
                <span>SATIN ALMA MENÜSÜ</span>
                <span className="font-mono text-xs text-slate-400">[B]</span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                className="flex items-center justify-between border-l-2 border-white/25 bg-white/8 px-5 py-3 text-left text-base font-bold tracking-[0.12em] uppercase text-slate-100 transition hover:border-white hover:bg-white/15"
              >
                <span>AYARLAR &amp; NİŞANGÂH</span>
                <span className="text-xs text-slate-400">CS2</span>
              </button>

              <button
                type="button"
                onClick={onLeaveLobby}
                className="mt-2 flex items-center justify-between border-l-2 border-[#ef4444]/60 bg-[#ef4444]/12 px-5 py-3 text-left text-base font-bold tracking-[0.12em] uppercase text-rose-200 transition hover:border-[#ef4444] hover:bg-[#ef4444]/25"
              >
                <span>ANA MENÜYE DÖN</span>
                <span className="text-xs text-rose-300/80">ÇIKIŞ</span>
              </button>
            </div>

            <div className="mt-6 border-t border-white/15 pt-3 text-xs tracking-wide text-slate-300/90">
              <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                <span><strong className="text-white">WASD</strong> — Hareket</span>
                <span><strong className="text-white">SHIFT / CTRL</strong> — Yürü / Eğil</span>
                <span><strong className="text-white">SOL / SAĞ TIK</strong> — Ateş / Mod / Saplama</span>
                <span><strong className="text-white">1-5 / Q</strong> — Silah / Hızlı Geçiş</span>
                <span><strong className="text-white">R / G / F</strong> — Şarjör / At / İncele</span>
                <span><strong className="text-white">E / B / TAB</strong> — C4 / Al / Skor</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
