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
import {
  CABIN,
  LAPTOP_POS,
  reconcileDropshipActors,
  type DropshipActor,
  type DropshipRosterSpec,
} from '../dropshipState';
import { drawAstronaut } from '../renderer';
export { reconcileDropshipActors, type DropshipActor, type DropshipRosterSpec };
import type {
  AmongMatchSettings,
  AmongRoomState,
  AmongSaveData,
  BotDifficulty,
  BotTaskSpeed,
  DropshipPose,
} from '../types';

export interface DropshipLobbyProps {
  save: AmongSaveData;
  settings: AmongMatchSettings;
  mpRoom: AmongRoomState | null;
  mpPlayerId: string;
  mpIsSpectator: boolean;
  mpConnected: boolean;
  mpLocalHost: string;
  mpPingMs: number | null;
  mpChat: MpChatMessage[];
  remotePosesRef: React.MutableRefObject<Record<string, DropshipPose>>;
  onSendDropshipPose: (pose: Omit<DropshipPose, 'playerId'>, droppable?: boolean) => void;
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

function draw25DCabinCrate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  topCol: string,
  frontCol: string,
  trimCol: string,
): void {
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 6, w, h, 5);
  ctx.fill();
  ctx.fillStyle = frontCol;
  ctx.strokeStyle = '#070b12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y + 7, w, h - 4, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = topCol;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h - 9, 4);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = trimCol;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(x + 5, y + 4, Math.max(4, w - 10), Math.max(4, h - 18));
}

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
  remotePosesRef,
  onSendDropshipPose,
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
  const cabinActorsRef = useRef<DropshipActor[]>([]);
  const simTimeRef = useRef(0);
  const initialRosterDoneRef = useRef(false);
  const nearLaptopRef = useRef(false);
  const stepAccumRef = useRef(0);
  const lastSentPoseRef = useRef({
    x: -1,
    y: -1,
    facing: 1 as 1 | -1,
    moving: false,
    inLaptop: false,
    at: 0,
  });

  const [joinToast, setJoinToast] = useState<string | null>(null);
  const [nearLaptop, setNearLaptop] = useState(false);
  const [showLaptop, setShowLaptop] = useState(false);
  const [laptopTab, setLaptopTab] = useState<'style' | 'rules' | 'room'>('style');
  const [styleSubTab, setStyleSubTab] = useState<'color' | 'hat' | 'skin' | 'pet'>('color');
  const [showChatDrawer, setShowChatDrawer] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  const isHost = !mpRoom || mpRoom.hostId === mpPlayerId;
  const canEditRules = isHost;
  const activeSettings = mpRoom ? mpRoom.settings : settings;
  const isMpRoom = Boolean(mpRoom);

  // Keep reactive UI state in a ref so the 60 FPS RAF loop NEVER tears down or resets on countdown/UI changes!
  const latestUiRef = useRef({
    showLaptop,
    countdown,
    mpIsSpectator,
    isMpRoom,
    onSendDropshipPose,
  });
  latestUiRef.current = {
    showLaptop,
    countdown,
    mpIsSpectator,
    isMpRoom,
    onSendDropshipPose,
  };

  // Calm sci-fi Dropship lobby music
  useEffect(() => {
    amongAudio.setMusicMode('lobby');
    return () => {
      amongAudio.setMusicMode('none');
    };
  }, []);

  // Compute live dropship roster (humans + filler bots up to maxPlayers)
  const rosterSpec = useMemo<DropshipRosterSpec[]>(() => {
    const usedColors = new Set<string>();
    const list: DropshipRosterSpec[] = [];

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
      const col =
        AMONG_COLORS.find((c) => !usedColors.has(c.id)) ??
        AMONG_COLORS[list.length % AMONG_COLORS.length];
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

  // Incrementally reconcile roster without EVER resetting existing positions!
  useEffect(() => {
    const isInitial = !initialRosterDoneRef.current;
    initialRosterDoneRef.current = true;
    const { actors, newlyArrivedName } = reconcileDropshipActors(
      cabinActorsRef.current,
      rosterSpec,
      simTimeRef.current,
      isInitial,
      remotePosesRef.current,
    );
    cabinActorsRef.current = actors;

    if (newlyArrivedName) {
      setJoinToast(`✨ ${newlyArrivedName} Dropship'e ışınlandı!`);
      const t = window.setTimeout(() => setJoinToast(null), 2600);
      return () => window.clearTimeout(t);
    }
  }, [rosterSpec, remotePosesRef]);

  // 10-Second Authentic START Countdown Timer (runs strictly in state; NEVER restarts canvas simulation!)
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
        if (latestUiRef.current.showLaptop) {
          setShowLaptop(false);
        } else if (latestUiRef.current.countdown !== null) {
          setCountdown(null);
        }
      } else if (e.code === 'KeyE' && !latestUiRef.current.showLaptop && nearLaptopRef.current) {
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
  }, []);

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
      const grad = ctx.createRadialGradient(
        c.width / 2,
        c.height * 0.55,
        8,
        c.width / 2,
        c.height * 0.55,
        96,
      );
      grad.addColorStop(0, '#132740');
      grad.addColorStop(1, '#060c18');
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

  // SINGLE MOUNT-ONLY 60 FPS Walkable 2.5D Dropship Cabin Simulation & Canvas Renderer
  // (NEVER resets on countdown tick, laptop toggle, or chat messages!)
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const stars = Array.from({ length: 165 }, (_, i) => ({
      x: (i * 173) % 920,
      y: (i * 101) % 560,
      sp: 75 + (i % 5) * 48,
      r: 0.8 + (i % 3) * 0.55,
      tint: i % 7 === 0 ? '#93c5fd' : i % 11 === 0 ? '#fde68a' : '#e2e8f0',
    }));

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      simTimeRef.current += dt;
      const simTime = simTimeRef.current;

      const ui = latestUiRef.current;
      const keys = keysRef.current;
      const launching = ui.countdown !== null;

      for (const a of cabinActorsRef.current) {
        const spawnElapsed = simTime - a.spawnedAt;
        if (spawnElapsed >= 0 && !a.beamSoundPlayed) {
          a.beamSoundPlayed = true;
          if (a.isHuman && !a.isMe) {
            amongAudio.playDropshipBeam();
          }
        }

        // Initial beam-in & bench hop-out (ONLY runs once per newly arrived actor!)
        if (spawnElapsed < 1.25) {
          a.vx = 0;
          a.vy = 0;
          if (spawnElapsed >= 0.82) {
            const hopT = Math.min(1, (spawnElapsed - 0.82) / 0.43);
            const destX = a.isMe ? 460 : a.seatX;
            const destY = a.seatY < 280 ? a.seatY + 56 : a.seatY - 56;
            a.x = a.seatX + (destX - a.seatX) * hopT;
            a.y = a.seatY + (destY - a.seatY) * hopT;
          } else {
            a.x = a.seatX;
            a.y = a.seatY;
          }
          a.petX = a.x - a.facing * 26;
          a.petY = a.y + 8;
          continue;
        }

        if (a.isMe && !ui.mpIsSpectator) {
          let vx = 0;
          let vy = 0;
          if (!ui.showLaptop) {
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
          a.inLaptop = ui.showLaptop;

          const speed = 198;
          const isMoving = Math.hypot(a.vx, a.vy) > 0.05;
          if (isMoving) {
            const nx = a.x + a.vx * speed * dt;
            const ny = a.y + a.vy * speed * dt;
            const clampedX = Math.max(CABIN.x + 34, Math.min(CABIN.x + CABIN.w - 34, nx));
            const clampedY = Math.max(CABIN.y + 56, Math.min(CABIN.y + CABIN.h - 32, ny));
            const hitCrate =
              Math.abs(clampedX - LAPTOP_POS.x) < 42 && Math.abs(clampedY - LAPTOP_POS.y) < 28;
            if (!hitCrate) {
              a.x = clampedX;
              a.y = clampedY;
            }
            if (Math.abs(a.vx) > 0.1) a.facing = a.vx > 0 ? 1 : -1;
            a.walkPhase += dt * 13;
            stepAccumRef.current += dt;
            if (stepAccumRef.current >= 0.27) {
              stepAccumRef.current = 0;
              amongAudio.playStep('metal', 0.62);
            }
          } else {
            stepAccumRef.current = 0.2;
          }

          // Broadcast live local pose to MP peers at max ~18 Hz (55ms) ONLY when changed!
          if (ui.isMpRoom) {
            const prev = lastSentPoseRef.current;
            const movedDist = Math.hypot(a.x - prev.x, a.y - prev.y);
            const stateChanged =
              prev.moving !== isMoving ||
              prev.inLaptop !== a.inLaptop ||
              prev.facing !== a.facing;
            if (
              (stateChanged && now - prev.at >= 30) ||
              (movedDist >= 1.5 && now - prev.at >= 55)
            ) {
              lastSentPoseRef.current = {
                x: a.x,
                y: a.y,
                facing: a.facing,
                moving: isMoving,
                inLaptop: a.inLaptop,
                at: now,
              };
              const mustDeliver = !isMoving || prev.inLaptop !== a.inLaptop;
              ui.onSendDropshipPose(
                {
                  x: a.x,
                  y: a.y,
                  vx: a.vx,
                  vy: a.vy,
                  facing: a.facing,
                  moving: isMoving,
                  inLaptop: a.inLaptop,
                },
                !mustDeliver,
              );
            }
          }

          const near = Math.hypot(a.x - LAPTOP_POS.x, a.y - LAPTOP_POS.y) <= LAPTOP_POS.interactR;
          if (near !== nearLaptopRef.current) {
            nearLaptopRef.current = near;
            setNearLaptop(near);
          }
        } else if (a.isHuman && !a.isMe) {
          // LIVE MULTIPLAYER HUMAN FRIEND — smooth damp interpolation from remote dropship_pose!
          const pose = remotePosesRef.current[a.id];
          if (pose) {
            a.inLaptop = Boolean(pose.inLaptop);
            a.facing = pose.facing;
            const dx = pose.x - a.x;
            const dy = pose.y - a.y;
            const d = Math.hypot(dx, dy);
            if (d > 220) {
              a.x = pose.x;
              a.y = pose.y;
            } else if (d > 0.6) {
              const lerp = 1 - Math.exp(-14 * dt);
              a.x += dx * lerp;
              a.y += dy * lerp;
            }
            const visuallyMoving = pose.moving || d > 2.2;
            a.vx = visuallyMoving ? (pose.vx || (dx > 0 ? 0.5 : -0.5)) : 0;
            a.vy = visuallyMoving ? pose.vy : 0;
            if (visuallyMoving) {
              a.walkPhase += dt * 13;
            }
          } else {
            // Waiting for first pose packet -> stand cleanly near spawn seat (no fake bot wandering!)
            a.vx = 0;
            a.vy = 0;
            a.inLaptop = false;
          }
        } else {
          // Bot actor: in MP stay calmly near perimeter benches so real friends stand out; in Solo stroll freely!
          if (ui.isMpRoom) {
            const dx = a.targetX - a.x;
            const dy = a.targetY - a.y;
            const d = Math.hypot(dx, dy);
            if (d > 8) {
              a.vx = dx / d;
              a.vy = dy / d;
              a.x += a.vx * 85 * dt;
              a.y += a.vy * 85 * dt;
              if (Math.abs(a.vx) > 0.1) a.facing = a.vx > 0 ? 1 : -1;
              a.walkPhase += dt * 8.5;
            } else {
              a.vx = 0;
              a.vy = 0;
              a.facing = a.x >= 460 ? -1 : 1;
            }
          } else {
            if (simTime >= a.waitUntil) {
              const dx = a.targetX - a.x;
              const dy = a.targetY - a.y;
              const d = Math.hypot(dx, dy);
              if (d < 14) {
                a.vx = 0;
                a.vy = 0;
                a.waitUntil = simTime + 1.5 + Math.random() * 2.8;
                a.targetX = CABIN.x + 52 + Math.random() * (CABIN.w - 104);
                a.targetY = CABIN.y + 88 + Math.random() * (CABIN.h - 130);
              } else {
                a.vx = dx / d;
                a.vy = dy / d;
                const nx = a.x + a.vx * 102 * dt;
                const ny = a.y + a.vy * 102 * dt;
                const hitCrate =
                  Math.abs(nx - LAPTOP_POS.x) < 42 && Math.abs(ny - LAPTOP_POS.y) < 28;
                if (!hitCrate) {
                  a.x = Math.max(CABIN.x + 34, Math.min(CABIN.x + CABIN.w - 34, nx));
                  a.y = Math.max(CABIN.y + 56, Math.min(CABIN.y + CABIN.h - 32, ny));
                }
                if (Math.abs(a.vx) > 0.1) a.facing = a.vx > 0 ? 1 : -1;
                a.walkPhase += dt * 9;
              }
            } else {
              a.vx = 0;
              a.vy = 0;
            }
          }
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
            const pstep = Math.min(pd, Math.max(92, pd * 4.8) * dt);
            a.petX += (pdx / pd) * pstep;
            a.petY += (pdy / pd) * pstep;
            if (Math.abs(pdx) > 1) a.petFacing = pdx > 0 ? 1 : -1;
            a.petPhase += dt * 10.5;
          } else {
            a.petFacing = a.facing;
          }
        }
      }

      // === RENDER 2.5D SCI-FI DROPSHIP CABIN ===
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

      // Deep space nebula backdrop
      const bg = ctx.createRadialGradient(w * 0.55, h * 0.4, 30, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
      bg.addColorStop(0, '#0a1729');
      bg.addColorStop(0.55, '#040a14');
      bg.addColorStop(1, '#010308');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Distant warm glowing solar planet behind dropship nose
      const pGlow = ctx.createRadialGradient(w * 0.86, h * 0.24, 10, w * 0.86, h * 0.24, 150);
      pGlow.addColorStop(0, 'rgba(251, 146, 60, 0.28)');
      pGlow.addColorStop(0.45, 'rgba(56, 189, 248, 0.1)');
      pGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = pGlow;
      ctx.beginPath();
      ctx.arc(w * 0.86, h * 0.24, 150, 0, Math.PI * 2);
      ctx.fill();

      const scale = Math.min(w / 920, h / 560) * 0.96;
      const launchRatio = launching ? Math.max(0.25, 1 - (ui.countdown ?? 10) / 10) : 0;
      const shakeAmp = launching ? 1.4 + launchRatio * 2.8 : 0.45;
      const shakeX = Math.sin(simTime * 36) * shakeAmp;
      const shakeY = Math.cos(simTime * 31) * shakeAmp;

      ctx.save();
      ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
      ctx.scale(scale, scale);
      ctx.translate(-460, -280);

      // Flying parallax stars rushing leftward behind the dropship (warp streaks during launch!)
      const starBoost = launching ? 2.4 + launchRatio * 3.8 : 1;
      for (const s of stars) {
        const sx = (((s.x - simTime * s.sp * starBoost) % 920) + 920) % 920;
        ctx.fillStyle = launching ? '#bae6fd' : s.tint;
        ctx.globalAlpha = launching ? 0.88 : 0.72;
        ctx.fillRect(sx, s.y, launching ? 10 + launchRatio * 18 : s.r * 2.1, s.r);
      }
      ctx.globalAlpha = 1;

      // Twin Rear Heavy Plasma Thrusters (Cyan normally -> Surging Amber/Orange-Cyan on launch!)
      for (const ty of [185, 375]) {
        const plumeLen = (launching ? 145 + launchRatio * 85 : 95) + Math.sin(simTime * 28 + ty) * 18;
        const outerGrad = ctx.createLinearGradient(152, ty, 152 - plumeLen, ty);
        outerGrad.addColorStop(0, launching ? 'rgba(251, 146, 60, 0.95)' : 'rgba(56, 189, 248, 0.95)');
        outerGrad.addColorStop(0.45, launching ? 'rgba(249, 115, 22, 0.58)' : 'rgba(14, 165, 233, 0.52)');
        outerGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
        ctx.fillStyle = outerGrad;
        ctx.beginPath();
        ctx.moveTo(156, ty - 27);
        ctx.lineTo(156 - plumeLen, ty);
        ctx.lineTo(156, ty + 27);
        ctx.closePath();
        ctx.fill();

        // Bright white-cyan core jet
        const coreGrad = ctx.createLinearGradient(154, ty, 154 - plumeLen * 0.58, ty);
        coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        coreGrad.addColorStop(0.55, launching ? 'rgba(254, 240, 138, 0.8)' : 'rgba(125, 211, 252, 0.75)');
        coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.moveTo(155, ty - 13);
        ctx.lineTo(155 - plumeLen * 0.58, ty);
        ctx.lineTo(155, ty + 13);
        ctx.closePath();
        ctx.fill();

        // 2.5D Heavy Engine Thruster Nacelle
        draw25DCabinCrate(ctx, 144, ty - 33, 42, 66, '#475569', '#1e293b', '#94a3b8');
      }

      // 2.5D Outer Dropship Armor Silhouette with crisp #141A22 border (harmonized with Skeld hull)
      ctx.fillStyle = '#141A22';
      ctx.beginPath();
      ctx.moveTo(170, 88);
      ctx.lineTo(715, 88);
      ctx.lineTo(796, 166);
      ctx.lineTo(796, 398);
      ctx.lineTo(715, 476);
      ctx.lineTo(170, 476);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#2B3440';
      ctx.strokeStyle = '#536275';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(175, 92);
      ctx.lineTo(710, 92);
      ctx.lineTo(786, 168);
      ctx.lineTo(786, 392);
      ctx.lineTo(710, 468);
      ctx.lineTo(175, 468);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Side Glass Space Viewport Windows (North & South hull bays!)
      for (const wy of [99, 449]) {
        for (const wx of [340, 515]) {
          ctx.fillStyle = '#050c18';
          ctx.strokeStyle = '#6C7D90';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(wx, wy, 92, 12, 4);
          ctx.fill();
          ctx.stroke();
          // Tiny rushing star streaks inside viewport glass
          ctx.fillStyle = 'rgba(186, 230, 253, 0.78)';
          const gx = wx + 8 + (((simTime * 120 + wx) % 72));
          ctx.fillRect(gx, wy + 5, 10, 1.8);
          ctx.fillStyle = 'rgba(125, 211, 252, 0.16)';
          ctx.fillRect(wx + 2, wy + 2, 88, 8);
        }
      }

      // Cabin Interior Steel Deck Floor (Bright Skeld 2.5D Steel Palette!)
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(CABIN.x, CABIN.y, CABIN.w, CABIN.h, 14);
      ctx.clip();

      ctx.fillStyle = '#7A8B9C';
      ctx.fillRect(CABIN.x, CABIN.y, CABIN.w, CABIN.h);

      // Alternating brushed steel deck plates
      for (let gx = CABIN.x; gx < CABIN.x + CABIN.w; gx += 44) {
        for (let gy = CABIN.y; gy < CABIN.y + CABIN.h; gy += 44) {
          const alt = ((Math.floor((gx - CABIN.x) / 44) + Math.floor((gy - CABIN.y) / 44)) & 1) === 1;
          ctx.fillStyle = alt ? '#6E7F90' : '#7A8B9C';
          ctx.fillRect(gx, gy, 44, 44);
        }
      }
      ctx.strokeStyle = '#576676';
      ctx.lineWidth = 1.3;
      for (let gx = CABIN.x + 44; gx < CABIN.x + CABIN.w; gx += 44) {
        ctx.beginPath();
        ctx.moveTo(gx, CABIN.y);
        ctx.lineTo(gx, CABIN.y + CABIN.h);
        ctx.stroke();
      }
      for (let gy = CABIN.y + 44; gy < CABIN.y + CABIN.h; gy += 44) {
        ctx.beginPath();
        ctx.moveTo(CABIN.x, gy);
        ctx.lineTo(CABIN.x + CABIN.w, gy);
        ctx.stroke();
      }

      // Center Riveted Metal Grating Walkway Runner
      ctx.fillStyle = '#586574';
      ctx.fillRect(CABIN.x + 24, 248, CABIN.w - 48, 64);
      ctx.strokeStyle = '#3F4A56';
      ctx.lineWidth = 1.5;
      for (let sx = CABIN.x + 32; sx < CABIN.x + CABIN.w - 28; sx += 11) {
        ctx.beginPath();
        ctx.moveTo(sx, 252);
        ctx.lineTo(sx, 308);
        ctx.stroke();
      }
      ctx.strokeStyle = '#18202B';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(CABIN.x + 24, 248, CABIN.w - 48, 64);

      // Center Yellow-Black Landing Bay Hazard Stripes
      ctx.strokeStyle = 'rgba(216, 166, 46, 0.55)';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([14, 10]);
      ctx.strokeRect(CABIN.x + 90, CABIN.y + 82, CABIN.w - 180, CABIN.h - 150);
      ctx.setLineDash([]);

      // 2.5D Thick North Front-Facing Wall (#4B5868 -> #3C4756) + Accent Stripe + Ambient Occlusion Shadow
      const wallGrad = ctx.createLinearGradient(CABIN.x, CABIN.y, CABIN.x, CABIN.y + 30);
      wallGrad.addColorStop(0, '#4B5868');
      wallGrad.addColorStop(1, '#3C4756');
      ctx.fillStyle = wallGrad;
      ctx.fillRect(CABIN.x, CABIN.y, CABIN.w, 30);
      ctx.fillStyle = '#38BDF8';
      ctx.globalAlpha = 0.72;
      ctx.fillRect(CABIN.x, CABIN.y + 22, CABIN.w, 3);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#252E3A';
      ctx.fillRect(CABIN.x, CABIN.y + 26, CABIN.w, 4);
      // Warm wall sconce lamps on Dropship north wall
      for (const lx of [315, 460, 605]) {
        const cone = ctx.createRadialGradient(lx, CABIN.y + 34, 4, lx, CABIN.y + 52, 52);
        cone.addColorStop(0, 'rgba(254, 243, 199, 0.30)');
        cone.addColorStop(1, 'rgba(254, 243, 199, 0)');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.arc(lx, CABIN.y + 44, 52, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FEF3C7';
        ctx.fillRect(lx - 9, CABIN.y + 10, 18, 4);
      }
      const aoTop = ctx.createLinearGradient(CABIN.x, CABIN.y + 30, CABIN.x, CABIN.y + 48);
      aoTop.addColorStop(0, 'rgba(12, 18, 28, 0.42)');
      aoTop.addColorStop(1, 'rgba(12, 18, 28, 0)');
      ctx.fillStyle = aoTop;
      ctx.fillRect(CABIN.x, CABIN.y + 30, CABIN.w, 18);

      // Subtle Floor Emblem Watermark
      ctx.fillStyle = 'rgba(24, 34, 48, 0.28)';
      ctx.font = '900 18px "Space Grotesk", Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SUN-01 DROPSHIP • KALKIŞ KABİNİ', 460, 288);
      ctx.restore();

      // Cabin Crisp Inner Rim Border
      ctx.strokeStyle = '#18202B';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.roundRect(CABIN.x, CABIN.y, CABIN.w, CABIN.h, 14);
      ctx.stroke();

      // 2.5D Passenger Bench Seats (Top & Bottom)
      for (const by of [CABIN.y + 18, CABIN.y + CABIN.h - 36]) {
        for (const bx of [215, 595]) {
          draw25DCabinCrate(ctx, bx, by, 108, 22, '#6284A6', '#3E5773', '#8AB0D4');
        }
      }

      // 2.5D Cargo Crates in Corners (matching Storage steel & wood crates)
      draw25DCabinCrate(ctx, 200, 245, 44, 46, '#7E8E9E', '#576472', '#A6B6C6');
      draw25DCabinCrate(ctx, 678, 205, 44, 44, '#B8834B', '#8C5F34', '#D9A773');
      draw25DCabinCrate(ctx, 678, 326, 44, 44, '#53779C', '#36506C', '#7DD3FC');

      // === CENTRAL HOLOGRAPHIC CUSTOMIZE & SETTINGS LAPTOP STATION ===
      const nearPulse = nearLaptopRef.current ? 0.68 + 0.32 * Math.sin(simTime * 7) : 0.28;
      ctx.save();
      ctx.translate(LAPTOP_POS.x, LAPTOP_POS.y);
      if (nearLaptopRef.current) {
        ctx.strokeStyle = `rgba(34, 211, 238, ${nearPulse})`;
        ctx.fillStyle = `rgba(34, 211, 238, ${0.12 * nearPulse})`;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, 54, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // 2.5D steel workstation crate
      draw25DCabinCrate(ctx, -38, -24, 76, 48, '#334155', '#1e293b', '#475569');
      // Holographic laptop screen + glowing cone
      const screenGlow = ctx.createRadialGradient(0, -10, 4, 0, -10, 38);
      screenGlow.addColorStop(
        0,
        nearLaptopRef.current ? 'rgba(34, 211, 238, 0.42)' : 'rgba(56, 189, 248, 0.22)',
      );
      screenGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = screenGlow;
      ctx.beginPath();
      ctx.arc(0, -10, 38, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090f1a';
      ctx.beginPath();
      ctx.roundRect(-21, -21, 42, 23, 3);
      ctx.fill();
      ctx.fillStyle = nearLaptopRef.current ? '#22d3ee' : '#38bdf8';
      ctx.fillRect(-17, -18, 34, 17);
      // Mini hologram UI bars on laptop screen
      ctx.fillStyle = '#082f49';
      ctx.fillRect(-14, -14, 14, 4);
      ctx.fillRect(-14, -7, 26, 3);
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(-23, 3, 46, 13, 3);
      ctx.fill();

      ctx.fillStyle = nearLaptopRef.current ? '#67e8f9' : '#cbd5e1';
      ctx.font = '800 9.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('TERMİNAL [E]', 0, 36);
      ctx.restore();

      // === DRAW ALL CABIN ACTORS & PETS SORTED BY Y ===
      const sorted = [...cabinActorsRef.current].sort((a, b) => a.y - b.y);
      for (const a of sorted) {
        const spawnElapsed = simTime - a.spawnedAt;
        if (spawnElapsed < 0) continue;

        const isBeaming = spawnElapsed < 0.85;
        const isHopping = spawnElapsed >= 0.82 && spawnElapsed < 1.25;
        const hopLift = isHopping
          ? -Math.sin(((spawnElapsed - 0.82) / 0.43) * Math.PI) * 24
          : 0;

        // Vertical cyan teleportation beam onto bench seat (only on arrival!)
        if (spawnElapsed < 1.02) {
          const beamAlpha =
            spawnElapsed < 0.7
              ? Math.min(1, spawnElapsed / 0.15)
              : Math.max(0, 1 - (spawnElapsed - 0.7) / 0.32);
          const beamWidth = 34 * (spawnElapsed < 0.7 ? 1 : 1 - (spawnElapsed - 0.7) * 2.4);

          ctx.save();
          ctx.strokeStyle = `rgba(34, 211, 238, ${(beamAlpha * 0.9).toFixed(2)})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(a.seatX, a.seatY + 14, 24 + (1 - beamAlpha) * 14, 9, 0, 0, Math.PI * 2);
          ctx.stroke();

          if (beamWidth > 2) {
            const beamGrad = ctx.createLinearGradient(
              a.seatX,
              a.seatY - 190,
              a.seatX,
              a.seatY + 20,
            );
            beamGrad.addColorStop(0, 'rgba(186, 230, 253, 0)');
            beamGrad.addColorStop(0.5, `rgba(34, 211, 238, ${(beamAlpha * 0.52).toFixed(2)})`);
            beamGrad.addColorStop(1, `rgba(255, 255, 255, ${(beamAlpha * 0.9).toFixed(2)})`);
            ctx.fillStyle = beamGrad;
            ctx.fillRect(a.seatX - beamWidth / 2, a.seatY - 185, beamWidth, 200);
          }
          ctx.restore();
        }

        const displayLabel = a.isMe
          ? `${a.name} (Sen)`
          : !a.isHuman && ui.isMpRoom
            ? `${a.name} [BOT]`
            : a.name;

        ctx.save();
        if (isBeaming) {
          ctx.globalAlpha = Math.min(1, spawnElapsed / 0.55);
        } else if (!a.isHuman && ui.isMpRoom) {
          ctx.globalAlpha = 0.85;
        }
        drawAstronaut(ctx, a.x, a.y + hopLift, {
          colorId: spawnElapsed < 0.4 ? 'white' : a.colorId,
          hatId: spawnElapsed < 0.5 ? 'none' : a.hatId,
          skinId: spawnElapsed < 0.5 ? 'none' : a.skinId,
          name: displayLabel,
          facing: a.facing,
          walkPhase: a.walkPhase,
          moving: Math.hypot(a.vx, a.vy) > 0.05,
          alive: true,
          nameColor: a.isMe ? '#34d399' : a.isHuman ? '#f8fafc' : '#94a3b8',
          simTime,
        });

        // Glowing miniature laptop/gear badge over MP friends who have the Customize Terminal open!
        if (!isBeaming && a.isHuman && a.inLaptop) {
          ctx.save();
          ctx.translate(a.x, a.y - 56 + Math.sin(simTime * 5) * 2);
          ctx.fillStyle = 'rgba(11, 18, 32, 0.9)';
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(-14, -9, 28, 16, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#67e8f9';
          ctx.font = '800 8px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('⚙ UI', 0, 2);
          ctx.restore();
        }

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

      // Soft warm/cyan overhead cabin lighting pool
      const glow = ctx.createRadialGradient(460, 270, 40, 460, 270, 320);
      glow.addColorStop(
        0,
        launching ? 'rgba(251, 146, 60, 0.14)' : 'rgba(56, 189, 248, 0.08)',
      );
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(CABIN.x, CABIN.y, CABIN.w, CABIN.h);

      ctx.restore();
      ctx.restore();
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [remotePosesRef]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#040812] text-white select-none">
      {/* Live Walkable 2.5D Dropship Cabin Canvas */}
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Player Joined Toast */}
      {joinToast && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-30 -translate-x-1/2 rounded-full border border-cyan-400/40 bg-[#0B1220]/90 px-4 py-1.5 font-mono text-xs font-bold text-cyan-200 backdrop-blur-md shadow-xl">
          {joinToast}
        </div>
      )}

      {/* === TOP SPACE-STATION TELEMETRY BAR === */}
      <div className="pointer-events-none absolute inset-x-4 top-3.5 z-20 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExitDropship}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400/20 bg-[#0B1220]/90 px-3.5 py-2 text-xs font-bold text-slate-200 backdrop-blur-md transition hover:border-rose-400/60 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {mpRoom ? 'Odadan Ayrıl' : 'Ana Menü'}
          </button>

          <div className="flex items-center gap-2.5 rounded-xl border border-slate-400/20 bg-[#0B1220]/90 px-3.5 py-2 backdrop-blur-md">
            <Users className="h-3.5 w-3.5 text-cyan-400" />
            <span className="font-mono text-xs font-bold tabular-nums text-white">
              {mpRoom
                ? `${mpRoom.players.length} Oyuncu + ${Math.max(0, activeSettings.maxPlayers - mpRoom.players.length)} Bot`
                : `${activeSettings.maxPlayers}/${activeSettings.maxPlayers} Mürettebat`}
            </span>
            <span className="text-slate-600">•</span>
            <span className="font-mono text-xs font-bold text-rose-400">
              {activeSettings.impostorCount} Sahtekâr
            </span>
            <span className="text-slate-600">•</span>
            <span className="font-mono text-xs font-bold text-emerald-400">
              {activeSettings.tasksPerPlayer} Görev
            </span>
          </div>

          {mpRoom && (
            <div className="flex items-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-950/50 px-3.5 py-2 font-mono text-xs font-black text-cyan-300 backdrop-blur-md">
              ODA <span className="tracking-[0.2em] text-white">{mpRoom.code}</span>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {mpRoom && <MpPingBadge pingMs={mpPingMs} connected={mpConnected} />}
          {mpRoom && (
            <button
              type="button"
              onClick={() => setShowChatDrawer((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400/20 bg-[#0B1220]/90 px-3 py-2 text-xs font-bold text-cyan-200 backdrop-blur-md hover:border-cyan-400/50 cursor-pointer"
            >
              <MessageSquare className="h-3.5 w-3.5" /> Sohbet ({mpChat.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              amongAudio.playClick();
              setLaptopTab('rules');
              setShowLaptop(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400/20 bg-[#0B1220]/90 px-3 py-2 text-xs font-bold text-amber-200 backdrop-blur-md hover:border-amber-400/50 cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" /> Kurallar
          </button>
        </div>
      </div>

      {/* === SLEEK GLASS LAUNCH COUNTDOWN TELEMETRY STRIP (ZERO BLOCKING / ZERO RESPAWN!) === */}
      {countdown !== null && (
        <div className="pointer-events-none fixed inset-x-0 top-16 z-30 flex justify-center px-4">
          <div className="pointer-events-auto flex flex-wrap items-center gap-4 rounded-2xl border border-cyan-400/45 bg-[#0B1220]/92 px-5 py-2.5 shadow-[0_0_40px_rgba(34,211,238,0.25)] backdrop-blur-md">
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400 animate-ping" />
              <span className="font-mono text-xs font-black uppercase tracking-[0.2em] text-cyan-300">
                MOTORLAR ATEŞLENİYOR
              </span>
              <span className="font-mono text-2xl font-black tabular-nums text-white">
                {String(countdown).padStart(2, '0')}s
              </span>
            </div>
            <div className="h-5 w-px bg-slate-700" />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCountdown(null)}
                className="rounded-lg border border-rose-500/45 bg-rose-950/60 px-3 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-900 cursor-pointer"
              >
                İPTAL [ESC]
              </button>
              <button
                type="button"
                onClick={() => setCountdown(0)}
                className="rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-black text-[#03120a] hover:bg-emerald-400 cursor-pointer"
              >
                HEMEN BAŞLAT ⏭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === BOTTOM BAR: MOVEMENT HINT + CENTER START + RIGHT TERMINAL BUTTON === */}
      <div className="pointer-events-none absolute inset-x-4 bottom-4 z-20 flex flex-wrap items-end justify-between gap-3">
        <div className="rounded-xl border border-slate-400/15 bg-[#0B1220]/85 px-3.5 py-2 font-mono text-[11px] text-slate-300 backdrop-blur-md">
          <strong className="text-cyan-300">WASD</strong>: Kabinde Gezin •{' '}
          <strong className="text-amber-300">Terminal [E]</strong>: Renk, Kostüm, Pet &amp; Kurallar
        </div>

        <div className="pointer-events-auto">
          {isHost ? (
            <button
              type="button"
              disabled={countdown !== null}
              onClick={() => {
                setShowLaptop(false);
                setCountdown(10);
              }}
              className="flex items-center gap-2.5 rounded-full border border-emerald-300/80 bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500 px-10 py-3.5 font-display text-lg font-black tracking-[0.16em] text-[#03140c] shadow-[0_0_32px_rgba(16,185,129,0.45)] transition hover:scale-105 hover:brightness-110 disabled:opacity-45 cursor-pointer"
            >
              <Play className="h-5 w-5 fill-current" />
              {countdown !== null ? `BAŞLIYOR (${countdown}s)` : 'START'}
            </button>
          ) : (
            <div className="rounded-full border border-cyan-400/30 bg-[#0B1220]/90 px-6 py-3 text-xs font-bold text-cyan-200 backdrop-blur-md">
              Oda kurucusunun START vermesi bekleniyor...
            </div>
          )}
        </div>

        <div className="pointer-events-auto">
          <button
            type="button"
            onClick={() => {
              amongAudio.playClick();
              setLaptopTab('style');
              setShowLaptop(true);
            }}
            className={`flex h-16 w-28 flex-col items-center justify-center rounded-2xl border text-[11px] font-black backdrop-blur-md transition cursor-pointer ${
              nearLaptop
                ? 'border-cyan-300 bg-cyan-500/20 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.4)] scale-105'
                : 'border-slate-400/20 bg-[#0B1220]/90 text-slate-200 hover:border-cyan-400/60'
            }`}
          >
            <Laptop className="mb-0.5 h-5 w-5 text-cyan-400" />
            TERMİNAL [E]
          </button>
        </div>
      </div>

      {/* MP Floating Chat Drawer */}
      {mpRoom && showChatDrawer && (
        <div className="fixed right-4 top-20 z-30 w-80 rounded-2xl border border-slate-400/20 bg-[#0B1220]/95 p-3 shadow-2xl backdrop-blur-md">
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

      {/* === MODERN SPACE-SLATE DROPSHIP TERMINAL === */}
      {showLaptop && (
        <div
          onClick={() => setShowLaptop(false)}
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-400/20 bg-[#0B1220]/96 text-white shadow-[0_24px_64px_rgba(0,0,0,0.65)]"
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-400/15 bg-[#080E1A] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Laptop className="h-5 w-5 text-cyan-400" />
                <span className="font-display text-sm sm:text-base font-black tracking-wide">
                  DROPSHIP TERMİNALİ
                </span>
              </div>
              <div className="flex items-center gap-1 rounded-xl border border-slate-400/15 bg-[#111A2E] p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setLaptopTab('style')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                    laptopTab === 'style' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" /> Görünüm
                </button>
                <button
                  type="button"
                  onClick={() => setLaptopTab('rules')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                    laptopTab === 'rules' ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-white'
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
                className="rounded-lg border border-slate-400/15 bg-[#111A2E] p-1.5 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="overflow-y-auto p-5">
              {laptopTab === 'style' && (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
                  <div className="flex flex-col items-center gap-3 md:col-span-5">
                    <canvas
                      ref={previewRef}
                      width={215}
                      height={215}
                      className="rounded-2xl border border-slate-400/20 shadow-inner"
                    />
                    <div className="w-full">
                      <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                        Astronot Adın
                      </label>
                      <input
                        type="text"
                        maxLength={14}
                        value={save.playerName}
                        onChange={(e) => onUpdateProfile({ playerName: e.target.value })}
                        className="w-full rounded-xl border border-slate-400/20 bg-[#111A2E] px-3 py-2 text-center text-sm font-black text-white focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-3 md:col-span-7">
                    <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-400/15 bg-[#111A2E] p-1 text-[11px] font-black">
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
                              ? 'bg-cyan-400 text-slate-950 shadow'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {styleSubTab === 'color' && (
                      <div>
                        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
                                    ? 'scale-105 border-white shadow-[0_0_16px_rgba(255,255,255,0.5)]'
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
                        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
                                  ? 'bg-cyan-400 text-slate-950'
                                  : 'border border-slate-400/15 bg-[#111A2E] text-slate-300 hover:border-cyan-400/50 hover:text-white'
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
                        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
                                  ? 'border border-emerald-400 bg-emerald-500/15 text-white'
                                  : 'border border-slate-400/15 bg-[#111A2E] text-slate-300 hover:border-cyan-400/50 hover:text-white'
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
                        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
                                  ? 'border border-amber-400 bg-amber-500/15 text-white'
                                  : 'border border-slate-400/15 bg-[#111A2E] text-slate-300 hover:border-cyan-400/50 hover:text-white'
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
                    <div className="rounded-xl border border-amber-400/35 bg-amber-950/30 px-3 py-2 text-amber-200">
                      Kuralları yalnızca oda kurucusu değiştirebilir.
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-400/15 bg-[#111A2E] p-3">
                      <div className="flex justify-between text-[11px] text-slate-300">
                        <span>Toplam Oyuncu</span>
                        <strong className="font-mono tabular-nums text-cyan-300">
                          {activeSettings.maxPlayers}
                        </strong>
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
                            ...(mp < 6 && activeSettings.impostorCount > 1
                              ? { impostorCount: 1 }
                              : {}),
                          });
                        }}
                        className="mt-2 w-full accent-cyan-400"
                      />
                    </div>

                    <div className="rounded-xl border border-slate-400/15 bg-[#111A2E] p-3">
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
                                : 'bg-[#0B1220] text-slate-400 hover:text-white'
                            }`}
                          >
                            {cnt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-400/15 bg-[#111A2E] p-3">
                      <div className="flex justify-between text-[11px] text-slate-300">
                        <span>Kişi Başı Görev</span>
                        <strong className="font-mono tabular-nums text-emerald-400">
                          {activeSettings.tasksPerPlayer}
                        </strong>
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

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-400/15 bg-[#111A2E] p-3">
                      <div className="mb-2 text-[11px] font-bold text-slate-300">
                        ⏱️ Bot Görev Bitirme Hızı
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'slow', label: 'Yavaş' },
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
                                ? 'bg-emerald-400 text-slate-950'
                                : 'bg-[#0B1220] text-slate-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-400/15 bg-[#111A2E] p-3">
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
                                ? 'bg-cyan-400 text-slate-950'
                                : 'bg-[#0B1220] text-slate-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-400/15 bg-[#111A2E] p-2.5">
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Öldürme</span>
                        <strong className="font-mono tabular-nums text-rose-400">
                          {activeSettings.killCooldownSec}s
                        </strong>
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
                    <div className="rounded-xl border border-slate-400/15 bg-[#111A2E] p-2.5">
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Tartışma</span>
                        <strong className="font-mono tabular-nums text-amber-300">
                          {activeSettings.discussionSec}s
                        </strong>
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
                    <div className="rounded-xl border border-slate-400/15 bg-[#111A2E] p-2.5">
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Oylama</span>
                        <strong className="font-mono tabular-nums text-emerald-400">
                          {activeSettings.votingSec}s
                        </strong>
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
                    <div className="rounded-xl border border-slate-400/15 bg-[#111A2E] p-2.5">
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Hız</span>
                        <strong className="font-mono tabular-nums text-cyan-300">
                          {activeSettings.playerSpeed.toFixed(2)}x
                        </strong>
                      </div>
                      <input
                        type="range"
                        min={0.85}
                        max={1.4}
                        step={0.05}
                        disabled={!canEditRules}
                        value={activeSettings.playerSpeed}
                        onChange={(e) => onUpdateSettings({ playerSpeed: Number(e.target.value) })}
                        className="mt-1.5 w-full accent-cyan-400"
                      />
                    </div>
                  </div>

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
                        className="flex items-center gap-2 rounded-xl border border-slate-400/15 bg-[#111A2E] px-3 py-2 text-[11px] font-bold cursor-pointer hover:border-cyan-400/40"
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
                    <div className="mb-2 text-xs font-bold text-cyan-200">
                      Bağlı Oyuncular ({mpRoom.players.length}/{mpRoom.settings.maxPlayers})
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {mpRoom.players.map((p) => {
                        const col =
                          AMONG_COLORS.find((c) => c.id === p.colorId) ?? AMONG_COLORS[0];
                        return (
                          <div
                            key={p.id}
                            className="flex items-center justify-between rounded-xl border border-slate-400/15 bg-[#111A2E] px-3 py-2"
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                className="h-6 w-6 rounded-full border border-white/35"
                                style={{ backgroundColor: col.body }}
                              />
                              <div>
                                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                                  {p.id === mpRoom.hostId && (
                                    <Crown className="h-3.5 w-3.5 text-amber-400" />
                                  )}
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
