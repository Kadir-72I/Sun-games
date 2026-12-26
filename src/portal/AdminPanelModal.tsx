import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Megaphone,
  Monitor,
  RefreshCw,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { buildApiUrl } from '../engine/mpUtils';

interface AdminStatusPayload {
  ok: boolean;
  uptimeSec: number;
  memoryMb: number;
  nodeVersion: string;
  activeConnections: number;
  uniqueIps: number;
  visitorCount: number;
  clients: Array<{ id: number; ip: string; device: string; game: string; durationSec: number }>;
  rooms: Array<{
    code: string;
    game: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    inGame: boolean;
  }>;
  announcement: { text: string; createdAt: number; expiresAt: number } | null;
}

interface AdminPanelModalProps {
  onClose: () => void;
  onAnnouncementChange?: (text: string | null) => void;
}

const ADMIN_PW_KEY = 'sun-games:v1:admin-pw';

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}sa ${m}dk`;
  if (m > 0) return `${m}dk ${s}sn`;
  return `${s}sn`;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  onClose,
  onAnnouncementChange,
}) => {
  const [password, setPassword] = useState(() => {
    try {
      return sessionStorage.getItem(ADMIN_PW_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [pwInput, setPwInput] = useState('');
  const [data, setData] = useState<AdminStatusPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [announceText, setAnnounceText] = useState('');
  const [announceMins, setAnnounceMins] = useState(30);
  const [announceMsg, setAnnounceMsg] = useState<string | null>(null);

  const fetchStatus = useCallback(async (pw: string) => {
    if (!pw) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(buildApiUrl('/api/admin/status'), {
        headers: { 'x-admin-password': pw },
        cache: 'no-store',
      });
      if (res.status === 503) {
        setError('Admin paneli devre dışı (sunucuda ADMIN_PASSWORD tanımlı değil).');
        setData(null);
        setPassword('');
        try {
          sessionStorage.removeItem(ADMIN_PW_KEY);
        } catch {
          // ignore
        }
        return;
      }
      if (res.status === 401) {
        setError('Admin şifresi hatalı.');
        setData(null);
        setPassword('');
        try {
          sessionStorage.removeItem(ADMIN_PW_KEY);
        } catch {
          // ignore
        }
        return;
      }
      if (!res.ok) {
        setError('Sunucu yanıt vermedi.');
        return;
      }
      const json = (await res.json()) as AdminStatusPayload;
      setData(json);
      onAnnouncementChange?.(json.announcement?.text ?? null);
    } catch {
      setError('Sunucuya bağlanılamadı.');
    } finally {
      setLoading(false);
    }
  }, [onAnnouncementChange]);

  useEffect(() => {
    if (!password) return;
    void fetchStatus(password);
    const id = window.setInterval(() => {
      if (!document.hidden) void fetchStatus(password);
    }, 3000);
    return () => window.clearInterval(id);
  }, [password, fetchStatus]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pwInput.trim();
    if (!cleaned) return;
    setPassword(cleaned);
    try {
      sessionStorage.setItem(ADMIN_PW_KEY, cleaned);
    } catch {
      // ignore
    }
  };

  const handleSendAnnouncement = async (clear = false) => {
    if (!password) return;
    setAnnounceMsg(null);
    try {
      const res = await fetch(buildApiUrl('/api/admin/announce'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-password': password,
        },
        body: JSON.stringify({
          text: clear ? '' : announceText.trim(),
          durationMinutes: announceMins,
        }),
      });
      if (res.ok) {
        setAnnounceMsg(clear ? 'Duyuru temizlendi.' : 'Canlı duyuru tüm oyunculara gönderildi!');
        if (!clear) setAnnounceText('');
        void fetchStatus(password);
      } else {
        setAnnounceMsg('Duyuru gönderilemedi.');
      }
    } catch {
      setAnnounceMsg('Sunucu hatası.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--p-backdrop)] p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[var(--p-border-strong)] bg-[var(--p-surface)] text-[var(--p-text)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--p-border)] bg-[var(--p-surface-2)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-[var(--p-accent)]" />
            <div>
              <h2 className="text-sm font-extrabold tracking-wide text-[var(--p-text-strong)]">
                SUN STUDIO — WEB ADMİN PANELİ
              </h2>
              <p className="text-[11px] text-[var(--p-text-muted)]">
                Canlı bağlı cihazlar, açık odalar ve küresel duyuru yönetimi
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {password && (
              <button
                type="button"
                onClick={() => void fetchStatus(password)}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--p-border)] bg-[var(--p-surface-3)] px-2.5 py-1 text-xs font-semibold text-[var(--p-text)] hover:border-[var(--p-accent-border)] cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Yenile
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-[var(--p-text-muted)] hover:bg-[var(--p-surface-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
              aria-label="Kapat"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!password || !data ? (
            <form onSubmit={handleLogin} className="mx-auto max-w-sm space-y-3 py-6 text-center">
              <Shield className="mx-auto h-10 w-10 text-[var(--p-accent)]" />
              <div className="text-base font-bold text-[var(--p-text-strong)]">Admin Girişi</div>
              <p className="text-xs text-[var(--p-text-muted)]">
                Sunucu ortam değişkeninde tanımlı <code className="rounded bg-[var(--p-input)] px-1">ADMIN_PASSWORD</code> şifresini gir.
              </p>
              <input
                type="password"
                value={pwInput}
                onChange={(e) => setPwInput(e.target.value)}
                placeholder="Admin şifresi..."
                className="w-full rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-3 py-2 text-sm text-[var(--p-text)] outline-none focus:border-[var(--p-accent)]"
              />
              {error && <div className="text-xs font-bold text-rose-400">{error}</div>}
              <button
                type="submit"
                className="w-full rounded-md bg-[var(--p-accent)] px-4 py-2 text-sm font-extrabold text-[var(--p-accent-text)] hover:brightness-110 cursor-pointer"
              >
                Panele Gir
              </button>
            </form>
          ) : (
            <>
              {/* Metrics Row */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[var(--p-text-muted)]">
                    <Monitor className="h-3.5 w-3.5 text-[var(--p-accent)]" /> Bağlı PC
                  </div>
                  <div className="mt-1 font-mono text-2xl font-black text-[var(--p-text-strong)]">
                    {data.uniqueIps}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[var(--p-text-muted)]">
                    <Users className="h-3.5 w-3.5 text-emerald-400" /> Aktif WS / Oda
                  </div>
                  <div className="mt-1 font-mono text-2xl font-black text-[var(--p-text-strong)]">
                    {data.activeConnections} / {data.rooms.length}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[var(--p-text-muted)]">
                    <Activity className="h-3.5 w-3.5 text-amber-400" /> Çalışma Süresi
                  </div>
                  <div className="mt-1 font-mono text-xl font-black text-[var(--p-text-strong)]">
                    {formatUptime(data.uptimeSec)}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-3">
                  <div className="text-[10px] font-bold uppercase text-[var(--p-text-muted)]">RAM / Node</div>
                  <div className="mt-1 font-mono text-xl font-black text-[var(--p-text-strong)]">
                    {data.memoryMb} MB
                  </div>
                  <div className="text-[10px] text-[var(--p-text-subtle)]">{data.nodeVersion}</div>
                </div>
              </div>

              {/* Global Announcement Broadcast */}
              <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--p-text-strong)]">
                  <Megaphone className="h-4 w-4 text-[var(--p-accent)]" /> Canlı Duyuru Yayınla
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={announceText}
                    onChange={(e) => setAnnounceText(e.target.value)}
                    placeholder="Ör: 15:00'da 5v5 SUN STRIKE 2 turnuvası başlıyor!"
                    className="flex-1 rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-3 py-1.5 text-xs text-[var(--p-text)] outline-none"
                  />
                  <select
                    value={announceMins}
                    onChange={(e) => setAnnounceMins(Number(e.target.value))}
                    className="rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-2.5 py-1.5 text-xs text-[var(--p-text)] outline-none"
                  >
                    <option value={10}>10 dk</option>
                    <option value={30}>30 dk</option>
                    <option value={120}>2 saat</option>
                    <option value={1440}>24 saat</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleSendAnnouncement(false)}
                    className="rounded-md bg-[var(--p-accent)] px-4 py-1.5 text-xs font-extrabold text-[var(--p-accent-text)] hover:brightness-110 cursor-pointer"
                  >
                    Yayınla
                  </button>
                  {data.announcement && (
                    <button
                      type="button"
                      onClick={() => void handleSendAnnouncement(true)}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Sil
                    </button>
                  )}
                </div>
                {data.announcement && (
                  <div className="rounded border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
                    Aktif Duyuru: <strong>{data.announcement.text}</strong>
                  </div>
                )}
                {announceMsg && <div className="text-[11px] font-bold text-emerald-400">{announceMsg}</div>}
              </div>

              {/* Connected Clients Table */}
              <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-4">
                <div className="mb-2 text-xs font-extrabold uppercase tracking-wider text-[var(--p-text-strong)]">
                  Aktif Bağlı Bilgisayarlar / Cihazlar ({data.clients.length})
                </div>
                {data.clients.length === 0 ? (
                  <div className="py-3 text-center text-xs text-[var(--p-text-muted)]">
                    Şu an bağlı oyun istemcisi yok.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--p-border)] text-[10px] uppercase text-[var(--p-text-muted)]">
                        <tr>
                          <th className="py-1.5 pr-3">IP Adresi</th>
                          <th className="py-1.5 pr-3">Cihaz</th>
                          <th className="py-1.5 pr-3">Oyun / Kanal</th>
                          <th className="py-1.5 text-right">Süre</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.clients.map((c) => (
                          <tr key={c.id} className="border-b border-[var(--p-border)]/50">
                            <td className="py-1.5 pr-3 font-mono font-semibold text-[var(--p-text-strong)]">{c.ip}</td>
                            <td className="py-1.5 pr-3 text-[var(--p-text-muted)]">{c.device}</td>
                            <td className="py-1.5 pr-3 font-bold text-[var(--p-accent-bright)]">{c.game}</td>
                            <td className="py-1.5 text-right font-mono text-[var(--p-text-muted)]">{formatUptime(c.durationSec)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Active Rooms Table */}
              <div className="rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] p-4">
                <div className="mb-2 text-xs font-extrabold uppercase tracking-wider text-[var(--p-text-strong)]">
                  Açık Odalar ({data.rooms.length})
                </div>
                {data.rooms.length === 0 ? (
                  <div className="py-3 text-center text-xs text-[var(--p-text-muted)]">
                    Şu an açık oda yok.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {data.rooms.map((r) => (
                      <div
                        key={`${r.game}_${r.code}`}
                        className="flex items-center justify-between rounded border border-[var(--p-border)] bg-[var(--p-surface-3)] px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-bold text-[var(--p-text-strong)]">
                            [{r.code}] {r.game.toUpperCase()}
                          </div>
                          <div className="text-[11px] text-[var(--p-text-muted)]">
                            Kurucu: {r.hostName}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono font-bold text-[var(--p-text-strong)]">
                            {r.playerCount}/{r.maxPlayers}
                          </div>
                          <div className={`text-[10px] font-bold ${r.inGame ? 'text-rose-400' : 'text-emerald-400'}`}>
                            {r.inGame ? 'MAÇTA' : 'LOBİDE'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
