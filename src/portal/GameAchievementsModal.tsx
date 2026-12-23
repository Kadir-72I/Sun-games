import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Award, CheckCircle2, Lock, Trophy, X } from 'lucide-react';
import type { GameManifest } from '../engine/types';

interface GameAchievementsModalProps {
  game: GameManifest;
  onClose: () => void;
}

export function GameAchievementsModal({ game, onClose }: GameAchievementsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [statusFilter, setStatusFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('Tümü');
  const [, setTick] = useState(0);

  useEffect(() => {
    const onSaveChange = () => setTick((t) => t + 1);
    window.addEventListener('sun-games-save-updated', onSaveChange);
    return () => window.removeEventListener('sun-games-save-updated', onSaveChange);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    let cleanupOutside: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) dialog.close();
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupOutside = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupOutside?.();
    };
  }, [onClose]);

  const items = game.readAchievements();
  const unlockedCount = items.filter((a) => a.unlocked).length;
  const totalCount = items.length;
  const pct = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;
  const accent = '#10b981';

  const categories = useMemo(() => {
    const cats = Array.from(new Set(items.map((a) => a.category).filter(Boolean))) as string[];
    return cats.length > 1 ? ['Tümü', ...cats] : [];
  }, [items]);

  const visible = useMemo(
    () =>
      items.filter((a) => {
        if (statusFilter === 'unlocked' && !a.unlocked) return false;
        if (statusFilter === 'locked' && a.unlocked) return false;
        if (categoryFilter !== 'Tümü' && a.category !== categoryFilter) return false;
        return true;
      }),
    [items, statusFilter, categoryFilter],
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-[min(760px,calc(100vw-2rem))] max-h-[85vh] rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface)] p-0 text-[var(--p-text)] shadow-2xl shadow-black/50 overflow-hidden"
    >
      <div className="flex max-h-[85vh] flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--p-border)] bg-[var(--p-footer)] px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            {game.coverImage ? (
              <img
                src={game.coverImage}
                alt=""
                className="h-10 w-10 shrink-0 rounded border border-[#1d3328] object-cover"
              />
            ) : (
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-[#1d3328]"
                style={{ backgroundColor: `${accent}22`, color: accent }}
              >
                <Trophy className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0">
              <h1 id={titleId} className="truncate font-display text-base font-bold text-[#f0faf4]">
                {game.title} — Başarımlar
              </h1>
              <div className="mt-0.5 flex items-center gap-2 font-mono-num text-xs text-[#89a698]">
                <span className="font-semibold text-[#e9f4ee]">
                  {unlockedCount} / {totalCount}
                </span>
                <span>açıldı</span>
                <span>•</span>
                <span className="text-emerald-400">%{pct}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            autoFocus
            onClick={() => dialogRef.current?.close()}
            aria-label="Kapat"
            className="rounded p-1.5 text-[#7f9b8d] hover:bg-[#13231b] hover:text-[#f0faf4] transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Progress Bar + Filters */}
        <div className="space-y-3 border-b border-[#16271f] bg-[#080f0c] px-5 py-3.5">
          <div className="h-2 w-full overflow-hidden rounded-sm bg-[#13221b]">
            <div
              className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all', label: `Tümü (${totalCount})` },
                  { id: 'unlocked', label: `Açılanlar (${unlockedCount})` },
                  { id: 'locked', label: `Kilitliler (${totalCount - unlockedCount})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    statusFilter === f.id
                      ? 'bg-[#13241c] text-emerald-300'
                      : 'text-[#7f9b8d] hover:bg-[#0e1914] hover:text-[#dcece3]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {categories.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-emerald-500 text-[#03120a]'
                        : 'border border-[#1a2e25] bg-[#0c1611] text-[#89a698] hover:text-[#e9f4ee]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Achievements List */}
        <div className="flex-1 overflow-y-auto p-5">
          {visible.length === 0 ? (
            <div className="rounded-md border border-[#16271f] bg-[#080f0c] p-8 text-center text-xs text-[#7f9b8d]">
              Bu filtrede gösterilecek başarım yok.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {visible.map((ach) => (
                <div
                  key={ach.id}
                  className={`flex items-start gap-3 rounded-md border p-3.5 transition ${
                    ach.unlocked
                      ? 'bg-[#0e1914] border-[#1f3b2e]'
                      : 'bg-[#080f0c] border-[#14231c] opacity-80'
                  }`}
                  style={ach.unlocked ? { borderLeftWidth: '3px', borderLeftColor: accent } : undefined}
                >
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded border"
                    style={
                      ach.unlocked
                        ? {
                            backgroundColor: `${accent}20`,
                            borderColor: `${accent}60`,
                            color: '#34d399',
                          }
                        : {
                            backgroundColor: '#0c1511',
                            borderColor: '#192b22',
                            color: '#5a7568',
                          }
                    }
                  >
                    {ach.unlocked ? <Award className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-display text-sm font-bold leading-snug text-[#f0faf4]">
                        {ach.name}
                      </h2>
                      {ach.unlocked ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                      ) : (
                        ach.category && (
                          <span className="shrink-0 rounded bg-[#101c16] px-1.5 py-0.5 text-[10px] font-medium text-[#7f9b8d]">
                            {ach.category}
                          </span>
                        )
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#9bb6a8]">{ach.description}</p>
                    {ach.rewardText && (
                      <div className="mt-1.5 inline-block rounded bg-[#102119] px-2 py-0.5 font-mono-num text-[10px] font-semibold text-emerald-300">
                        Ödül: {ach.rewardText}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
