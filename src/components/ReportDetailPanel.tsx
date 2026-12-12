import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  Camera,
  Check,
  ExternalLink,
  ImageOff,
  Loader2,
  MapPin,
  Printer,
  Save,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { resolveReportImageUrl } from '../data/seedReports';
import { WorkOrderModal } from './WorkOrderModal';
import {
  BLUEPRINT_LIMITS,
  MUNICIPAL_DEPARTMENTS,
  type InfrastructureReport,
  type PriorityLevel,
  type ReportActivity,
  type ReportStatus,
} from '../types/report';

interface ReportDetailPanelProps {
  report: InfrastructureReport | null;
  isAdmin: boolean;
  actorId: string;
  actorLabel: string;
  onReportDeleted?: () => void;
}

const STATUS_OPTIONS: Array<{ value: ReportStatus; label: string }> = [
  { value: 'received', label: 'Diterima' },
  { value: 'in_progress', label: 'Diproses' },
  { value: 'resolved', label: 'Selesai' },
];

const PRIORITY_OPTIONS: Array<{ value: PriorityLevel; label: string }> = [
  { value: 'tinggi', label: 'Tinggi' },
  { value: 'sedang', label: 'Sedang' },
  { value: 'rendah', label: 'Rendah' },
];

function formatTimestamp(ts: InfrastructureReport['createdAt']): string {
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

export function ReportDetailPanel({
  report,
  isAdmin,
  actorId,
  actorLabel,
  onReportDeleted,
}: ReportDetailPanelProps) {
  const afterFileInputRef = useRef<HTMLInputElement | null>(null);

  const [status, setStatus] = useState<ReportStatus>('received');
  const [priority, setPriority] = useState<PriorityLevel>('sedang');
  const [department, setDepartment] = useState<string>(MUNICIPAL_DEPARTMENTS[0]);
  const [adminNote, setAdminNote] = useState('');
  const [resolutionImageUrl, setResolutionImageUrl] = useState('');
  const [uploadingAfter, setUploadingAfter] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [activities, setActivities] = useState<ReportActivity[]>([]);
  const [showWorkOrder, setShowWorkOrder] = useState(false);

  useEffect(() => {
    if (!report) return;
    setStatus(report.status);
    setPriority(report.priority);
    setDepartment(report.assignedDepartment || MUNICIPAL_DEPARTMENTS[0]);
    setAdminNote(report.adminNote || '');
    setResolutionImageUrl(report.resolutionImageUrl || '');
    setSaveFeedback(null);
    setSaveError(null);
    setConfirmDelete(false);
    setImgError(false);
  }, [
    report?.id,
    report?.status,
    report?.priority,
    report?.assignedDepartment,
    report?.adminNote,
    report?.resolutionImageUrl,
  ]);

  useEffect(() => {
    if (!report) {
      setActivities([]);
      return;
    }

    const activityPath = `reports/${report.id}/activity`;
    const activityQuery = query(
      collection(db, activityPath),
      orderBy('createdAt', 'desc'),
      limit(20)
    );

    const unsubscribe = onSnapshot(
      activityQuery,
      (snapshot) => {
        const items: ReportActivity[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            action: data.action,
            fromStatus: data.fromStatus,
            toStatus: data.toStatus,
            note: data.note,
            actorId: data.actorId,
            actorLabel: data.actorLabel,
            createdAt: data.createdAt ?? null,
          };
        });
        setActivities(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, activityPath);
      }
    );

    return unsubscribe;
  }, [report?.id]);

  if (!report) {
    return (
      <aside className="rounded-xl bg-[#111827] border border-slate-800 p-6 flex flex-col items-center justify-center text-center min-h-[420px]">
        <p className="text-sm font-semibold text-slate-200">
          Pilih Laporan untuk Inspeksi
        </p>
        <p className="mt-1.5 text-xs text-slate-400 max-w-xs leading-relaxed">
          Klik salah satu laporan di daftar atau di peta untuk meninjau analisis visual AI, melampirkan bukti perbaikan, dan memperbarui status penanganan.
        </p>
      </aside>
    );
  }

  const hasChanges =
    status !== report.status ||
    priority !== report.priority ||
    department !== report.assignedDepartment ||
    adminNote.trim() !== (report.adminNote || '').trim() ||
    resolutionImageUrl.trim() !== (report.resolutionImageUrl || '').trim();

  const handleUploadAfterPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setUploadingAfter(true);
    setSaveError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(new Error('Gagal membaca berkas foto.'));
        reader.readAsDataURL(file);
      });

      const resp = await fetch('/api/upload-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl, mimeType: file.type }),
      });
      const json = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !json.url) {
        throw new Error(json.error || 'Gagal mengunggah foto bukti perbaikan.');
      }
      setResolutionImageUrl(json.url.slice(0, BLUEPRINT_LIMITS.imageUrlMax));
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Gagal mengunggah foto perbaikan.'
      );
    } finally {
      setUploadingAfter(false);
    }
  };

  const handleSaveUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !hasChanges || saving) return;

    setSaving(true);
    setSaveError(null);
    setSaveFeedback(null);

    const trimmedNote = adminNote.trim().slice(0, BLUEPRINT_LIMITS.adminNoteMax);
    const trimmedDept = department.trim().slice(0, BLUEPRINT_LIMITS.departmentMax);
    const trimmedAfterUrl = resolutionImageUrl.trim().slice(0, BLUEPRINT_LIMITS.imageUrlMax);

    const reportPath = `reports/${report.id}`;
    try {
      const batch = writeBatch(db);
      const reportRef = doc(db, 'reports', report.id);

      batch.update(reportRef, {
        status,
        priority,
        assignedDepartment: trimmedDept,
        adminNote: trimmedNote,
        resolutionImageUrl: trimmedAfterUrl,
        updatedAt: serverTimestamp(),
      });

      const statusLabelMap: Record<ReportStatus, string> = {
        received: 'Diterima',
        in_progress: 'Diproses',
        resolved: 'Selesai',
      };

      const changeSummaryParts: string[] = [];
      if (status !== report.status) {
        changeSummaryParts.push(
          `Status diubah dari ${statusLabelMap[report.status]} ke ${statusLabelMap[status]}`
        );
      }
      if (priority !== report.priority) {
        changeSummaryParts.push(`Prioritas disesuaikan ke ${priority.toUpperCase()}`);
      }
      if (trimmedDept !== report.assignedDepartment) {
        changeSummaryParts.push(`Disposisi ke ${trimmedDept}`);
      }
      if (trimmedAfterUrl && trimmedAfterUrl !== report.resolutionImageUrl) {
        changeSummaryParts.push('Foto bukti perbaikan (Sesudah) dilampirkan');
      }
      if (trimmedNote && trimmedNote !== report.adminNote) {
        changeSummaryParts.push(`Catatan: ${trimmedNote}`);
      }

      const activityRef = doc(collection(db, `reports/${report.id}/activity`));
      batch.set(activityRef, {
        action:
          status !== report.status
            ? 'status_updated'
            : priority !== report.priority
              ? 'priority_updated'
              : 'dispatched',
        fromStatus: report.status,
        toStatus: status,
        note: (changeSummaryParts.join(' · ') || 'Pembaruan disposisi operator.').slice(
          0,
          BLUEPRINT_LIMITS.activityNoteMax
        ),
        actorId,
        actorLabel: actorLabel.slice(0, BLUEPRINT_LIMITS.reporterLabelMax),
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      setSaveFeedback('Perubahan status & bukti tersimpan ke Firestore');
    } catch (error) {
      if (error instanceof Error && error.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(error, OperationType.UPDATE, reportPath);
      }
      setSaveError(error instanceof Error ? error.message : 'Gagal menyimpan pembaruan.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteReport = async () => {
    if (!isAdmin || deleting) return;
    setDeleting(true);
    const reportPath = `reports/${report.id}`;
    try {
      await deleteDoc(doc(db, 'reports', report.id));
      onReportDeleted?.();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, reportPath);
    } finally {
      setDeleting(false);
    }
  };

  const resolvedBeforeImg = resolveReportImageUrl(report.imageUrl);
  const resolvedAfterImg = resolutionImageUrl ? resolveReportImageUrl(resolutionImageUrl) : '';
  const mapsUrl = `https://www.google.com/maps?q=${report.latitude},${report.longitude}`;

  return (
    <aside className="rounded-xl bg-[#111827] border border-slate-800 overflow-hidden flex flex-col">
      {resolvedAfterImg ? (
        <div className="grid grid-cols-2 gap-0.5 bg-slate-950 border-b border-slate-800">
          <div className="relative aspect-[4/3] bg-slate-900 overflow-hidden">
            <img
              src={resolvedBeforeImg}
              alt={`${report.title} - Sebelum`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
            <span className="absolute bottom-2 left-2.5 text-[11px] font-semibold text-rose-300">
              Sebelum
            </span>
          </div>
          <div className="relative aspect-[4/3] bg-slate-900 overflow-hidden">
            <img
              src={resolvedAfterImg}
              alt={`${report.title} - Sesudah`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
            <span className="absolute bottom-2 left-2.5 text-[11px] font-semibold text-emerald-300">
              Sesudah Perbaikan
            </span>
          </div>
        </div>
      ) : (
        <div className="relative aspect-[16/10] w-full bg-slate-900 overflow-hidden">
          {!imgError && resolvedBeforeImg ? (
            <img
              src={resolvedBeforeImg}
              alt={report.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 text-slate-500 p-4 text-center">
              <ImageOff className="w-7 h-7 mb-2 text-slate-600" />
              <span className="text-xs font-medium text-slate-400">{report.category}</span>
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />

          <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-300 font-mono tabular-nums">
                <span>{report.ticketCode}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{report.district}</span>
              </div>
              <p className="text-sm font-semibold text-white truncate mt-0.5">
                {report.locationName}
              </p>
            </div>
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-700/80 text-xs font-medium text-slate-200 hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <MapPin className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-mono tabular-nums">
                {report.latitude.toFixed(4)}, {report.longitude.toFixed(4)}
              </span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </a>
          </div>
        </div>
      )}

      <div className="p-5 space-y-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 mb-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-slate-300">{report.ticketCode}</span>
              <span aria-hidden="true">·</span>
              <span>{report.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatTimestamp(report.createdAt)}</span>
            </div>
            <span className="inline-flex items-center gap-1 text-emerald-400 font-mono tabular-nums font-medium">
              <ThumbsUp className="w-3.5 h-3.5" />
              {report.supportCount}
            </span>
          </div>
          <h3 className="text-base font-semibold text-slate-100 leading-snug">
            {report.title}
          </h3>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-400">
              {report.locationName} · {report.district}
            </p>
            <button
              type="button"
              onClick={() => setShowWorkOrder(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-[#0B1120] text-[11px] font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5 text-emerald-400" />
              Surat Tugas
            </button>
          </div>
        </div>

        <div className="border-t border-slate-800 pt-4 space-y-3">
          <div>
            <p className="text-xs font-medium text-emerald-400 mb-1">
              Analisis Visual Gemini AI
            </p>
            <p className="text-xs text-slate-300 leading-relaxed">{report.aiAnalysis}</p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-400 mb-1">Dasar Penentuan Urgensi</p>
            <p className="text-xs text-slate-300 leading-relaxed">{report.aiReason}</p>
          </div>
          {report.citizenNote && (
            <div>
              <p className="text-xs font-medium text-slate-400 mb-1">Catatan Pelapor</p>
              <p className="text-xs text-slate-300 leading-relaxed">{report.citizenNote}</p>
            </div>
          )}
        </div>

        <form onSubmit={handleSaveUpdate} className="border-t border-slate-800 pt-4 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-200">
              Pembaruan Status & Disposisi
            </h4>
            {!isAdmin && <span className="text-xs text-amber-400">Mode Baca Saja</span>}
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Status Penanganan</label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#0B1120] border border-slate-800">
              {STATUS_OPTIONS.map((opt) => {
                const active = status === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => setStatus(opt.value)}
                    className={`py-2 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? opt.value === 'resolved'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : opt.value === 'in_progress'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            : 'bg-slate-800 text-slate-100 border border-slate-700'
                        : 'text-slate-400 hover:text-slate-200 disabled:opacity-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="detail-priority" className="block text-xs text-slate-400 mb-1.5">
                Tingkat Prioritas
              </label>
              <select
                id="detail-priority"
                disabled={!isAdmin}
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
              >
                {PRIORITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="detail-department" className="block text-xs text-slate-400 mb-1.5">
                Dinas Terkait
              </label>
              <select
                id="detail-department"
                disabled={!isAdmin}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
              >
                {MUNICIPAL_DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isAdmin && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">
                  Foto Bukti Perbaikan (Sesudah)
                </span>
                {resolutionImageUrl && (
                  <button
                    type="button"
                    onClick={() => setResolutionImageUrl('')}
                    className="text-[11px] text-slate-400 hover:text-rose-400"
                  >
                    Hapus Foto Sesudah
                  </button>
                )}
              </div>
              <input
                ref={afterFileInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadAfterPhoto}
                className="hidden"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingAfter}
                  onClick={() => afterFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 bg-[#0B1120] text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {uploadingAfter ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  Unggah Foto Sesudah
                </button>
                <button
                  type="button"
                  onClick={() => setResolutionImageUrl('preset:repaired-sidewalk')}
                  className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 transition-colors whitespace-nowrap shrink-0"
                >
                  Gunakan Sampel Foto Selesai
                </button>
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="detail-admin-note" className="text-xs text-slate-400">
                Instruksi Lapangan / Catatan Penyelesaian
              </label>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {adminNote.length}/{BLUEPRINT_LIMITS.adminNoteMax}
              </span>
            </div>
            <textarea
              id="detail-admin-note"
              rows={2}
              disabled={!isAdmin}
              maxLength={BLUEPRINT_LIMITS.adminNoteMax}
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              placeholder="Tambahkan arahan untuk tim dinas lapangan..."
              className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 disabled:opacity-60 resize-none"
            />
          </div>

          {saveError && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
              {saveError}
            </p>
          )}
          {saveFeedback && (
            <p className="text-xs text-emerald-400 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              {saveFeedback}
            </p>
          )}

          {isAdmin && (
            <div className="flex items-center justify-between gap-3 pt-1">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-400 hover:text-rose-400 rounded-lg hover:bg-rose-500/10 transition-colors whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteReport}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-500 text-white hover:bg-rose-400 transition-colors whitespace-nowrap shrink-0"
                  >
                    {deleting ? 'Menghapus...' : 'Konfirmasi Hapus'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
                  >
                    Batal
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={!hasChanges || saving}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          )}
        </form>

        <div className="border-t border-slate-800 pt-4">
          <h4 className="text-xs font-semibold text-slate-200 mb-3">
            Riwayat Penanganan
          </h4>
          {activities.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada log aktivitas tercatat.</p>
          ) : (
            <div className="space-y-3 max-h-48 overflow-y-auto pr-1">
              {activities.map((act) => (
                <div
                  key={act.id}
                  className="text-xs space-y-0.5 pb-2.5 border-b border-slate-800/70 last:border-b-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2 text-slate-400">
                    <span className="font-medium text-slate-200 truncate">{act.actorLabel}</span>
                    <span className="font-mono tabular-nums text-[11px] shrink-0">
                      {formatTimestamp(act.createdAt)}
                    </span>
                  </div>
                  <p className="text-slate-400 leading-relaxed">{act.note}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {showWorkOrder && (
        <WorkOrderModal
          report={report}
          operatorLabel={actorLabel}
          onClose={() => setShowWorkOrder(false)}
        />
      )}
    </aside>
  );
}
