import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  Check,
  ClipboardList,
  Coins,
  Copy,
  Crown,
  Eye,
  Flame,
  Gem,
  Gift,
  Globe,
  Lock,
  LogOut,
  Play,
  RefreshCw,
  Shield,
  ShoppingBag,
  Sparkles,
  Star,
  Swords,
  Ticket,
  Trophy,
  UserMinus,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { MpChatBox, MpInviteCard, MpPingBadge } from '../../../components/MpRoomTools';
import type { MpChatMessage } from '../../../engine/mpUtils';
import { brawlAudio } from '../audio';
import {
  BRAWLER_LIST,
  BRAWLERS,
  getBrawlerRank,
  getSunPassTierReward,
  getUpgradeCostGold,
  MODE_META,
  RARITY_META,
  scaleStatByLevel,
  STAR_POWER_COST_GOLD,
  STAR_POWER_FREE_LEVEL,
  SUN_PASS_TIER_XP,
  TROPHY_ROAD,
} from '../data';
import type { BrawlMpClient } from '../multiplayer';
import {
  buyStarrDropWithGems,
  claimQuestReward,
  claimSunPassTier,
  hasStarPowerUnlocked,
  saveBrawlData,
  unlockBrawlerWithGold,
  unlockStarPower,
  upgradeBrawlerLevel,
} from '../save';
import type {
  BrawlDifficulty,
  BrawlerId,
  BrawlMode,
  BrawlRoomListing,
  BrawlRoomState,
  BrawlSaveData,
} from '../types';
import { BrawlerCanvasPortrait } from './BrawlerCanvasPortrait';
import { StarrDropModal } from './StarrDropModal';

interface BrawlLobbyProps {
  save: BrawlSaveData;
  onUpdateSave: (next: BrawlSaveData) => void;
  onStartSolo: (
    mode: BrawlMode,
    brawlerId: BrawlerId,
    playerName: string,
    difficulty: BrawlDifficulty,
  ) => void;
  mpClient: BrawlMpClient;
  mpConnected: boolean;
  mpPlayerId: string;
  mpPingMs: number | null;
  mpRoom: BrawlRoomState | null;
  mpIsSpectator?: boolean;
  mpChat?: MpChatMessage[];
  autoOpenMp?: boolean;
  mpPublicRooms: BrawlRoomListing[];
  mpLocalHost: string;
  mpError: string | null;
  onOpenMpTab: () => void;
}

const DIFF_META: Record<BrawlDifficulty, { name: string; color: string; bg: string }> = {
  easy: { name: 'KOLAY', color: '#4ade80', bg: '#14532d' },
  normal: { name: 'ORTA', color: '#facc15', bg: '#713f12' },
  hard: { name: 'ZOR', color: '#fb7185', bg: '#7f1d1d' },
};

const DIFF_ORDER: BrawlDifficulty[] = ['easy', 'normal', 'hard'];

type LobbyOverlay = null | 'brawlers' | 'road' | 'quests' | 'shop' | 'modes' | 'mp' | 'hero_info';

/**
 * Animated Canvas Sunset Skyline Backdrop matching the exact Brawl Stars main lobby reference:
 * Magenta-to-sunset-orange gradient sky, giant glowing sun/moon disk, stylized city towers,
 * subtle Brawl watermark pattern, spotlight arena floor, and floating embers!
 */
const BrawlSunsetBackdrop: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let raf = 0;

    const sparkles = Array.from({ length: 28 }, (_, i) => ({
      x: (i * 0.037 + 0.05) % 1,
      y: (i * 0.071 + 0.1) % 0.85,
      speed: 0.008 + (i % 5) * 0.004,
      size: 1.8 + (i % 3) * 1.1,
      phase: i * 1.1,
    }));

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const t = now * 0.001;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(320, Math.floor(rect.width * dpr));
      const h = Math.max(240, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      const vw = rect.width;
      const vh = rect.height;
      const horizonY = vh * 0.72;

      // 1. Vibrant Magenta -> Crimson -> Warm Sunset Orange Sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, '#9d0c4e');
      skyGrad.addColorStop(0.42, '#cc2357');
      skyGrad.addColorStop(0.78, '#e85143');
      skyGrad.addColorStop(1, '#f58840');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, vw, horizonY + 10);

      // 2. Subtle Brawl-style tiled watermark circles in sky
      ctx.save();
      ctx.globalAlpha = 0.06;
      ctx.fillStyle = '#3b0724';
      const cell = 76;
      const driftX = (t * 8) % cell;
      for (let gx = -cell; gx < vw + cell; gx += cell) {
        for (let gy = -cell; gy < horizonY; gy += cell) {
          const ox = gx + driftX + (Math.floor(gy / cell) % 2) * (cell * 0.5);
          ctx.beginPath();
          ctx.arc(ox, gy, 18, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 3. Giant Glowing Cream-Gold Sun/Moon Disk behind the Brawler!
      const sunX = vw * 0.5;
      const sunY = vh * 0.49;
      const sunR = Math.min(vw * 0.22, vh * 0.34);

      const haloGrad = ctx.createRadialGradient(sunX, sunY, sunR * 0.7, sunX, sunY, sunR * 1.65);
      haloGrad.addColorStop(0, 'rgba(255, 224, 165, 0.42)');
      haloGrad.addColorStop(0.55, 'rgba(251, 146, 60, 0.16)');
      haloGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR * 1.65, 0, Math.PI * 2);
      ctx.fill();

      const diskGrad = ctx.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
      diskGrad.addColorStop(0, '#fff7dc');
      diskGrad.addColorStop(0.65, '#ffe4b0');
      diskGrad.addColorStop(1, '#f7ba7c');
      ctx.fillStyle = diskGrad;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
      ctx.fill();

      // 4. Far Atmospheric Skyline Silhouettes
      ctx.fillStyle = 'rgba(130, 34, 48, 0.55)';
      const farBuildings = [
        [0.02, 0.08, 0.22],
        [0.18, 0.07, 0.16],
        [0.30, 0.06, 0.11],
        [0.64, 0.06, 0.14],
        [0.73, 0.08, 0.24],
        [0.88, 0.09, 0.19],
      ];
      for (const [bx, bw, bh] of farBuildings) {
        ctx.fillRect(bx * vw, horizonY - bh * vh, bw * vw, bh * vh + 10);
      }

      // 5. Foreground Stylized City Towers (Left & Right Framing, just like reference!)
      const drawBuilding = (xFrac: number, wFrac: number, hFrac: number, litSide: 'left' | 'right', spire = false) => {
        const bx = xFrac * vw;
        const bw = wFrac * vw;
        const bh = hFrac * vh;
        const by = horizonY - bh;

        // Main dark warm-brown body
        ctx.fillStyle = '#3a1a1d';
        ctx.fillRect(bx, by, bw, bh + 18);

        // Sunlit rim side facing the giant sun!
        ctx.fillStyle = '#8b3e28';
        const rimW = Math.max(8, bw * 0.22);
        if (litSide === 'right') {
          ctx.fillRect(bx + bw - rimW, by, rimW, bh + 18);
        } else {
          ctx.fillRect(bx, by, rimW, bh + 18);
        }

        // Optional roof spire
        if (spire) {
          ctx.fillStyle = '#3a1a1d';
          ctx.fillRect(bx + bw * 0.28, by - 14, bw * 0.44, 14);
          ctx.fillRect(bx + bw * 0.45, by - 28, bw * 0.1, 14);
        }

        // Warm glowing windows
        ctx.fillStyle = 'rgba(253, 186, 116, 0.48)';
        const cols = Math.max(2, Math.floor(bw / 22));
        const rows = Math.max(2, Math.floor(bh / 26));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if ((r + c * 3) % 4 === 0) continue;
            const wx = bx + 8 + c * ((bw - 16) / cols);
            const wy = by + 12 + r * ((bh - 20) / rows);
            ctx.fillRect(wx, wy, 7, 10);
          }
        }
      };

      // Left city cluster
      drawBuilding(-0.01, 0.08, 0.26, 'right', false);
      drawBuilding(0.09, 0.095, 0.36, 'right', true);
      drawBuilding(0.21, 0.085, 0.18, 'right', false);
      drawBuilding(0.30, 0.055, 0.09, 'right', false);

      // Right city cluster
      drawBuilding(0.67, 0.06, 0.14, 'left', false);
      drawBuilding(0.74, 0.08, 0.18, 'left', false);
      drawBuilding(0.83, 0.10, 0.37, 'left', false);
      drawBuilding(0.935, 0.08, 0.25, 'left', true);

      // 6. Arena Street / Ground Stage with Spotlight Ring!
      const floorGrad = ctx.createLinearGradient(0, horizonY, 0, vh);
      floorGrad.addColorStop(0, '#46262a');
      floorGrad.addColorStop(0.32, '#331c24');
      floorGrad.addColorStop(1, '#1d1018');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, horizonY, vw, vh - horizonY);

      // Warm horizon bounce line
      ctx.fillStyle = 'rgba(251, 146, 60, 0.35)';
      ctx.fillRect(0, horizonY - 2, vw, 5);

      // Glowing Hero Pedestal Spotlight Ring!
      const spotY = horizonY + (vh - horizonY) * 0.28;
      const spotRx = Math.min(200, vw * 0.22);
      const spotRy = 34;
      const spotGrad = ctx.createRadialGradient(sunX, spotY, 12, sunX, spotY, spotRx);
      spotGrad.addColorStop(0, 'rgba(255, 214, 150, 0.42)');
      spotGrad.addColorStop(0.6, 'rgba(234, 88, 12, 0.22)');
      spotGrad.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = spotGrad;
      ctx.beginPath();
      ctx.ellipse(sunX, spotY, spotRx, spotRy, 0, 0, Math.PI * 2);
      ctx.fill();

      // 7. Drifting Golden Star Sparkles
      for (const s of sparkles) {
        const sy = ((s.y - t * s.speed) % 0.85 + 0.85) % 0.85;
        const alpha = 0.25 + Math.sin(t * 2.8 + s.phase) * 0.25;
        ctx.fillStyle = `rgba(255, 241, 184, ${Math.max(0.05, alpha)})`;
        ctx.beginPath();
        ctx.arc(s.x * vw, sy * vh, s.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />;
};

export const BrawlLobby: React.FC<BrawlLobbyProps> = ({
  save,
  onUpdateSave,
  onStartSolo,
  mpClient,
  mpConnected,
  mpPlayerId,
  mpPingMs,
  mpRoom,
  mpIsSpectator = false,
  mpChat = [],
  autoOpenMp = false,
  mpPublicRooms,
  mpLocalHost,
  mpError,
  onOpenMpTab,
}) => {
  const [overlay, setOverlay] = useState<LobbyOverlay>(autoOpenMp ? 'mp' : null);
  const [starrOpen, setStarrOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [muted, setMuted] = useState(brawlAudio.muted);

  useEffect(() => {
    setMuted(brawlAudio.muted);
    return brawlAudio.subscribeMute(setMuted);
  }, []);
  const [editingName, setEditingName] = useState(false);
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('sun_brawl_name') || 'YıldızTR';
    } catch {
      return 'YıldızTR';
    }
  });
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [serverHostInput, setServerHostInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedIp, setCopiedIp] = useState(false);

  useEffect(() => {
    if (autoOpenMp) setOverlay('mp');
  }, [autoOpenMp]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2300);
  };

  const selectedSpec = BRAWLERS[save.selectedBrawler];
  const selectedLevel = save.brawlerLevels[save.selectedBrawler] ?? 1;
  const selectedBrawlerTrophies = save.brawlerTrophies[save.selectedBrawler] ?? 0;
  const selectedRank = getBrawlerRank(selectedBrawlerTrophies);
  const selectedUpgradeCost = getUpgradeCostGold(selectedLevel);
  const selectedHasStarPower = hasStarPowerUnlocked(save, selectedSpec.id);
  const selectedRarity = RARITY_META[selectedSpec.rarity];
  const selectedModeMeta = MODE_META[save.selectedMode];
  const diffMeta = DIFF_META[save.botDifficulty ?? 'normal'];

  const isHost = Boolean(mpRoom && mpRoom.hostId === mpPlayerId);
  const myMpMember = mpRoom?.players.find((p) => p.id === mpPlayerId) ?? null;

  // Next Trophy Road Milestone progress
  const nextMilestone =
    TROPHY_ROAD.find((m) => save.trophies < m.trophies) ?? TROPHY_ROAD[TROPHY_ROAD.length - 1];
  const prevMilestoneTrophies =
    [...TROPHY_ROAD].reverse().find((m) => save.trophies >= m.trophies)?.trophies ?? 0;
  const trophyProgressPct =
    nextMilestone.trophies > prevMilestoneTrophies
      ? Math.min(
          100,
          ((save.trophies - prevMilestoneTrophies) /
            (nextMilestone.trophies - prevMilestoneTrophies)) *
            100,
        )
      : 100;

  // Notification badges!
  const claimableRoadCount = TROPHY_ROAD.filter(
    (m) => save.trophies >= m.trophies && !save.claimedMilestones.includes(m.trophies),
  ).length;
  const claimableQuestsCount = (save.quests ?? []).filter(
    (q) => !q.claimed && q.progress >= q.target,
  ).length;
  const claimablePassTiers = Array.from({ length: Math.max(0, save.passTier ?? 1) }, (_, i) => i + 1).filter(
    (t) => !(save.claimedPassTiers ?? []).includes(t),
  );
  const affordableUpgradeCount = save.unlockedBrawlers.filter((id) => {
    const lv = save.brawlerLevels[id] ?? 1;
    return lv < 11 && save.gold >= getUpgradeCostGold(lv);
  }).length;

  const claimMilestone = (trophiesReq: number) => {
    const ms = TROPHY_ROAD.find((m) => m.trophies === trophiesReq);
    if (!ms || save.trophies < ms.trophies || save.claimedMilestones.includes(ms.trophies)) return;
    const next: BrawlSaveData = {
      ...save,
      claimedMilestones: [...save.claimedMilestones, ms.trophies],
      unlockedBrawlers: [...save.unlockedBrawlers],
      unlockedAchievements: [...save.unlockedAchievements],
    };
    if (ms.rewardType === 'gold' && ms.amount) {
      next.gold += ms.amount;
      showToast(`+${ms.amount} Altın alındı!`);
    } else if (ms.rewardType === 'starr_drop' && ms.amount) {
      next.pendingStarrDrops += ms.amount;
      showToast(`+${ms.amount} Yıldız Hediyesi eklendi!`);
    } else if (ms.rewardType === 'brawler' && ms.brawlerId) {
      if (!next.unlockedBrawlers.includes(ms.brawlerId)) {
        next.unlockedBrawlers.push(ms.brawlerId);
        next.selectedBrawler = ms.brawlerId;
        showToast(`${BRAWLERS[ms.brawlerId].name} açıldı!`);
      } else {
        next.gold += 300;
        showToast('Savaşçı zaten açıktı — +300 Altın verildi!');
      }
    }
    if (next.unlockedBrawlers.length >= 5 && !next.unlockedAchievements.includes('collector_5')) {
      next.unlockedAchievements.push('collector_5');
    }
    saveBrawlData(next);
    onUpdateSave(next);
  };

  const cycleDifficulty = () => {
    const curIdx = DIFF_ORDER.indexOf(save.botDifficulty ?? 'normal');
    const nextDiff = DIFF_ORDER[(curIdx + 1) % DIFF_ORDER.length];
    const next = { ...save, botDifficulty: nextDiff };
    saveBrawlData(next);
    onUpdateSave(next);
    showToast(`Bot Zorluğu: ${DIFF_META[nextDiff].name}`);
  };

  const toggleMute = () => {
    setMuted(brawlAudio.toggleMute());
  };

  const handleSaveName = (val: string) => {
    setPlayerName(val);
    try {
      localStorage.setItem('sun_brawl_name', val);
    } catch {
      // ignore
    }
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#2b0f1b] text-white select-none">
      {/* === 1. ANIMATED SUNSET SKYLINE & GIANT SUN/MOON BACKDROP === */}
      <BrawlSunsetBackdrop />

      {/* Toast Notification */}
      {toast && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-50 -translate-x-1/2 -skew-x-6 rounded-xl border-3 border-black bg-amber-400 px-5 py-1.5 text-xs font-black text-slate-950 shadow-[0_5px_0_#000]">
          <span className="inline-block skew-x-6">{toast}</span>
        </div>
      )}

      {/* === 2. TOP BAR (AUTHENTIC BRAWL STARS LAYOUT) === */}
      <div className="relative z-20 flex items-start justify-between gap-2 px-3.5 pt-2.5">
        {/* TOP-LEFT: Profile Avatar + Kupa Yolu Progress Bar */}
        <div className="flex items-center gap-2">
          {/* Player Avatar Box */}
          <button
            type="button"
            onClick={() => setEditingName((v) => !v)}
            title="Oyuncu Adını Düzenle"
            className="group flex -skew-x-6 items-center gap-2 rounded-xl border-3 border-black bg-[#1b2b52] px-2.5 py-1.5 shadow-[0_4px_0_#000] transition hover:brightness-110"
          >
            <div className="h-9 w-9 skew-x-6 overflow-hidden rounded-lg border-2 border-black bg-gradient-to-b from-amber-300 to-orange-500">
              <img
                src={`/assets/sun-brawl/brawlers/${selectedSpec.id}.png`}
                alt={selectedSpec.name}
                className="h-full w-full object-contain"
              />
            </div>
            <div className="skew-x-6 text-left">
              <div className="max-w-[96px] truncate text-xs font-black leading-tight text-white">
                {playerName || 'YıldızTR'}
              </div>
              <div className="text-[9px] font-bold text-amber-300">PROFİL ✎</div>
            </div>
          </button>

          {/* Kupa Yolu Progress Strip */}
          <button
            type="button"
            onClick={() => setOverlay('road')}
            className="relative flex -skew-x-6 flex-col justify-center rounded-xl border-3 border-black bg-[#1b2b52] px-3.5 py-1.5 shadow-[0_4px_0_#000] transition hover:brightness-110"
          >
            <div className="flex skew-x-6 items-center gap-2">
              <Trophy className="h-4 w-4 fill-amber-400 text-amber-300" />
              <span className="font-mono text-base font-black leading-none text-amber-300 drop-shadow-[0_2px_0_#000]">
                {save.trophies}
              </span>
              <span className="text-[10px] font-black text-sky-200">
                / {nextMilestone.trophies}
              </span>
            </div>
            <div className="mt-1 h-2 w-32 skew-x-6 overflow-hidden rounded-full border border-black bg-black/60">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-yellow-300 transition-all"
                style={{ width: `${trophyProgressPct}%` }}
              />
            </div>
            {claimableRoadCount > 0 && (
              <span className="absolute -right-2 -top-2 flex h-5 w-5 skew-x-6 animate-bounce items-center justify-center rounded-full border-2 border-black bg-rose-500 text-[10px] font-black text-white shadow">
                {claimableRoadCount}
              </span>
            )}
          </button>
        </div>

        {/* TOP-RIGHT: Currencies (Altın, Elmas, Yıldız Hediyesi) + Mute */}
        <div className="flex items-center gap-2">
          {/* Gold Pill */}
          <div className="flex -skew-x-6 items-center gap-1.5 rounded-xl border-3 border-black bg-[#141f3f]/95 px-3 py-1.5 shadow-[0_4px_0_#000]">
            <Coins className="h-4 w-4 skew-x-6 text-amber-400" />
            <span className="skew-x-6 font-mono text-sm font-black text-white">{save.gold}</span>
          </div>

          {/* Gems Pill */}
          <button
            type="button"
            onClick={() => setOverlay('shop')}
            className="flex -skew-x-6 items-center gap-1.5 rounded-xl border-3 border-black bg-[#141f3f]/95 px-3 py-1.5 shadow-[0_4px_0_#000] transition hover:brightness-115"
          >
            <Gem className="h-4 w-4 skew-x-6 text-emerald-400" />
            <span className="skew-x-6 font-mono text-sm font-black text-emerald-300">
              {save.gems ?? 0}
            </span>
          </button>

          {/* Pending Starr Drops Pill */}
          <button
            type="button"
            onClick={() => {
              if (save.pendingStarrDrops > 0) setStarrOpen(true);
              else setOverlay('shop');
            }}
            className={`relative flex -skew-x-6 items-center gap-1.5 rounded-xl border-3 border-black px-3 py-1.5 shadow-[0_4px_0_#000] transition ${
              save.pendingStarrDrops > 0
                ? 'animate-pulse bg-gradient-to-r from-fuchsia-500 via-amber-400 to-yellow-300 text-slate-950'
                : 'bg-[#141f3f]/95 text-slate-300 hover:brightness-115'
            }`}
          >
            <Star
              className={`h-4 w-4 skew-x-6 ${
                save.pendingStarrDrops > 0 ? 'fill-slate-950 text-slate-950' : 'text-amber-300'
              }`}
            />
            <span className="skew-x-6 font-mono text-sm font-black">{save.pendingStarrDrops}</span>
          </button>

          {/* Audio Mute */}
          <button
            type="button"
            onClick={toggleMute}
            aria-label="Sesi Aç veya Kapat"
            className="flex h-10 w-10 -skew-x-6 items-center justify-center rounded-xl border-3 border-black bg-[#1b2b52] text-white shadow-[0_4px_0_#000] transition hover:bg-[#283f78]"
          >
            {muted ? <VolumeX className="h-4 w-4 skew-x-6 text-rose-400" /> : <Volume2 className="h-4 w-4 skew-x-6 text-amber-300" />}
          </button>
        </div>
      </div>

      {/* Inline Player Name Editor Popup */}
      {editingName && (
        <div className="absolute left-4 top-18 z-40 flex items-center gap-2 rounded-2xl border-3 border-black bg-[#132048] p-2.5 shadow-[0_6px_0_#000]">
          <input
            type="text"
            maxLength={16}
            autoFocus
            value={playerName}
            onChange={(e) => handleSaveName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && setEditingName(false)}
            className="w-36 rounded-lg border-2 border-black bg-[#09112b] px-2.5 py-1 text-xs font-black text-white focus:border-amber-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setEditingName(false)}
            className="rounded-lg border-2 border-black bg-emerald-400 px-2.5 py-1 text-xs font-black text-slate-950"
          >
            OK
          </button>
        </div>
      )}

      {/* === 3. MAIN OPEN STAGE (LEFT SIDEBAR + CENTER HERO + RIGHT SIDEBAR) === */}
      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-between px-3.5 py-2">
        {/* LEFT VERTICAL BRAWL SIDEBAR */}
        <div className="flex flex-col gap-2.5">
          {/* MAĞAZA / YILDIZ HEDİYESİ */}
          <button
            type="button"
            onClick={() => {
              if (save.pendingStarrDrops > 0) setStarrOpen(true);
              else setOverlay('shop');
            }}
            className="relative flex w-22 -skew-x-6 flex-col items-center rounded-xl border-3 border-black bg-gradient-to-b from-yellow-300 to-amber-500 py-2 text-slate-950 shadow-[0_5px_0_#000] transition hover:scale-105 active:translate-y-0.5"
          >
            <ShoppingBag className="h-6 w-6 skew-x-6" />
            <span className="mt-0.5 skew-x-6 text-[10px] font-black tracking-tight">MAĞAZA</span>
            {save.pendingStarrDrops > 0 && (
              <span className="absolute -right-2 -top-2 skew-x-6 animate-pulse rounded-md border-2 border-black bg-rose-500 px-1.5 py-0.5 text-[9px] font-black text-white">
                {save.pendingStarrDrops} ★
              </span>
            )}
          </button>

          {/* SAVAŞÇILAR */}
          <button
            type="button"
            onClick={() => setOverlay('brawlers')}
            className="relative flex w-22 -skew-x-6 flex-col items-center rounded-xl border-3 border-black bg-gradient-to-b from-[#2563eb] to-[#1d4ed8] py-2 text-white shadow-[0_5px_0_#000] transition hover:scale-105 active:translate-y-0.5"
          >
            <Swords className="h-6 w-6 skew-x-6 text-amber-300" />
            <span className="mt-0.5 skew-x-6 text-[10px] font-black">SAVAŞÇILAR</span>
            <span className="skew-x-6 text-[9px] font-extrabold text-sky-200">
              {save.unlockedBrawlers.length}/8
            </span>
            {affordableUpgradeCount > 0 && (
              <span className="absolute -right-2 -top-2 flex h-5 w-5 skew-x-6 items-center justify-center rounded-full border-2 border-black bg-emerald-400 text-[10px] font-black text-slate-950">
                {affordableUpgradeCount}
              </span>
            )}
          </button>

          {/* KUPA YOLU */}
          <button
            type="button"
            onClick={() => setOverlay('road')}
            className="relative flex w-22 -skew-x-6 flex-col items-center rounded-xl border-3 border-black bg-gradient-to-b from-emerald-500 to-green-700 py-2 text-white shadow-[0_5px_0_#000] transition hover:scale-105 active:translate-y-0.5"
          >
            <Trophy className="h-6 w-6 skew-x-6 text-yellow-300" />
            <span className="mt-0.5 skew-x-6 text-[10px] font-black">KUPA YOLU</span>
            {claimableRoadCount > 0 && (
              <span className="absolute -right-2 -top-2 flex h-5 w-5 skew-x-6 animate-bounce items-center justify-center rounded-full border-2 border-black bg-rose-500 text-[10px] font-black text-white">
                {claimableRoadCount}
              </span>
            )}
          </button>

          {/* GÖREVLER */}
          <button
            type="button"
            onClick={() => setOverlay('quests')}
            className="relative flex w-22 -skew-x-6 flex-col items-center rounded-xl border-3 border-black bg-gradient-to-b from-sky-400 to-blue-600 py-2 text-white shadow-[0_5px_0_#000] transition hover:scale-105 active:translate-y-0.5"
          >
            <ClipboardList className="h-6 w-6 skew-x-6 text-white" />
            <span className="mt-0.5 skew-x-6 text-[10px] font-black">GÖREVLER</span>
            {claimableQuestsCount > 0 && (
              <span className="absolute -right-2 -top-2 flex h-5 w-5 skew-x-6 animate-bounce items-center justify-center rounded-full border-2 border-black bg-amber-400 text-[10px] font-black text-slate-950">
                {claimableQuestsCount}
              </span>
            )}
          </button>
        </div>

        {/* CENTER STAGE: RANK/POWER RIBBON + GIANT BRAWLER STANDING IN FRONT OF THE SUN! */}
        <div className="flex flex-col items-center justify-center">
          {/* TOP-CENTER BRAWLER RANK / TROPHIES / POWER / GADGET / SUPER RIBBON */}
          <button
            type="button"
            onClick={() => setOverlay('hero_info')}
            className="mb-2 flex -skew-x-6 items-center gap-2 rounded-2xl border-3 border-black bg-[#191d38]/92 px-3.5 py-1.5 shadow-[0_5px_0_#000] transition hover:scale-105"
          >
            {/* Purple Rank Shield */}
            <div className="flex skew-x-6 flex-col items-center rounded-lg border-2 border-black bg-gradient-to-b from-fuchsia-500 to-purple-700 px-2 py-0.5 leading-none">
              <span className="text-[8px] font-black text-purple-100">KADEME</span>
              <span className="font-mono text-sm font-black text-white">{selectedRank}</span>
            </div>

            {/* Brawler Trophies */}
            <div className="flex skew-x-6 items-center gap-1 rounded-lg border-2 border-black bg-black/55 px-2.5 py-1">
              <Trophy className="h-3.5 w-3.5 fill-amber-400 text-amber-300" />
              <span className="font-mono text-sm font-black text-amber-200">
                {selectedBrawlerTrophies}
              </span>
            </div>

            {/* Power Level Purple Circle */}
            <div className="flex h-8 w-8 skew-x-6 items-center justify-center rounded-full border-2 border-black bg-gradient-to-b from-fuchsia-400 to-purple-600 font-mono text-sm font-black text-white shadow">
              {selectedLevel}
            </div>

            {/* Green Gadget Diamond */}
            <div
              title={`Aksesuar: ${selectedSpec.gadgetName}`}
              className="flex h-7 w-7 skew-x-6 items-center justify-center rounded-lg border-2 border-black bg-emerald-400 text-slate-950 shadow"
            >
              <Zap className="h-4 w-4 fill-slate-950" />
            </div>

            {/* Gold Super Badge */}
            <div
              title={`Süper: ${selectedSpec.superName}`}
              className="flex h-7 w-7 skew-x-6 items-center justify-center rounded-lg border-2 border-black bg-amber-400 text-slate-950 shadow"
            >
              <Flame className="h-4 w-4 fill-slate-950" />
            </div>

            {/* Star Power Badge */}
            <div
              title={`Yıldız Gücü: ${selectedSpec.starPowerName}${selectedHasStarPower ? ' (AKTİF)' : ' (KİLİTLİ)'}`}
              className={`flex h-7 w-7 skew-x-6 items-center justify-center rounded-lg border-2 border-black shadow ${
                selectedHasStarPower ? 'bg-yellow-300 text-slate-950' : 'bg-slate-700/80 text-slate-400'
              }`}
            >
              <Star className={`h-4 w-4 ${selectedHasStarPower ? 'fill-slate-950' : ''}`} />
            </div>

            {/* Purple Hypercharge Badge */}
            <div
              title={`Hiperşarj [C / SHIFT]: ${selectedSpec.hyperName}`}
              className="flex h-7 w-7 skew-x-6 items-center justify-center rounded-lg border-2 border-black bg-gradient-to-b from-fuchsia-400 to-purple-600 text-white shadow"
            >
              <Sparkles className="h-4 w-4" />
            </div>
          </button>

          {/* GIANT CLICKABLE HERO CHARACTER */}
          <button
            type="button"
            onClick={() => setOverlay('hero_info')}
            className="group relative flex flex-col items-center focus:outline-none"
          >
            {/* Floating Player Tag bubble like reference screenshot */}
            <div className="mb-1 rounded-xl border-2 border-black bg-white/95 px-3 py-0.5 text-[11px] font-black text-slate-950 shadow-md">
              {playerName || 'YıldızTR'} •{' '}
              <span style={{ color: selectedRarity.border }}>{selectedSpec.name}</span>
            </div>

            <BrawlerCanvasPortrait
              brawlerId={selectedSpec.id}
              size={260}
              className="transition-transform duration-200 group-hover:scale-105"
            />
          </button>

          {/* Hero Name + Quick Upgrade Pill right under feet */}
          <div className="mt-1 flex items-center gap-2">
            <span className="text-2xl font-black tracking-wider text-amber-300 drop-shadow-[0_4px_0_#000]">
              {selectedSpec.name}
            </span>
            {selectedLevel < 11 && (
              <button
                type="button"
                onClick={() => {
                  const res = upgradeBrawlerLevel(save, selectedSpec.id);
                  onUpdateSave(res.save);
                  showToast(res.msg);
                }}
                className={`flex -skew-x-6 items-center gap-1 rounded-xl border-2 border-black px-3 py-1 text-xs font-black shadow-[0_3px_0_#000] transition hover:brightness-110 ${
                  save.gold >= selectedUpgradeCost
                    ? 'bg-emerald-400 text-slate-950'
                    : 'bg-[#1f2947] text-slate-300'
                }`}
              >
                <ArrowUpCircle className="h-3.5 w-3.5 skew-x-6" />
                <span className="skew-x-6">YÜKSELT ({selectedUpgradeCost} 🪙)</span>
              </button>
            )}
          </div>
        </div>

        {/* RIGHT VERTICAL SIDEBAR (LAN MULTIPLAYER + BOT DIFFICULTY + HERO INFO) */}
        <div className="flex flex-col items-end gap-2.5">
          {/* ÇOK OYUNCULU (LAN) */}
          <button
            type="button"
            onClick={() => {
              onOpenMpTab();
              setOverlay('mp');
            }}
            className="relative flex w-24 -skew-x-6 flex-col items-center rounded-xl border-3 border-black bg-gradient-to-b from-emerald-400 to-teal-600 py-2 text-slate-950 shadow-[0_5px_0_#000] transition hover:scale-105 active:translate-y-0.5"
          >
            <Users className="h-6 w-6 skew-x-6" />
            <span className="mt-0.5 skew-x-6 text-[10px] font-black leading-tight">
              ÇOK OYUNCULU
            </span>
            <span className="skew-x-6 text-[9px] font-extrabold text-emerald-950">LAN / AĞ</span>
            {mpPublicRooms.length > 0 && (
              <span className="absolute -left-2 -top-2 flex h-5 w-5 skew-x-6 animate-bounce items-center justify-center rounded-full border-2 border-black bg-amber-300 text-[10px] font-black text-slate-950">
                {mpPublicRooms.length}
              </span>
            )}
          </button>

          {/* BOT ZORLUĞU CYCLE */}
          <button
            type="button"
            onClick={cycleDifficulty}
            className="flex w-24 -skew-x-6 flex-col items-center rounded-xl border-3 border-black py-2 text-white shadow-[0_5px_0_#000] transition hover:scale-105 active:translate-y-0.5"
            style={{ backgroundColor: diffMeta.bg }}
          >
            <Shield className="h-5 w-5 skew-x-6" style={{ color: diffMeta.color }} />
            <span className="mt-0.5 skew-x-6 text-[9px] font-black text-white/80">BOT ZORLUĞU</span>
            <span
              className="skew-x-6 text-xs font-black tracking-wide"
              style={{ color: diffMeta.color }}
            >
              {diffMeta.name}
            </span>
          </button>

          {/* SAVAŞÇI DETAY */}
          <button
            type="button"
            onClick={() => setOverlay('hero_info')}
            className="flex w-24 -skew-x-6 flex-col items-center rounded-xl border-3 border-black bg-[#1c2b54] py-2 text-white shadow-[0_5px_0_#000] transition hover:scale-105 active:translate-y-0.5"
          >
            <Sparkles className="h-5 w-5 skew-x-6 text-amber-300" />
            <span className="mt-0.5 skew-x-6 text-[10px] font-black">YETENEKLER</span>
          </button>
        </div>
      </div>

      {/* === 4. BOTTOM ACTION DOCK (LEFT: SUN PASS XP | RIGHT: MODE CARD + MASSIVE GOLDEN OYNA!) === */}
      <div className="relative z-20 flex flex-wrap items-end justify-between gap-3 px-4 pb-3.5 pt-1">
        {/* BOTTOM-LEFT: Iconic Yellow SUN PASS Ticket + XP Bar */}
        <button
          type="button"
          onClick={() => setOverlay('quests')}
          className="relative flex -skew-x-6 items-center gap-3 rounded-2xl border-4 border-black bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 px-4 py-2 text-slate-950 shadow-[0_6px_0_#000] transition hover:brightness-108 active:translate-y-0.5"
        >
          <div className="flex h-11 w-11 skew-x-6 flex-col items-center justify-center rounded-xl border-2 border-black bg-slate-950 text-amber-300">
            <Ticket className="h-4 w-4" />
            <span className="font-mono text-xs font-black leading-none">{save.passTier ?? 1}</span>
          </div>
          <div className="skew-x-6 text-left">
            <div className="text-xs font-black uppercase tracking-wide text-slate-950">
              SUN PASS • KADEME {save.passTier ?? 1}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <div className="h-3 w-32 overflow-hidden rounded-full border-2 border-black bg-slate-950/80">
                <div
                  className="h-full bg-gradient-to-r from-emerald-400 to-lime-300 transition-all"
                  style={{
                    width: `${Math.min(100, ((save.passXp ?? 0) / SUN_PASS_TIER_XP) * 100)}%`,
                  }}
                />
              </div>
              <span className="font-mono text-[11px] font-black text-slate-950">
                {save.passXp ?? 0}/{SUN_PASS_TIER_XP} XP
              </span>
            </div>
          </div>
          {(claimablePassTiers.length > 0 || claimableQuestsCount > 0) && (
            <span className="absolute -right-2 -top-2 flex h-6 min-w-6 skew-x-6 animate-bounce items-center justify-center rounded-full border-2 border-black bg-rose-500 px-1 text-[11px] font-black text-white shadow">
              {claimablePassTiers.length + claimableQuestsCount}
            </span>
          )}
        </button>

        {/* BOTTOM-RIGHT: Skewed Event/Mode Selector Card + Massive Golden OYNA Button */}
        <div className="flex items-end gap-3">
          {/* Event / Mode Selector Card */}
          <button
            type="button"
            onClick={() => setOverlay('modes')}
            className="group flex -skew-x-6 items-center gap-3 rounded-2xl border-4 border-black bg-[#192852]/95 px-4 py-2.5 text-left shadow-[0_6px_0_#000] transition hover:bg-[#233975] active:translate-y-0.5"
          >
            <div
              className="flex h-12 w-12 skew-x-6 items-center justify-center rounded-xl border-2 border-black text-lg font-black text-slate-950 shadow"
              style={{ backgroundColor: selectedModeMeta.color }}
            >
              {save.selectedMode === 'showdown'
                ? '☠'
                : save.selectedMode === 'gem_grab'
                  ? '💎'
                  : save.selectedMode === 'brawl_ball'
                    ? '⚽'
                    : save.selectedMode === 'knockout'
                      ? '🔥'
                      : '💰'}
            </div>
            <div className="skew-x-6">
              <div className="flex items-center gap-1.5">
                <span
                  className="rounded border border-black px-1.5 py-0.5 text-[9px] font-black text-slate-950"
                  style={{ backgroundColor: selectedModeMeta.color }}
                >
                  {selectedModeMeta.badge}
                </span>
                <span className="text-[10px] font-bold text-sky-300">DEĞİŞTİR ▾</span>
              </div>
              <div className="text-lg font-black leading-tight tracking-wide text-white drop-shadow-[0_2px_0_#000]">
                {selectedModeMeta.name}
              </div>
              <div className="text-[11px] font-bold text-amber-200">{selectedModeMeta.mapName}</div>
            </div>
          </button>

          {/* MASSIVE ICONIC GOLDEN OYNA BUTTON WITH STARR DROP CORNER EMBLEM! */}
          <button
            type="button"
            onClick={() =>
              onStartSolo(
                save.selectedMode,
                save.selectedBrawler,
                playerName.trim() || 'YıldızTR',
                save.botDifficulty ?? 'normal',
              )
            }
            className="relative flex -skew-x-6 items-center justify-center gap-2.5 rounded-2xl border-4 border-black bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 px-10 py-4 text-3xl font-black uppercase tracking-[0.16em] text-slate-950 shadow-[0_7px_0_#000] transition hover:scale-[1.03] hover:brightness-110 active:translate-y-1"
          >
            {/* Iconic Starr Drop Emblem perched on top-left corner of OYNA! */}
            <span className="absolute -left-3 -top-3.5 flex h-9 w-9 skew-x-6 items-center justify-center rounded-full border-3 border-black bg-gradient-to-b from-yellow-200 to-amber-500 shadow-lg">
              <Star className="h-5 w-5 fill-slate-950 text-slate-950" />
            </span>
            <Play className="h-7 w-7 skew-x-6 fill-slate-950" />
            <span className="skew-x-6 drop-shadow-[0_2px_0_rgba(255,255,255,0.45)]">OYNA</span>
          </button>
        </div>
      </div>

      {/* === 5. CLEAN OVERLAY DRAWERS / MODALS === */}
      {overlay && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#090d22]/84 p-4 backdrop-blur-md">
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border-4 border-black bg-gradient-to-b from-[#172c6b] to-[#0c183d] text-white shadow-[0_12px_0_#000]">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b-4 border-black bg-[#0d1940] px-5 py-3">
              <h2 className="text-xl font-black uppercase tracking-wider text-amber-300 drop-shadow-[0_2px_0_#000]">
                {overlay === 'brawlers' && `SAVAŞÇILAR (${save.unlockedBrawlers.length}/8)`}
                {overlay === 'road' && 'KUPA YOLU ÖDÜLLERİ'}
                {overlay === 'quests' && 'GÖREVLER & SUN PASS'}
                {overlay === 'shop' && 'MAĞAZA & YILDIZ HEDİYESİ'}
                {overlay === 'modes' && 'OYUN MODU VE HARİTA SEÇ'}
                {overlay === 'mp' && 'ÇOK OYUNCULU (LAN / AYNI AĞ)'}
                {overlay === 'hero_info' && `${selectedSpec.name} — DETAY & YÜKSELTME`}
              </h2>
              <button
                type="button"
                onClick={() => setOverlay(null)}
                className="flex items-center gap-1 rounded-xl border-2 border-black bg-rose-500 px-3.5 py-1.5 text-xs font-black text-white shadow-[0_3px_0_#000] hover:bg-rose-400"
              >
                <X className="h-4 w-4" /> KAPAT
              </button>
            </div>

            {/* Modal Body */}
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {/* --- OVERLAY: MODE PICKER --- */}
              {overlay === 'modes' && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {(['showdown', 'gem_grab', 'brawl_ball', 'knockout', 'heist'] as BrawlMode[]).map((mId) => {
                    const m = MODE_META[mId];
                    const active = save.selectedMode === mId;
                    const floorPreview =
                      mId === 'showdown' || mId === 'knockout'
                        ? '/assets/sun-brawl/maps/canyon_floor.jpg'
                        : mId === 'gem_grab' || mId === 'heist'
                          ? '/assets/sun-brawl/maps/mine_floor.jpg'
                          : '/assets/sun-brawl/maps/stadium_floor.jpg';
                    return (
                      <button
                        key={mId}
                        type="button"
                        onClick={() => {
                          const next = { ...save, selectedMode: mId };
                          saveBrawlData(next);
                          onUpdateSave(next);
                          setOverlay(null);
                          showToast(`${m.name} (${m.mapName}) seçildi!`);
                        }}
                        className={`group flex flex-col overflow-hidden rounded-2xl border-4 text-left shadow-xl transition hover:scale-[1.02] ${
                          active ? 'border-amber-300 bg-[#1e3d94]' : 'border-black bg-[#102052]'
                        }`}
                      >
                        <div
                          className="relative flex h-28 items-end justify-between bg-cover bg-center p-3"
                          style={{ backgroundImage: `url(${floorPreview})` }}
                        >
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                          <span
                            className="relative z-10 -skew-x-6 rounded border-2 border-black px-2 py-0.5 text-[10px] font-black text-slate-950"
                            style={{ backgroundColor: m.color }}
                          >
                            <span className="inline-block skew-x-6">{m.badge}</span>
                          </span>
                          {active && (
                            <span className="relative z-10 rounded-full border-2 border-black bg-amber-400 px-2.5 py-0.5 text-[10px] font-black text-slate-950">
                              SEÇİLİ ✓
                            </span>
                          )}
                        </div>
                        <div className="p-4">
                          <div className="text-xl font-black text-white drop-shadow-[0_2px_0_#000]">
                            {m.name}
                          </div>
                          <div className="text-xs font-black text-amber-300">{m.mapName}</div>
                          <p className="mt-2 text-xs text-blue-100/90">{m.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* --- OVERLAY: HERO DETAIL & QUICK UPGRADE --- */}
              {overlay === 'hero_info' && (
                <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
                  <div className="flex flex-col items-center md:col-span-5">
                    <BrawlerCanvasPortrait brawlerId={selectedSpec.id} size={230} />
                    <span
                      className="mt-2 -skew-x-6 rounded-lg border-2 border-black px-3 py-0.5 text-xs font-black uppercase text-slate-950"
                      style={{ backgroundColor: selectedRarity.border }}
                    >
                      <span className="inline-block skew-x-6">
                        {selectedRarity.name} • {selectedSpec.role}
                      </span>
                    </span>
                  </div>
                  <div className="space-y-3 md:col-span-7">
                    <div className="grid grid-cols-3 gap-2.5 text-center">
                      <div className="rounded-xl border-2 border-black bg-[#0d1a42] p-3">
                        <div className="text-[10px] font-bold text-blue-300">GÜÇ SEVİYESİ</div>
                        <div className="font-mono text-2xl font-black text-fuchsia-300">
                          Sv. {selectedLevel}
                        </div>
                      </div>
                      <div className="rounded-xl border-2 border-black bg-[#0d1a42] p-3">
                        <div className="text-[10px] font-bold text-blue-300">CAN</div>
                        <div className="font-mono text-2xl font-black text-emerald-300">
                          {scaleStatByLevel(selectedSpec.baseHp, selectedLevel)}
                        </div>
                      </div>
                      <div className="rounded-xl border-2 border-black bg-[#0d1a42] p-3">
                        <div className="text-[10px] font-bold text-blue-300">HASAR</div>
                        <div className="font-mono text-2xl font-black text-amber-300">
                          {scaleStatByLevel(selectedSpec.baseDamage, selectedLevel)}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border-2 border-black bg-[#0d1a42] p-3 text-xs">
                      <div className="font-black text-amber-300">
                        🔥 SÜPER [Sağ Tık / E]: {selectedSpec.superName}
                      </div>
                      <p className="mt-1 text-blue-100">{selectedSpec.superDesc}</p>
                    </div>
                    <div className="rounded-2xl border-2 border-black bg-[#0d1a42] p-3 text-xs">
                      <div className="font-black text-emerald-300">
                        ⚡ AKSESUAR [Q / F]: {selectedSpec.gadgetName}
                      </div>
                      <p className="mt-1 text-blue-100">{selectedSpec.gadgetDesc}</p>
                    </div>
                    <div className="rounded-2xl border-2 border-fuchsia-500/70 bg-gradient-to-r from-[#28104a] to-[#141740] p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-fuchsia-300">
                          ⚡ HİPERŞARJ [C / SHIFT]: {selectedSpec.hyperName}
                        </span>
                        <span className="rounded bg-fuchsia-500/30 px-2 py-0.5 text-[10px] font-black text-fuchsia-200">
                          AÇIK ✓
                        </span>
                      </div>
                      <p className="mt-1 text-fuchsia-100/90">
                        {selectedSpec.hyperDesc} (+%22 Hız, +%20 Hasar, +%18 Kalkan!)
                      </p>
                    </div>
                    <div className="rounded-2xl border-2 border-amber-400/70 bg-[#141d46] p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-yellow-300">
                          ★ YILDIZ GÜCÜ: {selectedSpec.starPowerName}
                        </span>
                        {selectedHasStarPower ? (
                          <span className="rounded bg-emerald-400/25 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                            AKTİF ✓
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const res = unlockStarPower(save, selectedSpec.id);
                              onUpdateSave(res.save);
                              showToast(res.msg);
                            }}
                            className="rounded-lg border-2 border-black bg-amber-400 px-2.5 py-0.5 text-[10px] font-black text-slate-950 hover:brightness-110"
                          >
                            {selectedLevel >= STAR_POWER_FREE_LEVEL
                              ? 'ÜCRETSİZ AÇ!'
                              : `AÇ (${STAR_POWER_COST_GOLD} 🪙 / Sv.${STAR_POWER_FREE_LEVEL})`}
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-blue-100">{selectedSpec.starPowerDesc}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-[11px] font-bold text-sky-200">
                      İpucu: <strong className="text-amber-300">Kısa Tık</strong> = Oto-Nişan •{' '}
                      <strong className="text-emerald-300">Basılı Tut</strong> = Manuel Nişan •{' '}
                      <strong className="text-fuchsia-300">[C / SHIFT]</strong> = Hiperşarj
                    </div>

                    <div className="flex gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setOverlay('brawlers')}
                        className="flex-1 rounded-2xl border-3 border-black bg-sky-400 py-3 text-xs font-black uppercase text-slate-950 shadow-[0_4px_0_#000]"
                      >
                        SAVAŞÇI DEĞİŞTİR
                      </button>
                      {selectedLevel < 11 && (
                        <button
                          type="button"
                          onClick={() => {
                            const res = upgradeBrawlerLevel(save, selectedSpec.id);
                            onUpdateSave(res.save);
                            showToast(res.msg);
                          }}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border-3 border-black bg-emerald-400 py-3 text-xs font-black uppercase text-slate-950 shadow-[0_4px_0_#000]"
                        >
                          <ArrowUpCircle className="h-4 w-4" />
                          YÜKSELT ({selectedUpgradeCost} 🪙)
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* --- OVERLAY: BRAWLERS ROSTER --- */}
              {overlay === 'brawlers' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {BRAWLER_LIST.map((b) => {
                    const unlocked = save.unlockedBrawlers.includes(b.id);
                    const selected = save.selectedBrawler === b.id;
                    const lv = save.brawlerLevels[b.id] ?? 1;
                    const bTr = save.brawlerTrophies[b.id] ?? 0;
                    const upgCost = getUpgradeCostGold(lv);
                    const rar = RARITY_META[b.rarity];
                    return (
                      <div
                        key={b.id}
                        className={`flex flex-col justify-between rounded-2xl border-4 p-3.5 shadow-xl ${
                          selected ? 'border-amber-300 bg-[#1e3d94]' : 'border-black bg-[#0f1f4d]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span
                              className="rounded border border-black px-2 py-0.5 text-[10px] font-black uppercase text-slate-950"
                              style={{ backgroundColor: rar.border }}
                            >
                              {rar.name}
                            </span>
                            {unlocked ? (
                              <span className="font-mono text-xs font-black text-amber-300">
                                Sv.{lv} • 🏆{bTr}
                              </span>
                            ) : (
                              <Lock className="h-4 w-4 text-slate-400" />
                            )}
                          </div>
                          <div className="my-2 flex justify-center">
                            <BrawlerCanvasPortrait
                              brawlerId={b.id}
                              size={128}
                              animate={selected}
                              className={unlocked ? '' : 'opacity-45 grayscale'}
                            />
                          </div>
                          <div className="text-center">
                            <div className="text-lg font-black text-white">{b.name}</div>
                            <div className="text-[11px] font-bold text-sky-300">{b.role}</div>
                          </div>
                          <div className="mt-2 space-y-1 rounded-xl bg-black/35 p-2 text-[10px] text-blue-100">
                            <div>
                              <strong className="text-amber-300">Süper:</strong> {b.superName}
                            </div>
                            <div>
                              <strong className="text-emerald-300">Aksesuar:</strong> {b.gadgetName}
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 flex gap-1.5">
                          {unlocked ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const next = { ...save, selectedBrawler: b.id };
                                  saveBrawlData(next);
                                  onUpdateSave(next);
                                  setOverlay(null);
                                  showToast(`${b.name} seçildi!`);
                                }}
                                className={`flex-1 rounded-xl border-2 border-black py-2 text-xs font-black ${
                                  selected
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-sky-400 text-slate-950 hover:brightness-110'
                                }`}
                              >
                                {selected ? 'SEÇİLİ ✓' : 'SEÇ'}
                              </button>
                              {lv < 11 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = upgradeBrawlerLevel(save, b.id);
                                    onUpdateSave(res.save);
                                    showToast(res.msg);
                                  }}
                                  className="rounded-xl border-2 border-black bg-emerald-400 px-2.5 py-2 text-[11px] font-black text-slate-950"
                                >
                                  +{upgCost}🪙
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                const res = unlockBrawlerWithGold(save, b.id);
                                onUpdateSave(res.save);
                                showToast(res.msg);
                              }}
                              className="w-full rounded-xl border-2 border-black bg-amber-400 py-2 text-xs font-black text-slate-950"
                            >
                              AÇ ({b.unlockCostGold} 🪙 / {b.unlockTrophies} 🏆)
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* --- OVERLAY: TROPHY ROAD --- */}
              {overlay === 'road' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {TROPHY_ROAD.map((ms) => {
                    const reached = save.trophies >= ms.trophies;
                    const claimed = save.claimedMilestones.includes(ms.trophies);
                    return (
                      <div
                        key={ms.trophies}
                        className={`flex items-center justify-between rounded-2xl border-4 p-4 shadow-lg ${
                          claimed
                            ? 'border-emerald-500/40 bg-[#0b193d]/80 opacity-75'
                            : reached
                              ? 'border-amber-300 bg-[#1a3787]'
                              : 'border-black bg-[#0e1e4b]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-1.5 font-mono text-xs font-black text-amber-300">
                            <Trophy className="h-3.5 w-3.5" /> {ms.trophies} KUPA
                          </div>
                          <div className="mt-1 text-sm font-black text-white">{ms.label}</div>
                        </div>
                        {claimed ? (
                          <span className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-black text-emerald-300">
                            ALINDI ✓
                          </span>
                        ) : reached ? (
                          <button
                            type="button"
                            onClick={() => claimMilestone(ms.trophies)}
                            className="rounded-xl border-2 border-black bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:brightness-110"
                          >
                            AL!
                          </button>
                        ) : (
                          <Lock className="h-4 w-4 text-slate-500" />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* --- OVERLAY: QUESTS & SUN PASS --- */}
              {overlay === 'quests' && (
                <div className="space-y-6">
                  {/* Active Quests */}
                  <div>
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-black uppercase tracking-wider text-sky-300">
                      <ClipboardList className="h-4 w-4" /> GÜNLÜK ARENA GÖREVLERİ
                    </h3>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      {(save.quests ?? []).map((q) => {
                        const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
                        const ready = q.progress >= q.target;
                        return (
                          <div
                            key={q.id}
                            className={`flex flex-col justify-between rounded-2xl border-4 p-4 ${
                              ready ? 'border-amber-300 bg-[#1c3a8a]' : 'border-black bg-[#0e1d4a]'
                            }`}
                          >
                            <div>
                              <div className="text-sm font-black text-white">{q.title}</div>
                              <div className="mt-2 h-3 w-full overflow-hidden rounded-full border-2 border-black bg-black/50">
                                <div
                                  className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="mt-1 flex justify-between font-mono text-[11px] font-bold text-blue-200">
                                <span>
                                  {q.progress.toLocaleString('tr-TR')} /{' '}
                                  {q.target.toLocaleString('tr-TR')}
                                </span>
                                <span>{pct}%</span>
                              </div>
                            </div>
                            <div className="mt-3 flex items-center justify-between">
                              <span className="text-xs font-black text-amber-300">
                                +{q.rewardGold} 🪙 • +{q.rewardXp} XP
                              </span>
                              {ready ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = claimQuestReward(save, q.id);
                                    onUpdateSave(res.save);
                                    showToast(res.msg);
                                  }}
                                  className="rounded-xl border-2 border-black bg-amber-400 px-3.5 py-1.5 text-xs font-black text-slate-950"
                                >
                                  ÖDÜLÜ AL!
                                </button>
                              ) : (
                                <span className="text-[10px] font-bold text-slate-400">
                                  DEVAM EDİYOR
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Sun Pass Tiers */}
                  <div>
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-black uppercase tracking-wider text-amber-300">
                      <Ticket className="h-4 w-4" /> SUN PASS ÖDÜL YOLU (KADEME {save.passTier ?? 1})
                    </h3>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((tier) => {
                        const rw = getSunPassTierReward(tier);
                        const unlocked = (save.passTier ?? 1) >= tier;
                        const claimed = (save.claimedPassTiers ?? []).includes(tier);
                        return (
                          <div
                            key={tier}
                            className={`flex flex-col items-center justify-between rounded-2xl border-3 p-3 text-center ${
                              claimed
                                ? 'border-emerald-500/40 bg-[#0a1636] opacity-70'
                                : unlocked
                                  ? 'border-amber-300 bg-[#1e3d94]'
                                  : 'border-black bg-[#0e1d4a]'
                            }`}
                          >
                            <span className="rounded bg-black/50 px-2 py-0.5 font-mono text-[10px] font-black text-amber-300">
                              KADEME {tier}
                            </span>
                            <div className="my-2 text-2xl">
                              {rw.type === 'starr_drop' ? '★' : rw.type === 'gems' ? '💎' : '🪙'}
                            </div>
                            <div className="text-[11px] font-black text-white">{rw.label}</div>
                            {claimed ? (
                              <span className="mt-2 text-[10px] font-black text-emerald-300">
                                ALINDI ✓
                              </span>
                            ) : unlocked ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = claimSunPassTier(save, tier);
                                  onUpdateSave(res.save);
                                  showToast(res.msg);
                                }}
                                className="mt-2 w-full rounded-lg border-2 border-black bg-amber-400 py-1 text-[10px] font-black text-slate-950"
                              >
                                AL!
                              </button>
                            ) : (
                              <Lock className="mt-2 h-3.5 w-3.5 text-slate-500" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* --- OVERLAY: SHOP & STARR DROPS --- */}
              {overlay === 'shop' && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {/* Pending Starr Drops Box */}
                  <div className="flex flex-col items-center justify-between rounded-3xl border-4 border-amber-300 bg-gradient-to-b from-[#2e1659] to-[#131d47] p-6 text-center shadow-xl">
                    <Gift className="h-14 w-14 text-amber-300" />
                    <div className="mt-2 text-2xl font-black text-amber-300">
                      BEKLEYEN YILDIZ HEDİYESİ ({save.pendingStarrDrops})
                    </div>
                    <p className="mt-1 text-xs text-blue-200">
                      4 dokunuşta Ender'den Efsanevi'ye yükselt: Altın, Elmas, Ücretsiz Seviye Atla
                      veya Yeni Savaşçı kazan!
                    </p>
                    <button
                      type="button"
                      disabled={save.pendingStarrDrops <= 0}
                      onClick={() => {
                        setOverlay(null);
                        setStarrOpen(true);
                      }}
                      className="mt-5 w-full rounded-2xl border-3 border-black bg-gradient-to-r from-fuchsia-400 via-amber-400 to-yellow-300 py-3.5 text-sm font-black uppercase text-slate-950 shadow-[0_5px_0_#000] disabled:opacity-40"
                    >
                      {save.pendingStarrDrops > 0 ? 'HEMEN AÇ!' : 'BEKLEYEN HEDİYE YOK'}
                    </button>
                  </div>

                  {/* Buy Extra Starr Drop with Gems */}
                  <div className="flex flex-col items-center justify-between rounded-3xl border-4 border-emerald-400 bg-gradient-to-b from-[#0f3847] to-[#111e47] p-6 text-center shadow-xl">
                    <Gem className="h-14 w-14 text-emerald-300" />
                    <div className="mt-2 text-2xl font-black text-emerald-300">
                      EKSTRA YILDIZ HEDİYESİ
                    </div>
                    <p className="mt-1 text-xs text-blue-200">
                      Biriktirdiğin Elmaslarla (Mevcut: {save.gems ?? 0} 💎) anında yeni bir Yıldız
                      Hediyesi al ve aç!
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const res = buyStarrDropWithGems(save, 25);
                        onUpdateSave(res.save);
                        showToast(res.msg);
                        if (res.ok) {
                          setOverlay(null);
                          setStarrOpen(true);
                        }
                      }}
                      className="mt-5 w-full rounded-2xl border-3 border-black bg-emerald-400 py-3.5 text-sm font-black uppercase text-slate-950 shadow-[0_5px_0_#000]"
                    >
                      SATIN AL &amp; AÇ (25 💎)
                    </button>
                  </div>
                </div>
              )}

              {/* --- OVERLAY: LAN MULTIPLAYER --- */}
              {overlay === 'mp' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-3 border-black bg-[#0d1c47] px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />
                      <span className="text-xs font-black">
                        {mpConnected
                          ? 'SUN BRAWL v5.0 MP Hazır • Eşit Sv.11 + Yıldız Gücü + Hiperşarj'
                          : 'Sunucuya bağlanılıyor...'}
                      </span>
                    </div>
                    {mpLocalHost && (
                      <span className="rounded-lg bg-black/45 px-2.5 py-1 font-mono text-[11px] text-amber-200">
                        Bu PC: {mpLocalHost}
                      </span>
                    )}
                  </div>

                  {mpError && (
                    <div className="rounded-xl border-2 border-rose-500 bg-rose-500/25 px-4 py-2 text-xs font-black text-rose-100">
                      {mpError}
                    </div>
                  )}

                  {!mpRoom ? (
                    <div className="space-y-4">
                      <div className="rounded-2xl border-4 border-emerald-400 bg-[#0d1c47] p-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Globe className="h-4 w-4 text-emerald-400" />
                            <span className="text-sm font-black text-emerald-300">
                              Açık Odalar (Yerel &amp; Aynı Ağ) ({mpPublicRooms.length})
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={!mpConnected}
                            onClick={() => mpClient.requestRoomsList()}
                            className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold hover:bg-white/20"
                          >
                            <RefreshCw className="h-3 w-3" /> Yenile
                          </button>
                        </div>
                        {mpPublicRooms.length === 0 ? (
                          <div className="mt-3 rounded-xl bg-black/30 p-3 text-center text-xs text-blue-200/80">
                            Aynı ağda açık SUN BRAWL odası yok — aşağıdan oda kur veya kod/IP ile
                            katıl!
                          </div>
                        ) : (
                          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {mpPublicRooms.map((r) => (
                              <div
                                key={`${r.hostIp}:${r.port}:${r.code}`}
                                className="flex items-center justify-between rounded-xl border-2 border-black bg-[#152861] px-3.5 py-2.5"
                              >
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono text-sm font-black text-amber-300">
                                      {r.code}
                                    </span>
                                    {r.hasPassword && <Lock className="h-3 w-3 text-amber-400" />}
                                    <span className="rounded bg-emerald-400/20 px-1.5 py-0.5 text-[9px] font-black text-emerald-300">
                                      {r.isLocal ? 'Bu PC' : 'LAN'}
                                    </span>
                                  </div>
                                  <div className="text-xs font-bold">
                                    {r.hostName} • <span className="text-blue-200">{r.label}</span>
                                  </div>
                                  <div className="text-[10px] text-blue-300">
                                    {r.playerCount}/{r.maxPlayers} Oyuncu{' '}
                                    {!r.isLocal && `• ${r.hostIp}`}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={!mpConnected}
                                    onClick={() =>
                                      mpClient.joinRoomAtHost(
                                        r.isLocal ? '' : `${r.hostIp}:${r.port}`,
                                        r.code,
                                        playerName.trim() || 'YıldızTR',
                                        save.selectedBrawler,
                                        joinPassword,
                                        true,
                                      )
                                    }
                                    title="Canlı Seyirci Olarak İzle"
                                    className="rounded-xl border-2 border-black bg-sky-400 px-2.5 py-1.5 text-xs font-black text-slate-950"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!mpConnected}
                                    onClick={() =>
                                      mpClient.joinRoomAtHost(
                                        r.isLocal ? '' : `${r.hostIp}:${r.port}`,
                                        r.code,
                                        playerName.trim() || 'YıldızTR',
                                        save.selectedBrawler,
                                        joinPassword,
                                        false,
                                      )
                                    }
                                    className="rounded-xl border-2 border-black bg-emerald-400 px-3.5 py-1.5 text-xs font-black text-slate-950"
                                  >
                                    {r.inGame ? 'Geri Dön' : 'Katıl'}
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div className="flex flex-col justify-between rounded-2xl border-4 border-amber-400 bg-[#0d1c47] p-5">
                          <div>
                            <h3 className="flex items-center gap-2 text-lg font-black text-amber-300">
                              <Crown className="h-5 w-5" /> Yeni Oda Kur
                            </h3>
                            <p className="mt-1 text-xs text-blue-200">
                              Arkadaşlarınla 2–10 kişilik Hesaplaşma, Elmas Kapmaca, Savaş Topu, Nakavt veya Soygun oyna!
                            </p>
                            <div className="mt-3">
                              <label className="block text-[10px] font-bold uppercase text-amber-200">
                                Oda Şifresi (Opsiyonel)
                              </label>
                              <input
                                type="password"
                                maxLength={16}
                                value={createPassword}
                                onChange={(e) => setCreatePassword(e.target.value)}
                                placeholder="Herkese açık için boş bırak"
                                className="mt-1 w-full rounded-lg border-2 border-black bg-[#081230] px-2.5 py-1.5 text-xs text-white"
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!mpConnected}
                            onClick={() =>
                              mpClient.createRoom(
                                playerName.trim() || 'YıldızTR',
                                save.selectedBrawler,
                                save.selectedMode,
                                {
                                  botDifficulty: save.botDifficulty ?? 'normal',
                                  password: createPassword,
                                },
                              )
                            }
                            className="mt-4 w-full rounded-2xl border-2 border-black border-b-4 bg-amber-400 py-3 text-sm font-black uppercase text-slate-950 disabled:opacity-40"
                          >
                            ODA KUR
                          </button>
                        </div>

                        <div className="space-y-3 rounded-2xl border-4 border-sky-400 bg-[#0d1c47] p-5">
                          <h3 className="flex items-center gap-2 text-lg font-black text-sky-300">
                            <Users className="h-5 w-5" /> Oda Koduyla Katıl
                          </h3>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              maxLength={4}
                              value={joinCode}
                              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                              placeholder="A7K2"
                              className="flex-1 rounded-xl border-2 border-black bg-[#081230] px-3 py-2 text-center font-mono text-xl font-black tracking-[0.3em] text-amber-200 uppercase"
                            />
                            <button
                              type="button"
                              disabled={!mpConnected || joinCode.trim().length < 4}
                              onClick={() =>
                                mpClient.joinRoomAtHost(
                                  serverHostInput.trim(),
                                  joinCode.trim().toUpperCase(),
                                  playerName.trim() || 'YıldızTR',
                                  save.selectedBrawler,
                                  joinPassword,
                                  false,
                                )
                              }
                              className="rounded-xl border-2 border-black bg-sky-400 px-4 py-2 text-xs font-black text-slate-950 disabled:opacity-40"
                            >
                              KATIL
                            </button>
                            <button
                              type="button"
                              disabled={!mpConnected || joinCode.trim().length < 4}
                              onClick={() =>
                                mpClient.joinRoomAtHost(
                                  serverHostInput.trim(),
                                  joinCode.trim().toUpperCase(),
                                  playerName.trim() || 'YıldızTR',
                                  save.selectedBrawler,
                                  joinPassword,
                                  true,
                                )
                              }
                              title="Seyirci Olarak İzle"
                              className="rounded-xl border-2 border-black bg-indigo-400 px-3 py-2 text-xs font-black text-slate-950 disabled:opacity-40"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          </div>
                          <input
                            type="password"
                            maxLength={16}
                            value={joinPassword}
                            onChange={(e) => setJoinPassword(e.target.value)}
                            placeholder="Oda Şifresi (varsa)"
                            className="w-full rounded-lg border-2 border-black bg-[#081230] px-2.5 py-1.5 text-xs text-white"
                          />
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-blue-200">
                              Host IP veya Uzak Tünel URL (Opsiyonel)
                            </label>
                            <div className="mt-1 flex gap-1.5">
                              <input
                                type="text"
                                value={serverHostInput}
                                onChange={(e) => setServerHostInput(e.target.value)}
                                placeholder="192.168.1.42:5173 veya https://..."
                                className="min-w-0 flex-1 rounded-lg border-2 border-black bg-[#081230] px-2.5 py-1.5 font-mono text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => mpClient.setServerHost(serverHostInput)}
                                className="rounded-lg bg-sky-500/25 px-3 py-1.5 text-xs font-black text-sky-200"
                              >
                                {serverHostInput.trim() ? 'Bağlan' : 'Yerel'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4 rounded-2xl border-4 border-amber-400 bg-[#0d1c47] p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                        <div>
                          <div className="text-[10px] font-black uppercase text-amber-300">
                            ODA KODU
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-3xl font-black tracking-[0.25em] text-amber-200">
                              {mpRoom.code}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(mpRoom.code).catch(() => {});
                                setCopiedCode(true);
                                setTimeout(() => setCopiedCode(false), 1500);
                              }}
                              className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold"
                            >
                              {copiedCode ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              {copiedCode ? 'Kopyalandı' : 'Kopyala'}
                            </button>
                          </div>
                          {mpLocalHost && (
                            <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-blue-200">
                              Ağ IP: <strong className="text-emerald-300">{mpLocalHost}</strong>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(mpLocalHost).catch(() => {});
                                  setCopiedIp(true);
                                  setTimeout(() => setCopiedIp(false), 1500);
                                }}
                                className="rounded bg-white/10 px-2 py-0.5 text-[10px]"
                              >
                                {copiedIp ? 'Kopyalandı' : 'IP Kopyala'}
                              </button>
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => mpClient.leaveRoom()}
                          className="flex items-center gap-1.5 rounded-xl bg-rose-500/20 px-3 py-2 text-xs font-black text-rose-200"
                        >
                          <LogOut className="h-4 w-4" /> Odadan Ayrıl
                        </button>
                      </div>

                      <MpInviteCard
                        gameId="sun-brawl"
                        code={mpRoom.code}
                        host={mpLocalHost}
                        hasPassword={mpRoom.hasPassword}
                        spectatorCount={mpRoom.spectatorCount ?? 0}
                      />

                      {mpIsSpectator && (
                        <div className="rounded-xl border-2 border-sky-400 bg-sky-500/20 px-3 py-2 text-xs font-black text-sky-200">
                          👁️ Seyirci modundasın — maç başladığında arenayı canlı izleyebileceksin!
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <div className="rounded-xl bg-black/25 p-3">
                          <div className="text-[10px] font-black uppercase text-blue-200">Mod &amp; Botlar</div>
                          <div className="mt-1.5 grid grid-cols-3 gap-1">
                            {(['showdown', 'gem_grab', 'brawl_ball', 'knockout', 'heist'] as BrawlMode[]).map((m) => (
                              <button
                                key={m}
                                type="button"
                                disabled={!isHost}
                                onClick={() => mpClient.updateSettings({ mode: m })}
                                className={`rounded-lg py-1.5 text-[10px] font-black ${
                                  mpRoom.mode === m
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-white/10 text-blue-200'
                                }`}
                              >
                                {MODE_META[m].name.slice(0, 8)}
                              </button>
                            ))}
                          </div>
                          <div className="mt-2 flex items-center gap-1">
                            {(['easy', 'normal', 'hard'] as BrawlDifficulty[]).map((d) => (
                              <button
                                key={d}
                                type="button"
                                disabled={!isHost}
                                onClick={() => mpClient.updateSettings({ botDifficulty: d })}
                                className={`flex-1 rounded py-1 text-[9px] font-black ${
                                  (mpRoom.botDifficulty ?? 'normal') === d
                                    ? 'bg-emerald-400 text-slate-950'
                                    : 'bg-white/10 text-blue-200'
                                }`}
                              >
                                Bot: {DIFF_META[d].name}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-xl bg-black/25 p-3">
                          <div className="text-[10px] font-black uppercase text-blue-200">
                            Savaşçın (Eşit Sv.11)
                          </div>
                          <div className="mt-1.5 grid grid-cols-4 gap-1">
                            {BRAWLER_LIST.map((b) => (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => mpClient.updateMember({ brawlerId: b.id })}
                                className={`rounded py-1 text-[10px] font-black ${
                                  myMpMember?.brawlerId === b.id
                                    ? 'bg-emerald-400 text-slate-950'
                                    : 'bg-white/10 text-blue-100'
                                }`}
                              >
                                {b.name.slice(0, 4)}
                              </button>
                            ))}
                          </div>
                          {mpRoom.mode !== 'showdown' && (
                            <div className="mt-1.5 flex gap-1">
                              <button
                                type="button"
                                onClick={() => mpClient.updateMember({ team: 'blue' })}
                                className={`flex-1 rounded py-1 text-[10px] font-black ${
                                  myMpMember?.team === 'blue'
                                    ? 'bg-sky-400 text-slate-950'
                                    : 'bg-white/10'
                                }`}
                              >
                                Mavi Takım
                              </button>
                              <button
                                type="button"
                                onClick={() => mpClient.updateMember({ team: 'red' })}
                                className={`flex-1 rounded py-1 text-[10px] font-black ${
                                  myMpMember?.team === 'red'
                                    ? 'bg-rose-500 text-white'
                                    : 'bg-white/10'
                                }`}
                              >
                                Kırmızı Takım
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-col justify-between rounded-xl bg-black/25 p-3">
                          <div className="text-[10px] font-black uppercase text-blue-200">
                            Oyuncular ({mpRoom.players.length})
                          </div>
                          {isHost ? (
                            <button
                              type="button"
                              onClick={() => mpClient.startMatch()}
                              className="mt-2 w-full rounded-xl border-2 border-black border-b-4 bg-amber-400 py-2.5 text-xs font-black uppercase text-slate-950"
                            >
                              MAÇI BAŞLAT!
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => mpClient.updateMember({ ready: !myMpMember?.ready })}
                              className={`mt-2 w-full rounded-xl py-2.5 text-xs font-black uppercase ${
                                myMpMember?.ready
                                  ? 'bg-emerald-400 text-slate-950'
                                  : 'bg-white/15 text-white'
                              }`}
                            >
                              {myMpMember?.ready ? 'HAZIRSIN ✓' : 'HAZIR OL'}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {mpRoom.players.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between rounded-xl border-2 border-black bg-[#152861] px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              {mpRoom.mode !== 'showdown' &&
                                (p.team === 'blue' ? (
                                  <Shield className="h-4 w-4 text-sky-400" />
                                ) : (
                                  <Swords className="h-4 w-4 text-rose-400" />
                                ))}
                              <span className="font-black text-white">
                                {p.name} {p.id === mpRoom.hostId && '👑'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="flex items-center gap-1 font-black text-amber-300">
                                <Zap className="h-3.5 w-3.5" /> {BRAWLERS[p.brawlerId]?.name ?? p.brawlerId}
                              </span>
                              {p.ready && (
                                <span className="rounded bg-emerald-400/20 px-1.5 py-0.5 text-[9px] font-black text-emerald-300">
                                  HAZIR
                                </span>
                              )}
                              {isHost && p.id !== mpPlayerId && (
                                <button
                                  type="button"
                                  onClick={() => mpClient.kickPlayer(p.id)}
                                  title="Oyuncuyu Odadan Çıkar"
                                  className="rounded bg-rose-500/25 p-1 text-rose-300 hover:bg-rose-500 hover:text-white"
                                >
                                  <UserMinus className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      <MpChatBox
                        messages={mpChat}
                        onSend={(text) => mpClient.sendChat(text)}
                        onEmote={(em) => mpClient.sendEmote(em)}
                        quickEmotes={['Hazırım! 👍', 'Savaş başlasın! 🔥', 'Takım değişelim 🔄', 'GG! ⭐']}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === 6. CINEMATIC STARR DROP MODAL === */}
      {starrOpen && save.pendingStarrDrops > 0 && (
        <StarrDropModal
          save={save}
          onClaimed={(next) => onUpdateSave(next)}
          onClose={() => setStarrOpen(false)}
        />
      )}
    </div>
  );
};
