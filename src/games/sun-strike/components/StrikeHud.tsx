import React, { useEffect, useRef } from 'react';
import { Bomb, Crosshair, Shield, Skull, Users } from 'lucide-react';
import { DUST2, getBombsiteAt, getCalloutLabel } from '../dust2Data';
import type {
  CrosshairSettings,
  StrikeGameState,
  StrikePlayer,
  WeaponId,
} from '../types';
import { ALL_GRENADE_IDS, GRENADES, WEAPONS } from '../weapons';
import { MpPingBadge } from '../../../components/MpRoomTools';

interface StrikeHudProps {
  state: StrikeGameState;
  localPlayer: StrikePlayer;
  crosshair: CrosshairSettings;
  pointerLocked: boolean;
  showScoreboard: boolean;
  showRadio: boolean;
  hitmarkerAt: number;
  hitmarkerHead: boolean;
  isMultiplayer: boolean;
  mpConnected: boolean;
  mpPingMs: number | null;
  onRequestLock: () => void;
  onOpenBuyMenu: () => void;
  onOpenSettings: () => void;
  onLeaveLobby: () => void;
  onRadioSelect: (code: string) => void;
}

const Dust2RadarCanvas: React.FC<{ state: StrikeGameState; me: StrikePlayer }> = ({ state, me }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const size = 164;
    ctx.clearRect(0, 0, size, size);

    // Circular dark tactical CS2 radar base
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(10, 15, 22, 0.88)';
    ctx.fillRect(0, 0, size, size);

    const scale = 2.05; // px per meter
    const cx = size / 2;
    const cy = size / 2;

    // Rotate map around player's heading so "up" is always forward!
    ctx.translate(cx, cy);
    ctx.rotate(me.yaw);

    const drawRect = (x0: number, x1: number, z0: number, z1: number, color: string) => {
      const rx = (x0 - me.x) * scale;
      const ry = (z0 - me.z) * scale;
      ctx.fillStyle = color;
      ctx.fillRect(rx, ry, (x1 - x0) * scale, (z1 - z0) * scale);
    };

    // Walkable paths
    for (const p of DUST2.platforms) {
      if (p.id === 'base_ground') continue;
      drawRect(p.x0, p.x1, p.z0, p.z1, 'rgba(180, 155, 118, 0.28)');
    }
    for (const r of DUST2.ramps) {
      drawRect(r.x0, r.x1, r.z0, r.z1, 'rgba(205, 180, 140, 0.34)');
    }
    // Walls & crates
    for (const w of DUST2.walls) {
      drawRect(
        w.x0,
        w.x1,
        w.z0,
        w.z1,
        w.mat === 'wood_door' ? '#38bdf8' : w.mat === 'wood_crate' ? '#a16207' : '#334155',
      );
    }

    // Bombsite A & B labels
    for (const siteKey of ['A', 'B'] as const) {
      const b = DUST2.bombsites[siteKey];
      const sx = (b.center[0] - me.x) * scale;
      const sy = (b.center[2] - me.z) * scale;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
      ctx.fillRect((b.minX - me.x) * scale, (b.minZ - me.z) * scale, (b.maxX - b.minX) * scale, (b.maxZ - b.minZ) * scale);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-me.yaw);
      ctx.fillStyle = '#fca5a5';
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(siteKey, 0, 0);
      ctx.restore();
    }

    // Active smoke clouds
    for (const sm of state.smokes) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.beginPath();
      ctx.arc((sm.x - me.x) * scale, (sm.z - me.z) * scale, sm.radius * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Teammates & nearby/firing enemies
    for (const p of state.players) {
      if (!p.alive || p.id === me.id) continue;
      const isMate = state.mode !== 'deathmatch' && p.team === me.team;
      const dist = Math.hypot(p.x - me.x, p.z - me.z);
      const recentlyFired = state.simTime - p.lastShotAt < 1.2;
      if (!isMate && dist > 16 && !recentlyFired) continue;
      const px = (p.x - me.x) * scale;
      const py = (p.z - me.z) * scale;
      ctx.fillStyle = isMate ? (p.team === 'ct' ? '#38bdf8' : '#facc15') : '#ef4444';
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Planted C4 pulsing marker
    if (state.c4) {
      const bx = (state.c4.x - me.x) * scale;
      const by = (state.c4.z - me.z) * scale;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(bx, by, 5 + Math.sin(state.simTime * 10) * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Local player arrow dead center facing UP
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 4.5, cy + 5);
    ctx.lineTo(cx, cy + 2.5);
    ctx.lineTo(cx - 4.5, cy + 5);
    ctx.closePath();
    ctx.fill();

    // Outer radar bezel
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2 - 1, 0, Math.PI * 2);
    ctx.stroke();
  }, [state, me]);

  return <canvas ref={ref} width={164} height={164} className="block rounded-full shadow-2xl" />;
};

export const StrikeHud: React.FC<StrikeHudProps> = ({
  state,
  localPlayer,
  crosshair,
  pointerLocked,
  showScoreboard,
  showRadio,
  hitmarkerAt,
  hitmarkerHead,
  isMultiplayer,
  mpConnected,
  mpPingMs,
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

  // Dynamic crosshair bloom from movement & spray recoil + authentic CS2 Follow Recoil offset!
  const moveSpeed = Math.hypot(localPlayer.vx, localPlayer.vz);
  const effMove = Math.max(0, moveSpeed - 0.55);
  const dynBloom = crosshair.dynamic
    ? Math.round(effMove * 2.2 + Math.min(18, localPlayer.sprayIndex * 1.9) + (localPlayer.grounded ? 0 : 12))
    : 0;
  const gap = crosshair.gap + dynBloom;
  // Project live aimPunch onto screen px when Follow Recoil is enabled (exact CS2 mechanic!)
  const followX = crosshair.followRecoil ? Math.round(-(localPlayer.aimPunchYaw ?? 0) * 520) : 0;
  const followY = crosshair.followRecoil ? Math.round(-(localPlayer.aimPunchPitch ?? 0) * 520) : 0;

  const ctPlayers = state.players.filter((p) => p.team === 'ct');
  const tPlayers = state.players.filter((p) => p.team === 't');
  const showHitmarker = state.simTime - hitmarkerAt < 0.16;
  const hurtFlash = Math.max(0, 1 - (state.simTime - localPlayer.lastHitAt) / 0.35);

  const c4NearbyDefuse =
    localPlayer.team === 'ct' &&
    state.c4 &&
    Math.hypot(state.c4.x - localPlayer.x, state.c4.z - localPlayer.z) < 2.5;

  return (
    <div className="pointer-events-none absolute inset-0 select-none overflow-hidden text-white">
      {/* Low-HP & Damage Vignette */}
      {(hurtFlash > 0.02 || (localPlayer.alive && localPlayer.hp <= 25)) && (
        <div
          className="absolute inset-0 transition-opacity"
          style={{
            background:
              'radial-gradient(circle, transparent 52%, rgba(220, 38, 38, 0.55) 100%)',
            opacity: Math.max(hurtFlash * 0.85, localPlayer.hp <= 25 ? 0.45 : 0),
          }}
        />
      )}

      {/* AWP Dual-Stage Sniper Scope Overlay */}
      {localPlayer.alive && localPlayer.scopeLevel > 0 && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, transparent 36%, rgba(0,0,0,0.96) 44%, #000 100%)',
            }}
          />
          <div className="absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-black/90" />
          <div className="absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-black/90" />
          <div className="h-1.5 w-1.5 rounded-full bg-red-500 shadow-[0_0_8px_#ef4444]" />
          <div className="absolute bottom-24 rounded bg-black/70 px-2.5 py-0.5 font-mono text-xs text-amber-300">
            ZOOM {localPlayer.scopeLevel === 2 ? '5.0×' : '2.25×'}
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

      {/* Top-Center CS2 Live Score Strip */}
      <div className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2">
        {/* CT Alive Cards */}
        <div className="flex items-center gap-1">
          {ctPlayers.map((p) => (
            <div
              key={p.id}
              className={`flex h-7 w-7 items-center justify-center rounded border text-[10px] font-black transition ${
                p.alive
                  ? 'border-sky-400/70 bg-sky-950/80 text-sky-200'
                  : 'border-white/10 bg-black/50 text-slate-600'
              }`}
            >
              {p.alive ? 'CT' : '✕'}
            </div>
          ))}
        </div>

        {/* Center Score & Timer */}
        <div className="flex items-center overflow-hidden rounded-lg border border-white/15 bg-slate-950/85 shadow-xl backdrop-blur-md">
          <div className="bg-sky-600/90 px-3 py-1.5 text-lg font-black tabular-nums">{state.ctScore}</div>
          <div className="flex min-w-[78px] flex-col items-center px-3 py-1">
            {state.c4 ? (
              <div className="flex items-center gap-1 text-red-400 animate-pulse">
                <Bomb className="h-4 w-4" />
                <span className="font-mono text-sm font-black">C4</span>
              </div>
            ) : (
              <span
                className={`font-mono text-base font-black tabular-nums ${
                  state.phase === 'freeze' ? 'text-amber-300' : remaining < 15 ? 'text-rose-400' : 'text-white'
                }`}
              >
                {timeStr}
              </span>
            )}
            <span className="text-[9px] font-bold tracking-wider text-slate-400">
              {state.mode === 'deathmatch' ? 'ÖLÜM MAÇI' : `R${state.roundNumber}/${state.maxRounds}`}
            </span>
          </div>
          <div className="bg-amber-600/90 px-3 py-1.5 text-lg font-black tabular-nums">{state.tScore}</div>
        </div>

        {/* T Alive Cards */}
        <div className="flex items-center gap-1">
          {tPlayers.map((p) => (
            <div
              key={p.id}
              className={`flex h-7 w-7 items-center justify-center rounded border text-[10px] font-black transition ${
                p.alive
                  ? 'border-amber-400/70 bg-amber-950/80 text-amber-200'
                  : 'border-white/10 bg-black/50 text-slate-600'
              }`}
            >
              {p.alive ? 'T' : '✕'}
            </div>
          ))}
        </div>
      </div>

      {/* Top-Left Live Dust II Minimap Radar + Callout + Ping */}
      <div className="absolute top-3 left-3 flex flex-col items-start gap-1.5">
        <Dust2RadarCanvas state={state} me={localPlayer} />
        <div className="flex items-center gap-2 rounded-md border border-amber-400/30 bg-slate-950/80 px-2.5 py-1 text-[11px] font-black tracking-wide text-amber-300 backdrop-blur">
          <span>{callout}</span>
          {isMultiplayer && <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />}
        </div>
      </div>

      {/* Top-Right CS2 Killfeed */}
      <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5">
        {state.killFeed.map((kf) => (
          <div
            key={kf.id}
            className="flex items-center gap-1.5 rounded border border-white/15 bg-slate-950/80 px-2.5 py-1 text-xs font-bold shadow-lg backdrop-blur"
          >
            <span className={kf.killerTeam === 'ct' ? 'text-sky-300' : 'text-amber-300'}>{kf.killerName}</span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
              {kf.weapon.toUpperCase()}
            </span>
            {kf.wallbang && <span title="Wallbang" className="text-amber-400">⊞</span>}
            {kf.throughSmoke && <span title="Duman İçi" className="text-slate-300">☁</span>}
            {kf.blindKill && <span title="Kör Atış" className="text-yellow-300">☀</span>}
            {kf.headshot && <span title="Kafa Vuruşu" className="text-rose-400 font-black">⊕</span>}
            <span className={kf.victimTeam === 'ct' ? 'text-sky-300' : 'text-amber-300'}>{kf.victimName}</span>
          </div>
        ))}
      </div>

      {/* Center Banners (Freeze Time / Round Winner / Radio) */}
      <div className="absolute top-20 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
        {state.phase === 'freeze' && (
          <div className="rounded-lg border border-amber-400/50 bg-slate-950/85 px-4 py-1.5 text-center shadow-xl">
            <div className="text-xs font-black tracking-widest text-amber-300">
              SATIN ALMA SÜRESİ — [B] MENÜSÜNÜ AÇ
            </div>
          </div>
        )}
        {(state.phase === 'round_end' || state.phase === 'halftime') && state.roundEndReason && (
          <div
            className={`rounded-xl border px-6 py-2.5 text-center shadow-2xl backdrop-blur ${
              state.roundWinner === 'ct'
                ? 'border-sky-400/60 bg-sky-950/90 text-sky-100'
                : state.roundWinner === 't'
                  ? 'border-amber-400/60 bg-amber-950/90 text-amber-100'
                  : 'border-white/30 bg-slate-950/90'
            }`}
          >
            <div className="text-lg font-black tracking-wide">{state.roundEndReason}</div>
          </div>
        )}
        {state.radioBanner && (
          <div className="rounded-md border border-emerald-400/40 bg-slate-950/85 px-3 py-1 text-xs font-bold text-emerald-200">
            📻 {state.radioBanner.from}: "{state.radioBanner.text}"
          </div>
        )}
      </div>

      {/* Custom CS2 Dynamic Crosshair with Follow-Recoil Tracking (hidden while AWP scoped) */}
      {localPlayer.alive && localPlayer.scopeLevel === 0 && (
        <div
          className="absolute top-1/2 left-1/2"
          style={{
            transform: `translate(calc(-50% + ${followX}px), calc(-50% + ${followY}px))`,
          }}
        >
          {/* Top */}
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
          {/* Bottom */}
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
          {/* Left */}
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
          {/* Right */}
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
            <div
              className={`absolute -top-3 -left-3 h-6 w-6 rounded-full border-2 ${
                hitmarkerHead ? 'border-rose-500 scale-125' : 'border-white'
              } transition-transform`}
            />
          )}
        </div>
      )}

      {/* Contextual Action Prompts (Plant / Defuse / Reload) */}
      <div className="absolute bottom-28 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
        {localPlayer.alive && localPlayer.plantingProgress > 0 && (
          <div className="w-60 rounded-lg border border-amber-400/60 bg-slate-950/90 p-2 text-center">
            <div className="mb-1 text-xs font-black text-amber-300">C4 KURULUYOR...</div>
            <div className="h-2 overflow-hidden rounded bg-slate-800">
              <div className="h-full bg-amber-400" style={{ width: `${Math.round(localPlayer.plantingProgress * 100)}%` }} />
            </div>
          </div>
        )}
        {localPlayer.alive && localPlayer.defusingProgress > 0 && (
          <div className="w-60 rounded-lg border border-sky-400/60 bg-slate-950/90 p-2 text-center">
            <div className="mb-1 text-xs font-black text-sky-300">
              C4 İMHA EDİLİYOR {localPlayer.hasDefuseKit ? '(KİT 5s)' : '(10s)'}
            </div>
            <div className="h-2 overflow-hidden rounded bg-slate-800">
              <div className="h-full bg-sky-400" style={{ width: `${Math.round(localPlayer.defusingProgress * 100)}%` }} />
            </div>
          </div>
        )}
        {localPlayer.alive && localPlayer.hasC4 && inSite && !state.c4 && localPlayer.plantingProgress === 0 && (
          <div className="rounded bg-amber-500/90 px-3 py-1 text-xs font-black text-slate-950">
            [{inSite} BÖLGESİ] C4 Kurmak için [E] basılı tut
          </div>
        )}
        {localPlayer.alive && c4NearbyDefuse && localPlayer.defusingProgress === 0 && (
          <div className="rounded bg-sky-500/90 px-3 py-1 text-xs font-black text-slate-950">
            C4 İMHA ETMEK İÇİN [E] BASILI TUT
          </div>
        )}
        {localPlayer.alive && isReloading && (
          <div className="rounded bg-slate-950/85 px-3 py-1 font-mono text-xs font-bold text-amber-300">
            ŞARJÖR DEĞİŞTİRİLİYOR...
          </div>
        )}
        {!localPlayer.alive && (
          <div className="rounded-lg border border-rose-400/50 bg-slate-950/85 px-4 py-1.5 text-xs font-black text-rose-300">
            {state.mode === 'deathmatch'
              ? `ELENDİN — ${Math.max(0, Math.ceil(localPlayer.respawnAt - state.simTime))}s içinde doğacaksın`
              : 'İZLEYİCİ KAMERASI — Takım arkadaşını izliyorsun'}
          </div>
        )}
      </div>

      {/* Bottom Left: Money + Health + Kevlar/Helmet */}
      <div className="absolute bottom-4 left-4 flex flex-col gap-2">
        <div className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-slate-950/80 px-3 py-1 font-mono text-lg font-black text-emerald-400 backdrop-blur">
          ${localPlayer.money.toLocaleString('en-US')}
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-slate-950/85 px-4 py-2.5 shadow-2xl backdrop-blur">
          <div className="flex items-baseline gap-1.5">
            <span className="text-xs font-black text-rose-400">HP</span>
            <span className={`font-mono text-3xl font-black tabular-nums ${localPlayer.hp <= 25 ? 'text-rose-400' : 'text-white'}`}>
              {localPlayer.hp}
            </span>
          </div>
          <div className="h-7 w-px bg-white/15" />
          <div className="flex items-center gap-1.5">
            <Shield className={`h-5 w-5 ${localPlayer.hasHelmet ? 'text-sky-300' : 'text-slate-400'}`} />
            <span className="font-mono text-2xl font-black tabular-nums text-sky-200">{localPlayer.armor}</span>
            {localPlayer.hasHelmet && <span className="rounded bg-sky-500/25 px-1 text-[10px] font-black text-sky-200">KASK</span>}
          </div>
          {localPlayer.hasDefuseKit && (
            <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-black text-emerald-300">İMHA KİTİ</span>
          )}
        </div>
      </div>

      {/* Bottom Right: Weapon Slot Bar + Ammo Counter */}
      <div className="absolute right-4 bottom-4 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold">
          {localPlayer.primary && (
            <span
              className={`rounded border px-2 py-0.5 ${
                localPlayer.activeSlot === 'primary'
                  ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                  : 'border-white/15 bg-slate-950/70 text-slate-400'
              }`}
            >
              [1] {WEAPONS[localPlayer.primary].shortName}
            </span>
          )}
          {localPlayer.secondary && (
            <span
              className={`rounded border px-2 py-0.5 ${
                localPlayer.activeSlot === 'secondary'
                  ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                  : 'border-white/15 bg-slate-950/70 text-slate-400'
              }`}
            >
              [2] {WEAPONS[localPlayer.secondary].shortName}
            </span>
          )}
          <span
            className={`rounded border px-2 py-0.5 ${
              localPlayer.activeSlot === 'knife'
                ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                : 'border-white/15 bg-slate-950/70 text-slate-400'
            }`}
          >
            [3] KARAMBIT
          </span>
          {ALL_GRENADE_IDS.some((g) => localPlayer.grenades[g] > 0) && (
            <span
              className={`rounded border px-2 py-0.5 ${
                localPlayer.activeSlot === 'grenade'
                  ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                  : 'border-white/15 bg-slate-950/70 text-slate-400'
              }`}
            >
              [4] {GRENADES[localPlayer.activeGrenade].shortName} ({localPlayer.grenades[localPlayer.activeGrenade]})
            </span>
          )}
          {localPlayer.hasC4 && (
            <span
              className={`rounded border px-2 py-0.5 ${
                localPlayer.activeSlot === 'c4'
                  ? 'border-rose-400 bg-rose-500/30 text-rose-200'
                  : 'border-rose-400/30 bg-slate-950/70 text-rose-300'
              }`}
            >
              [5] C4
            </span>
          )}
        </div>

        <div className="flex items-baseline gap-3 rounded-xl border border-white/15 bg-slate-950/85 px-4 py-2.5 shadow-2xl backdrop-blur">
          <span className="text-xs font-black tracking-wider text-amber-300">
            {localPlayer.activeSlot === 'grenade'
              ? GRENADES[localPlayer.activeGrenade].name
              : localPlayer.activeSlot === 'c4'
                ? 'C4 PATLAYICI'
                : activeWep.shortName}
          </span>
          {activeWep.magSize > 0 && localPlayer.activeSlot !== 'grenade' && localPlayer.activeSlot !== 'c4' && (
            <div className="flex items-baseline gap-1 font-mono">
              <span className={`text-3xl font-black tabular-nums ${magAmmo <= Math.ceil(activeWep.magSize * 0.25) ? 'text-rose-400' : 'text-white'}`}>
                {magAmmo}
              </span>
              <span className="text-sm font-bold text-slate-400">/ {resAmmo}</span>
            </div>
          )}
        </div>
      </div>

      {/* Radio Menu (Z/X/C) */}
      {showRadio && (
        <div className="pointer-events-auto absolute top-1/2 left-4 -translate-y-1/2 rounded-xl border border-amber-400/40 bg-slate-950/92 p-3 text-xs shadow-2xl">
          <div className="mb-2 font-black text-amber-300">📻 TAKTİK RADYO</div>
          <div className="flex flex-col gap-1">
            {[
              ['z1', '1. Beni takip edin!'],
              ['z2', '2. A Bölgesine gidelim!'],
              ['z3', '3. B Bölgesine gidelim!'],
              ['x1', '4. Düşman görüldü!'],
              ['x2', '5. Destek lazım!'],
              ['c2', '6. Güzel atış!'],
            ].map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => onRadioSelect(code)}
                className="rounded px-2 py-1 text-left font-bold text-slate-200 hover:bg-amber-500/25 hover:text-white"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* TAB CS2 Scoreboard */}
      {showScoreboard && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/45 backdrop-blur-xs">
          <div className="w-[760px] max-w-[94vw] rounded-2xl border border-white/15 bg-slate-950/95 p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-2 font-black tracking-wide text-amber-300">
                <Users className="h-4 w-4" /> SUN STRIKE 2 — DUST II SKOR TABLOSU
              </div>
              <div className="font-mono text-xs text-slate-400">
                CT {state.ctScore} — {state.tScore} T
              </div>
            </div>
            {(['ct', 't'] as const).map((team) => {
              const list = state.players
                .filter((p) => p.team === team)
                .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
              return (
                <div key={team} className="mb-3 last:mb-0">
                  <div
                    className={`mb-1 rounded px-2.5 py-1 text-xs font-black ${
                      team === 'ct' ? 'bg-sky-500/20 text-sky-300' : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {team === 'ct' ? 'COUNTER-TERRORISTS (SAS)' : 'TERRORISTS (PHOENIX)'}
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="text-[10px] text-slate-400">
                      <tr>
                        <th className="py-1 pl-2">Oyuncu</th>
                        <th>Durum</th>
                        <th className="text-right">Para</th>
                        <th className="text-right">K</th>
                        <th className="text-right">D</th>
                        <th className="pr-2 text-right">Hasar</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((p) => (
                        <tr
                          key={p.id}
                          className={`border-t border-white/5 ${
                            p.id === localPlayer.id ? 'bg-white/10 font-bold' : ''
                          }`}
                        >
                          <td className="py-1.5 pl-2">
                            {p.name} {p.isBot && <span className="text-[10px] text-slate-500">[BOT]</span>}
                          </td>
                          <td>
                            {p.alive ? (
                              <span className="text-emerald-400">CANLI</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                <Skull className="h-3 w-3" /> ÖLÜ
                              </span>
                            )}
                          </td>
                          <td className="text-right font-mono text-emerald-300">${p.money}</td>
                          <td className="text-right font-mono font-bold">{p.kills}</td>
                          <td className="text-right font-mono text-slate-400">{p.deaths}</td>
                          <td className="pr-2 text-right font-mono text-amber-200">{p.damageDealt}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pointer Lock Prompt Overlay (when unlocked & no modal open) */}
      {!pointerLocked && (
        <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-amber-400/40 bg-slate-950/92 px-8 py-6 text-center shadow-2xl">
            <Crosshair className="h-9 w-9 text-amber-400" />
            <div className="text-lg font-black tracking-wide">SUN STRIKE 2 — DUST II</div>
            <p className="max-w-sm text-xs text-slate-300">
              WASD: Hareket • Shift: Sessiz Yürü • Ctrl: Eğil • Sol Tık: Ateş • Sağ Tık: Dürbün (AWP) • R: Şarjör • B: Satın Al • E: C4 Kur/İmha • F: İncele • G: At • TAB: Skor
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={onRequestLock}
                className="rounded-lg bg-gradient-to-r from-amber-500 to-orange-600 px-6 py-2.5 text-sm font-black text-slate-950 shadow-lg transition hover:brightness-110"
              >
                MAÇA DEVAM ET (FAREYİ KİLİTLE)
              </button>
              <button
                type="button"
                onClick={onOpenBuyMenu}
                className="rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-black text-white hover:bg-white/20"
              >
                [B] SATIN ALMA
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-black text-white hover:bg-white/20"
              >
                AYARLAR / NİŞANGÂH
              </button>
              <button
                type="button"
                onClick={onLeaveLobby}
                className="rounded-lg border border-rose-400/40 bg-rose-950/80 px-4 py-2.5 text-xs font-black text-rose-200 hover:bg-rose-900"
              >
                LOBİYE DÖN
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
