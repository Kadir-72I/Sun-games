import React from 'react';
import { Bot, Crown, RefreshCw, WifiOff } from 'lucide-react';

interface MpReconnectBannerProps {
  reconnecting?: boolean;
  attempt?: number;
  onRetryNow?: () => void;
  hostMigratedName?: string | null;
  botTakeoverNames?: string[];
}

export const MpReconnectBanner: React.FC<MpReconnectBannerProps> = ({
  reconnecting = false,
  attempt = 0,
  onRetryNow,
  hostMigratedName,
  botTakeoverNames = [],
}) => {
  if (!reconnecting && !hostMigratedName && botTakeoverNames.length === 0) return null;

  return (
    <div className="pointer-events-none fixed left-1/2 top-11 z-40 flex -translate-x-1/2 flex-col items-center gap-1.5">
      {reconnecting && (
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-rose-400/60 bg-rose-950/95 px-3 py-1.5 text-xs font-bold text-rose-100 shadow-xl backdrop-blur-sm">
          <WifiOff className="h-3.5 w-3.5 animate-pulse text-rose-300" />
          <span>Bağlantı koptu — yeniden bağlanılıyor{attempt > 0 ? ` (Deneme #${attempt})` : ''}...</span>
          {onRetryNow && (
            <button
              type="button"
              onClick={onRetryNow}
              className="inline-flex items-center gap-1 rounded bg-rose-500 px-2 py-0.5 text-[10px] font-extrabold text-white hover:bg-rose-400 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" /> Şimdi Dene
            </button>
          )}
        </div>
      )}

      {hostMigratedName && (
        <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/60 bg-amber-950/95 px-3 py-1.5 text-xs font-bold text-amber-100 shadow-xl backdrop-blur-sm">
          <Crown className="h-3.5 w-3.5 text-amber-300" />
          <span>Kurucu değişti: Yeni kurucu {hostMigratedName} — maç devam ediyor!</span>
        </div>
      )}

      {botTakeoverNames.length > 0 && (
        <div className="flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-950/90 px-3 py-1 text-[11px] font-semibold text-sky-100 shadow-lg backdrop-blur-sm">
          <Bot className="h-3.5 w-3.5 text-sky-300" />
          <span>Geçici AI Bot Devraldı: {botTakeoverNames.join(', ')}</span>
        </div>
      )}
    </div>
  );
};
