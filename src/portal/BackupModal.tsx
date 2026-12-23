import { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, HardDrive, Trash2, Upload, X } from 'lucide-react';
import { clearAllSaves, exportAllSaves, importAllSaves } from '../engine/storage';
import { coreAudio } from '../engine/audio';

interface BackupModalProps {
  onClose: () => void;
}

export function BackupModal({ onClose }: BackupModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    // Progressive light-dismiss fallback when native closedby="any" is unsupported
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

  const handleExport = () => {
    coreAudio.playUiClick(680);
    const json = exportAllSaves();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `sun-games-yedek-${dateStamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus({ type: 'ok', text: 'Tüm oyun kayıtları JSON dosyası olarak indirildi.' });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = importAllSaves(String(reader.result ?? ''));
      if (result.ok) {
        coreAudio.playUiClick(780);
        setConfirmWipe(false);
        setStatus({
          type: 'ok',
          text: `${result.count} oyun kaydı başarıyla geri yüklendi.`,
        });
      } else {
        setStatus({ type: 'err', text: result.error ?? 'Yükleme başarısız.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmWipe = () => {
    coreAudio.playUiClick(360);
    clearAllSaves();
    setConfirmWipe(false);
    setStatus({
      type: 'ok',
      text: 'Tüm Sun Games kayıtları sıfırlandı.',
    });
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-[min(480px,calc(100vw-2rem))] rounded-lg border border-[var(--p-border-strong)] bg-[var(--p-surface)] p-0 text-[var(--p-text)] shadow-2xl shadow-black/50"
    >
      <div className="flex items-center justify-between border-b border-[var(--p-border)] bg-[var(--p-footer)] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <HardDrive className="w-4 h-4 text-[var(--p-accent-bright)]" />
          <h1 id={titleId} className="font-display text-base font-bold text-[var(--p-text-strong)]">
            Kayıt Yedekleme
          </h1>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Kapat"
          className="rounded p-1.5 text-[var(--p-text-muted)] hover:bg-[var(--p-surface-hover)] hover:text-[var(--p-text-strong)] transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 space-y-5">
        <p className="text-xs leading-relaxed text-[#9ab5a7]">
          Tüm oyun kayıtların, başarımların ve istatistiklerin bu tarayıcıda saklanır. Kayıtlarını
          istediğin zaman JSON dosyası olarak dışa aktarabilir veya başka bir bilgisayara taşıyabilirsin.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            autoFocus
            onClick={handleExport}
            className="flex items-center justify-center gap-2 rounded-md bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-xs font-extrabold text-[#03120a] transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Yedeği İndir (.json)
          </button>

          <button
            type="button"
            onClick={() => {
              coreAudio.playUiClick(620);
              fileInputRef.current?.click();
            }}
            className="flex items-center justify-center gap-2 rounded-md border border-[#1d3328] bg-[#0f1a15] hover:bg-[#15261e] hover:border-emerald-400/60 px-4 py-2.5 text-xs font-semibold text-[#e9f4ee] transition cursor-pointer"
          >
            <Upload className="w-4 h-4 text-emerald-400" />
            Yedekten Yükle
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {/* Two-step wipe confirmation */}
        <div className="border-t border-[#16271f] pt-4">
          {!confirmWipe ? (
            <button
              type="button"
              onClick={() => {
                coreAudio.playUiClick(480);
                setConfirmWipe(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-rose-500/35 bg-rose-950/25 hover:bg-rose-950/45 px-4 py-2 text-xs font-semibold text-rose-300 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Tüm Kayıtları Sıfırla
            </button>
          ) : (
            <div className="rounded-md border border-rose-500/45 bg-rose-950/35 p-3.5 space-y-3">
              <div className="flex items-start gap-2 text-xs text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Emin misin?</strong> Tüm oyun kayıtların ve başarımların kalıcı olarak silinecek.
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    coreAudio.playUiClick(560);
                    setConfirmWipe(false);
                  }}
                  className="rounded-md border border-[#1d3328] bg-[#0f1a15] hover:bg-[#16271f] py-2 text-xs font-semibold text-[#e9f4ee] transition cursor-pointer"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={handleConfirmWipe}
                  className="rounded-md bg-rose-600 hover:bg-rose-500 py-2 text-xs font-bold text-white transition cursor-pointer"
                >
                  Evet, Hepsini Sil
                </button>
              </div>
            </div>
          )}
        </div>

        {status && (
          <div
            role="status"
            className={`flex items-center gap-2 rounded-md border px-3.5 py-2.5 text-xs ${
              status.type === 'ok'
                ? 'border-emerald-500/35 bg-emerald-950/30 text-emerald-200'
                : 'border-rose-500/35 bg-rose-950/30 text-rose-200'
            }`}
          >
            {status.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            )}
            <span>{status.text}</span>
          </div>
        )}
      </div>
    </dialog>
  );
}
