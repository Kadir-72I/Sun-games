import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Coins,
  Copy,
  Crown,
  Eye,
  Flame,
  Gamepad2,
  Gem,
  Gift,
  Globe,
  Lock,
  LogOut,
  Play,
  Plus,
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
  X,
  Zap,
} from 'lucide-react';
import { MpChatBox, MpInviteCard, MpPingBadge } from '../../../components/MpRoomTools';
import type { MpChatMessage } from '../../../engine/mpUtils';
import { brawlAudio } from '../audio';
import {
  BRAWL_ACHIEVEMENTS,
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

const DIFF_META: Record<BrawlDifficulty, { name: string; color: string; desc: string }> = {
  easy: { name: 'Kolay', color: '#4ade80', desc: 'Rahat ısınma maçları' },
  normal: { name: 'Orta', color: '#facc15', desc: 'Dengeli rekabetçi tempo' },
  hard: { name: 'Zor', color: '#fb7185', desc: 'Baskılı, öngörülü taktik botlar' },
};

const DIFF_ORDER: BrawlDifficulty[] = ['easy', 'normal', 'hard'];

type LobbyOverlay =
  | null
  | 'brawlers'
  | 'road'
  | 'quests'
  | 'shop'
  | 'modes'
  | 'mp'
  | 'hero_info'
  | 'achievements';

const AMBIENT_SPARKLES = [
  { left: '18%', top: '26%', size: 4, delay: '0s', opacity: 0.45 },
  { left: '34%', top: '38%', size: 5, delay: '0.6s', opacity: 0.55 },
  { left: '66%', top: '34%', size: 4, delay: '1.1s', opacity: 0.5 },
  { left: '78%', top: '24%', size: 3, delay: '1.8s', opacity: 0.35 },
  { left: '42%', top: '62%', size: 4, delay: '0.4s', opacity: 0.4 },
  { left: '60%', top: '58%', size: 5, delay: '1.5s', opacity: 0.5 },
  { left: '26%', top: '54%', size: 3, delay: '2.1s', opacity: 0.35 },
  { left: '72%', top: '66%', size: 3.5, delay: '0.9s', opacity: 0.4 },
];

function getModeEmoji(mode: BrawlMode): string {
  if (mode === 'showdown') return '☠';
  if (mode === 'gem_grab') return '💎';
  if (mode === 'brawl_ball') return '⚽';
  if (mode === 'knockout') return '🔥';
  return '💰';
}

function getModePreviewImage(mode: BrawlMode): string {
  if (mode === 'showdown' || mode === 'knockout') return '/assets/sun-brawl/maps/canyon_floor.jpg';
  if (mode === 'gem_grab' || mode === 'heist') return '/assets/sun-brawl/maps/mine_floor.jpg';
  return '/assets/sun-brawl/maps/stadium_floor.jpg';
}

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
  const [questsTab, setQuestsTab] = useState<'quests' | 'pass'>('quests');
  const [heroDetailId, setHeroDetailId] = useState<BrawlerId>(save.selectedBrawler);
  const [starrOpen, setStarrOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [muted, setMuted] = useState(brawlAudio.muted);
  const roadScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMuted(brawlAudio.muted);
    return brawlAudio.subscribeMute(setMuted);
  }, []);

  // Dismiss active modal on Escape key
  useEffect(() => {
    if (!overlay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOverlay(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [overlay]);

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
  const selectedHasStarPower = hasStarPowerUnlocked(save, selectedSpec.id);
  const selectedModeMeta = MODE_META[save.selectedMode];
  const diffMeta = DIFF_META[save.botDifficulty ?? 'normal'];

  // Hero detail modal target (can inspect selected or any brawler from roster)
  const detailSpec = BRAWLERS[heroDetailId] ?? selectedSpec;
  const detailUnlocked = save.unlockedBrawlers.includes(detailSpec.id);
  const detailLevel = save.brawlerLevels[detailSpec.id] ?? 1;
  const detailTrophies = save.brawlerTrophies[detailSpec.id] ?? 0;
  const detailRank = getBrawlerRank(detailTrophies);
  const detailUpgradeCost = getUpgradeCostGold(detailLevel);
  const detailHasStarPower = hasStarPowerUnlocked(save, detailSpec.id);
  const detailRarity = RARITY_META[detailSpec.rarity];

  const isHost = Boolean(mpRoom && mpRoom.hostId === mpPlayerId);
  const myMpMember = mpRoom?.players.find((p) => p.id === mpPlayerId) ?? null;

  const claimableRoadCount = TROPHY_ROAD.filter(
    (m) => save.trophies >= m.trophies && !save.claimedMilestones.includes(m.trophies),
  ).length;
  const questsList = save.quests ?? [];
  const readyQuestsCount = questsList.filter((q) => !q.claimed && q.progress >= q.target).length;
  const claimablePassTiers = Array.from(
    { length: Math.max(0, save.passTier ?? 1) },
    (_, i) => i + 1,
  ).filter((t) => !(save.claimedPassTiers ?? []).includes(t));
  const totalPassBadges = readyQuestsCount + claimablePassTiers.length;

  const affordableUpgradeCount = save.unlockedBrawlers.filter((id) => {
    const lv = save.brawlerLevels[id] ?? 1;
    return lv < 11 && save.gold >= getUpgradeCostGold(lv);
  }).length;
  const affordableUnlockCount = BRAWLER_LIST.filter(
    (b) => !save.unlockedBrawlers.includes(b.id) && save.gold >= b.unlockCostGold,
  ).length;
  const brawlerAlertCount = affordableUpgradeCount + affordableUnlockCount;
  const hasShopBadge = save.pendingStarrDrops > 0 || (save.gems ?? 0) >= 25;

  const passPct = Math.min(100, Math.round(((save.passXp ?? 0) / SUN_PASS_TIER_XP) * 100));

  const openHeroDetail = (id: BrawlerId) => {
    setHeroDetailId(id);
    setOverlay('hero_info');
  };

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

  const setDifficulty = (nextDiff: BrawlDifficulty) => {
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
    <div
      className="relative flex h-full w-full flex-col overflow-hidden text-white select-none"
      style={{
        background:
          'radial-gradient(ellipse 85% 75% at 50% 48%, #16285a 0%, #0f1b3f 50%, #080d1e 100%)',
      }}
    >
      {/* === 1. COBALT ARCADE SUNBURST RAYS & SOFT AMBIENT PARTICLES === */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* Slowly rotating subtle sunburst behind podium (0.07 opacity) */}
        <div
          className="sb-sunburst-spin absolute left-1/2 top-[52%] h-[160vmax] w-[160vmax] opacity-[0.075]"
          style={{
            background:
              'repeating-conic-gradient(from 0deg, rgba(147, 197, 253, 0.9) 0deg 11deg, transparent 11deg 24deg)',
            maskImage: 'radial-gradient(circle, black 12%, transparent 62%)',
            WebkitMaskImage: 'radial-gradient(circle, black 12%, transparent 62%)',
          }}
        />
        {/* Soft center spotlight beams rising behind hero podium */}
        <div
          className="absolute left-1/2 top-[50%] h-[58%] w-[420px] -translate-x-1/2 -translate-y-1/2 opacity-40 blur-3xl"
          style={{
            background:
              'radial-gradient(ellipse at 50% 70%, rgba(56, 189, 248, 0.42) 0%, rgba(59, 130, 246, 0.16) 48%, transparent 75%)',
          }}
        />
        {/* Subtle floating dust/star motes */}
        {AMBIENT_SPARKLES.map((sp, i) => (
          <span
            key={i}
            className="absolute animate-pulse rounded-full bg-sky-200 blur-[0.5px]"
            style={{
              left: sp.left,
              top: sp.top,
              width: sp.size,
              height: sp.size,
              opacity: sp.opacity,
              animationDelay: sp.delay,
              animationDuration: '3.2s',
            }}
          />
        ))}
      </div>

      {/* Toast Notification */}
      {toast && (
        <div className="sb-hud-pill-in pointer-events-none absolute left-1/2 top-18 z-50 -translate-x-1/2 rounded-full border border-amber-300/40 bg-[#111c3d]/95 px-5 py-1.5 text-xs font-bold text-amber-200 shadow-xl backdrop-blur-md">
          {toast}
        </div>
      )}

      {/* === 2. TOP BAR (SINGLE CLEAN COBALT ROW — REF #1) === */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 px-5 pt-3.5">
        {/* Top-Left: SUN BRAWL Logo + Profile Pill */}
        <div className="flex items-center gap-3.5">
          {/* Stylized SUN BRAWL Emblem */}
          <div className="flex flex-col leading-none">
            <div className="flex items-center gap-1">
              <span className="font-display text-xl font-black tracking-wider text-amber-300 drop-shadow-[0_2px_6px_rgba(250,204,21,0.35)]">
                SUN
              </span>
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-gradient-to-br from-yellow-200 to-amber-500 text-[9px] text-slate-950 shadow">
                ★
              </span>
            </div>
            <span className="font-display -mt-0.5 text-lg font-black tracking-widest text-sky-400 drop-shadow-[0_2px_6px_rgba(56,189,248,0.3)]">
              BRAWL
            </span>
          </div>

          {/* Clickable Player Profile Pill */}
          <button
            type="button"
            onClick={() => setEditingName((v) => !v)}
            title="Oyuncu Adını Düzenle"
            className="group flex items-center gap-2.5 rounded-2xl border border-white/12 bg-[#141D3B]/88 px-2.5 py-1.5 backdrop-blur-md transition hover:border-sky-400/45 hover:bg-[#19254c]"
          >
            <div className="h-9 w-9 overflow-hidden rounded-xl border border-white/15 bg-gradient-to-b from-sky-500/35 to-indigo-900/80">
              <BrawlerCanvasPortrait
                brawlerId={selectedSpec.id}
                size={36}
                variant="avatar"
                animate={false}
              />
            </div>
            <div className="pr-1.5 text-left">
              <div className="max-w-[116px] truncate text-sm font-bold leading-tight text-white">
                {playerName || 'YıldızTR'}
              </div>
              <div className="mt-0.5 flex items-center gap-1 font-mono-num text-[11px] font-semibold text-amber-300">
                <Trophy className="h-3 w-3 text-amber-400" />
                <span>{save.trophies.toLocaleString('tr-TR')} Kupa</span>
              </div>
            </div>
          </button>
        </div>

        {/* Top-Right: Gold, Gems, SUN PASS Badge, Pending Starr Drops & Audio Toggle */}
        <div className="flex items-center gap-2">
          {/* Gold Pill */}
          <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#141D3B]/88 px-3.5 py-2 backdrop-blur-md">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-400/20 text-amber-400">
              <Coins className="h-3.5 w-3.5" />
            </span>
            <span className="font-mono-num text-xs font-bold text-slate-100">
              {save.gold.toLocaleString('tr-TR')}{' '}
              <span className="hidden text-slate-400 sm:inline">Altın</span>
            </span>
          </div>

          {/* Gems Pill */}
          <button
            type="button"
            onClick={() => setOverlay('shop')}
            className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#141D3B]/88 px-3.5 py-2 backdrop-blur-md transition hover:border-emerald-400/40 hover:bg-[#19254c]"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400/20 text-emerald-400">
              <Gem className="h-3.5 w-3.5" />
            </span>
            <span className="font-mono-num text-xs font-bold text-emerald-300">
              {(save.gems ?? 0).toLocaleString('tr-TR')}{' '}
              <span className="hidden text-slate-400 sm:inline">Elmas</span>
            </span>
          </button>

          {/* Pending Starr Drops Quick Open Pill */}
          {save.pendingStarrDrops > 0 && (
            <button
              type="button"
              onClick={() => setStarrOpen(true)}
              className="flex items-center gap-1.5 rounded-2xl border border-amber-300/50 bg-gradient-to-r from-amber-500/25 via-fuchsia-500/25 to-purple-500/30 px-3 py-2 text-xs font-bold text-amber-200 shadow-[0_0_16px_rgba(250,204,21,0.2)] transition hover:brightness-115"
            >
              <Gift className="h-3.5 w-3.5 text-amber-300" />
              <span className="font-mono-num">{save.pendingStarrDrops} ★</span>
            </button>
          )}

          {/* Glowing Purple-Gold SUN PASS Badge */}
          <button
            type="button"
            onClick={() => {
              setQuestsTab('pass');
              setOverlay('quests');
            }}
            className="relative flex items-center gap-2.5 rounded-2xl border border-fuchsia-400/45 bg-gradient-to-r from-sky-500/30 via-purple-600/45 to-fuchsia-600/45 px-3.5 py-1.5 shadow-[0_0_20px_rgba(168,85,247,0.24)] backdrop-blur-md transition hover:brightness-115"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 to-fuchsia-500 text-slate-950 shadow">
              <Ticket className="h-4 w-4" />
            </div>
            <div className="text-left">
              <div className="flex items-center gap-1.5 text-[11px] font-black tracking-wider text-white">
                <span>SUN PASS</span>
                <span className="rounded bg-white/15 px-1 font-mono-num text-[10px] text-amber-200">
                  K.{save.passTier ?? 1}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-20 overflow-hidden rounded-full bg-slate-950/75">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-emerald-400 transition-all"
                  style={{ width: `${passPct}%` }}
                />
              </div>
            </div>
            {totalPassBadges > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 font-mono-num text-[10px] font-bold text-white shadow">
                {totalPassBadges}
              </span>
            )}
          </button>

          {/* Audio Mute / Sound Toggle */}
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Sesi Aç' : 'Sesi Kapat'}
            title={muted ? 'Sesi Aç (Portal Ses Senkronlu)' : 'Sesi Kapat (Portal Ses Senkronlu)'}
            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-[#141D3B]/88 text-slate-200 backdrop-blur-md transition hover:border-white/25 hover:bg-[#19254c]"
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-rose-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-sky-300" />
            )}
          </button>
        </div>
      </header>

      {/* Inline Player Name Editor Popover */}
      {editingName && (
        <div className="sb-hud-pill-in absolute left-5 top-18 z-40 flex items-center gap-2 rounded-2xl border border-white/15 bg-[#121c3b]/95 p-2.5 shadow-2xl backdrop-blur-md">
          <input
            type="text"
            maxLength={16}
            autoFocus
            value={playerName}
            onChange={(e) => handleSaveName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && setEditingName(false)}
            placeholder="Oyuncu Adı"
            className="w-40 rounded-xl border border-white/12 bg-[#0b1228] px-3 py-1.5 text-xs font-semibold text-white focus:border-sky-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setEditingName(false)}
            className="rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-sky-400"
          >
            Kaydet
          </button>
        </div>
      )}

      {/* === 3. MAIN STAGE: LEFT NAV COLUMN + CENTER PODIUM === */}
      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-between px-5 py-2">
        {/* LEFT MENU COLUMN (4 Clean Vertical Buttons + 3 Compact Quick Icons — REF #1) */}
        <nav className="flex w-44 flex-col gap-2.5 sm:w-48" aria-label="Lobi Menüsü">
          {/* 1. Savaşçılar */}
          <button
            type="button"
            onClick={() => setOverlay('brawlers')}
            className="group relative flex items-center gap-3 rounded-2xl border border-white/10 bg-[#141D3B]/88 px-3.5 py-2.5 text-left backdrop-blur-md transition hover:border-sky-400/45 hover:bg-[#1a264d]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/18 text-sky-300 transition group-hover:scale-105">
              <Swords className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white">Savaşçılar</div>
              <div className="font-mono-num text-[11px] text-slate-400">
                {save.unlockedBrawlers.length} / 8 Açık
              </div>
            </div>
            {brawlerAlertCount > 0 && (
              <span className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-[#141D3B]" />
            )}
          </button>

          {/* 2. Kupa Yolu */}
          <button
            type="button"
            onClick={() => setOverlay('road')}
            className="group relative flex items-center gap-3 rounded-2xl border border-white/10 bg-[#141D3B]/88 px-3.5 py-2.5 text-left backdrop-blur-md transition hover:border-amber-400/45 hover:bg-[#1a264d]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/18 text-amber-300 transition group-hover:scale-105">
              <Trophy className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white">Kupa Yolu</div>
              <div className="font-mono-num text-[11px] text-slate-400">
                {save.claimedMilestones.length} / {TROPHY_ROAD.length} Ödül
              </div>
            </div>
            {claimableRoadCount > 0 && (
              <span className="absolute right-2.5 top-2.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 font-mono-num text-[10px] font-bold text-white">
                {claimableRoadCount}
              </span>
            )}
          </button>

          {/* 3. Görevler */}
          <button
            type="button"
            onClick={() => {
              setQuestsTab('quests');
              setOverlay('quests');
            }}
            className="group relative flex items-center gap-3 rounded-2xl border border-white/10 bg-[#141D3B]/88 px-3.5 py-2.5 text-left backdrop-blur-md transition hover:border-emerald-400/45 hover:bg-[#1a264d]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-400/18 text-emerald-300 transition group-hover:scale-105">
              <ClipboardList className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white">Görevler</div>
              <div className="font-mono-num text-[11px] text-slate-400">
                {readyQuestsCount}/{questsList.length} Hazır
              </div>
            </div>
            {readyQuestsCount > 0 && (
              <span className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#141D3B]" />
            )}
          </button>

          {/* 4. Mağaza */}
          <button
            type="button"
            onClick={() => setOverlay('shop')}
            className="group relative flex items-center gap-3 rounded-2xl border border-white/10 bg-[#141D3B]/88 px-3.5 py-2.5 text-left backdrop-blur-md transition hover:border-fuchsia-400/45 hover:bg-[#1a264d]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-fuchsia-400/18 text-fuchsia-300 transition group-hover:scale-105">
              <ShoppingBag className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white">Mağaza</div>
              <div className="text-[11px] text-slate-400">
                {save.pendingStarrDrops > 0
                  ? `${save.pendingStarrDrops} Yıldız Hediyesi`
                  : 'Teklifler & Hediye'}
              </div>
            </div>
            {hasShopBadge && (
              <span className="absolute right-2 top-2 rounded-md bg-amber-400 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-950 shadow">
                YENİ
              </span>
            )}
          </button>

          {/* Compact Secondary Access Strip (Çok Oyunculu / Başarımlar / Kontroller) */}
          <div className="mt-1 grid grid-cols-3 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => {
                onOpenMpTab();
                setOverlay('mp');
              }}
              className="relative flex flex-col items-center gap-1 rounded-xl border border-white/8 bg-[#141D3B]/70 py-2 text-slate-300 transition hover:border-emerald-400/40 hover:bg-[#1a264d] hover:text-white"
            >
              <Users className="h-4 w-4 text-emerald-300" />
              <span className="text-[10px] font-semibold">Oda / MP</span>
              {mpPublicRooms.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-400 px-1 font-mono-num text-[9px] font-black text-slate-950">
                  {mpPublicRooms.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setOverlay('achievements')}
              className="flex flex-col items-center gap-1 rounded-xl border border-white/8 bg-[#141D3B]/70 py-2 text-slate-300 transition hover:border-amber-400/40 hover:bg-[#1a264d] hover:text-white"
            >
              <Award className="h-4 w-4 text-amber-300" />
              <span className="text-[10px] font-semibold">Başarım</span>
            </button>

            <button
              type="button"
              onClick={() => openHeroDetail(selectedSpec.id)}
              className="flex flex-col items-center gap-1 rounded-xl border border-white/8 bg-[#141D3B]/70 py-2 text-slate-300 transition hover:border-sky-400/40 hover:bg-[#1a264d] hover:text-white"
            >
              <Gamepad2 className="h-4 w-4 text-sky-300" />
              <span className="text-[10px] font-semibold">Detay</span>
            </button>
          </div>
        </nav>

        {/* CENTER HERO PODIUM (REF #1) */}
        <div className="relative flex flex-1 flex-col items-center justify-center px-2">
          {/* Top Compact Level & Trophy Pill */}
          <button
            type="button"
            onClick={() => openHeroDetail(selectedSpec.id)}
            className="mb-1 flex items-center gap-2 rounded-full border border-white/12 bg-[#141D3B]/88 px-4 py-1 text-xs font-bold text-slate-100 shadow-lg backdrop-blur-md transition hover:border-sky-400/45 hover:bg-[#1a264d]"
          >
            <span className="font-mono-num text-sky-300">Sv. {selectedLevel}</span>
            <span className="text-white/25">•</span>
            <span className="flex items-center gap-1 font-mono-num text-amber-300">
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              {selectedBrawlerTrophies.toLocaleString('tr-TR')} Kupa
            </span>
          </button>

          {/* Animated High-Res PNG Hero Standing on Glowing Multi-Ring Pedestal */}
          <div className="relative flex flex-col items-center">
            <button
              type="button"
              onClick={() => openHeroDetail(selectedSpec.id)}
              aria-label={`${selectedSpec.name} detaylarını aç`}
              className="group relative z-10 -mb-7 focus:outline-none"
            >
              <BrawlerCanvasPortrait
                brawlerId={selectedSpec.id}
                size={268}
                priority
                showShadow={false}
                className="transition-transform duration-200 group-hover:scale-[1.03]"
              />
            </button>

            {/* Glowing Cyan-Gold Multi-Ring Circular Pedestal */}
            <div className="relative flex w-72 flex-col items-center">
              <div
                className="h-14 w-72 rounded-[50%] border-2 border-sky-300/60 shadow-[0_0_38px_rgba(56,189,248,0.35),inset_0_0_24px_rgba(250,204,21,0.28)]"
                style={{
                  background:
                    'radial-gradient(ellipse at 50% 45%, rgba(250, 204, 21, 0.35) 0%, rgba(56, 189, 248, 0.32) 48%, rgba(15, 23, 42, 0.92) 88%)',
                }}
              >
                <div className="mx-auto mt-2.5 h-8 w-52 rounded-[50%] border border-amber-300/65 bg-gradient-to-r from-sky-400/20 via-amber-300/20 to-amber-400/25" />
              </div>

              {/* Hero Nameplate on Pedestal Rim */}
              <div className="-mt-4 rounded-xl border border-white/15 bg-[#0e1733]/95 px-6 py-1 shadow-xl backdrop-blur-md">
                <span className="font-display text-lg font-black tracking-[0.14em] text-white">
                  {selectedSpec.name}
                </span>
              </div>
            </div>
          </div>

          {/* 3 Circular Ability Slots Directly Below Pedestal (Aksesuar / Yıldız Gücü / Hiperşarj) */}
          <div className="mt-3 flex items-center gap-5">
            {/* Aksesuar */}
            <button
              type="button"
              onClick={() => openHeroDetail(selectedSpec.id)}
              title={`Aksesuar [Q]: ${selectedSpec.gadgetName} — ${selectedSpec.gadgetDesc}`}
              className="group flex flex-col items-center gap-1"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-emerald-300/80 bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950 shadow-[0_0_16px_rgba(52,211,153,0.4)] transition group-hover:scale-110">
                <Zap className="h-5 w-5 fill-slate-950" />
              </span>
              <span className="text-[10px] font-semibold text-slate-300">Aksesuar</span>
            </button>

            {/* Yıldız Gücü */}
            <button
              type="button"
              onClick={() => openHeroDetail(selectedSpec.id)}
              title={`Yıldız Gücü: ${selectedSpec.starPowerName}${
                selectedHasStarPower
                  ? ' (Aktif)'
                  : ` (Kilitli — Sv.${STAR_POWER_FREE_LEVEL} veya ${STAR_POWER_COST_GOLD} Altın)`
              }`}
              className="group flex flex-col items-center gap-1"
            >
              <span
                className={`relative flex h-11 w-11 items-center justify-center rounded-full border-2 transition group-hover:scale-110 ${
                  selectedHasStarPower
                    ? 'border-amber-200/90 bg-gradient-to-b from-yellow-300 to-amber-500 text-slate-950 shadow-[0_0_16px_rgba(250,204,21,0.45)]'
                    : 'border-white/15 bg-[#152042] text-slate-400 opacity-75'
                }`}
              >
                <Star className={`h-5 w-5 ${selectedHasStarPower ? 'fill-slate-950' : ''}`} />
                {!selectedHasStarPower && (
                  <Lock className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-[#0b1228] p-0.5 text-amber-300" />
                )}
              </span>
              <span className="text-[10px] font-semibold text-slate-300">Yıldız Gücü</span>
            </button>

            {/* Hiperşarj */}
            <button
              type="button"
              onClick={() => openHeroDetail(selectedSpec.id)}
              title={`Hiperşarj [C]: ${selectedSpec.hyperName} — ${selectedSpec.hyperDesc}`}
              className="group flex flex-col items-center gap-1"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-fuchsia-300/85 bg-gradient-to-b from-fuchsia-400 to-purple-600 text-white shadow-[0_0_18px_rgba(217,70,239,0.48)] transition group-hover:scale-110">
                <Sparkles className="h-5 w-5" />
              </span>
              <span className="text-[10px] font-semibold text-slate-300">Hiperşarj</span>
            </button>
          </div>
        </div>

        {/* Invisible Right Balance Spacer so Center Podium stays dead-center on wide screens */}
        <div className="hidden w-44 lg:block xl:w-48" aria-hidden="true" />
      </div>

      {/* === 4. BOTTOM ACTION BAR (LEFT: PARTY STATUS | RIGHT: MODE CARD + GOLDEN OYNA — REF #1) === */}
      <footer className="relative z-20 flex flex-wrap items-end justify-between gap-3 px-5 pb-4 pt-1">
        {/* Bottom-Left: Ready Status + Create Team / Active MP Room Pill */}
        <div className="flex items-center overflow-hidden rounded-2xl border border-white/12 bg-[#141D3B]/90 backdrop-blur-md">
          <div className="flex items-center gap-2.5 px-3 py-2">
            <div className="h-7 w-7 overflow-hidden rounded-full border border-white/15 bg-indigo-950">
              <BrawlerCanvasPortrait
                brawlerId={selectedSpec.id}
                size={28}
                variant="avatar"
                animate={false}
              />
            </div>
            <div className="text-xs">
              <span className="font-bold text-white">{playerName || 'YıldızTR'}</span>
              <span className="mx-1.5 text-white/25">•</span>
              <span className="font-semibold text-emerald-400">
                {mpRoom ? `Oda ${mpRoom.code}` : 'Hazır'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onOpenMpTab();
              setOverlay('mp');
            }}
            className="flex items-center gap-1.5 border-l border-white/10 bg-white/5 px-3.5 py-2.5 text-xs font-semibold text-sky-200 transition hover:bg-white/12 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{mpRoom ? 'Odayı Aç' : 'Takım Oluştur'}</span>
          </button>
        </div>

        {/* Bottom-Right: Mode Selector Card + Big Glowing Golden OYNA Button */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Mode Selector Card */}
          <button
            type="button"
            onClick={() => setOverlay('modes')}
            className="group flex items-center gap-3 rounded-2xl border border-white/12 bg-[#141D3B]/92 p-2 pr-3 text-left shadow-lg backdrop-blur-md transition hover:border-sky-400/45 hover:bg-[#1a264d]"
          >
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xl shadow-inner"
              style={{
                backgroundColor: `${selectedModeMeta.color}28`,
                border: `1px solid ${selectedModeMeta.color}66`,
              }}
            >
              {getModeEmoji(save.selectedMode)}
            </div>
            <div className="min-w-[138px]">
              <div className="text-sm font-extrabold tracking-wide text-white">
                {selectedModeMeta.name}
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-slate-300">
                {selectedModeMeta.mapName} • {selectedModeMeta.badge} •{' '}
                <span style={{ color: diffMeta.color }}>{diffMeta.name}</span>
              </div>
            </div>
            <div className="relative h-12 w-16 overflow-hidden rounded-xl border border-white/15">
              <img
                src={getModePreviewImage(save.selectedMode)}
                alt={selectedModeMeta.mapName}
                className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
              />
              <div className="absolute inset-x-0 bottom-0 bg-slate-950/75 py-0.5 text-center text-[10px] font-bold text-white">
                Seç
              </div>
            </div>
          </button>

          {/* Iconic Bright Golden OYNA CTA Button */}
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
            className="group relative flex items-center justify-center gap-2.5 rounded-2xl border border-yellow-200/70 border-b-4 border-b-amber-700 bg-gradient-to-b from-yellow-300 via-amber-400 to-amber-500 px-10 py-3.5 font-display text-2xl font-black tracking-[0.14em] text-slate-950 shadow-[0_10px_28px_-4px_rgba(245,158,11,0.55)] transition hover:-translate-y-0.5 hover:brightness-108 active:translate-y-0.5"
          >
            <span>OYNA</span>
            <Play className="h-6 w-6 fill-slate-950 transition-transform group-hover:translate-x-0.5" />
            <Sparkles className="pointer-events-none absolute -right-1.5 -top-1.5 h-5 w-5 text-yellow-200 drop-shadow-[0_0_8px_#fde047]" />
          </button>
        </div>
      </footer>

      {/* === 5. UNIFIED COBALT-SLATE MODALS (7 MODALS + ACHIEVEMENTS) === */}
      {overlay && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#040816]/80 p-4 backdrop-blur-md"
          onClick={() => setOverlay(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-white/12 bg-gradient-to-b from-[#151F3D] to-[#0D152B] text-white shadow-[0_24px_64px_rgba(0,0,0,0.65)]"
          >
            {/* Unified Modal Header */}
            <div className="flex items-center justify-between border-b border-white/10 bg-[#0F172A]/85 px-6 py-4">
              <div>
                <h2 className="font-display text-lg font-extrabold tracking-wide text-white">
                  {overlay === 'brawlers' && `Savaşçılar (${save.unlockedBrawlers.length}/8)`}
                  {overlay === 'road' && 'Kupa Yolu Ödülleri'}
                  {overlay === 'quests' && 'Görevler & Sun Pass'}
                  {overlay === 'shop' && 'Mağaza & Yıldız Hediyesi'}
                  {overlay === 'modes' && 'Oyun Modu & Bot Zorluğu'}
                  {overlay === 'mp' && 'Çok Oyunculu Odası'}
                  {overlay === 'hero_info' && `${detailSpec.name} — ${detailSpec.title}`}
                  {overlay === 'achievements' &&
                    `Sun Brawl Başarımları (${save.unlockedAchievements.length}/${BRAWL_ACHIEVEMENTS.length})`}
                </h2>
                <p className="text-xs text-slate-400">
                  {overlay === 'brawlers' && 'Savaşçı seç, Altın ile güçlendir veya yeni savaşçılar aç.'}
                  {overlay === 'road' && `Toplam ${save.trophies.toLocaleString('tr-TR')} Kupa • Ödülleri tek tıkla topla.`}
                  {overlay === 'quests' && 'Günlük görevleri tamamla, Sun Pass kademelerini topla.'}
                  {overlay === 'shop' && 'Yıldız Hediyelerini aç veya Elmaslarla ekstra hediye al.'}
                  {overlay === 'modes' && '5 farklı arena modu ve 3 kademeli taktik bot zorluğu.'}
                  {overlay === 'mp' && 'Arkadaşlarınla aynı ağda veya internet üzerinden canlı oda kur.'}
                  {overlay === 'hero_info' && `${detailSpec.role} • Kademe ${detailRank} • ${detailTrophies} Kupa`}
                  {overlay === 'achievements' && 'Maç kazanarak ve hedefleri tamamlayarak tüm rozetleri aç.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverlay(null)}
                aria-label="Kapat"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/12 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="min-h-0 flex-1 overflow-y-auto p-6">
              {/* --- MODAL 1: MODE SELECTION + 3-WAY BOT DIFFICULTY SEGMENT --- */}
              {overlay === 'modes' && (
                <div className="space-y-5">
                  {/* Bot Difficulty Segmented Control (Moved neatly out of Lobby!) */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0F172A]/85 p-3.5">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                        Bot Zorluğu (Solo &amp; Doldurma)
                      </div>
                      <div className="text-xs text-slate-400">{diffMeta.desc}</div>
                    </div>
                    <div className="flex rounded-xl border border-white/10 bg-[#090F22] p-1">
                      {DIFF_ORDER.map((d) => {
                        const active = (save.botDifficulty ?? 'normal') === d;
                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setDifficulty(d)}
                            className={`rounded-lg px-4 py-1.5 text-xs font-bold transition ${
                              active
                                ? 'bg-white/15 text-white shadow'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                            style={active ? { color: DIFF_META[d].color } : undefined}
                          >
                            {DIFF_META[d].name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 5 Mode Cards */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {(['showdown', 'gem_grab', 'brawl_ball', 'knockout', 'heist'] as BrawlMode[]).map(
                      (mId) => {
                        const m = MODE_META[mId];
                        const active = save.selectedMode === mId;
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
                            className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition hover:-translate-y-0.5 ${
                              active
                                ? 'border-amber-400/80 bg-[#1c2b56] shadow-[0_0_24px_rgba(250,204,21,0.16)]'
                                : 'border-white/10 bg-[#101a38] hover:border-white/25'
                            }`}
                          >
                            <div
                              className="relative flex h-28 items-end justify-between bg-cover bg-center p-3"
                              style={{ backgroundImage: `url(${getModePreviewImage(mId)})` }}
                            >
                              <div className="absolute inset-0 bg-gradient-to-t from-[#0D152B] via-[#0D152B]/40 to-transparent" />
                              <span
                                className="relative z-10 rounded-lg px-2 py-0.5 text-[10px] font-extrabold text-slate-950"
                                style={{ backgroundColor: m.color }}
                              >
                                {m.badge}
                              </span>
                              {active && (
                                <span className="relative z-10 flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                                  <Check className="h-3 w-3" /> Seçili
                                </span>
                              )}
                            </div>
                            <div className="p-4">
                              <div className="flex items-center gap-2">
                                <span className="text-lg">{getModeEmoji(mId)}</span>
                                <span className="font-display text-base font-extrabold text-white">
                                  {m.name}
                                </span>
                              </div>
                              <div className="mt-0.5 text-xs font-semibold text-amber-300">
                                {m.mapName}
                              </div>
                              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                                {m.desc}
                              </p>
                            </div>
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>
              )}

              {/* --- MODAL 2: BRAWLERS ROSTER (4x2 GRID WITH RARITY STRIPS & NEW PNGS) --- */}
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
                        className={`relative flex flex-col justify-between overflow-hidden rounded-2xl border p-3.5 transition ${
                          selected
                            ? 'border-amber-400/80 bg-[#1a2954] shadow-[0_0_24px_rgba(250,204,21,0.16)]'
                            : 'border-white/10 bg-[#101a38] hover:border-white/25'
                        }`}
                      >
                        {/* Top rarity accent strip */}
                        <div
                          className="absolute inset-x-0 top-0 h-1"
                          style={{ backgroundColor: rar.border }}
                        />

                        <div>
                          <div className="flex items-center justify-between pt-0.5">
                            <span
                              className="rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                              style={{ backgroundColor: rar.bg, color: rar.color }}
                            >
                              {rar.name}
                            </span>
                            {unlocked ? (
                              <span className="font-mono-num text-[11px] font-bold text-amber-300">
                                Sv.{lv} • 🏆{bTr}
                              </span>
                            ) : (
                              <Lock className="h-3.5 w-3.5 text-slate-400" />
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => openHeroDetail(b.id)}
                            className="my-2 flex w-full justify-center focus:outline-none"
                          >
                            <BrawlerCanvasPortrait
                              brawlerId={b.id}
                              size={132}
                              animate={selected}
                              className={unlocked ? '' : 'opacity-45 grayscale'}
                            />
                          </button>

                          <div className="text-center">
                            <div className="font-display text-base font-extrabold text-white">
                              {b.name}
                            </div>
                            <div className="text-[11px] font-medium text-sky-300">{b.role}</div>
                          </div>

                          {/* Level progress bar */}
                          {unlocked && (
                            <div className="mt-2.5">
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/90">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-sky-400 to-fuchsia-400"
                                  style={{ width: `${Math.round((lv / 11) * 100)}%` }}
                                />
                              </div>
                            </div>
                          )}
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
                                className={`flex-1 rounded-xl py-2 text-xs font-bold transition ${
                                  selected
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                                }`}
                              >
                                {selected ? 'Seçili ✓' : 'Seç'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openHeroDetail(b.id)}
                                className="rounded-xl border border-white/12 bg-white/5 px-2.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/12"
                              >
                                Detay
                              </button>
                              {lv < 11 && save.gold >= upgCost && (
                                <button
                                  type="button"
                                  title={`Seviye ${lv + 1} Yükselt (${upgCost} Altın)`}
                                  onClick={() => {
                                    const res = upgradeBrawlerLevel(save, b.id);
                                    onUpdateSave(res.save);
                                    showToast(res.msg);
                                  }}
                                  className="rounded-xl bg-emerald-400 px-2 py-2 text-slate-950 hover:bg-emerald-300"
                                >
                                  <ArrowUpCircle className="h-4 w-4" />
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
                              className="w-full rounded-xl bg-amber-400 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                            >
                              Aç ({b.unlockCostGold} Altın)
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* --- MODAL 3: HERO DETAIL & UPGRADE (LEFT PNG + STAT BARS | RIGHT ABILITIES) --- */}
              {overlay === 'hero_info' && (
                <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-12">
                  {/* Left: Large PNG + 4 Clean Stat Bars */}
                  <div className="flex flex-col items-center rounded-2xl border border-white/10 bg-[#0F172A]/85 p-5 md:col-span-5">
                    <span
                      className="rounded-full px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider"
                      style={{ backgroundColor: detailRarity.bg, color: detailRarity.color }}
                    >
                      {detailRarity.name} • {detailSpec.role}
                    </span>

                    <div className="my-2">
                      <BrawlerCanvasPortrait brawlerId={detailSpec.id} size={220} />
                    </div>

                    <div className="font-display text-2xl font-black tracking-wider text-white">
                      {detailSpec.name}
                    </div>
                    <div className="text-xs text-slate-400">
                      Güç Sv. {detailLevel}/11 • 🏆 {detailTrophies} Kupa
                    </div>

                    {/* 4 Stat Progress Bars */}
                    <div className="mt-4 w-full space-y-2.5">
                      {[
                        {
                          label: 'Can',
                          val: scaleStatByLevel(detailSpec.baseHp, detailLevel),
                          pct: Math.min(100, (detailSpec.baseHp / 6500) * 100),
                          col: '#4ade80',
                        },
                        {
                          label: 'Hasar',
                          val: scaleStatByLevel(detailSpec.baseDamage, detailLevel),
                          pct: Math.min(100, (detailSpec.baseDamage / 1800) * 100),
                          col: '#fbbf24',
                        },
                        {
                          label: 'Menzil',
                          val: detailSpec.range,
                          pct: Math.min(100, (detailSpec.range / 520) * 100),
                          col: '#38bdf8',
                        },
                        {
                          label: 'Hız',
                          val: detailSpec.speed,
                          pct: Math.min(100, (detailSpec.speed / 290) * 100),
                          col: '#c084fc',
                        },
                      ].map((s) => (
                        <div key={s.label}>
                          <div className="flex justify-between text-xs">
                            <span className="font-semibold text-slate-300">{s.label}</span>
                            <span className="font-mono-num font-bold text-white">{s.val}</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${s.pct}%`, backgroundColor: s.col }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Right: Abilities + Upgrade CTA */}
                  <div className="space-y-3 md:col-span-7">
                    <div className="rounded-2xl border border-amber-400/25 bg-[#101a38] p-3.5">
                      <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                        <Flame className="h-4 w-4" /> SÜPER [Sağ Tık / E] — {detailSpec.superName}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">
                        {detailSpec.superDesc}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-emerald-400/25 bg-[#101a38] p-3.5">
                      <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                        <Zap className="h-4 w-4" /> AKSESUAR [Q / F] — {detailSpec.gadgetName}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">
                        {detailSpec.gadgetDesc}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-amber-300/30 bg-[#101a38] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-yellow-300">
                          <Star className="h-4 w-4" /> YILDIZ GÜCÜ — {detailSpec.starPowerName}
                        </div>
                        {detailHasStarPower ? (
                          <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                            Aktif ✓
                          </span>
                        ) : detailUnlocked ? (
                          <button
                            type="button"
                            onClick={() => {
                              const res = unlockStarPower(save, detailSpec.id);
                              onUpdateSave(res.save);
                              showToast(res.msg);
                            }}
                            className="rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-300"
                          >
                            {detailLevel >= STAR_POWER_FREE_LEVEL
                              ? 'Ücretsiz Aç'
                              : `Aç (${STAR_POWER_COST_GOLD} Altın)`}
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400">Önce Savaşçıyı Aç</span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">
                        {detailSpec.starPowerDesc}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-fuchsia-400/30 bg-gradient-to-r from-[#231445] to-[#111b3b] p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-fuchsia-300">
                          <Sparkles className="h-4 w-4" /> HİPERŞARJ [C / Shift] —{' '}
                          {detailSpec.hyperName}
                        </div>
                        <span className="rounded-full bg-fuchsia-500/20 px-2.5 py-0.5 text-[10px] font-bold text-fuchsia-200">
                          Hazır
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-fuchsia-100/85">
                        {detailSpec.hyperDesc} (+%22 Hız, +%20 Hasar, +%18 Kalkan)
                      </p>
                    </div>

                    <div className="rounded-xl border border-white/8 bg-[#0B1228]/80 px-3.5 py-2.5 text-[11px] text-slate-300">
                      <strong className="text-sky-300">Kontroller:</strong> WASD Hareket • Kısa Sol
                      Tık = Oto-Nişan • Basılı Tut = Manuel Nişan • Sağ Tık / E = Süper • Q =
                      Aksesuar • C = Hiperşarj • 1-4 = Rozetler
                    </div>

                    <div className="flex flex-wrap gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setOverlay('brawlers')}
                        className="flex-1 rounded-xl border border-white/12 bg-white/8 py-2.5 text-xs font-bold text-white transition hover:bg-white/14"
                      >
                        Tüm Savaşçılar
                      </button>
                      {detailUnlocked ? (
                        detailLevel < 11 ? (
                          <button
                            type="button"
                            onClick={() => {
                              const res = upgradeBrawlerLevel(save, detailSpec.id);
                              onUpdateSave(res.save);
                              showToast(res.msg);
                            }}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-400 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-300"
                          >
                            <ArrowUpCircle className="h-4 w-4" />
                            Seviye {detailLevel + 1} ({detailUpgradeCost} Altın)
                          </button>
                        ) : (
                          <div className="flex flex-1 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-400/15 py-2.5 text-xs font-bold text-amber-300">
                            Maksimum Seviye (Sv. 11) ★
                          </div>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const res = unlockBrawlerWithGold(save, detailSpec.id);
                            onUpdateSave(res.save);
                            showToast(res.msg);
                          }}
                          className="flex-1 rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
                        >
                          Savaşçıyı Aç ({detailSpec.unlockCostGold} Altın)
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* --- MODAL 4: TROPHY ROAD (HORIZONTAL SCROLLABLE MILESTONE TRACK) --- */}
              {overlay === 'road' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0F172A]/85 px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Trophy className="h-5 w-5 text-amber-400" />
                      <span className="font-mono-num text-sm font-bold text-white">
                        {save.trophies.toLocaleString('tr-TR')} Toplam Kupa
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          roadScrollRef.current?.scrollBy({ left: -320, behavior: 'smooth' })
                        }
                        aria-label="Sola Kaydır"
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/12 hover:text-white"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          roadScrollRef.current?.scrollBy({ left: 320, behavior: 'smooth' })
                        }
                        aria-label="Sağa Kaydır"
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/12 hover:text-white"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div
                    ref={roadScrollRef}
                    className="flex gap-3.5 overflow-x-auto pb-3 pt-1"
                  >
                    {TROPHY_ROAD.map((ms) => {
                      const reached = save.trophies >= ms.trophies;
                      const claimed = save.claimedMilestones.includes(ms.trophies);
                      return (
                        <div
                          key={ms.trophies}
                          className={`flex w-52 shrink-0 flex-col justify-between rounded-2xl border p-4 transition ${
                            claimed
                              ? 'border-emerald-500/30 bg-[#0d1730]/80 opacity-75'
                              : reached
                                ? 'border-amber-400/80 bg-[#1a2b59] shadow-[0_0_24px_rgba(250,204,21,0.16)]'
                                : 'border-white/10 bg-[#101a38]'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between">
                              <span className="flex items-center gap-1 rounded-full bg-black/35 px-2.5 py-0.5 font-mono-num text-xs font-bold text-amber-300">
                                <Trophy className="h-3 w-3" /> {ms.trophies}
                              </span>
                              {claimed ? (
                                <Check className="h-4 w-4 text-emerald-400" />
                              ) : !reached ? (
                                <Lock className="h-3.5 w-3.5 text-slate-500" />
                              ) : null}
                            </div>

                            <div className="my-4 flex h-24 items-center justify-center">
                              {ms.rewardType === 'brawler' && ms.brawlerId ? (
                                <BrawlerCanvasPortrait
                                  brawlerId={ms.brawlerId}
                                  size={96}
                                  animate={reached && !claimed}
                                  showShadow={false}
                                />
                              ) : ms.rewardType === 'starr_drop' ? (
                                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-400/15 text-amber-300">
                                  <Star className="h-8 w-8 fill-amber-300" />
                                </div>
                              ) : (
                                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-yellow-400/40 bg-yellow-400/15 text-yellow-300">
                                  <Coins className="h-8 w-8" />
                                </div>
                              )}
                            </div>

                            <div className="text-center text-sm font-bold text-white">
                              {ms.label}
                            </div>
                          </div>

                          <div className="mt-4">
                            {claimed ? (
                              <div className="rounded-xl bg-emerald-500/15 py-2 text-center text-xs font-bold text-emerald-300">
                                Alındı ✓
                              </div>
                            ) : reached ? (
                              <button
                                type="button"
                                onClick={() => claimMilestone(ms.trophies)}
                                className="w-full rounded-xl bg-amber-400 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-300"
                              >
                                Topla
                              </button>
                            ) : (
                              <div className="rounded-xl bg-white/5 py-2 text-center font-mono-num text-[11px] font-semibold text-slate-400">
                                {ms.trophies - save.trophies} Kupa kaldı
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* --- MODAL 5: QUESTS & SUN PASS (CLEAN 2-TAB VIEW) --- */}
              {overlay === 'quests' && (
                <div className="space-y-5">
                  {/* Tab Switcher */}
                  <div className="flex items-center gap-2 border-b border-white/10 pb-3">
                    <button
                      type="button"
                      onClick={() => setQuestsTab('quests')}
                      className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                        questsTab === 'quests'
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <ClipboardList className="h-4 w-4" />
                      Günlük Görevler
                      {readyQuestsCount > 0 && (
                        <span className="rounded-full bg-slate-950/30 px-1.5 py-0.5 font-mono-num text-[10px]">
                          {readyQuestsCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuestsTab('pass')}
                      className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                        questsTab === 'pass'
                          ? 'bg-gradient-to-r from-amber-400 to-fuchsia-400 text-slate-950'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <Ticket className="h-4 w-4" />
                      Sun Pass (Kademe {save.passTier ?? 1})
                      {claimablePassTiers.length > 0 && (
                        <span className="rounded-full bg-slate-950/30 px-1.5 py-0.5 font-mono-num text-[10px]">
                          {claimablePassTiers.length}
                        </span>
                      )}
                    </button>
                  </div>

                  {questsTab === 'quests' ? (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                      {questsList.map((q) => {
                        const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
                        const ready = q.progress >= q.target;
                        return (
                          <div
                            key={q.id}
                            className={`flex flex-col justify-between rounded-2xl border p-4 ${
                              ready
                                ? 'border-amber-400/75 bg-[#1a2b59]'
                                : 'border-white/10 bg-[#101a38]'
                            }`}
                          >
                            <div>
                              <div className="text-sm font-bold text-white">{q.title}</div>
                              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-900">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="mt-1.5 flex justify-between font-mono-num text-[11px] text-slate-300">
                                <span>
                                  {q.progress.toLocaleString('tr-TR')} /{' '}
                                  {q.target.toLocaleString('tr-TR')}
                                </span>
                                <span>%{pct}</span>
                              </div>
                            </div>
                            <div className="mt-4 flex items-center justify-between border-t border-white/8 pt-3">
                              <span className="font-mono-num text-xs font-bold text-amber-300">
                                +{q.rewardGold} Altın • +{q.rewardXp} XP
                              </span>
                              {ready ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = claimQuestReward(save, q.id);
                                    onUpdateSave(res.save);
                                    showToast(res.msg);
                                  }}
                                  className="rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
                                >
                                  Topla
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">Devam ediyor</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-fuchsia-400/25 bg-[#101a38] p-4">
                        <div>
                          <div className="text-sm font-bold text-white">
                            Sun Pass — Kademe {save.passTier ?? 1}
                          </div>
                          <div className="text-xs text-slate-400">
                            Sonraki kademe için {SUN_PASS_TIER_XP - (save.passXp ?? 0)} XP kaldı
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="h-2.5 w-44 overflow-hidden rounded-full bg-slate-900">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-amber-300 via-fuchsia-400 to-sky-400"
                              style={{ width: `${passPct}%` }}
                            />
                          </div>
                          <span className="font-mono-num text-xs font-bold text-amber-300">
                            {save.passXp ?? 0}/{SUN_PASS_TIER_XP} XP
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
                        {Array.from({ length: 12 }, (_, i) => i + 1).map((tier) => {
                          const rw = getSunPassTierReward(tier);
                          const unlocked = (save.passTier ?? 1) >= tier;
                          const claimed = (save.claimedPassTiers ?? []).includes(tier);
                          return (
                            <div
                              key={tier}
                              className={`flex flex-col items-center justify-between rounded-2xl border p-3.5 text-center ${
                                claimed
                                  ? 'border-emerald-500/30 bg-[#0d1730]/80 opacity-75'
                                  : unlocked
                                    ? 'border-amber-400/80 bg-[#1a2b59]'
                                    : 'border-white/10 bg-[#101a38]'
                              }`}
                            >
                              <span className="rounded-md bg-white/8 px-2 py-0.5 font-mono-num text-[10px] font-bold text-amber-300">
                                K.{tier}
                              </span>
                              <div className="my-2.5 text-2xl">
                                {rw.type === 'starr_drop' ? '★' : rw.type === 'gems' ? '💎' : '🪙'}
                              </div>
                              <div className="text-xs font-bold text-white">{rw.label}</div>
                              {claimed ? (
                                <span className="mt-3 text-[11px] font-bold text-emerald-300">
                                  Alındı ✓
                                </span>
                              ) : unlocked ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = claimSunPassTier(save, tier);
                                    onUpdateSave(res.save);
                                    showToast(res.msg);
                                  }}
                                  className="mt-3 w-full rounded-xl bg-amber-400 py-1.5 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300"
                                >
                                  Topla
                                </button>
                              ) : (
                                <Lock className="mt-3 h-3.5 w-3.5 text-slate-500" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* --- MODAL 6: SHOP & STARR DROPS --- */}
              {overlay === 'shop' && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="flex flex-col items-center justify-between rounded-2xl border border-amber-400/40 bg-gradient-to-b from-[#231947] to-[#101a38] p-6 text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-300/40 bg-amber-400/15 text-amber-300">
                      <Gift className="h-9 w-9" />
                    </div>
                    <div className="mt-3 font-display text-xl font-extrabold text-amber-300">
                      Bekleyen Yıldız Hediyesi ({save.pendingStarrDrops})
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      4 dokunuşta Ender'den Efsanevi'ye yükselt: Altın, Elmas, ücretsiz Güç
                      Seviyesi veya yeni bir Savaşçı kazan!
                    </p>
                    <button
                      type="button"
                      disabled={save.pendingStarrDrops <= 0}
                      onClick={() => {
                        setOverlay(null);
                        setStarrOpen(true);
                      }}
                      className="mt-5 w-full rounded-xl bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-40"
                    >
                      {save.pendingStarrDrops > 0 ? 'Hemen Aç!' : 'Bekleyen Hediye Yok'}
                    </button>
                  </div>

                  <div className="flex flex-col items-center justify-between rounded-2xl border border-emerald-400/35 bg-gradient-to-b from-[#112f42] to-[#101a38] p-6 text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-300/40 bg-emerald-400/15 text-emerald-300">
                      <Gem className="h-9 w-9" />
                    </div>
                    <div className="mt-3 font-display text-xl font-extrabold text-emerald-300">
                      Ekstra Yıldız Hediyesi
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      Mevcut bakiyen:{' '}
                      <strong className="font-mono-num text-emerald-200">
                        {(save.gems ?? 0).toLocaleString('tr-TR')} Elmas
                      </strong>
                      . 25 Elmas karşılığında anında yeni bir Yıldız Hediyesi aç!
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
                      className="mt-5 w-full rounded-xl bg-emerald-400 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-950 shadow-lg transition hover:bg-emerald-300"
                    >
                      Satın Al &amp; Aç (25 Elmas)
                    </button>
                  </div>
                </div>
              )}

              {/* --- MODAL 7: MULTIPLAYER ROOM (COBALT-SLATE UNIFIED, 100% FEATURES PRESERVED) --- */}
              {overlay === 'mp' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0F172A]/85 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />
                      <span className="text-xs font-semibold text-slate-200">
                        {mpConnected
                          ? 'Çok Oyunculu Hazır • Eşit Sv.11 + Yıldız Gücü + Hiperşarj'
                          : 'Sunucuya bağlanılıyor...'}
                      </span>
                    </div>
                    {mpLocalHost && (
                      <span className="rounded-lg border border-white/10 bg-black/30 px-2.5 py-1 font-mono-num text-[11px] text-amber-200">
                        Bu PC: {mpLocalHost}
                      </span>
                    )}
                  </div>

                  {mpError && (
                    <div className="rounded-xl border border-rose-500/45 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-200">
                      {mpError}
                    </div>
                  )}

                  {!mpRoom ? (
                    <div className="space-y-4">
                      <div className="rounded-2xl border border-emerald-400/30 bg-[#101a38] p-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Globe className="h-4 w-4 text-emerald-400" />
                            <span className="text-sm font-bold text-emerald-300">
                              Açık Odalar ({mpPublicRooms.length})
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={!mpConnected}
                            onClick={() => mpClient.requestRoomsList()}
                            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-white/12"
                          >
                            <RefreshCw className="h-3 w-3" /> Yenile
                          </button>
                        </div>

                        {mpPublicRooms.length === 0 ? (
                          <div className="mt-3 rounded-xl bg-black/25 p-3.5 text-center text-xs text-slate-400">
                            Şu an açık SUN BRAWL odası yok — aşağıdan yeni oda kur veya kodla katıl.
                          </div>
                        ) : (
                          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {mpPublicRooms.map((r) => (
                              <div
                                key={`${r.hostIp}:${r.port}:${r.code}`}
                                className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0F172A]/85 px-3.5 py-2.5"
                              >
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono-num text-sm font-bold text-amber-300">
                                      {r.code}
                                    </span>
                                    {r.hasPassword && <Lock className="h-3 w-3 text-amber-400" />}
                                    <span className="rounded bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                      {r.isLocal ? 'Bu PC' : 'Ağ'}
                                    </span>
                                  </div>
                                  <div className="text-xs font-semibold text-white">
                                    {r.hostName} • <span className="text-slate-300">{r.label}</span>
                                  </div>
                                  <div className="text-[11px] text-slate-400">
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
                                    title="Seyirci Olarak İzle"
                                    className="rounded-xl border border-white/12 bg-sky-500/20 p-2 text-sky-300 hover:bg-sky-500/30"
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
                                    className="rounded-xl bg-emerald-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-300"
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
                        <div className="flex flex-col justify-between rounded-2xl border border-amber-400/30 bg-[#101a38] p-5">
                          <div>
                            <h3 className="flex items-center gap-2 text-base font-bold text-amber-300">
                              <Crown className="h-4 w-4" /> Yeni Oda Kur
                            </h3>
                            <p className="mt-1 text-xs text-slate-300">
                              2–10 kişilik Hesaplaşma, Elmas Kapmaca, Savaş Topu, Nakavt veya Soygun
                              odası oluştur.
                            </p>
                            <div className="mt-3">
                              <label className="block text-[11px] font-semibold text-slate-300">
                                Oda Şifresi (Opsiyonel)
                              </label>
                              <input
                                type="password"
                                maxLength={16}
                                value={createPassword}
                                onChange={(e) => setCreatePassword(e.target.value)}
                                placeholder="Herkese açık için boş bırak"
                                className="mt-1 w-full rounded-xl border border-white/12 bg-[#0B1228] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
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
                            className="mt-4 w-full rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:bg-amber-300 disabled:opacity-40"
                          >
                            Oda Kur
                          </button>
                        </div>

                        <div className="space-y-3 rounded-2xl border border-sky-400/30 bg-[#101a38] p-5">
                          <h3 className="flex items-center gap-2 text-base font-bold text-sky-300">
                            <Users className="h-4 w-4" /> Oda Koduyla Katıl
                          </h3>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              maxLength={4}
                              value={joinCode}
                              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                              placeholder="A7K2"
                              className="flex-1 rounded-xl border border-white/12 bg-[#0B1228] px-3 py-2 text-center font-mono-num text-lg font-bold tracking-[0.25em] text-amber-200 uppercase focus:border-sky-400 focus:outline-none"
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
                              className="rounded-xl bg-sky-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-sky-300 disabled:opacity-40"
                            >
                              Katıl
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
                              className="rounded-xl border border-white/12 bg-white/8 px-3 py-2 text-sky-300 hover:bg-white/15 disabled:opacity-40"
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
                            className="w-full rounded-xl border border-white/12 bg-[#0B1228] px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                          />
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-400">
                              Sunucu IP / Adres (Opsiyonel)
                            </label>
                            <div className="mt-1 flex gap-1.5">
                              <input
                                type="text"
                                value={serverHostInput}
                                onChange={(e) => setServerHostInput(e.target.value)}
                                placeholder="192.168.1.42:5173 veya https://..."
                                className="min-w-0 flex-1 rounded-xl border border-white/12 bg-[#0B1228] px-3 py-1.5 font-mono-num text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => mpClient.setServerHost(serverHostInput)}
                                className="rounded-xl border border-sky-400/30 bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/30"
                              >
                                {serverHostInput.trim() ? 'Bağlan' : 'Yerel'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4 rounded-2xl border border-amber-400/35 bg-[#101a38] p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                            Oda Kodu
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num text-3xl font-black tracking-[0.22em] text-amber-200">
                              {mpRoom.code}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(mpRoom.code).catch(() => {});
                                setCopiedCode(true);
                                setTimeout(() => setCopiedCode(false), 1500);
                              }}
                              className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/8 px-2.5 py-1 text-xs font-semibold hover:bg-white/15"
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
                            <div className="mt-1 flex items-center gap-2 font-mono-num text-[11px] text-slate-300">
                              Ağ Adresi:{' '}
                              <strong className="text-emerald-300">{mpLocalHost}</strong>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(mpLocalHost).catch(() => {});
                                  setCopiedIp(true);
                                  setTimeout(() => setCopiedIp(false), 1500);
                                }}
                                className="rounded bg-white/10 px-2 py-0.5 text-[10px] hover:bg-white/15"
                              >
                                {copiedIp ? 'Kopyalandı' : 'Kopyala'}
                              </button>
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => mpClient.leaveRoom()}
                          className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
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
                        <div className="rounded-xl border border-sky-400/40 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-200">
                          Seyirci modundasın — maç başladığında arenayı canlı izleyebileceksin.
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <div className="rounded-xl border border-white/8 bg-[#0B1228]/70 p-3">
                          <div className="text-[11px] font-bold text-slate-300">Mod &amp; Botlar</div>
                          <div className="mt-2 grid grid-cols-3 gap-1">
                            {(['showdown', 'gem_grab', 'brawl_ball', 'knockout', 'heist'] as BrawlMode[]).map(
                              (m) => (
                                <button
                                  key={m}
                                  type="button"
                                  disabled={!isHost}
                                  onClick={() => mpClient.updateSettings({ mode: m })}
                                  className={`rounded-lg py-1.5 text-[10px] font-bold transition ${
                                    mpRoom.mode === m
                                      ? 'bg-amber-400 text-slate-950'
                                      : 'bg-white/8 text-slate-300 hover:bg-white/14'
                                  }`}
                                >
                                  {MODE_META[m].name.slice(0, 8)}
                                </button>
                              ),
                            )}
                          </div>
                          <div className="mt-2 flex items-center gap-1">
                            {DIFF_ORDER.map((d) => (
                              <button
                                key={d}
                                type="button"
                                disabled={!isHost}
                                onClick={() => mpClient.updateSettings({ botDifficulty: d })}
                                className={`flex-1 rounded-lg py-1 text-[10px] font-bold ${
                                  (mpRoom.botDifficulty ?? 'normal') === d
                                    ? 'bg-emerald-400 text-slate-950'
                                    : 'bg-white/8 text-slate-300'
                                }`}
                              >
                                {DIFF_META[d].name}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-xl border border-white/8 bg-[#0B1228]/70 p-3">
                          <div className="text-[11px] font-bold text-slate-300">
                            Savaşçın (Eşit Sv.11)
                          </div>
                          <div className="mt-2 grid grid-cols-4 gap-1">
                            {BRAWLER_LIST.map((b) => (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => mpClient.updateMember({ brawlerId: b.id })}
                                className={`rounded-lg py-1 text-[10px] font-bold ${
                                  myMpMember?.brawlerId === b.id
                                    ? 'bg-emerald-400 text-slate-950'
                                    : 'bg-white/8 text-slate-200 hover:bg-white/14'
                                }`}
                              >
                                {b.name.slice(0, 4)}
                              </button>
                            ))}
                          </div>
                          {mpRoom.mode !== 'showdown' && (
                            <div className="mt-2 flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => mpClient.updateMember({ team: 'blue' })}
                                className={`flex-1 rounded-lg py-1 text-[10px] font-bold ${
                                  myMpMember?.team === 'blue'
                                    ? 'bg-sky-400 text-slate-950'
                                    : 'bg-white/8 text-slate-300'
                                }`}
                              >
                                Mavi Takım
                              </button>
                              <button
                                type="button"
                                onClick={() => mpClient.updateMember({ team: 'red' })}
                                className={`flex-1 rounded-lg py-1 text-[10px] font-bold ${
                                  myMpMember?.team === 'red'
                                    ? 'bg-rose-500 text-white'
                                    : 'bg-white/8 text-slate-300'
                                }`}
                              >
                                Kırmızı Takım
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-col justify-between rounded-xl border border-white/8 bg-[#0B1228]/70 p-3">
                          <div className="text-[11px] font-bold text-slate-300">
                            Oyuncular ({mpRoom.players.length})
                          </div>
                          {isHost ? (
                            <button
                              type="button"
                              onClick={() => mpClient.startMatch()}
                              className="mt-2 w-full rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:bg-amber-300"
                            >
                              Maçı Başlat
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => mpClient.updateMember({ ready: !myMpMember?.ready })}
                              className={`mt-2 w-full rounded-xl py-2.5 text-xs font-extrabold uppercase ${
                                myMpMember?.ready
                                  ? 'bg-emerald-400 text-slate-950'
                                  : 'bg-white/12 text-white hover:bg-white/18'
                              }`}
                            >
                              {myMpMember?.ready ? 'Hazırsın ✓' : 'Hazır Ol'}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {mpRoom.players.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0F172A]/85 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              {mpRoom.mode !== 'showdown' &&
                                (p.team === 'blue' ? (
                                  <Shield className="h-4 w-4 text-sky-400" />
                                ) : (
                                  <Swords className="h-4 w-4 text-rose-400" />
                                ))}
                              <span className="font-bold text-white">
                                {p.name} {p.id === mpRoom.hostId && '👑'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="flex items-center gap-1 font-semibold text-amber-300">
                                <Zap className="h-3.5 w-3.5" />{' '}
                                {BRAWLERS[p.brawlerId]?.name ?? p.brawlerId}
                              </span>
                              {p.ready && (
                                <span className="rounded bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                  Hazır
                                </span>
                              )}
                              {isHost && p.id !== mpPlayerId && (
                                <button
                                  type="button"
                                  onClick={() => mpClient.kickPlayer(p.id)}
                                  title="Oyuncuyu Odadan Çıkar"
                                  className="rounded-lg bg-rose-500/20 p-1 text-rose-300 hover:bg-rose-500 hover:text-white"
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
                        quickEmotes={[
                          'Hazırım! 👍',
                          'Savaş başlasın! 🔥',
                          'Takım değişelim 🔄',
                          'GG! ⭐',
                        ]}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* --- MODAL 8: ACHIEVEMENTS --- */}
              {overlay === 'achievements' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {BRAWL_ACHIEVEMENTS.map((ach) => {
                    const done = save.unlockedAchievements.includes(ach.id);
                    return (
                      <div
                        key={ach.id}
                        className={`flex items-center gap-3.5 rounded-2xl border p-4 ${
                          done
                            ? 'border-amber-400/45 bg-[#1a2952]'
                            : 'border-white/8 bg-[#101a38]/75 opacity-75'
                        }`}
                      >
                        <div
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                            done
                              ? 'bg-amber-400/20 text-amber-300'
                              : 'bg-white/6 text-slate-500'
                          }`}
                        >
                          {done ? <Award className="h-5 w-5" /> : <Lock className="h-4 w-4" />}
                        </div>
                        <div>
                          <div className="text-sm font-bold text-white">{ach.name}</div>
                          <div className="text-xs text-slate-400">{ach.desc}</div>
                        </div>
                      </div>
                    );
                  })}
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
