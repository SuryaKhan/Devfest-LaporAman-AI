import { useMemo } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock } from 'lucide-react';
import {
  MUNICIPAL_DEPARTMENTS,
  REPORT_CATEGORIES,
  type InfrastructureReport,
  type PriorityLevel,
} from '../types/report';

interface SlaAnalyticsViewProps {
  reports: InfrastructureReport[];
  onInspectReport: (reportId: string) => void;
}

const SLA_TARGET_HOURS: Record<PriorityLevel, number> = {
  tinggi: 24,
  sedang: 72,
  rendah: 168,
};

function getReportHours(rep: InfrastructureReport): number {
  if (!rep.createdAt) return 0;
  try {
    const startMs = rep.createdAt.toMillis();
    const endMs =
      rep.status === 'resolved' && rep.updatedAt
        ? Math.max(startMs, rep.updatedAt.toMillis())
        : Date.now();
    return Math.max(0, (endMs - startMs) / (1000 * 60 * 60));
  } catch {
    return 0;
  }
}

function formatDuration(hours: number): string {
  if (hours < 1) return `${Math.round(hours * 60)}m`;
  if (hours < 24) return `${hours.toFixed(1)}j`;
  const days = hours / 24;
  return `${days.toFixed(1)}h`;
}

export function SlaAnalyticsView({
  reports,
  onInspectReport,
}: SlaAnalyticsViewProps) {
  const metrics = useMemo(() => {
    const total = reports.length;
    const resolved = reports.filter((r) => r.status === 'resolved');
    const open = reports.filter((r) => r.status !== 'resolved');

    const overdueReports = open
      .map((r) => {
        const elapsedHours = getReportHours(r);
        const targetHours = SLA_TARGET_HOURS[r.priority];
        return {
          report: r,
          elapsedHours,
          targetHours,
          isOverdue: elapsedHours > targetHours,
          ratio: elapsedHours / targetHours,
        };
      })
      .sort((a, b) => b.ratio - a.ratio);

    const overdueCount = overdueReports.filter((x) => x.isOverdue).length;

    const avgResolutionHours =
      resolved.length > 0
        ? resolved.reduce((acc, r) => acc + getReportHours(r), 0) / resolved.length
        : 0;

    const totalSupport = reports.reduce((acc, r) => acc + (r.supportCount || 0), 0);

    const departmentRows = MUNICIPAL_DEPARTMENTS.map((dept) => {
      const deptReports = reports.filter((r) => r.assignedDepartment === dept);
      const deptResolved = deptReports.filter((r) => r.status === 'resolved');
      const deptOpen = deptReports.filter((r) => r.status !== 'resolved');
      const deptOverdue = deptOpen.filter(
        (r) => getReportHours(r) > SLA_TARGET_HOURS[r.priority]
      ).length;
      const avgHours =
        deptResolved.length > 0
          ? deptResolved.reduce((acc, r) => acc + getReportHours(r), 0) /
            deptResolved.length
          : deptOpen.length > 0
            ? deptOpen.reduce((acc, r) => acc + getReportHours(r), 0) / deptOpen.length
            : 0;
      const completionRate =
        deptReports.length > 0
          ? Math.round((deptResolved.length / deptReports.length) * 100)
          : 0;

      return {
        department: dept,
        total: deptReports.length,
        open: deptOpen.length,
        resolved: deptResolved.length,
        overdue: deptOverdue,
        avgHours,
        hasResolvedSample: deptResolved.length > 0,
        completionRate,
      };
    });

    const categoryRows = REPORT_CATEGORIES.map((cat) => {
      const count = reports.filter((r) => r.category === cat).length;
      return {
        category: cat,
        count,
        percent: total > 0 ? Math.round((count / total) * 100) : 0,
      };
    }).sort((a, b) => b.count - a.count);

    return {
      total,
      resolvedCount: resolved.length,
      completionPct: total > 0 ? Math.round((resolved.length / total) * 100) : 0,
      overdueCount,
      avgResolutionHours,
      totalSupport,
      departmentRows,
      overdueReports: overdueReports.slice(0, 6),
      categoryRows,
    };
  }, [reports]);

  return (
    <div className="space-y-6">
      {/* KPI Overview Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-1">
          <p className="text-xs text-slate-400">Tingkat Penyelesaian</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-400">
            {metrics.completionPct}%
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            {metrics.resolvedCount} dari {metrics.total} laporan selesai
          </p>
        </div>

        <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-1">
          <p className="text-xs text-slate-400">Rata-Rata Penanganan</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {metrics.resolvedCount > 0 ? formatDuration(metrics.avgResolutionHours) : '—'}
          </p>
          <p className="text-[11px] text-slate-500">
            Target SLA: 24j (Tinggi) · 72j (Sedang)
          </p>
        </div>

        <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-1">
          <p className="text-xs text-slate-400">Melewati Batas SLA</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums ${
              metrics.overdueCount > 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {metrics.overdueCount}
          </p>
          <p className="text-[11px] text-slate-500">
            Tiket aktif melebihi batas waktu prioritas
          </p>
        </div>

        <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-1">
          <p className="text-xs text-slate-400">Total Dukungan Warga</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {metrics.totalSupport}
          </p>
          <p className="text-[11px] text-slate-500">
            Suara validasi komunitas pada papan publik
          </p>
        </div>
      </section>

      {/* Department SLA Performance Table */}
      <section className="rounded-xl bg-[#111827] border border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Kinerja & SLA per Dinas Teknis
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Perbandingan beban antrean aktif, tingkat penyelesaian, dan durasi penanganan tiap dinas.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {MUNICIPAL_DEPARTMENTS.length} dinas terdaftar
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400 bg-[#0F172A]">
                <th className="py-3 px-5">Dinas Terkait</th>
                <th className="py-3 px-3 text-right">Total</th>
                <th className="py-3 px-3 text-right">Terbuka</th>
                <th className="py-3 px-3 text-right">Selesai</th>
                <th className="py-3 px-4">Penyelesaian</th>
                <th className="py-3 px-3 text-right">Rata-Rata</th>
                <th className="py-3 px-5 text-right">Lewat SLA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {metrics.departmentRows.map((row) => (
                <tr key={row.department} className="hover:bg-slate-800/35 transition-colors">
                  <td className="py-3.5 px-5 font-medium text-slate-100 whitespace-nowrap">
                    {row.department}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-300">
                    {row.total}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono tabular-nums text-amber-400">
                    {row.open}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono tabular-nums text-emerald-400">
                    {row.resolved}
                  </td>
                  <td className="py-3.5 px-4 min-w-[140px]">
                    <div className="flex items-center gap-2.5">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full"
                          style={{ width: `${row.completionRate}%` }}
                        />
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-slate-300 w-9 text-right">
                        {row.completionRate}%
                      </span>
                    </div>
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-300">
                    {row.total > 0 ? formatDuration(row.avgHours) : '—'}
                    {row.total > 0 && !row.hasResolvedSample ? ' (aktif)' : ''}
                  </td>
                  <td className="py-3.5 px-5 text-right font-mono tabular-nums">
                    <span
                      className={
                        row.overdue > 0 ? 'text-rose-400 font-semibold' : 'text-slate-500'
                      }
                    >
                      {row.overdue}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom 2-Column Split: SLA Aging Watchlist + Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 rounded-xl bg-[#111827] border border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">
              Antrean Kritis & Pemantauan Batas SLA
            </h3>
            <span className="text-xs text-slate-400">Tiket belum selesai</span>
          </div>

          {metrics.overdueReports.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <CheckCircle2 className="w-6 h-6 text-emerald-400 mx-auto" />
              <p className="text-xs text-slate-300 font-medium">
                Semua tiket telah tertangani tanpa tunggakan SLA.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800">
              {metrics.overdueReports.map((item) => (
                <div
                  key={item.report.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono tabular-nums text-slate-300">
                        {item.report.ticketCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          item.isOverdue
                            ? 'text-rose-400 font-semibold inline-flex items-center gap-1'
                            : 'text-amber-400 inline-flex items-center gap-1'
                        }
                      >
                        {item.isOverdue ? (
                          <AlertTriangle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {formatDuration(item.elapsedHours)} / {item.targetHours}j
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-100 truncate">
                      {item.report.title}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {item.report.assignedDepartment} · {item.report.district}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectReport(item.report.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-700 bg-[#0B1120] text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    Inspeksi
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-xl bg-[#111827] border border-slate-800 p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-100">
            Distribusi Kategori Kerusakan
          </h3>
          <div className="space-y-3">
            {metrics.categoryRows.map((row) => (
              <div key={row.category} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">{row.category}</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {row.count} ({row.percent}%)
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500/80 rounded-full"
                    style={{ width: `${row.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
