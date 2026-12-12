import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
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
  BarChart3,
  CheckCircle2,
  Clock,
  Database,
  Download,
  LayoutDashboard,
  ListFilter,
  LogOut,
  Map as MapIcon,
  Menu,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  ADMIN_AVATAR_URL,
  resolveReportImageUrl,
  seedSampleReports,
} from '../data/seedReports';
import {
  REPORT_CATEGORIES,
  type InfrastructureReport,
  type PriorityLevel,
  type ReportCategory,
  type ReportStatus,
  type TrendSummaryResult,
} from '../types/report';
import { SummaryStatsStrip } from './SummaryStatsStrip';
import { ReportDetailPanel } from './ReportDetailPanel';
import { SubmitReportView } from './SubmitReportView';
import { IncidentMap } from './IncidentMap';
import { SlaAnalyticsView } from './SlaAnalyticsView';
import { OperatorManagementView } from './OperatorManagementView';
import { OfflineBanner } from './OfflineBanner';
import { PWAInstallButton } from './PWAInstallButton';
import { exportReportsCsv } from '../utils/reportActions';

interface CommandCenterProps {
  user: User;
  onSwitchToCitizen: () => void;
}

type WorkspaceView = 'overview' | 'ledger' | 'sla' | 'operators' | 'submit';
type SortMode = 'newest' | 'most_supported' | 'highest_priority';

const PRIORITY_META: Record<
  PriorityLevel,
  { label: string; textClass: string; badgeClass: string; rank: number }
> = {
  tinggi: {
    label: 'Tinggi',
    textClass: 'text-rose-400',
    badgeClass: 'bg-rose-500/10 border-rose-500/25 text-rose-300',
    rank: 3,
  },
  sedang: {
    label: 'Sedang',
    textClass: 'text-amber-400',
    badgeClass: 'bg-amber-500/10 border-amber-500/25 text-amber-300',
    rank: 2,
  },
  rendah: {
    label: 'Rendah',
    textClass: 'text-sky-400',
    badgeClass: 'bg-sky-500/10 border-sky-500/25 text-sky-300',
    rank: 1,
  },
};

const STATUS_META: Record<
  ReportStatus,
  { label: string; textClass: string; icon: typeof Clock }
> = {
  received: {
    label: 'Diterima',
    textClass: 'text-slate-300',
    icon: Clock,
  },
  in_progress: {
    label: 'Diproses',
    textClass: 'text-amber-400',
    icon: AlertTriangle,
  },
  resolved: {
    label: 'Selesai',
    textClass: 'text-emerald-400',
    icon: CheckCircle2,
  },
};

function formatRelativeTime(ts: InfrastructureReport['createdAt']): string {
  if (!ts) return 'Baru saja';
  try {
    const diffMs = Date.now() - ts.toDate().getTime();
    const diffMins = Math.max(0, Math.floor(diffMs / 60000));
    if (diffMins < 1) return 'Baru saja';
    if (diffMins < 60) return `${diffMins}m lalu`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}j lalu`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}h lalu`;
  } catch {
    return 'Baru saja';
  }
}

export function CommandCenter({ user, onSwitchToCitizen }: CommandCenterProps) {
  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [isAdmin, setIsAdmin] = useState<boolean>(
    user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL
  );
  const [roleChecked, setRoleChecked] = useState(false);

  const [reports, setReports] = useState<InfrastructureReport[]>([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityLevel>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ReportStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [showMapInOverview, setShowMapInOverview] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const [seeding, setSeeding] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [quickUpdatingId, setQuickUpdatingId] = useState<string | null>(null);

  const [trendSummary, setTrendSummary] = useState<TrendSummaryResult | null>(null);
  const [loadingTrend, setLoadingTrend] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function resolveAdminRole() {
      if (user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL) {
        if (mounted) {
          setIsAdmin(true);
          setRoleChecked(true);
        }
        return;
      }

      try {
        const adminDoc = await getDoc(doc(db, 'admins', user.uid));
        if (mounted) {
          setIsAdmin(adminDoc.exists());
          setRoleChecked(true);
        }
      } catch {
        if (mounted) {
          setIsAdmin(false);
          setRoleChecked(true);
        }
      }
    }
    resolveAdminRole();
    return () => {
      mounted = false;
    };
  }, [user.uid, user.email, user.emailVerified]);

  useEffect(() => {
    if (!roleChecked) return;

    const reportsPath = 'reports';
    const reportsQuery = isAdmin
      ? query(collection(db, reportsPath), orderBy('createdAt', 'desc'), limit(100))
      : query(
          collection(db, reportsPath),
          where('reporterId', '==', user.uid),
          limit(100)
        );

    const unsubscribe = onSnapshot(
      reportsQuery,
      (snapshot) => {
        const items: InfrastructureReport[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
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
            createdAt: d.createdAt ?? null,
            updatedAt: d.updatedAt ?? null,
          };
        });
        items.sort((a, b) => {
          const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
          const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
          return tB - tA;
        });
        setReports(items);
        setLoadingReports(false);
      },
      (error) => {
        setLoadingReports(false);
        handleFirestoreError(error, OperationType.LIST, reportsPath);
      }
    );

    return unsubscribe;
  }, [roleChecked, isAdmin, user.uid]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = reports.filter((r) => {
      if (priorityFilter !== 'all' && r.priority !== priorityFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (q) {
        const haystack =
          `${r.ticketCode} ${r.title} ${r.locationName} ${r.district} ${r.category} ${r.assignedDepartment}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'most_supported') {
        if (b.supportCount !== a.supportCount) {
          return b.supportCount - a.supportCount;
        }
      } else if (sortMode === 'highest_priority') {
        const rankDiff = PRIORITY_META[b.priority].rank - PRIORITY_META[a.priority].rank;
        if (rankDiff !== 0) return rankDiff;
        if (b.supportCount !== a.supportCount) {
          return b.supportCount - a.supportCount;
        }
      }
      const tA = a.createdAt ? a.createdAt.toMillis() : Date.now();
      const tB = b.createdAt ? b.createdAt.toMillis() : Date.now();
      return tB - tA;
    });
  }, [reports, priorityFilter, statusFilter, categoryFilter, searchQuery, sortMode]);

  const selectedReport = useMemo(() => {
    if (filteredReports.length === 0) return null;
    const found = filteredReports.find((r) => r.id === selectedReportId);
    return found || filteredReports[0];
  }, [filteredReports, selectedReportId]);

  const priorityCounts = useMemo(
    () => ({
      all: reports.length,
      tinggi: reports.filter((r) => r.priority === 'tinggi').length,
      sedang: reports.filter((r) => r.priority === 'sedang').length,
      rendah: reports.filter((r) => r.priority === 'rendah').length,
    }),
    [reports]
  );

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleSeedSamples = async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      const label = user.displayName || user.email || 'Operator Command Center';
      const created = await seedSampleReports(user.uid, label);
      if (created > 0) {
        showToast(`${created} laporan infrastruktur sampel berhasil dimuat.`);
      } else {
        showToast('Seluruh laporan sampel sudah tersedia di antrean.');
      }
    } finally {
      setSeeding(false);
    }
  };

  const handleExportCsv = () => {
    if (filteredReports.length === 0) {
      showToast('Tidak ada data laporan untuk diekspor.');
      return;
    }
    exportReportsCsv(filteredReports);
    showToast(`${filteredReports.length} laporan berhasil diekspor ke CSV.`);
  };

  const handleGenerateTrendSummary = async () => {
    if (loadingTrend) return;
    if (filteredReports.length === 0) {
      setTrendError('Belum ada laporan aktif untuk dianalisis trennya.');
      return;
    }

    setLoadingTrend(true);
    setTrendError(null);
    try {
      const response = await fetch('/api/trend-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reports: filteredReports.map((r) => ({
            category: r.category,
            priority: r.priority,
            status: r.status,
            district: r.district,
            supportCount: r.supportCount,
          })),
        }),
      });
      const data = (await response.json()) as Partial<TrendSummaryResult> & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Gagal membuat ringkasan tren AI.');
      }
      setTrendSummary({
        headline: data.headline || 'Ringkasan Tren Infrastruktur',
        hotspotDistricts: Array.isArray(data.hotspotDistricts) ? data.hotspotDistricts : [],
        topRecommendation: data.topRecommendation || '',
        summaryText: data.summaryText || '',
      });
    } catch (error) {
      setTrendError(
        error instanceof Error ? error.message : 'Gagal menghubungi layanan AI.'
      );
    } finally {
      setLoadingTrend(false);
    }
  };

  const handleQuickStatusChange = async (
    report: InfrastructureReport,
    nextStatus: ReportStatus
  ) => {
    if (!isAdmin || report.status === nextStatus || quickUpdatingId === report.id) return;
    setQuickUpdatingId(report.id);

    const statusLabelMap: Record<ReportStatus, string> = {
      received: 'Diterima',
      in_progress: 'Diproses',
      resolved: 'Selesai',
    };

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'reports', report.id), {
        status: nextStatus,
        assignedDepartment: report.assignedDepartment,
        adminNote: report.adminNote,
        updatedAt: serverTimestamp(),
      });

      const actRef = doc(collection(db, `reports/${report.id}/activity`));
      batch.set(actRef, {
        action: 'status_updated',
        fromStatus: report.status,
        toStatus: nextStatus,
        note: `Status cepat diperbarui dari ${statusLabelMap[report.status]} ke ${statusLabelMap[nextStatus]}.`,
        actorId: user.uid,
        actorLabel: (user.displayName || user.email || 'Admin Operator').slice(0, 80),
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      showToast(`${report.ticketCode} diperbarui ke ${statusLabelMap[nextStatus]}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reports/${report.id}`);
    } finally {
      setQuickUpdatingId(null);
    }
  };

  const operatorName = user.displayName || 'Operator Command Center';
  const operatorEmail = user.email || '';
  const isBootstrappedAdmin =
    Boolean(user.emailVerified) && user.email === BOOTSTRAPPED_ADMIN_EMAIL;

  const breadcrumbLabel =
    activeView === 'overview'
      ? 'Command Overview'
      : activeView === 'ledger'
        ? 'Semua Laporan'
        : activeView === 'sla'
          ? 'Analitik & SLA Dinas'
          : activeView === 'operators'
            ? 'Operator Dinas'
            : 'Buat Laporan Baru';

  return (
    <div className="no-print min-h-screen bg-[#0B1120] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0F172A] border-r border-slate-800">
        <div className="h-16 px-6 flex items-center border-b border-slate-800">
          <span className="text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            LaporAman AI
          </span>
        </div>

        <nav className="flex-1 px-4 py-5 space-y-1">
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeView === 'overview'
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            Command Overview
          </button>

          <button
            type="button"
            onClick={() => setActiveView('ledger')}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeView === 'ledger'
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
            }`}
          >
            <span className="flex items-center gap-3">
              <ListFilter className="w-4 h-4 shrink-0" />
              Semua Laporan
            </span>
            <span className="font-mono tabular-nums text-[11px] text-slate-400">
              {reports.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('sla')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeView === 'sla'
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
            }`}
          >
            <BarChart3 className="w-4 h-4 shrink-0" />
            Analitik &amp; SLA Dinas
          </button>

          <button
            type="button"
            onClick={() => setActiveView('operators')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeView === 'operators'
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
            }`}
          >
            <UserCog className="w-4 h-4 shrink-0" />
            Operator Dinas
          </button>

          <button
            type="button"
            onClick={() => setActiveView('submit')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeView === 'submit'
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            Buat Laporan Baru
          </button>

          <div className="pt-4 mt-4 border-t border-slate-800 space-y-2">
            <button
              type="button"
              onClick={onSwitchToCitizen}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium text-slate-300 hover:text-slate-100 hover:bg-slate-800/60 transition-colors whitespace-nowrap"
            >
              <Users className="w-4 h-4 shrink-0 text-emerald-400" />
              Lihat Portal Warga
            </button>
            <div className="px-1">
              <PWAInstallButton compact />
            </div>
          </div>
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="flex items-center gap-3">
            <img
              src={user.photoURL || ADMIN_AVATAR_URL}
              alt={operatorName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover border border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-100 truncate">{operatorName}</p>
              <p className="text-[11px] text-slate-400 truncate">{operatorEmail}</p>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              {isAdmin ? 'Admin Operator' : 'Pelapor Warga'}
            </span>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] bg-[#0F172A] border-r border-slate-800 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="text-base font-bold text-slate-100">LaporAman AI</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-100"
                aria-label="Tutup menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1">
              {(
                [
                  { id: 'overview', label: 'Command Overview', icon: LayoutDashboard },
                  { id: 'ledger', label: 'Semua Laporan', icon: ListFilter },
                  { id: 'sla', label: 'Analitik & SLA Dinas', icon: BarChart3 },
                  { id: 'operators', label: 'Operator Dinas', icon: UserCog },
                  { id: 'submit', label: 'Buat Laporan Baru', icon: Plus },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium ${
                      activeView === item.id
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
              <div className="pt-3 mt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSwitchToCitizen();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium text-emerald-300 hover:bg-slate-800/60"
                >
                  <Users className="w-4 h-4" />
                  Lihat Portal Warga
                </button>
              </div>
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-slate-800 text-xs font-medium text-slate-200"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar Akun
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <OfflineBanner />
        {/* Top Bar Contract */}
        <header className="no-print h-16 sticky top-0 z-30 bg-[#0B1120]/95 backdrop-blur border-b border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-400 hover:text-slate-100"
              aria-label="Buka navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-400 truncate">
              <span className="hidden sm:inline">Operasional</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="hidden sm:inline">Command Center</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="text-slate-100 font-semibold truncate">{breadcrumbLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onSwitchToCitizen}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-800 bg-[#111827] text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Portal Warga</span>
            </button>

            {isAdmin && activeView !== 'submit' && (
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedSamples}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-800 bg-[#111827] text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Database className="w-3.5 h-3.5 text-slate-400" />
                <span className="hidden sm:inline">
                  {seeding ? 'Memuat Sampel...' : 'Muat Data Sampel'}
                </span>
                <span className="sm:hidden">Sampel</span>
              </button>
            )}

            {activeView !== 'submit' && (
              <button
                type="button"
                onClick={() => setActiveView('submit')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Laporan Baru
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto space-y-6">
          {toastMessage && (
            <div
              role="status"
              className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-300 flex items-center justify-between gap-4"
            >
              <span>{toastMessage}</span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-emerald-400 hover:text-emerald-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!isAdmin && roleChecked && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-4 py-3 text-xs text-amber-200">
              Anda masuk sebagai pelapor warga ({operatorEmail}). Anda dapat mengirim laporan baru dan memantau progres laporan Anda sendiri; pembaruan status dinas hanya dapat dilakukan oleh akun Admin Command Center.
            </div>
          )}

          {activeView === 'submit' ? (
            <SubmitReportView
              uid={user.uid}
              reporterLabel={user.displayName || 'Warga · Jakarta'}
              onSubmitted={(newId) => {
                setSelectedReportId(newId);
                setActiveView('overview');
                showToast('Laporan baru berhasil dikirim dan langsung muncul di antrean.');
              }}
              onCancel={() => setActiveView('overview')}
            />
          ) : activeView === 'sla' ? (
            <SlaAnalyticsView
              reports={reports}
              onInspectReport={(id) => {
                setSelectedReportId(id);
                setActiveView('overview');
              }}
            />
          ) : activeView === 'operators' ? (
            <OperatorManagementView
              currentUid={user.uid}
              currentEmail={operatorEmail}
              isBootstrappedAdmin={isBootstrappedAdmin}
            />
          ) : (
            <>
              {activeView === 'overview' && (
                <SummaryStatsStrip
                  reports={reports}
                  activePriorityFilter={priorityFilter}
                  onSelectPriorityFilter={setPriorityFilter}
                  loading={loadingReports}
                />
              )}

              {/* Filter, Sort, Map Toggle & Export Toolbar */}
              <section
                aria-label="Filter dan Pencarian Laporan"
                className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-3"
              >
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    {/* Priority Segmented Filter */}
                    <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1120] border border-slate-800">
                      {(
                        [
                          { key: 'all', label: 'Semua Prioritas' },
                          { key: 'tinggi', label: 'Tinggi' },
                          { key: 'sedang', label: 'Sedang' },
                          { key: 'rendah', label: 'Rendah' },
                        ] as const
                      ).map((tab) => {
                        const active = priorityFilter === tab.key;
                        return (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => setPriorityFilter(tab.key)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                              active
                                ? 'bg-slate-800 text-slate-100'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <span>{tab.label}</span>
                            <span className="font-mono tabular-nums text-[11px] text-slate-500">
                              {priorityCounts[tab.key]}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Status Segmented Filter */}
                    <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1120] border border-slate-800">
                      {(
                        [
                          { key: 'all', label: 'Semua Status' },
                          { key: 'received', label: 'Diterima' },
                          { key: 'in_progress', label: 'Diproses' },
                          { key: 'resolved', label: 'Selesai' },
                        ] as const
                      ).map((tab) => {
                        const active = statusFilter === tab.key;
                        return (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => setStatusFilter(tab.key)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-slate-800 text-slate-100'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter kategori"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className="rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    >
                      <option value="all">Semua Kategori</option>
                      {REPORT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Urutkan laporan"
                      value={sortMode}
                      onChange={(e) => setSortMode(e.target.value as SortMode)}
                      className="rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    >
                      <option value="newest">Terbaru</option>
                      <option value="most_supported">Dukungan Terbanyak</option>
                      <option value="highest_priority">Prioritas Tertinggi</option>
                    </select>

                    <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari tiket, jalan, dinas..."
                        className="w-full rounded-lg bg-[#0B1120] border border-slate-800 pl-8 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {activeView === 'overview' && (
                      <button
                        type="button"
                        onClick={() => setShowMapInOverview((prev) => !prev)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          showMapInOverview
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-[#0B1120] border-slate-800 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <MapIcon className="w-3.5 h-3.5" />
                        {showMapInOverview ? 'Sembunyikan Peta' : 'Tampilkan Peta Sebaran'}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={loadingTrend || filteredReports.length === 0}
                      onClick={handleGenerateTrendSummary}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-800 bg-[#0B1120] text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                      {loadingTrend ? 'Menganalisis Tren...' : 'Ringkasan Tren AI'}
                    </button>

                    <button
                      type="button"
                      disabled={filteredReports.length === 0}
                      onClick={handleExportCsv}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-800 bg-[#0B1120] text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-400" />
                      Ekspor CSV
                    </button>
                  </div>

                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    Menampilkan {filteredReports.length} dari {reports.length} laporan
                  </span>
                </div>
              </section>

              {/* Executive AI Trend Summary Panel */}
              {(trendSummary || trendError) && (
                <section className="rounded-xl bg-[#111827] border border-emerald-500/35 p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>Ringkasan Tren Eksekutif AI</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTrendSummary(null);
                        setTrendError(null);
                      }}
                      className="text-slate-400 hover:text-slate-200"
                      aria-label="Tutup ringkasan tren"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {trendError ? (
                    <p className="text-xs text-rose-400">{trendError}</p>
                  ) : trendSummary ? (
                    <div className="space-y-2 text-xs">
                      <p className="text-sm font-semibold text-slate-100">
                        {trendSummary.headline}
                      </p>
                      <p className="text-slate-300 leading-relaxed">
                        {trendSummary.summaryText}
                      </p>
                      {trendSummary.hotspotDistricts.length > 0 && (
                        <p className="text-slate-400">
                          Wilayah prioritas:{' '}
                          <span className="text-slate-200 font-medium">
                            {trendSummary.hotspotDistricts.join(' · ')}
                          </span>
                        </p>
                      )}
                      {trendSummary.topRecommendation && (
                        <p className="text-emerald-300">
                          Rekomendasi tindakan: {trendSummary.topRecommendation}
                        </p>
                      )}
                    </div>
                  ) : null}
                </section>
              )}

              {/* Interactive Incident Map in Command Overview */}
              {activeView === 'overview' && showMapInOverview && reports.length > 0 && (
                <IncidentMap
                  reports={filteredReports}
                  selectedReportId={selectedReport?.id ?? null}
                  onSelectReport={(rep) => setSelectedReportId(rep.id)}
                  heightClassName="h-[320px]"
                />
              )}

              {/* Empty State vs Populated Workspace */}
              {!loadingReports && reports.length === 0 ? (
                <div className="rounded-xl bg-[#111827] border border-slate-800 p-10 text-center space-y-4">
                  <h3 className="text-base font-semibold text-slate-100">
                    Antrean Laporan Masih Kosong
                  </h3>
                  <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                    Belum ada laporan kerusakan infrastruktur yang masuk di database Firestore. Muat 5 laporan sampel realistis atau buat laporan baru dengan analisis visual Gemini AI.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    {isAdmin && (
                      <button
                        type="button"
                        disabled={seeding}
                        onClick={handleSeedSamples}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Database className="w-3.5 h-3.5" />
                        {seeding ? 'Memuat Data Sampel...' : 'Muat 5 Laporan Sampel'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveView('submit')}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Buat Laporan Pertama
                    </button>
                  </div>
                </div>
              ) : activeView === 'ledger' ? (
                /* Full High-Density Operational Table + Detail Drawer */
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                  <div className="xl:col-span-7 rounded-xl bg-[#111827] border border-slate-800 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400 bg-[#0F172A]">
                            <th className="py-3 px-4">Tiket & Lokasi</th>
                            <th className="py-3 px-3">Kategori</th>
                            <th className="py-3 px-3">Prioritas</th>
                            <th className="py-3 px-3">Dukungan</th>
                            <th className="py-3 px-3">Status</th>
                            <th className="py-3 px-4 text-right">Aksi Cepat</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80 text-xs">
                          {filteredReports.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-10 text-center text-slate-500">
                                Tidak ada laporan yang sesuai dengan filter aktif.
                              </td>
                            </tr>
                          ) : (
                            filteredReports.map((rep) => {
                              const pMeta = PRIORITY_META[rep.priority];
                              const sMeta = STATUS_META[rep.status];
                              const StatusIcon = sMeta.icon;
                              const isSelected = selectedReport?.id === rep.id;

                              return (
                                <tr
                                  key={rep.id}
                                  onClick={() => setSelectedReportId(rep.id)}
                                  className={`cursor-pointer transition-colors ${
                                    isSelected
                                      ? 'bg-slate-800/70'
                                      : 'hover:bg-slate-800/35'
                                  }`}
                                >
                                  <td className="py-3 px-4 max-w-[220px]">
                                    <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                                      {rep.ticketCode}
                                    </div>
                                    <div className="font-medium text-slate-100 truncate">
                                      {rep.title}
                                    </div>
                                    <div className="text-[11px] text-slate-500 truncate">
                                      {rep.locationName}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                                    {rep.category}
                                  </td>
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    <span className={`font-medium ${pMeta.textClass}`}>
                                      {pMeta.label}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums text-slate-300">
                                    {rep.supportCount}
                                  </td>
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    <span
                                      className={`inline-flex items-center gap-1.5 font-medium ${sMeta.textClass}`}
                                    >
                                      <StatusIcon className="w-3.5 h-3.5" />
                                      {sMeta.label}
                                    </span>
                                  </td>
                                  <td
                                    className="py-3 px-4 text-right whitespace-nowrap"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {isAdmin && (
                                      <select
                                        aria-label={`Ubah status ${rep.ticketCode}`}
                                        disabled={quickUpdatingId === rep.id}
                                        value={rep.status}
                                        onChange={(e) =>
                                          handleQuickStatusChange(
                                            rep,
                                            e.target.value as ReportStatus
                                          )
                                        }
                                        className="rounded-md bg-[#0B1120] border border-slate-700 px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-emerald-500"
                                      >
                                        <option value="received">Diterima</option>
                                        <option value="in_progress">Diproses</option>
                                        <option value="resolved">Selesai</option>
                                      </select>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="xl:col-span-5 xl:sticky xl:top-24">
                    <ReportDetailPanel
                      report={selectedReport}
                      isAdmin={isAdmin}
                      actorId={user.uid}
                      actorLabel={operatorName}
                      onReportDeleted={() => {
                        setSelectedReportId(null);
                        showToast('Laporan dihapus dari Firestore.');
                      }}
                    />
                  </div>
                </div>
              ) : (
                /* Command Overview Split Workspace: Incident Queue + Right Inspector */
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                  <div className="xl:col-span-7 space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <h2 className="text-sm font-semibold text-slate-100">
                        Antrean Laporan Real-Time
                      </h2>
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        {filteredReports.length} dari {reports.length} laporan
                      </span>
                    </div>

                    {loadingReports ? (
                      <div className="space-y-3">
                        {[0, 1, 2, 3].map((idx) => (
                          <div
                            key={idx}
                            className="h-28 rounded-xl bg-[#111827] border border-slate-800 p-4 animate-pulse"
                          />
                        ))}
                      </div>
                    ) : filteredReports.length === 0 ? (
                      <div className="rounded-xl bg-[#111827] border border-slate-800 p-8 text-center">
                        <p className="text-xs text-slate-400">
                          Tidak ada laporan yang cocok dengan filter prioritas atau pencarian saat ini.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setPriorityFilter('all');
                            setStatusFilter('all');
                            setCategoryFilter('all');
                            setSearchQuery('');
                          }}
                          className="mt-3 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors"
                        >
                          Reset Semua Filter
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {filteredReports.map((rep) => {
                          const pMeta = PRIORITY_META[rep.priority];
                          const sMeta = STATUS_META[rep.status];
                          const StatusIcon = sMeta.icon;
                          const isSelected = selectedReport?.id === rep.id;

                          return (
                            <div
                              key={rep.id}
                              onClick={() => setSelectedReportId(rep.id)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setSelectedReportId(rep.id);
                                }
                              }}
                              className={`rounded-xl border p-4 transition-colors cursor-pointer flex gap-4 items-start ${
                                isSelected
                                  ? 'bg-[#172033] border-emerald-500/45'
                                  : 'bg-[#111827] border-slate-800 hover:border-slate-700'
                              }`}
                            >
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
                                  <div className="flex items-center gap-2 min-w-0 truncate">
                                    <span className="font-mono tabular-nums text-slate-300">
                                      {rep.ticketCode}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate">{rep.category}</span>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate font-mono tabular-nums">
                                      {formatRelativeTime(rep.createdAt)}
                                    </span>
                                  </div>

                                  <span
                                    className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${pMeta.textClass}`}
                                  >
                                    {pMeta.label}
                                  </span>
                                </div>

                                <h3 className="mt-1 text-sm font-semibold text-slate-100 truncate">
                                  {rep.title}
                                </h3>

                                <p className="mt-0.5 text-xs text-slate-400 truncate">
                                  {rep.locationName} · {rep.district}
                                  {rep.resolutionImageUrl ? ' · Bukti selesai terlampir' : ''}
                                </p>

                                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-3 text-xs">
                                    <span
                                      className={`inline-flex items-center gap-1.5 font-medium ${sMeta.textClass}`}
                                    >
                                      <StatusIcon className="w-3.5 h-3.5" />
                                      {sMeta.label}
                                    </span>
                                    <span className="text-slate-600" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-emerald-400">
                                      <ThumbsUp className="w-3 h-3" />
                                      {rep.supportCount}
                                    </span>
                                    <span className="text-slate-600" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className="text-slate-400 truncate">
                                      {rep.assignedDepartment}
                                    </span>
                                  </div>

                                  {isAdmin && (
                                    <div
                                      className="flex items-center gap-1"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {(
                                        [
                                          { key: 'received', label: 'Diterima' },
                                          { key: 'in_progress', label: 'Proses' },
                                          { key: 'resolved', label: 'Selesai' },
                                        ] as const
                                      ).map((btn) => (
                                        <button
                                          key={btn.key}
                                          type="button"
                                          disabled={
                                            rep.status === btn.key || quickUpdatingId === rep.id
                                          }
                                          onClick={() => handleQuickStatusChange(rep, btn.key)}
                                          className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                                            rep.status === btn.key
                                              ? 'bg-slate-800 border-slate-700 text-slate-200 cursor-default'
                                              : 'bg-[#0B1120] border-slate-800 text-slate-400 hover:text-slate-100 hover:border-slate-700'
                                          }`}
                                        >
                                          {btn.label}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="xl:col-span-5 xl:sticky xl:top-24">
                    <ReportDetailPanel
                      report={selectedReport}
                      isAdmin={isAdmin}
                      actorId={user.uid}
                      actorLabel={operatorName}
                      onReportDeleted={() => {
                        setSelectedReportId(null);
                        showToast('Laporan dihapus dari Firestore.');
                      }}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
