import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Crown,
  Laptop,
  MessageSquare,
  Play,
  Settings,
  Sparkles,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { MpChatBox, MpInviteCard, MpPingBadge } from '../../../components/MpRoomTools';
import type { MpChatMessage } from '../../../engine/mpUtils';
import { amongAudio } from '../audio';
import { AMONG_COLORS, AMONG_HATS, AMONG_PETS, AMONG_SKINS, BOT_NAMES } from '../constants';
import { drawPet } from '../cosmeticsRenderer';
import { drawAstronaut } from '../renderer';
import type {
  AmongMatchSettings,
  AmongRoomState,
  AmongSaveData,
  BotDifficulty,
  BotTaskSpeed,
} from '../types';

interface DropshipLobbyProps {
  save: AmongSaveData;
  settings: AmongMatchSettings;
  mpRoom: AmongRoomState | null;
  mpPlayerId: string;
  mpIsSpectator: boolean;
  mpConnected: boolean;
  mpLocalHost: string;
  mpPingMs: number | null;
  mpChat: MpChatMessage[];
  onUpdateProfile: (patch: {
    playerName?: string;
    colorId?: string;
    hatId?: string;
    skinId?: string;
    petId?: string;
  }) => void;
  onUpdateSettings: (patch: Partial<AmongMatchSettings>) => void;
  onLaunchMatch: () => void;
  onKickPlayer: (targetId: string) => void;
  onSendChat: (text: string) => void;
  onSendEmote: (emote: string) => void;
  onExitDropship: () => void;
}

interface DropshipActor {
  id: string;
  name: string;
  colorId: string;
  hatId: string;
  skinId: string;
  petId: string;
  petX: number;
  petY: number;
  petFacing: 1 | -1;
  petPhase: number;
  isMe: boolean;
  isHuman: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  walkPhase: number;
  targetX: number;
  targetY: number;
  waitUntil: number;
  spawnedAt: number;
  seatX: number;
  seatY: number;
  beamSoundPlayed: boolean;
}

// Cabin walkable interior bounds (in logical Dropship coordinates: 920 x 560)
const CABIN = { x: 185, y: 120, w: 550, h: 325 };
const LAPTOP_POS = { x: 460, y: 158, interactR: 96 };

// Authentic Among Us Dropship bench seat positions along top/bottom passenger benches
const DROPSHIP_SEATS: { x: number; y: number; hopY: number }[] = [
  { x: 235, y: 148, hopY: 205 },
  { x: 270, y: 148, hopY: 205 },
  { x: 305, y: 148, hopY: 205 },
  { x: 615, y: 148, hopY: 205 },
  { x: 650, y: 148, hopY: 205 },
  { x: 685, y: 148, hopY: 205 },
  { x: 235, y: 405, hopY: 350 },
  { x: 285, y: 405, hopY: 350 },
  { x: 625, y: 405, hopY: 350 },
  { x: 675, y: 405, hopY: 350 },
];

export const DropshipLobby: React.FC<DropshipLobbyProps> = ({
  save,
  settings,
  mpRoom,
  mpPlayerId,
  mpIsSpectator,
  mpConnected,
  mpLocalHost,
  mpPingMs,
  mpChat,
  onUpdateProfile,
  onUpdateSettings,
  onLaunchMatch,
  onKickPlayer,
  onSendChat,
  onSendEmote,
  onExitDropship,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const actorsRef = useRef<DropshipActor[]>([]);
  const simTimeRef = useRef(0);
  const initialRosterDoneRef = useRef(false);
  const nearLaptopRef = useRef(false);
  const stepAccumRef = useRef(0);
  const [joinToast, setJoinToast] = useState<string | null>(null);

  // Calm sci-fi Dropship lobby music
  useEffect(() => {
    amongAudio.setMusicMode('lobby');
    return () => {
      amongAudio.setMusicMode('none');
    };
  }, []);

  const [nearLaptop, setNearLaptop] = useState(false);
  const [showLaptop, setShowLaptop] = useState(false);
  const [laptopTab, setLaptopTab] = useState<'style' | 'rules' | 'room'>('style');
  const [styleSubTab, setStyleSubTab] = useState<'color' | 'hat' | 'skin' | 'pet'>('color');
  const [showChatDrawer, setShowChatDrawer] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  const isHost = !mpRoom || mpRoom.hostId === mpPlayerId;
  const canEditRules = isHost;
  const activeSettings = mpRoom ? mpRoom.settings : settings;

  // Compute live dropship roster (humans + filler bots up to maxPlayers)
  const rosterSpec = useMemo(() => {
    const usedColors = new Set<string>();
    const list: {
      id: string;
      name: string;
      colorId: string;
      hatId: string;
      skinId: string;
      petId: string;
      isMe: boolean;
      isHuman: boolean;
    }[] = [];

    if (mpRoom) {
      for (const p of mpRoom.players) {
        usedColors.add(p.colorId);
        list.push({
          id: p.id,
          name: p.name,
          colorId: p.colorId,
          hatId: p.hatId,
          skinId: p.skinId || 'none',
          petId: p.petId || 'none',
          isMe: p.id === mpPlayerId,
          isHuman: true,
        });
      }
    } else {
      usedColors.add(save.colorId);
      list.push({
        id: 'local_player',
        name: save.playerName.trim() || 'Astronot',
        colorId: save.colorId,
        hatId: save.hatId,
        skinId: save.skinId || 'none',
        petId: save.petId || 'none',
        isMe: true,
        isHuman: true,
      });
    }

    let bIdx = 0;
    while (list.length < activeSettings.maxPlayers) {
      const col = AMONG_COLORS.find((c) => !usedColors.has(c.id)) ?? AMONG_COLORS[list.length % AMONG_COLORS.length];
      usedColors.add(col.id);
      list.push({
        id: `ds_bot_${bIdx}`,
        name: BOT_NAMES[bIdx % BOT_NAMES.length],
        colorId: col.id,
        hatId: AMONG_HATS[(bIdx * 3 + 1) % AMONG_HATS.length].id,
        skinId: bIdx % 2 === 0 ? AMONG_SKINS[(bIdx % (AMONG_SKINS.length - 1)) + 1].id : 'none',
        petId: bIdx % 3 === 0 ? AMONG_PETS[(bIdx % (AMONG_PETS.length - 1)) + 1].id : 'none',
        isMe: false,
        isHuman: false,
      });
      bIdx++;
    }
    return list;
  }, [
    mpRoom,
    mpPlayerId,
    save.playerName,
    save.colorId,
    save.hatId,
    save.skinId,
    save.petId,
    activeSettings.maxPlayers,
  ]);

  // Sync roster smoothly into walkable dropship actors — new arrivals beam into bench seats with authentic Among Us spawn animation!
  useEffect(() => {
    const prevMap = new Map(actorsRef.current.map((a) => [a.id, a]));
    const isInitial = !initialRosterDoneRef.current;
    initialRosterDoneRef.current = true;
    const nowSim = simTimeRef.current;
    let newlyArrivedName: string | null = null;

    actorsRef.current = rosterSpec.map((spec, idx) => {
      const existing = prevMap.get(spec.id);
      if (existing) {
        existing.name = spec.name;
        existing.colorId = spec.colorId;
        existing.hatId = spec.hatId;
        existing.skinId = spec.skinId;
        existing.petId = spec.petId;
        return existing;
      }
      if (!isInitial && !spec.isMe) {
        newlyArrivedName = spec.name;
      }
      const seat = DROPSHIP_SEATS[idx % DROPSHIP_SEATS.length];
      const spawnDelay = isInitial ? idx * 0.22 : 0.04;
      const landX = spec.isMe ? 460 : seat.x;
      const landY = spec.isMe ? 290 : seat.hopY;
      return {
        ...spec,
        x: seat.x,
        y: seat.y,
        petX: seat.x - 26,
        petY: seat.y + 8,
        petFacing: seat.x >= 460 ? -1 : 1,
        petPhase: 0,
        vx: 0,
        vy: 0,
        facing: seat.x >= 460 ? -1 : 1,
        walkPhase: 0,
        targetX: landX,
        targetY: landY,
        waitUntil: nowSim + spawnDelay + 1.8 + Math.random() * 1.8,
        spawnedAt: nowSim + spawnDelay,
        seatX: seat.x,
        seatY: seat.y,
        beamSoundPlayed: false,
      };
    });

    if (newlyArrivedName) {
      setJoinToast(`✨ ${newlyArrivedName} Dropship'e ışınlandı!`);
      const t = window.setTimeout(() => setJoinToast(null), 2600);
      return () => window.clearTimeout(t);
    }
  }, [rosterSpec]);

  // 10-Second Authentic START Countdown Timer!
  const onLaunchRef = useRef(onLaunchMatch);
  onLaunchRef.current = onLaunchMatch;

  useEffect(() => {
    if (countdown === null) return;
    amongAudio.playCountdownTick(countdown);
    if (countdown <= 0) {
      const t = window.setTimeout(() => {
        onLaunchRef.current();
      }, 280);
      return () => window.clearTimeout(t);
    }
    const iv = window.setTimeout(() => {
      setCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => window.clearTimeout(iv);
  }, [countdown]);

  // Keyboard Listeners for walking inside Dropship + [E] Laptop + [ESC] cancel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      keysRef.current.add(e.code);
      if (e.repeat) return;

      if (e.code === 'Escape') {
        if (showLaptop) {
          setShowLaptop(false);
        } else if (countdown !== null) {
          setCountdown(null);
        }
      } else if (e.code === 'KeyE' && !showLaptop && nearLaptopRef.current) {
        amongAudio.playClick();
        setShowLaptop(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keysRef.current.delete(e.code);
    const onBlur = () => keysRef.current.clear();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [showLaptop, countdown]);

  // Live preview canvas inside Laptop tablet
  useEffect(() => {
    if (!showLaptop || laptopTab !== 'style') return;
    let rafId = 0;
    const t0 = performance.now();
    const draw = () => {
      rafId = window.requestAnimationFrame(draw);
      const c = previewRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const t = (performance.now() - t0) / 1000;
      ctx.clearRect(0, 0, c.width, c.height);
      const grad = ctx.createRadialGradient(c.width / 2, c.height * 0.55, 8, c.width / 2, c.height * 0.55, 90);
      grad.addColorStop(0, '#0f293d');
      grad.addColorStop(1, '#050b14');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, c.width, c.height);
      const hasPet = Boolean(save.petId && save.petId !== 'none');
      ctx.save();
      ctx.translate(hasPet ? c.width * 0.42 : c.width / 2, c.height * 0.62);
      ctx.scale(2.25, 2.25);
      drawAstronaut(ctx, 0, 0, {
        colorId: save.colorId,
        hatId: save.hatId,
        skinId: save.skinId,
        name: save.playerName || 'Astronot',
        facing: 1,
        walkPhase: t * 6.5,
        moving: true,
        alive: true,
        simTime: t,
      });
      if (hasPet) {
        drawPet(ctx, 21, 9, {
          petId: save.petId,
          ownerColorId: save.colorId,
          facing: 1,
          moving: true,
          simTime: t,
          walkPhase: t * 6.5,
          scale: 0.9,
        });
      }
      ctx.restore();
    };
    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [showLaptop, laptopTab, save.colorId, save.hatId, save.skinId, save.petId, save.playerName]);

  // Main 60 FPS Walkable Dropship Cabin Simulation & Canvas Renderer
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const t0 = last;
    const stars = Array.from({ length: 120 }, (_, i) => ({
      x: (i * 173) % 920,
      y: (i * 101) % 560,
      sp: 95 + (i % 5) * 45,
      r: 0.9 + (i % 3) * 0.6,
    }));

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const simTime = (now - t0) / 1000;
      simTimeRef.current = simTime;

      // Update actors inside cabin (including authentic seat beam-in + seat hop-out!)
      const keys = keysRef.current;
      const launching = countdown !== null;

      for (const a of actorsRef.current) {
        const spawnElapsed = simTime - a.spawnedAt;
        if (spawnElapsed >= 0 && !a.beamSoundPlayed) {
          a.beamSoundPlayed = true;
          amongAudio.playDropshipBeam();
        }
        if (spawnElapsed < 1.3) {
          a.vx = 0;
          a.vy = 0;
          if (spawnElapsed >= 0.85) {
            const hopT = Math.min(1, (spawnElapsed - 0.85) / 0.45);
            const destX = a.isMe ? 460 : a.seatX;
            const destY = a.seatY < 280 ? a.seatY + 56 : a.seatY - 56;
            a.x = a.seatX + (destX - a.seatX) * hopT;
            a.y = a.seatY + (destY - a.seatY) * hopT;
          } else {
            a.x = a.seatX;
            a.y = a.seatY;
          }
          continue;
        }
        if (a.isMe && !mpIsSpectator) {
          let vx = 0;
          let vy = 0;
          if (!showLaptop) {
            if (keys.has('KeyW') || keys.has('ArrowUp')) vy -= 1;
            if (keys.has('KeyS') || keys.has('ArrowDown')) vy += 1;
            if (keys.has('KeyA') || keys.has('ArrowLeft')) vx -= 1;
            if (keys.has('KeyD') || keys.has('ArrowRight')) vx += 1;
          }
          const mag = Math.hypot(vx, vy);
          if (mag > 0.01) {
            a.vx = vx / mag;
            a.vy = vy / mag;
          } else {
            a.vx = 0;
            a.vy = 0;
          }
        } else {
          // Friendly strolling idle bots & crew waiting inside the dropship
          if (simTime >= a.waitUntil) {
            const dx = a.targetX - a.x;
            const dy = a.targetY - a.y;
            const d = Math.hypot(dx, dy);
            if (d < 14) {
              a.vx = 0;
              a.vy = 0;
              a.waitUntil = simTime + 1.4 + Math.random() * 2.8;
              a.targetX = CABIN.x + 52 + Math.random() * (CABIN.w - 104);
              a.targetY = CABIN.y + 88 + Math.random() * (CABIN.h - 130);
            } else {
              a.vx = dx / d;
              a.vy = dy / d;
            }
          } else {
            a.vx = 0;
            a.vy = 0;
          }
        }

        const speed = a.isMe ? 195 : 105;
        if (Math.hypot(a.vx, a.vy) > 0.05) {
          const nx = a.x + a.vx * speed * dt;
          const ny = a.y + a.vy * speed * dt;
          // Keep inside metallic cabin walls & clear of laptop crate top
          const clampedX = Math.max(CABIN.x + 34, Math.min(CABIN.x + CABIN.w - 34, nx));
          const clampedY = Math.max(CABIN.y + 56, Math.min(CABIN.y + CABIN.h - 32, ny));
          const hitCrate =
            Math.abs(clampedX - LAPTOP_POS.x) < 42 && Math.abs(clampedY - LAPTOP_POS.y) < 28;
          if (!hitCrate) {
            a.x = clampedX;
            a.y = clampedY;
          }
          if (Math.abs(a.vx) > 0.1) a.facing = a.vx > 0 ? 1 : -1;
          a.walkPhase += dt * (a.isMe ? 13 : 9);
          // Smoothly trail actor's pet inside Dropship cabin
        if (a.petId && a.petId !== 'none') {
          const ptx = a.x - a.facing * 28;
          const pty = a.y + 8;
          const pdx = ptx - a.petX;
          const pdy = pty - a.petY;
          const pd = Math.hypot(pdx, pdy);
          if (pd > 160) {
            a.petX = ptx;
            a.petY = pty;
          } else if (pd > 5) {
            const pstep = Math.min(pd, Math.max(90, pd * 4.5) * dt);
            a.petX += (pdx / pd) * pstep;
            a.petY += (pdy / pd) * pstep;
            if (Math.abs(pdx) > 1) a.petFacing = pdx > 0 ? 1 : -1;
            a.petPhase += dt * 10;
          } else {
            a.petFacing = a.facing;
          }
        }

        if (a.isMe) {
            stepAccumRef.current += dt;
            if (stepAccumRef.current >= 0.27) {
              stepAccumRef.current = 0;
              amongAudio.playStep('metal', 0.65);
            }
          }
        } else if (a.isMe) {
          stepAccumRef.current = 0.2;
        }

        // Smoothly trail actor's pet inside Dropship cabin
        if (a.petId && a.petId !== 'none') {
          const ptx = a.x - a.facing * 28;
          const pty = a.y + 8;
          const pdx = ptx - a.petX;
          const pdy = pty - a.petY;
          const pd = Math.hypot(pdx, pdy);
          if (pd > 160) {
            a.petX = ptx;
            a.petY = pty;
          } else if (pd > 5) {
            const pstep = Math.min(pd, Math.max(90, pd * 4.5) * dt);
            a.petX += (pdx / pd) * pstep;
            a.petY += (pdy / pd) * pstep;
            if (Math.abs(pdx) > 1) a.petFacing = pdx > 0 ? 1 : -1;
            a.petPhase += dt * 10;
          } else {
            a.petFacing = a.facing;
          }
        }

        if (a.isMe) {
          const near = Math.hypot(a.x - LAPTOP_POS.x, a.y - LAPTOP_POS.y) <= LAPTOP_POS.interactR;
          if (near !== nearLaptopRef.current) {
            nearLaptopRef.current = near;
            setNearLaptop(near);
          }
        }
      }

      // Render Dropship Canvas
      const c = canvasRef.current;
      if (!c) return;
      const rect = c.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.floor(rect.width * dpr));
      const ch = Math.max(1, Math.floor(rect.height * dpr));
      if (c.width !== cw || c.height !== ch) {
        c.width = cw;
        c.height = ch;
      }
      const ctx = c.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = rect.width;
      const h = rect.height;

      // Space void flying past dropship (faster during countdown!)
      ctx.fillStyle = '#02050c';
      ctx.fillRect(0, 0, w, h);

      const scale = Math.min(w / 920, h / 560) * 0.96;
      const shakeAmp = launching ? 2.8 : 0.7;
      const shakeX = Math.sin(simTime * 34) * shakeAmp;
      const shakeY = Math.cos(simTime * 29) * shakeAmp;

      ctx.save();
      ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
      ctx.scale(scale, scale);
      ctx.translate(-460, -280);

      // Flying stars rushing leftward behind the dropship
      const starBoost = launching ? 3.2 : 1;
      for (const s of stars) {
        const sx = ((s.x - simTime * s.sp * starBoost) % 920 + 920) % 920;
        ctx.fillStyle = launching ? '#bae6fd' : 'rgba(226, 232, 240, 0.72)';
        ctx.fillRect(sx, s.y, launching ? 12 : s.r * 2, s.r);
      }

      // Left Rear Twin Thruster Plasma Plumes!
      for (const ty of [185, 375]) {
        const plumeLen = (launching ? 165 : 92) + Math.sin(simTime * 26 + ty) * 18;
        const grad = ctx.createLinearGradient(152, ty, 152 - plumeLen, ty);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.95)');
        grad.addColorStop(0.45, 'rgba(14, 165, 233, 0.55)');
        grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(155, ty - 24);
        ctx.lineTo(155 - plumeLen, ty);
        ctx.lineTo(155, ty + 24);
        ctx.closePath();
        ctx.fill();

        // Engine thruster nozzle housing
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#090d14';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(148, ty - 30, 34, 60, 8);
        ctx.fill();
        ctx.stroke();
      }

      // Dropship Outer Metallic Hull Silhouette
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0b111c';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(175, 92);
      ctx.lineTo(710, 92);
      ctx.lineTo(785, 168);
      ctx.lineTo(785, 392);
      ctx.lineTo(710, 468);
      ctx.lineTo(175, 468);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cabin Interior Steel Deck Floor
      ctx.fillStyle = '#18212f';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(CABIN.x, CABIN.y, CABIN.w, CABIN.h, 14);
      ctx.fill();
      ctx.stroke();

      // Metallic deck plate grid + subtle hazard yellow-black floor border near rear door
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1.5;
      for (let gx = CABIN.x + 46; gx < CABIN.x + CABIN.w; gx += 46) {
        ctx.beginPath();
        ctx.moveTo(gx, CABIN.y);
        ctx.lineTo(gx, CABIN.y + CABIN.h);
        ctx.stroke();
      }
      for (let gy = CABIN.y + 46; gy < CABIN.y + CABIN.h; gy += 46) {
        ctx.beginPath();
        ctx.moveTo(CABIN.x, gy);
        ctx.lineTo(CABIN.x + CABIN.w, gy);
        ctx.stroke();
      }

      // Dropship Floor Watermark
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.font = '900 22px Space Grotesk, Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SUN-01 DROPSHIP • BEKLEME KABİNİ', 460, 294);

      // Top & Bottom Side Passenger Bench Seats
      for (const by of [CABIN.y + 8, CABIN.y + CABIN.h - 28]) {
        for (const bx of [215, 595]) {
          ctx.fillStyle = '#293548';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.roundRect(bx, by, 108, 20, 5);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Cargo Crates in corners
      for (const [cx, cy] of [
        [205, 250],
        [678, 210],
        [678, 330],
      ]) {
        ctx.fillStyle = '#3f4c5e';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(cx, cy, 42, 42, 5);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cx + 6, cy + 6, 30, 30);
      }

      // === CENTRAL CUSTOMIZE & SETTINGS LAPTOP CRATE ===
      const nearPulse = nearLaptopRef.current ? 0.65 + 0.35 * Math.sin(simTime * 7) : 0.25;
      ctx.save();
      ctx.translate(LAPTOP_POS.x, LAPTOP_POS.y);
      if (nearLaptopRef.current) {
        ctx.strokeStyle = `rgba(250, 204, 21, ${nearPulse})`;
        ctx.fillStyle = `rgba(250, 204, 21, ${0.14 * nearPulse})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 52, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // Steel table crate
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.roundRect(-36, -24, 72, 46, 6);
      ctx.fill();
      ctx.stroke();
      // Open glowing blue/emerald Laptop screen + keyboard!
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(-20, -20, 40, 22, 3);
      ctx.fill();
      ctx.fillStyle = nearLaptopRef.current ? '#fde047' : '#38bdf8';
      ctx.fillRect(-16, -17, 32, 16);
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(-22, 3, 44, 14, 3);
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '800 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('ÖZELLEŞTİR [E]', 0, 36);
      ctx.restore();

      // Draw all crewmates & bots sorted by Y (with authentic Among Us Dropship teleportation beam-in & hop!)
      const sorted = [...actorsRef.current].sort((a, b) => a.y - b.y);
      for (const a of sorted) {
        const spawnElapsed = simTime - a.spawnedAt;
        if (spawnElapsed < 0) continue;

        const isBeaming = spawnElapsed < 0.88;
        const isHopping = spawnElapsed >= 0.85 && spawnElapsed < 1.3;
        const hopLift = isHopping
          ? -Math.sin(((spawnElapsed - 0.85) / 0.45) * Math.PI) * 24
          : 0;

        // Vertical glowing white-cyan teleportation beam onto passenger seat!
        if (spawnElapsed < 1.05) {
          const beamAlpha =
            spawnElapsed < 0.72
              ? Math.min(1, spawnElapsed / 0.16)
              : Math.max(0, 1 - (spawnElapsed - 0.72) / 0.33);
          const beamWidth = 34 * (spawnElapsed < 0.72 ? 1 : 1 - (spawnElapsed - 0.72) * 2.4);

          ctx.save();
          ctx.strokeStyle = `rgba(125, 211, 252, ${(beamAlpha * 0.9).toFixed(2)})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(a.seatX, a.seatY + 14, 24 + (1 - beamAlpha) * 14, 9, 0, 0, Math.PI * 2);
          ctx.stroke();

          if (beamWidth > 2) {
            const beamGrad = ctx.createLinearGradient(a.seatX, a.seatY - 190, a.seatX, a.seatY + 20);
            beamGrad.addColorStop(0, 'rgba(186, 230, 253, 0)');
            beamGrad.addColorStop(0.5, `rgba(186, 230, 253, ${(beamAlpha * 0.55).toFixed(2)})`);
            beamGrad.addColorStop(1, `rgba(255, 255, 255, ${(beamAlpha * 0.92).toFixed(2)})`);
            ctx.fillStyle = beamGrad;
            ctx.fillRect(a.seatX - beamWidth / 2, a.seatY - 185, beamWidth, 200);

            ctx.fillStyle = `rgba(255, 255, 255, ${(beamAlpha * 0.95).toFixed(2)})`;
            for (let p = 0; p < 6; p++) {
              const py = a.seatY + 10 - ((spawnElapsed * 140 + p * 26) % 130);
              const px = a.seatX + Math.sin(p * 2.1 + spawnElapsed * 10) * (beamWidth * 0.35);
              ctx.beginPath();
              ctx.arc(px, py, 2.1, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }

        // Solidifying astronaut (glowing white silhouette -> fills in real suit color + hat + skin + pet!)
        ctx.save();
        if (isBeaming) {
          ctx.globalAlpha = Math.min(1, spawnElapsed / 0.55);
        }
        drawAstronaut(ctx, a.x, a.y + hopLift, {
          colorId: spawnElapsed < 0.42 ? 'white' : a.colorId,
          hatId: spawnElapsed < 0.52 ? 'none' : a.hatId,
          skinId: spawnElapsed < 0.52 ? 'none' : a.skinId,
          name: a.isMe ? `${a.name} (Sen)` : a.name,
          facing: a.facing,
          walkPhase: a.walkPhase,
          moving: Math.hypot(a.vx, a.vy) > 0.05,
          alive: true,
          nameColor: a.isMe ? '#34d399' : '#f8fafc',
          simTime,
        });
        if (!isBeaming && a.petId && a.petId !== 'none') {
          drawPet(ctx, a.petX, a.petY, {
            petId: a.petId,
            ownerColorId: a.colorId,
            facing: a.petFacing,
            moving: Math.hypot(a.x - a.facing * 28 - a.petX, a.y + 8 - a.petY) > 6,
            simTime,
            walkPhase: a.petPhase,
          });
        }
        ctx.restore();
      }

      // Soft warm/blue cabin light glow
      const glow = ctx.createRadialGradient(460, 270, 40, 460, 270, 310);
      glow.addColorStop(0, launching ? 'rgba(56, 189, 248, 0.14)' : 'rgba(148, 163, 184, 0.06)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(CABIN.x, CABIN.y, CABIN.w, CABIN.h);

      ctx.restore();
      ctx.restore();
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [showLaptop, countdown, mpIsSpectator]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#02050c] text-white select-none">
      {/* Live Walkable Dropship Cabin Canvas */}
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* === PLAYER JOINED DROPSHIP TOAST === */}
      {joinToast && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-30 -translate-x-1/2 rounded-full border border-sky-400/60 bg-[#04111f]/90 px-4 py-1.5 font-mono text-xs font-black text-sky-200 shadow-[0_0_25px_rgba(56,189,248,0.4)] animate-bounce">
          {joinToast}
        </div>
      )}

      {/* === TOP HUD BAR === */}
      <div className="pointer-events-none absolute inset-x-4 top-4 z-20 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExitDropship}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/80 px-3.5 py-2 text-xs font-bold text-slate-200 backdrop-blur-md hover:border-rose-400 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {mpRoom ? 'Odadan Ayrıl' : 'Ana Menü'}
          </button>

          <div className="flex items-center gap-2.5 rounded-xl border border-sky-400/35 bg-slate-950/80 px-3.5 py-2 backdrop-blur-md">
            <Users className="h-4 w-4 text-sky-400" />
            <span className="font-mono text-xs font-black text-white">
              {mpRoom
                ? `${mpRoom.players.length} İnsan + ${Math.max(0, activeSettings.maxPlayers - mpRoom.players.length)} Bot`
                : `${activeSettings.maxPlayers}/${activeSettings.maxPlayers} Mürettebat`}
            </span>
            <span className="text-slate-600">|</span>
            <span className="font-mono text-xs font-bold text-rose-400">
              {activeSettings.impostorCount} Sahtekâr
            </span>
            <span className="text-slate-600">|</span>
            <span className="font-mono text-xs font-bold text-emerald-300">
              {activeSettings.tasksPerPlayer} Görev
            </span>
          </div>

          {mpRoom && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/45 bg-emerald-950/65 px-3.5 py-2 font-mono text-xs font-black text-emerald-300 backdrop-blur-md">
              ODA: <span className="tracking-[0.2em] text-white">{mpRoom.code}</span>
            </div>
          )}
        </div>

        {/* Right Rules Summary & MP Chat */}
        <div className="pointer-events-auto flex items-center gap-2">
          {mpRoom && <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />}
          {mpRoom && (
            <button
              type="button"
              onClick={() => setShowChatDrawer((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-slate-950/80 px-3 py-2 text-xs font-bold text-sky-200 backdrop-blur-md hover:border-sky-300 cursor-pointer"
            >
              <MessageSquare className="h-4 w-4" /> Sohbet ({mpChat.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              amongAudio.playClick();
              setLaptopTab('rules');
              setShowLaptop(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-slate-950/80 px-3 py-2 text-xs font-bold text-amber-200 backdrop-blur-md hover:border-amber-300 cursor-pointer"
          >
            <Settings className="h-4 w-4" /> Kurallar
          </button>
        </div>
      </div>

      {/* === 10-SECOND AUTHENTIC START COUNTDOWN BANNER === */}
      {countdown !== null && (
        <div className="pointer-events-none fixed inset-x-0 top-20 z-30 flex flex-col items-center px-4">
          <div className="pointer-events-auto flex flex-col items-center rounded-2xl border-2 border-sky-400/80 bg-slate-950/90 px-8 py-4 text-center shadow-[0_0_50px_rgba(56,189,248,0.45)] backdrop-blur-md">
            <div className="font-mono text-[11px] font-bold uppercase tracking-[0.28em] text-sky-300">
              MOTORLAR ATEŞLENİYOR • MAÇ BAŞLIYOR
            </div>
            <div className="mt-1 font-display text-6xl font-black text-white drop-shadow-[0_0_20px_rgba(56,189,248,0.85)]">
              {countdown}
            </div>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCountdown(null)}
                className="rounded-lg border border-rose-500/60 bg-rose-950/70 px-3.5 py-1.5 text-xs font-black text-rose-200 hover:bg-rose-900 cursor-pointer"
              >
                İPTAL [ESC]
              </button>
              <button
                type="button"
                onClick={() => setCountdown(0)}
                className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-black text-[#03120a] hover:bg-emerald-400 cursor-pointer"
              >
                HEMEN BAŞLAT ⏭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === BOTTOM BAR: MOVEMENT HINT + CENTER START BUTTON + RIGHT LAPTOP BUTTON === */}
      <div className="pointer-events-none absolute inset-x-4 bottom-5 z-20 flex flex-wrap items-end justify-between gap-3">
        <div className="rounded-xl border border-white/10 bg-slate-950/75 px-3.5 py-2 font-mono text-[11px] text-slate-300 backdrop-blur-md">
          <strong className="text-sky-300">WASD</strong>: Kabinde Gezin •{' '}
          <strong className="text-amber-300">Laptop [E]</strong>: Renk, Şapka &amp; Kurallar
        </div>

        {/* Center Iconic START Button */}
        <div className="pointer-events-auto">
          {isHost ? (
            <button
              type="button"
              disabled={countdown !== null}
              onClick={() => {
                setShowLaptop(false);
                setCountdown(10);
              }}
              className="flex items-center gap-2.5 rounded-full border-2 border-emerald-300 bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500 px-10 py-3.5 font-display text-lg font-black tracking-[0.16em] text-[#03140c] shadow-[0_0_36px_rgba(16,185,129,0.55)] transition hover:scale-105 hover:brightness-110 disabled:opacity-45 cursor-pointer"
            >
              <Play className="h-5 w-5 fill-current" />
              {countdown !== null ? `BAŞLIYOR (${countdown}s)` : 'START'}
            </button>
          ) : (
            <div className="rounded-full border border-sky-400/40 bg-slate-950/85 px-6 py-3 text-xs font-bold text-sky-300 animate-pulse">
              Oda kurucusunun START vermesi bekleniyor...
            </div>
          )}
        </div>

        {/* Bottom-Right Laptop Customize Button */}
        <div className="pointer-events-auto">
          <button
            type="button"
            onClick={() => {
              amongAudio.playClick();
              setLaptopTab('style');
              setShowLaptop(true);
            }}
            className={`flex h-16 w-28 flex-col items-center justify-center rounded-2xl border-2 text-[11px] font-black backdrop-blur-md transition cursor-pointer ${
              nearLaptop
                ? 'border-amber-300 bg-amber-500/25 text-amber-100 shadow-[0_0_25px_rgba(250,204,21,0.45)] scale-105'
                : 'border-sky-400/50 bg-slate-950/80 text-sky-200 hover:border-sky-300'
            }`}
          >
            <Laptop className="h-5 w-5 mb-0.5" />
            ÖZELLEŞTİR [E]
          </button>
        </div>
      </div>

      {/* MP Floating Chat Drawer */}
      {mpRoom && showChatDrawer && (
        <div className="fixed right-4 top-20 z-30 w-80 rounded-2xl border border-sky-400/40 bg-slate-950/92 p-3 shadow-2xl backdrop-blur-md">
          <MpChatBox
            messages={mpChat}
            onSend={onSendChat}
            onEmote={onSendEmote}
            quickEmotes={['Hazırım! 👍', 'START! 🚀', 'Şüpheli 👀', 'GG! 🔥']}
            compact
            title="Dropship Sohbeti"
          />
        </div>
      )}

      {/* === DROPSHIP LAPTOP TABLET (CUSTOMIZE + MATCH RULES + MP ROOM) === */}
      {showLaptop && (
        <div
          onClick={() => setShowLaptop(false)}
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border-2 border-sky-400/55 bg-[#07111d]/95 text-white shadow-[0_0_50px_rgba(56,189,248,0.25)]"
          >
            {/* Tablet Header + Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-900/60 bg-[#050c15] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Laptop className="h-5 w-5 text-sky-400" />
                <span className="font-display text-sm sm:text-base font-black tracking-wide">
                  DROPSHIP TERMİNALİ
                </span>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setLaptopTab('style')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                    laptopTab === 'style' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" /> Görünüm
                </button>
                <button
                  type="button"
                  onClick={() => setLaptopTab('rules')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                    laptopTab === 'rules' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Settings className="h-3.5 w-3.5" /> Maç Kuralları
                </button>
                {mpRoom && (
                  <button
                    type="button"
                    onClick={() => setLaptopTab('room')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                      laptopTab === 'room' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" /> Oda &amp; Davet
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowLaptop(false)}
                className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tablet Body */}
            <div className="overflow-y-auto p-5">
              {laptopTab === 'style' && (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
                  {/* Live Animated Astronaut Preview */}
                  <div className="flex flex-col items-center gap-3 md:col-span-5">
                    <canvas
                      ref={previewRef}
                      width={210}
                      height={210}
                      className="rounded-2xl border-2 border-sky-500/40 shadow-inner"
                    />
                    <div className="w-full">
                      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-sky-300">
                        Astronot Adın
                      </label>
                      <input
                        type="text"
                        maxLength={14}
                        value={save.playerName}
                        onChange={(e) => onUpdateProfile({ playerName: e.target.value })}
                        className="w-full rounded-xl border border-sky-500/35 bg-slate-950 px-3 py-2 text-center text-sm font-black text-white focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* 4 Cosmetic Sub-Tabs: Color (12), Hat (12), Skin (8), Pet (7) */}
                  <div className="space-y-3 md:col-span-7">
                    <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1 text-[11px] font-black">
                      {(
                        [
                          { id: 'color', label: '🎨 Renk' },
                          { id: 'hat', label: '🎩 Şapka' },
                          { id: 'skin', label: '👕 Kostüm' },
                          { id: 'pet', label: '🐾 Evcil' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            amongAudio.playClick();
                            setStyleSubTab(tab.id);
                          }}
                          className={`rounded-lg py-1.5 transition cursor-pointer ${
                            styleSubTab === tab.id
                              ? 'bg-sky-400 text-slate-950 shadow'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {styleSubTab === 'color' && (
                      <div>
                        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                          Uzay Giysisi Rengi (12)
                        </div>
                        <div className="grid grid-cols-6 gap-2">
                          {AMONG_COLORS.map((c) => {
                            const taken = Boolean(
                              mpRoom?.players.some((p) => p.id !== mpPlayerId && p.colorId === c.id),
                            );
                            const active = save.colorId === c.id;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                disabled={taken}
                                title={taken ? `${c.name} (Dolu)` : c.name}
                                onClick={() => {
                                  amongAudio.playClick();
                                  onUpdateProfile({ colorId: c.id });
                                }}
                                className={`h-11 rounded-xl border-2 transition cursor-pointer ${
                                  active
                                    ? 'scale-105 border-white shadow-[0_0_16px_rgba(255,255,255,0.6)]'
                                    : taken
                                      ? 'opacity-25 border-transparent cursor-not-allowed'
                                      : 'border-black/50 hover:border-white/75'
                                }`}
                                style={{ backgroundColor: c.body }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {styleSubTab === 'hat' && (
                      <div>
                        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                          Şapka &amp; Aksesuar (12)
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {AMONG_HATS.map((h) => (
                            <button
                              key={h.id}
                              type="button"
                              onClick={() => {
                                amongAudio.playClick();
                                onUpdateProfile({ hatId: h.id });
                              }}
                              className={`rounded-lg px-2.5 py-2 text-[11px] font-bold transition cursor-pointer ${
                                save.hatId === h.id
                                  ? 'bg-sky-400 text-slate-950 shadow-[0_0_14px_rgba(56,189,248,0.45)]'
                                  : 'border border-slate-800 bg-slate-950/75 text-slate-300 hover:border-sky-400/50 hover:text-white'
                              }`}
                            >
                              {h.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {styleSubTab === 'skin' && (
                      <div>
                        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                          Tam Gövde Kostümü (8)
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {AMONG_SKINS.map((sk) => (
                            <button
                              key={sk.id}
                              type="button"
                              onClick={() => {
                                amongAudio.playClick();
                                onUpdateProfile({ skinId: sk.id });
                              }}
                              className={`rounded-xl px-3 py-2 text-left transition cursor-pointer ${
                                (save.skinId || 'none') === sk.id
                                  ? 'border-2 border-emerald-300 bg-emerald-500/20 text-white shadow-[0_0_14px_rgba(16,185,129,0.3)]'
                                  : 'border border-slate-800 bg-slate-950/75 text-slate-300 hover:border-sky-400/50 hover:text-white'
                              }`}
                            >
                              <div className="text-xs font-black">{sk.name}</div>
                              <div className="text-[10px] opacity-75">{sk.desc}</div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {styleSubTab === 'pet' && (
                      <div>
                        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                          Takip Eden Evcil Hayvan (6 + Yok)
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {AMONG_PETS.map((pt) => (
                            <button
                              key={pt.id}
                              type="button"
                              onClick={() => {
                                amongAudio.playClick();
                                onUpdateProfile({ petId: pt.id });
                              }}
                              className={`rounded-xl px-3 py-2 text-left transition cursor-pointer ${
                                (save.petId || 'none') === pt.id
                                  ? 'border-2 border-amber-300 bg-amber-500/20 text-white shadow-[0_0_14px_rgba(250,204,21,0.3)]'
                                  : 'border border-slate-800 bg-slate-950/75 text-slate-300 hover:border-sky-400/50 hover:text-white'
                              }`}
                            >
                              <div className="text-xs font-black">{pt.name}</div>
                              <div className="text-[10px] opacity-75">{pt.desc}</div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {laptopTab === 'rules' && (
                <div className="space-y-4 text-xs">
                  {!canEditRules && (
                    <div className="rounded-lg border border-amber-400/40 bg-amber-950/30 px-3 py-2 text-amber-200">
                      Kuralları yalnızca oda kurucusu değiştirebilir.
                    </div>
                  )}

                  {/* Row 1: Players, Impostors, Tasks Per Player */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                      <div className="flex justify-between text-[11px] text-slate-300">
                        <span>Toplam Oyuncu</span>
                        <strong className="font-mono text-sky-300">{activeSettings.maxPlayers}</strong>
                      </div>
                      <input
                        type="range"
                        min={4}
                        max={10}
                        disabled={!canEditRules}
                        value={activeSettings.maxPlayers}
                        onChange={(e) => {
                          const mp = Number(e.target.value);
                          onUpdateSettings({
                            maxPlayers: mp,
                            ...(mp < 6 && activeSettings.impostorCount > 1 ? { impostorCount: 1 } : {}),
                          });
                        }}
                        className="mt-2 w-full accent-sky-400"
                      />
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                      <div className="mb-2 text-[11px] text-slate-300">Sahtekâr Sayısı</div>
                      <div className="flex gap-2">
                        {([1, 2] as const).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            disabled={!canEditRules || (cnt === 2 && activeSettings.maxPlayers < 6)}
                            onClick={() => onUpdateSettings({ impostorCount: cnt })}
                            className={`flex-1 rounded-lg py-1.5 font-mono font-black transition cursor-pointer disabled:opacity-35 ${
                              activeSettings.impostorCount === cnt
                                ? 'bg-rose-500 text-white'
                                : 'bg-slate-900 text-slate-400 hover:text-white'
                            }`}
                          >
                            {cnt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3">
                      <div className="flex justify-between text-[11px] text-emerald-200">
                        <span>Kişi Başı Görev</span>
                        <strong className="font-mono text-emerald-300">{activeSettings.tasksPerPlayer}</strong>
                      </div>
                      <input
                        type="range"
                        min={4}
                        max={10}
                        disabled={!canEditRules}
                        value={activeSettings.tasksPerPlayer}
                        onChange={(e) => onUpdateSettings({ tasksPerPlayer: Number(e.target.value) })}
                        className="mt-2 w-full accent-emerald-400"
                      />
                    </div>
                  </div>

                  {/* Row 2: Bot Task Speed + Bot Difficulty */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                      <div className="mb-2 text-[11px] font-bold text-slate-300">
                        ⏱️ Bot Görev Bitirme Hızı (Maç Süresi)
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'slow', label: 'Yavaş (Uzun)' },
                            { id: 'balanced', label: 'Dengeli' },
                            { id: 'fast', label: 'Hızlı' },
                          ] as { id: BotTaskSpeed; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={!canEditRules}
                            onClick={() => onUpdateSettings({ botTaskSpeed: opt.id })}
                            className={`rounded-lg py-1.5 text-[11px] font-bold transition cursor-pointer ${
                              activeSettings.botTaskSpeed === opt.id
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-slate-900 text-slate-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                      <div className="mb-2 text-[11px] font-bold text-slate-300">🧠 Bot Zekâ Seviyesi</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: 'standard', label: 'Standart' },
                            { id: 'detective', label: 'Dedektif (Zor)' },
                          ] as { id: BotDifficulty; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={!canEditRules}
                            onClick={() => onUpdateSettings({ botDifficulty: opt.id })}
                            className={`rounded-lg py-1.5 text-[11px] font-bold transition cursor-pointer ${
                              activeSettings.botDifficulty === opt.id
                                ? 'bg-sky-400 text-slate-950'
                                : 'bg-slate-900 text-slate-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Row 3: Kill CD, Discussion, Voting, Speed */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Öldürme</span>
                        <strong className="font-mono text-rose-300">{activeSettings.killCooldownSec}s</strong>
                      </div>
                      <input
                        type="range"
                        min={14}
                        max={40}
                        step={2}
                        disabled={!canEditRules}
                        value={activeSettings.killCooldownSec}
                        onChange={(e) => onUpdateSettings({ killCooldownSec: Number(e.target.value) })}
                        className="mt-1.5 w-full accent-rose-500"
                      />
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Tartışma</span>
                        <strong className="font-mono text-amber-300">{activeSettings.discussionSec}s</strong>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={60}
                        step={5}
                        disabled={!canEditRules}
                        value={activeSettings.discussionSec}
                        onChange={(e) => onUpdateSettings({ discussionSec: Number(e.target.value) })}
                        className="mt-1.5 w-full accent-amber-400"
                      />
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Oylama</span>
                        <strong className="font-mono text-emerald-300">{activeSettings.votingSec}s</strong>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={90}
                        step={5}
                        disabled={!canEditRules}
                        value={activeSettings.votingSec}
                        onChange={(e) => onUpdateSettings({ votingSec: Number(e.target.value) })}
                        className="mt-1.5 w-full accent-emerald-400"
                      />
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Hız</span>
                        <strong className="font-mono text-sky-300">{activeSettings.playerSpeed.toFixed(2)}x</strong>
                      </div>
                      <input
                        type="range"
                        min={0.85}
                        max={1.4}
                        step={0.05}
                        disabled={!canEditRules}
                        value={activeSettings.playerSpeed}
                        onChange={(e) => onUpdateSettings({ playerSpeed: Number(e.target.value) })}
                        className="mt-1.5 w-full accent-sky-400"
                      />
                    </div>
                  </div>

                  {/* Row 4: Special Role & Match Option Toggles */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        { key: 'enableEngineer', label: '🔧 Mühendis' },
                        { key: 'enableScientist', label: '🩺 Bilim İnsanı' },
                        { key: 'enableShapeshifter', label: '🎭 Şekil Değiştiren' },
                        { key: 'enableSheriff', label: '🤠 Şerif' },
                        { key: 'enableJester', label: '🤡 Soytarı' },
                        { key: 'enableGuardianAngel', label: '👼 Koruyucu Melek' },
                        { key: 'visualTasksEnabled', label: '✨ Görsel Görevler' },
                        { key: 'confirmEjects', label: '👁️ Rol Göster' },
                      ] as const
                    ).map((r) => (
                      <label
                        key={r.key}
                        className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-[11px] font-bold cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          disabled={!canEditRules}
                          checked={activeSettings[r.key]}
                          onChange={(e) => onUpdateSettings({ [r.key]: e.target.checked })}
                          className="accent-emerald-400"
                        />
                        <span>{r.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {laptopTab === 'room' && mpRoom && (
                <div className="space-y-4">
                  <MpInviteCard
                    gameId="among-sun"
                    code={mpRoom.code}
                    host={mpLocalHost}
                    hasPassword={mpRoom.hasPassword}
                    spectatorCount={mpRoom.spectatorCount}
                  />
                  <div>
                    <div className="mb-2 text-xs font-bold text-sky-200">
                      Bağlı Oyuncular ({mpRoom.players.length}/{mpRoom.settings.maxPlayers})
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {mpRoom.players.map((p) => {
                        const col = AMONG_COLORS.find((c) => c.id === p.colorId) ?? AMONG_COLORS[0];
                        return (
                          <div
                            key={p.id}
                            className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2"
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                className="h-6 w-6 rounded-full border border-white/40"
                                style={{ backgroundColor: col.body }}
                              />
                              <div>
                                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                                  {p.id === mpRoom.hostId && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                                  <span>{p.name}</span>
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {col.name} • {p.connected ? 'Çevrimiçi' : 'Bağlanıyor...'}
                                </div>
                              </div>
                            </div>
                            {isHost && p.id !== mpPlayerId && (
                              <button
                                type="button"
                                onClick={() => onKickPlayer(p.id)}
                                className="rounded p-1 text-rose-400 hover:bg-rose-950 cursor-pointer"
                                title="Odadan at"
                              >
                                <UserX className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
