import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Crosshair,
  Globe,
  LayoutDashboard,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Trash2,
  Upload,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { resolveReportImageUrl } from '../data/seedReports';
import {
  BLUEPRINT_LIMITS,
  MUNICIPAL_DEPARTMENTS,
  REPORT_CATEGORIES,
  type AiTriageResult,
  type InfrastructureReport,
  type PriorityLevel,
  type ReportActivity,
  type ReportCategory,
  type ReportStatus,
} from '../types/report';
import { IncidentMap } from './IncidentMap';
import { OfflineBanner } from './OfflineBanner';
import { PWAInstallButton } from './PWAInstallButton';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  compressDataUrlForDraft,
  loadOfflineDrafts,
  saveOfflineDrafts,
  type OfflineReportDraft,
} from '../utils/offlineDrafts';
import {
  fetchReverseGeocode,
  findNearbyActiveReports,
  supportReport,
} from '../utils/reportActions';

interface CitizenPortalProps {
  user: User | null;
  isAdmin: boolean;
  onSwitchToAdmin: () => void;
}

const PRESET_SAMPLES = [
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

const PRIORITY_INFO: Record<PriorityLevel, { label: string; colorClass: string }> = {
  tinggi: { label: 'Prioritas Tinggi', colorClass: 'text-rose-400' },
  sedang: { label: 'Prioritas Sedang', colorClass: 'text-amber-400' },
  rendah: { label: 'Prioritas Rendah', colorClass: 'text-sky-400' },
};

const STEP_LABELS: Array<{ key: ReportStatus; label: string; desc: string }> = [
  { key: 'received', label: 'Diterima', desc: 'Masuk antrean Command Center' },
  { key: 'in_progress', label: 'Diproses', desc: 'Ditangani petugas lapangan' },
  { key: 'resolved', label: 'Selesai', desc: 'Perbaikan telah tuntas' },
];

function formatDateId(ts: InfrastructureReport['createdAt']): string {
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

function mapSnapshotReport(id: string, d: Record<string, unknown>): InfrastructureReport {
  return {
    id,
    ticketCode: String(d.ticketCode || ''),
    title: String(d.title || ''),
    category: (d.category as ReportCategory) || 'Fasilitas Umum Lainnya',
    priority: (d.priority as PriorityLevel) || 'sedang',
    status: (d.status as ReportStatus) || 'received',
    aiAnalysis: String(d.aiAnalysis || ''),
    aiReason: String(d.aiReason || ''),
    citizenNote: String(d.citizenNote || ''),
    imageUrl: String(d.imageUrl || ''),
    resolutionImageUrl: String(d.resolutionImageUrl || ''),
    locationName: String(d.locationName || ''),
    district: String(d.district || ''),
    latitude: Number(d.latitude) || -6.2,
    longitude: Number(d.longitude) || 106.8166,
    assignedDepartment: String(d.assignedDepartment || 'Dinas Bina Marga'),
    adminNote: String(d.adminNote || ''),
    isPublic: d.isPublic === undefined ? true : Boolean(d.isPublic),
    supportCount: Number(d.supportCount ?? 0),
    reporterId: String(d.reporterId || ''),
    reporterLabel: String(d.reporterLabel || 'Warga'),
    createdAt: (d.createdAt as InfrastructureReport['createdAt']) ?? null,
    updatedAt: (d.updatedAt as InfrastructureReport['updatedAt']) ?? null,
  };
}

function CitizenReportTimeline({ reportId }: { reportId: string }) {
  const [activities, setActivities] = useState<ReportActivity[]>([]);

  useEffect(() => {
    const path = `reports/${reportId}/activity`;
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(10));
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
    <div className="mt-3 pt-3 border-t border-slate-800 space-y-2.5">
      {activities.map((act) => (
        <div key={act.id} className="flex items-start justify-between gap-3 text-xs">
          <div className="min-w-0">
            <span className="font-medium text-slate-200">{act.actorLabel}</span>
            <p className="text-slate-400 leading-relaxed">{act.note}</p>
          </div>
          <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
            {formatDateId(act.createdAt)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function CitizenPortal({ user, isAdmin, onSwitchToAdmin }: CitizenPortalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [imageBase64, setImageBase64] = useState('');
  const [imageMimeType, setImageMimeType] = useState('image/jpeg');
  const [presetKey, setPresetKey] = useState<string>('preset:pothole');

  const [locationName, setLocationName] = useState('Jl. KH. Wahid Hasyim No. 42');
  const [district, setDistrict] = useState('Menteng, Jakarta Pusat');
  const [latitude, setLatitude] = useState(-6.1874);
  const [longitude, setLongitude] = useState(106.8235);
  const [citizenNote, setCitizenNote] = useState('');

  const [aiResult, setAiResult] = useState<AiTriageResult | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ReportCategory>('Jalan Berlubang');
  const [priority, setPriority] = useState<PriorityLevel>('tinggi');
  const [aiAnalysis, setAiAnalysis] = useState('');
  const [aiReason, setAiReason] = useState('');
  const [assignedDepartment, setAssignedDepartment] = useState<string>(MUNICIPAL_DEPARTMENTS[0]);

  const [analyzing, setAnalyzing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geocodeHint, setGeocodeHint] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<string | null>(null);

  const [publicReports, setPublicReports] = useState<InfrastructureReport[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [myReports, setMyReports] = useState<InfrastructureReport[]>([]);
  const [loadingMyReports, setLoadingMyReports] = useState(false);

  const [boardTab, setBoardTab] = useState<'public' | 'mine'>('public');
  const [boardSort, setBoardSort] = useState<'newest' | 'most_supported'>('newest');
  const [ticketSearch, setTicketSearch] = useState('');
  const [selectedPublicId, setSelectedPublicId] = useState<string | null>(null);
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);

  const [supportingId, setSupportingId] = useState<string | null>(null);
  const [supportFeedback, setSupportFeedback] = useState<Record<string, string>>({});

  const isOnline = useOnlineStatus();
  const [offlineDrafts, setOfflineDrafts] = useState<OfflineReportDraft[]>(() =>
    loadOfflineDrafts()
  );
  const [syncingDrafts, setSyncingDrafts] = useState(false);
  const [draftFeedback, setDraftFeedback] = useState<string | null>(null);
  const [dismissedDupKey, setDismissedDupKey] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  // Public transparency board listener (runs without login)
  useEffect(() => {
    const reportsPath = 'reports';
    const q = query(
      collection(db, reportsPath),
      where('isPublic', '==', true),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((docSnap) =>
          mapSnapshotReport(docSnap.id, docSnap.data() as Record<string, unknown>)
        );
        items.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
          const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
          return tB - tA;
        });
        setPublicReports(items);
        setLoadingPublic(false);
      },
      (error) => {
        setLoadingPublic(false);
        handleFirestoreError(error, OperationType.LIST, reportsPath);
      }
    );

    return unsubscribe;
  }, []);

  // Personal citizen reports listener
  useEffect(() => {
    if (!user) {
      setMyReports([]);
      setLoadingMyReports(false);
      return;
    }

    setLoadingMyReports(true);
    const reportsPath = 'reports';
    const q = query(
      collection(db, reportsPath),
      where('reporterId', '==', user.uid),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((docSnap) =>
          mapSnapshotReport(docSnap.id, docSnap.data() as Record<string, unknown>)
        );
        items.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
          const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
          return tB - tA;
        });
        setMyReports(items);
        setLoadingMyReports(false);
      },
      (error) => {
        setLoadingMyReports(false);
        handleFirestoreError(error, OperationType.LIST, reportsPath);
      }
    );

    return unsubscribe;
  }, [user?.uid]);

  const previewUrl = imageBase64 || resolveReportImageUrl(presetKey);

  const summaryCounts = useMemo(
    () => ({
      total: myReports.length,
      inProgress: myReports.filter((r) => r.status === 'in_progress').length,
      resolved: myReports.filter((r) => r.status === 'resolved').length,
    }),
    [myReports]
  );

  const filteredPublicReports = useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    const list = publicReports.filter((r) => {
      if (!q) return true;
      return `${r.ticketCode} ${r.title} ${r.locationName} ${r.district} ${r.category}`
        .toLowerCase()
        .includes(q);
    });

    return [...list].sort((a, b) => {
      if (boardSort === 'most_supported') {
        if (b.supportCount !== a.supportCount) {
          return b.supportCount - a.supportCount;
        }
      }
      const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
      const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
      return tB - tA;
    });
  }, [publicReports, ticketSearch, boardSort]);

  const spotlightTicket = useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    if (selectedPublicId) {
      const found = publicReports.find((r) => r.id === selectedPublicId);
      if (found) return found;
    }
    if (q) {
      const exactCode = publicReports.find(
        (r) => r.ticketCode.toLowerCase() === q
      );
      if (exactCode) return exactCode;
      if (filteredPublicReports.length > 0) return filteredPublicReports[0];
    }
    return null;
  }, [publicReports, filteredPublicReports, selectedPublicId, ticketSearch]);

  const activeBoardList = boardTab === 'public' ? filteredPublicReports : myReports;
  const activeLoading = boardTab === 'public' ? loadingPublic : loadingMyReports;

  const currentCoordKey = `${latitude.toFixed(4)}:${longitude.toFixed(4)}:${category}`;
  const nearbyMatches = useMemo(() => {
    if (dismissedDupKey === currentCoordKey) return [];
    return findNearbyActiveReports(publicReports, latitude, longitude, category);
  }, [publicReports, latitude, longitude, category, dismissedDupKey, currentCoordKey]);

  const handleSelectPreset = (sample: (typeof PRESET_SAMPLES)[number]) => {
    setImageBase64('');
    setPresetKey(sample.key);
    setLocationName(sample.defaultLocation);
    setDistrict(sample.defaultDistrict);
    setLatitude(sample.lat);
    setLongitude(sample.lng);
    setGeocodeHint(null);
    setAiResult(null);
    setFormError(null);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('Silakan unggah berkas gambar (JPG, PNG, atau WebP).');
      return;
    }
    setFormError(null);
    setAiResult(null);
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
      setFormError('Perangkat ini tidak mendukung deteksi GPS browser.');
      return;
    }
    setLocating(true);
    setFormError(null);
    setGeocodeHint(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setLatitude(lat);
        setLongitude(lng);

        const resolved = await fetchReverseGeocode(lat, lng);
        if (resolved) {
          if (resolved.locationName) setLocationName(resolved.locationName);
          if (resolved.district) setDistrict(resolved.district);
          if (resolved.locationName || resolved.district) {
            setGeocodeHint('Alamat otomatis diisi dari Google Geocoding API.');
          }
        }
        setLocating(false);
      },
      () => {
        setFormError('Akses lokasi tidak diizinkan. Koordinat manual tetap dapat digunakan.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleAnalyzePhoto = async () => {
    setAnalyzing(true);
    setFormError(null);
    setSubmittedTicket(null);

    try {
      let payloadImageBase64 = imageBase64;
      let payloadMimeType = imageMimeType;

      if (!payloadImageBase64) {
        const assetResp = await fetch(resolveReportImageUrl(presetKey));
        const blob = await assetResp.blob();
        payloadMimeType = blob.type || 'image/jpeg';
        payloadImageBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => reject(new Error('Gagal membaca gambar sampel.'));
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
        throw new Error(data.error || 'Analisis AI gagal memproses gambar.');
      }

      const normalized: AiTriageResult = {
        title: data.title || 'Kerusakan Infrastruktur Publik',
        category: (data.category as ReportCategory) || 'Fasilitas Umum Lainnya',
        priority: (data.priority as PriorityLevel) || 'sedang',
        aiAnalysis:
          data.aiAnalysis ||
          'Terdeteksi indikasi kerusakan fasilitas umum yang memerlukan verifikasi petugas.',
        aiReason:
          data.aiReason || 'Memerlukan pemeriksaan teknis sesuai dampak lalu lintas sekitar.',
        suggestedDepartment: data.suggestedDepartment || MUNICIPAL_DEPARTMENTS[0],
      };

      setAiResult(normalized);
      setTitle(normalized.title);
      setCategory(normalized.category);
      setPriority(normalized.priority);
      setAiAnalysis(normalized.aiAnalysis);
      setAiReason(normalized.aiReason);
      setAssignedDepartment(normalized.suggestedDepartment);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Gagal menghubungi layanan AI Gemini.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleGoogleSignIn = async (): Promise<User | null> => {
    setSigningIn(true);
    setFormError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return cred.user;
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Gagal masuk dengan akun Google.'
      );
      return null;
    } finally {
      setSigningIn(false);
    }
  };

  const handleSupportReport = async (report: InfrastructureReport) => {
    if (supportingId === report.id) return;
    let activeUser = user;
    if (!activeUser) {
      activeUser = await handleGoogleSignIn();
      if (!activeUser) return;
    }

    setSupportingId(report.id);
    try {
      const outcome = await supportReport(report.id, activeUser.uid);
      setSupportFeedback((prev) => ({
        ...prev,
        [report.id]:
          outcome === 'supported'
            ? 'Dukungan tercatat!'
            : 'Anda sudah mendukung laporan ini.',
      }));
    } finally {
      setSupportingId(null);
    }
  };

  const handleSaveOfflineDraft = async () => {
    setFormError(null);
    setDraftFeedback(null);

    let compressedImg = '';
    let compressedMime = imageMimeType;
    if (imageBase64) {
      const compressed = await compressDataUrlForDraft(imageBase64);
      compressedImg = compressed.dataUrl;
      compressedMime = compressed.mimeType;
    }

    const newDraft: OfflineReportDraft = {
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      presetKey,
      imageBase64: compressedImg,
      imageMimeType: compressedMime,
      locationName: locationName.trim() || 'Lokasi Publik',
      district: district.trim() || 'Jakarta Pusat',
      latitude: Number(latitude) || -6.2,
      longitude: Number(longitude) || 106.8166,
      citizenNote: citizenNote.trim(),
      title:
        title.trim() ||
        `Laporan ${category} di ${locationName.trim() || 'Area Publik'}`,
      category,
      priority,
      aiAnalysis,
      aiReason,
      assignedDepartment,
      savedAt: new Date().toISOString(),
    };

    const next = [newDraft, ...offlineDrafts];
    setOfflineDrafts(next);
    saveOfflineDrafts(next);
    setDraftFeedback(
      'Draf laporan tersimpan di perangkat. Anda dapat mengirimnya kapan saja saat koneksi tersedia.'
    );
  };

  const handleLoadDraft = (draft: OfflineReportDraft) => {
    setPresetKey(draft.presetKey || 'preset:pothole');
    setImageBase64(draft.imageBase64 || '');
    setImageMimeType(draft.imageMimeType || 'image/jpeg');
    setLocationName(draft.locationName);
    setDistrict(draft.district);
    setLatitude(draft.latitude);
    setLongitude(draft.longitude);
    setCitizenNote(draft.citizenNote);
    setTitle(draft.title);
    setCategory(draft.category);
    setPriority(draft.priority);
    setAiAnalysis(draft.aiAnalysis);
    setAiReason(draft.aiReason);
    setAssignedDepartment(draft.assignedDepartment || MUNICIPAL_DEPARTMENTS[0]);
    setDraftFeedback(`Draf "${draft.title}" dimuat ke formulir.`);
  };

  const handleDeleteDraft = (draftId: string) => {
    const next = offlineDrafts.filter((d) => d.id !== draftId);
    setOfflineDrafts(next);
    saveOfflineDrafts(next);
  };

  const publishReportRecord = async (
    activeUser: User,
    payload: {
      presetKey: string;
      imageBase64: string;
      imageMimeType: string;
      locationName: string;
      district: string;
      latitude: number;
      longitude: number;
      citizenNote: string;
      title: string;
      category: ReportCategory;
      priority: PriorityLevel;
      aiAnalysis: string;
      aiReason: string;
      assignedDepartment: string;
    }
  ): Promise<{ ticketCode: string; reportId: string }> => {
    const cleanTitle = (
      payload.title.trim() ||
      `Laporan ${payload.category} di ${payload.locationName.trim() || 'Area Publik'}`
    ).slice(0, BLUEPRINT_LIMITS.titleMax);

    const trimmedAnalysis = payload.aiAnalysis.trim();
    const cleanAnalysis = (
      trimmedAnalysis.length >= BLUEPRINT_LIMITS.aiAnalysisMin
        ? trimmedAnalysis
        : `Laporan warga terkait ${payload.category.toLowerCase()} di ${payload.locationName.trim() || 'lokasi publik'} untuk pemeriksaan petugas.`
    ).slice(0, BLUEPRINT_LIMITS.aiAnalysisMax);

    const trimmedReason = payload.aiReason.trim();
    const cleanReason = (
      trimmedReason.length >= BLUEPRINT_LIMITS.aiReasonMin
        ? trimmedReason
        : `Klasifikasi urgensi ${payload.priority.toUpperCase()} berdasarkan kondisi laporan lapangan.`
    ).slice(0, BLUEPRINT_LIMITS.aiReasonMax);

    let persistedImageUrl = payload.presetKey || 'preset:pothole';
    if (payload.imageBase64) {
      const uploadResp = await fetch('/api/upload-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: payload.imageBase64,
          mimeType: payload.imageMimeType,
        }),
      });
      const uploadData = (await uploadResp.json()) as { url?: string; error?: string };
      if (!uploadResp.ok || !uploadData.url) {
        throw new Error(uploadData.error || 'Gagal mengunggah foto ke server.');
      }
      persistedImageUrl = uploadData.url.slice(0, BLUEPRINT_LIMITS.imageUrlMax);
    }

    const ticketCode = `LAP-2026-${Math.floor(100 + Math.random() * 900)}`;
    const reportRef = doc(collection(db, 'reports'));
    const activityRef = doc(collection(db, `reports/${reportRef.id}/activity`));
    const reporterLabel = (activeUser.displayName || 'Warga Kota').slice(
      0,
      BLUEPRINT_LIMITS.reporterLabelMax
    );

    const batch = writeBatch(db);
    batch.set(reportRef, {
      ticketCode,
      title: cleanTitle,
      category: payload.category,
      priority: payload.priority,
      status: 'received',
      aiAnalysis: cleanAnalysis,
      aiReason: cleanReason,
      citizenNote: payload.citizenNote.trim().slice(0, BLUEPRINT_LIMITS.citizenNoteMax),
      imageUrl: persistedImageUrl,
      resolutionImageUrl: '',
      locationName:
        payload.locationName.trim().slice(0, BLUEPRINT_LIMITS.locationNameMax) ||
        'Lokasi Publik',
      district:
        payload.district.trim().slice(0, BLUEPRINT_LIMITS.districtMax) || 'Jakarta Pusat',
      latitude: Number(payload.latitude) || -6.2,
      longitude: Number(payload.longitude) || 106.8166,
      assignedDepartment: payload.assignedDepartment.slice(0, BLUEPRINT_LIMITS.departmentMax),
      adminNote: '',
      isPublic: true,
      supportCount: 1,
      reporterId: activeUser.uid,
      reporterLabel,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(activityRef, {
      action: 'created',
      fromStatus: 'none',
      toStatus: 'received',
      note: `Laporan dikirim oleh warga (${payload.category}) dan diterima oleh sistem Command Center.`,
      actorId: activeUser.uid,
      actorLabel: reporterLabel,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { ticketCode, reportId: reportRef.id };
  };

  const handleSyncSingleDraft = async (draft: OfflineReportDraft) => {
    if (!isOnline) {
      setFormError('Perangkat masih offline. Draf akan siap dikirim begitu koneksi pulih.');
      return;
    }
    let activeUser = user;
    if (!activeUser) {
      activeUser = await handleGoogleSignIn();
      if (!activeUser) return;
    }
    setSyncingDrafts(true);
    try {
      const res = await publishReportRecord(activeUser, draft);
      const remaining = offlineDrafts.filter((d) => d.id !== draft.id);
      setOfflineDrafts(remaining);
      saveOfflineDrafts(remaining);
      setSubmittedTicket(res.ticketCode);
      setSelectedPublicId(res.reportId);
      setDraftFeedback(`Draf berhasil dikirim (${res.ticketCode}).`);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Gagal menyinkronkan draf laporan.'
      );
    } finally {
      setSyncingDrafts(false);
    }
  };

  const handleSyncAllDrafts = async () => {
    if (!isOnline || offlineDrafts.length === 0 || syncingDrafts) return;
    let activeUser = user;
    if (!activeUser) {
      activeUser = await handleGoogleSignIn();
      if (!activeUser) return;
    }
    setSyncingDrafts(true);
    setFormError(null);
    let sentCount = 0;
    let remaining = [...offlineDrafts];
    try {
      for (const draft of offlineDrafts) {
        const res = await publishReportRecord(activeUser, draft);
        sentCount += 1;
        setSubmittedTicket(res.ticketCode);
        setSelectedPublicId(res.reportId);
        remaining = remaining.filter((d) => d.id !== draft.id);
        setOfflineDrafts(remaining);
        saveOfflineDrafts(remaining);
      }
      setDraftFeedback(`${sentCount} draf laporan offline berhasil dikirim ke Command Center.`);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Sebagian draf gagal dikirim.'
      );
    } finally {
      setSyncingDrafts(false);
    }
  };

  const handleSubmitCitizenReport = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setFormError(null);
    setSubmittedTicket(null);

    if (!isOnline) {
      await handleSaveOfflineDraft();
      return;
    }

    let activeUser = user;
    if (!activeUser) {
      activeUser = await handleGoogleSignIn();
      if (!activeUser) return;
    }

    setSubmitting(true);

    try {
      const res = await publishReportRecord(activeUser, {
        presetKey,
        imageBase64,
        imageMimeType,
        locationName,
        district,
        latitude,
        longitude,
        citizenNote,
        title,
        category,
        priority,
        aiAnalysis,
        aiReason,
        assignedDepartment,
      });

      setSubmittedTicket(res.ticketCode);
      setCitizenNote('');
      setAiResult(null);
      setTitle('');
      setAiAnalysis('');
      setAiReason('');
      setSelectedPublicId(res.reportId);
      setExpandedReportId(res.reportId);
    } catch (error) {
      if (error instanceof Error && error.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(error, OperationType.CREATE, 'reports');
      }
      setFormError(
        error instanceof Error ? error.message : 'Gagal mengirim laporan ke Command Center.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const renderReportCard = (rep: InfrastructureReport) => {
    const activeStepIndex =
      rep.status === 'resolved' ? 2 : rep.status === 'in_progress' ? 1 : 0;
    const isExpanded = expandedReportId === rep.id;
    const hasAfterPhoto = Boolean(rep.resolutionImageUrl);
    const feedback = supportFeedback[rep.id];

    return (
      <article
        key={rep.id}
        className={`rounded-xl bg-[#111827] border p-5 space-y-4 transition-colors ${
          selectedPublicId === rep.id ? 'border-emerald-500/45' : 'border-slate-800'
        }`}
      >
        <div className="flex gap-4 items-start">
          <div className="w-24 h-20 rounded-lg overflow-hidden bg-slate-900 border border-slate-800 shrink-0">
            <img
              src={resolveReportImageUrl(rep.imageUrl)}
              alt={rep.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span className="font-mono tabular-nums text-slate-300">
                {rep.ticketCode}
              </span>
              <span className={`font-semibold ${PRIORITY_INFO[rep.priority].colorClass}`}>
                {PRIORITY_INFO[rep.priority].label}
              </span>
            </div>
            <h3 className="mt-1 text-sm font-semibold text-slate-100 truncate">
              {rep.title}
            </h3>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-400 truncate">
              <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="truncate">
                {rep.locationName} · {rep.district}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
              {rep.category} · {formatDateId(rep.createdAt)}
              {hasAfterPhoto ? ' · Bukti selesai tersedia' : ''}
            </p>
          </div>
        </div>

        {/* 3-Step Citizen Progress Stepper */}
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800">
          {STEP_LABELS.map((step, idx) => {
            const completed = idx <= activeStepIndex;
            const isCurrent = idx === activeStepIndex;
            return (
              <div key={step.key} className="space-y-1.5">
                <div
                  className={`h-1.5 rounded-full transition-colors ${
                    completed
                      ? rep.status === 'resolved'
                        ? 'bg-emerald-500'
                        : rep.status === 'in_progress'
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
                  <span
                    className={`font-medium ${
                      completed ? 'text-slate-100' : 'text-slate-500'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Before vs After Verification Photos when resolved or proof uploaded */}
        {hasAfterPhoto && (
          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800">
            <div className="space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Sebelum</span>
              <div className="aspect-[4/3] rounded-lg overflow-hidden bg-[#0B1120] border border-slate-800">
                <img
                  src={resolveReportImageUrl(rep.imageUrl)}
                  alt={`Kondisi sebelum perbaikan ${rep.ticketCode}`}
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
                  src={resolveReportImageUrl(rep.resolutionImageUrl)}
                  alt={`Bukti perbaikan ${rep.ticketCode}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-slate-400 truncate">
              Dinas: <span className="text-slate-200">{rep.assignedDepartment}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={supportingId === rep.id}
              onClick={() => handleSupportReport(rep)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-[#0B1120] text-slate-200 hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <ThumbsUp className="w-3.5 h-3.5 text-emerald-400" />
              <span>Dukung</span>
              <span className="font-mono tabular-nums text-emerald-400">
                {rep.supportCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setExpandedReportId(isExpanded ? null : rep.id)}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 px-2 py-1.5 whitespace-nowrap shrink-0"
            >
              {isExpanded ? (
                <>
                  Tutup
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  Riwayat
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>

        {feedback && (
          <p className="text-[11px] text-emerald-400">{feedback}</p>
        )}

        {rep.adminNote && (
          <div className="rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-300">
            <span className="font-medium text-emerald-400">Pembaruan Petugas: </span>
            {rep.adminNote}
          </div>
        )}

        {isExpanded && <CitizenReportTimeline reportId={rep.id} />}
      </article>
    );
  };

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col">
      <OfflineBanner
        draftCount={offlineDrafts.length}
        onSyncDrafts={handleSyncAllDrafts}
        syncing={syncingDrafts}
      />

      {/* Three-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#0B1120]/95 backdrop-blur border-b border-slate-800">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#lapor"
            className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            LaporAman AI
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <a
              href="#lapor"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Buat Laporan
            </a>
            <a
              href="#pantau"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Papan Publik & Lacak Tiket
            </a>
            <a
              href="#alur"
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Alur Penanganan
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {user && isAdmin ? (
              <button
                type="button"
                onClick={onSwitchToAdmin}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                Dashboard Admin
              </button>
            ) : user ? (
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-800 bg-[#111827] text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 text-slate-400" />
                Keluar ({user.displayName?.split(' ')[0] || 'Akun'})
              </button>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={handleGoogleSignIn}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? 'Membuka Google...' : 'Masuk Google'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-12">
        {/* Hero Header */}
        <section id="lapor" className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-medium text-emerald-400">
                Portal Pelaporan Infrastruktur Warga
              </p>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-100 leading-tight [text-wrap:balance]">
                Laporkan Kerusakan Fasilitas Umum dalam 3 Langkah Cepat
              </h1>
              <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
                Unggah foto jalan berlubang, lampu padam, atau drainase tersumbat. Gemini AI otomatis menilai tingkat bahaya dan meneruskannya ke dinas teknis terkait.
              </p>
            </div>
            <div className="shrink-0">
              <PWAInstallButton />
            </div>
          </div>

          {/* 3-Step Clean Flow Indicator */}
          <div id="alur" className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-b border-slate-800 py-4">
            <div className="flex items-start gap-3">
              <span className="font-mono text-xs font-semibold text-emerald-400 pt-0.5">01.</span>
              <div>
                <p className="text-xs font-semibold text-slate-100">Unggah Foto & Titik GPS</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ambil foto langsung dan isi alamat otomatis lewat Google Geocoding API.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-mono text-xs font-semibold text-emerald-400 pt-0.5">02.</span>
              <div>
                <p className="text-xs font-semibold text-slate-100">Klasifikasi Otomatis AI</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Gemini Vision membaca tingkat kerusakan dan menentukan prioritas bahaya.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-mono text-xs font-semibold text-emerald-400 pt-0.5">03.</span>
              <div>
                <p className="text-xs font-semibold text-slate-100">Pantau & Dukung Publik</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Lacak kode tiket tanpa login, dukung laporan tetangga, dan cek foto sesudah perbaikan.
                </p>
              </div>
            </div>
          </div>

          {/* Saved Offline Drafts Queue */}
          {offlineDrafts.length > 0 && (
            <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <Archive className="w-4 h-4 text-emerald-400" />
                  <span>
                    Draf Laporan Tersimpan Offline ({offlineDrafts.length})
                  </span>
                </div>
                {isOnline && (
                  <button
                    type="button"
                    disabled={syncingDrafts}
                    onClick={handleSyncAllDrafts}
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
                        onClick={() => handleLoadDraft(draft)}
                        className="px-2.5 py-1 rounded-md border border-slate-700 bg-[#0B1120] text-slate-200 hover:bg-slate-800"
                      >
                        Muat
                      </button>
                      {isOnline && (
                        <button
                          type="button"
                          disabled={syncingDrafts}
                          onClick={() => handleSyncSingleDraft(draft)}
                          className="px-2.5 py-1 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30"
                        >
                          Kirim
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteDraft(draft.id)}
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

          {draftFeedback && (
            <div
              role="status"
              className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-300 flex items-center justify-between gap-3"
            >
              <span>{draftFeedback}</span>
              <button
                type="button"
                onClick={() => setDraftFeedback(null)}
                className="text-emerald-400 hover:text-emerald-200 text-[11px]"
              >
                Tutup
              </button>
            </div>
          )}

          {submittedTicket && (
            <div
              role="status"
              className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-emerald-300">
                    Laporan Berhasil Diterima ·{' '}
                    <span className="font-mono tabular-nums">{submittedTicket}</span>
                  </p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Laporan Anda telah masuk ke Command Center dan tampil di Papan Transparansi Publik.
                  </p>
                </div>
              </div>
              <a
                href="#pantau"
                onClick={() => setTicketSearch(submittedTicket)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
              >
                Lacak Tiket Ini
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          {/* Citizen Interactive 2-Column Split */}
          <form onSubmit={handleSubmitCitizenReport} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left Column: Photo + Location */}
            <div className="lg:col-span-6 rounded-xl bg-[#111827] border border-slate-800 p-5 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-100">
                    1. Foto Kerusakan & Lokasi
                  </h2>
                  <span className="text-xs text-slate-400">Tanpa formulir panjang</span>
                </div>

                <div className="relative aspect-[4/3] w-full rounded-lg overflow-hidden bg-[#0B1120] border border-slate-800">
                  <img
                    src={previewUrl}
                    alt="Foto kerusakan infrastruktur"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 text-xs text-slate-200">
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
                  onChange={handleFileChange}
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
                    Coba cepat dengan foto kondisi lapangan:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_SAMPLES.map((sample) => (
                      <button
                        key={sample.key}
                        type="button"
                        onClick={() => handleSelectPreset(sample)}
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
                      onChange={(e) => setLocationName(e.target.value)}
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
                        onChange={(e) => setDistrict(e.target.value)}
                        className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        disabled={locating}
                        onClick={handleDetectGps}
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

                {geocodeHint && (
                  <p className="text-[11px] text-emerald-400">{geocodeHint}</p>
                )}
              </div>

              <button
                type="button"
                disabled={analyzing}
                onClick={handleAnalyzePhoto}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-semibold rounded-lg bg-slate-100 text-slate-950 hover:bg-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Gemini AI sedang menganalisis foto...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-emerald-600" />
                    Analisis Foto dengan Gemini AI
                  </>
                )}
              </button>
            </div>

            {/* Right Column: AI Preview & Submit */}
            <div className="lg:col-span-6 rounded-xl bg-[#111827] border border-slate-800 p-5 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-100">
                    2. Pratinjau Hasil Analisis AI & Kirim
                  </h2>
                  {aiResult && (
                    <span className={`text-xs font-semibold ${PRIORITY_INFO[priority].colorClass}`}>
                      {PRIORITY_INFO[priority].label}
                    </span>
                  )}
                </div>

                {!aiResult && !title ? (
                  <div className="rounded-lg bg-[#0B1120] border border-slate-800 p-4 space-y-2">
                    <p className="text-xs font-medium text-slate-200">
                      Menunggu Pemindaian AI
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Klik tombol <span className="text-slate-200 font-medium">"Analisis Foto dengan Gemini AI"</span> di sebelah kiri agar sistem otomatis mengisi jenis kerusakan, tingkat urgensi bahaya, dan dinas tujuan—atau isi ringkas secara manual di bawah.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg bg-[#0B1120] border border-emerald-500/30 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-emerald-400">
                        Hasil Deteksi Gemini Vision
                      </span>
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
                    onChange={(e) => setTitle(e.target.value)}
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
                    <label htmlFor="cit-prio" className="block text-xs text-slate-400 mb-1.5">
                      Perkiraan Urgensi
                    </label>
                    <select
                      id="cit-prio"
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as PriorityLevel)}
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
                    onChange={(e) => setCitizenNote(e.target.value)}
                    placeholder="Contoh: Lubang cukup dalam di lajur kiri dekat halte, rawan saat hujan..."
                    className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 resize-none"
                  />
                </div>

                {nearbyMatches.length > 0 && (
                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/35 p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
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
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSupportReport(nearbyMatches[0].report)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500 text-slate-950 text-[11px] font-semibold hover:bg-emerald-400 whitespace-nowrap shrink-0"
                      >
                        <ThumbsUp className="w-3 h-3" />
                        Gabung &amp; Dukung (+1)
                      </button>
                      <a
                        href="#pantau"
                        onClick={() => {
                          setSelectedPublicId(nearbyMatches[0].report.id);
                          setTicketSearch(nearbyMatches[0].report.ticketCode);
                        }}
                        className="px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#0B1120] text-[11px] text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        Lihat Tiket
                      </a>
                      <button
                        type="button"
                        onClick={() => setDismissedDupKey(currentCoordKey)}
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

              <div className="space-y-2.5 pt-2 border-t border-slate-800">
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
                    onClick={handleSaveOfflineDraft}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-medium rounded-lg border border-slate-700 bg-[#0B1120] text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Archive className="w-3.5 h-3.5 text-slate-400" />
                    Simpan Draf
                  </button>
                </div>
                {!user && (
                  <p className="text-[11px] text-slate-500 text-center">
                    Verifikasi 1-klik dengan Google menjaga antrean kota bebas laporan palsu. Pelacakan tiket publik di bawah dapat diakses tanpa login.
                  </p>
                )}
              </div>
            </div>
          </form>
        </section>

        {/* Public Transparency Board, Google Maps & Ticket Lookup */}
        <section id="pantau" className="space-y-6 pt-6 border-t border-slate-800">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-100">
                Papan Transparansi Publik & Lacak Tiket
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Pantau progres perbaikan infrastruktur kota secara real-time tanpa login, klik pin peta untuk melihat detail, atau dukung laporan prioritas warga.
              </p>
            </div>

            {user && (
              <div className="flex items-center gap-4 text-xs text-slate-400 font-mono tabular-nums shrink-0">
                <span>{summaryCounts.total} laporan saya</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400">{summaryCounts.inProgress} diproses</span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-400">{summaryCounts.resolved} selesai</span>
              </div>
            )}
          </div>

          {/* Public Ticket Lookup Bar (No Login Required) */}
          <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={ticketSearch}
                  onChange={(e) => {
                    setTicketSearch(e.target.value);
                    setSelectedPublicId(null);
                  }}
                  placeholder="Lacak tiket tanpa login (contoh: LAP-2026-001) atau cari nama jalan / kecamatan..."
                  className="w-full rounded-lg bg-[#0B1120] border border-slate-800 pl-10 pr-3 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1120] border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setBoardTab('public')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      boardTab === 'public'
                        ? 'bg-slate-800 text-slate-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5 text-emerald-400" />
                    Peta & Papan Publik ({publicReports.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBoardTab('mine')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      boardTab === 'mine'
                        ? 'bg-slate-800 text-slate-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                    Laporan Saya {user ? `(${myReports.length})` : ''}
                  </button>
                </div>

                {boardTab === 'public' && (
                  <select
                    aria-label="Urutkan papan publik"
                    value={boardSort}
                    onChange={(e) =>
                      setBoardSort(e.target.value as 'newest' | 'most_supported')
                    }
                    className="rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="newest">Terbaru</option>
                    <option value="most_supported">Dukungan Terbanyak</option>
                  </select>
                )}
              </div>
            </div>

            {publicReports.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span>Tiket cepat:</span>
                {publicReports.slice(0, 4).map((rep) => (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => {
                      setTicketSearch(rep.ticketCode);
                      setSelectedPublicId(rep.id);
                      setBoardTab('public');
                    }}
                    className={`font-mono tabular-nums px-2 py-0.5 rounded border transition-colors whitespace-nowrap shrink-0 ${
                      spotlightTicket?.id === rep.id
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#0B1120] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {rep.ticketCode}
                  </button>
                ))}
                {(ticketSearch || selectedPublicId) && (
                  <button
                    type="button"
                    onClick={() => {
                      setTicketSearch('');
                      setSelectedPublicId(null);
                    }}
                    className="text-slate-400 hover:text-slate-200 underline ml-1"
                  >
                    Reset Pilihan
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Highlighted Ticket Detail Card (Publicly Accessible Without Login) */}
          {spotlightTicket && (
            <div className="rounded-xl bg-[#111827] border border-emerald-500/35 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono tabular-nums text-emerald-400 font-semibold">
                      {spotlightTicket.ticketCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{spotlightTicket.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className={PRIORITY_INFO[spotlightTicket.priority].colorClass}>
                      {PRIORITY_INFO[spotlightTicket.priority].label}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-100">
                    {spotlightTicket.title}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {spotlightTicket.locationName} · {spotlightTicket.district} · Dinas:{' '}
                    <span className="text-slate-200">{spotlightTicket.assignedDepartment}</span>
                  </p>
                </div>

                <button
                  type="button"
                  disabled={supportingId === spotlightTicket.id}
                  onClick={() => handleSupportReport(spotlightTicket)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-60 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  <span>Dukung Laporan Ini</span>
                  <span className="font-mono tabular-nums">
                    ({spotlightTicket.supportCount})
                  </span>
                </button>
              </div>

              {supportFeedback[spotlightTicket.id] && (
                <p className="text-xs text-emerald-400">{supportFeedback[spotlightTicket.id]}</p>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-5 space-y-3">
                  {spotlightTicket.resolutionImageUrl ? (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-400">
                          Sebelum
                        </span>
                        <div className="aspect-[4/3] rounded-lg overflow-hidden bg-[#0B1120] border border-slate-800">
                          <img
                            src={resolveReportImageUrl(spotlightTicket.imageUrl)}
                            alt={`Sebelum perbaikan ${spotlightTicket.ticketCode}`}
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
                            src={resolveReportImageUrl(spotlightTicket.resolutionImageUrl)}
                            alt={`Sesudah perbaikan ${spotlightTicket.ticketCode}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="aspect-[4/3] rounded-lg overflow-hidden bg-[#0B1120] border border-slate-800">
                      <img
                        src={resolveReportImageUrl(spotlightTicket.imageUrl)}
                        alt={spotlightTicket.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </div>

                <div className="lg:col-span-7 space-y-3">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {spotlightTicket.aiAnalysis}
                  </p>
                  {spotlightTicket.adminNote && (
                    <div className="rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-300">
                      <span className="font-medium text-emerald-400">Catatan Dinas: </span>
                      {spotlightTicket.adminNote}
                    </div>
                  )}
                  <CitizenReportTimeline reportId={spotlightTicket.id} />
                </div>
              </div>
            </div>
          )}

          {/* Interactive Google Map for Public Reports */}
          {boardTab === 'public' && (
            <IncidentMap
              reports={filteredPublicReports}
              selectedReportId={selectedPublicId}
              onSelectReport={(rep) => {
                setSelectedPublicId(rep.id);
                setExpandedReportId(rep.id);
              }}
              heightClassName="h-[360px]"
            />
          )}

          {/* Board Content */}
          {boardTab === 'mine' && !user ? (
            <div className="rounded-xl bg-[#111827] border border-slate-800 p-8 text-center space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Riwayat Laporan Pribadi</span>
              </div>
              <h3 className="text-base font-semibold text-slate-100">
                Masuk untuk Melihat Daftar Laporan yang Pernah Anda Kirim
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                Untuk melacak tiket publik tanpa login, gunakan kolom pencarian kode tiket atau peta interaktif di tab Peta & Papan Publik.
              </p>
              <div>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={handleGoogleSignIn}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {signingIn ? 'Membuka Google...' : 'Masuk dengan Google'}
                </button>
              </div>
            </div>
          ) : activeLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-44 rounded-xl bg-[#111827] border border-slate-800 p-5 animate-pulse"
                />
              ))}
            </div>
          ) : activeBoardList.length === 0 ? (
            <div className="rounded-xl bg-[#111827] border border-slate-800 p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-200">
                {boardTab === 'mine'
                  ? 'Anda Belum Mengirim Laporan'
                  : 'Tidak Ada Laporan Publik yang Cocok'}
              </p>
              <p className="text-xs text-slate-400">
                {boardTab === 'mine'
                  ? 'Gunakan formulir pelaporan di atas untuk mengirim laporan pertama Anda.'
                  : 'Coba ubah kata kunci kode tiket atau reset pencarian di atas.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {activeBoardList.map((rep) => renderReportCard(rep))}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-slate-800 py-5 px-4 sm:px-6">
        <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>LaporAman AI · Platform Pelaporan Infrastruktur Perkotaan</span>
          <div className="flex flex-wrap items-center gap-4">
            {user && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(user.uid);
                    setCopiedUid(true);
                    setTimeout(() => setCopiedUid(false), 2000);
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
                title="Salin UID untuk pendaftaran Operator Dinas"
              >
                {copiedUid ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    UID tersalin
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    UID: {user.uid.slice(0, 8)}…
                  </>
                )}
              </button>
            )}
            <a href="#lapor" className="hover:text-slate-300 transition-colors">
              Buat Laporan
            </a>
            <a href="#pantau" className="hover:text-slate-300 transition-colors">
              Papan Publik & Lacak Tiket
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
