import { useEffect, useRef, useState } from 'react';
import { Music, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { coreAudio, type AudioSettings } from '../engine/audio';

interface AudioPopoverProps {
  compact?: boolean;
  align?: 'bottom-right' | 'top-right';
}

export function AudioPopover({ compact = false, align = 'bottom-right' }: AudioPopoverProps) {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<AudioSettings>(() => coreAudio.getSettings());
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return coreAudio.subscribe(setSettings);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const panelPosition =
    align === 'top-right'
      ? 'bottom-full right-0 mb-2'
      : 'top-full right-0 mt-1.5';

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => {
          coreAudio.ensureContext();
          coreAudio.playUiClick(580);
          setOpen((v) => !v);
        }}
        className={`flex items-center gap-1.5 rounded border border-[var(--p-border-strong)] bg-[var(--p-surface-3)] hover:bg-[var(--p-surface-hover)] hover:border-[var(--p-accent-border)] text-[var(--p-text)] font-medium transition cursor-pointer ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1.5 text-xs'
        }`}
        title="Ses Ayarları"
        aria-expanded={open}
      >
        {settings.muted ? (
          <VolumeX className="w-3.5 h-3.5 text-rose-400" />
        ) : (
          <Volume2 className="w-3.5 h-3.5 text-[var(--p-accent-bright)]" />
        )}
        <span className="hidden sm:inline">Ses</span>
      </button>

      {open && (
        <div
          className={`absolute ${panelPosition} w-64 rounded-lg bg-[var(--p-surface)] border border-[var(--p-border-strong)] shadow-2xl shadow-black/50 p-3.5 z-50`}
        >
          <div className="flex items-center justify-between border-b border-[var(--p-border)] pb-2.5 mb-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--p-text-muted)]">
              Ses Mikseri
            </span>
            <button
              type="button"
              onClick={() => coreAudio.toggleMute()}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition cursor-pointer ${
                settings.muted
                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/40'
                  : 'bg-[var(--p-surface-3)] text-[var(--p-text)] border-[var(--p-border-strong)] hover:border-[var(--p-accent-border)]'
              }`}
            >
              {settings.muted ? 'Sessizde' : 'Sesi Kapat'}
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs text-[var(--p-text-muted)] mb-1">
                <span className="flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--p-accent-bright)]" />
                  Efektler (SFX)
                </span>
                <span className="font-mono-num text-[11px] text-[var(--p-text-strong)]">
                  {Math.round(settings.sfxVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(settings.sfxVolume * 100)}
                onChange={(e) => coreAudio.setSfxVolume(Number(e.target.value) / 100)}
                className="w-full cursor-pointer"
                style={{ accentColor: 'var(--p-accent)' }}
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-[var(--p-text-muted)] mb-1">
                <span className="flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5 text-[var(--p-accent-bright)]" />
                  Müzik
                </span>
                <span className="font-mono-num text-[11px] text-[var(--p-text-strong)]">
                  {Math.round(settings.musicVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(settings.musicVolume * 100)}
                onChange={(e) => coreAudio.setMusicVolume(Number(e.target.value) / 100)}
                className="w-full cursor-pointer"
                style={{ accentColor: 'var(--p-accent)' }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
