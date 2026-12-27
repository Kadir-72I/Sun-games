import React, { useState } from 'react';
import { Award, Check, Crosshair, Lock, Settings, Shield, X } from 'lucide-react';
import { STRIKE_ACHIEVEMENTS } from '../save';
import { getRankForElo, getSkinsForWeapon } from '../skins';
import type {
  CrosshairSettings,
  GraphicsQuality,
  SkinId,
  StrikeSaveData,
  StrikeUserSettings,
  WeaponId,
} from '../types';
import { ALL_WEAPON_IDS, WEAPONS } from '../weapons';
import { Cs2PremierRatingBadge, Cs2WeaponIcon } from './Cs2Icons';

interface ArsenalAndSettingsModalProps {
  initialTab: 'arsenal' | 'settings';
  save: StrikeSaveData;
  onUnlockOrEquipSkin: (weaponId: WeaponId, skinId: SkinId, cost: number) => void;
  onUpdateSettings: (next: StrikeUserSettings) => void;
  onClose: () => void;
}

type ModalSection = 'inventory' | 'crosshair' | 'video' | 'career';

const CROSSHAIR_COLORS = ['#22ff66', '#00e5ff', '#facc15', '#ff3b3b', '#ffffff', '#e879f9'];

const CS2_CROSSHAIR_PRESETS: Array<{ name: string; ch: CrosshairSettings }> = [
  {
    name: 'CS2 Varsayılan',
    ch: { color: '#22ff66', size: 6, thickness: 2, gap: 3, dot: false, outline: true, dynamic: true, followRecoil: true },
  },
  {
    name: 'Pro Statik',
    ch: { color: '#00e5ff', size: 4, thickness: 1, gap: 2, dot: false, outline: true, dynamic: false, followRecoil: false },
  },
  {
    name: 'Kafa Noktası',
    ch: { color: '#22ff66', size: 3, thickness: 2, gap: 1, dot: true, outline: true, dynamic: false, followRecoil: true },
  },
  {
    name: 'Altın Spray',
    ch: { color: '#facc15', size: 7, thickness: 2, gap: 3, dot: false, outline: true, dynamic: true, followRecoil: true },
  },
];

export const ArsenalAndSettingsModal: React.FC<ArsenalAndSettingsModalProps> = ({
  initialTab,
  save,
  onUnlockOrEquipSkin,
  onUpdateSettings,
  onClose,
}) => {
  const [section, setSection] = useState<ModalSection>(
    initialTab === 'arsenal' ? 'inventory' : 'crosshair',
  );
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>('ak47');

  const rank = getRankForElo(save.premierElo);
  const skins = getSkinsForWeapon(selectedWeapon);
  const ownedForWep = save.unlockedSkins[selectedWeapon] ?? ['default'];
  const equippedSkin = save.equippedSkins[selectedWeapon] ?? 'default';
  const s = save.settings;
  const ch = s.crosshair;

  const patchSettings = (patch: Partial<StrikeUserSettings>) => {
    onUpdateSettings({ ...s, ...patch });
  };

  const patchCrosshair = (patch: Partial<StrikeUserSettings['crosshair']>) => {
    onUpdateSettings({ ...s, crosshair: { ...ch, ...patch } });
  };

  return (
    <div className="cs2-font fixed inset-0 z-50 flex items-center justify-center bg-[#06090e]/80 p-4 backdrop-blur-md">
      <div className="cs2-glass-strong flex max-h-[92vh] w-[1080px] max-w-[96vw] flex-col overflow-hidden border border-white/15 text-white shadow-[0_24px_80px_rgba(0,0,0,0.88)]">
        {/* ============================================================
            AUTHENTIC CS2 PANORAMA TOP NAVIGATION BAR
        ============================================================ */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-black/50 px-5">
          <div className="flex items-stretch">
            {(
              [
                ['inventory', 'ENVANTER & SKİNLER', Shield],
                ['crosshair', 'NİŞANGÂH (CS2)', Crosshair],
                ['video', 'OYUN, FARE & VİDEO', Settings],
                ['career', 'KARİYER & BAŞARIMLAR', Award],
              ] as Array<[ModalSection, string, React.FC<{ className?: string }>]>
            ).map(([key, label, Icon]) => {
              const active = section === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSection(key)}
                  className={`flex items-center gap-2 border-b-2 px-5 py-3.5 text-sm font-extrabold tracking-[0.14em] uppercase transition ${
                    active
                      ? 'border-white bg-white/10 text-white'
                      : 'border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 py-2">
            <span className="border border-[#e5a94c]/45 bg-[#e5a94c]/15 px-3 py-1 font-mono text-xs font-black text-[#f5c774]">
              {save.credits.toLocaleString('tr-TR')} KREDİ
            </span>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center border border-white/15 bg-white/5 text-slate-300 transition hover:bg-white/15 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* ============================================================
            BODY
        ============================================================ */}
        <div className="overflow-y-auto p-6">
          {section === 'inventory' && (
            <div className="flex flex-col gap-5">
              {/* Weapon Category Ribbon */}
              <div className="flex flex-wrap gap-1.5 border-b border-white/10 pb-3">
                {ALL_WEAPON_IDS.map((wid) => {
                  const active = selectedWeapon === wid;
                  return (
                    <button
                      key={wid}
                      type="button"
                      onClick={() => setSelectedWeapon(wid)}
                      className={`flex items-center gap-2 border px-3 py-2 text-xs font-extrabold tracking-wider uppercase transition ${
                        active
                          ? 'border-white bg-white/15 text-white'
                          : 'border-white/10 bg-black/40 text-slate-400 hover:border-white/30 hover:text-white'
                      }`}
                    >
                      <Cs2WeaponIcon id={wid} className="h-3.5 w-auto max-w-[34px]" />
                      <span>{WEAPONS[wid].shortName}</span>
                    </button>
                  );
                })}
              </div>

              {/* CS2 Inventory Tile Grid (Authentic Rarity Bottom Bar!) */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {skins.map((sk) => {
                  const unlocked = sk.id === 'default' || ownedForWep.includes(sk.id);
                  const equipped = equippedSkin === sk.id;
                  const canAfford = save.credits >= sk.priceCredits;
                  return (
                    <div
                      key={sk.id}
                      className={`group flex flex-col justify-between overflow-hidden border bg-[#111822]/90 transition ${
                        equipped ? 'border-white shadow-[0_0_20px_rgba(255,255,255,0.12)]' : 'border-white/12 hover:border-white/35'
                      }`}
                    >
                      {/* CS2 Skin Showcase Chamber */}
                      <div
                        className="relative flex h-32 items-center justify-center overflow-hidden p-4"
                        style={{
                          background: `radial-gradient(circle at 50% 45%, ${sk.rarityColor}33 0%, rgba(12,17,24,0.95) 75%)`,
                        }}
                      >
                        {/* Skin swatch subtle diagonal reflection bar */}
                        <div
                          className="absolute inset-x-0 top-0 h-1.5 opacity-85"
                          style={{ background: sk.previewGradient }}
                        />
                        {equipped && (
                          <div className="absolute top-2.5 right-2.5 flex items-center gap-1 bg-[#22c55e] px-2 py-0.5 text-[10px] font-black tracking-widest uppercase text-slate-950">
                            <Check className="h-3 w-3 stroke-[3]" /> KUŞANILDI
                          </div>
                        )}
                        <Cs2WeaponIcon
                          id={selectedWeapon}
                          className="h-14 w-auto max-w-[85%] text-white drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)] transition-transform group-hover:scale-105"
                        />
                      </div>

                      {/* Exact CS2 Rarity Stripe */}
                      <div className="h-[4px] w-full" style={{ backgroundColor: sk.rarityColor }} />

                      {/* Footer Metadata & Action */}
                      <div className="flex items-center justify-between gap-2 bg-black/50 p-3">
                        <div>
                          <div className="text-sm font-black tracking-wider uppercase text-white">
                            {WEAPONS[selectedWeapon].shortName} | {sk.name}
                          </div>
                          <div className="text-[11px] font-bold tracking-wider uppercase" style={{ color: sk.rarityColor }}>
                            {sk.rarity} • PBR %{Math.round(sk.metalness * 100)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!unlocked && !canAfford}
                          onClick={() => onUnlockOrEquipSkin(selectedWeapon, sk.id, sk.priceCredits)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-extrabold tracking-wider uppercase transition ${
                            equipped
                              ? 'border border-emerald-400/50 bg-emerald-500/20 text-[#86efac]'
                              : unlocked
                                ? 'bg-white text-slate-950 hover:bg-slate-200'
                                : canAfford
                                  ? 'bg-[#39b54a] text-white hover:brightness-110'
                                  : 'cursor-not-allowed bg-white/8 text-slate-500'
                          }`}
                        >
                          {equipped ? 'AKTİF' : unlocked ? 'KUŞAN' : <><Lock className="h-3 w-3" /> {sk.priceCredits}</>}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {section === 'crosshair' && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
              {/* Left: Live Dust II Crosshair Chamber + Presets */}
              <div className="flex flex-col gap-4 md:col-span-6">
                <div
                  className="relative flex h-56 items-center justify-center overflow-hidden border border-white/15 bg-cover bg-center"
                  style={{ backgroundImage: "url('/covers/sun-strike-2.webp?v=2')" }}
                >
                  <div className="absolute inset-0 bg-black/20" />
                  <div className="relative">
                    <div
                      style={{
                        position: 'absolute',
                        left: -ch.thickness / 2,
                        bottom: ch.gap,
                        width: ch.thickness,
                        height: ch.size,
                        background: ch.color,
                        boxShadow: ch.outline ? '0 0 0 1px #000' : undefined,
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        left: -ch.thickness / 2,
                        top: ch.gap,
                        width: ch.thickness,
                        height: ch.size,
                        background: ch.color,
                        boxShadow: ch.outline ? '0 0 0 1px #000' : undefined,
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        top: -ch.thickness / 2,
                        right: ch.gap,
                        width: ch.size,
                        height: ch.thickness,
                        background: ch.color,
                        boxShadow: ch.outline ? '0 0 0 1px #000' : undefined,
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        top: -ch.thickness / 2,
                        left: ch.gap,
                        width: ch.size,
                        height: ch.thickness,
                        background: ch.color,
                        boxShadow: ch.outline ? '0 0 0 1px #000' : undefined,
                      }}
                    />
                    {ch.dot && (
                      <div
                        style={{
                          position: 'absolute',
                          left: -ch.thickness / 2,
                          top: -ch.thickness / 2,
                          width: ch.thickness,
                          height: ch.thickness,
                          background: ch.color,
                        }}
                      />
                    )}
                  </div>
                  <div className="absolute bottom-2 left-3 bg-black/70 px-2 py-0.5 text-[10px] font-bold tracking-widest uppercase text-slate-300">
                    DUST II CANLI ÖNİZLEME
                  </div>
                </div>

                {/* CS2 Quick Crosshair Presets */}
                <div>
                  <div className="mb-2 text-xs font-extrabold tracking-[0.16em] uppercase text-slate-400">
                    HAZIR CS2 ŞABLONLARI
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {CS2_CROSSHAIR_PRESETS.map((pr) => (
                      <button
                        key={pr.name}
                        type="button"
                        onClick={() => patchCrosshair(pr.ch)}
                        className="border border-white/12 bg-black/40 px-3 py-2 text-left text-xs font-bold tracking-wider uppercase text-slate-200 transition hover:border-white/45 hover:bg-white/10"
                      >
                        {pr.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right: Sliders & Follow Recoil Controls */}
              <div className="flex flex-col gap-4 border border-white/12 bg-black/35 p-5 md:col-span-6">
                <div className="border-b border-white/10 pb-2 text-sm font-extrabold tracking-[0.16em] uppercase text-white">
                  NİŞANGÂH AYARLARI
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold tracking-wider text-slate-300 uppercase">RENK</span>
                  <div className="flex items-center gap-2">
                    {CROSSHAIR_COLORS.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => patchCrosshair({ color: col })}
                        className={`h-6 w-6 border-2 ${ch.color === col ? 'scale-110 border-white' : 'border-black/60'}`}
                        style={{ background: col }}
                      />
                    ))}
                  </div>
                </div>

                {[
                  ['UZUNLUK', ch.size, 3, 14, 1, (v: number) => patchCrosshair({ size: v }), `${ch.size}px`],
                  ['KALINLIK', ch.thickness, 1, 4, 1, (v: number) => patchCrosshair({ thickness: v }), `${ch.thickness}px`],
                  ['BOŞLUK', ch.gap, 0, 10, 1, (v: number) => patchCrosshair({ gap: v }), `${ch.gap}px`],
                ].map(([lbl, val, min, max, step, fn, txt]) => (
                  <label key={String(lbl)} className="flex items-center justify-between gap-4 text-xs font-bold tracking-wider uppercase text-slate-300">
                    <span>{String(lbl)}</span>
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min={Number(min)}
                        max={Number(max)}
                        step={Number(step)}
                        value={Number(val)}
                        onChange={(e) => (fn as (n: number) => void)(Number(e.target.value))}
                        className="w-44 accent-[#4ade80]"
                      />
                      <span className="w-10 text-right font-mono text-white">{String(txt)}</span>
                    </div>
                  </label>
                ))}

                <div className="mt-2 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-3 text-xs font-bold tracking-wider uppercase text-slate-200">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={ch.dot} onChange={(e) => patchCrosshair({ dot: e.target.checked })} />
                    MERKEZ NOKTA
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={ch.outline} onChange={(e) => patchCrosshair({ outline: e.target.checked })} />
                    DIŞ ÇİZGİ
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={ch.dynamic} onChange={(e) => patchCrosshair({ dynamic: e.target.checked })} />
                    DİNAMİK AÇILMA
                  </label>
                  <label className="flex items-center gap-2 text-[#86efac]">
                    <input
                      type="checkbox"
                      checked={ch.followRecoil ?? true}
                      onChange={(e) => patchCrosshair({ followRecoil: e.target.checked })}
                    />
                    TEPMEYİ TAKİP ET (CS2)
                  </label>
                </div>
              </div>
            </div>
          )}

          {section === 'video' && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Mouse & Camera */}
              <div className="flex flex-col gap-4 border border-white/12 bg-black/35 p-5">
                <div className="border-b border-white/10 pb-2 text-sm font-extrabold tracking-[0.16em] uppercase text-white">
                  KLAVYE / FARE &amp; SES
                </div>
                {[
                  ['FARE HASSASİYETİ', s.sensitivity, 0.3, 3.5, 0.05, (v: number) => patchSettings({ sensitivity: v }), s.sensitivity.toFixed(2)],
                  ['DÜRBÜN HASSASİYETİ', s.zoomSensitivity, 0.4, 1.6, 0.05, (v: number) => patchSettings({ zoomSensitivity: v }), s.zoomSensitivity.toFixed(2)],
                  ['GÖRÜŞ AÇISI (FOV)', s.fov, 70, 100, 1, (v: number) => patchSettings({ fov: v }), `${s.fov}°`],
                  ['ANA SES SEVİYESİ', s.volume, 0, 1, 0.05, (v: number) => patchSettings({ volume: v }), `%${Math.round(s.volume * 100)}`],
                ].map(([lbl, val, min, max, step, fn, txt]) => (
                  <label key={String(lbl)} className="flex items-center justify-between gap-4 text-xs font-bold tracking-wider uppercase text-slate-300">
                    <span>{String(lbl)}</span>
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min={Number(min)}
                        max={Number(max)}
                        step={Number(step)}
                        value={Number(val)}
                        onChange={(e) => (fn as (n: number) => void)(Number(e.target.value))}
                        className="w-44 accent-[#6ea8e6]"
                      />
                      <span className="w-12 text-right font-mono text-white">{String(txt)}</span>
                    </div>
                  </label>
                ))}
              </div>

              {/* Graphics Quality */}
              <div className="flex flex-col gap-4 border border-white/12 bg-black/35 p-5">
                <div className="border-b border-white/10 pb-2 text-sm font-extrabold tracking-[0.16em] uppercase text-white">
                  VİDEO &amp; GRAFİK KALİTESİ
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      ['low', 'DÜŞÜK', 'Maksimum FPS'],
                      ['medium', 'ORTA', 'Dengeli PBR'],
                      ['high', 'YÜKSEK', '2K Gölge & PBR'],
                    ] as Array<[GraphicsQuality, string, string]>
                  ).map(([q, title, desc]) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => patchSettings({ quality: q })}
                      className={`border p-4 text-center transition ${
                        s.quality === q
                          ? 'border-[#4ade80] bg-[#4ade80]/18 text-white'
                          : 'border-white/12 bg-black/40 text-slate-400 hover:border-white/30'
                      }`}
                    >
                      <div className="text-base font-black tracking-wider uppercase">{title}</div>
                      <div className="mt-1 text-[11px] opacity-80">{desc}</div>
                    </button>
                  ))}
                </div>
                <div className="mt-auto border-t border-white/10 pt-3 text-xs text-slate-400">
                  Okul bilgisayarlarında en yüksek akıcılık için DÜŞÜK veya ORTA grafik kalitesi önerilir.
                </div>
              </div>
            </div>
          )}

          {section === 'career' && (
            <div className="flex flex-col gap-5">
              {/* Career Summary Banner */}
              <div className="grid grid-cols-2 gap-3 border border-white/12 bg-black/45 p-4 md:grid-cols-5">
                <div className="col-span-2 flex items-center gap-4">
                  <Cs2PremierRatingBadge elo={save.premierElo} />
                  <div>
                    <div className="text-base font-black tracking-wider uppercase" style={{ color: rank.color }}>
                      {rank.name}
                    </div>
                    <div className="text-xs text-slate-400 uppercase">
                      PREMIER DERECE • {save.matchesPlayed} MAÇ
                    </div>
                  </div>
                </div>
                <div className="border-l border-white/10 pl-3">
                  <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">K/D ORANI</div>
                  <div className="font-mono text-xl font-black text-white">
                    {(save.kills / Math.max(1, save.deaths)).toFixed(2)}
                  </div>
                </div>
                <div className="border-l border-white/10 pl-3">
                  <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">KAFA VURUŞU</div>
                  <div className="font-mono text-xl font-black text-rose-400">
                    %{Math.round((save.headshots / Math.max(1, save.kills)) * 100)}
                  </div>
                </div>
                <div className="border-l border-white/10 pl-3">
                  <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">ZAFERLER</div>
                  <div className="font-mono text-xl font-black text-[#86efac]">
                    {save.matchesWon}/{save.matchesPlayed}
                  </div>
                </div>
              </div>

              {/* Achievements Grid */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {STRIKE_ACHIEVEMENTS.map((ach) => {
                  const unlocked = save.unlockedAchievements.includes(ach.id);
                  return (
                    <div
                      key={ach.id}
                      className={`border p-3 ${
                        unlocked
                          ? 'border-[#e5a94c]/60 bg-[#e5a94c]/12'
                          : 'border-white/10 bg-black/35 opacity-60'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-black tracking-wider uppercase text-white">
                          {ach.name}
                        </span>
                        <span className="text-[10px] font-bold tracking-wider uppercase text-[#f5c774]">
                          {unlocked ? 'AÇILDI ✓' : ach.rewardText}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{ach.description}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
