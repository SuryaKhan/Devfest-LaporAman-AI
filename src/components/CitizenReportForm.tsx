import { type ChangeEvent, type FormEvent, useRef } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Archive,
  Camera,
  Crosshair,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  ThumbsUp,
  Trash2,
  Upload,
} from 'lucide-react';
import { resolveReportImageUrl } from '../data/seedReports';
import {
  BLUEPRINT_LIMITS,
  REPORT_CATEGORIES,
  type AiTriageResult,
  type InfrastructureReport,
  type PriorityLevel,
  type ReportCategory,
} from '../types/report';
import type { OfflineReportDraft } from '../utils/offlineDrafts';
import type { NearbyReportMatch } from '../utils/reportActions';
import { CITIZEN_PRIORITY_INFO } from './CitizenTicketInspector';

export const CITIZEN_PRESET_SAMPLES = [
  {
    key: 'preset:pothole',
    label: 'Jalan Berlubang',
    defaultLocation: 'Jl. KH. Wahid Hasyim No. 42',
    defaultDistrict: 'Menteng, Jakarta Pusat',
    lat: -6.1874,
    lng: 106.8235,
  },
  {
    key: 'preset:streetlight',
    label: 'Lampu Jalan Miring',
    defaultLocation: 'Jl. Jenderal Sudirman Kav. 18',
    defaultDistrict: 'Tanah Abang, Jakarta Pusat',
    lat: -6.2088,
    lng: 106.8219,
  },
  {
    key: 'preset:drainage',
    label: 'Drainase Tersumbat',
    defaultLocation: 'Jl. Tebet Barat Dalam Raya No. 11',
    defaultDistrict: 'Tebet, Jakarta Selatan',
    lat: -6.2315,
    lng: 106.8492,
  },
  {
    key: 'preset:sidewalk',
    label: 'Trotoar Retak',
    defaultLocation: 'Jl. Taman Suropati Utara No. 5',
    defaultDistrict: 'Menteng, Jakarta Pusat',
    lat: -6.1994,
    lng: 106.8326,
  },
  {
    key: 'preset:trafficsign',
    label: 'Rambu Lalu Lintas',
    defaultLocation: 'Simpang Jl. Kebon Sirih - Sabang',
    defaultDistrict: 'Gambir, Jakarta Pusat',
    lat: -6.1831,
    lng: 106.8256,
  },
] as const;

interface CitizenReportFormProps {
  user: User | null;
  isOnline: boolean;
  previewUrl: string;
  imageBase64: string;
  presetKey: string;
  locationName: string;
  district: string;
  latitude: number;
  longitude: number;
  citizenNote: string;
  aiResult: AiTriageResult | null;
  title: string;
  category: ReportCategory;
  priority: PriorityLevel;
  aiAnalysis: string;
  aiReason: string;
  assignedDepartment: string;
  analyzing: boolean;
  locating: boolean;
  geocodeHint: string | null;
  submitting: boolean;
  signingIn: boolean;
  formError: string | null;
  nearbyMatches: NearbyReportMatch[];
  offlineDrafts: OfflineReportDraft[];
  syncingDrafts: boolean;
  onSelectPreset: (sample: (typeof CITIZEN_PRESET_SAMPLES)[number]) => void;
  onFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onLocationNameChange: (val: string) => void;
  onDistrictChange: (val: string) => void;
  onDetectGps: () => void;
  onAnalyzePhoto: () => void;
  onTitleChange: (val: string) => void;
  onCategoryChange: (val: ReportCategory) => void;
  onPriorityChange: (val: PriorityLevel) => void;
  onCitizenNoteChange: (val: string) => void;
  onSupportNearby: (report: InfrastructureReport) => void;
  onViewTicket: (report: InfrastructureReport) => void;
  onDismissDuplicate: () => void;
  onSaveOfflineDraft: () => void;
  onLoadDraft: (draft: OfflineReportDraft) => void;
  onSyncSingleDraft: (draft: OfflineReportDraft) => void;
  onSyncAllDrafts: () => void;
  onDeleteDraft: (draftId: string) => void;
  onSubmit: (e: FormEvent) => void;
}

export function CitizenReportForm({
  user,
  isOnline,
  previewUrl,
  imageBase64,
  presetKey,
  locationName,
  district,
  latitude,
  longitude,
  citizenNote,
  aiResult,
  title,
  category,
  priority,
  aiAnalysis,
  aiReason,
  assignedDepartment,
  analyzing,
  locating,
  geocodeHint,
  submitting,
  signingIn,
  formError,
  nearbyMatches,
  offlineDrafts,
  syncingDrafts,
  onSelectPreset,
  onFileChange,
  onLocationNameChange,
  onDistrictChange,
  onDetectGps,
  onAnalyzePhoto,
  onTitleChange,
  onCategoryChange,
  onPriorityChange,
  onCitizenNoteChange,
  onSupportNearby,
  onViewTicket,
  onDismissDuplicate,
  onSaveOfflineDraft,
  onLoadDraft,
  onSyncSingleDraft,
  onSyncAllDrafts,
  onDeleteDraft,
  onSubmit,
}: CitizenReportFormProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="space-y-6">
      {offlineDrafts.length > 0 && (
        <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
              <Archive className="w-4 h-4 text-emerald-400" />
              <span>Draf Laporan Tersimpan Offline ({offlineDrafts.length})</span>
            </div>
            {isOnline && (
              <button
                type="button"
                disabled={syncingDrafts}
                onClick={onSyncAllDrafts}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingDrafts ? 'animate-spin' : ''}`} />
                Kirim Semua Draf
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-800">
            {offlineDrafts.map((draft) => (
              <div
                key={draft.id}
                className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-slate-100 truncate">{draft.title}</p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {draft.category} · {draft.locationName}, {draft.district}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onLoadDraft(draft)}
                    className="px-2.5 py-1 rounded-md border border-slate-700 bg-[#0B1120] text-slate-200 hover:bg-slate-800"
                  >
                    Muat
                  </button>
                  {isOnline && (
                    <button
                      type="button"
                      disabled={syncingDrafts}
                      onClick={() => onSyncSingleDraft(draft)}
                      className="px-2.5 py-1 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30"
                    >
                      Kirim
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteDraft(draft.id)}
                    className="p-1 text-slate-400 hover:text-rose-400"
                    aria-label="Hapus draf"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={onSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Column: Photo & Location */}
        <div className="lg:col-span-6 rounded-xl bg-[#111827] border border-slate-800 p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                1. Foto Kerusakan & Lokasi
              </h2>
              <span className="text-xs text-slate-400">Otomatisasi alamat GPS</span>
            </div>

            <div className="relative aspect-[4/3] w-full rounded-lg overflow-hidden bg-[#0B1120] border border-slate-800">
              <img
                src={previewUrl}
                alt="Foto kerusakan infrastruktur"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 text-xs text-slate-100">
                <span className="truncate font-medium">{locationName}</span>
                <span className="font-mono tabular-nums text-[11px] text-slate-300 shrink-0">
                  {latitude.toFixed(4)}, {longitude.toFixed(4)}
                </span>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={onFileChange}
              className="hidden"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Pilih Foto Perangkat
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5" />
                Potret Kamera
              </button>
            </div>

            <div>
              <p className="text-[11px] text-slate-400 mb-2">
                Atau uji cepat dengan sampel kondisi lapangan:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {CITIZEN_PRESET_SAMPLES.map((sample) => (
                  <button
                    key={sample.key}
                    type="button"
                    onClick={() => onSelectPreset(sample)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      !imageBase64 && presetKey === sample.key
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#0B1120] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label htmlFor="cit-loc" className="block text-xs text-slate-400 mb-1">
                  Alamat / Nama Jalan
                </label>
                <input
                  id="cit-loc"
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.locationNameMax}
                  value={locationName}
                  onChange={(e) => onLocationNameChange(e.target.value)}
                  className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="cit-dist" className="block text-xs text-slate-400 mb-1">
                  Kecamatan / Kota
                </label>
                <div className="flex gap-2">
                  <input
                    id="cit-dist"
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.districtMax}
                    value={district}
                    onChange={(e) => onDistrictChange(e.target.value)}
                    className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    disabled={locating}
                    onClick={onDetectGps}
                    title="Deteksi koordinat GPS & isi alamat otomatis"
                    className="px-3 py-2 rounded-lg border border-slate-800 bg-[#0B1120] text-emerald-400 hover:bg-slate-800 transition-colors shrink-0"
                  >
                    {locating ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Crosshair className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {geocodeHint && <p className="text-[11px] text-emerald-400">{geocodeHint}</p>}
          </div>

          <button
            type="button"
            disabled={analyzing}
            onClick={onAnalyzePhoto}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-semibold rounded-lg bg-slate-100 text-slate-950 hover:bg-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {analyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Menganalisis foto kerusakan...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-emerald-600" />
                Analisis Foto dengan AI
              </>
            )}
          </button>
        </div>

        {/* Right Column: AI Results & Submit */}
        <div className="lg:col-span-6 rounded-xl bg-[#111827] border border-slate-800 p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                2. Ringkasan Triage AI & Pengiriman
              </h2>
              {aiResult && (
                <span className={`text-xs font-semibold ${CITIZEN_PRIORITY_INFO[priority].colorClass}`}>
                  {CITIZEN_PRIORITY_INFO[priority].label}
                </span>
              )}
            </div>

            {!aiResult && !title ? (
              <div className="py-3 px-4 rounded-lg bg-[#0B1120] border border-slate-800 space-y-1.5">
                <p className="text-xs font-medium text-slate-200">
                  Siap Memindai Foto
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Tekan <span className="text-slate-200 font-medium">Analisis Foto dengan AI</span> untuk mengisi judul, kategori kerusakan, tingkat bahaya, dan dinas tujuan secara otomatis—atau lengkapi manual di bawah.
                </p>
              </div>
            ) : (
              <div className="py-3 px-4 rounded-lg bg-[#0B1120] border border-emerald-500/30 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-emerald-400">Hasil Deteksi Teknis</span>
                  <span className="text-slate-400">{assignedDepartment}</span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{aiAnalysis}</p>
                {aiReason && (
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Alasan Urgensi: {aiReason}
                  </p>
                )}
              </div>
            )}

            <div>
              <label htmlFor="cit-title" className="block text-xs text-slate-400 mb-1.5">
                Judul Singkat Kerusakan
              </label>
              <input
                id="cit-title"
                type="text"
                maxLength={BLUEPRINT_LIMITS.titleMax}
                value={title}
                onChange={(e) => onTitleChange(e.target.value)}
                placeholder="Otomatis terisi oleh AI atau tulis singkat..."
                className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2.5 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="cit-cat" className="block text-xs text-slate-400 mb-1.5">
                  Kategori Fasilitas
                </label>
                <select
                  id="cit-cat"
                  value={category}
                  onChange={(e) => onCategoryChange(e.target.value as ReportCategory)}
                  className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  {REPORT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cit-prio" className="block text-xs text-slate-400 mb-1.5">
                  Perkiraan Urgensi
                </label>
                <select
                  id="cit-prio"
                  value={priority}
                  onChange={(e) => onPriorityChange(e.target.value as PriorityLevel)}
                  className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="tinggi">Tinggi (Bahaya / Darurat)</option>
                  <option value="sedang">Sedang (Mengganggu)</option>
                  <option value="rendah">Rendah (Perawatan Ringan)</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="cit-note" className="text-xs text-slate-400">
                  Catatan Tambahan (Opsional)
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {citizenNote.length}/{BLUEPRINT_LIMITS.citizenNoteMax}
                </span>
              </div>
              <textarea
                id="cit-note"
                rows={3}
                maxLength={BLUEPRINT_LIMITS.citizenNoteMax}
                value={citizenNote}
                onChange={(e) => onCitizenNoteChange(e.target.value)}
                placeholder="Contoh: Lubang cukup dalam di lajur kiri dekat halte, rawan saat hujan..."
                className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 resize-none"
              />
            </div>

            {nearbyMatches.length > 0 && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/35 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-0.5">
                    <p className="font-semibold text-amber-300">
                      Laporan serupa terdeteksi ~{nearbyMatches[0].distanceMeters} m dari titik ini
                    </p>
                    <p className="text-slate-300">
                      <span className="font-mono">{nearbyMatches[0].report.ticketCode}</span> ·{' '}
                      {nearbyMatches[0].report.title} ({nearbyMatches[0].report.supportCount} dukungan)
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSupportNearby(nearbyMatches[0].report)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500 text-slate-950 text-[11px] font-semibold hover:bg-emerald-400 whitespace-nowrap shrink-0"
                  >
                    <ThumbsUp className="w-3 h-3" />
                    Gabung &amp; Dukung (+1)
                  </button>
                  <button
                    type="button"
                    onClick={() => onViewTicket(nearbyMatches[0].report)}
                    className="px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#0B1120] text-[11px] text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    Lihat Tiket
                  </button>
                  <button
                    type="button"
                    onClick={onDismissDuplicate}
                    className="text-[11px] text-slate-400 hover:text-slate-200 underline ml-auto"
                  >
                    Tetap buat laporan baru
                  </button>
                </div>
              </div>
            )}

            {formError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
                {formError}
              </p>
            )}
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-800">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="submit"
                disabled={submitting || signingIn}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                {!isOnline
                  ? 'Simpan sebagai Draf Offline'
                  : submitting
                    ? 'Mengirim Laporan...'
                    : user
                      ? 'Kirim Laporan Sekarang'
                      : 'Masuk Google & Kirim Laporan'}
              </button>

              <button
                type="button"
                onClick={onSaveOfflineDraft}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-medium rounded-lg border border-slate-700 bg-[#0B1120] text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Archive className="w-3.5 h-3.5 text-slate-400" />
                Simpan Draf
              </button>
            </div>
            {!user && (
              <p className="text-[11px] text-slate-500 text-center">
                Verifikasi 1-klik dengan Google menjaga antrean kota bebas laporan palsu.
              </p>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
