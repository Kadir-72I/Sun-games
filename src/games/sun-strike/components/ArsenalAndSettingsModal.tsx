import React, { useState } from 'react';
import { Award, Check, Crosshair, Lock, Palette, Sliders, X } from 'lucide-react';
import { getRankForElo, getSkinsForWeapon, WEAPON_SKINS } from '../skins';
import type {
  GraphicsQuality,
  SkinId,
  StrikeSaveData,
  StrikeUserSettings,
  WeaponId,
} from '../types';
import { ALL_WEAPON_IDS, WEAPONS } from '../weapons';

interface ArsenalAndSettingsModalProps {
  initialTab: 'arsenal' | 'settings';
  save: StrikeSaveData;
  onUnlockOrEquipSkin: (weaponId: WeaponId, skinId: SkinId, cost: number) => void;
  onUpdateSettings: (next: StrikeUserSettings) => void;
  onClose: () => void;
}

const CROSSHAIR_COLORS = ['#22ff66', '#00e5ff', '#facc15', '#ff3b3b', '#ffffff', '#e879f9'];

export const ArsenalAndSettingsModal: React.FC<ArsenalAndSettingsModalProps> = ({
  initialTab,
  save,
  onUnlockOrEquipSkin,
  onUpdateSettings,
  onClose,
}) => {
  const [tab, setTab] = useState<'arsenal' | 'settings'>(initialTab);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-[960px] max-w-[96vw] flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-slate-950/95 text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('arsenal')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-black transition ${
                tab === 'arsenal'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <Palette className="h-4 w-4" /> CEPHANELİK & RÜTBE
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-black transition ${
                tab === 'settings'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <Sliders className="h-4 w-4" /> NİŞANGÂH & GRAFİK AYARLARI
            </button>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1 font-mono text-xs font-black text-amber-300">
              {save.credits} KREDİ
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-white/10 p-1.5 text-slate-300 hover:bg-white/20 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5">
          {tab === 'arsenal' ? (
            <div className="flex flex-col gap-5">
              {/* Career Rank Banner */}
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-slate-900/75 p-4 md:grid-cols-5">
                <div className="col-span-2 flex items-center gap-3">
                  <div
                    className="flex h-12 w-12 items-center justify-center rounded-xl border-2 font-black"
                    style={{ borderColor: rank.color, color: rank.color, background: 'rgba(0,0,0,0.4)' }}
                  >
                    {rank.tier}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-black" style={{ color: rank.color }}>
                      <Award className="h-4 w-4" /> {rank.name}
                    </div>
                    <div className="font-mono text-xs text-slate-400">
                      Premier ELO: {save.premierElo.toLocaleString('tr-TR')}
                    </div>
                  </div>
                </div>
                <div className="rounded-lg bg-black/35 p-2.5 text-center">
                  <div className="text-[10px] text-slate-400">K/D ORANI</div>
                  <div className="font-mono text-base font-black text-white">
                    {(save.kills / Math.max(1, save.deaths)).toFixed(2)}
                  </div>
                </div>
                <div className="rounded-lg bg-black/35 p-2.5 text-center">
                  <div className="text-[10px] text-slate-400">KAFA VURUŞU</div>
                  <div className="font-mono text-base font-black text-rose-400">
                    %{Math.round((save.headshots / Math.max(1, save.kills)) * 100)}
                  </div>
                </div>
                <div className="rounded-lg bg-black/35 p-2.5 text-center">
                  <div className="text-[10px] text-slate-400">ZAFERLER</div>
                  <div className="font-mono text-base font-black text-emerald-400">
                    {save.matchesWon}/{save.matchesPlayed}
                  </div>
                </div>
              </div>

              {/* Weapon Picker */}
              <div className="flex flex-wrap gap-1.5">
                {ALL_WEAPON_IDS.map((wid) => (
                  <button
                    key={wid}
                    type="button"
                    onClick={() => setSelectedWeapon(wid)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-black transition ${
                      selectedWeapon === wid
                        ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                        : 'border-white/10 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {WEAPONS[wid].shortName}
                  </button>
                ))}
              </div>

              {/* Skin Grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {skins.map((sk) => {
                  const unlocked = sk.id === 'default' || ownedForWep.includes(sk.id);
                  const equipped = equippedSkin === sk.id;
                  const canAfford = save.credits >= sk.priceCredits;
                  return (
                    <div
                      key={sk.id}
                      className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
                        equipped
                          ? 'border-amber-400 bg-amber-500/15'
                          : 'border-white/10 bg-slate-900/80'
                      }`}
                    >
                      <div>
                        <div
                          className="mb-2.5 h-16 w-full rounded-lg border border-white/15 shadow-inner"
                          style={{ background: sk.previewGradient }}
                        />
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-black">{sk.name}</span>
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-black"
                            style={{ color: sk.rarityColor, background: 'rgba(0,0,0,0.45)' }}
                          >
                            {sk.rarity}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {WEAPONS[selectedWeapon].name} • PBR Metalik %{Math.round(sk.metalness * 100)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!unlocked && !canAfford}
                        onClick={() => onUnlockOrEquipSkin(selectedWeapon, sk.id, sk.priceCredits)}
                        className={`mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-black transition ${
                          equipped
                            ? 'bg-emerald-500/25 text-emerald-300'
                            : unlocked
                              ? 'bg-amber-500 text-slate-950 hover:brightness-110'
                              : canAfford
                                ? 'bg-sky-500 text-slate-950 hover:brightness-110'
                                : 'cursor-not-allowed bg-slate-800 text-slate-500'
                        }`}
                      >
                        {equipped ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> KUŞANILDI
                          </>
                        ) : unlocked ? (
                          'KUŞAN'
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5" /> AÇ ({sk.priceCredits} Kredi)
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Left: Live Crosshair Editor */}
              <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-slate-900/75 p-4">
                <div className="flex items-center gap-2 text-sm font-black text-amber-300">
                  <Crosshair className="h-4 w-4" /> CS2 NİŞANGÂH EDİTÖRÜ
                </div>
                {/* Live Dust II sand preview */}
                <div
                  className="relative flex h-32 items-center justify-center rounded-xl border border-white/15"
                  style={{ background: 'linear-gradient(180deg, #7db4e0 0%, #dfc59c 65%, #b8986b 100%)' }}
                >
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
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">Renk:</span>
                  {CROSSHAIR_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => patchCrosshair({ color: col })}
                      className={`h-6 w-6 rounded-full border-2 ${ch.color === col ? 'border-white scale-110' : 'border-black/50'}`}
                      style={{ background: col }}
                    />
                  ))}
                </div>

                <label className="flex items-center justify-between text-xs">
                  <span>Uzunluk ({ch.size}px)</span>
                  <input
                    type="range"
                    min={3}
                    max={14}
                    value={ch.size}
                    onChange={(e) => patchCrosshair({ size: Number(e.target.value) })}
                    className="w-40 accent-amber-500"
                  />
                </label>
                <label className="flex items-center justify-between text-xs">
                  <span>Kalınlık ({ch.thickness}px)</span>
                  <input
                    type="range"
                    min={1}
                    max={4}
                    value={ch.thickness}
                    onChange={(e) => patchCrosshair({ thickness: Number(e.target.value) })}
                    className="w-40 accent-amber-500"
                  />
                </label>
                <label className="flex items-center justify-between text-xs">
                  <span>Boşluk ({ch.gap}px)</span>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    value={ch.gap}
                    onChange={(e) => patchCrosshair({ gap: Number(e.target.value) })}
                    className="w-40 accent-amber-500"
                  />
                </label>

                <div className="flex flex-wrap gap-3 pt-1 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={ch.dot} onChange={(e) => patchCrosshair({ dot: e.target.checked })} />
                    Merkez Nokta
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={ch.outline} onChange={(e) => patchCrosshair({ outline: e.target.checked })} />
                    Dış Çizgi
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={ch.dynamic} onChange={(e) => patchCrosshair({ dynamic: e.target.checked })} />
                    Dinamik Açılma
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={ch.followRecoil ?? true}
                      onChange={(e) => patchCrosshair({ followRecoil: e.target.checked })}
                    />
                    Tepmeyi Takip Et (CS2)
                  </label>
                </div>
              </div>

              {/* Right: Sensitivity, FOV, Graphics & Audio */}
              <div className="flex flex-col gap-4 rounded-xl border border-white/10 bg-slate-900/75 p-4">
                <div className="text-sm font-black text-sky-300">FARE, GRAFİK & PERFORMANS</div>

                <label className="flex items-center justify-between text-xs">
                  <span>Fare Hassasiyeti ({s.sensitivity.toFixed(2)})</span>
                  <input
                    type="range"
                    min={0.3}
                    max={3.5}
                    step={0.05}
                    value={s.sensitivity}
                    onChange={(e) => patchSettings({ sensitivity: Number(e.target.value) })}
                    className="w-44 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between text-xs">
                  <span>AWP Dürbün Hassasiyeti ({s.zoomSensitivity.toFixed(2)})</span>
                  <input
                    type="range"
                    min={0.4}
                    max={1.6}
                    step={0.05}
                    value={s.zoomSensitivity}
                    onChange={(e) => patchSettings({ zoomSensitivity: Number(e.target.value) })}
                    className="w-44 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between text-xs">
                  <span>Görüş Açısı / FOV ({s.fov}°)</span>
                  <input
                    type="range"
                    min={70}
                    max={100}
                    value={s.fov}
                    onChange={(e) => patchSettings({ fov: Number(e.target.value) })}
                    className="w-44 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between text-xs">
                  <span>Ses Seviyesi (%{Math.round(s.volume * 100)})</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={s.volume}
                    onChange={(e) => patchSettings({ volume: Number(e.target.value) })}
                    className="w-44 accent-amber-500"
                  />
                </label>

                <div>
                  <div className="mb-2 text-xs font-bold text-slate-300">Grafik Kalitesi (Okul PC'leri için Düşük/Orta önerilir)</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['low', 'DÜŞÜK', 'En Yüksek FPS'],
                        ['medium', 'ORTA', 'Dengeli'],
                        ['high', 'YÜKSEK', '2K Gölge & PBR'],
                      ] as Array<[GraphicsQuality, string, string]>
                    ).map(([q, title, desc]) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => patchSettings({ quality: q })}
                        className={`rounded-xl border p-2.5 text-center transition ${
                          s.quality === q
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-white/10 bg-black/40 text-slate-400 hover:bg-white/5'
                        }`}
                      >
                        <div className="text-xs font-black">{title}</div>
                        <div className="text-[10px] opacity-80">{desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
