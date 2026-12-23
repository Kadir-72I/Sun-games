import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  onResetToPortal?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Beklenmeyen bir çalışma hatası oluştu.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[Sun Games ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-[320px] w-full h-full flex items-center justify-center bg-[#0c0b0a] text-[#f5f2ed] p-6">
        <div className="max-w-md w-full rounded-lg bg-[#141210] border border-[#2e2923] p-6 text-center shadow-2xl">
          <div className="w-11 h-11 rounded-md bg-rose-950/50 border border-rose-500/40 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-5 h-5 text-rose-400" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#faf7f2]">
            {this.props.fallbackTitle ?? 'Beklenmeyen Bir Hata Oluştu'}
          </h2>
          <p className="text-xs text-[#a39a8f] mt-1.5 leading-relaxed">
            Oyun kayıtların güvende. Aşağıdan hemen devam edebilirsin.
          </p>
          {this.state.message && (
            <div className="mt-3 px-3 py-2 rounded bg-[#0c0b0a] border border-[#26221d] font-mono-num text-[11px] text-rose-300 break-words">
              {this.state.message}
            </div>
          )}
          <div className="flex items-center justify-center gap-2.5 mt-5">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-[#0c0b0a] font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Tekrar Dene
            </button>
            {this.props.onResetToPortal && (
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  this.props.onResetToPortal?.();
                }}
                className="px-4 py-2 rounded-md border border-[#302a24] bg-[#1b1815] hover:bg-[#24201b] text-[#f5f2ed] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Home className="w-3.5 h-3.5 text-amber-500" />
                Kütüphaneye Dön
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
