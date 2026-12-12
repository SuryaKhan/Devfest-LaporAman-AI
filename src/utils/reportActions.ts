import { doc, getDoc, increment, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { InfrastructureReport } from '../types/report';

export async function fetchReverseGeocode(
  lat: number,
  lng: number
): Promise<{ locationName: string; district: string } | null> {
  try {
    const response = await fetch(
      `/api/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
    );
    const data = (await response.json()) as {
      status?: string;
      locationName?: string;
      district?: string;
      error?: string;
    };

    if (response.status === 429 || data?.status === 'RESOURCE_EXHAUSTED') {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      return null;
    }

    if (!response.ok) {
      return null;
    }

    return {
      locationName: data.locationName || '',
      district: data.district || '',
    };
  } catch {
    return null;
  }
}

export async function supportReport(
  reportId: string,
  uid: string
): Promise<'supported' | 'already_supported'> {
  const supporterPath = `reports/${reportId}/supporters/${uid}`;
  try {
    const supporterRef = doc(db, 'reports', reportId, 'supporters', uid);
    const existingSnap = await getDoc(supporterRef);
    if (existingSnap.exists()) {
      return 'already_supported';
    }

    const batch = writeBatch(db);
    batch.set(supporterRef, {
      userId: uid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'reports', reportId), {
      supportCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return 'supported';
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, supporterPath);
  }
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportReportsCsv(reports: InfrastructureReport[]): void {
  const headers = [
    'Tiket',
    'Judul',
    'Kategori',
    'Prioritas',
    'Status',
    'Dukungan Warga',
    'Dinas Terkait',
    'Lokasi',
    'Kecamatan',
    'Latitude',
    'Longitude',
    'Tanggal Masuk',
  ];

  const statusMap: Record<InfrastructureReport['status'], string> = {
    received: 'Diterima',
    in_progress: 'Diproses',
    resolved: 'Selesai',
  };

  const rows = reports.map((r) => [
    r.ticketCode,
    r.title,
    r.category,
    r.priority.toUpperCase(),
    statusMap[r.status],
    r.supportCount,
    r.assignedDepartment,
    r.locationName,
    r.district,
    r.latitude,
    r.longitude,
    r.createdAt ? r.createdAt.toDate().toISOString() : '',
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `laporaman-laporan-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export interface NearbyReportMatch {
  report: InfrastructureReport;
  distanceMeters: number;
  sameCategory: boolean;
}

export function findNearbyActiveReports(
  reports: InfrastructureReport[],
  lat: number,
  lng: number,
  category?: string,
  maxRadiusMeters = 150
): NearbyReportMatch[] {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];

  const matches: NearbyReportMatch[] = [];
  for (const report of reports) {
    if (report.status === 'resolved') continue;
    const distanceMeters = calculateDistanceMeters(
      lat,
      lng,
      report.latitude,
      report.longitude
    );
    const sameCategory = Boolean(category && report.category === category);
    const effectiveLimit = sameCategory ? maxRadiusMeters * 1.5 : maxRadiusMeters;
    if (distanceMeters <= effectiveLimit) {
      matches.push({ report, distanceMeters, sameCategory });
    }
  }

  return matches.sort((a, b) => {
    if (a.sameCategory !== b.sameCategory) return a.sameCategory ? -1 : 1;
    return a.distanceMeters - b.distanceMeters;
  });
}

