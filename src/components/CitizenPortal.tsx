import { type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FilePlus2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPin,
  Search,
  ShieldCheck,
  ThumbsUp,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { resolveReportImageUrl } from '../data/seedReports';
import {
  BLUEPRINT_LIMITS,
  MUNICIPAL_DEPARTMENTS,
  type AiTriageResult,
  type InfrastructureReport,
  type PriorityLevel,
  type ReportCategory,
  type ReportStatus,
} from '../types/report';
import { IncidentMap } from './IncidentMap';
import { OfflineBanner } from './OfflineBanner';
import { PWAInstallButton } from './PWAInstallButton';
import {
  CITIZEN_PRIORITY_INFO,
  CITIZEN_STEP_LABELS,
  CitizenReportTimeline,
  CitizenTicketInspector,
  formatCitizenDate,
} from './CitizenTicketInspector';
import { CITIZEN_PRESET_SAMPLES, CitizenReportForm } from './CitizenReportForm';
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

type CitizenView = 'overview' | 'report' | 'mine';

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

export function CitizenPortal({ user, isAdmin, onSwitchToAdmin }: CitizenPortalProps) {
  const [activeView, setActiveView] = useState<CitizenView>('overview');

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

  const [statusFilter, setStatusFilter] = useState<'all' | ReportStatus>('all');
  const [boardSort, setBoardSort] = useState<'newest' | 'most_supported'>('newest');
  const [ticketSearch, setTicketSearch] = useState('');
  const [selectedPublicId, setSelectedPublicId] = useState<string | null>(null);
  const [expandedMyReportId, setExpandedMyReportId] = useState<string | null>(null);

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

  // Public transparency board listener (no login required)
  useEffect(() => {
    const reportsPath = 'reports';
    const q = query(collection(db, reportsPath), where('isPublic', '==', true), limit(100));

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

  const cityStats = useMemo(() => {
    const total = publicReports.length;
    const resolved = publicReports.filter((r) => r.status === 'resolved').length;
    const active = total - resolved;
    const rate = total > 0 ? Math.round((resolved / total) * 100) : 0;
    const resolvedWithProof = publicReports.filter(
      (r) => r.status === 'resolved' && Boolean(r.resolutionImageUrl)
    ).length;
    return { total, active, resolved, rate, resolvedWithProof };
  }, [publicReports]);

  const myStats = useMemo(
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
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return `${r.ticketCode} ${r.title} ${r.locationName} ${r.district} ${r.category}`
        .toLowerCase()
        .includes(q);
    });

    return [...list].sort((a, b) => {
      if (boardSort === 'most_supported' && b.supportCount !== a.supportCount) {
        return b.supportCount - a.supportCount;
      }
      const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
      const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
      return tB - tA;
    });
  }, [publicReports, ticketSearch, statusFilter, boardSort]);

  const inspectorReport = useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    if (selectedPublicId) {
      const found = publicReports.find((r) => r.id === selectedPublicId);
      if (found) return found;
    }
    if (q) {
      const exactCode = publicReports.find((r) => r.ticketCode.toLowerCase() === q);
      if (exactCode) return exactCode;
    }
    return filteredPublicReports[0] ?? null;
  }, [publicReports, filteredPublicReports, selectedPublicId, ticketSearch]);

  const currentCoordKey = `${latitude.toFixed(4)}:${longitude.toFixed(4)}:${category}`;
  const nearbyMatches = useMemo(() => {
    if (dismissedDupKey === currentCoordKey) return [];
    return findNearbyActiveReports(publicReports, latitude, longitude, category);
  }, [publicReports, latitude, longitude, category, dismissedDupKey, currentCoordKey]);

  const handleSelectPreset = (sample: (typeof CITIZEN_PRESET_SAMPLES)[number]) => {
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
        error instanceof Error ? error.message : 'Gagal menghubungi layanan analisis AI.'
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
            ? 'Dukungan Anda tercatat!'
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
      'Draf laporan tersimpan di perangkat dan siap dikirim saat koneksi tersedia.'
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
    setActiveView('report');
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
      setFormError('Perangkat masih offline. Draf siap dikirim begitu koneksi pulih.');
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
      setExpandedMyReportId(res.reportId);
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

  const focusReportOnOverview = (rep: InfrastructureReport) => {
    setSelectedPublicId(rep.id);
    setTicketSearch(rep.ticketCode);
    setStatusFilter('all');
    setActiveView('overview');
  };

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col">
      <OfflineBanner
        draftCount={offlineDrafts.length}
        onSyncDrafts={handleSyncAllDrafts}
        syncing={syncingDrafts}
      />

      {/* Strict Three-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#0B1120]/95 backdrop-blur border-b border-slate-800">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            LaporAman AI
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium h-full">
            <button
              type="button"
              onClick={() => setActiveView('overview')}
              className={`h-full inline-flex items-center border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'overview'
                  ? 'border-emerald-400 text-slate-100'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Peta &amp; Pantau
            </button>
            <button
              type="button"
              onClick={() => setActiveView('report')}
              className={`h-full inline-flex items-center border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'report'
                  ? 'border-emerald-400 text-slate-100'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Buat Laporan
            </button>
            <button
              type="button"
              onClick={() => setActiveView('mine')}
              className={`h-full inline-flex items-center border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'mine'
                  ? 'border-emerald-400 text-slate-100'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Laporan Saya {user ? `(${myReports.length})` : ''}
            </button>
          </nav>

          <div className="flex items-center shrink-0">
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

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Mobile Workspace Switcher (keeps Header strictly 1 row) */}
        <div className="md:hidden grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#111827] border border-slate-800">
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeView === 'overview'
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400'
            }`}
          >
            Peta &amp; Pantau
          </button>
          <button
            type="button"
            onClick={() => setActiveView('report')}
            className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeView === 'report'
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400'
            }`}
          >
            Buat Laporan
          </button>
          <button
            type="button"
            onClick={() => setActiveView('mine')}
            className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeView === 'mine'
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400'
            }`}
          >
            Saya {user ? `(${myReports.length})` : ''}
          </button>
        </div>

        {draftFeedback && (
          <div
            role="status"
            className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-300 flex items-center justify-between gap-3"
          >
            <span>{draftFeedback}</span>
            <button
              type="button"
              onClick={() => setDraftFeedback(null)}
              className="text-emerald-400 hover:text-emerald-200 text-[11px] whitespace-nowrap shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* VIEW 1: CITIZEN TRANSPARENCY OVERVIEW */}
        {activeView === 'overview' && (
          <div className="space-y-6">
            {/* Civic Dashboard Header */}
            <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <p className="text-xs font-medium text-emerald-400">
                  Portal Transparansi Infrastruktur Kota
                </p>
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100 [text-wrap:balance]">
                  Pantau Kondisi Kota &amp; Lacak Penanganan Dinas
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Klik titik pada peta untuk memeriksa progres lapangan, lihat foto bukti sesudah perbaikan, atau dukung laporan prioritas di sekitar Anda.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <PWAInstallButton />
                <button
                  type="button"
                  onClick={() => setActiveView('report')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
                >
                  <FilePlus2 className="w-4 h-4" />
                  Buat Laporan Baru
                </button>
              </div>
            </section>

            {/* 4-Column City Transparency KPI Strip */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl bg-[#111827] border border-slate-800 p-4">
                <p className="text-xs text-slate-400">Laporan Publik</p>
                <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-100">
                  {cityStats.total}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Terbuka dipantau tanpa login
                </p>
              </div>

              <div className="rounded-xl bg-[#111827] border border-slate-800 p-4">
                <p className="text-xs text-slate-400">Dalam Penanganan</p>
                <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-400">
                  {cityStats.active}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Antrean &amp; tim lapangan aktif
                </p>
              </div>

              <div className="rounded-xl bg-[#111827] border border-slate-800 p-4">
                <p className="text-xs text-slate-400">Tuntas Diperbaiki</p>
                <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-400">
                  {cityStats.resolved}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                  {cityStats.rate}% selesai · {cityStats.resolvedWithProof} bukti foto
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  setActiveView(offlineDrafts.length > 0 && !user ? 'report' : 'mine')
                }
                className="rounded-xl bg-[#111827] border border-slate-800 hover:border-slate-700 p-4 text-left transition-colors"
              >
                <p className="text-xs text-slate-400">
                  {offlineDrafts.length > 0 && !user ? 'Draf Offline Anda' : 'Laporan Saya'}
                </p>
                <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-100">
                  {offlineDrafts.length > 0 && !user ? offlineDrafts.length : myStats.total}
                </p>
                <p className="mt-1 text-[11px] text-emerald-400 inline-flex items-center gap-1">
                  {offlineDrafts.length > 0 && !user
                    ? 'Siap dikirim dari perangkat'
                    : user
                      ? `${myStats.resolved} tuntas · Lihat riwayat`
                      : 'Masuk untuk riwayat pribadi'}
                  <ArrowRight className="w-3 h-3" />
                </p>
              </button>
            </section>

            {/* Unified Ticket Lookup & Filter Bar */}
            <section className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-3">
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
                    placeholder="Lacak kode tiket tanpa login (contoh: LAP-2026-001) atau cari nama jalan / kecamatan..."
                    className="w-full rounded-lg bg-[#0B1120] border border-slate-800 pl-10 pr-3 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1120] border border-slate-800">
                    {(
                      [
                        { id: 'all', label: 'Semua' },
                        { id: 'received', label: 'Diterima' },
                        { id: 'in_progress', label: 'Diproses' },
                        { id: 'resolved', label: 'Selesai' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setStatusFilter(tab.id);
                          setSelectedPublicId(null);
                        }}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          statusFilter === tab.id
                            ? 'bg-slate-800 text-slate-100'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="Urutkan laporan publik"
                    value={boardSort}
                    onChange={(e) =>
                      setBoardSort(e.target.value as 'newest' | 'most_supported')
                    }
                    className="rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="newest">Terbaru</option>
                    <option value="most_supported">Dukungan Terbanyak</option>
                  </select>
                </div>
              </div>

              {publicReports.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                  <span>Tiket cepat:</span>
                  {publicReports.slice(0, 5).map((rep) => (
                    <button
                      key={rep.id}
                      type="button"
                      onClick={() => {
                        setTicketSearch(rep.ticketCode);
                        setSelectedPublicId(rep.id);
                        setStatusFilter('all');
                      }}
                      className={`font-mono tabular-nums px-2 py-0.5 rounded border transition-colors whitespace-nowrap shrink-0 ${
                        inspectorReport?.id === rep.id
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-[#0B1120] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {rep.ticketCode}
                    </button>
                  ))}
                  {(ticketSearch || selectedPublicId || statusFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setTicketSearch('');
                        setSelectedPublicId(null);
                        setStatusFilter('all');
                      }}
                      className="text-slate-400 hover:text-slate-200 underline ml-1"
                    >
                      Reset Filter
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Primary Split: Interactive Map + Selected Ticket Inspector */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7">
                <IncidentMap
                  reports={filteredPublicReports}
                  selectedReportId={inspectorReport?.id ?? null}
                  onSelectReport={(rep) => setSelectedPublicId(rep.id)}
                  heightClassName="h-[440px]"
                />
              </div>

              <div className="lg:col-span-5">
                <CitizenTicketInspector
                  report={inspectorReport}
                  supportingId={supportingId}
                  supportFeedback={
                    inspectorReport ? supportFeedback[inspectorReport.id] : undefined
                  }
                  onSupport={handleSupportReport}
                  onResetSearch={
                    ticketSearch || statusFilter !== 'all'
                      ? () => {
                          setTicketSearch('');
                          setStatusFilter('all');
                          setSelectedPublicId(null);
                        }
                      : undefined
                  }
                />
              </div>
            </section>

            {/* Public Reports Grid */}
            <section className="space-y-4 pt-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <MapIcon className="w-4 h-4 text-emerald-400" />
                  <h2 className="text-base font-semibold text-slate-100">
                    Daftar Laporan Publik
                  </h2>
                  <span className="font-mono tabular-nums text-xs text-slate-400">
                    ({filteredPublicReports.length})
                  </span>
                </div>
                <span className="text-xs text-slate-500 hidden sm:inline">
                  Klik kartu untuk menyorot lokasi &amp; riwayat di panel atas
                </span>
              </div>

              {loadingPublic ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="h-36 rounded-xl bg-[#111827] border border-slate-800 p-5 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredPublicReports.length === 0 ? (
                <div className="rounded-xl bg-[#111827] border border-slate-800 p-8 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-200">
                    Tidak Ada Laporan Publik yang Cocok
                  </p>
                  <p className="text-xs text-slate-400">
                    Coba ubah filter status atau kata kunci pencarian tiket di atas.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setTicketSearch('');
                      setStatusFilter('all');
                      setSelectedPublicId(null);
                    }}
                    className="px-3.5 py-2 rounded-lg border border-slate-700 bg-[#0B1120] text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    Tampilkan Semua Laporan
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredPublicReports.map((rep) => {
                    const activeStep =
                      rep.status === 'resolved' ? 2 : rep.status === 'in_progress' ? 1 : 0;
                    const isFocused = inspectorReport?.id === rep.id;
                    const hasAfterPhoto = Boolean(rep.resolutionImageUrl);
                    const feedback = supportFeedback[rep.id];

                    return (
                      <article
                        key={rep.id}
                        className={`rounded-xl bg-[#111827] border p-4 space-y-3 transition-colors ${
                          isFocused
                            ? 'border-emerald-500/50'
                            : 'border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex gap-3.5 items-start">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPublicId(rep.id);
                              document
                                .getElementById('inspector')
                                ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                            }}
                            className="w-24 h-20 rounded-lg overflow-hidden bg-[#0B1120] border border-slate-800 shrink-0"
                          >
                            <img
                              src={resolveReportImageUrl(rep.imageUrl)}
                              alt={rep.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                              <span className="font-mono tabular-nums text-emerald-400 font-medium">
                                {rep.ticketCode}
                              </span>
                              <span
                                className={`font-semibold ${CITIZEN_PRIORITY_INFO[rep.priority].colorClass}`}
                              >
                                {CITIZEN_PRIORITY_INFO[rep.priority].label}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPublicId(rep.id);
                                document
                                  .getElementById('inspector')
                                  ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                              }}
                              className="mt-1 text-left w-full text-sm font-semibold text-slate-100 hover:text-emerald-300 truncate block"
                            >
                              {rep.title}
                            </button>

                            <p className="mt-1 text-xs text-slate-400 truncate">
                              {rep.locationName} · {rep.district}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums truncate">
                              {rep.category} · {formatCitizenDate(rep.createdAt)}
                              {hasAfterPhoto ? ' · Bukti selesai tersedia' : ''}
                            </p>
                          </div>
                        </div>

                        {/* Compact 3-Step Status Bar */}
                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800">
                          {CITIZEN_STEP_LABELS.map((step, idx) => {
                            const completed = idx <= activeStep;
                            return (
                              <div key={step.key} className="space-y-1">
                                <div
                                  className={`h-1 rounded-full ${
                                    completed
                                      ? rep.status === 'resolved'
                                        ? 'bg-emerald-500'
                                        : rep.status === 'in_progress'
                                          ? 'bg-amber-400'
                                          : 'bg-slate-300'
                                      : 'bg-slate-800'
                                  }`}
                                />
                                <span
                                  className={`block text-[11px] ${
                                    completed ? 'text-slate-200 font-medium' : 'text-slate-500'
                                  }`}
                                >
                                  {step.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
                          <span className="text-slate-400 truncate">
                            Dinas: <span className="text-slate-200">{rep.assignedDepartment}</span>
                          </span>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={supportingId === rep.id}
                              onClick={() => handleSupportReport(rep)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-[#0B1120] text-slate-200 hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                            >
                              <ThumbsUp className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="font-mono tabular-nums text-emerald-400">
                                {rep.supportCount}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPublicId(rep.id);
                                document
                                  .getElementById('inspector')
                                  ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                            >
                              Periksa
                            </button>
                          </div>
                        </div>

                        {feedback && (
                          <p className="text-[11px] text-emerald-400">{feedback}</p>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* VIEW 2: DEDICATED REPORTING STUDIO */}
        {activeView === 'report' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setActiveView('overview')}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 mb-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Kembali ke Peta &amp; Pantau
                </button>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
                  Buat Laporan Kerusakan Infrastruktur
                </h1>
                <p className="text-xs sm:text-sm text-slate-400">
                  Unggah foto atau simpan draf saat offline. AI otomatis menilai urgensi dan mendeteksi laporan serupa di sekitar lokasi.
                </p>
              </div>
              <PWAInstallButton />
            </div>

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
                      Laporan Anda telah masuk ke Command Center dan langsung tampil di peta transparansi kota.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTicketSearch(submittedTicket);
                    setStatusFilter('all');
                    setActiveView('overview');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
                >
                  Lacak Tiket di Peta
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <CitizenReportForm
              user={user}
              isOnline={isOnline}
              previewUrl={previewUrl}
              imageBase64={imageBase64}
              presetKey={presetKey}
              locationName={locationName}
              district={district}
              latitude={latitude}
              longitude={longitude}
              citizenNote={citizenNote}
              aiResult={aiResult}
              title={title}
              category={category}
              priority={priority}
              aiAnalysis={aiAnalysis}
              aiReason={aiReason}
              assignedDepartment={assignedDepartment}
              analyzing={analyzing}
              locating={locating}
              geocodeHint={geocodeHint}
              submitting={submitting}
              signingIn={signingIn}
              formError={formError}
              nearbyMatches={nearbyMatches}
              offlineDrafts={offlineDrafts}
              syncingDrafts={syncingDrafts}
              onSelectPreset={handleSelectPreset}
              onFileChange={handleFileChange}
              onLocationNameChange={setLocationName}
              onDistrictChange={setDistrict}
              onDetectGps={handleDetectGps}
              onAnalyzePhoto={handleAnalyzePhoto}
              onTitleChange={setTitle}
              onCategoryChange={setCategory}
              onPriorityChange={setPriority}
              onCitizenNoteChange={setCitizenNote}
              onSupportNearby={handleSupportReport}
              onViewTicket={focusReportOnOverview}
              onDismissDuplicate={() => setDismissedDupKey(currentCoordKey)}
              onSaveOfflineDraft={handleSaveOfflineDraft}
              onLoadDraft={handleLoadDraft}
              onSyncSingleDraft={handleSyncSingleDraft}
              onSyncAllDrafts={handleSyncAllDrafts}
              onDeleteDraft={handleDeleteDraft}
              onSubmit={handleSubmitCitizenReport}
            />
          </div>
        )}

        {/* VIEW 3: PERSONAL CITIZEN TRACKER */}
        {activeView === 'mine' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
                  Laporan &amp; Riwayat Saya
                </h1>
                <p className="text-xs sm:text-sm text-slate-400">
                  Pantau seluruh laporan yang pernah Anda kirimkan beserta catatan petugas dan foto bukti penyelesaian.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('report')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <FilePlus2 className="w-4 h-4" />
                Buat Laporan Baru
              </button>
            </div>

            {offlineDrafts.length > 0 && (
              <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <Archive className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-slate-200">
                    Ada <strong className="font-mono tabular-nums">{offlineDrafts.length}</strong> draf offline tersimpan di perangkat ini.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveView('report')}
                  className="px-3 py-1.5 rounded-lg border border-slate-700 bg-[#0B1120] text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Kelola &amp; Kirim Draf
                </button>
              </div>
            )}

            {!user ? (
              <div className="rounded-xl bg-[#111827] border border-slate-800 p-8 text-center space-y-4">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Riwayat Pribadi Terverifikasi</span>
                </div>
                <h2 className="text-base font-semibold text-slate-100">
                  Masuk dengan Google untuk Melihat Laporan Anda
                </h2>
                <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  Jika hanya ingin melacak kode tiket tertentu tanpa login, Anda tetap bisa mencarinya langsung di halaman Peta &amp; Pantau.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={handleGoogleSignIn}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    {signingIn ? 'Membuka Google...' : 'Masuk dengan Google'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('overview')}
                    className="px-4 py-2.5 text-xs font-medium rounded-lg border border-slate-700 bg-[#0B1120] text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    Buka Peta Publik
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-[#111827] border border-slate-800 p-4">
                    <p className="text-xs text-slate-400">Total Dikirim</p>
                    <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-100">
                      {myStats.total}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#111827] border border-slate-800 p-4">
                    <p className="text-xs text-slate-400">Diproses Dinas</p>
                    <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-400">
                      {myStats.inProgress}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#111827] border border-slate-800 p-4">
                    <p className="text-xs text-slate-400">Selesai</p>
                    <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-400">
                      {myStats.resolved}
                    </p>
                  </div>
                </div>

                {loadingMyReports ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[0, 1].map((idx) => (
                      <div
                        key={idx}
                        className="h-44 rounded-xl bg-[#111827] border border-slate-800 p-5 animate-pulse"
                      />
                    ))}
                  </div>
                ) : myReports.length === 0 ? (
                  <div className="rounded-xl bg-[#111827] border border-slate-800 p-8 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-200">
                      Anda Belum Mengirim Laporan
                    </p>
                    <p className="text-xs text-slate-400">
                      Kirim laporan infrastruktur pertama Anda agar progres penanganannya dapat dipantau di sini.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveView('report')}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      Buat Laporan Pertama
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {myReports.map((rep) => {
                      const activeStep =
                        rep.status === 'resolved' ? 2 : rep.status === 'in_progress' ? 1 : 0;
                      const isExpanded = expandedMyReportId === rep.id;
                      const hasAfterPhoto = Boolean(rep.resolutionImageUrl);

                      return (
                        <article
                          key={rep.id}
                          className="rounded-xl bg-[#111827] border border-slate-800 p-5 space-y-4"
                        >
                          <div className="flex gap-4 items-start">
                            <div className="w-24 h-20 rounded-lg overflow-hidden bg-[#0B1120] border border-slate-800 shrink-0">
                              <img
                                src={resolveReportImageUrl(rep.imageUrl)}
                                alt={rep.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                                <span className="font-mono tabular-nums text-emerald-400 font-medium">
                                  {rep.ticketCode}
                                </span>
                                <span
                                  className={`font-semibold ${CITIZEN_PRIORITY_INFO[rep.priority].colorClass}`}
                                >
                                  {CITIZEN_PRIORITY_INFO[rep.priority].label}
                                </span>
                              </div>
                              <h3 className="mt-1 text-sm font-semibold text-slate-100 truncate">
                                {rep.title}
                              </h3>
                              <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400 truncate">
                                <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                <span className="truncate">
                                  {rep.locationName} · {rep.district}
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                                {rep.category} · {formatCitizenDate(rep.createdAt)}
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800">
                            {CITIZEN_STEP_LABELS.map((step, idx) => {
                              const completed = idx <= activeStep;
                              return (
                                <div key={step.key} className="space-y-1.5">
                                  <div
                                    className={`h-1.5 rounded-full ${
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
                                      <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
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

                          {hasAfterPhoto && (
                            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                              <div className="space-y-1">
                                <span className="text-[11px] font-medium text-slate-400">
                                  Sebelum
                                </span>
                                <div className="aspect-[4/3] rounded-lg overflow-hidden bg-[#0B1120] border border-slate-800">
                                  <img
                                    src={resolveReportImageUrl(rep.imageUrl)}
                                    alt={`Sebelum ${rep.ticketCode}`}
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
                                    alt={`Sesudah ${rep.ticketCode}`}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              </div>
                            </div>
                          )}

                          {rep.adminNote && (
                            <div className="rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-300">
                              <span className="font-medium text-emerald-400">
                                Pembaruan Dinas:{' '}
                              </span>
                              {rep.adminNote}
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2 text-xs pt-1">
                            <span className="text-slate-400 truncate">
                              Dinas:{' '}
                              <span className="text-slate-200">{rep.assignedDepartment}</span>
                            </span>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => focusReportOnOverview(rep)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-[#0B1120] text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
                              >
                                Lihat di Peta
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedMyReportId(isExpanded ? null : rep.id)
                                }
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

                          {isExpanded && (
                            <div className="pt-3 border-t border-slate-800">
                              <CitizenReportTimeline reportId={rep.id} />
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-800 py-5 px-4 sm:px-6">
        <div className="max-w-[1280px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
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
            <button
              type="button"
              onClick={() => setActiveView('overview')}
              className="hover:text-slate-300 transition-colors"
            >
              Peta &amp; Pantau
            </button>
            <button
              type="button"
              onClick={() => setActiveView('report')}
              className="hover:text-slate-300 transition-colors"
            >
              Buat Laporan
            </button>
            <button
              type="button"
              onClick={() => setActiveView('mine')}
              className="hover:text-slate-300 transition-colors"
            >
              Laporan Saya
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
