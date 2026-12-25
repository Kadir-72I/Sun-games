import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  Gamepad2,
  Globe,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
  UserPlus,
} from 'lucide-react';
import { loadMpProfile, updateMpProfile } from '../engine/mpProfile';
import { syncSavesFromCloud } from '../engine/storage';
import { getSupabaseClient } from '../engine/supabaseClient';
import { syncCloudProfile } from '../engine/supabaseDirectory';
import { GAME_REGISTRY } from '../games/registry';
import { PORTAL_THEMES, usePortalTheme } from './portalTheme';
import { SnowfallCanvas } from './SnowfallCanvas';
import { SunMark } from './SunGamesPortal';

interface AuthScreenProps {
  onAuthenticated: (email: string) => void;
}

export function translateAuthError(rawMessage: string): string {
  const m = rawMessage.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-posta veya şifre hatalı.';
  if (m.includes('user already registered') || m.includes('already been registered')) {
    return 'Bu e-posta zaten kayıtlı. Giriş Yap sekmesini dene.';
  }
  if (m.includes('email not confirmed')) {
    return 'E-posta adresin henüz doğrulanmamış. Gelen kutundaki onay linkine tıkla.';
  }
  if (m.includes('password should be at least')) return 'Şifre en az 6 karakter olmalı.';
  if (m.includes('rate limit') || m.includes('too many requests')) {
    return 'Çok fazla deneme yapıldı. Lütfen biraz bekleyip tekrar dene.';
  }
  if (m.includes('invalid email') || m.includes('unable to validate email')) {
    return 'Lütfen geçerli bir e-posta adresi gir.';
  }
  return rawMessage;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [theme, setTheme] = usePortalTheme();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [displayName, setDisplayName] = useState(() => {
    const cur = loadMpProfile().name;
    return cur && cur !== 'Oyuncu' ? cur : '';
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'error' | 'success' | 'info' } | null>(null);

  const isSnow = theme === 'winter-snow';
  const featuredCovers = GAME_REGISTRY.filter((g) => g.coverImage).slice(0, 4);

  const switchMode = (next: 'login' | 'signup') => {
    setMode(next);
    setFeedback(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) {
      setFeedback({ text: 'Bulut kimlik servisi şu an yapılandırılmamış.', tone: 'error' });
      return;
    }

    const cleanEmail = email.trim();
    const cleanName = displayName.trim();

    if (mode === 'signup') {
      if (cleanName.length < 2) {
        setFeedback({ text: 'Oyuncu adı en az 2 karakter olmalı.', tone: 'error' });
        return;
      }
      if (password !== confirmPassword) {
        setFeedback({ text: 'Şifreler eşleşmiyor.', tone: 'error' });
        return;
      }
    }

    setBusy(true);
    setFeedback(null);
    try {
      if (mode === 'signup') {
        const { data, error } = await client.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { display_name: cleanName } },
        });
        if (error) {
          setFeedback({ text: translateAuthError(error.message), tone: 'error' });
          return;
        }
        updateMpProfile({ name: cleanName });

        if (!data.session) {
          setFeedback({
            text: 'Hesabın oluşturuldu! E-postana gelen doğrulama linkine tıkladıktan sonra giriş yapabilirsin.',
            tone: 'info',
          });
          setMode('login');
          return;
        }

        await syncCloudProfile(loadMpProfile());
        await syncSavesFromCloud();
        onAuthenticated(data.user?.email ?? cleanEmail);
      } else {
        const { data, error } = await client.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          setFeedback({ text: translateAuthError(error.message), tone: 'error' });
          return;
        }
        const nick = String(data.user?.user_metadata?.display_name ?? '').trim();
        if (nick) updateMpProfile({ name: nick });
        await syncCloudProfile(loadMpProfile());
        await syncSavesFromCloud();
        onAuthenticated(data.user?.email ?? cleanEmail);
      }
    } catch {
      setFeedback({ text: 'Bağlantı kurulamadı. İnternet bağlantını kontrol edip tekrar dene.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-x-hidden bg-[var(--p-bg)] text-[var(--p-text)] transition-colors duration-200">
      <SnowfallCanvas enabled theme={theme} />

      {/* Soft festive radial ambient glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background: isSnow
            ? 'radial-gradient(circle at 18% 20%, rgba(220,38,38,0.10), transparent 45%), radial-gradient(circle at 82% 80%, rgba(220,38,38,0.08), transparent 42%)'
            : 'radial-gradient(circle at 16% 18%, rgba(220,38,38,0.28), transparent 44%), radial-gradient(circle at 85% 78%, rgba(255,255,255,0.08), transparent 40%)',
        }}
      />

      {/* Top minimal bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-5 pt-5">
        <div className="flex items-center gap-2.5">
          <SunMark className="h-8 w-8 shrink-0" theme={theme} />
          <div className="leading-none">
            <div className="font-display text-sm font-extrabold tracking-[0.16em] text-[var(--p-text-strong)]">
              SUN GAMES
            </div>
            <div className="mt-0.5 flex items-center gap-1 font-mono-num text-[10px] font-semibold text-[var(--p-accent-bright)]">
              <Sparkles className="h-2.5 w-2.5" />
              YILBAŞI 2027 • SUNSTUDIO.COM.TR
            </div>
          </div>
        </div>

        {/* Theme switcher */}
        <div
          className="flex items-center gap-1 rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface)]/90 p-1 backdrop-blur-md"
          role="group"
          aria-label="Tema seçici"
        >
          {PORTAL_THEMES.map((t) => {
            const active = theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTheme(t.id)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  active
                    ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)] shadow-sm'
                    : 'text-[var(--p-text-muted)] hover:bg-[var(--p-surface-hover)] hover:text-[var(--p-text-strong)]'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full border"
                  style={{
                    background: `linear-gradient(135deg, ${t.swatchBg} 50%, ${t.swatchAccent} 50%)`,
                    borderColor: active ? 'currentColor' : 'rgba(128,128,128,0.45)',
                  }}
                />
                {t.name}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main split layout */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-10 px-5 py-8 lg:flex-row lg:items-center lg:justify-between lg:gap-14">
        {/* Left Hero Showcase */}
        <section className="hidden w-full max-w-xl flex-col gap-6 lg:flex">
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] px-3.5 py-1 text-xs font-bold text-[var(--p-text-strong)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--p-accent-bright)]" />
            Tek Hesap • Bulut Kayıt • Çoklu Sunucu
          </div>

          <div className="space-y-3">
            <h1 className="font-display text-4xl font-extrabold leading-[1.1] tracking-tight text-[var(--p-text-strong)] xl:text-[42px]">
              Oyun kütüphanen <br />
              <span className="text-[var(--p-accent)]">her cihazda</span> seninle.
            </h1>
            <p className="max-w-lg text-sm leading-relaxed text-[var(--p-text-muted)]">
              Sun Games hesabınla giriş yap; tüm oyun ilerlemelerin, ELO puanın, başarımların ve
              silah skinlerin otomatik olarak Supabase bulutuna kaydedilsin.
            </p>
          </div>

          {/* 3 Feature cards */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)]/85 p-3.5 backdrop-blur-md">
              <Cloud className="mb-2 h-4 w-4 text-[var(--p-accent)]" />
              <div className="text-xs font-bold text-[var(--p-text-strong)]">Bulut Kayıt</div>
              <p className="mt-1 text-[11px] leading-snug text-[var(--p-text-muted)]">
                Yalnızca hesabına özel şifreli bulut senkronizasyonu.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)]/85 p-3.5 backdrop-blur-md">
              <Gamepad2 className="mb-2 h-4 w-4 text-[var(--p-accent)]" />
              <div className="text-xs font-bold text-[var(--p-text-strong)]">
                {GAME_REGISTRY.length} Özel Oyun
              </div>
              <p className="mt-1 text-[11px] leading-snug text-[var(--p-text-muted)]">
                SUN STRIKE 2, Among Sun, Monopoly ve daha fazlası.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--p-border)] bg-[var(--p-surface)]/85 p-3.5 backdrop-blur-md">
              <Globe className="mb-2 h-4 w-4 text-[var(--p-accent)]" />
              <div className="text-xs font-bold text-[var(--p-text-strong)]">P2P &amp; Ev PC</div>
              <p className="mt-1 text-[11px] leading-snug text-[var(--p-text-muted)]">
                Render, Ev sunucusu ve WebRTC P2P ile minimum ping.
              </p>
            </div>
          </div>

          {/* Mini game cover strip */}
          {featuredCovers.length > 0 && (
            <div className="grid grid-cols-4 gap-2.5 pt-1">
              {featuredCovers.map((g) => (
                <div
                  key={g.id}
                  className="group relative overflow-hidden rounded-lg border border-[var(--p-border)] bg-[var(--p-surface-2)] shadow-md"
                >
                  <img
                    src={g.coverImage}
                    alt={g.title}
                    className="h-20 w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2 pb-1.5 pt-4">
                    <div className="truncate text-[10px] font-bold text-white">{g.title}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right Auth Card */}
        <section className="w-full max-w-[430px] shrink-0">
          <div className="relative overflow-hidden rounded-2xl border border-[var(--p-border-strong)] bg-[var(--p-surface)]/95 shadow-[0_24px_70px_rgba(0,0,0,0.45)] backdrop-blur-xl">
            {/* Festive top accent bar */}
            <div
              className="h-1.5 w-full"
              style={{
                background: 'linear-gradient(90deg, #dc2626 0%, #ffffff 50%, #dc2626 100%)',
              }}
            />

            <div className="p-6 sm:p-7">
              <div className="mb-5 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--p-accent-border)] bg-[var(--p-accent-soft)] shadow-inner">
                  {mode === 'login' ? (
                    <LogIn className="h-6 w-6 text-[var(--p-accent-bright)]" />
                  ) : (
                    <UserPlus className="h-6 w-6 text-[var(--p-accent-bright)]" />
                  )}
                </div>
                <h2 className="font-display text-xl font-extrabold text-[var(--p-text-strong)]">
                  {mode === 'login' ? 'Tekrar Hoş Geldin!' : 'Sun Games Hesabı Oluştur'}
                </h2>
                <p className="mt-1 text-xs text-[var(--p-text-muted)]">
                  {mode === 'login'
                    ? 'Devam etmek ve bulut kayıtlarını yüklemek için giriş yap.'
                    : 'Kayıt ol, tüm oyun ilerlemelerin bulutta güvende kalsın.'}
                </p>
              </div>

              {/* Mode Switch Tabs */}
              <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[var(--p-border)] bg-[var(--p-input)] p-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)] shadow-sm'
                      : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Giriş Yap
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-[var(--p-accent)] text-[var(--p-accent-text)] shadow-sm'
                      : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Kayıt Ol
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'signup' && (
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--p-text-muted)]">
                      Oyuncu Adı (Nickname)
                    </span>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--p-text-subtle)]" />
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Örn: Kadir"
                        maxLength={24}
                        required
                        autoComplete="nickname"
                        className="w-full rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-input)] py-2.5 pl-9 pr-3 text-xs text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)]/70 outline-none transition focus:border-[var(--p-accent)]"
                      />
                    </div>
                  </label>
                )}

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--p-text-muted)]">
                    E-posta Adresi
                  </span>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--p-text-subtle)]" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ornek@mail.com"
                      required
                      autoComplete="email"
                      className="w-full rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-input)] py-2.5 pl-9 pr-3 text-xs text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)]/70 outline-none transition focus:border-[var(--p-accent)]"
                    />
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--p-text-muted)]">
                    Şifre
                  </span>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--p-text-subtle)]" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="En az 6 karakter"
                      minLength={6}
                      required
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      className="w-full rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-input)] py-2.5 pl-9 pr-10 text-xs text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)]/70 outline-none transition focus:border-[var(--p-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--p-text-subtle)] hover:text-[var(--p-text-strong)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </label>

                {mode === 'signup' && (
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--p-text-muted)]">
                      Şifre Tekrar
                    </span>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--p-text-subtle)]" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Şifreni tekrar yaz"
                        minLength={6}
                        required
                        autoComplete="new-password"
                        className="w-full rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-input)] py-2.5 pl-9 pr-3 text-xs text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)]/70 outline-none transition focus:border-[var(--p-accent)]"
                      />
                    </div>
                  </label>
                )}

                {feedback && (
                  <div
                    role="alert"
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium ${
                      feedback.tone === 'error'
                        ? 'border-rose-500/45 bg-rose-500/12 text-rose-200'
                        : feedback.tone === 'info'
                          ? 'border-amber-400/45 bg-amber-500/12 text-amber-200'
                          : 'border-emerald-500/45 bg-emerald-500/12 text-emerald-200'
                    }`}
                  >
                    {feedback.tone !== 'error' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
                    <span>{feedback.text}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--p-accent)] py-2.5 text-xs font-extrabold text-[var(--p-accent-text)] shadow-lg shadow-red-950/30 transition hover:brightness-110 disabled:opacity-55 cursor-pointer"
                >
                  {busy
                    ? 'Bağlanıyor...'
                    : mode === 'login'
                      ? 'Giriş Yap ve Oyna'
                      : 'Hesap Oluştur ve Başla'}
                  {!busy && <ArrowRight className="h-4 w-4" />}
                </button>
              </form>

              <div className="mt-5 flex items-center justify-center gap-1.5 border-t border-[var(--p-border)] pt-4 text-[11px] text-[var(--p-text-muted)]">
                <Cloud className="h-3.5 w-3.5 text-emerald-400" />
                <span>Bulut kayıt yalnızca giriş yapılmış hesaplarda aktif olur.</span>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
