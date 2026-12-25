import React, { useEffect, useState } from 'react';
import { Cloud, LogIn, LogOut, User, UserPlus, X } from 'lucide-react';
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
        setMsg({ text: 'Global hesap oluşturuldu ve buluta eşitlendi!', ok: true });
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
        setMsg({ text: 'Giriş başarılı — profilin eşitlendi!', ok: true });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signOut();
    setUserEmail(null);
    setMsg({ text: 'Oturum kapatıldı.', ok: true });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--p-backdrop)] p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-[var(--p-border-strong)] bg-[var(--p-surface)] text-[var(--p-text)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--p-border)] bg-[var(--p-surface-2)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-[var(--p-accent)]" />
            <div>
              <h2 className="text-sm font-extrabold text-[var(--p-text-strong)]">
                GLOBAL HESAP (SUPABASE)
              </h2>
              <p className="text-[11px] text-[var(--p-text-muted)]">
                Okul ve ev bilgisayarlarında tek profil &amp; bulut ELO
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--p-text-muted)] hover:bg-[var(--p-surface-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {!configured ? (
            <div className="space-y-3 text-xs text-[var(--p-text-muted)]">
              <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-amber-200">
                <strong>Supabase henüz bağlanmadı.</strong> Global hesapların tüm cihazlarda çalışması için
                Render / sunucu ortam değişkenlerine şu 2 anahtarı eklemen yeterli:
              </div>
              <pre className="overflow-x-auto rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] p-3 font-mono text-[11px] text-[var(--p-text-strong)]">
{`VITE_SUPABASE_URL=https://PROJE.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...`}
              </pre>
              <p>
                Ardından <strong>Supabase SQL Editor</strong> içinde{' '}
                <code>sun_profiles</code>, <code>sun_rooms</code> ve <code>sun_matches</code> tabloları aktif olur;
                şimdilik profilin bu tarayıcıda yerel olarak saklanıyor.
              </p>
            </div>
          ) : userEmail ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[var(--p-border-strong)] bg-[var(--p-surface-3)]">
                <User className="h-7 w-7 text-[var(--p-accent)]" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-[var(--p-text-strong)]">{loadMpProfile().name}</div>
                <div className="text-xs text-[var(--p-text-muted)]">{userEmail}</div>
              </div>
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void syncCloudProfile(loadMpProfile()).then(() => setMsg({ text: 'Profil bulutla eşitlendi!', ok: true }))}
                  className="rounded-md bg-[var(--p-accent)] px-4 py-2 text-xs font-extrabold text-[var(--p-accent-text)] hover:brightness-110 cursor-pointer"
                >
                  Şimdi Eşitle
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" /> Çıkış Yap
                </button>
              </div>
              {msg && (
                <div className={`text-xs font-bold ${msg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {msg.text}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-1 rounded-md border border-[var(--p-border)] bg-[var(--p-input)] p-1">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded py-1.5 text-xs font-bold cursor-pointer ${
                    mode === 'login' ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)]' : 'text-[var(--p-text-muted)]'
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5" /> Giriş Yap
                </button>
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded py-1.5 text-xs font-bold cursor-pointer ${
                    mode === 'signup' ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)]' : 'text-[var(--p-text-muted)]'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" /> Kayıt Ol
                </button>
              </div>

              {mode === 'signup' && (
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Oyuncu Adı (Nickname)"
                  required
                  className="w-full rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-3 py-2 text-xs text-[var(--p-text)] outline-none"
                />
              )}
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="E-posta adresi"
                required
                className="w-full rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-3 py-2 text-xs text-[var(--p-text)] outline-none"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Şifre (en az 6 karakter)"
                minLength={6}
                required
                className="w-full rounded-md border border-[var(--p-border-strong)] bg-[var(--p-input)] px-3 py-2 text-xs text-[var(--p-text)] outline-none"
              />
              {msg && (
                <div className={`text-xs font-bold ${msg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {msg.text}
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-md bg-[var(--p-accent)] py-2 text-xs font-extrabold text-[var(--p-accent-text)] hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'İşleniyor...' : mode === 'login' ? 'Giriş Yap' : 'Global Hesap Oluştur'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
