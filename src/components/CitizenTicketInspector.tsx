import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  ThumbsUp,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { resolveReportImageUrl } from '../data/seedReports';
import type {
  InfrastructureReport,
  PriorityLevel,
  ReportActivity,
  ReportStatus,
} from '../types/report';

export const CITIZEN_PRIORITY_INFO: Record<
  PriorityLevel,
  { label: string; colorClass: string }
> = {
  tinggi: { label: 'Prioritas Tinggi', colorClass: 'text-rose-400' },
  sedang: { label: 'Prioritas Sedang', colorClass: 'text-amber-400' },
  rendah: { label: 'Prioritas Rendah', colorClass: 'text-sky-400' },
};

export const CITIZEN_STEP_LABELS: Array<{
  key: ReportStatus;
  label: string;
}> = [
  { key: 'received', label: 'Diterima' },
  { key: 'in_progress', label: 'Diproses' },
  { key: 'resolved', label: 'Selesai' },
];

export function formatCitizenDate(ts: InfrastructureReport['createdAt']): string {
  if (!ts) return 'Baru saja';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(ts.toDate());
  } catch {
    return 'Baru saja';
  }
}

export function CitizenReportTimeline({ reportId }: { reportId: string }) {
  const [activities, setActivities] = useState<ReportActivity[]>([]);

  useEffect(() => {
    const path = `reports/${reportId}/activity`;
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(8));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setActivities(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              action: data.action,
              fromStatus: data.fromStatus,
              toStatus: data.toStatus,
              note: data.note,
              actorId: data.actorId,
              actorLabel: data.actorLabel,
              createdAt: data.createdAt ?? null,
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsubscribe;
  }, [reportId]);

  if (activities.length === 0) {
    return (
      <p className="text-xs text-slate-500 pt-2">
        Belum ada pembaruan riwayat tambahan.
      </p>
    );
  }

  return (
    <div className="space-y-2.5">
      {activities.map((act) => (
        <div key={act.id} className="flex items-start justify-between gap-3 text-xs">
          <div className="min-w-0">
            <span className="font-medium text-slate-200">{act.actorLabel}</span>
            <p className="text-slate-400 leading-relaxed">{act.note}</p>
          </div>
          <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
            {formatCitizenDate(act.createdAt)}
          </span>
        </div>
      ))}
    </div>
  );
}

interface CitizenTicketInspectorProps {
  report: InfrastructureReport | null;
  supportingId: string | null;
  supportFeedback?: string;
  onSupport: (report: InfrastructureReport) => void;
  onResetSearch?: () => void;
}

export function CitizenTicketInspector({
  report,
  supportingId,
  supportFeedback,
  onSupport,
  onResetSearch,
}: CitizenTicketInspectorProps) {
  if (!report) {
    return (
      <div className="h-full rounded-xl bg-[#111827] border border-slate-800 p-6 flex flex-col items-center justify-center text-center space-y-3">
        <MapPin className="w-6 h-6 text-slate-500" />
        <div className="space-y-1">
          <p className="text-sm font-semibold text-slate-200">
            Tidak Ada Laporan Dipilih
          </p>
          <p className="text-xs text-slate-400 max-w-xs">
            Pilih pin pada peta atau klik salah satu kartu laporan di bawah untuk memeriksa detail, progres, dan foto hasil perbaikan.
          </p>
        </div>
        {onResetSearch && (
          <button
            type="button"
            onClick={onResetSearch}
            className="px-3.5 py-2 rounded-lg border border-slate-700 bg-[#0B1120] text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
          >
            Tampilkan Semua Laporan
          </button>
        )}
      </div>
    );
  }

  const activeStepIndex =
    report.status === 'resolved' ? 2 : report.status === 'in_progress' ? 1 : 0;
  const hasAfterPhoto = Boolean(report.resolutionImageUrl);

  return (
    <aside
      id="inspector"
      className="h-full rounded-xl bg-[#111827] border border-slate-800 flex flex-col divide-y divide-slate-800"
    >
      {/* Header & Primary Action */}
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-mono tabular-nums font-semibold text-emerald-400">
                {report.ticketCode}
              </span>
              <span aria-hidden="true">·</span>
              <span>{report.category}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-medium ${CITIZEN_PRIORITY_INFO[report.priority].colorClass}`}>
                {CITIZEN_PRIORITY_INFO[report.priority].label}
              </span>
            </div>
            <h3 className="text-base font-semibold text-slate-100 leading-snug">
              {report.title}
            </h3>
          </div>

          <button
            type="button"
            disabled={supportingId === report.id}
            onClick={() => onSupport(report)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-60 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <ThumbsUp className="w-3.5 h-3.5" />
            <span>Dukung</span>
            <span className="font-mono tabular-nums">{report.supportCount}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            {report.locationName} · {report.district}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Dinas: <span className="text-slate-200">{report.assignedDepartment}</span>
          </span>
        </div>

        {supportFeedback && (
          <p className="text-xs text-emerald-400">{supportFeedback}</p>
        )}
      </div>

      {/* Media: Before / After or Primary Photo */}
      <div className="p-4 sm:p-5 space-y-3">
        {hasAfterPhoto ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Sebelum</span>
              <div className="aspect-[4/3] rounded-lg overflow-hidden bg-[#0B1120] border border-slate-800">
                <img
                  src={resolveReportImageUrl(report.imageUrl)}
                  alt={`Kondisi awal ${report.ticketCode}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-medium text-emerald-400">
                Sesudah Perbaikan
              </span>
              <div className="aspect-[4/3] rounded-lg overflow-hidden bg-[#0B1120] border border-emerald-500/35">
                <img
                  src={resolveReportImageUrl(report.resolutionImageUrl)}
                  alt={`Bukti selesai ${report.ticketCode}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="aspect-[16/9] rounded-lg overflow-hidden bg-[#0B1120] border border-slate-800">
            <img
              src={resolveReportImageUrl(report.imageUrl)}
              alt={report.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        )}

        {/* 3-Step Progress Bar */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          {CITIZEN_STEP_LABELS.map((step, idx) => {
            const completed = idx <= activeStepIndex;
            const isCurrent = idx === activeStepIndex;
            return (
              <div key={step.key} className="space-y-1.5">
                <div
                  className={`h-1.5 rounded-full ${
                    completed
                      ? report.status === 'resolved'
                        ? 'bg-emerald-500'
                        : report.status === 'in_progress'
                          ? 'bg-amber-400'
                          : 'bg-slate-300'
                      : 'bg-slate-800'
                  }`}
                />
                <div className="flex items-center gap-1.5 text-xs">
                  {idx === 2 && completed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : idx === 1 && completed ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <Clock
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isCurrent ? 'text-slate-200' : 'text-slate-600'
                      }`}
                    />
                  )}
                  <span className={completed ? 'font-medium text-slate-100' : 'text-slate-500'}>
                    {step.label}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Findings, Officer Note & Timeline */}
      <div className="p-4 sm:p-5 space-y-3 flex-1 overflow-y-auto max-h-[280px]">
        <div className="space-y-1">
          <p className="text-[11px] font-medium text-slate-400">Ringkasan Penilaian AI</p>
          <p className="text-xs text-slate-300 leading-relaxed">{report.aiAnalysis}</p>
        </div>

        {report.adminNote && (
          <div className="pt-2 border-t border-slate-800 space-y-1">
            <p className="text-[11px] font-medium text-emerald-400">Pembaruan Dinas</p>
            <p className="text-xs text-slate-200 leading-relaxed">{report.adminNote}</p>
          </div>
        )}

        <div className="pt-2 border-t border-slate-800 space-y-2">
          <p className="text-[11px] font-medium text-slate-400">Riwayat Penanganan</p>
          <CitizenReportTimeline reportId={report.id} />
        </div>
      </div>
    </aside>
  );
}
