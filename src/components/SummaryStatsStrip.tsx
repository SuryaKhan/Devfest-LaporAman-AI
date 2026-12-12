import { AlertTriangle, CheckCircle2, Clock, FileWarning } from 'lucide-react';
import type { InfrastructureReport, PriorityLevel } from '../types/report';
import { REPORT_CATEGORIES } from '../types/report';

interface SummaryStatsStripProps {
  reports: InfrastructureReport[];
  activePriorityFilter: 'all' | PriorityLevel;
  onSelectPriorityFilter: (priority: 'all' | PriorityLevel) => void;
  loading: boolean;
}

export function SummaryStatsStrip({
  reports,
  activePriorityFilter,
  onSelectPriorityFilter,
  loading,
}: SummaryStatsStripProps) {
  const total = reports.length;
  const receivedCount = reports.filter((r) => r.status === 'received').length;
  const inProgressCount = reports.filter((r) => r.status === 'in_progress').length;
  const resolvedCount = reports.filter((r) => r.status === 'resolved').length;

  const highTotal = reports.filter((r) => r.priority === 'tinggi').length;
  const highActive = reports.filter((r) => r.priority === 'tinggi' && r.status !== 'resolved').length;
  const mediumTotal = reports.filter((r) => r.priority === 'sedang').length;
  const lowTotal = reports.filter((r) => r.priority === 'rendah').length;

  const resolutionRate = total > 0 ? Math.round((resolvedCount / total) * 100) : 0;

  const categoryCounts = REPORT_CATEGORIES.map((category) => ({
    category,
    count: reports.filter((r) => r.category === category).length,
  }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-[108px] rounded-xl bg-[#111827] border border-slate-800 p-5 animate-pulse"
            >
              <div className="h-3 w-24 bg-slate-800 rounded mb-4" />
              <div className="h-7 w-16 bg-slate-800 rounded mb-2" />
              <div className="h-3 w-32 bg-slate-800/70 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Ringkasan Statistik Infrastruktur" className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#111827] border border-slate-800 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Total Laporan Masuk</span>
            <FileWarning className="w-4 h-4 text-slate-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="text-3xl font-semibold tracking-tight text-slate-100 font-mono tabular-nums">
              {total}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              {receivedCount} menunggu
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            onSelectPriorityFilter(activePriorityFilter === 'tinggi' ? 'all' : 'tinggi')
          }
          className={`text-left rounded-xl border p-5 flex flex-col justify-between transition-colors ${
            activePriorityFilter === 'tinggi'
              ? 'bg-rose-500/10 border-rose-500/40'
              : 'bg-[#111827] border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-rose-400">
            <span>Prioritas Tinggi Aktif</span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="text-3xl font-semibold tracking-tight text-slate-100 font-mono tabular-nums">
              {highActive}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              dari {highTotal} total kritis
            </span>
          </div>
        </button>

        <div className="rounded-xl bg-[#111827] border border-slate-800 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-medium text-amber-400">
            <span>Sedang Ditangani</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="text-3xl font-semibold tracking-tight text-slate-100 font-mono tabular-nums">
              {inProgressCount}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              disposisi dinas aktif
            </span>
          </div>
        </div>

        <div className="rounded-xl bg-[#111827] border border-slate-800 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-medium text-emerald-400">
            <span>Tingkat Penyelesaian</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2.5">
            <span className="text-3xl font-semibold tracking-tight text-slate-100 font-mono tabular-nums">
              {resolutionRate}%
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              {resolvedCount} dari {total} selesai
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl bg-[#111827] border border-slate-800 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-100">
              Distribusi Tingkat Urgensi AI
            </h3>
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              {total} kasus
            </span>
          </div>
          <div className="space-y-3">
            {(
              [
                {
                  key: 'tinggi' as PriorityLevel,
                  label: 'Tinggi (Darurat / Bahaya)',
                  count: highTotal,
                  barColor: 'bg-rose-500',
                  textColor: 'text-rose-400',
                },
                {
                  key: 'sedang' as PriorityLevel,
                  label: 'Sedang (Perlu Penjadwalan)',
                  count: mediumTotal,
                  barColor: 'bg-amber-500',
                  textColor: 'text-amber-400',
                },
                {
                  key: 'rendah' as PriorityLevel,
                  label: 'Rendah (Pemeliharaan Ringan)',
                  count: lowTotal,
                  barColor: 'bg-sky-500',
                  textColor: 'text-sky-400',
                },
              ] as const
            ).map((row) => {
              const pct = total > 0 ? Math.round((row.count / total) * 100) : 0;
              const isActive = activePriorityFilter === row.key;
              return (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => onSelectPriorityFilter(isActive ? 'all' : row.key)}
                  className={`w-full text-left rounded-lg px-2.5 py-1.5 transition-colors ${
                    isActive ? 'bg-slate-800/90' : 'hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className={`font-medium ${row.textColor}`}>{row.label}</span>
                    <span className="font-mono tabular-nums text-slate-300">
                      {row.count} <span className="text-slate-500">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${row.barColor} transition-all duration-300`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl bg-[#111827] border border-slate-800 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-100">
              Kategori Kerusakan Terbanyak
            </h3>
            <span className="text-xs text-slate-400">Klasifikasi Gemini AI</span>
          </div>
          {categoryCounts.length === 0 ? (
            <p className="text-xs text-slate-500 py-6">
              Belum ada data kategori laporan yang masuk.
            </p>
          ) : (
            <div className="space-y-3">
              {categoryCounts.map((item) => {
                const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
                return (
                  <div key={item.category}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-200 font-medium">{item.category}</span>
                      <span className="font-mono tabular-nums text-slate-300">
                        {item.count} <span className="text-slate-500">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
