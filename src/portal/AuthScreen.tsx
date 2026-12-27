import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  Sun,
  User,
} from 'lucide-react';
import { loadMpProfile, updateMpProfile } from '../engine/mpProfile';
import { syncSavesFromCloud } from '../engine/storage';
import { getSupabaseClient } from '../engine/supabaseClient';
import { syncCloudProfile } from '../engine/supabaseDirectory';
import { GAME_REGISTRY } from '../games/registry';
import { usePortalTheme, type PortalThemeId } from './portalTheme';
import { SnowfallCanvas } from './SnowfallCanvas';
import { SunMark } from './SunGamesPortal';

interface AuthScreenProps {
  onAuthenticated: (email: string) => void;
}

function pickShowcaseSecondary(genre: string, tags: string[], subtitle: string): string {
  const genreWords = new Set(
    genre
      .toLocaleLowerCase('tr')
      .split(/[\s/•-]+/)
      .filter((w) => w.length >= 2),
  );
  const distinctTag = tags.find((tag) => {
    const tagWords = tag
      .toLocaleLowerCase('tr')
      .split(/[\s/•-]+/)
      .filter((w) => w.length >= 2);
    return !tagWords.some((w) => genreWords.has(w));
  });
  if (distinctTag) return distinctTag;
  return subtitle.split('•')[0]?.trim() || '';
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
  const [slideIdx, setSlideIdx] = useState(0);

  const isSnow = theme === 'winter-snow';
  const nextTheme: PortalThemeId = isSnow ? 'christmas-red' : 'winter-snow';

  const showcaseGames = useMemo(
    () => GAME_REGISTRY.filter((g) => Boolean(g.coverImage)),
    [],
  );

  useEffect(() => {
    if (showcaseGames.length <= 1) return;
    const id = window.setInterval(() => {
      if (!document.hidden) {
        setSlideIdx((prev) => (prev + 1) % showcaseGames.length);
      }
    }, 6000);
    return () => window.clearInterval(id);
  }, [showcaseGames.length]);

  const currentShowcase = showcaseGames[slideIdx] ?? showcaseGames[0];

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
    <div className="relative flex min-h-screen w-full overflow-hidden bg-[var(--p-bg)] text-[var(--p-text)] transition-colors duration-200">
      {/* LEFT FORM PANEL */}
      <aside className="relative z-20 flex min-h-screen w-full flex-col border-r border-[var(--p-border)] bg-[var(--p-bg)] lg:w-[38%] lg:min-w-[440px] lg:max-w-[500px]">
        {/* Top Minimal Brand & Theme Bar */}
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--p-border)] px-6 sm:px-8">
          <div className="flex items-center gap-2.5">
            <SunMark className="h-7 w-7 shrink-0" theme={theme} />
            <span className="font-display text-sm font-bold tracking-[0.14em] text-[var(--p-text-strong)]">
              SUN GAMES
            </span>
          </div>

          <button
            type="button"
            onClick={() => setTheme(nextTheme)}
            title={isSnow ? 'Noel Kırmızı (Koyu) temaya geç' : 'Kar Beyazı (Açık) temaya geç'}
            aria-label={isSnow ? 'Noel Kırmızı temaya geç' : 'Kar Beyazı temaya geç'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--p-border)] bg-[var(--p-input)] text-[var(--p-text-muted)] transition hover:bg-[var(--p-ghost-hover)] hover:text-[var(--p-text-strong)] cursor-pointer"
          >
            {isSnow ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>
        </header>

        {/* Vertically Centered Form Block */}
        <div className="flex flex-1 flex-col justify-center px-7 py-10 sm:px-11">
          <div className="mx-auto w-full max-w-[360px]">
            <div className="space-y-1.5">
              <h1 className="font-display text-[28px] sm:text-[30px] font-bold tracking-tight leading-tight text-[var(--p-text-strong)]">
                {mode === 'login' ? 'Tekrar hoş geldin' : 'Hesap oluştur'}
              </h1>
              <p className="text-[13px] leading-relaxed text-[var(--p-text-muted)]">
                {mode === 'login'
                  ? 'Oyunlarına ve bulut kayıtlarına kaldığın yerden devam et.'
                  : 'Tek hesapla tüm oyun ilerlemelerin bulutta güvende kalsın.'}
              </p>
            </div>

            {/* Minimalist Underline Mode Tabs */}
            <div
              role="tablist"
              aria-label="Hesap işlemi"
              className="mt-7 flex items-center gap-6 border-b border-[var(--p-border)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`relative pb-2.5 text-[13px] font-semibold transition cursor-pointer ${
                  mode === 'login'
                    ? 'text-[var(--p-text-strong)]'
                    : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                }`}
              >
                Giriş Yap
                {mode === 'login' && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[var(--p-accent)]"
                  />
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`relative pb-2.5 text-[13px] font-semibold transition cursor-pointer ${
                  mode === 'signup'
                    ? 'text-[var(--p-text-strong)]'
                    : 'text-[var(--p-text-muted)] hover:text-[var(--p-text-strong)]'
                }`}
              >
                Kayıt Ol
                {mode === 'signup' && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[var(--p-accent)]"
                  />
                )}
              </button>
            </div>

            {/* Clean Filled Inputs Form */}
            <form key={mode} onSubmit={handleSubmit} className="portal-fade-up mt-6 space-y-4">
              {mode === 'signup' && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--p-text-muted)]">
                    Oyuncu Adı
                  </span>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--p-text-subtle)]" />
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Örn: Kadir"
                      maxLength={24}
                      required
                      autoComplete="nickname"
                      className="w-full rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] py-2.5 pl-10 pr-3.5 text-[13px] text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)] outline-none transition hover:bg-[var(--p-input-hover)] focus:border-[var(--p-border-strong)] focus:ring-2 focus:ring-[var(--p-accent-soft)]"
                    />
                  </div>
                </label>
              )}

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--p-text-muted)]">
                  E-posta Adresi
                </span>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--p-text-subtle)]" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ornek@mail.com"
                    required
                    autoComplete="email"
                    className="w-full rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] py-2.5 pl-10 pr-3.5 text-[13px] text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)] outline-none transition hover:bg-[var(--p-input-hover)] focus:border-[var(--p-border-strong)] focus:ring-2 focus:ring-[var(--p-accent-soft)]"
                  />
                </div>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--p-text-muted)]">
                  Şifre
                </span>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--p-text-subtle)]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="En az 6 karakter"
                    minLength={6}
                    required
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className="w-full rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] py-2.5 pl-10 pr-10 text-[13px] text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)] outline-none transition hover:bg-[var(--p-input-hover)] focus:border-[var(--p-border-strong)] focus:ring-2 focus:ring-[var(--p-accent-soft)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--p-text-subtle)] transition hover:text-[var(--p-text-strong)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              {mode === 'signup' && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--p-text-muted)]">
                    Şifre Tekrar
                  </span>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--p-text-subtle)]" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Şifreni tekrar yaz"
                      minLength={6}
                      required
                      autoComplete="new-password"
                      className="w-full rounded-lg border border-[var(--p-border)] bg-[var(--p-input)] py-2.5 pl-10 pr-3.5 text-[13px] text-[var(--p-text-strong)] placeholder:text-[var(--p-text-subtle)] outline-none transition hover:bg-[var(--p-input-hover)] focus:border-[var(--p-border-strong)] focus:ring-2 focus:ring-[var(--p-accent-soft)]"
                    />
                  </div>
                </label>
              )}

              {feedback && (
                <div
                  role="alert"
                  className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium ${
                    feedback.tone === 'error'
                      ? 'border-rose-500/35 bg-rose-500/10 text-rose-400'
                      : feedback.tone === 'info'
                        ? 'border-amber-500/35 bg-amber-500/10 text-amber-400'
                        : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-400'
                  }`}
                >
                  {feedback.tone !== 'error' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
                  <span>{feedback.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="btn-primary-cta mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg py-3 text-[13px] font-semibold tracking-wide disabled:opacity-55 cursor-pointer"
              >
                <span>
                  {busy
                    ? 'Bağlanıyor...'
                    : mode === 'login'
                      ? 'Giriş Yap ve Oyna'
                      : 'Kayıt Ol ve Başla'}
                </span>
                {!busy && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            {/* Quiet Single-Line Cloud Sync Note */}
            <div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-[var(--p-text-subtle)]">
              <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              <span>Bulut kayıt hesabınla otomatik senkronize edilir.</span>
            </div>
          </div>
        </div>
      </aside>

      {/* RIGHT CINEMATIC GAME SHOWCASE PANEL */}
      <section
        aria-label="Oyun vitrini"
        className="relative hidden flex-1 overflow-hidden bg-[#090b0f] lg:block"
      >
        {/* Crossfading Full-Bleed Covers (only mount active + next slide to avoid 7x upfront decode) */}
        {showcaseGames.map((game, idx) => {
          const active = idx === slideIdx;
          const nextIdx = (slideIdx + 1) % Math.max(1, showcaseGames.length);
          const prevIdx = (slideIdx - 1 + showcaseGames.length) % Math.max(1, showcaseGames.length);
          if (!active && idx !== nextIdx && idx !== prevIdx) return null;
          return (
            <div
              key={game.id}
              aria-hidden={!active}
              className="absolute inset-0 transition-opacity duration-1000 ease-out"
              style={{ opacity: active ? 1 : 0 }}
            >
              {game.coverImage && (
                <img
                  src={game.coverImage}
                  alt={game.title}
                  decoding="async"
                  loading={active ? 'eager' : 'lazy'}
                  className="h-full w-full object-cover object-center transition-transform duration-[6500ms] ease-out"
                  style={{ transform: active ? 'scale(1.045)' : 'scale(1)' }}
                />
              )}
            </div>
          );
        })}

        {/* Seamless Left-Edge Dissolve into Form Panel */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            background: 'linear-gradient(to right, var(--p-bg) 0%, transparent 28%)',
          }}
        />

        {/* Subtle Perimeter & Bottom Vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            background:
              'linear-gradient(180deg, rgba(9,11,15,0.22) 0%, transparent 32%, rgba(9,11,15,0.58) 100%)',
          }}
        />

        {/* Subtle Atmospheric Snowfall */}
        <div className="pointer-events-none absolute inset-0 z-10 opacity-40">
          <SnowfallCanvas enabled theme={theme} />
        </div>

        {/* Bottom-Left Frosted Glass Game Badge + Interactive Slide Bars */}
        {currentShowcase && (
          <div className="absolute bottom-8 left-8 z-20 flex flex-col gap-3.5">
            <div
              key={currentShowcase.id}
              className="portal-fade-up min-w-[240px] max-w-sm rounded-xl border border-white/10 bg-black/45 px-5 py-3.5 backdrop-blur-md shadow-2xl"
            >
              <div className="font-display text-lg font-bold tracking-tight text-white">
                {currentShowcase.title}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-white/70">
                <span>{currentShowcase.genre}</span>
                {(() => {
                  const secondary = pickShowcaseSecondary(
                    currentShowcase.genre,
                    currentShowcase.tags,
                    currentShowcase.subtitle,
                  );
                  return secondary ? (
                    <>
                      <span className="text-white/35">•</span>
                      <span className="truncate">{secondary}</span>
                    </>
                  ) : null;
                })()}
              </div>
            </div>

            {/* Interactive Slide Indicators */}
            <div className="flex items-center gap-2" role="tablist" aria-label="Vitrin oyunları">
              {showcaseGames.map((g, idx) => {
                const active = idx === slideIdx;
                return (
                  <button
                    key={g.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`${g.title} vitrinini göster`}
                    onClick={() => setSlideIdx(idx)}
                    className={`h-[3px] rounded-full transition-all duration-300 cursor-pointer ${
                      active
                        ? 'w-9 bg-[var(--p-accent)] shadow-[0_0_10px_var(--p-accent-glow)]'
                        : 'w-6 bg-white/25 hover:bg-white/50'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
