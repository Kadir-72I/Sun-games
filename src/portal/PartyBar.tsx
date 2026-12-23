import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Crown, LogOut, Play, Send, UserX, Users } from 'lucide-react';
import { MP_AVATAR_OPTIONS } from '../engine/mpProfile';
import { buildPartyInviteUrl } from '../engine/mpUtils';
import { useParty } from './PartyContext';

const PARTY_GAMES = [
  { id: 'sun-monopoly', label: 'MONOPOLY' },
  { id: 'among-sun', label: 'AMONG SUN' },
  { id: 'sun-brawl', label: 'Sun Brawl' },
  { id: 'solaris-eclipse', label: 'Solaris Eclipse' },
  { id: 'imperium-ages', label: 'Imperium' },
  { id: 'buckshot-roulette', label: 'Buckshot' },
];

interface PartyBarProps {
  compact?: boolean;
  align?: 'bottom-right' | 'top-right';
  onOpenHubParty?: () => void;
}

export function PartyBar({ compact = false, align = 'bottom-right', onOpenHubParty }: PartyBarProps) {
  const {
    connected,
    memberId,
    localHost,
    party,
    chat,
    error,
    isLeader,
    createParty,
    joinParty,
    leaveParty,
    toggleReady,
    sendChat,
    kickMember,
    launchGameForParty,
  } = useParty();

  const [open, setOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [chatText, setChatText] = useState('');
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDoc);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onDoc);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const panelPos = align === 'top-right' ? 'bottom-full right-0 mb-2' : 'top-full right-0 mt-1.5';
  const copyInvite = () => {
    if (!party) return;
    navigator.clipboard?.writeText(buildPartyInviteUrl(party.code, localHost)).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1.5 rounded border border-[var(--p-border-strong)] bg-[var(--p-surface-3)] hover:bg-[var(--p-surface-hover)] hover:border-[var(--p-accent-border)] text-[var(--p-text)] font-semibold transition cursor-pointer ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        }`}
        title="Cross-Game Parti"
        aria-expanded={open}
      >
        <Users className="h-3.5 w-3.5 text-[var(--p-accent-bright)]" />
        <span className="hidden sm:inline">
          {party ? `Parti ${party.members.length}/10` : 'Parti'}
        </span>
        {party && (
          <span className="rounded bg-[var(--p-accent)] px-1 font-mono text-[9px] font-bold text-[var(--p-accent-text)]">
            {party.code}
          </span>
        )}
      </button>

      {open && (
        <div
          className={`absolute ${panelPos} z-50 w-72 rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface)] p-3 text-xs text-[var(--p-text)] shadow-2xl shadow-black/50 space-y-2.5`}
        >
          <div className="flex items-center justify-between border-b border-[var(--p-border)] pb-2">
            <div className="flex items-center gap-1.5 font-bold text-[var(--p-text-strong)]">
              <Users className="h-3.5 w-3.5 text-[var(--p-accent-bright)]" />
              {party ? `Parti: ${party.code}` : 'Cross-Game Parti'}
            </div>
            <span
              className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                connected ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
              }`}
            >
              {connected ? 'Çevrimiçi' : 'Bağlanıyor'}
            </span>
          </div>

          {error && (
            <div className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[10px] text-rose-300">
              {error}
            </div>
          )}

          {!party ? (
            <div className="space-y-2">
              <p className="text-[11px] text-[var(--p-text-muted)]">
                Arkadaşlarınla grup kur; lider oyun seçince herkes otomatik aynı odaya geçsin!
              </p>
              <button
                type="button"
                onClick={createParty}
                disabled={!connected}
                className="w-full rounded bg-[var(--p-accent)] px-3 py-1.5 text-xs font-extrabold text-[var(--p-accent-text)] hover:brightness-110 disabled:opacity-45 cursor-pointer"
              >
                Yeni Parti Kur
              </button>
              <div className="flex gap-1.5">
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 6))}
                  placeholder="Parti Kodu"
                  className="min-w-0 flex-1 rounded border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2 py-1 font-mono text-xs text-[var(--p-text)] outline-none focus:border-[var(--p-accent)]"
                />
                <button
                  type="button"
                  onClick={() => joinParty(joinCode)}
                  disabled={joinCode.trim().length < 4 || !connected}
                  className="rounded border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--p-text-strong)] disabled:opacity-40 cursor-pointer"
                >
                  Katıl
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Members */}
              <div className="max-h-32 space-y-1 overflow-y-auto">
                {party.members.map((m) => {
                  const av = MP_AVATAR_OPTIONS.find((a) => a.id === m.avatarId)?.emoji ?? '🎭';
                  const isMemLeader = m.id === party.leaderId;
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded bg-[var(--p-surface-3)] px-2 py-1"
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span>{av}</span>
                        <span className="truncate font-semibold text-[var(--p-text-strong)]">
                          {m.name}
                        </span>
                        {isMemLeader && <Crown className="h-3 w-3 shrink-0 text-amber-400" />}
                      </span>
                      <span className="flex items-center gap-1">
                        <span
                          className={`rounded px-1 text-[9px] font-bold ${
                            m.ready ? 'bg-emerald-500/20 text-emerald-400' : 'bg-black/20 text-[var(--p-text-muted)]'
                          }`}
                        >
                          {m.ready ? 'Hazır' : 'Bekliyor'}
                        </span>
                        {isLeader && m.id !== memberId && (
                          <button
                            type="button"
                            onClick={() => kickMember(m.id)}
                            title="Partiden çıkar"
                            className="text-rose-400 hover:text-rose-300 cursor-pointer"
                          >
                            <UserX className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Actions */}
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={copyInvite}
                  className="flex flex-1 items-center justify-center gap-1 rounded border border-[var(--p-border-strong)] bg-[var(--p-surface-3)] px-2 py-1 text-[10px] font-bold hover:border-[var(--p-accent-border)] cursor-pointer"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Kopyalandı' : 'Davet Linki'}
                </button>
                <button
                  type="button"
                  onClick={toggleReady}
                  className="rounded border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] px-2 py-1 text-[10px] font-bold text-[var(--p-text-strong)] cursor-pointer"
                >
                  Hazır
                </button>
                <button
                  type="button"
                  onClick={leaveParty}
                  title="Partiden Ayrıl"
                  className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-rose-400 cursor-pointer"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>

              {/* Leader Cross-Game Launch */}
              {isLeader && (
                <div className="space-y-1 border-t border-[var(--p-border)] pt-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--p-text-muted)]">
                    Tüm Partiyle Başlat
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {PARTY_GAMES.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          launchGameForParty(g.id);
                        }}
                        className="inline-flex items-center gap-1 rounded bg-[var(--p-accent)] px-2 py-1 text-[10px] font-bold text-[var(--p-accent-text)] hover:brightness-110 cursor-pointer"
                      >
                        <Play className="h-2.5 w-2.5 fill-current" />
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Mini Party Chat */}
              <div className="space-y-1 border-t border-[var(--p-border)] pt-2">
                <div className="max-h-20 space-y-0.5 overflow-y-auto text-[10px]">
                  {chat.length === 0 ? (
                    <div className="text-[var(--p-text-subtle)]">Parti sohbeti boş...</div>
                  ) : (
                    chat.slice(-8).map((c) => (
                      <div key={c.id} className="break-words">
                        <strong className="text-[var(--p-accent-bright)]">{c.fromName}:</strong>{' '}
                        {c.text}
                      </div>
                    ))
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatText.trim()) return;
                    sendChat(chatText);
                    setChatText('');
                  }}
                  className="flex gap-1"
                >
                  <input
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="Partiye yaz..."
                    className="min-w-0 flex-1 rounded border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2 py-1 text-[10px] text-[var(--p-text)] outline-none focus:border-[var(--p-accent)]"
                  />
                  <button
                    type="submit"
                    aria-label="Gönder"
                    className="rounded bg-[var(--p-accent)] px-2 py-1 text-[var(--p-accent-text)] cursor-pointer"
                  >
                    <Send className="h-3 w-3" />
                  </button>
                </form>
              </div>
            </div>
          )}

          {onOpenHubParty && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenHubParty();
              }}
              className="w-full border-t border-[var(--p-border)] pt-1.5 text-center text-[10px] font-semibold text-[var(--p-accent-bright)] hover:underline cursor-pointer"
            >
              Tam Parti Ekranını Aç →
            </button>
          )}
        </div>
      )}
    </div>
  );
}
