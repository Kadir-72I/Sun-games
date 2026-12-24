import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  Link2,
  Lock,
  MessageSquare,
  QrCode,
  Send,
  Wifi,
} from 'lucide-react';
import {
  buildInviteUrl,
  getPingQuality,
  type MpChatMessage,
} from '../engine/mpUtils';
import { getP2PLiveStatus, subscribeP2PLiveStatus, type P2PLiveStatus } from '../engine/p2pMesh';
import { generateQrMatrix } from '../engine/qrSvg';

export const MpPingBadge: React.FC<{ pingMs: number | null; connected: boolean }> = ({
  pingMs,
  connected,
}) => {
  const [p2p, setP2p] = useState<P2PLiveStatus>(() => getP2PLiveStatus());
  useEffect(() => subscribeP2PLiveStatus(setP2p), []);

  const q = getPingQuality(connected ? pingMs : null);
  const iceTag =
    p2p.active && p2p.icePath === 'host'
      ? 'LAN'
      : p2p.active && (p2p.icePath === 'srflx' || p2p.icePath === 'prflx')
        ? 'NAT P2P'
        : p2p.active
          ? 'P2P'
          : p2p.natLabel.includes('Symmetric')
            ? 'NAT/WS'
            : null;

  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/45 px-2 py-0.5 font-mono text-[11px] font-bold">
      <Wifi className="h-3 w-3" style={{ color: connected ? q.color : '#fb7185' }} />
      <span style={{ color: connected ? q.color : '#fb7185' }}>
        {connected ? q.label : 'Kopuk'}
      </span>
      <span className="flex items-end gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((b) => (
          <span
            key={b}
            className="w-1 rounded-xs"
            style={{
              height: `${4 + b * 3}px`,
              backgroundColor: connected && q.bars >= b ? q.color : 'rgba(255,255,255,0.2)',
            }}
          />
        ))}
      </span>
      {iceTag && (
        <span
          className={`rounded px-1 py-0 text-[9px] font-extrabold tracking-wider ${
            p2p.active
              ? 'bg-emerald-500/25 text-emerald-300'
              : 'bg-amber-500/20 text-amber-300'
          }`}
          title={p2p.natLabel}
        >
          {p2p.active ? `⚡${iceTag}` : iceTag}
        </span>
      )}
    </span>
  );
};

export const MpQrCodeSvg: React.FC<{ value: string; size?: number }> = ({
  value,
  size = 136,
}) => {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);
  if (!matrix) return null;
  const n = matrix.length;
  const quiet = 2;
  const total = n + quiet * 2;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      className="rounded-lg bg-white p-1.5 shadow-md"
      aria-label="Oda Davet QR Kodu"
    >
      <rect width={total} height={total} fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((cell, c) =>
          cell ? (
            <rect
              key={`${r}_${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1.03}
              height={1.03}
              fill="#0c0b0a"
            />
          ) : null,
        ),
      )}
    </svg>
  );
};

export const MpInviteCard: React.FC<{
  gameId: string;
  code: string;
  host?: string;
  publicTunnelUrl?: string | null;
  hasPassword?: boolean;
  spectatorCount?: number;
  compact?: boolean;
}> = ({ gameId, code, host, publicTunnelUrl, hasPassword, spectatorCount = 0, compact = false }) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSpec, setCopiedSpec] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [useInternet, setUseInternet] = useState(Boolean(publicTunnelUrl));

  const effectiveHost = useInternet && publicTunnelUrl ? publicTunnelUrl : host;
  const inviteUrl = useMemo(
    () => buildInviteUrl({ gameId, code, host: effectiveHost }),
    [gameId, code, effectiveHost],
  );
  const specUrl = useMemo(
    () => buildInviteUrl({ gameId, code, host: effectiveHost, spectator: true }),
    [gameId, code, effectiveHost],
  );

  const copyText = (text: string, setFlag: (v: boolean) => void) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setFlag(true);
    setTimeout(() => setFlag(false), 1600);
  };

  return (
    <div className="rounded-xl border border-white/15 bg-black/35 p-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => copyText(inviteUrl, setCopiedLink)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-black text-slate-950 transition hover:brightness-110"
          >
            {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
            {copiedLink ? 'Davet Linki Kopyalandı!' : 'Davet Linki Kopyala'}
          </button>
          {!compact && (
            <button
              type="button"
              onClick={() => copyText(specUrl, setCopiedSpec)}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-100 transition hover:bg-white/20"
            >
              {copiedSpec ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              {copiedSpec ? 'Kopyalandı' : 'Seyirci Linki'}
            </button>
          )}
          {publicTunnelUrl && (
            <button
              type="button"
              onClick={() => setUseInternet((v) => !v)}
              className={`rounded-lg px-2 py-1 text-[10px] font-bold transition cursor-pointer ${
                useInternet
                  ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                  : 'bg-white/10 text-slate-300'
              }`}
            >
              {useInternet ? 'İnternet Linki' : 'LAN Linki'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowQr((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-100 transition hover:bg-white/20"
          >
            <QrCode className="h-3.5 w-3.5 text-amber-300" />
            {showQr ? 'QR Gizle' : 'QR Kod'}
          </button>
        </div>

        <div className="flex items-center gap-2 text-[10px] font-bold">
          {hasPassword && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300">
              <Lock className="h-3 w-3" /> Şifreli
            </span>
          )}
          {spectatorCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-300">
              <Eye className="h-3 w-3" /> {spectatorCount} Seyirci
            </span>
          )}
        </div>
      </div>

      {showQr && (
        <div className="mt-2.5 flex flex-wrap items-center gap-3 rounded-lg bg-black/45 p-2.5">
          <MpQrCodeSvg value={inviteUrl} size={124} />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-[11px] font-black text-amber-300">
              Telefon veya Başka PC’den Hızlı Katıl
            </div>
            <p className="text-[10px] text-slate-300">
              Aynı Wi-Fi/LAN ağındayken QR kodu tarat veya linki paylaş; doğru oyun ve{' '}
              <strong className="font-mono text-white">{code}</strong> odası otomatik açılır.
            </p>
            <div className="truncate rounded bg-black/50 px-2 py-1 font-mono text-[10px] text-emerald-300">
              {inviteUrl}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const MpChatBox: React.FC<{
  messages: MpChatMessage[];
  onSend: (text: string) => void;
  onEmote?: (emote: string) => void;
  quickEmotes?: string[];
  compact?: boolean;
  title?: string;
}> = ({
  messages,
  onSend,
  onEmote,
  quickEmotes = ['GG! 🔥', 'Hazırım! 👍', 'Saldır! ⚔️', 'Dikkat! ⚠️'],
  compact = false,
  title = 'Oda Sohbeti',
}) => {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = draft.trim();
    if (!t) return;
    onSend(t);
    setDraft('');
    requestAnimationFrame(() => {
      if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    });
  };

  return (
    <div className="flex flex-col rounded-xl border border-white/15 bg-black/45 text-xs">
      <div className="flex items-center justify-between border-b border-white/10 px-2.5 py-1.5">
        <span className="flex items-center gap-1.5 text-[11px] font-black text-slate-200">
          <MessageSquare className="h-3.5 w-3.5 text-amber-300" /> {title}
        </span>
        {quickEmotes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {quickEmotes.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => (onEmote ? onEmote(em) : onSend(em))}
                className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-100 transition hover:bg-amber-400 hover:text-slate-950"
              >
                {em}
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        ref={listRef}
        className={`space-y-1 overflow-y-auto px-2.5 py-2 ${compact ? 'max-h-24' : 'max-h-36'}`}
      >
        {messages.length === 0 ? (
          <div className="text-[10px] text-slate-400">
            Henüz mesaj yok — arkadaşlarınla sohbet et veya hızlı ifade gönder!
          </div>
        ) : (
          messages.slice(-30).map((m) => (
            <div key={m.id} className="break-words text-[11px] leading-snug">
              <span className="font-black text-amber-300">{m.fromName}: </span>
              <span className="text-slate-100">{m.text}</span>
            </div>
          ))
        )}
      </div>

      <form onSubmit={submit} className="flex gap-1.5 border-t border-white/10 p-1.5">
        <input
          type="text"
          maxLength={180}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Mesaj yaz..."
          className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/50 px-2.5 py-1 text-[11px] text-white placeholder-slate-400 focus:border-amber-400 focus:outline-none"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-black text-slate-950 hover:brightness-110"
        >
          <Send className="h-3 w-3" />
        </button>
      </form>
    </div>
  );
};
