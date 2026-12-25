import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Award, Check, CheckCircle2, ChevronDown, Lock, Trophy, X } from 'lucide-react';
import type { GameManifest } from '../engine/types';

interface GameAchievementsModalProps {
  game: GameManifest;
  onClose: () => void;
}

export function GameAchievementsModal({ game, onClose }: GameAchievementsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const catMenuRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const [statusFilter, setStatusFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('Tümü');
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const onSaveChange = () => setTick((t) => t + 1);
    window.addEventListener('sun-games-save-updated', onSaveChange);
    return () => window.removeEventListener('sun-games-save-updated', onSaveChange);
  }, []);

  useEffect(() => {
    if (!catMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (catMenuRef.current && !catMenuRef.current.contains(e.target as Node)) {
        setCatMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setCatMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [catMenuOpen]);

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

  const items = useMemo(() => game.readAchievements(), [game, tick]);
  const unlockedCount = items.filter((a) => a.unlocked).length;
  const totalCount = items.length;
  const pct = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (item.category) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    if (counts.size <= 1) return [];
    return [
      { name: 'Tümü', count: items.length },
      ...Array.from(counts.entries()).map(([name, count]) => ({ name, count })),
    ];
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
      className="m-auto w-[min(820px,calc(100vw-2rem))] max-h-[86vh] overflow-hidden rounded-2xl border border-[var(--p-border-strong)] bg-[var(--p-surface)] p-0 text-[var(--p-text)] shadow-2xl shadow-black/60"
    >
      <div className="flex max-h-[86vh] flex-col">
        {/* Header + Sleek Crimson Progress Bar */}
        <div className="border-b border-[var(--p-border)] bg-[var(--p-footer)] px-6 pt-5 pb-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              {game.coverImage ? (
                <img
                  src={game.coverImage}
                  alt=""
                  className="h-11 w-11 shrink-0 rounded-lg object-cover"
                  style={{ boxShadow: 'inset 0 0 0 1px var(--p-thumb-ring)' }}
                />
              ) : (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]">
                  <Trophy className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0">
                <h1
                  id={titleId}
                  className="truncate font-display text-lg font-bold tracking-tight text-[var(--p-text-strong)]"
                >
                  {game.title} — Başarımlar
                </h1>
                <div className="mt-0.5 flex items-center gap-2 font-mono-num text-xs text-[var(--p-text-muted)]">
                  <span className="font-semibold text-[var(--p-text-strong)]">
                    {unlockedCount} / {totalCount}
                  </span>
                  <span>açıldı</span>
                  <span className="text-[var(--p-text-subtle)]">•</span>
                  <span className="font-semibold text-[var(--p-accent-bright)]">%{pct}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              autoFocus
              onClick={() => dialogRef.current?.close()}
              aria-label="Kapat"
              className="rounded-lg p-1.5 text-[var(--p-text-muted)] transition hover:bg-[var(--p-ghost-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Sleek Crimson Progress Track */}
          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[var(--p-surface-3)]">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.max(pct > 0 ? pct : 1.2, 0)}%`,
                background: 'linear-gradient(90deg, var(--p-accent-deep), var(--p-accent-hover))',
                boxShadow: '0 0 12px var(--p-accent-glow)',
              }}
            />
          </div>
        </div>

        {/* Underline Status Tabs + Single Compact Category Dropdown */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--p-border)] bg-[var(--p-surface)] px-6">
          <div className="flex items-center gap-5" role="tablist" aria-label="Başarım durumu">
            {(
              [
                { id: 'all', label: `Tümü (${totalCount})` },
                { id: 'unlocked', label: `Açılanlar (${unlockedCount})` },
                { id: 'locked', label: `Kilitliler (${totalCount - unlockedCount})` },
              ] as const
            ).map((f) => {
              const active = statusFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(f.id)}
                  className={`relative py-3 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'text-[var(--p-text-strong)]'
                      : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                  }`}
                >
                  {f.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[var(--p-accent)]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {categories.length > 0 && (
            <div className="relative py-2" ref={catMenuRef}>
              <button
                type="button"
                onClick={() => setCatMenuOpen((v) => !v)}
                aria-expanded={catMenuOpen}
                aria-haspopup="listbox"
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface-2)] px-3 py-1.5 text-xs font-medium text-[var(--p-text)] transition hover:bg-[var(--p-surface-3)] cursor-pointer"
              >
                <span className="text-[var(--p-text-muted)]">Kategori:</span>
                <span className="font-semibold text-[var(--p-text-strong)]">{categoryFilter}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[var(--p-text-muted)] transition-transform ${
                    catMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {catMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Başarım kategorisi"
                  className="portal-fade-up absolute right-0 top-full z-40 mt-1 w-48 rounded-xl border border-[var(--p-border-strong)] bg-[var(--p-surface)] p-1.5 shadow-2xl shadow-black/50"
                >
                  {categories.map((cat) => {
                    const active = categoryFilter === cat.name;
                    return (
                      <button
                        key={cat.name}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setCategoryFilter(cat.name);
                          setCatMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition cursor-pointer ${
                          active
                            ? 'bg-[var(--p-accent-soft)] font-semibold text-[var(--p-accent-bright)]'
                            : 'text-[var(--p-text)] hover:bg-[var(--p-ghost-hover)]'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          {active ? (
                            <Check className="h-3 w-3 shrink-0" />
                          ) : (
                            <span className="h-3 w-3 shrink-0" />
                          )}
                          <span className="truncate">{cat.name}</span>
                        </span>
                        <span className="font-mono-num text-[10px] text-[var(--p-text-subtle)]">
                          {cat.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2-Column Matte Achievement Cards */}
        <div className="launcher-scroll flex-1 overflow-y-auto p-6">
          {visible.length === 0 ? (
            <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/50 p-10 text-center text-xs text-[var(--p-text-muted)]">
              Bu filtrede gösterilecek başarım yok.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {visible.map((ach) => (
                <div
                  key={ach.id}
                  className={`flex items-start gap-3.5 rounded-xl border p-4 transition ${
                    ach.unlocked
                      ? 'border-[var(--p-accent-border)] bg-[var(--p-surface-2)]'
                      : 'border-[var(--p-border)] bg-[var(--p-surface-2)]/50 hover:bg-[var(--p-surface-2)]/80'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                      ach.unlocked
                        ? 'border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]'
                        : 'border-[var(--p-border)] bg-[var(--p-surface-3)]/70 text-[var(--p-text-subtle)]'
                    }`}
                  >
                    {ach.unlocked ? <Award className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2
                        className={`font-display text-sm font-bold leading-snug ${
                          ach.unlocked ? 'text-[var(--p-text-strong)]' : 'text-[var(--p-text)]'
                        }`}
                      >
                        {ach.name}
                      </h2>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {ach.unlocked && (
                          <CheckCircle2
                            className="h-4 w-4 text-emerald-500"
                            aria-label="Açıldı"
                          />
                        )}
                        {ach.category && (
                          <span className="rounded-md border border-[var(--p-border)] bg-[var(--p-surface-3)]/60 px-2 py-0.5 text-[10px] font-medium text-[var(--p-text-muted)]">
                            {ach.category}
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="mt-1 text-xs leading-relaxed text-[var(--p-text-muted)]">
                      {ach.description}
                    </p>

                    {ach.rewardText && (
                      <div
                        className="mt-2.5 inline-flex items-center rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-medium"
                        style={{
                          backgroundColor: 'var(--p-reward-bg)',
                          borderColor: 'var(--p-reward-border)',
                          color: 'var(--p-reward-text)',
                        }}
                      >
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
