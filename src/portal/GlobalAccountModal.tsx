import React, { useEffect, useState } from 'react';
import { Cloud, LogIn, LogOut, RefreshCw, User, UserPlus, X } from 'lucide-react';
import { loadMpProfile, updateMpProfile } from '../engine/mpProfile';
import { syncSavesFromCloud } from '../engine/storage';
import { getSupabaseClient, isSupabaseConfigured } from '../engine/supabaseClient';
import { syncCloudProfile } from '../engine/supabaseDirectory';

interface GlobalAccountModalProps {
  onClose: () => void;
}

export const GlobalAccountModal: React.FC<GlobalAccountModalProps> = ({ onClose }) => {
  const configured = isSupabaseConfigured();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState(() => loadMpProfile().name || '');
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    void client.auth.getUser().then(({ data }) => {
      if (data.user && !data.user.is_anonymous && data.user.email) {
        setUserEmail(data.user.email);
      }
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) return;
    setBusy(true);
    setMsg(null);
    try {
      if (mode === 'signup') {
        const { data, error } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: displayName.trim() || 'Oyuncu' } },
        });
        if (error) {
          setMsg({ text: error.message, ok: false });
          return;
        }
        if (displayName.trim()) {
          updateMpProfile({ name: displayName.trim() });
        }
        await syncCloudProfile(loadMpProfile());
        await syncSavesFromCloud();
        setUserEmail(data.user?.email ?? email.trim());
        setMsg({ text: 'Hesabın oluşturuldu ve buluta eşitlendi.', ok: true });
      } else {
        const { data, error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setMsg({ text: error.message, ok: false });
          return;
        }
        const nick = String(data.user?.user_metadata?.display_name ?? '').trim();
        if (nick) updateMpProfile({ name: nick });
        await syncCloudProfile(loadMpProfile());
        await syncSavesFromCloud();
        setUserEmail(data.user?.email ?? email.trim());
        setMsg({ text: 'Giriş başarılı — profilin eşitlendi.', ok: true });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setMsg(null);
    try {
      await syncCloudProfile(loadMpProfile());
      await syncSavesFromCloud();
      setMsg({ text: 'Profil ve oyun kayıtların bulutla eşitlendi.', ok: true });
    } catch {
      setMsg({ text: 'Eşitleme sırasında bir sorun oluştu.', ok: false });
    } finally {
      setSyncing(false);
    }
  };

  const handleLogout = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signOut();
    setUserEmail(null);
    onClose();
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--p-backdrop)] p-4 backdrop-blur-sm"
    >
      <div className="portal-fade-up w-full max-w-[420px] overflow-hidden rounded-2xl border border-[var(--p-border-strong)] bg-[var(--p-surface)] text-[var(--p-text)] shadow-2xl shadow-black/60">
        {/* Clean Header */}
        <div className="flex items-center justify-between border-b border-[var(--p-border)] bg-[var(--p-footer)] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] text-[var(--p-accent-bright)]">
              <Cloud className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-[var(--p-text-strong)]">
                Sun Games Hesabı
              </h2>
              <p className="text-[11px] text-[var(--p-text-muted)]">
                Tüm cihazlarda tek profil ve bulut kayıt
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="rounded-lg p-1.5 text-[var(--p-text-muted)] transition hover:bg-[var(--p-ghost-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6">
          {!configured ? (
            <div className="space-y-3 text-xs text-[var(--p-text-muted)]">
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-amber-400">
                <strong>Bulut hesap servisi henüz bağlanmadı.</strong> Tüm cihazlarda senkronizasyon için
                ortam değişkenlerine <code>VITE_SUPABASE_URL</code> ve <code>VITE_SUPABASE_ANON_KEY</code>{' '}
                anahtarlarını ekleyebilirsin.
              </div>
              <p>Şimdilik profilin ve oyun kayıtların bu tarayıcıda yerel olarak saklanıyor.</p>
            </div>
          ) : userEmail ? (
            <div className="text-center">
              {/* Centered Minimal Avatar Ring */}
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[var(--p-border-strong)] bg-[var(--p-surface-2)] ring-4 ring-[var(--p-surface-3)]/50">
                <User className="h-7 w-7 text-[var(--p-accent-bright)]" />
              </div>

              <div className="mt-4">
                <div className="font-display text-xl font-bold tracking-tight text-[var(--p-text-strong)]">
                  {loadMpProfile().name}
                </div>
                <div className="mt-0.5 text-xs text-[var(--p-text-muted)]">{userEmail}</div>
              </div>

              <div className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-[var(--p-text-muted)]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <span>Bulut senkronizasyonu aktif</span>
              </div>

              {msg && (
                <div
                  className={`mt-3 text-xs font-medium ${
                    msg.ok ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {msg.text}
                </div>
              )}

              {/* Clear Primary vs Subtle Secondary Action Pair */}
              <div className="mt-6 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSyncNow()}
                  className="btn-primary-cta inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold disabled:opacity-55 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Eşitleniyor...' : 'Şimdi Eşitle'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface-2)] px-4 py-2.5 text-xs font-semibold text-[var(--p-text-strong)] transition hover:bg-[var(--p-surface-hover)] cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5 text-[var(--p-text-muted)]" />
                  Çıkış Yap
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="flex items-center gap-5 border-b border-[var(--p-border)]">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className={`relative inline-flex items-center gap-1.5 pb-2.5 text-xs font-semibold transition cursor-pointer ${
                    mode === 'login'
                      ? 'text-[var(--p-text-strong)]'
                      : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5" /> Giriş Yap
                  {mode === 'login' && (
                    <span className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[var(--p-accent)]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className={`relative inline-flex items-center gap-1.5 pb-2.5 text-xs font-semibold transition cursor-pointer ${
                    mode === 'signup'
                      ? 'text-[var(--p-text-strong)]'
                      : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" /> Kayıt Ol
                  {mode === 'signup' && (
                    <span className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[var(--p-accent)]" />
                  )}
                </button>
              </div>

              {mode === 'signup' && (
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Oyuncu Adı"
                  required
                  className="w-full rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] px-3 py-2.5 text-xs text-[var(--p-text-strong)] outline-none focus:border-[var(--p-border-strong)]"
                />
              )}
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="E-posta adresi"
                required
                className="w-full rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] px-3 py-2.5 text-xs text-[var(--p-text-strong)] outline-none focus:border-[var(--p-border-strong)]"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Şifre (en az 6 karakter)"
                minLength={6}
                required
                className="w-full rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] px-3 py-2.5 text-xs text-[var(--p-text-strong)] outline-none focus:border-[var(--p-border-strong)]"
              />
              {msg && (
                <div className={`text-xs font-medium ${msg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {msg.text}
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="btn-primary-cta w-full rounded-lg py-2.5 text-xs font-semibold disabled:opacity-55 cursor-pointer"
              >
                {busy ? 'İşleniyor...' : mode === 'login' ? 'Giriş Yap' : 'Hesap Oluştur'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
