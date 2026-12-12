import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
} from '@vis.gl/react-google-maps';
import { AlertTriangle, MapPin, ThumbsUp } from 'lucide-react';
import type { InfrastructureReport, PriorityLevel, ReportStatus } from '../types/report';

interface IncidentMapProps {
  reports: InfrastructureReport[];
  selectedReportId: string | null;
  onSelectReport: (report: InfrastructureReport) => void;
  heightClassName?: string;
}

const PIN_STYLE_BY_PRIORITY: Record<
  PriorityLevel,
  { background: string; borderColor: string; glyphColor: string; label: string }
> = {
  tinggi: {
    background: '#EF4444',
    borderColor: '#991B1B',
    glyphColor: '#FFFFFF',
    label: 'Tinggi',
  },
  sedang: {
    background: '#F59E0B',
    borderColor: '#92400E',
    glyphColor: '#0F172A',
    label: 'Sedang',
  },
  rendah: {
    background: '#38BDF8',
    borderColor: '#075985',
    glyphColor: '#0F172A',
    label: 'Rendah',
  },
};

const STATUS_LABEL: Record<ReportStatus, string> = {
  received: 'Diterima',
  in_progress: 'Diproses',
  resolved: 'Selesai',
};

function ReportMapPin({
  report,
  isSelected,
  isOpen,
  onToggleOpen,
  onClose,
  onFocusReport,
}: {
  report: InfrastructureReport;
  isSelected: boolean;
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  onFocusReport: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const pinStyle =
    report.status === 'resolved'
      ? { background: '#10B981', borderColor: '#065F46', glyphColor: '#FFFFFF', label: 'Selesai' }
      : PIN_STYLE_BY_PRIORITY[report.priority];

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: report.latitude, lng: report.longitude }}
        title={`${report.ticketCode} · ${report.title}`}
        zIndex={isSelected ? 100 : report.priority === 'tinggi' ? 50 : 10}
        onClick={onToggleOpen}
      >
        <Pin
          background={pinStyle.background}
          borderColor={pinStyle.borderColor}
          glyphColor={pinStyle.glyphColor}
          scale={isSelected ? 1.25 : 1.0}
        />
      </AdvancedMarker>

      {isOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onClose}>
          <div className="text-slate-900 space-y-1.5 p-0.5 min-w-[200px]">
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-600">
              <span>{report.ticketCode}</span>
              <span className="font-sans font-semibold text-slate-800">
                {STATUS_LABEL[report.status]}
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-900 leading-snug">
              {report.title}
            </p>
            <p className="text-[11px] text-slate-600">
              {report.locationName} · {report.district}
            </p>
            <div className="flex items-center justify-between pt-1 border-t border-slate-200 text-[11px]">
              <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                <ThumbsUp className="w-3 h-3" />
                {report.supportCount} dukungan
              </span>
              <button
                type="button"
                onClick={onFocusReport}
                className="font-semibold text-emerald-700 hover:text-emerald-900 underline"
              >
                Lihat Detail
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MapStatusOverlay({ children }: { children: React.ReactNode }) {
  const status = useApiLoadingStatus();

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#0B1120] text-slate-300 p-6 text-center space-y-2">
        <AlertTriangle className="w-6 h-6 text-amber-400" />
        <p className="text-xs font-semibold">Peta Google Maps tidak dapat dimuat</p>
        <p className="text-[11px] text-slate-400 max-w-xs">
          Periksa koneksi jaringan atau kuota Google Maps API key pada pengaturan proyek.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}

export function IncidentMap({
  reports,
  selectedReportId,
  onSelectReport,
  heightClassName = 'h-[380px]',
}: IncidentMapProps) {
  const buildTimeApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [runtimeApiKey, setRuntimeApiKey] = useState<string>('');
  const apiKey = buildTimeApiKey || runtimeApiKey || undefined;
  const [openInfoId, setOpenInfoId] = useState<string | null>(null);

  useEffect(() => {
    if (buildTimeApiKey) return;
    let cancelled = false;
    fetch('/api/public-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { googleMapsApiKey?: string } | null) => {
        if (!cancelled && data?.googleMapsApiKey) {
          setRuntimeApiKey(data.googleMapsApiKey);
        }
      })
      .catch(() => {
        // Ignore fallback fetch errors
      });
    return () => {
      cancelled = true;
    };
  }, [buildTimeApiKey]);

  const initialCenter = useMemo(() => {
    const selected = reports.find((r) => r.id === selectedReportId);
    if (selected) {
      return { lat: selected.latitude, lng: selected.longitude };
    }
    if (reports.length > 0) {
      return { lat: reports[0].latitude, lng: reports[0].longitude };
    }
    return { lat: -6.204, lng: 106.83 };
  }, [reports, selectedReportId]);

  const handleCloseInfo = useCallback(() => setOpenInfoId(null), []);

  if (!apiKey) {
    return (
      <div
        className={`w-full ${heightClassName} rounded-xl bg-[#111827] border border-slate-800 flex flex-col items-center justify-center p-6 text-center`}
      >
        <MapPin className="w-6 h-6 text-slate-500 mb-2" />
        <p className="text-xs font-semibold text-slate-200">
          Kunci Google Maps Belum Tersedia
        </p>
        <p className="text-xs text-slate-400 mt-1">
          Aktifkan VITE_GOOGLE_MAPS_API_KEY untuk menampilkan peta sebaran interaktif.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl bg-[#111827] border border-slate-800 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
          <MapPin className="w-4 h-4 text-emerald-400" />
          <span>Peta Sebaran Kerusakan Infrastruktur</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
            Tinggi
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
            Sedang
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" />
            Rendah
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
            Selesai
          </span>
        </div>
      </div>

      <div className={`w-full ${heightClassName} relative`}>
        <APIProvider apiKey={apiKey} libraries={['marker']} language="id" region="ID">
          <MapStatusOverlay>
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={initialCenter}
              defaultZoom={12}
              gestureHandling="greedy"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
            >
              {reports.map((rep) => (
                <ReportMapPin
                  key={rep.id}
                  report={rep}
                  isSelected={selectedReportId === rep.id}
                  isOpen={openInfoId === rep.id}
                  onToggleOpen={() => {
                    setOpenInfoId(rep.id);
                    onSelectReport(rep);
                  }}
                  onClose={handleCloseInfo}
                  onFocusReport={() => {
                    onSelectReport(rep);
                    setOpenInfoId(null);
                  }}
                />
              ))}
            </GoogleMap>
          </MapStatusOverlay>
        </APIProvider>
      </div>
    </div>
  );
}
