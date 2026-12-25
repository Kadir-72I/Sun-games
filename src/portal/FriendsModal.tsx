import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Search,
  Send,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { MP_AVATAR_OPTIONS } from '../engine/mpProfile';
import {
  acceptFriendRequest,
  removeFriendship,
  searchPlayers,
  sendFriendRequest,
  sendPartyInvite,
  type FriendProfile,
  type FriendsDataSnapshot,
  type OnlinePresenceInfo,
} from './friendsService';
import { useParty } from './PartyContext';

interface FriendsModalProps {
  data: FriendsDataSnapshot;
  onlineMap: Map<string, OnlinePresenceInfo>;
  onRefresh: () => Promise<void>;
  onClose: () => void;
}

type FriendsTab = 'friends' | 'requests' | 'add';

export function FriendsModal({ data, onlineMap, onRefresh, onClose }: FriendsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const partyCtx = useParty();

  const [tab, setTab] = useState<FriendsTab>(() =>
    data.incoming.length > 0 ? 'requests' : 'friends',
  );
  const [copiedCode, setCopiedCode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<FriendProfile[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (dlg && !dlg.open) dlg.showModal();
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void searchPlayers(q).then((res) => {
        if (!alive) return;
        setSearchResults(res.results);
        setSearching(false);
      });
    }, 260);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const showToast = (text: string, ok = true) => {
    setToastMsg({ text, ok });
    window.setTimeout(() => {
      setToastMsg((prev) => (prev?.text === text ? null : prev));
    }, 3000);
  };

  // Sort friends: In-Game first -> Online -> Offline
  const sortedFriends = useMemo(() => {
    const rank = (userId: string) => {
      const p = onlineMap.get(userId);
      if (p?.status === 'in-game') return 0;
      if (p?.status === 'online') return 1;
      return 2;
    };
    return [...data.friends].sort((a, b) => {
      const diff = rank(a.peer.userId) - rank(b.peer.userId);
      if (diff !== 0) return diff;
      return a.peer.name.localeCompare(b.peer.name, 'tr');
    });
  }, [data.friends, onlineMap]);

  const existingPeerStatus = useMemo(() => {
    const map = new Map<string, 'friend' | 'incoming' | 'outgoing'>();
    for (const f of data.friends) map.set(f.peer.userId, 'friend');
    for (const f of data.incoming) map.set(f.peer.userId, 'incoming');
    for (const f of data.outgoing) map.set(f.peer.userId, 'outgoing');
    return map;
  }, [data.friends, data.incoming, data.outgoing]);

  const shareableTag = data.myProfile
    ? `${data.myProfile.name}${data.myProfile.friendCode ? ` ${data.myProfile.friendCode}` : ''}`
    : null;

  const handleCopyTag = () => {
    if (!shareableTag) return;
    navigator.clipboard?.writeText(shareableTag).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleInviteFriend = async (friendUserId: string, friendName: string) => {
    setBusyId(friendUserId);
    try {
      const code = partyCtx.party?.code ?? partyCtx.createParty();
      if (!code) {
        showToast('Parti oluşturulamadı, lütfen tekrar dene.', false);
        return;
      }
      const res = await sendPartyInvite(friendUserId, code, partyCtx.party?.activeGameId ?? null);
      if (res.ok) {
        showToast(`${friendName} partiye davet edildi (${code}).`, true);
      } else {
        showToast(res.error ?? 'Davet gönderilemedi.', false);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSendRequest = async (peer: FriendProfile) => {
    setBusyId(peer.userId);
    try {
      const res = await sendFriendRequest(peer.userId);
      if (res.ok) {
        showToast(`${peer.name} oyuncusuna arkadaşlık isteği gönderildi.`, true);
        await onRefresh();
      } else {
        showToast(res.error ?? 'İstek gönderilemedi.', false);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleAccept = async (id: string, name: string) => {
    setBusyId(id);
    try {
      if (await acceptFriendRequest(id)) {
        showToast(`${name} artık arkadaş listende.`, true);
        await onRefresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (id: string, message: string) => {
    setBusyId(id);
    try {
      if (await removeFriendship(id)) {
        showToast(message, true);
        await onRefresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = data.incoming.length;

  return (
    <dialog
      ref={dialogRef}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="fixed inset-0 m-auto w-[min(680px,calc(100vw-2rem))] max-h-[85vh] overflow-hidden rounded-2xl border border-[var(--p-border-strong)] bg-[var(--p-surface)] p-0 text-[var(--p-text)] shadow-2xl shadow-black/65"
    >
      <div className="flex max-h-[85vh] flex-col">
        {/* HEADER */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--p-border)] bg-[var(--p-footer)] px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]">
              <Users className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold tracking-tight text-[var(--p-text-strong)]">
                Arkadaşlar
              </h2>
              <p className="text-xs text-[var(--p-text-muted)]">
                Canlı durum takibi ve tek tıkla parti daveti
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {shareableTag && !data.needsMigration && (
              <button
                type="button"
                onClick={handleCopyTag}
                title="Oyuncu etiketini kopyala"
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface-2)] px-3 py-1.5 text-xs transition hover:bg-[var(--p-surface-3)] cursor-pointer"
              >
                <span className="font-semibold text-[var(--p-text-strong)]">
                  {data.myProfile?.name}
                </span>
                {data.myProfile?.friendCode && (
                  <span className="font-mono-num font-bold text-[var(--p-accent-bright)]">
                    {data.myProfile.friendCode}
                  </span>
                )}
                {copiedCode ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[var(--p-text-muted)]" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="rounded-lg p-1.5 text-[var(--p-text-muted)] transition hover:bg-[var(--p-ghost-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* GRACEFUL MIGRATION NOTICE IF SQL NOT YET RUN */}
        {data.needsMigration ? (
          <div className="p-8 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]">
              <Database className="h-5 w-5" />
            </div>
            <h3 className="font-display text-base font-bold text-[var(--p-text-strong)]">
              Arkadaş sistemi için veritabanı kurulumu bekleniyor
            </h3>
            <p className="mx-auto max-w-md text-xs leading-relaxed text-[var(--p-text-muted)]">
              Supabase SQL Editor üzerinden arkadaşlık tabloları (<code>sun_friendships</code>,{' '}
              <code>sun_invites</code> ve <code>friend_code</code>) oluşturulduğunda bu ekran
              otomatik olarak aktif hale gelir.
            </p>
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="btn-primary-cta mt-2 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Tekrar Kontrol Et
            </button>
          </div>
        ) : (
          <>
            {/* 3 UNDERLINE TABS */}
            <div
              className="flex items-center gap-6 border-b border-[var(--p-border)] bg-[var(--p-surface)] px-6"
              role="tablist"
              aria-label="Arkadaş sekmeleri"
            >
              {(
                [
                  { id: 'friends', label: `Arkadaşlarım (${data.friends.length})` },
                  {
                    id: 'requests',
                    label:
                      pendingCount > 0
                        ? `İstekler (${pendingCount})`
                        : `İstekler (${data.outgoing.length})`,
                    badge: pendingCount,
                  },
                  { id: 'add', label: 'Arkadaş Ekle' },
                ] as Array<{ id: FriendsTab; label: string; badge?: number }>
              ).map((t) => {
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(t.id)}
                    className={`relative inline-flex items-center gap-1.5 py-3 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'text-[var(--p-text-strong)]'
                        : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                    }`}
                  >
                    <span>{t.label}</span>
                    {t.badge && t.badge > 0 ? (
                      <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--p-accent)] px-1 font-mono-num text-[10px] font-bold text-white">
                        {t.badge}
                      </span>
                    ) : null}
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

            {toastMsg && (
              <div
                role="status"
                className={`border-b border-[var(--p-border)] px-6 py-2 text-xs font-medium ${
                  toastMsg.ok
                    ? 'bg-emerald-500/10 text-emerald-400'
                    : 'bg-rose-500/10 text-rose-400'
                }`}
              >
                {toastMsg.text}
              </div>
            )}

            {/* CONTENT */}
            <div className="launcher-scroll flex-1 overflow-y-auto p-6">
              {/* TAB 1: ARKADAŞLARIM */}
              {tab === 'friends' && (
                <div className="portal-fade-up space-y-2.5">
                  {sortedFriends.length === 0 ? (
                    <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/40 px-6 py-10 text-center">
                      <Users className="mb-3 h-8 w-8 text-[var(--p-text-subtle)]" />
                      <div className="font-display text-sm font-bold text-[var(--p-text-strong)]">
                        Henüz arkadaş eklemedin
                      </div>
                      <p className="mt-1 max-w-sm text-xs text-[var(--p-text-muted)]">
                        &ldquo;Arkadaş Ekle&rdquo; sekmesinden oyuncu adı veya #kod ile arkadaşlarını bulup ekleyebilirsin.
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab('add')}
                        className="btn-primary-cta mt-4 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Arkadaş Bul
                      </button>
                    </div>
                  ) : (
                    sortedFriends.map((rel) => {
                      const presence = onlineMap.get(rel.peer.userId);
                      const isInGame = presence?.status === 'in-game';
                      const isOnline = presence?.status === 'online';
                      const av =
                        MP_AVATAR_OPTIONS.find((a) => a.id === rel.peer.avatarId)?.emoji ?? '🎭';

                      return (
                        <div
                          key={rel.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/65 px-4 py-3 transition hover:border-[var(--p-border-strong)]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--p-border-strong)] bg-[var(--p-surface-3)] text-lg">
                              <span>{av}</span>
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--p-surface)] ${
                                  isInGame
                                    ? 'bg-[var(--p-accent)]'
                                    : isOnline
                                      ? 'bg-emerald-500'
                                      : 'bg-slate-500'
                                }`}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-sm font-semibold text-[var(--p-text-strong)]">
                                  {rel.peer.name}
                                </span>
                                {rel.peer.friendCode && (
                                  <span className="font-mono-num text-[11px] text-[var(--p-text-subtle)]">
                                    {rel.peer.friendCode}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    isInGame
                                      ? 'bg-[var(--p-accent)]'
                                      : isOnline
                                        ? 'bg-emerald-500'
                                        : 'bg-slate-500'
                                  }`}
                                />
                                <span
                                  className={
                                    isInGame
                                      ? 'font-medium text-[var(--p-accent-bright)]'
                                      : isOnline
                                        ? 'text-emerald-400'
                                        : 'text-[var(--p-text-subtle)]'
                                  }
                                >
                                  {isInGame
                                    ? `Oyunda: ${presence.gameTitle || 'Sun Games'}`
                                    : isOnline
                                      ? 'Çevrimiçi'
                                      : 'Çevrimdışı'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === rel.peer.userId}
                              onClick={() => void handleInviteFriend(rel.peer.userId, rel.peer.name)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--p-text-strong)] transition hover:brightness-110 disabled:opacity-50 cursor-pointer"
                            >
                              <Send className="h-3 w-3 text-[var(--p-accent-bright)]" />
                              Partiye Davet Et
                            </button>
                            <button
                              type="button"
                              disabled={busyId === rel.id}
                              onClick={() =>
                                void handleRemove(rel.id, `${rel.peer.name} arkadaşlıktan çıkarıldı.`)
                              }
                              title="Arkadaşı kaldır"
                              aria-label="Arkadaşı kaldır"
                              className="rounded-lg p-1.5 text-[var(--p-text-subtle)] transition hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                            >
                              <UserMinus className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* TAB 2: İSTEKLER */}
              {tab === 'requests' && (
                <div className="portal-fade-up space-y-5">
                  <div className="space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--p-text-subtle)]">
                      Gelen İstekler ({data.incoming.length})
                    </div>
                    {data.incoming.length === 0 ? (
                      <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/40 px-4 py-6 text-center text-xs text-[var(--p-text-muted)]">
                        Bekleyen gelen arkadaşlık isteği yok.
                      </div>
                    ) : (
                      data.incoming.map((req) => {
                        const av =
                          MP_AVATAR_OPTIONS.find((a) => a.id === req.peer.avatarId)?.emoji ?? '🎭';
                        return (
                          <div
                            key={req.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/65 px-4 py-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--p-border-strong)] bg-[var(--p-surface-3)] text-base">
                                {av}
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-sm font-semibold text-[var(--p-text-strong)]">
                                    {req.peer.name}
                                  </span>
                                  {req.peer.friendCode && (
                                    <span className="font-mono-num text-[11px] text-[var(--p-text-subtle)]">
                                      {req.peer.friendCode}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[var(--p-text-muted)]">
                                  {req.peer.title} • {req.peer.elo} ELO
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => void handleAccept(req.id, req.peer.name)}
                                className="btn-primary-cta rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                              >
                                Kabul Et
                              </button>
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => void handleRemove(req.id, 'İstek reddedildi.')}
                                className="rounded-lg border border-[var(--p-border)] bg-transparent px-3 py-1.5 text-xs font-medium text-[var(--p-text-muted)] transition hover:bg-[var(--p-ghost-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
                              >
                                Reddet
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--p-text-subtle)]">
                      Giden İstekler ({data.outgoing.length})
                    </div>
                    {data.outgoing.length === 0 ? (
                      <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/40 px-4 py-5 text-center text-xs text-[var(--p-text-muted)]">
                        Gönderilmiş bekleyen istek yok.
                      </div>
                    ) : (
                      data.outgoing.map((req) => {
                        const av =
                          MP_AVATAR_OPTIONS.find((a) => a.id === req.peer.avatarId)?.emoji ?? '🎭';
                        return (
                          <div
                            key={req.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/55 px-4 py-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span>{av}</span>
                              <span className="truncate text-xs font-semibold text-[var(--p-text-strong)]">
                                {req.peer.name}
                              </span>
                              {req.peer.friendCode && (
                                <span className="font-mono-num text-[11px] text-[var(--p-text-subtle)]">
                                  {req.peer.friendCode}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => void handleRemove(req.id, 'Giden istek iptal edildi.')}
                              className="rounded-lg border border-[var(--p-border)] px-3 py-1 text-[11px] font-medium text-[var(--p-text-muted)] transition hover:bg-[var(--p-ghost-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
                            >
                              İptal Et
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: ARKADAŞ EKLE */}
              {tab === 'add' && (
                <div className="portal-fade-up space-y-4">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--p-text-subtle)]" />
                    <input
                      type="search"
                      name="sun_friend_search"
                      autoComplete="off"
                      data-lpignore="true"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Oyuncu adı veya #kod ile ara (ör. Kadir veya #4821)..."
                      className="h-11 w-full rounded-xl border border-[var(--p-border)] bg-[var(--p-input)] pl-10 pr-4 text-xs text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)] outline-none transition hover:bg-[var(--p-input-hover)] focus:border-[var(--p-border-strong)]"
                    />
                  </div>

                  {searchQuery.trim().length < 2 ? (
                    <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/40 px-6 py-10 text-center text-xs text-[var(--p-text-muted)]">
                      Aramak için en az 2 karakter yaz. Kendi kodunu üstten kopyalayıp arkadaşlarınla paylaşabilirsin.
                    </div>
                  ) : searching ? (
                    <div className="py-8 text-center text-xs text-[var(--p-text-muted)]">
                      Oyuncular aranıyor...
                    </div>
                  ) : searchResults.length === 0 ? (
                    <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/40 px-6 py-8 text-center text-xs text-[var(--p-text-muted)]">
                      &ldquo;{searchQuery}&rdquo; ile eşleşen oyuncu bulunamadı.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {searchResults.map((p) => {
                        const relState = existingPeerStatus.get(p.userId);
                        const av = MP_AVATAR_OPTIONS.find((a) => a.id === p.avatarId)?.emoji ?? '🎭';
                        return (
                          <div
                            key={p.userId}
                            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--p-border)] bg-[var(--p-surface-2)]/65 px-4 py-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--p-border-strong)] bg-[var(--p-surface-3)] text-base">
                                {av}
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-sm font-semibold text-[var(--p-text-strong)]">
                                    {p.name}
                                  </span>
                                  {p.friendCode && (
                                    <span className="font-mono-num text-[11px] text-[var(--p-accent-bright)]">
                                      {p.friendCode}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[var(--p-text-muted)]">
                                  {p.title} • {p.elo} ELO
                                </div>
                              </div>
                            </div>

                            {relState === 'friend' ? (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-400">
                                <UserCheck className="h-3.5 w-3.5" />
                                Arkadaşın
                              </span>
                            ) : relState === 'outgoing' ? (
                              <span className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-3)] px-3 py-1.5 text-[11px] font-medium text-[var(--p-text-muted)]">
                                İstek Gönderildi
                              </span>
                            ) : relState === 'incoming' ? (
                              <button
                                type="button"
                                onClick={() => setTab('requests')}
                                className="rounded-lg border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--p-accent-bright)] cursor-pointer"
                              >
                                İsteği Gör
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyId === p.userId}
                                onClick={() => void handleSendRequest(p)}
                                className="btn-primary-cta inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                              >
                                <UserPlus className="h-3.5 w-3.5" />
                                İstek Gönder
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
