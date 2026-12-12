import { RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineBannerProps {
  draftCount?: number;
  onSyncDrafts?: () => void;
  syncing?: boolean;
}

export function OfflineBanner({
  draftCount = 0,
  onSyncDrafts,
  syncing = false,
}: OfflineBannerProps) {
  const isOnline = useOnlineStatus();

  if (isOnline && draftCount === 0) {
    return null;
  }

  if (!isOnline) {
    return (
      <div
        role="status"
        className="no-print bg-amber-500/15 border-b border-amber-500/35 text-amber-200 px-4 py-2 text-xs text-center flex flex-wrap items-center justify-center gap-2"
      >
        <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span>
          Mode Offline aktif — halaman tetap dapat digunakan dan laporan dapat disimpan ke draf perangkat.
        </span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="no-print bg-emerald-500/10 border-b border-emerald-500/30 text-emerald-200 px-4 py-2 text-xs flex flex-wrap items-center justify-center gap-3"
    >
      <span>
        Koneksi kembali online. Anda memiliki{' '}
        <strong className="font-mono tabular-nums">{draftCount}</strong> draf laporan offline siap dikirim.
      </span>
      {onSyncDrafts && (
        <button
          type="button"
          disabled={syncing}
          onClick={onSyncDrafts}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Mengirim Draf...' : 'Kirim Semua Draf'}
        </button>
      )}
    </div>
  );
}
