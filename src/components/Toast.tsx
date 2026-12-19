import { AlertCircle, CheckCircle2, Info, RotateCcw, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
  onUndo?: () => void;
  undoLabel?: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const toneClasses =
    toast.tone === 'error'
      ? 'border-[#F87171]/55 bg-[#2C0B0E]/92 text-[#FECACA] shadow-[0_0_28px_rgba(248,113,113,0.22)]'
      : toast.tone === 'success'
        ? 'border-[#34D399]/55 bg-[#041D22]/92 text-[#ECFDF5] shadow-[0_0_28px_rgba(45,212,191,0.24)]'
        : 'border-[#38BDF8]/50 bg-[#061822]/92 text-[#E0F2FE] shadow-[0_0_26px_rgba(56,189,248,0.2)]';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`ada-toast-in fixed bottom-[calc(5.2rem+env(safe-area-inset-bottom))] left-1/2 z-[60] flex w-max max-w-[calc(100vw-1.5rem)] sm:max-w-[460px] -translate-x-1/2 items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 backdrop-blur-xl sm:rounded-full sm:px-4 sm:py-2 ${toneClasses}`}
    >
      {toast.tone === 'error' ? (
        <AlertCircle className="h-4 w-4 shrink-0 text-[#F87171]" aria-hidden="true" />
      ) : toast.tone === 'success' ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34D399]" aria-hidden="true" />
      ) : (
        <Info className="h-4 w-4 shrink-0 text-[#38BDF8]" aria-hidden="true" />
      )}
      <span className="text-xs font-medium leading-snug sm:text-[13px]">{toast.text}</span>
      {toast.onUndo ? (
        <button
          type="button"
          onClick={() => {
            toast.onUndo?.();
            onDismiss();
          }}
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#2DD4BF]/45 bg-[#0B2A32]/90 px-2.5 py-1 text-[11px] font-semibold text-[#5EEAD4] transition-colors hover:bg-[#134E4A]"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          {toast.undoLabel ?? 'Annuler'}
        </button>
      ) : null}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Fermer la notification"
        className="ml-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#99F6E4]/70 transition-colors hover:bg-white/10 hover:text-white"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
