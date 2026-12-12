import { type FormEvent, useRef, useState } from 'react';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Camera, Crosshair, Loader2, Send, Sparkles, Upload } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { resolveReportImageUrl } from '../data/seedReports';
import { fetchReverseGeocode } from '../utils/reportActions';
import {
  BLUEPRINT_LIMITS,
  MUNICIPAL_DEPARTMENTS,
  REPORT_CATEGORIES,
  type AiTriageResult,
  type PriorityLevel,
  type ReportCategory,
} from '../types/report';

interface SubmitReportViewProps {
  uid: string;
  reporterLabel: string;
  onSubmitted: (reportId: string) => void;
  onCancel: () => void;
}

const PRESET_PHOTOS = [
  { key: 'preset:pothole', label: 'Jalan Berlubang' },
  { key: 'preset:streetlight', label: 'Lampu Jalan Miring' },
  { key: 'preset:drainage', label: 'Drainase Tersumbat' },
  { key: 'preset:sidewalk', label: 'Trotoar Retak' },
  { key: 'preset:trafficsign', label: 'Rambu Bengkok' },
] as const;

export function SubmitReportView({
  uid,
  reporterLabel,
  onSubmitted,
  onCancel,
}: SubmitReportViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [imageBase64, setImageBase64] = useState<string>('');
  const [imageMimeType, setImageMimeType] = useState<string>('image/jpeg');
  const [presetImageKey, setPresetImageKey] = useState<string>('preset:pothole');

  const [locationName, setLocationName] = useState('Jl. Medan Merdeka Selatan No. 14');
  const [district, setDistrict] = useState('Gambir, Jakarta Pusat');
  const [latitude, setLatitude] = useState(-6.1818);
  const [longitude, setLongitude] = useState(106.8271);
  const [citizenNote, setCitizenNote] = useState('');

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ReportCategory>('Jalan Berlubang');
  const [priority, setPriority] = useState<PriorityLevel>('sedang');
  const [aiAnalysis, setAiAnalysis] = useState('');
  const [aiReason, setAiReason] = useState('');
  const [assignedDepartment, setAssignedDepartment] = useState<string>(MUNICIPAL_DEPARTMENTS[0]);

  const [analyzing, setAnalyzing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewUrl = imageBase64 || resolveReportImageUrl(presetImageKey);

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Silakan pilih berkas gambar (JPG, PNG, atau WebP).');
      return;
    }
    setErrorMsg(null);
    setImageMimeType(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Browser tidak mendukung deteksi GPS otomatis.');
      return;
    }
    setLocating(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setLatitude(lat);
        setLongitude(lng);
        const geo = await fetchReverseGeocode(lat, lng);
        if (geo?.locationName) setLocationName(geo.locationName);
        if (geo?.district) setDistrict(geo.district);
        setLocating(false);
      },
      () => {
        setErrorMsg('Izin lokasi ditolak atau tidak tersedia. Gunakan koordinat manual.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleAnalyzeWithAi = async () => {
    setAnalyzing(true);
    setErrorMsg(null);

    try {
      let payloadImageBase64 = imageBase64;
      let payloadMimeType = imageMimeType;

      if (!payloadImageBase64) {
        const assetUrl = resolveReportImageUrl(presetImageKey);
        const assetResp = await fetch(assetUrl);
        const blob = await assetResp.blob();
        payloadMimeType = blob.type || 'image/jpeg';
        payloadImageBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => reject(new Error('Gagal membaca foto sampel.'));
          reader.readAsDataURL(blob);
        });
      }

      const response = await fetch('/api/analyze-damage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: payloadImageBase64,
          mimeType: payloadMimeType,
          locationName: `${locationName}, ${district}`,
          citizenNote,
        }),
      });

      const data = (await response.json()) as Partial<AiTriageResult> & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Analisis AI gagal dijalankan.');
      }

      if (data.title) setTitle(data.title);
      if (data.category) setCategory(data.category);
      if (data.priority) setPriority(data.priority);
      if (data.aiAnalysis) setAiAnalysis(data.aiAnalysis);
      if (data.aiReason) setAiReason(data.aiReason);
      if (data.suggestedDepartment) setAssignedDepartment(data.suggestedDepartment);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Gagal menghubungi layanan analisis Gemini AI.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmitReport = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanTitle = title.trim().slice(0, BLUEPRINT_LIMITS.titleMax);
    const trimmedAnalysis = aiAnalysis.trim();
    const cleanAnalysis = (
      trimmedAnalysis.length >= BLUEPRINT_LIMITS.aiAnalysisMin
        ? trimmedAnalysis
        : `Laporan visual ${category.toLowerCase()} di ${locationName.trim() || 'lokasi publik'} memerlukan verifikasi petugas lapangan.`
    ).slice(0, BLUEPRINT_LIMITS.aiAnalysisMax);

    const trimmedReason = aiReason.trim();
    const cleanReason = (
      trimmedReason.length >= BLUEPRINT_LIMITS.aiReasonMin
        ? trimmedReason
        : `Klasifikasi prioritas ${priority.toUpperCase()} berdasarkan tingkat gangguan fasilitas umum.`
    ).slice(0, BLUEPRINT_LIMITS.aiReasonMax);

    if (cleanTitle.length < BLUEPRINT_LIMITS.titleMin) {
      setErrorMsg('Judul laporan minimal 3 karakter. Klik Analisis AI atau isi judul secara manual.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      let persistedImageUrl = presetImageKey;

      if (imageBase64) {
        const uploadResp = await fetch('/api/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64,
            mimeType: imageMimeType,
          }),
        });
        const uploadData = (await uploadResp.json()) as { url?: string; error?: string };
        if (!uploadResp.ok || !uploadData.url) {
          throw new Error(uploadData.error || 'Gagal mengunggah gambar laporan.');
        }
        persistedImageUrl = uploadData.url.slice(0, BLUEPRINT_LIMITS.imageUrlMax);
      }

      const randomSuffix = Math.floor(100 + Math.random() * 900);
      const ticketCode = `LAP-2026-${randomSuffix}`;

      const reportRef = doc(collection(db, 'reports'));
      const activityRef = doc(collection(db, `reports/${reportRef.id}/activity`));

      const batch = writeBatch(db);
      batch.set(reportRef, {
        ticketCode,
        title: cleanTitle,
        category,
        priority,
        status: 'received',
        aiAnalysis: cleanAnalysis,
        aiReason: cleanReason,
        citizenNote: citizenNote.trim().slice(0, BLUEPRINT_LIMITS.citizenNoteMax),
        imageUrl: persistedImageUrl,
        resolutionImageUrl: '',
        locationName: locationName.trim().slice(0, BLUEPRINT_LIMITS.locationNameMax) || 'Lokasi Publik',
        district: district.trim().slice(0, BLUEPRINT_LIMITS.districtMax) || 'Jakarta Pusat',
        latitude: Number(latitude) || -6.2,
        longitude: Number(longitude) || 106.8166,
        assignedDepartment: assignedDepartment.slice(0, BLUEPRINT_LIMITS.departmentMax),
        adminNote: '',
        isPublic: true,
        supportCount: 1,
        reporterId: uid,
        reporterLabel: reporterLabel.slice(0, BLUEPRINT_LIMITS.reporterLabelMax),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(activityRef, {
        action: 'created',
        fromStatus: 'none',
        toStatus: 'received',
        note: `Laporan baru masuk dengan prioritas ${priority.toUpperCase()} (${category}).`,
        actorId: uid,
        actorLabel: reporterLabel.slice(0, BLUEPRINT_LIMITS.reporterLabelMax),
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      onSubmitted(reportRef.id);
    } catch (error) {
      if (error instanceof Error && error.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(error, OperationType.CREATE, 'reports');
      }
      setErrorMsg(error instanceof Error ? error.message : 'Gagal mengirim laporan ke Firestore.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Buat Laporan Infrastruktur Baru
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Unggah foto kerusakan, jalankan analisis Gemini AI untuk klasifikasi urgensi, lalu kirim langsung ke antrean real-time Command Center.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-800 text-slate-300 hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0"
        >
          Kembali ke Command Center
        </button>
      </div>

      <form onSubmit={handleSubmitReport} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-4">
            <div className="aspect-[4/3] w-full rounded-lg overflow-hidden bg-[#0B1120] border border-slate-800 relative">
              <img
                src={previewUrl}
                alt="Pratinjau foto kerusakan"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => handleFileChange(e.target.files?.[0])}
              className="hidden"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Unggah Foto
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-800 text-slate-300 hover:bg-slate-800/60 transition-colors whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5" />
                Kamera
              </button>
            </div>

            <div>
              <p className="text-[11px] font-medium text-slate-400 mb-2">
                Atau pilih foto sampel uji cepat:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_PHOTOS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => {
                      setImageBase64('');
                      setPresetImageKey(preset.key);
                    }}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      !imageBase64 && presetImageKey === preset.key
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#0B1120] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={analyzing}
              onClick={handleAnalyzeWithAi}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Menganalisis Foto dengan Gemini...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Analisis Foto dengan AI
                </>
              )}
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl bg-[#111827] border border-slate-800 p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sub-location" className="block text-xs text-slate-400 mb-1.5">
                Nama Jalan / Lokasi
              </label>
              <input
                id="sub-location"
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.locationNameMax}
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label htmlFor="sub-district" className="block text-xs text-slate-400 mb-1.5">
                Kecamatan / Wilayah
              </label>
              <input
                id="sub-district"
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.districtMax}
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label htmlFor="sub-lat" className="block text-xs text-slate-400 mb-1.5">
                Latitude
              </label>
              <input
                id="sub-lat"
                type="number"
                step="0.00001"
                value={latitude}
                onChange={(e) => setLatitude(Number(e.target.value))}
                className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label htmlFor="sub-lng" className="block text-xs text-slate-400 mb-1.5">
                Longitude
              </label>
              <input
                id="sub-lng"
                type="number"
                step="0.00001"
                value={longitude}
                onChange={(e) => setLongitude(Number(e.target.value))}
                className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <button
              type="button"
              disabled={locating}
              onClick={handleDetectGps}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-800 bg-[#0B1120] text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
              {locating ? 'Mendeteksi...' : 'Deteksi GPS'}
            </button>
          </div>

          <div>
            <label htmlFor="sub-title" className="block text-xs text-slate-400 mb-1.5">
              Judul Kerusakan (Hasil AI atau Manual)
            </label>
            <input
              id="sub-title"
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.titleMax}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Lubang Aspal Dalam di Jalur Lambat"
              className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="sub-category" className="block text-xs text-slate-400 mb-1.5">
                Kategori
              </label>
              <select
                id="sub-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ReportCategory)}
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
              <label htmlFor="sub-priority" className="block text-xs text-slate-400 mb-1.5">
                Prioritas AI
              </label>
              <select
                id="sub-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
              >
                <option value="tinggi">Tinggi</option>
                <option value="sedang">Sedang</option>
                <option value="rendah">Rendah</option>
              </select>
            </div>

            <div>
              <label htmlFor="sub-dept" className="block text-xs text-slate-400 mb-1.5">
                Rekomendasi Dinas
              </label>
              <select
                id="sub-dept"
                value={assignedDepartment}
                onChange={(e) => setAssignedDepartment(e.target.value)}
                className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
              >
                {MUNICIPAL_DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="sub-analysis" className="block text-xs text-slate-400 mb-1.5">
              Ringkasan Teknis AI
            </label>
            <textarea
              id="sub-analysis"
              rows={2}
              maxLength={BLUEPRINT_LIMITS.aiAnalysisMax}
              value={aiAnalysis}
              onChange={(e) => setAiAnalysis(e.target.value)}
              placeholder="Akan terisi otomatis setelah analisis Gemini AI..."
              className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 resize-none"
            />
          </div>

          <div>
            <label htmlFor="sub-note" className="block text-xs text-slate-400 mb-1.5">
              Catatan Tambahan Warga (Opsional)
            </label>
            <textarea
              id="sub-note"
              rows={2}
              maxLength={BLUEPRINT_LIMITS.citizenNoteMax}
              value={citizenNote}
              onChange={(e) => setCitizenNote(e.target.value)}
              placeholder="Informasi kondisi sekitar atau landmark terdekat..."
              className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 resize-none"
            />
          </div>

          {errorMsg && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Mengirim Laporan...' : 'Kirim Laporan ke Command Center'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
