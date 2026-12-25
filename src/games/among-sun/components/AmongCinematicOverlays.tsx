import React, { useEffect, useRef } from 'react';
import { AMONG_ACHIEVEMENTS, COLOR_BY_ID, ROLE_INFO } from '../constants';
import { drawDeadBodySkin, drawPet } from '../cosmeticsRenderer';
import { drawAstronaut } from '../renderer';
import type {
  AmongRole,
  AmongTeam,
  KillBannerEvent,
  MeetingState,
  PublicAmongView,
} from '../types';

/**
 * 1. AUTHENTIC AMONG US KILL / DEATH CINEMATIC OVERLAY
 * Supports all 4 iconic executions: knife (triple stab), tongue (alien spear), gun (pistol blast), neck_snap (180 twist).
 */
export const KillCutsceneOverlay: React.FC<{
  killEvent: KillBannerEvent;
  isVictim: boolean;
  onFinish: () => void;
}> = ({ killEvent, isVictim, onFinish }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    const timer = window.setTimeout(() => onFinishRef.current(), 1850);
    return () => window.clearTimeout(timer);
  }, [killEvent.id]);

  useEffect(() => {
    let rafId = 0;
    const t0 = performance.now();

    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;

      const t = Math.min(1.85, (now - t0) / 1000);
      const W = c.width;
      const H = c.height;
      const killerCol = COLOR_BY_ID[killEvent.killerColorId] ?? COLOR_BY_ID.red;
      const victimCol = COLOR_BY_ID[killEvent.victimColorId] ?? COLOR_BY_ID.blue;

      // Subtle cinematic zoom-in + hit-stop freeze window (0.58s .. 0.645s)
      const hitStop = t >= 0.58 && t <= 0.645;
      const hitWindow = t >= 0.56 && t <= 1.08;
      const zoom = 1 + Math.min(1, t / 1.4) * 0.075 + (hitStop ? 0.025 : 0);
      const shakeMag = hitWindow ? (1 - (t - 0.56) / 0.52) * 18 : 0;
      const shakeX = shakeMag > 0 ? (Math.random() - 0.5) * shakeMag : 0;
      const shakeY = shakeMag > 0 ? (Math.random() - 0.5) * shakeMag : 0;

      ctx.save();
      ctx.fillStyle = '#040206';
      ctx.fillRect(0, 0, W, H);
      ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
      ctx.scale(zoom, zoom);
      ctx.translate(-W / 2, -H / 2);

      // Dramatic Crimson Radial Spotlight + Comic Speed Lines
      const rad = ctx.createRadialGradient(W * 0.5, H * 0.52, 30, W * 0.5, H * 0.52, W * 0.58);
      rad.addColorStop(0, hitWindow ? 'rgba(225, 29, 72, 0.72)' : 'rgba(159, 18, 57, 0.48)');
      rad.addColorStop(0.65, 'rgba(69, 10, 26, 0.42)');
      rad.addColorStop(1, 'rgba(2, 2, 6, 0.96)');
      ctx.fillStyle = rad;
      ctx.fillRect(-20, -20, W + 40, H + 40);

      // Dynamic diagonal speed streaks
      ctx.save();
      ctx.strokeStyle = hitWindow ? 'rgba(255, 255, 255, 0.25)' : 'rgba(244, 63, 94, 0.22)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 22; i++) {
        const y = ((i * 39 + t * 180) % (H + 80)) - 40;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y - 48);
        ctx.stroke();
      }
      ctx.restore();

      // Floor stage spotlight ellipse
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.beginPath();
      ctx.ellipse(W * 0.5, H * 0.74, 240, 32, 0, 0, Math.PI * 2);
      ctx.fill();

      const scale = 2.6;
      const anim = killEvent.animation;
      const baseY = H * 0.62;
      let killerX = W * 0.34;
      let victimX = W * 0.66;
      let victimDown = false;
      let victimRot = 0;
      let victimVisorCrack = false;

      if (anim === 'knife') {
        const lunge = Math.min(1, t / 0.42);
        killerX = W * (0.24 + lunge * 0.22);
        victimDown = t >= 0.85;
        victimX = W * (0.65 + (t >= 0.6 ? Math.min(1, (t - 0.6) / 0.4) * 0.05 : 0));
      } else if (anim === 'tongue') {
        killerX = W * 0.32;
        victimX = W * 0.67;
        victimVisorCrack = t >= 0.56;
        victimDown = t >= 0.92;
      } else if (anim === 'gun') {
        const push = Math.min(1, Math.max(0, (t - 0.18) / 0.25));
        killerX = W * (0.29 + push * 0.04);
        victimX = W * (0.58 + push * 0.14);
        victimRot = t >= 0.42 ? Math.min(0.45, (t - 0.42) * 2.2) : 0;
        victimDown = t >= 0.78;
      } else {
        // neck_snap
        const rush = Math.min(1, t / 0.38);
        killerX = W * (0.26 + rush * 0.29);
        victimX = W * 0.64;
        victimDown = t >= 0.82;
      }

      // Draw Victim (alive standing OR sliced/knocked down after impact)
      if (!victimDown) {
        ctx.save();
        ctx.translate(victimX, baseY);
        ctx.rotate(victimRot);
        ctx.scale(scale, scale);
        drawAstronaut(ctx, 0, 0, {
          colorId: killEvent.victimColorId,
          hatId: killEvent.victimHatId,
          skinId: killEvent.victimSkinId,
          name: '',
          facing: anim === 'neck_snap' ? 1 : -1,
          walkPhase: 0,
          moving: false,
          alive: true,
          simTime: t,
          hideName: true,
        });

        // Visor crack graphic for tongue / gun impact
        if (victimVisorCrack) {
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-12, -11);
          ctx.lineTo(-4, -8);
          ctx.lineTo(-9, -4);
          ctx.moveTo(-4, -8);
          ctx.lineTo(2, -12);
          ctx.stroke();
        }
        ctx.restore();
      } else {
        // Iconic Among Us sliced half-corpse with protruding white bone!
        ctx.save();
        ctx.translate(victimX, baseY + 30);
        // Crimson pool
        ctx.fillStyle = 'rgba(185, 28, 28, 0.85)';
        ctx.beginPath();
        ctx.ellipse(0, 26, 78, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        // Lower torso half
        ctx.fillStyle = victimCol.body;
        ctx.strokeStyle = '#070a10';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.roundRect(-36, -10, 72, 46, 16);
        ctx.fill();
        ctx.save();
        ctx.scale(2.8, 2.8);
        drawDeadBodySkin(ctx, killEvent.victimSkinId);
        ctx.restore();
        ctx.beginPath();
        ctx.roundRect(-36, -10, 72, 46, 16);
        ctx.stroke();
        // Exposed dark meat cross-section
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.ellipse(0, -10, 35, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Iconic white bone sticking straight up!
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#070a10';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.roundRect(-7, -44, 14, 34, 5);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-8, -44, 9, 0, Math.PI * 2);
        ctx.arc(8, -44, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Draw Impostor Killer
      ctx.save();
      ctx.translate(killerX, baseY);
      ctx.scale(scale, scale);
      drawAstronaut(ctx, 0, 0, {
        colorId: killEvent.killerColorId,
        hatId: killEvent.killerHatId,
        skinId: killEvent.killerSkinId,
        name: '',
        facing: 1,
        walkPhase: t < 0.4 ? t * 18 : 0,
        moving: t < 0.4,
        alive: true,
        simTime: t,
        hideName: true,
      });
      ctx.restore();

      // === WEAPON & IMPACT FX PER EXECUTION STYLE ===
      if (anim === 'knife' && t >= 0.36 && t <= 1.25) {
        const slashWave = Math.sin((t - 0.36) * 28);
        ctx.save();
        ctx.translate(killerX + 54, baseY - 8);
        ctx.rotate(-0.4 + slashWave * 0.75);
        // Combat knife handle + metallic blade
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#070a10';
        ctx.lineWidth = 4;
        ctx.fillRect(-16, -6, 22, 12);
        ctx.strokeRect(-16, -6, 22, 12);
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(6, -7);
        ctx.lineTo(66, -2);
        ctx.lineTo(14, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Triple bright comic slash arcs on victim
        if (t >= 0.44 && t <= 0.98) {
          ctx.save();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 7;
          ctx.lineCap = 'round';
          for (let s = 0; s < 3; s++) {
            const st = t - (0.44 + s * 0.16);
            if (st < 0 || st > 0.22) continue;
            ctx.globalAlpha = 1 - st / 0.22;
            ctx.beginPath();
            ctx.moveTo(victimX - 55, baseY - 58 + s * 22);
            ctx.lineTo(victimX + 58, baseY + 18 + s * 14);
            ctx.stroke();
          }
          ctx.restore();
        }
      } else if (anim === 'tongue' && t >= 0.35 && t <= 1.25) {
        // Alien mouth slit + sharp spear tongue thrusting straight across into victim!
        const thrust = t < 0.56 ? (t - 0.35) / 0.21 : t < 0.95 ? 1 : Math.max(0, 1 - (t - 0.95) / 0.28);
        const startX = killerX + 36;
        const tipX = startX + (victimX - startX + 35) * thrust;
        const mouthY = baseY + 4;

        // Open jagged alien mouth on killer's chest
        ctx.save();
        ctx.fillStyle = '#450a0a';
        ctx.strokeStyle = '#070a10';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(startX - 8, mouthY, 18, 28, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // White pointed teeth
        ctx.fillStyle = '#f8fafc';
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(startX - 18, mouthY + i * 9 - 4);
          ctx.lineTo(startX - 6, mouthY + i * 9);
          ctx.lineTo(startX - 18, mouthY + i * 9 + 4);
          ctx.fill();
        }
        // Spear-pointed crimson tongue!
        ctx.fillStyle = '#f43f5e';
        ctx.strokeStyle = '#070a10';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(startX - 4, mouthY - 10);
        ctx.lineTo(tipX - 24, mouthY - 7);
        ctx.lineTo(tipX, mouthY);
        ctx.lineTo(tipX - 24, mouthY + 7);
        ctx.lineTo(startX - 4, mouthY + 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (anim === 'gun' && t >= 0.35) {
        // Futuristic pistol in killer's hand + muzzle flash & laser-bullet streak
        const gx = killerX + 64;
        const gy = baseY - 12;
        ctx.save();
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#070a10';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(gx, gy - 8, 48, 16, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillRect(gx + 4, gy + 6, 14, 18);
        ctx.strokeRect(gx + 4, gy + 6, 14, 18);

        // Muzzle blast at t = 0.70..0.92
        if (t >= 0.7 && t <= 0.94) {
          const bt = (t - 0.7) / 0.24;
          ctx.fillStyle = `rgba(254, 240, 138, ${(1 - bt).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(gx + 54, gy, 32 * (1 - bt * 0.3), 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 8 * (1 - bt);
          ctx.beginPath();
          ctx.moveTo(gx + 54, gy);
          ctx.lineTo(victimX, baseY - 14);
          ctx.stroke();
        }
        ctx.restore();
      } else if (anim === 'neck_snap' && t >= 0.66 && t <= 1.05) {
        // Dramatic comic lightning SNAP flash around victim's neck!
        const st = (t - 0.66) / 0.39;
        ctx.save();
        ctx.strokeStyle = `rgba(254, 240, 138, ${(1 - st).toFixed(2)})`;
        ctx.lineWidth = 6;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + 0.2;
          ctx.beginPath();
          ctx.moveTo(victimX + Math.cos(a) * 26, baseY - 26 + Math.sin(a) * 26);
          ctx.lineTo(victimX + Math.cos(a) * (62 + st * 22), baseY - 26 + Math.sin(a) * (62 + st * 22));
          ctx.stroke();
        }
        ctx.restore();
      }

      // Brief crisp white impact flash frame!
      if ((t >= 0.72 && t <= 0.8) || (anim === 'tongue' && t >= 0.55 && t <= 0.62)) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
        ctx.fillRect(0, 0, W, H);
      }

      // Cinemascope black bars top & bottom
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, W, 34);
      ctx.fillRect(0, H - 34, W, 34);

      // Subtle color accent strips
      ctx.fillStyle = killerCol.body;
      ctx.fillRect(0, 34, W, 4);
      ctx.fillStyle = '#e11d48';
      ctx.fillRect(0, H - 38, W, 4);

      ctx.restore();
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [killEvent]);

  const animLabel =
    killEvent.animation === 'tongue'
      ? 'UZAYLI SALDIRISI'
      : killEvent.animation === 'gun'
        ? 'YAKIN MESAFE ATIŞ'
        : killEvent.animation === 'neck_snap'
          ? 'SESSİZ İNFAZ'
          : 'BIÇAK SALDIRISI';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onFinish}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || e.key === ' ') onFinish();
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/92 p-4 backdrop-blur-sm cursor-pointer"
    >
      <div className="relative w-full max-w-3xl overflow-hidden rounded-2xl border-2 border-rose-500/80 shadow-[0_0_80px_rgba(225,29,72,0.55)]">
        <canvas ref={canvasRef} width={840} height={420} className="block w-full" />
        <div className="pointer-events-none absolute inset-x-0 top-2 text-center font-mono text-xs font-black tracking-[0.35em] text-rose-300">
          {isVictim ? `☠️ ÖLDÜRÜLDÜN — ${animLabel}` : `🔪 HEDEF İMHA EDİLDİ — ${animLabel}`}
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-1.5 text-center font-mono text-xs font-black tracking-wider text-white">
          {isVictim
            ? `${killEvent.killerName} seni gafil avladı! Artık hayalet olarak görev yapabilirsin.`
            : `${killEvent.victimName} ortadan kaldırıldı — hızlıca uzaklaş!`}
        </div>
      </div>
    </div>
  );
};

/**
 * 2. AUTHENTIC AMONG US "DEAD BODY REPORTED!" & "EMERGENCY MEETING!" SPLASH ANIMATION
 * Recreates the iconic blackout + slam/zoom megaphone or red emergency button + comic starburst before the voting table opens.
 */
export const MeetingAlertOverlay: React.FC<{
  meeting: MeetingState;
  onFinish: () => void;
}> = ({ meeting, onFinish }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const isBody = meeting.reason === 'body';

  useEffect(() => {
    const timer = window.setTimeout(() => onFinishRef.current(), 1850);
    return () => window.clearTimeout(timer);
  }, [meeting.startedAt]);

  useEffect(() => {
    let rafId = 0;
    const t0 = performance.now();

    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);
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

      const t = Math.min(2.0, (now - t0) / 1000);
      const W = rect.width;
      const H = rect.height;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Iconic pitch-black pattern-interrupt full-screen background
      ctx.fillStyle = '#030407';
      ctx.fillRect(0, 0, W, H);

      // Horizontal high-speed comic speedlines across full viewport!
      ctx.save();
      for (let i = 0; i < 28; i++) {
        const ly = (i / 28) * H;
        const offset = ((t * (700 + (i % 5) * 180) + i * 91) % (W + 320)) - 160;
        const len = 110 + (i % 4) * 55;
        ctx.fillStyle = isBody
          ? i % 2 === 0
            ? 'rgba(244, 63, 94, 0.22)'
            : 'rgba(251, 191, 36, 0.14)'
          : i % 2 === 0
            ? 'rgba(56, 189, 248, 0.22)'
            : 'rgba(250, 204, 21, 0.14)';
        ctx.fillRect(W - offset, ly, len, 2.5);
      }
      ctx.restore();

      // Squash-and-stretch slam curve (0..0.28s)
      const slamT = Math.min(1, t / 0.28);
      const bounce =
        slamT < 1
          ? 0.2 + slamT * 1.04
          : 1 + Math.sin((t - 0.28) * 14) * Math.exp(-(t - 0.28) * 5.5) * 0.08;

      // Center horizontal comic starburst band
      ctx.save();
      ctx.translate(W * 0.5, H * 0.5);

      // Rotating radial starburst rays behind center band
      const rayCount = 16;
      for (let i = 0; i < rayCount; i++) {
        const a0 = (i / rayCount) * Math.PI * 2 + t * (isBody ? 0.55 : -0.7);
        const a1 = a0 + (Math.PI / rayCount) * 0.85;
        ctx.fillStyle = isBody
          ? i % 2 === 0
            ? 'rgba(225, 29, 72, 0.26)'
            : 'rgba(249, 115, 22, 0.16)'
          : i % 2 === 0
            ? 'rgba(14, 165, 233, 0.28)'
            : 'rgba(244, 63, 94, 0.18)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, W * 0.72, a0, a1);
        ctx.closePath();
        ctx.fill();
      }

      // Horizontal dramatic angled stripe ribbon
      ctx.save();
      ctx.rotate(-0.04);
      ctx.fillStyle = isBody ? '#dc2626' : '#0284c7';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      const bandH = 168 * Math.min(1, slamT * 1.25);
      ctx.fillRect(-W * 0.6, -bandH / 2, W * 1.2, bandH);
      ctx.strokeRect(-W * 0.6, -bandH / 2, W * 1.2, bandH);
      // Darker inner comic stripe
      ctx.fillStyle = isBody ? '#991b1b' : '#0369a1';
      ctx.fillRect(-W * 0.6, -bandH * 0.24, W * 1.2, bandH * 0.48);
      ctx.restore();

      ctx.scale(bounce, bounce);

      if (isBody) {
        // === DEAD BODY REPORTED: Iconic Red-and-White Megaphone + Split Victim Corpse! ===
        // Left: Giant cartoon megaphone with sound shockwaves
        ctx.save();
        ctx.translate(-210, -4);
        ctx.rotate(-0.18 + Math.sin(t * 22) * 0.05);
        // Handle
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#090d14';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.roundRect(-24, 16, 22, 52, 8);
        ctx.fill();
        ctx.stroke();
        // Megaphone cone body
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(-48, -14);
        ctx.lineTo(54, -54);
        ctx.lineTo(54, 54);
        ctx.lineTo(-48, 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Red rim + back cap
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.roundRect(-62, -20, 22, 42, 9);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(54, 0, 15, 54, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.ellipse(54, 0, 8, 36, 0, 0, Math.PI * 2);
        ctx.fill();
        // Yellow sound-wave arcs
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        for (let w = 0; w < 3; w++) {
          const r = 74 + w * 22 + ((t * 90) % 22);
          ctx.globalAlpha = Math.max(0.15, 1 - w * 0.28);
          ctx.beginPath();
          ctx.arc(46, 0, r, -0.55, 0.55);
          ctx.stroke();
        }
        ctx.restore();

        // Right: Iconic victim half-body with white bone sticking out
        const vCol = COLOR_BY_ID[meeting.victimColorId ?? 'red'] ?? COLOR_BY_ID.red;
        ctx.save();
        ctx.translate(225, 18);
        ctx.rotate(0.08);
        ctx.fillStyle = vCol.body;
        ctx.strokeStyle = '#090d14';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.roundRect(-42, -12, 84, 54, 18);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.ellipse(0, -12, 40, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.roundRect(-8, -52, 16, 40, 6);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-9, -52, 10, 0, Math.PI * 2);
        ctx.arc(9, -52, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        // === EMERGENCY MEETING: Iconic Red Slapped Button + Caller Astronaut! ===
        // Pulsing circular alarm shockwaves
        for (let w = 0; w < 3; w++) {
          const waveR = 75 + ((t * 210 + w * 85) % 260);
          const alpha = Math.max(0, 1 - waveR / 335);
          ctx.strokeStyle = `rgba(254, 240, 138, ${(alpha * 0.7).toFixed(2)})`;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(-180, 0, waveR, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Left: Metallic yellow/steel emergency button housing with glowing red dome
        ctx.save();
        ctx.translate(-190, 8);
        // Housing base
        ctx.fillStyle = '#eab308';
        ctx.strokeStyle = '#090d14';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.roundRect(-64, -30, 128, 86, 18);
        ctx.fill();
        ctx.stroke();
        // Diagonal hazard stripes on base
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-52, 26, 104, 18);
        // Pressed red button dome
        const pressOffset = t < 0.35 ? 10 : Math.sin(t * 14) * 3;
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.ellipse(0, -14 + pressOffset, 46, 30, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f87171';
        ctx.beginPath();
        ctx.ellipse(-12, -22 + pressOffset, 18, 9, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Right: Caller astronaut popping dramatically with real hat & skin!
        ctx.save();
        ctx.translate(215, 22);
        ctx.scale(2.35, 2.35);
        drawAstronaut(ctx, 0, 0, {
          colorId: meeting.callerColorId,
          hatId: meeting.callerHatId ?? 'none',
          skinId: meeting.callerSkinId ?? 'none',
          name: '',
          facing: -1,
          walkPhase: 0,
          moving: false,
          alive: true,
          simTime: t,
          hideName: true,
        });
        ctx.restore();
      }

      // Bold Chunky Comic Headline Text
      ctx.font = '900 54px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const title = isBody ? 'CESET RAPORLANDI!' : 'ACİL TOPLANTI!';
      ctx.lineWidth = 12;
      ctx.strokeStyle = '#070a10';
      ctx.strokeText(title, 0, -12);
      ctx.fillStyle = isBody ? '#fef08a' : '#ffffff';
      ctx.fillText(title, 0, -12);

      const subtitle = isBody
        ? `${meeting.victimName ?? 'Mürettebat'} • ${meeting.bodyRoomName ?? 'Uzay Gemisi'}`
        : `Çağıran: ${meeting.callerName}`;
      ctx.font = '800 22px Inter, system-ui, sans-serif';
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#070a10';
      ctx.strokeText(subtitle, 0, 42);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(subtitle, 0, 42);

      ctx.restore();
      ctx.restore();
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    isBody,
    meeting.bodyRoomName,
    meeting.callerColorId,
    meeting.callerHatId,
    meeting.callerSkinId,
    meeting.callerName,
    meeting.victimColorId,
    meeting.victimName,
  ]);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onFinish}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') onFinish();
      }}
      className="fixed inset-0 z-50 overflow-hidden bg-black cursor-pointer"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div className="pointer-events-none fixed inset-x-0 bottom-7 text-center font-mono text-xs uppercase tracking-[0.3em] text-slate-300/80">
        Toplantı masasına geçiliyor... (Geçmek için tıkla)
      </div>
    </div>
  );
};

/**
 * 3. AUTHENTIC FULL-SCREEN "ŞŞŞT!" + SQUAD LINEUP ROLE REVEAL OVERLAY (With Skins, Hats & Pets!)
 */
export const ShhhRoleRevealOverlay: React.FC<{
  isShhhStage: boolean;
  myTeam: AmongTeam;
  myRole?: AmongRole;
  myColorId: string;
  myHatId: string;
  mySkinId?: string;
  roleName: string;
  roleDesc: string;
  roleColor: string;
  impostorCount: number;
  squad: {
    id: string;
    name: string;
    colorId: string;
    hatId: string;
    skinId?: string;
    petId?: string;
    isMe: boolean;
  }[];
  onSkip: () => void;
}> = ({
  isShhhStage,
  myTeam,
  myRole,
  myColorId,
  myHatId,
  mySkinId,
  roleName,
  roleDesc,
  roleColor,
  impostorCount,
  squad,
  onSkip,
}) => {
  const shhhRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!isShhhStage) return;
    let rafId = 0;
    const t0 = performance.now();
    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);
      const c = shhhRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const t = (now - t0) / 1000;
      const W = c.width;
      const H = c.height;
      ctx.clearRect(0, 0, W, H);

      // Dramatic starburst rays behind the astronaut
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(t * 0.25);
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(244,63,94,0.16)' : 'rgba(255,255,255,0.04)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        const a1 = (i / 16) * Math.PI * 2;
        const a2 = ((i + 0.5) / 16) * Math.PI * 2;
        ctx.lineTo(Math.cos(a1) * 260, Math.sin(a1) * 260);
        ctx.lineTo(Math.cos(a2) * 260, Math.sin(a2) * 260);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      const pop = 1 - Math.pow(Math.max(0, 1 - t * 4), 3);
      ctx.save();
      ctx.translate(W / 2, H * 0.58);
      ctx.scale(2.85 * pop, 2.85 * pop);
      drawAstronaut(ctx, 0, 0, {
        colorId: myColorId,
        hatId: myHatId,
        skinId: mySkinId,
        name: '',
        facing: 1,
        walkPhase: 0,
        moving: false,
        alive: true,
        simTime: t,
        hideName: true,
      });

      // Iconic raised "SHHH" finger/hand over visor
      const col = COLOR_BY_ID[myColorId] ?? COLOR_BY_ID.red;
      ctx.fillStyle = col.body;
      ctx.strokeStyle = '#070a10';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.roundRect(7, -21, 5.5, 16, 3);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(10, -5, 6.2, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [isShhhStage, myColorId, myHatId, mySkinId]);

  const spotlightBg = isShhhStage
    ? 'radial-gradient(circle at center, rgba(244,63,94,0.58) 0%, transparent 65%)'
    : myTeam === 'impostor'
      ? 'radial-gradient(circle at center, rgba(225,29,72,0.58) 0%, transparent 65%)'
      : myTeam === 'neutral'
        ? 'radial-gradient(circle at center, rgba(217,70,239,0.56) 0%, transparent 65%)'
        : myRole === 'sheriff'
          ? 'radial-gradient(circle at center, rgba(250,204,21,0.44) 0%, rgba(56,189,248,0.32) 40%, transparent 70%)'
          : 'radial-gradient(circle at center, rgba(56,189,248,0.52) 0%, transparent 65%)';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSkip}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') onSkip();
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#02050b]/96 p-6 text-center cursor-pointer overflow-hidden"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{ background: spotlightBg }}
      />

      {isShhhStage ? (
        <div className="relative z-10 flex flex-col items-center">
          <canvas ref={shhhRef} width={360} height={240} className="block max-w-full" />
          <h2 className="mt-1 font-display text-6xl sm:text-8xl font-black tracking-[0.2em] text-white drop-shadow-[0_0_28px_rgba(244,63,94,0.85)]">
            ŞŞŞT!
          </h2>
          <p className="mt-2 font-mono text-xs uppercase tracking-[0.35em] text-rose-300">
            KİMLİĞİN GİZLİ TUTULACAK
          </p>
        </div>
      ) : (
        <div className="relative z-10 flex flex-col items-center max-w-2xl">
          <div className="font-mono text-xs uppercase tracking-[0.35em] text-slate-400">
            {myTeam === 'impostor'
              ? `ARANIZDA ${impostorCount} SAHTEKÂR VAR`
              : myTeam === 'neutral'
                ? 'TARAFSIZ ROL — KENDİ ZAFERİNİ KAZAN'
                : 'MÜRETTEBAT GÖREVE HAZIR'}
          </div>
          <h2
            className="mt-2 font-display text-5xl sm:text-6xl font-black tracking-wider drop-shadow-lg"
            style={{ color: roleColor }}
          >
            {roleName}
          </h2>
          <p className="mt-2 max-w-lg text-sm sm:text-base text-slate-200">{roleDesc}</p>

          <div className="mt-6 flex flex-wrap items-end justify-center gap-4">
            {squad.map((member) => (
              <div
                key={member.id}
                className={`flex flex-col items-center rounded-2xl border px-3 py-2 transition-transform ${
                  member.isMe
                    ? 'border-white/55 bg-white/10 scale-110 shadow-[0_0_28px_rgba(255,255,255,0.18)]'
                    : 'border-white/15 bg-black/40'
                }`}
              >
                <SquadPortraitMini
                  colorId={member.colorId}
                  hatId={member.hatId}
                  skinId={member.skinId}
                  petId={member.petId}
                  size={member.isMe ? 88 : 66}
                />
                <span
                  className={`mt-1 text-xs font-black ${
                    myTeam === 'impostor'
                      ? 'text-rose-300'
                      : myTeam === 'neutral'
                        ? 'text-fuchsia-300'
                        : 'text-sky-100'
                  }`}
                >
                  {member.name}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-6 font-mono text-[11px] text-slate-400">
            Hemen başlamak için herhangi bir yere tıkla...
          </div>
        </div>
      )}
    </div>
  );
};

const SquadPortraitMini: React.FC<{
  colorId: string;
  hatId: string;
  skinId?: string;
  petId?: string;
  size: number;
}> = React.memo(({ colorId, hatId, skinId, petId, size }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = size * dpr;
    c.height = size * dpr;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const hasPet = Boolean(petId && petId !== 'none');
    ctx.translate(hasPet ? size * 0.42 : size / 2, size * 0.63);
    const sc = size / 56;
    ctx.scale(sc, sc);
    drawAstronaut(ctx, 0, 0, {
      colorId,
      hatId,
      skinId,
      name: '',
      facing: 1,
      walkPhase: 0,
      moving: false,
      alive: true,
      simTime: 0,
      hideName: true,
    });
    if (hasPet) {
      drawPet(ctx, 19, 8, {
        petId,
        ownerColorId: colorId,
        facing: 1,
        moving: false,
        simTime: 0,
        scale: 0.86,
      });
    }
    ctx.restore();
  }, [colorId, hatId, skinId, petId, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} className="block" />;
});

/**
 * 4. FULL-SCREEN HIGH-PRODUCTION VICTORY / DEFEAT PODIUM OVERLAY
 * Supports Crew, Impostor, and purple-gold Jester Solo Victory with skins, hats, pets & full role badges!
 */
export const VictoryPodiumOverlay: React.FC<{
  view: PublicAmongView;
  newlyUnlocked: string[];
  isMpMatch: boolean;
  rematchVotesCount: number;
  connectedPlayersCount: number;
  hasVotedRematch: boolean;
  onPlayAgainSolo: () => void;
  onVoteRematch: () => void;
  onReturnLobby: () => void;
}> = ({
  view,
  newlyUnlocked,
  isMpMatch,
  rematchVotesCount,
  connectedPlayersCount,
  hasVotedRematch,
  onPlayAgainSolo,
  onVoteRematch,
  onReturnLobby,
}) => {
  const go = view.gameOver;
  if (!go) return null;

  const isNeutralWin = go.winner === 'neutral';
  const isCrewWin = go.winner === 'crew';
  const winners = isNeutralWin
    ? view.actors.filter((a) => a.id === go.jesterWinnerId)
    : isCrewWin
      ? view.actors.filter(
          (a) =>
            !go.impostorIds.includes(a.id) &&
            a.knownRole !== 'jester',
        )
      : view.actors.filter((a) => go.impostorIds.includes(a.id));

  const stageGlow = isNeutralWin
    ? 'radial-gradient(ellipse at 50% 35%, rgba(217,70,239,0.42) 0%, rgba(250,204,21,0.16) 42%, rgba(2,5,11,0.98) 76%)'
    : isCrewWin
      ? 'radial-gradient(ellipse at 50% 35%, rgba(56,189,248,0.42) 0%, rgba(16,185,129,0.16) 42%, rgba(2,5,11,0.98) 76%)'
      : 'radial-gradient(ellipse at 50% 35%, rgba(225,29,72,0.48) 0%, rgba(159,18,57,0.18) 42%, rgba(2,5,11,0.98) 76%)';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-between overflow-y-auto px-4 py-7 text-center text-white"
      style={{ background: stageGlow, backgroundColor: '#02050b' }}
    >
      {/* Top Headline */}
      <div className="mt-2 flex flex-col items-center">
        <div className="font-mono text-xs font-bold uppercase tracking-[0.38em] text-slate-300/80">
          MAÇ SONA ERDİ
        </div>
        <h2
          className={`mt-1.5 font-display text-4xl sm:text-6xl font-black tracking-wider drop-shadow-[0_6px_30px_rgba(0,0,0,0.75)] ${
            isNeutralWin
              ? 'bg-gradient-to-r from-fuchsia-300 via-amber-300 to-pink-300 bg-clip-text text-transparent'
              : isCrewWin
                ? 'text-sky-300'
                : 'text-rose-400'
          }`}
        >
          {isNeutralWin
            ? '🤡 SOYTARI ZAFERİ!'
            : isCrewWin
              ? 'MÜRETTEBAT KAZANDI!'
              : 'SAHTEKÂRLAR KAZANDI!'}
        </h2>
        <p className="mt-2 max-w-xl text-sm sm:text-base font-medium text-slate-200">
          {go.reason}
        </p>
      </div>

      {/* Center Illuminated Victory Podium with Winning Squad (Skins + Hats + Pets!) */}
      <div className="relative my-5 flex w-full max-w-4xl flex-col items-center">
        <div className="relative z-10 flex flex-wrap items-end justify-center gap-3 sm:gap-5 px-2">
          {winners.slice(0, 8).map((actor, idx) => {
            const isCenter = idx === Math.floor(Math.min(winners.length, 8) / 2);
            const roleInfo = ROLE_INFO[actor.knownRole ?? 'crewmate'];
            return (
              <div
                key={actor.id}
                className={`flex flex-col items-center transition-transform ${
                  isCenter ? 'scale-110 -translate-y-2' : ''
                }`}
              >
                <SquadPortraitMini
                  colorId={actor.colorId}
                  hatId={actor.hatId}
                  skinId={actor.skinId}
                  petId={actor.petId}
                  size={isCenter ? 104 : 84}
                />
                <span className="mt-1 rounded-full bg-black/70 px-2.5 py-0.5 text-xs font-black text-white border border-white/15">
                  {actor.name}
                </span>
                <span
                  className="mt-0.5 font-mono text-[10px] font-bold"
                  style={{ color: roleInfo.color }}
                >
                  {roleInfo.name}
                </span>
              </div>
            );
          })}
        </div>
        {/* Glowing Stage Floor Ellipse */}
        <div
          className="pointer-events-none -mt-3 h-7 w-full max-w-2xl rounded-full blur-md opacity-60"
          style={{
            background: isNeutralWin
              ? 'radial-gradient(ellipse at center, rgba(232,121,249,0.85), transparent 70%)'
              : isCrewWin
                ? 'radial-gradient(ellipse at center, rgba(56,189,248,0.85), transparent 70%)'
                : 'radial-gradient(ellipse at center, rgba(244,63,94,0.85), transparent 70%)',
          }}
        />
      </div>

      {/* Bottom Full Role Breakdown + New Achievements + Action Buttons */}
      <div className="w-full max-w-4xl space-y-4">
        <div className="rounded-2xl border border-white/12 bg-slate-950/75 p-4 backdrop-blur-md">
          <div className="mb-2.5 text-[10px] font-mono font-black uppercase tracking-[0.26em] text-slate-400">
            TÜM OYUNCULAR VE GİZLİ ROLLERİ
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {view.actors.map((a) => {
              const rMeta = ROLE_INFO[a.knownRole ?? 'crewmate'];
              const col = COLOR_BY_ID[a.colorId] ?? COLOR_BY_ID.red;
              return (
                <div
                  key={a.id}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/45 px-2.5 py-1.5 text-left"
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/40"
                    style={{ backgroundColor: col.body }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-extrabold text-white">
                      {a.name}
                      {!a.alive ? ' ☠️' : ''}
                    </div>
                    <div
                      className="truncate font-mono text-[10px] font-black"
                      style={{ color: rMeta.color }}
                    >
                      {rMeta.name}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {newlyUnlocked.length > 0 && (
          <div className="rounded-xl border border-emerald-400/45 bg-emerald-950/45 p-3 text-left text-xs backdrop-blur-md">
            <div className="mb-1 font-bold text-emerald-300">🏆 YENİ BAŞARIMLAR AÇILDI</div>
            <div className="flex flex-wrap gap-2">
              {newlyUnlocked.map((id) => {
                const ach = AMONG_ACHIEVEMENTS.find((a) => a.id === id);
                return ach ? (
                  <span
                    key={id}
                    className="rounded-lg border border-emerald-400/35 bg-black/45 px-2.5 py-1 text-emerald-100"
                  >
                    ★ <strong>{ach.name}</strong> — {ach.description}
                  </span>
                ) : null;
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-3 pb-2">
          {!isMpMatch ? (
            <button
              type="button"
              onClick={onPlayAgainSolo}
              className="rounded-xl bg-emerald-500 px-6 py-3 text-xs sm:text-sm font-black text-[#03120a] shadow-[0_0_25px_rgba(16,185,129,0.4)] hover:bg-emerald-400 cursor-pointer"
            >
              🔄 YENİDEN OYNA
            </button>
          ) : (
            !view.isSpectator && (
              <button
                type="button"
                disabled={hasVotedRematch}
                onClick={onVoteRematch}
                className="rounded-xl bg-emerald-500 px-6 py-3 text-xs sm:text-sm font-black text-[#03120a] shadow-[0_0_25px_rgba(16,185,129,0.4)] hover:bg-emerald-400 disabled:opacity-60 disabled:cursor-default cursor-pointer"
              >
                {hasVotedRematch
                  ? `✓ RÖVANŞ OYLANDI (${rematchVotesCount}/${connectedPlayersCount})`
                  : `🔄 RÖVANŞ OYLA (${rematchVotesCount}/${connectedPlayersCount})`}
              </button>
            )
          )}
          <button
            type="button"
            onClick={onReturnLobby}
            className="rounded-xl border border-sky-400/45 bg-slate-900/85 px-6 py-3 text-xs sm:text-sm font-bold text-white hover:bg-slate-800 cursor-pointer"
          >
            🚀 DROPSHİP LOBİSİNE DÖN
          </button>
        </div>
      </div>
    </div>
  );
};
