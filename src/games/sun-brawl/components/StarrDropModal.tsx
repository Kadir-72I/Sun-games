import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Coins, Gem, Gift, Sparkles, TrendingUp } from 'lucide-react';
import { getRecommended2dDpr } from '../../../engine/gpuPerf';
import { brawlAudio } from '../audio';
import { BRAWLERS, RARITY_META, scaleStatByLevel, STARR_DROP_META } from '../data';
import { getGlowSprite } from '../mapArt';
import {
  resolveStarrDropReward,
  rollNextStarrDropRarity,
  type StarrDropRewardResult,
} from '../save';
import type { BrawlSaveData, StarrDropRarity } from '../types';
import { BrawlerCanvasPortrait } from './BrawlerCanvasPortrait';

interface StarrDropModalProps {
  save: BrawlSaveData;
  onClaimed: (nextSave: BrawlSaveData) => void;
  onClose: () => void;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rot: number;
  vrot: number;
  ttl: number;
  maxTtl: number;
  kind: 'confetti' | 'spark' | 'ring';
}

const RARITY_BG_DARK: Record<StarrDropRarity, string> = {
  rare: '#072a1c',
  super_rare: '#08203f',
  epic: '#220b3f',
  mythic: '#3b091c',
  legendary: '#3b2404',
};

export const StarrDropModal: React.FC<StarrDropModalProps> = ({ save, onClaimed, onClose }) => {
  const [phase, setPhase] = useState<'tapping' | 'exploding' | 'revealed'>('tapping');
  const [tapsLeft, setTapsLeft] = useState(4);
  const [rarity, setRarity] = useState<StarrDropRarity>('rare');
  const [upgradedBanner, setUpgradedBanner] = useState<string | null>(null);
  const [flashOpacity, setFlashOpacity] = useState(0);
  const [reward, setReward] = useState<StarrDropRewardResult | null>(null);
  const [silhouetteDone, setSilhouetteDone] = useState(false);
  const [animatedCount, setAnimatedCount] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewSizeRef = useRef({ width: 800, height: 600 });
  const timeoutsRef = useRef<number[]>([]);
  const animStateRef = useRef({
    rarityColor: STARR_DROP_META.rare.color,
    rarityBg: RARITY_BG_DARK.rare,
    tapsDone: 0,
    phase: 'tapping' as 'tapping' | 'exploding' | 'revealed',
    starScale: 1,
    starSquash: 0,
    shake: 0,
    particles: [] as BurstParticle[],
  });

  const scheduleTimeout = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timeoutsRef.current = timeoutsRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timeoutsRef.current.push(id);
    return id;
  };

  useEffect(() => {
    return () => {
      for (const id of timeoutsRef.current) window.clearTimeout(id);
      timeoutsRef.current = [];
    };
  }, []);

  const meta = STARR_DROP_META[rarity];

  useEffect(() => {
    animStateRef.current.rarityColor = meta.color;
    animStateRef.current.rarityBg = RARITY_BG_DARK[rarity];
    animStateRef.current.tapsDone = 4 - tapsLeft;
    animStateRef.current.phase = phase;
  }, [meta.color, rarity, tapsLeft, phase]);

  // Count-up animation for Gold / Gems reward!
  useEffect(() => {
    if (phase !== 'revealed' || !reward) return;
    const target = reward.goldAmount ?? reward.gemsAmount ?? 0;
    if (target <= 0) return;
    let frame = 0;
    const start = performance.now();
    const dur = 680;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setAnimatedCount(Math.round(target * eased));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase, reward]);

  // Silhouette -> Reveal suspense for New Brawler!
  useEffect(() => {
    if (phase === 'revealed' && reward?.rewardKind === 'brawler') {
      setSilhouetteDone(false);
      let flashId = 0;
      const t = window.setTimeout(() => {
        setSilhouetteDone(true);
        setFlashOpacity(0.85);
        flashId = window.setTimeout(() => setFlashOpacity(0), 260);
        brawlAudio.playStarrReveal('legendary');
      }, 650);
      return () => {
        window.clearTimeout(t);
        if (flashId) window.clearTimeout(flashId);
      };
    }
    setSilhouetteDone(true);
  }, [phase, reward]);

  // 60 FPS Canvas: Sunburst Rays + 3D Starr Drop + Shockwaves + Confetti!
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let raf = 0;
    let lastTs = performance.now();
    let dpr = getRecommended2dDpr();

    const syncCanvasSize = (width: number, height: number) => {
      const vw = Math.max(320, width);
      const vh = Math.max(240, height);
      viewSizeRef.current.width = vw;
      viewSizeRef.current.height = vh;
      dpr = getRecommended2dDpr();
      const w = Math.max(320, Math.floor(vw * dpr));
      const h = Math.max(240, Math.floor(vh * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    const initialRect = canvas.getBoundingClientRect();
    syncCanvasSize(initialRect.width || window.innerWidth, initialRect.height || window.innerHeight);

    let ro: ResizeObserver | null = null;
    const onWinResize = () => {
      const r = canvas.getBoundingClientRect();
      syncCanvasSize(r.width || window.innerWidth, r.height || window.innerHeight);
    };
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver((entries) => {
        const cr = entries[0]?.contentRect;
        if (cr) syncCanvasSize(cr.width, cr.height);
      });
      ro.observe(canvas);
    } else {
      window.addEventListener('resize', onWinResize);
    }

    let cachedBgGrad: CanvasGradient | null = null;
    let cachedBgKey = '';

    const drawStarPath = (ctx: CanvasRenderingContext2D, cx: number, cy: number, outerR: number, innerR: number) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? outerR : innerR;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) {
        lastTs = now;
        return;
      }
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const t = now * 0.001;
      const st = animStateRef.current;

      const vw = viewSizeRef.current.width;
      const vh = viewSizeRef.current.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      const cx = vw * 0.5;
      const cy = st.phase === 'revealed' ? vh * 0.44 : vh * 0.48;

      // Shake decay
      st.shake = Math.max(0, st.shake - dt * 36);
      const sx = st.shake > 0.3 ? (Math.random() - 0.5) * st.shake : 0;
      const sy = st.shake > 0.3 ? (Math.random() - 0.5) * st.shake : 0;
      ctx.translate(sx, sy);

      // Rich radial rarity background (cached across frames until size/rarity/phase changes)
      const bgKey = `${Math.round(vw)}_${Math.round(vh)}_${Math.round(cy)}_${st.rarityColor}_${st.rarityBg}`;
      if (!cachedBgGrad || cachedBgKey !== bgKey) {
        const bgGrad = ctx.createRadialGradient(cx, cy, 30, cx, cy, Math.max(vw, vh) * 0.78);
        bgGrad.addColorStop(0, st.rarityColor);
        bgGrad.addColorStop(0.42, st.rarityBg);
        bgGrad.addColorStop(1, '#060a1a');
        cachedBgGrad = bgGrad;
        cachedBgKey = bgKey;
      }
      ctx.fillStyle = cachedBgGrad;
      ctx.fillRect(-30, -30, vw + 60, vh + 60);

      // Rotating Sunburst Rays!
      ctx.save();
      ctx.translate(cx, cy);
      const raySpeed = st.phase === 'exploding' ? 2.4 : 0.25 + st.tapsDone * 0.14;
      ctx.rotate(t * raySpeed);
      const rayCount = 16;
      const maxRayR = Math.hypot(vw, vh) * 0.75;
      for (let i = 0; i < rayCount; i++) {
        const a0 = (i / rayCount) * Math.PI * 2;
        const a1 = a0 + (Math.PI / rayCount) * 0.85;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, maxRayR, a0, a1);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.13)' : 'rgba(255,255,255,0.04)';
        ctx.fill();
      }
      ctx.restore();

      // Orbiting sparkles around center
      const orbCount = 12;
      for (let i = 0; i < orbCount; i++) {
        const ang = t * (0.7 + st.tapsDone * 0.25) + (i / orbCount) * Math.PI * 2;
        const dist = (st.phase === 'revealed' ? 195 : 135) + Math.sin(t * 3 + i) * 18;
        const px = cx + Math.cos(ang) * dist;
        const py = cy + Math.sin(ang) * dist * 0.82;
        const r = 3 + Math.sin(t * 6 + i * 2) * 2;
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.5 + Math.sin(t * 5 + i) * 0.4;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.5, r), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Draw bouncy 3D-shaded Starr Drop Star while tapping or exploding!
      if (st.phase !== 'revealed') {
        st.starSquash *= Math.pow(0.06, dt);
        const targetScale = st.phase === 'exploding' ? 1.52 : 1 + st.tapsDone * 0.06;
        st.starScale += (targetScale - st.starScale) * Math.min(1, dt * 10);

        const idleBob = Math.sin(t * 3.8) * 7;
        const idleTilt = Math.sin(t * 2.2) * 0.06;
        const scaleX = st.starScale * (1 + st.starSquash * 0.28);
        const scaleY = st.starScale * (1 - st.starSquash * 0.22);

        ctx.save();
        ctx.translate(cx, cy + idleBob);
        ctx.rotate(idleTilt + (st.phase === 'exploding' ? Math.sin(t * 55) * 0.16 : 0));
        ctx.scale(scaleX, scaleY);

        // Soft glowing aura halo (cached radial glow sprite + translucent outer star, zero shadowBlur!)
        const starGlow = getGlowSprite(st.rarityColor, 128);
        if (starGlow) {
          ctx.drawImage(starGlow, -155, -155, 310, 310);
        }
        ctx.save();
        ctx.globalAlpha = 0.32;
        drawStarPath(ctx, 0, 0, 108, 55);
        ctx.fillStyle = st.rarityColor;
        ctx.fill();
        ctx.restore();

        // Outer cartoon black outline + rarity fill
        drawStarPath(ctx, 0, 0, 96, 48);
        ctx.fillStyle = st.rarityColor;
        ctx.fill();
        ctx.lineWidth = 10;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#0f172a';
        ctx.stroke();

        // Inner bright highlight bevel
        drawStarPath(ctx, 0, -4, 72, 35);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fill();

        // Iconic Starr Drop Smiley Face!
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.ellipse(-20, -6, 8.5, 11, 0, 0, Math.PI * 2);
        ctx.ellipse(20, -6, 8.5, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        // Eye glints
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-22, -10, 3.2, 0, Math.PI * 2);
        ctx.arc(18, -10, 3.2, 0, Math.PI * 2);
        ctx.fill();
        // Smile
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 5.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 7, 17, 0.18 * Math.PI, 0.82 * Math.PI);
        ctx.stroke();

        ctx.restore();
      }

      // Update & Render Shockwaves, Sparks & Confetti!
      for (let i = st.particles.length - 1; i >= 0; i--) {
        const p = st.particles[i];
        p.ttl -= dt;
        if (p.ttl <= 0) {
          st.particles.splice(i, 1);
          continue;
        }
        const ratio = p.ttl / p.maxTtl;
        if (p.kind === 'ring') {
          p.size += dt * 460;
          ctx.save();
          ctx.globalAlpha = ratio * 0.9;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 8 * ratio;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.kind === 'confetti') {
            p.vy += 320 * dt; // gravity
            p.vx *= 0.985;
            p.rot += p.vrot * dt;
          } else {
            p.vx *= 0.94;
            p.vy *= 0.94;
          }
          ctx.save();
          ctx.globalAlpha = Math.min(1, ratio * 1.4);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          if (p.kind === 'confetti') {
            ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
          } else {
            ctx.beginPath();
            ctx.arc(0, 0, p.size * ratio, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      ctx.restore();
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', onWinResize);
    };
  }, []);

  const spawnTapBurst = (color: string, count: number, ring = true) => {
    const vw = viewSizeRef.current.width;
    const vh = viewSizeRef.current.height;
    const cx = vw * 0.5;
    const cy = vh * 0.48;
    const st = animStateRef.current;
    if (ring) {
      st.particles.push({
        x: cx,
        y: cy,
        vx: 0,
        vy: 0,
        size: 55,
        color,
        rot: 0,
        vrot: 0,
        ttl: 0.48,
        maxTtl: 0.48,
        kind: 'ring',
      });
    }
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 140 + Math.random() * 340;
      st.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 5 + Math.random() * 6,
        color: i % 3 === 0 ? '#ffffff' : color,
        rot: Math.random() * Math.PI,
        vrot: 0,
        ttl: 0.55 + Math.random() * 0.35,
        maxTtl: 0.9,
        kind: 'spark',
      });
    }
  };

  const spawnConfettiExplosion = (mainColor: string) => {
    const vw = viewSizeRef.current.width;
    const vh = viewSizeRef.current.height;
    const cx = vw * 0.5;
    const cy = vh * 0.46;
    const st = animStateRef.current;
    const palette = [mainColor, '#facc15', '#38bdf8', '#f472b6', '#4ade80', '#ffffff', '#fb923c'];

    st.particles.push(
      {
        x: cx,
        y: cy,
        vx: 0,
        vy: 0,
        size: 40,
        color: '#ffffff',
        rot: 0,
        vrot: 0,
        ttl: 0.55,
        maxTtl: 0.55,
        kind: 'ring',
      },
      {
        x: cx,
        y: cy,
        vx: 0,
        vy: 0,
        size: 20,
        color: mainColor,
        rot: 0,
        vrot: 0,
        ttl: 0.68,
        maxTtl: 0.68,
        kind: 'ring',
      },
    );

    for (let i = 0; i < 95; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 170 + Math.random() * 520;
      st.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 150,
        size: 6 + Math.random() * 6,
        color: palette[i % palette.length],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
        ttl: 1.5 + Math.random() * 1.1,
        maxTtl: 2.6,
        kind: 'confetti',
      });
    }
  };

  const handleTap = () => {
    if (phase !== 'tapping') return;
    const st = animStateRef.current;
    st.starSquash = 1.0;
    st.shake = 18;

    if (tapsLeft > 1) {
      const nextRarity = rollNextStarrDropRarity(rarity);
      const upgraded = nextRarity !== rarity;
      const nextColor = STARR_DROP_META[nextRarity].color;
      brawlAudio.playStarrTap(5 - tapsLeft, upgraded);
      setRarity(nextRarity);
      setTapsLeft((n) => n - 1);
      spawnTapBurst(nextColor, upgraded ? 36 : 18, true);

      if (upgraded) {
        st.shake = 30;
        setFlashOpacity(0.55);
        setUpgradedBanner(`${STARR_DROP_META[nextRarity].name}!`);
        scheduleTimeout(() => setFlashOpacity(0), 220);
        scheduleTimeout(() => setUpgradedBanner(null), 780);
      }
    } else {
      // Final 4th tap -> Dramatic charge & explode into reward!
      setPhase('exploding');
      setTapsLeft(0);
      st.shake = 36;
      brawlAudio.playStarrTap(5, true);
      spawnTapBurst('#ffffff', 40, true);

      const res = resolveStarrDropReward(save, rarity);
      onClaimed(res.save);

      scheduleTimeout(() => {
        setFlashOpacity(0.95);
        spawnConfettiExplosion(STARR_DROP_META[rarity].color);
        brawlAudio.playStarrReveal(rarity);
        setReward(res);
        setPhase('revealed');
        scheduleTimeout(() => setFlashOpacity(0), 340);
      }, 420);
    }
  };

  const handleOpenNext = () => {
    if (save.pendingStarrDrops <= 0) {
      onClose();
      return;
    }
    setPhase('tapping');
    setTapsLeft(4);
    setRarity('rare');
    setReward(null);
    setUpgradedBanner(null);
    setAnimatedCount(0);
    setSilhouetteDone(false);
    animStateRef.current.particles = [];
    animStateRef.current.starScale = 1;
    animStateRef.current.shake = 0;
  };

  const brawlerSpec = reward?.brawlerId ? BRAWLERS[reward.brawlerId] : null;
  const brawlerRarityMeta = brawlerSpec ? RARITY_META[brawlerSpec.rarity] : null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-between overflow-hidden select-none"
      onClick={phase === 'tapping' ? handleTap : undefined}
    >
      {/* 60 FPS Animated Canvas Layer */}
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />

      {/* Screen Flash Layer */}
      <div
        className="pointer-events-none absolute inset-0 bg-white transition-opacity duration-300"
        style={{ opacity: flashOpacity }}
      />

      {/* TOP RARITY HEADER */}
      <div className="relative z-10 mt-6 flex flex-col items-center text-center">
        <div className="rounded-full border border-white/15 bg-[#0f172a]/80 px-4 py-1 text-[11px] font-bold uppercase tracking-[0.26em] text-amber-200 backdrop-blur-md">
          ★ Yıldız Hediyesi ★
        </div>
        <h2
          className="mt-2 font-display text-4xl font-black tracking-wider transition-all duration-200 sm:text-5xl"
          style={{ color: meta.color, textShadow: `0 4px 24px ${meta.glow}` }}
        >
          {meta.name}
        </h2>
        {upgradedBanner && (
          <div className="mt-2 animate-bounce rounded-full border border-white/25 bg-white px-5 py-1 text-sm font-extrabold text-slate-950 shadow-xl">
            ⚡ Nadirlik Arttı: {upgradedBanner}
          </div>
        )}
      </div>

      {/* CENTER INTERACTIVE STAGE */}
      <div className="relative z-10 flex w-full max-w-md flex-1 flex-col items-center justify-center px-4">
        {phase !== 'revealed' ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleTap();
            }}
            aria-label="Yıldız Hediyesine Dokun"
            className="h-60 w-60 cursor-pointer rounded-full bg-transparent focus:outline-none"
          />
        ) : reward ? (
          <div
            className="w-full rounded-3xl border border-white/15 bg-gradient-to-b from-[#151F3D]/95 to-[#0D152B]/95 p-6 text-center text-white backdrop-blur-xl"
            style={{ boxShadow: `0 24px 60px rgba(0,0,0,0.65), 0 0 55px ${meta.glow}` }}
          >
            {/* Category Pill */}
            <div className="flex items-center justify-center gap-2">
              <span
                className="rounded-full px-3.5 py-0.5 text-xs font-extrabold uppercase tracking-wider text-slate-950"
                style={{ backgroundColor: meta.color }}
              >
                {reward.rewardKind === 'brawler'
                  ? 'Yeni Savaşçı Açıldı!'
                  : reward.rewardKind === 'level_up'
                    ? 'Güç Yükseltme!'
                    : reward.rewardKind === 'gems'
                      ? 'Elmas Ödülü!'
                      : 'Altın Ödülü!'}
              </span>
            </div>

            {/* REWARD VISUAL */}
            <div className="my-4 flex flex-col items-center">
              {reward.rewardKind === 'gold' && (
                <>
                  <div className="relative flex h-28 w-28 items-center justify-center rounded-full border border-yellow-200/60 bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 shadow-[0_0_45px_rgba(250,204,21,0.75)]">
                    <Coins className="h-14 w-14 text-slate-950" />
                    <Sparkles className="absolute -right-2 -top-2 h-7 w-7 animate-spin text-yellow-200" />
                  </div>
                  <div className="mt-3 font-display text-4xl font-black text-amber-300">
                    +{animatedCount} ALTIN
                  </div>
                  {reward.prevGold !== undefined && (
                    <div className="mt-1.5 flex items-center gap-2 rounded-full border border-white/10 bg-[#0B1228]/80 px-3.5 py-1 font-mono-num text-xs font-bold text-amber-200">
                      <span>{reward.prevGold}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-300">{reward.save.gold} Altın</span>
                    </div>
                  )}
                </>
              )}

              {reward.rewardKind === 'gems' && (
                <>
                  <div className="relative flex h-28 w-28 items-center justify-center rounded-full border border-emerald-200/60 bg-gradient-to-b from-emerald-300 via-teal-400 to-cyan-600 shadow-[0_0_45px_rgba(52,211,153,0.75)]">
                    <Gem className="h-14 w-14 text-slate-950" />
                    <Sparkles className="absolute -right-2 -top-2 h-7 w-7 animate-pulse text-emerald-100" />
                  </div>
                  <div className="mt-3 font-display text-4xl font-black text-emerald-300">
                    +{animatedCount} ELMAS
                  </div>
                  {reward.prevGems !== undefined && (
                    <div className="mt-1.5 flex items-center gap-2 rounded-full border border-white/10 bg-[#0B1228]/80 px-3.5 py-1 font-mono-num text-xs font-bold text-emerald-200">
                      <span>{reward.prevGems}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-amber-300" />
                      <span className="text-amber-300">{reward.save.gems} Elmas</span>
                    </div>
                  )}
                </>
              )}

              {reward.rewardKind === 'brawler' && brawlerSpec && brawlerRarityMeta && (
                <>
                  <div
                    className={`transition-all duration-300 ${
                      silhouetteDone ? 'scale-105 brightness-100' : 'scale-90 brightness-0'
                    }`}
                  >
                    <BrawlerCanvasPortrait brawlerId={brawlerSpec.id} size={205} mood="victory" />
                  </div>
                  {!silhouetteDone ? (
                    <div className="mt-2 animate-pulse font-display text-2xl font-black tracking-widest text-amber-300">
                      KİM ÇIKTI?!
                    </div>
                  ) : (
                    <>
                      <span
                        className="mt-1 rounded-full px-3 py-0.5 text-[11px] font-bold uppercase"
                        style={{
                          backgroundColor: brawlerRarityMeta.bg,
                          color: brawlerRarityMeta.color,
                        }}
                      >
                        {brawlerRarityMeta.name} • {brawlerSpec.role}
                      </span>
                      <div className="mt-1 font-display text-3xl font-black tracking-wider text-amber-300">
                        {brawlerSpec.name}
                      </div>
                      <div className="mt-0.5 text-xs font-medium text-sky-200">
                        {brawlerSpec.title}
                      </div>
                      <div className="mt-3 grid w-full grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-xl border border-white/10 bg-[#0B1228]/75 p-2.5">
                          <div className="font-bold text-amber-300">Süper</div>
                          <div className="truncate font-semibold text-white">
                            {brawlerSpec.superName}
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-[#0B1228]/75 p-2.5">
                          <div className="font-bold text-emerald-300">Aksesuar</div>
                          <div className="truncate font-semibold text-white">
                            {brawlerSpec.gadgetName}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}

              {reward.rewardKind === 'level_up' &&
                brawlerSpec &&
                reward.prevLevel &&
                reward.newLevel && (
                  <>
                    <BrawlerCanvasPortrait brawlerId={brawlerSpec.id} size={175} mood="victory" />
                    <div className="mt-1 flex items-center gap-2 rounded-full border border-fuchsia-400/40 bg-gradient-to-r from-fuchsia-600/80 to-purple-600/80 px-4 py-1 text-sm font-extrabold text-white">
                      <TrendingUp className="h-4 w-4 text-amber-300" />
                      <span>Güç Sv. {reward.prevLevel}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-amber-300" />
                      <span className="text-amber-300">Sv. {reward.newLevel}</span>
                    </div>
                    <div className="mt-2 font-display text-2xl font-black text-white">
                      {brawlerSpec.name}
                    </div>
                    <div className="mt-2.5 grid w-full grid-cols-2 gap-2 font-mono-num text-xs">
                      <div className="rounded-xl border border-white/10 bg-[#0B1228]/75 p-2.5">
                        <div className="text-[10px] font-bold text-slate-400">CAN</div>
                        <div className="font-bold text-emerald-300">
                          {scaleStatByLevel(brawlerSpec.baseHp, reward.prevLevel)} →{' '}
                          {scaleStatByLevel(brawlerSpec.baseHp, reward.newLevel)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-[#0B1228]/75 p-2.5">
                        <div className="text-[10px] font-bold text-slate-400">HASAR</div>
                        <div className="font-bold text-amber-300">
                          {scaleStatByLevel(brawlerSpec.baseDamage, reward.prevLevel)} →{' '}
                          {scaleStatByLevel(brawlerSpec.baseDamage, reward.newLevel)}
                        </div>
                      </div>
                    </div>
                  </>
                )}
            </div>

            {reward.rewardKind !== 'brawler' && (
              <p className="text-xs font-medium text-slate-300">{reward.subtitle}</p>
            )}

            {/* ACTION BUTTONS */}
            <div className="mt-5 flex flex-col gap-2">
              {save.pendingStarrDrops > 0 && (
                <button
                  type="button"
                  onClick={handleOpenNext}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-yellow-200/50 border-b-4 border-b-amber-700 bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-950 shadow-lg transition hover:brightness-110"
                >
                  <Gift className="h-4 w-4" />
                  Sonraki Yıldız Hediyesi ({save.pendingStarrDrops})
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-2xl border border-white/12 bg-sky-500 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-950 transition hover:bg-sky-400"
              >
                Harika! Devam Et
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* BOTTOM TAP PROGRESS DOTS */}
      <div className="relative z-10 mb-7 flex flex-col items-center">
        {phase !== 'revealed' && (
          <>
            <div className="flex items-center gap-3">
              {[1, 2, 3, 4].map((idx) => {
                const filled = idx <= 4 - tapsLeft;
                return (
                  <span
                    key={idx}
                    className={`h-3.5 w-3.5 rounded-full border border-white/25 transition-all ${
                      filled ? 'scale-125 bg-amber-300 shadow-[0_0_12px_#fde047]' : 'bg-white/20'
                    }`}
                  />
                );
              })}
            </div>
            <div className="mt-3 rounded-full border border-white/15 bg-[#0f172a]/80 px-5 py-1.5 text-xs font-bold text-white backdrop-blur-md">
              {phase === 'exploding'
                ? 'Açılıyor...'
                : `Dokun! (${tapsLeft} dokunuş kaldı)`}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
